// MeshCentral "guacd relay" - acts as a guacd client for agentless RDP.
//
// This module performs the guacamole/guacd protocol handshake
//   select -> args -> size -> connect (88 bare values)
// and then relays raw guacamole instruction bytes bidirectionally between the
// guacd daemon (localhost:4822) and the browser WebSocket. The browser renders
// the desktop using guacamole-common-js served same-origin by guacamole.htm.
//
// This is the same-origin replacement for the (incompatible) node-rdpjs path.
// Credentials are read server-side from node.rdp[userid] so they never reach
// the browser, matching the Wallix-style agentless model.
//
// Session recording (Wallix-style audit metadata, NOT video):
//   - On connect, creates a .mcrec file with a metadata header (type 1),
//     the same binary container the Web-SSH relay uses.
//   - Parses the browser's Guacamole "key" instructions (keysym, pressed) and
//     writes keystroke audit events (type 2, flags 2, JSON 'nt-audit-event')
//     so keystrokes (including Tab/Enter/arrows) are visible in the UI.
//   - On close, writes the end record (type 3) and dispatches the recording
//     event + Started/Left Web-RDP session events (msgid 150/125).
//
// NT Session Policy (Wallix-style, resolved from ntpolicy.js):
//   - Blocked key combinations (e.g. Ctrl+Shift+Esc for Task Manager) are
//     filtered browser->guacd; the browser shows a warning banner.
//   - restrictedApp launches the session into a single application (RemoteApp).
//   - clipboard policy enables/disables guacamole copy/paste.
//   - Idle timeout: no key/mouse input for idleMinutes disconnects the session,
//     with a countdown warning banner (NTIDLE instruction) before it fires.

module.exports.CreateGuacdRelay = function (parent, db, ws, req, args, domain) {
    const Net = require('net');
    const recordingEntry = require('./meshrelay.js').recordingEntry;
    const ntprovision = require('./ntprovision.js');
    const ntpolicy = require('./ntpolicy.js');
    const ntocr = require('./ntocr.js');

    const GUACD_HOST = '127.0.0.1';
    const GUACD_PORT = 4822;
    const PROTOCOL_WEBRDP = 201;   // relay-log protocol id for Web-RDP sessions
    const REC_PROTOCOL = 2;        // recording protocol id = Desktop

    // The 88 GUAC_RDP_CLIENT_ARGS in the exact order guacd expects them.
    const ARGS = [
        'hostname', 'port', 'timeout', 'domain', 'username', 'password', 'width', 'height',
        'initial-program', 'color-depth', 'disable-audio', 'enable-printing', 'printer-name',
        'enable-drive', 'drive-name', 'drive-path', 'create-drive-path', 'disable-download', 'disable-upload',
        'console', 'console-audio', 'server-layout', 'security', 'ignore-cert', 'cert-tofu', 'cert-fingerprints',
        'disable-auth', 'remote-app', 'remote-app-dir', 'remote-app-args', 'static-channels', 'client-name',
        'enable-wallpaper', 'enable-theming', 'enable-font-smoothing', 'enable-full-window-drag',
        'enable-desktop-composition', 'enable-menu-animations', 'disable-bitmap-caching', 'disable-offscreen-caching',
        'disable-glyph-caching', 'disable-gfx', 'preconnection-id', 'preconnection-blob', 'timezone', 'enable-sftp',
        'sftp-hostname', 'sftp-host-key', 'sftp-port', 'sftp-timeout', 'sftp-username', 'sftp-password',
        'sftp-private-key', 'sftp-passphrase', 'sftp-public-key', 'sftp-directory', 'sftp-root-directory',
        'sftp-server-alive-interval', 'sftp-disable-download', 'sftp-disable-upload', 'recording-path', 'recording-name',
        'recording-exclude-output', 'recording-exclude-mouse', 'recording-exclude-touch', 'recording-include-keys',
        'create-recording-path', 'recording-write-existing', 'resize-method', 'enable-audio-input', 'enable-touch',
        'read-only', 'gateway-hostname', 'gateway-port', 'gateway-domain', 'gateway-username', 'gateway-password',
        'load-balance-info', 'disable-copy', 'disable-paste', 'wol-send-packet', 'wol-mac-addr', 'wol-broadcast-addr',
        'wol-udp-port', 'wol-wait-time', 'force-lossless', 'normalize-clipboard'
    ];

    function elem(s) {
        s = (s == null) ? '' : String(s);
        return Buffer.byteLength(s, 'utf8') + '.' + s;
    }

    function instructionParts(op, parts) {
        return [elem(op)].concat(parts.map(elem)).join(',') + ';';
    }

    function opcodeOf(inst) {
        const dot = inst.indexOf('.');
        if (dot < 0) return null;
        const len = parseInt(inst.substring(0, dot), 10);
        if (isNaN(len)) return null;
        return inst.substring(dot + 1, dot + 1 + len);
    }

    // Parse a single Guacamole instruction (including trailing ';') into its
    // length-prefixed elements. Returns an array of strings: [op, arg1, ...].
    function parseInstruction(inst) {
        const parts = [];
        let p = 0;
        while (p < inst.length) {
            if (inst[p] === ';') break;
            const dot = inst.indexOf('.', p);
            if (dot < 0) break;
            const len = parseInt(inst.substring(p, dot), 10);
            if (isNaN(len)) break;
            const start = dot + 1;
            parts.push(inst.substring(start, start + len));
            p = start + len;
            if (inst[p] === ',') p++;
        }
        return parts;
    }

    // Map a Guacamole X11 keysym (decimal) to a textual audit representation
    // matching what the Web-SSH terminal records (Enter->\r, Tab->\t, arrows
    // -> ESC sequences). Returns null if the keysym should not be recorded.
    function keysymToText(keysym) {
        if (keysym >= 32 && keysym <= 126) return String.fromCharCode(keysym); // printable ASCII
        switch (keysym) {
            case 65288: return '\x7f';      // Backspace
            case 65289: return '\t';        // Tab
            case 65293: return '\r';        // Return / Enter
            case 65421: return '\r';        // Keypad Enter
            case 65307: return '\x1b';      // Escape
            case 65360: return '\x1b[H';    // Home
            case 65361: return '\x1b[D';    // Left
            case 65362: return '\x1b[A';    // Up
            case 65363: return '\x1b[C';    // Right
            case 65364: return '\x1b[B';    // Down
            case 65365: return '\x1b[5~';   // PageUp
            case 65366: return '\x1b[6~';   // PageDown
            case 65367: return '\x1b[F';    // End
            case 65379: return '\x1b[2~';   // Insert
            case 65535: return '\x1b[3~';   // Delete
        }
        if (keysym >= 65470 && keysym <= 65481) return '[F' + (keysym - 65469) + ']'; // F1-F12
        return null;
    }

    // Enforce maxrecordings / maxrecordingsizemegabytes / maxrecordingdays
    // for these guacd recordings, mirroring the meshrelay.js cleanup behaviour.
    function cleanUpRecordings() {
        try {
            if ((parent.cleanUpRecordingsActive === true) || !domain.sessionrecording) return;
            const sr = domain.sessionrecording;
            if ((typeof sr.maxrecordings != 'number') && (typeof sr.maxrecordingsizemegabytes != 'number') && (typeof sr.maxrecordingdays != 'number')) return;
            parent.cleanUpRecordingsActive = true;
            setTimeout(function () {
                const recPath = sr.filepath || parent.parent.recordpath;
                parent.parent.fs.readdir(recPath, function (err, files) {
                    if ((err != null) || (files == null)) { delete parent.cleanUpRecordingsActive; return; }
                    const now = Date.now();
                    const recfiles = [];
                    for (let i in files) {
                        if (files[i].endsWith('.mcrec')) {
                            const j = files[i].indexOf('-');
                            if (j > 0) {
                                let stats = null;
                                try { stats = parent.parent.fs.statSync(parent.parent.path.join(recPath, files[i])); } catch (ex) { }
                                if (stats != null) recfiles.push({ n: files[i], r: files[i].substring(j + 1), s: stats.size, t: stats.mtimeMs });
                            }
                        }
                    }
                    recfiles.sort(function (a, b) { return (a.r < b.r) ? 1 : ((a.r > b.r) ? -1 : 0); });
                    let totalFiles = 0, totalSize = 0;
                    for (let i in recfiles) {
                        let overQuota = false;
                        if ((typeof sr.maxrecordings == 'number') && (sr.maxrecordings > 0) && (totalFiles >= sr.maxrecordings)) overQuota = true;
                        else if ((typeof sr.maxrecordingsizemegabytes == 'number') && (sr.maxrecordingsizemegabytes > 0) && (totalSize >= (sr.maxrecordingsizemegabytes * 1048576))) overQuota = true;
                        else if ((typeof sr.maxrecordingdays == 'number') && (sr.maxrecordingdays > 0) && (((now - recfiles[i].t) / 1000 / 60 / 60 / 24) >= sr.maxrecordingdays)) overQuota = true;
                        if (overQuota) { try { parent.parent.fs.unlinkSync(parent.parent.path.join(recPath, recfiles[i].n)); } catch (ex) { } }
                        totalFiles++;
                        totalSize += recfiles[i].s;
                    }
                    delete parent.cleanUpRecordingsActive;
                });
            }, 500);
        } catch (ex) { }
    }

    const obj = {};
    obj.ws = ws;
    obj.guacd = null;
    obj.closed = false;
    obj.startTime = Date.now();
    obj.handshakeDone = false;
    obj.sessionid = null;
    obj.userid = null;
    obj.username = null;
    obj.nodeid = null;
    obj.meshid = null;
    obj.name = null;
    obj.icon = null;
    obj.logfile = null;
    obj.instBuf = '';
    obj.mouseBuf = '';
    obj.lastMouseTime = 0;
    obj.lastMouseMask = -1;
    obj.startEventDone = false;
    obj.endEventDone = false;
    obj.recordingEnabled = false;
    obj.recQueue = [];
    obj.recWriting = false;
    obj.recFinishing = false;
    obj.recEndWritten = false;

    // Wallix $ocr: window-title detection. Reconstructs the default framebuffer
    // from the guacd->browser graphical instructions and OCRs the title strip,
    // so mouse-only window launches (e.g. right-click taskbar -> Task Manager)
    // that emit no keystroke are still caught by session policy.
    obj.ocr = null;

    // ---- Live session registry (Wallix-style audit panel) ----
    // Each active session registers itself on the webserver's global map so the
    // admin's Live Sessions panel can list it, watch it silently, and disconnect
    // it. Silent watchers (admin read-only copies of the guacd->browser stream)
    // are attached via the ntlive.ashx endpoint which calls obj.addLiveWatcher().
    // The watcher set lives here (on the relay object) so it is naturally torn
    // down when the session ends.
    obj.liveWatchers = [];       // array of WebSocket objects (admin silent watchers)
    obj.watcherSyncTimer = null; // periodic 4.sync broadcaster for live watchers
    obj.lastMouseX = -1;         // last known operator mouse x (from browser -> guacd)
    obj.lastMouseY = -1;         // last known operator mouse y
    obj.lastMouseMask = 0;       // last known mouse button mask
    obj.liveRegistered = false;
    obj.registerLiveSession = function () {
        try {
            if (obj.liveRegistered) return;
            if ((obj.sessionid == null) || (obj.userid == null) || (obj.nodeid == null)) return;
            const server = parent; // the webserver obj
            if (server == null) return;
            if (server.ntLiveSessions == null) server.ntLiveSessions = {};
            const startTime = obj.startTime || Date.now();
            server.ntLiveSessions[obj.sessionid] = {
                sessionid: obj.sessionid,
                userid: obj.userid,
                username: obj.username || ((parent.users != null && parent.users[obj.userid] != null) ? parent.users[obj.userid].name : null),
                nodeid: obj.nodeid,
                devicename: obj.name || null,
                icon: obj.icon || null,
                meshid: obj.meshid || null,
                startTime: startTime,
                protocol: REC_PROTOCOL,
                relay: obj
            };
            obj.liveRegistered = true;
        } catch (ex) { }
    };
    obj.unregisterLiveSession = function () {
        try {
            if (!obj.liveRegistered) return;
            obj.liveRegistered = false;
            const server = parent;
            if ((server != null) && (server.ntLiveSessions != null) && (obj.sessionid != null)) {
                delete server.ntLiveSessions[obj.sessionid];
            }
        } catch (ex) { }
    };
    // Guarantee that live watchers keep compositing/flushing: the stock
    // Guacamole.Client only advances out of WAITING and only flushes its
    // display to the canvas when it receives a "sync" instruction, and (in raw
    // connect mode) it never generates syncs of its own. It relies on the
    // guacd->browser stream for syncs, which may go quiet when the user's
    // session is idle. Broadcast a lightweight sync to every watcher on a fixed
    // cadence so the watched desktop updates continuously even when the source
    // session is not emitting screen deltas.
    obj.ensureWatcherSyncTimer = function () {
        if (obj.watcherSyncTimer != null) return;
        obj.watcherSyncTimer = setInterval(function () {
            try {
                if (obj.closed) {
                    if (obj.watcherSyncTimer != null) { clearInterval(obj.watcherSyncTimer); obj.watcherSyncTimer = null; }
                    return;
                }
                if (obj.liveWatchers.length === 0) return;
                for (let i = obj.liveWatchers.length - 1; i >= 0; i--) {
                    try {
                        const w = obj.liveWatchers[i];
                        if ((w == null) || (w.readyState !== 1)) { obj.liveWatchers.splice(i, 1); continue; }
                        w.send('4.sync,1.0,1.0;');
                    } catch (e) { obj.liveWatchers.splice(i, 1); }
                }
            } catch (ex) { }
        }, 1000);
    };

    // Broadcast one guacd->browser instruction to every attached silent watcher,
    // then drop any watcher whose socket is no longer open.
    obj.broadcastToWatchers = function (inst) {
        if (obj.liveWatchers.length === 0) return;
        const data = inst == null ? '' : String(inst);
        for (let i = obj.liveWatchers.length - 1; i >= 0; i--) {
            try {
                const w = obj.liveWatchers[i];
                if ((w == null) || (w.readyState !== 1)) { obj.liveWatchers.splice(i, 1); continue; }
                w.send(data);
            } catch (e) { obj.liveWatchers.splice(i, 1); }
        }
    };
    // Admin asks to silently watch this live session: attach the watcher socket
    // and immediately flush the current framebuffer state (the last known size +
    // the buffered frame body) so the watcher's screen is populated without
    // waiting for the next screen update.
    obj.addLiveWatcher = function (watcherWs) {
        try {
            if ((watcherWs == null) || (watcherWs.readyState !== 1)) return false;
            obj.liveWatchers.push(watcherWs);

            // The watcher page uses a stock Guacamole.Client, which in raw-connect
            // mode enters the WAITING state and will not advance to CONNECTED (and
            // therefore will not keep flushing incoming delta frames) until it
            // receives a "sync" echo. The watcher is read-only, so we answer its
            // own protocol keepalives/syncs here rather than forwarding anything
            // to guacd (which would corrupt the live user session).
            try {
                watcherWs.once('message', function () {});
                watcherWs.on('message', function (data) {
                    try {
                        if (watcherWs.readyState !== 1) return;
                        if (typeof data === 'string') {
                            // Guacamole.Client emits "sync" and "nop" as text
                            // instructions; echo them straight back so its
                            // throttling state machine stays in sync and keeps
                            // pulling/rendering the delta stream.
                            var text = data;
                        } else {
                            text = (Buffer.isBuffer(data)) ? data.toString('utf8') : String(data);
                        }
                        var buf = '', idx;
                        // Buffer partial instructions across frames (echo every
                        // complete ";"-terminated instruction).
                        for (var i = 0; i < text.length; i++) {
                            buf += text.charAt(i);
                            if (text.charAt(i) === ';') {
                                var inst = buf; buf = '';
                                var dot = inst.indexOf('.');
                                if (dot < 0) { continue; }
                                var len = parseInt(inst.substring(0, dot), 10);
                                if (isNaN(len)) { continue; }
                                var op = inst.substring(dot + 1, dot + 1 + len);
                                if (op === 'sync' || op === 'nop') {
                                    watcherWs.send(inst);
                                }
                            }
                        }
                    } catch (e) { }
                });
            } catch (e) { }

            // Flush the current virtual-screen state if the framebuffer (via the
            // $ocr pipeline) has a known size and buffered body.
            try {
                if (obj.ocr != null && typeof obj.ocr.flushTo === 'function') {
                    obj.ocr.flushTo(watcherWs);
                }
            } catch (e) { }

            // Seed the watcher with the current remote cursor shape + copy region
            // (declared size + bitmap + cursor instruction). Without this the
            // watcher's cursor canvas stays empty (0x0), so no cursor is drawn.
            try {
                if (obj.ocr != null && typeof obj.ocr.flushCursorTo === 'function') {
                    obj.ocr.flushCursorTo(watcherWs);
                }
            } catch (e) { }

            // Seed the watcher with the operator's current pointer position via a
            // server->client "mouse" instruction (the read-only watcher does not
            // send mouse input, and the remote cursor position is only ever carried
            // browser->guacd, so we mirror it here to keep the cursor in sync).
            try {
                if (watcherWs.readyState === 1 && obj.lastMouseX >= 0 && obj.lastMouseY >= 0) {
                    watcherWs.send(instructionParts('mouse', [String(obj.lastMouseX), String(obj.lastMouseY), String(obj.lastMouseMask)]));
                }
            } catch (e) { }

            // Kick the stock Guacamole.Client out of WAITING and into CONNECTED
            // (and flush its display) by sending an immediate "sync". Without
            // this the client renders only the initial flush frame and then
            // freezes, never processing subsequent delta instructions.
            try {
                if (watcherWs.readyState === 1) { watcherWs.send('4.sync,1.0,1.0;'); }
            } catch (e) { }

            // Start the periodic sync broadcaster so the watcher keeps flushing.
            try { obj.ensureWatcherSyncTimer(); } catch (e) { }
        } catch (ex) { return false; }
        return true;
    };

    // Send a human-readable status line to the browser using the Guacamole
    // "name" instruction (Guacamole.Client dispatches it to client.onname).
    // Used to show provisioning progress before the desktop connects.
    obj.sendStatus = function (msg) {
        try {
            if (obj.ws && (obj.ws.readyState === 1)) {
                obj.ws.send(instructionParts('name', [msg == null ? '' : String(msg)]));
            }
        } catch (ex) { }
    };

    // ---- NT Session Policy: agentless-Windows restrict-apps watchdog ----
    // No MeshAgent on the target: install the per-session watchdog over WinRM
    // (TCP 5985, NTLM) when it is reachable. The watchdog force-kills
    // blacklisted processes and raises a "blocked" notice with msg.exe so it
    // appears in the user's RDP session. If WinRM is unreachable the session
    // still connects with browser-side keystroke blocking only.
    const POWERSHELL_PATH = 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe';

    function psEncode(script) { return Buffer.from(script, 'utf16le').toString('base64'); }

    // One-time elevation helper for full-enforcement setup. The registry
    // policy only affects NETWORK logons (WinRM/SMB); interactive and local
    // RDP logons are unchanged, and the watchdog itself only exists while an
    // NTCD session is open. Runs over WinRM, writes two small scripts and
    // starts an interactive task that raises a single UAC consent prompt.
    function buildElevationHelper(user, safeSess) {
        const safe = String(safeSess || 'session').replace(/[^A-Za-z0-9@$_-]/g, '_').substring(0, 40);
        const taskName = 'NTPrep_' + safe;
        const u = String(user || '').replace(/["\\]/g, '');
        const CRLF = '\r\n';
        return [
            '$d=$env:ProgramData+"\\nt-pwatch\\";New-Item -ItemType Directory -Force $d|Out-Null',
            '$r="HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Policies\\System"',
            // Silent attempt: succeeds only if this token is already elevated.
            'New-ItemProperty -Path $r -Name LocalAccountTokenFilterPolicy -Value 1 -PropertyType DWord -Force -EA 0|Out-Null',
            'if(Get-ItemProperty $r -Name LocalAccountTokenFilterPolicy -EA 0){"ALREADY_SET"}else{',
            "$p=@'" + CRLF + 'New-ItemProperty -Path "HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Policies\\System" -Name LocalAccountTokenFilterPolicy -Value 1 -PropertyType DWord -Force' + CRLF + "'@;Set-Content ($d+\"prep.ps1\") $p",
            "$l=@'" + CRLF + 'msg * "Click Yes on the administrator prompt to enable full NTCD session policy (one time)."' + CRLF + 'Start-Process powershell -Verb RunAs -ArgumentList "-NoProfile","-WindowStyle","Hidden","-File","C:\\ProgramData\\nt-pwatch\\prep.ps1"' + CRLF + "'@;Set-Content ($d+\"launch.ps1\") $l",
            'schtasks /Create /TN "' + taskName + '" /TR "powershell -NoProfile -WindowStyle Hidden -File C:\\ProgramData\\nt-pwatch\\launch.ps1" /SC ONCE /ST 23:59 /RU "' + u + '" /IT /F 2>$null|Out-Null',
            'schtasks /Run /TN "' + taskName + '" 2>$null|Out-Null',
            '"CONSENT_PROMPTED"',
            '}'
        ].join(CRLF);
    }

    function buildWindowsWatchdogScripts(wd) {
        // Wallix-style agentless-Windows watchdog, injected into the interactive
        // RDP session via schtasks /IT (VBS-hidden PowerShell). It kills the
        // blacklisted processes of this session and pops a notice with msg.exe,
        // and it exits as soon as the session goes away. Prefer an elevated task
        // (/RL HIGHEST) so UAC-auto-elevated apps (Task Manager) can be killed
        // too; falls back to a standard task when the token is filtered.
        //
        // The script is kept COMPACT: it is shipped through the WinRM command
        // line (powershell -EncodedCommand, UTF-16 = 2.67x), and Windows caps a
        // command line at 8191 characters.
        const user = String(wd.cred.username || '').replace(/["\\]/g, '');
        const safe = String(wd.session || 'session').replace(/[^A-Za-z0-9@$_-]/g, '_').substring(0, 40);
        const taskName = 'NTPwatch_' + safe;
        const names = wd.names.map(function (n) { return "'" + String(n).replace(/'/g, "''") + "'"; }).join(',');
        const CRLF = '\r\n';
        const watchScript = [
            '$names=@(' + names + ');$lp=@{};$miss=0;$s=(Get-Process -Id $PID).SessionId',
            '$d=$env:ProgramData+"\\nt-pwatch\\";Set-Content ($d+"' + safe + '.pid") $PID',
            'for($i=0;$i -lt 21600;$i++){',
            ' if(-not(Get-Process explorer -EA 0)){$miss++;if($miss -gt 15){break}}else{$miss=0}',
            ' foreach($n in $names){',
            '  Get-Process -Name $n -EA 0|?{($_.SessionId -eq $s)-and($_.Id -ne $PID)}|%{',
            '   $ok=Stop-Process -Id $_.Id -Force -EA 0 -PassThru;$t=Get-Date',
            '   if((-not $lp[$n])-or(($t-$lp[$n]).TotalSeconds -gt 10)){$lp[$n]=$t;',
            '    if($ok){msg * ($n+".exe was blocked by NTCD session policy.")}else{msg * ($n+".exe is restricted by NTCD session policy, but it runs elevated and could not be terminated.")}}}',
            ' }',
            ' Start-Sleep 2',
            '}',
            'Remove-Item ($d+"' + safe + '.pid") -Force -EA 0'
        ].join(CRLF);
        const vbsLiteral = [
            'Set sh = CreateObject("WScript.Shell")',
            'sh.Run "powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File " & Chr(34) & "C:\\ProgramData\\nt-pwatch\\' + safe + '.ps1" & Chr(34), 0, False'
        ].join(CRLF);
        const createTask = 'schtasks /Create /TN "' + taskName + '" /TR "wscript.exe C:\\ProgramData\\nt-pwatch\\' + safe + '.vbs" /SC ONCE /ST 23:59 /RU "' + user + '" /IT';
        const phase1 = [
            '$d=$env:ProgramData+"\\nt-pwatch\\";New-Item -ItemType Directory -Force $d|Out-Null',
            "$w=@'" + CRLF + watchScript + CRLF + "'@;Set-Content ($d+\"" + safe + ".ps1\") $w",
            "$v=@'" + CRLF + vbsLiteral + CRLF + "'@;Set-Content ($d+\"" + safe + ".vbs\") $v",
            createTask + ' /RL HIGHEST /F 2>$null|Out-Null',
            'if(-not(schtasks /Query /TN "' + taskName + '" 2>$null)){' + createTask + ' /F 2>$null|Out-Null}',
            'schtasks /Run /TN "' + taskName + '" 2>$null|Out-Null;Start-Sleep 3',
            '$r=Get-Process powershell,wscript -EA 0|?{$_.SessionId -ne 0}',
            'if(-not $r){schtasks /Run /TN "' + taskName + '" 2>$null|Out-Null;Start-Sleep 2;$r=Get-Process powershell,wscript -EA 0|?{$_.SessionId -ne 0}}',
            '$x=(schtasks /Query /TN "' + taskName + '" /XML 2>$null)-join ""',
            'if($r){"INSTALL_OK elevated="+($x -match "HighestAvailable")}else{"INSTALL_FAILED watchdog-not-running"}'
        ].join(CRLF);
        const kill = [
            '$d=$env:ProgramData+"\\nt-pwatch\\";$p=Get-Content ($d+"' + safe + '.pid") -EA 0',
            'if($p){Stop-Process -Id ([int]$p) -Force -EA 0}',
            'Get-Process wscript,powershell -EA 0|?{$_.SessionId -ne 0}|Stop-Process -Force -EA 0',
            'schtasks /Delete /TN "' + taskName + '" /F 2>$null',
            'Remove-Item ($d+"' + safe + '.ps1"),($d+"' + safe + '.vbs"),($d+"' + safe + '.pid") -Force -EA 0',
            '"CLEANUP_DONE"'
        ].join(CRLF);
        return { phase1: phase1, kill: kill };
    }

    // ---- Agentless-Windows in-session watchdog: RDP "initial-program" ----
    // Instead of requiring WinRM (which needs a local-admin account and fails
    // with "Access is denied" for standard users), the watchdog is injected as
    // the RDP alternate shell (guacamole "initial-program"). This runs with the
    // SAME credential the RDP connection already authenticated, entirely inside
    // the interactive user session, with no admin rights. The encoded command:
    //   (1) launches explorer.exe so the normal desktop appears, and
    //   (2) runs the force-kill loop for the blacklisted processes, raising a
    //       "blocked" popup (msg.exe) in that session, and
    //   (3) terminates itself as soon as the RDP session is no longer "Active"
    //       (disconnect/logoff) so the block never outlives the NTCD session.
    // Returns the full command line string to use as guacd "initial-program".
    function buildWindowsInitialProgram(blacklist) {
        const names = blacklist.map(function (n) { return "'" + String(n).replace(/'/g, "''") + "'"; }).join(',');
        // Watchdog body (run DETACHED + hidden): force-kills blacklisted processes
        // in THIS session, shows a popup, and self-terminates when the session is no
        // longer active (disconnect/logoff). Writes its PID to a marker file. No
        // admin needed: it only kills processes owned by the same interactive user.
        const watchdog = [
            "$ErrorActionPreference = 'SilentlyContinue'",
            "$names = @(" + names + ")",
            "try { $mySession = (Get-Process -Id $PID).SessionId } catch { $mySession = 1 }",
            "try { Set-Content -Path ($env:ProgramData + '\\nt-pwatch\\initial-program.pid') -Value $PID } catch { }",
            "$lastPop = @{}",
            "for ($i = 0; $i -lt 21600; $i++) {",
            "  try {",
            "    $sess = qwinsta 2>$null | Where-Object { $_ -match ('^[ >]\\s*' + $mySession + '\\s') } | Select-Object -First 1",
            "    $active = ($sess -ne $null) -and ($sess -match 'Active|Conn')",
            "  } catch { $active = $true }",
            "  if (-not $active) { break }",
            "  foreach ($n in $names) {",
            "    $found = Get-Process -Name $n -ErrorAction SilentlyContinue | Where-Object { ($_.SessionId -eq $mySession) -and ($_.Id -ne $PID) }",
            "    foreach ($p in $found) {",
            "      try { Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue } catch { }",
            "      $now = Get-Date",
            "      if ((-not $lastPop.ContainsKey($n)) -or (($now - $lastPop[$n]).TotalSeconds -gt 10)) {",
            "        $lastPop[$n] = $now",
            "        try { msg * ($n + '.exe was blocked by NTCD session policy.') } catch { }",
            "      }",
            "    }",
            "  }",
            "  Start-Sleep -Seconds 2",
            "}",
            "try { Remove-Item -Path ($env:ProgramData + '\\nt-pwatch\\initial-program.pid') -Force -ErrorAction SilentlyContinue } catch { }"
        ].join('\r\n');
        const wb64 = Buffer.from(watchdog, 'utf16le').toString('base64');
        // Alternate-shell wrapper: (1) spawn the watchdog detached + hidden so its
        // console never appears, (2) launch the REAL shell (explorer.exe) as the
        // foreground shell so the desktop/taskbar/Start menu render normally (no
        // black screen), and (3) wait on explorer so the session stays alive. On
        // disconnect explorer exits and the session logs off cleanly.
        const wrapper = [
            "$ErrorActionPreference = 'SilentlyContinue'",
            "try { New-Item -ItemType Directory -Force -Path ($env:ProgramData + '\\nt-pwatch') | Out-Null } catch { }",
            "try { Start-Process -FilePath 'powershell.exe' -ArgumentList @('-NoProfile','-ExecutionPolicy','Bypass','-WindowStyle','Hidden','-EncodedCommand','" + wb64 + "') -WindowStyle Hidden } catch { }",
            "Start-Sleep -Seconds 2",
            "try { $exp = Start-Process -FilePath 'explorer.exe' -PassThru } catch { $exp = $null }",
            "if ($exp -ne $null) { try { Wait-Process -Id $exp.Id -ErrorAction SilentlyContinue } catch { } } else { Start-Sleep -Seconds 21600 }"
        ].join('\r\n');
        const b64 = Buffer.from(wrapper, 'utf16le').toString('base64');
        return 'powershell.exe -NoProfile -ExecutionPolicy Bypass -EncodedCommand ' + b64;
    }

    // Non-blocking TCP probe: call cb(true) if the port accepts a connection,
    // cb(false) if it is refused/times out.
    obj.probeTcp = function (host, port, timeoutMs, cb) {
        let done = false;
        const sock = Net.connect({ host: host, port: port });
        sock.setTimeout(timeoutMs || 3000);
        sock.once('connect', function () { if (done) return; done = true; sock.destroy(); cb(true); });
        sock.once('timeout', function () { if (done) return; done = true; sock.destroy(); cb(false); });
        sock.once('error', function () { if (done) return; done = true; sock.destroy(); cb(false); });
    };

    // ---- NT Session Policy: key blocking, restricted launch, idle timeout ----
    // Held modifier keys are tracked from every key instruction (including
    // blocked ones) so combos like win+r work even though the win key press
    // itself is never forwarded to guacd.
    obj.policy = null;
    obj.blockedCombos = [];
    obj.heldMods = { ctrl: false, shift: false, alt: false, win: false };
    obj.fwdBuf = '';
    obj.lastActivity = Date.now();
    obj.idleWarned = false;
    obj.idleLeft = null;
    obj.idleTimer = null;
    obj.lastBlockNotice = 0;
    obj.ocrBlockDisconnect = false;  // guards the one-shot OCR "kill" disconnect
    obj.typedBuf = '';          // rolling window of typed printable chars (Wallix $kbd detection)
    obj.typedPatterns = [];     // lowercase process names to detect as typed commands

    obj.updateKeyState = function (parts) {
        if (parts.length < 3) return;
        const keysym = parseInt(parts[1], 10);
        if (isNaN(keysym)) return;
        const pressed = (parts[2] === '1');
        const mod = ntpolicy.KEYMODS[keysym];
        if (mod != null) { obj.heldMods[mod] = pressed; }
    };

    obj.isBlockedKey = function (parts) {
        if (parts.length < 3) return false;
        if (parts[2] !== '1') return false; // only key presses are blocked
        const keysym = parseInt(parts[1], 10);
        if (isNaN(keysym)) return false;
        for (const c of obj.blockedCombos) {
            if (c.trigger != null) {
                if (keysym !== c.trigger) continue;
                let ok = true;
                for (const m in c.mods) { if (c.mods[m] && (obj.heldMods[m] !== true)) { ok = false; break; } }
                if (ok) { obj.blockedKeyNotice(c.label); return true; }
            } else {
                // Modifier-only combo (e.g. "win"): block the modifier press itself.
                const mod = ntpolicy.KEYMODS[keysym];
                if ((mod != null) && c.mods[mod]) { obj.blockedKeyNotice(c.label); return true; }
            }
        }
        return false;
    };

    obj.isBlockedTypedPattern = function (parts) {
        if (parts.length < 3) return false;
        if (parts[2] !== '1') return false; // only on key press
        const keysym = parseInt(parts[1], 10);
        if (isNaN(keysym)) return false;
        return obj.feedTypedPattern(keysym);
    };

    // Inject a key chord into the RDP session (client -> guacd), used to close
    // restricted windows detected by the $ocr pipeline.
    obj.sendKeyChord = function (keysyms) {
        try {
            if (!obj.guacd || !obj.guacd.writable || (obj.handshakeDone !== true)) return false;
            for (const k of keysyms) { obj.guacd.write(instructionParts('key', [String(k[0]), k[1] ? '1' : '0'])); }
            return true;
        } catch (ex) { return false; }
    };

    // Wallix-style $ocr restriction: when a blocked window title is detected,
    // actively CLOSE the window (Esc, then Alt+F4) and only terminate the
    // session if the window keeps coming back. This keeps the operator
    // connected while the policy is enforced.
    obj.ocrAttempts = {};
    obj.ocrBlockNotice = function (title) {
        const now = Date.now();
        const key = String(title).toLowerCase();
        const rec = obj.ocrAttempts[key] || (obj.ocrAttempts[key] = { count: 0, last: 0 });
        obj.sendStatus('NTBLOCK:window "' + title + '" is restricted by session policy');
        if (now - rec.last < 3000) return; // margin on top of the ntocr throttle
        rec.last = now;
        rec.count++;
        try {
            obj.queueRecord(2, 2, JSON.stringify({ type: 'nt-audit-event', action: 'nt-audit-event', kind: 'policy', text: 'Blocked window (OCR): ' + title + ' (attempt ' + rec.count + ')', ts: now, source: 'guacd-relay' }));
        } catch (ex) { }
        if (rec.count <= 3) {
            // Close the window: Escape first (dismiss menus), then Alt+F4.
            obj.sendKeyChord([[65307, true], [65307, false]]);
            setTimeout(function () {
                obj.sendKeyChord([[65513, true], [65473, true], [65473, false], [65513, false]]);
            }, 250);
        } else if (!obj.ocrBlockDisconnect) {
            // Persistent window: fall back to terminating the session.
            obj.ocrBlockDisconnect = true;
            setTimeout(function () { obj.close(); }, 1500);
        }
    };

    obj.blockedKeyNotice = function (label) {
        const now = Date.now();
        if ((now - obj.lastBlockNotice) < 2000) return; // throttle banner spam on key auto-repeat
        obj.lastBlockNotice = now;
        obj.sendStatus('NTBLOCK:' + label + ' is restricted by session policy');
        // Wallix-style audit evidence: record the policy enforcement in the
        // session recording so it appears in the Session Audit activity list.
        try {
            const event = { type: 'nt-audit-event', action: 'nt-audit-event', kind: 'policy', text: 'Blocked: ' + label, ts: Date.now(), source: 'guacd-relay' };
            obj.queueRecord(2, 2, JSON.stringify(event));
        } catch (ex) { }
    };

    // Wallix-style $kbd keystroke-pattern detection. Watches the stream of typed
    // printable characters for a blacklisted process name (e.g. "taskmgr", "cmd")
    // so that typing it into Start search / Win+R / a shell is blocked even when
    // the process auto-elevates and cannot be killed by the watchdog. Mirrors the
    // Wallix "Restriction rules" $kbd: detection (session-content, integrity-independent).
    // Alias map: process name -> text fragments that launch it from the
    // Start menu / Run box / a shell prompt (so "Task Manager" and
    // "Command Prompt" are caught, not just "taskmgr"/"cmd").
    function typedAliases(name) {
        const n = String(name || '').toLowerCase().replace(/\.exe$/i, '').trim();
        if (n.length === 0) return [];
        if (n === 'taskmgr' || n === 'task manager') return ['taskmgr', 'task manager'];
        if (n === 'cmd' || n === 'command prompt') return ['cmd', 'command prompt'];
        if ((n === 'powershell') || (n === 'pwsh')) return ['powershell', 'windows powershell', 'pwsh'];
        if (n === 'regedit') return ['regedit', 'registry editor'];
        if (n === 'mmc') return ['mmc', 'management console'];
        return [n];
    }

    obj.feedTypedPattern = function (keysym) {
        if (obj.typedPatterns.length === 0) { obj.typedBuf = ''; return false; }
        let ch = null;
        if (keysym >= 32 && keysym <= 126) {
            // Skip text typed while a modifier other than shift is held (shortcuts).
            if (obj.heldMods.ctrl || obj.heldMods.alt || obj.heldMods.win) { return false; }
            ch = String.fromCharCode(keysym);
        } else if (keysym === 65293 || keysym === 65421) {
            // Enter finalizes the typed token.
            ch = '\n';
        }
        if (ch == null) return false;
        if (ch === '\n') { obj.typedBuf = ''; return false; }
        obj.typedBuf += ch;
        if (obj.typedBuf.length > 96) { obj.typedBuf = obj.typedBuf.substring(obj.typedBuf.length - 96); }
        // Test immediately so we can block before Enter is pressed. A match must
        // sit at the end of the buffer and start at a word boundary.
        const buf = obj.typedBuf.toLowerCase();
        for (const pat of obj.typedPatterns) {
            const idx = buf.lastIndexOf(pat);
            if ((idx >= 0) && ((idx + pat.length) === buf.length)) {
                const before = (idx === 0) ? '' : buf.charAt(idx - 1);
                if ((before === '') || !/[a-z0-9]/.test(before)) {
                    obj.blockedKeyNotice(pat + ' was blocked by NTCD session policy (typed)');
                    obj.typedBuf = '';
                    return true;
                }
            }
        }
        return false;
    };

    // Wallix-style launch-path blocking: a right-click on the taskbar (or the
    // Start button corner) opens the context menu that offers Task Manager, a
    // path that emits no keystroke. Drop right-button events in the bottom
    // strip so the menu never opens. Only active while a blacklist is set.
    obj.isBlockedMouseAction = function (parts) {
        if ((obj.policy == null) || (obj.processBlacklist == null) || (obj.processBlacklist.length === 0)) return false;
        if (parts.length < 4) return false;
        const y = parseInt(parts[2], 10);
        const mask = parseInt(parts[3], 10);
        if (isNaN(y) || isNaN(mask)) return false;
        if ((mask & 2) === 0) return false; // no right button held
        // Bottom 64px = taskbar strip (any screen size).
        let screenH = 800;
        try { screenH = obj.connectHeight || 800; } catch (ex) { }
        if (y >= (screenH - 64)) {
            obj.blockedKeyNotice('taskbar context menu');
            return true;
        }
        return false;
    };

    obj.resetActivity = function () {
        obj.lastActivity = Date.now();
        if (obj.idleWarned) { obj.idleWarned = false; obj.idleLeft = null; obj.sendStatus('NTIDLE:-1'); }
    };

    // Idle watchdog: started once the policy is resolved. 3s ticks compare
    // elapsed input inactivity against the policy, send the countdown warning
    // banner and force-close the session when the timeout is reached.
    obj.startIdleTimer = function () {
        if (obj.idleTimer != null) return;
        obj.idleTimer = setInterval(function () {
            try {
                if (obj.closed || (obj.handshakeDone !== true)) return;
                const p = obj.policy;
                if ((p == null) || (p.idleEnabled !== true) || !(p.idleMinutes > 0)) return;
                const idleSec = (Date.now() - obj.lastActivity) / 1000;
                const totalSec = p.idleMinutes * 60;
                if (idleSec >= totalSec) {
                    try {
                        const user = parent.users[obj.userid];
                        const event = { etype: 'relay', action: 'relaylog', domain: domain.id, nodeid: obj.nodeid, userid: obj.userid, username: (user != null) ? user.name : null, sessionid: obj.sessionid, msg: 'Idle timeout: Web-RDP session "' + obj.sessionid + '" was disconnected after ' + p.idleMinutes + ' minute(s) of inactivity.', protocol: PROTOCOL_WEBRDP };
                        parent.parent.DispatchEvent(['*', obj.nodeid, obj.userid, obj.meshid], obj, event);
                    } catch (ex) { }
                    // Record the idle timeout in the recording so the Session
                    // Audit "Activity events" tab shows the disconnect reason.
                    try {
                        obj.queueRecord(2, 2, JSON.stringify({ type: 'nt-audit-event', action: 'nt-audit-event', kind: 'idle', text: 'Idle timeout - disconnected by session policy', ts: Date.now(), source: 'guacd-relay' }));
                    } catch (ex) { }
                    obj.sendStatus('NTIDLE:0');
                    obj.close();
                    return;
                }
                const left = Math.ceil(totalSec - idleSec);
                if (left <= Math.min(p.warnSeconds, 5)) {
                    obj.idleWarned = true;
                    if (left !== obj.idleLeft) { obj.idleLeft = left; obj.sendStatus('NTIDLE:' + left); }
                } else if (obj.idleWarned) {
                    obj.idleWarned = false; obj.idleLeft = null; obj.sendStatus('NTIDLE:-1');
                }
            } catch (ex) { }
        }, 3000);
    };

    obj.dispatchStartEvent = function () {
        if (obj.startEventDone) return;
        obj.startEventDone = true;
        try {
            const user = parent.users[obj.userid];
            const username = (user != null) ? user.name : null;
            const event = { etype: 'relay', action: 'relaylog', domain: domain.id, nodeid: obj.nodeid, userid: obj.userid, username: username, sessionid: obj.sessionid, msgid: 150, msgArgs: [obj.sessionid], msg: 'Started Web-RDP session "' + obj.sessionid + '".', protocol: PROTOCOL_WEBRDP };
            parent.parent.DispatchEvent(['*', obj.nodeid, obj.userid, obj.meshid], obj, event);
        } catch (ex) { console.log(ex); }
    };

    obj.dispatchEndEvent = function () {
        if (obj.endEventDone) return;
        obj.endEventDone = true;
        try {
            if ((!obj.startTime) || (obj.meshid == null)) return;
            const sessionSeconds = Math.round((Date.now() - obj.startTime) / 1000);
            const user = parent.users[obj.userid];
            const username = (user != null) ? user.name : null;
            const event = { etype: 'relay', action: 'relaylog', domain: domain.id, nodeid: obj.nodeid, userid: obj.userid, username: username, sessionid: obj.sessionid, msgid: 125, msgArgs: [sessionSeconds, obj.sessionid], msg: 'Left Web-RDP session "' + obj.sessionid + '" after ' + sessionSeconds + ' second(s).', protocol: PROTOCOL_WEBRDP };
            parent.parent.DispatchEvent(['*', obj.nodeid, obj.userid, obj.meshid], obj, event);
        } catch (ex) { console.log(ex); }
    };

    // Create the .mcrec recording file + metadata header (type 1).
    obj.startRecording = function () {
        try {
            const sr = domain.sessionrecording;
            const enabled = (sr === true) || ((typeof sr === 'object') && ((sr.protocols == null) || (sr.protocols.indexOf(REC_PROTOCOL) >= 0)));
            if (!enabled) return;
            if ((obj.userid == null) || (obj.nodeid == null)) return;
            const sessionUser = parent.users[obj.userid];
            if (sessionUser == null) return;

            let xusername = '';
            if (sessionUser._id) xusername = '-' + parent.common.makeFilename(sessionUser._id.split('/')[2]);
            let xdevicename = '';
            if (obj.name) xdevicename = '-' + parent.common.makeFilename(obj.name);

            const now = new Date(Date.now());
            const xsessionid = obj.sessionid || 'session';
            const recFilename = 'relaysession' + ((domain.id == '') ? '' : '-') + domain.id + '-' + now.getUTCFullYear() + '-' + parent.common.zeroPad(now.getUTCMonth() + 1, 2) + '-' + parent.common.zeroPad(now.getUTCDate(), 2) + '-' + parent.common.zeroPad(now.getUTCHours(), 2) + '-' + parent.common.zeroPad(now.getUTCMinutes(), 2) + '-' + parent.common.zeroPad(now.getUTCSeconds(), 2) + xusername + xdevicename + '-' + xsessionid + '.mcrec';

            let recFullFilename = null;
            if (sr.filepath) {
                try { parent.parent.fs.mkdirSync(sr.filepath, { recursive: true }); } catch (e) { }
                recFullFilename = parent.parent.path.join(sr.filepath, recFilename);
            } else {
                try { parent.parent.fs.mkdirSync(parent.parent.recordpath, { recursive: true }); } catch (e) { }
                recFullFilename = parent.parent.path.join(parent.parent.recordpath, recFilename);
            }

            const metadata = {
                magic: 'MeshCentralRelaySession',
                ver: 1,
                userid: sessionUser._id,
                username: sessionUser.name,
                sessionid: obj.sessionid,
                ipaddr1: (req == null) ? null : req.clientIp,
                ipaddr2: null,
                time: new Date().toLocaleString(),
                protocol: REC_PROTOCOL,
                nodeid: obj.nodeid,
                devicename: obj.name,
                recordformat: 'guacamole'
            };
            if (obj.ntBrowserSession === true) {
                metadata.ntbrowser = true;
                metadata.appid = obj.ntBrowserAppId || null;
            }

            // Queue the metadata header first so the ordered write queue emits it
            // before any GUI frames or keystroke events captured during connect.
            obj.recordingEnabled = true;
            obj.recQueue.push({ type: 1, flags: 0, data: JSON.stringify(metadata) });

            parent.parent.fs.open(recFullFilename, 'w', function (err, fd) {
                if (err != null || obj.closed) {
                    obj.recordingEnabled = false;
                    console.error('[GUACD]', 'GUACD: unable to record to file: ' + recFullFilename);
                    return;
                }
                const logfile = { fd: fd, lock: false, filename: recFullFilename, startTime: Date.now(), size: 0, text: 0, nodeid: obj.nodeid, meshid: obj.meshid, name: obj.name, icon: obj.icon };
                obj.logfile = logfile;
                console.error('[GUACD]', 'GUACD: started recording to file: ' + recFullFilename);
                obj.pumpRecordQueue();
            });
        } catch (ex) {
            console.error('[GUACD]', 'GUACD: recording setup error: ' + ex);
        }
    };

    // Ordered write queue. All recording records (metadata header, GUI frames,
    // keystroke audit events and the end marker) go through here so they are
    // serialized and written to the .mcrec in the correct order even though
    // recordingEntry uses asynchronous fs.write calls.
    obj.queueRecord = function (type, flags, data) {
        if (!obj.recordingEnabled) return;
        obj.recQueue.push({ type: type, flags: flags, data: data });
        obj.pumpRecordQueue();
    };

    obj.pumpRecordQueue = function () {
        if (obj.recWriting) return;
        if (obj.logfile == null) return;
        if (obj.recQueue.length > 0) {
            obj.recWriting = true;
            const item = obj.recQueue.shift();
            recordingEntry(obj.logfile, item.type, item.flags, item.data, function () {
                obj.recWriting = false;
                obj.pumpRecordQueue();
            });
            return;
        }
        if (obj.recFinishing) obj.writeEndRecord();
    };

    // Record one guacd -> browser Guacamole instruction as a binary (type 2,
    // flags 1) record. Replaying these in order reconstructs the desktop screen.
    obj.recordGuiInstruction = function (inst) {
        obj.queueRecord(2, 0, Buffer.from(inst, 'utf8'));
    };

    // Write the end record (type 3), index, and dispatch the recording event.
    obj.writeEndRecord = function () {
        if (obj.recEndWritten) return;
        obj.recEndWritten = true;
        const logfile = obj.logfile;
        obj.logfile = null;
        if (logfile == null) return;
        recordingEntry(logfile, 3, 0, 'MeshCentralMCREC', function (lf, tag) {
            try { parent.parent.fs.closeSync(lf.fd); } catch (e) { }
            console.error('[GUACD]', 'GUACD: finished recording to file: ' + lf.filename);

            if (domain.sessionrecording && domain.sessionrecording.index && domain.sessionrecording.index !== false) {
                try { parent.parent.certificateOperations.acceleratorPerformOperation('indexMcRec', lf.filename); } catch (e) { }
            }

            let sessionLength = null;
            if (lf.startTime != null) sessionLength = Math.round((Date.now() - lf.startTime) / 1000) - 5;

            const basefile = parent.parent.path.basename(lf.filename);
            const event = { etype: 'relay', action: 'recording', domain: domain.id, nodeid: lf.nodeid, msg: 'Finished recording session' + (sessionLength ? (', ' + sessionLength + ' second(s)') : ''), filename: basefile, size: lf.size };
            if (obj.userid) event.userids = [obj.userid];
            event.protocol = REC_PROTOCOL;
            if (obj.ntBrowserSession === true) {
                event.meshname = 'Web Applications';
                event.ntbrowser = true;
                event.appid = obj.ntBrowserAppId || null;
                event.sessionid = obj.sessionid;
            }
            const mesh = parent.meshes[lf.meshid];
            if (mesh != null) { event.meshname = mesh.name; event.meshid = mesh._id; }
            if (lf.startTime) { event.startTime = lf.startTime; event.lengthTime = sessionLength; }
            if (lf.name) event.name = lf.name;
            if (lf.icon) event.icon = lf.icon;
            parent.parent.DispatchEvent(['*', 'recording', lf.nodeid, lf.meshid], obj, event);

            cleanUpRecordings();
        }, { logfile: logfile });
    };

    obj.finishRecording = function () {
        if (obj.recFinishing) return;
        obj.recFinishing = true;
        // Stop accepting new records and let the ordered queue drain. The end
        // record is written by pumpRecordQueue once the queue is empty.
        obj.pumpRecordQueue();
    };

    // Parse browser "key" instructions and write keystroke audit events.
    obj.captureKeys = function (data) {
        try {
            if (!obj.recordingEnabled) return;
            obj.instBuf += data;
            let idx;
            while ((idx = obj.instBuf.indexOf(';')) !== -1) {
                const inst = obj.instBuf.substring(0, idx + 1);
                obj.instBuf = obj.instBuf.substring(idx + 1);
                const parts = parseInstruction(inst);
                if (parts.length >= 3 && parts[0] === 'key' && parts[2] === '1') {
                    const keysym = parseInt(parts[1], 10);
                    if (!isNaN(keysym)) {
                        const text = keysymToText(keysym);
                        if (text != null && text !== '') {
                            const event = { type: 'nt-audit-event', action: 'nt-audit-event', kind: 'input', text: text, ts: Date.now(), source: 'guacd-relay' };
                            obj.queueRecord(2, 2, JSON.stringify(event));
                        }
                    }
                }
            }
        } catch (ex) { }
    };

    // Record browser "mouse" instructions (client -> guacd) as GUI frames so the
    // replay cursor tracks the operator's pointer. Mouse moves are throttled to
    // one record per 50ms to avoid bloating the recording; button state changes
    // (clicks) are always recorded.
    obj.captureMouse = function (data) {
        try {
            if (!obj.recordingEnabled) return;
            obj.mouseBuf += data;
            let idx;
            while ((idx = obj.mouseBuf.indexOf(';')) !== -1) {
                const inst = obj.mouseBuf.substring(0, idx + 1);
                obj.mouseBuf = obj.mouseBuf.substring(idx + 1);
                const parts = parseInstruction(inst);
                if (parts.length < 3 || parts[0] !== 'mouse') continue;
                const x = parseInt(parts[1], 10);
                const y = parseInt(parts[2], 10);
                if (isNaN(x) || isNaN(y)) continue;
                const mask = (parts.length >= 4) ? parseInt(parts[3], 10) : NaN;
                const maskChanged = (!isNaN(mask)) && (mask !== obj.lastMouseMask);
                const now = Date.now();
                if (maskChanged || (now - obj.lastMouseTime) >= 50) {
                    obj.lastMouseTime = now;
                    if (!isNaN(mask)) obj.lastMouseMask = mask;
                    obj.recordGuiInstruction(inst);
                }
            }
        } catch (ex) { }
    };

    // Admin force-disconnect: surface a Wallix-style notice on the user's screen
    // (via a "name" instruction -> client.onname) before tearing the session
    // down, then close. The reason is already recorded to the nt-audit-event
    // stream by the caller (meshuser ntDisconnectSession).
    obj.disconnectWithReason = function (reason) {
        const msg = 'NTDISCONNECT:' + (reason || 'Disconnected by administrator');
        try {
            if (obj.ws && obj.ws.readyState === 1) {
                obj.ws.send(instructionParts('name', [msg]));
            }
        } catch (e) { }
        // Give the client a beat to render the notice, then tear down.
        setTimeout(function () { obj.close('disconnect'); }, 600);
    };

    obj.close = function (arg) {
        if (obj.closed) return;
        obj.closed = true;
        // Phase 2: post-use rotation (if the credential's policy enables it).
        try {
            if ((obj.vaultRotationInfo != null) && (obj.vaultRotationFired !== true)) {
                obj.vaultRotationFired = true;
                require('./ntrotation.js').onSessionEnd(parent.parent.datapath, obj.vaultRotationInfo);
                obj.vaultRotationInfo = null;
            }
        } catch (e) { }
        try { if ((obj.ntAccessSessionToken != null)) { require('./ntaccess.js').unregisterSession(obj.ntAccessSessionToken); obj.ntAccessSessionToken = null; } } catch (e) { }
        try { if (obj.idleTimer != null) { clearInterval(obj.idleTimer); obj.idleTimer = null; } } catch (e) { }
        try { if (obj.watcherSyncTimer != null) { clearInterval(obj.watcherSyncTimer); obj.watcherSyncTimer = null; } } catch (e) { }
        // Notify silent watchers the session ended (they close their stream).
        try {
            for (let i = obj.liveWatchers.length - 1; i >= 0; i--) {
                try { obj.liveWatchers[i].close(); } catch (e) { }
            }
            obj.liveWatchers = [];
        } catch (e) { }
        try { if (obj.ocr != null) { obj.ocr.destroy(); obj.ocr = null; } } catch (e) { }
        try { if (obj.driveToken && parent.ntDriveSessions) { delete parent.ntDriveSessions[obj.driveToken]; } } catch (e) { }
        try { obj.stopProcessWatchdog(); } catch (e) { }
        obj.dispatchEndEvent();
        obj.finishRecording();
        try { if (obj.guacd) { obj.guacd.destroy(); obj.guacd = null; } } catch (e) { }
        try { ws.close(); } catch (e) { }
        try { ws.removeAllListeners(); } catch (e) { }
        obj.unregisterLiveSession();
        delete obj.ws;
    };

    // Browser -> guacd (instructions: size, sync, key, mouse, nop, disconnect)
    // The stream is buffered into complete Guacamole instructions so the NT
    // session policy can filter blocked key combos and track input activity
    // before anything reaches guacd.
    ws.on('message', function (data) {
        if (obj.closed) return;
        // Ignore browser instructions until the relay has completed its own
        // guacd handshake. The browser's Guacamole.Client sends an initial
        // 'select' that must NOT be forwarded to guacd (it would corrupt the
        // handshake the relay is performing with server-side credentials).
        if (obj.handshakeDone !== true) return;
        // The ws library normally delivers text frames as Buffer values.
        // Guacamole instructions are UTF-8 text, so normalize before applying
        // session policy; otherwise all key and mouse instructions bypass it.
        if (Buffer.isBuffer(data)) { data = data.toString('utf8'); }
        if (typeof data !== 'string') {
            if (obj.guacd && obj.guacd.writable) { try { obj.guacd.write(data); } catch (e) { } }
            return;
        }
        obj.fwdBuf += data;
        let idx;
        while ((idx = obj.fwdBuf.indexOf(';')) !== -1) {
            const inst = obj.fwdBuf.substring(0, idx + 1);
            obj.fwdBuf = obj.fwdBuf.substring(idx + 1);
            const parts = parseInstruction(inst);
            if (parts.length === 0) continue;
            const op = parts[0];
            if ((op === 'key') || (op === 'mouse')) {
                if (op === 'key') obj.updateKeyState(parts);
                obj.resetActivity();
            }
            if ((op === 'key') && obj.isBlockedKey(parts)) { continue; } // blocked by session policy
            if ((op === 'key') && obj.isBlockedTypedPattern(parts)) { continue; } // Wallix $kbd typed-command block
            if ((op === 'mouse') && obj.isBlockedMouseAction(parts)) { continue; } // taskbar right-click (Task Manager menu)
            if (op === 'key') obj.captureKeys(inst);
            if (op === 'mouse') {
                obj.captureMouse(inst);
                // Track the operator's pointer and mirror it to every silent
                // watcher as a server->client "mouse" instruction so the watched
                // cursor position stays in sync (the stock client repositions its
                // remote cursor on receiving "mouse,x,y,mask").
                try {
                    if (parts.length >= 3) {
                        const mx = parseInt(parts[1], 10);
                        const my = parseInt(parts[2], 10);
                        if (!isNaN(mx) && !isNaN(my)) {
                            obj.lastMouseX = mx; obj.lastMouseY = my;
                            obj.lastMouseMask = (parts.length >= 4) ? parseInt(parts[3], 10) : 0;
                            if (isNaN(obj.lastMouseMask)) obj.lastMouseMask = 0;
                            if (obj.liveWatchers.length > 0) {
                                obj.broadcastToWatchers(instructionParts('mouse', [String(mx), String(my), String(obj.lastMouseMask)]));
                            }
                        }
                    }
                } catch (ex) { }
            }
            if (obj.guacd && obj.guacd.writable) { try { obj.guacd.write(inst); } catch (e) { } }
        }
    });
    ws.on('close', function () { obj.close(); });
    ws.on('error', function () { obj.close(); });

    // Decode the relay authentication cookie.
    obj.cookie = parent.parent.decodeCookie(req.query.auth, parent.parent.loginCookieEncryptionKey);
    if ((obj.cookie == null) || (typeof obj.cookie.nodeid != 'string') || (typeof obj.cookie.userid != 'string')) {
        console.error('[GUACD]', 'GUACD: invalid auth cookie');
        obj.close();
        return obj;
    }
    obj.userid = obj.cookie.userid;
    if (parent.users[obj.userid] == null) {
        console.error('[GUACD]', 'GUACD: unknown user ' + obj.userid);
        obj.close();
        return obj;
    }
    obj.username = parent.users[obj.userid].name;

    // Streamed browser session (NTCD Web Application): guacd attaches to the
    // kiosk Firefox display owned by ntbrowser.js instead of a device.
    if (typeof obj.cookie.ntbrowser === 'string') {
        const ntb = require('./ntbrowser.js');
        const bsession = ntb.get(obj.cookie.ntbrowser);
        if (bsession == null) {
            console.error('[GUACD]', 'GUACD: browser session not found ' + obj.cookie.ntbrowser);
            try { obj.ws.send(instructionParts('error', ['Browser session is no longer available.', '0x300'])); } catch (e) { }
            obj.close();
            return obj;
        }
        ntb.cancelStop(bsession.sid);
        ntb.markAttached(bsession.sid);
        obj.sessionid = bsession.sid;
        obj.nodeid = 'browser/' + bsession.app.id;
        obj.name = bsession.app.name;
        obj.meshid = null;
        obj.ntBrowserSession = true;
        obj.ntBrowserAppId = bsession.app.id;
        try { obj.registerLiveSession(); } catch (exLive) { }
        try {
            const ntocr = require('./ntocr.js');
            obj.ocr = ntocr.CreateNtOcr(function (m) { console.error('[GUACD]', 'GUACD: ' + m); });
            obj.ocr.start([]);
        } catch (exOcr) { console.error('[GUACD] browser OCR init error: ' + exOcr); }
        obj.startRecording();
        // Any keyboard/mouse input keeps the browser session alive.
        const resetActivity = obj.resetActivity;
        obj.resetActivity = function () { resetActivity.call(obj); ntb.touch(bsession.sid); };
        // Keep the browser for a minute after the stream closes so a refresh
        // or reconnect reattaches instead of logging in again.
        const closeRelay = obj.close;
        let browserDetached = false;
        obj.close = function (arg) {
            if (!browserDetached) { browserDetached = true; try { ntb.markDetached(bsession.sid); } catch (e) { } }
            return closeRelay.call(obj, arg);
        };

        let bw = 1280, bh = 800;
        try {
            const qw = parseInt(req.query.w, 10), qh = parseInt(req.query.h, 10);
            if ((qw >= 640) && (qw <= 4096) && (qh >= 480) && (qh <= 4096)) { bw = qw - (qw % 2); bh = qh - (qh % 2); }
        } catch (ex) { }
        const vnc = {
            hostname: bsession.vncHost || '127.0.0.1', port: String(bsession.vncPort),
            password: bsession.vncPassword || '',
            width: String(bw), height: String(bh), dpi: '96', 'color-depth': '24',
            'read-only': 'false', 'swap-red-blue': 'false', cursor: 'local'
        };
        console.error('[GUACD] browser session ' + bsession.sid + ' app=' + bsession.app.name + ' vnc=' + vnc.hostname + ':' + vnc.port + ' size=' + bw + 'x' + bh);
        obj.guacd = Net.connect(GUACD_PORT, GUACD_HOST, function () {
            obj.guacd.write(instructionParts('select', ['vnc']));
        });
        let vbuf = '';
        obj.guacd.on('data', function (chunk) {
            vbuf += chunk.toString('utf8');
            let idx;
            while ((idx = vbuf.indexOf(';')) !== -1) {
                const inst = vbuf.substring(0, idx + 1);
                vbuf = vbuf.substring(idx + 1);
                if (!obj.handshakeDone) {
                    const op = opcodeOf(inst);
                    if (op === 'args') {
                        obj.handshakeDone = true;
                        obj.guacd.write(instructionParts('size', [String(bw), String(bh), '96']));
                        obj.guacd.write(instructionParts('image', ['image/png', 'image/jpeg']));
                        const argNames = parseInstruction(inst).slice(1);
                        const connectArgs = ['VERSION_1_3_0'];
                        for (let gi = 1; gi < argNames.length; gi++) {
                            const an = argNames[gi];
                            connectArgs.push((vnc[an] != null) ? String(vnc[an]) : '');
                        }
                        obj.guacd.write(instructionParts('connect', connectArgs));
                    } else if (op === 'error') {
                        console.error('[GUACD] browser session ' + bsession.sid + ' guacd error: ' + parseInstruction(inst).slice(1).join(' '));
                        if (obj.ws && (obj.ws.readyState === 1)) { obj.ws.send(inst); }
                        obj.close();
                    }
                } else {
                    obj.recordGuiInstruction(inst);
                    try { if (obj.ocr != null) obj.ocr.feed(parseInstruction(inst)); } catch (exFeed) { }
                    if (obj.ws && (obj.ws.readyState === 1)) { obj.ws.send(inst); }
                    // Mirror streamed web-application frames to silent live watchers.
                    obj.broadcastToWatchers(inst);
                }
            }
        });
        obj.guacd.on('error', function (e) {
            console.error('[GUACD] browser session ' + bsession.sid + ' guacd socket error: ' + (e && e.message));
            obj.close();
        });
        obj.guacd.on('close', function () { obj.close(); });
        return obj;
    }

    parent.parent.db.Get(obj.cookie.nodeid, function (err, nodes) {
        if (obj.closed) return;
        if ((err != null) || (nodes == null) || (nodes.length != 1)) {
            console.error('[GUACD]', 'GUACD: invalid device');
            obj.close();
            return;
        }
        const node = parent.common.unEscapeLinksFieldName(nodes[0]);
        obj.nodeid = node._id;
        obj.meshid = node.meshid;
        obj.mtype = node.mtype;
        obj.name = node.name;
        obj.icon = node.icon;

        // Target host / port.
        const host = node.host;
        let port = node.rdpport;
        if (obj.cookie.tcpport != null) { port = obj.cookie.tcpport; }
        if (port == null) { port = 3389; }

        // Session size: match the browser viewport (sent as ?w=&h= by
        // guacamole.htm) so the remote desktop fits without scaling.
        let sessionWidth = 1280, sessionHeight = 800;
        try {
            const qw = parseInt(req.query.w, 10), qh = parseInt(req.query.h, 10);
            if ((qw >= 640) && (qw <= 4096) && (qh >= 480) && (qh <= 4096)) {
                sessionWidth = qw - (qw % 2);
                sessionHeight = qh - (qh % 2);
            }
        } catch (ex) { }

        // Resolve the NTCD session policy (global default + per-device override)
        // and apply it to this session.
        try {
            obj.policy = ntpolicy.resolveForNode(parent.parent.datapath, parent.userGroups, parent.common, obj.nodeid);
            obj.blockedCombos = ntpolicy.combosOf(obj.policy);
            // Wallix $kbd typed-command patterns derived from the process blacklist
            // (strip any ".exe" suffix so "taskmgr.exe" and "taskmgr" both match).
            obj.typedPatterns = [];
            const bl = (obj.policy != null) ? obj.policy.processBlacklist : null;
            if (Array.isArray(bl)) {
                for (const n of bl) {
                    for (const alias of typedAliases(n)) { if (obj.typedPatterns.indexOf(alias) < 0) { obj.typedPatterns.push(alias); } }
                }
            }
            // Wallix $ocr window-title detection: bring the OCR pipeline up for
            // the same process blacklist (title patterns), so mouse-only windows
            // like right-click -> Task Manager are caught. Only started once the
            // guacd stream begins (framebuffer feeds in on image instructions).
            try {
                obj.ocr = ntocr.CreateNtOcr(function (m) { console.error('[GUACD]', 'GUACD: ' + m); });
                obj.ocr.onBlock = function (title) { obj.ocrBlockNotice(title); };
                obj.ocr.start(bl);
            } catch (ex) { console.error('[GUACD]', 'GUACD: ntocr init error: ' + ex); }
        } catch (ex) { console.error('[GUACD]', 'GUACD: policy load error: ' + ex); }
        obj.connectHeight = sessionHeight;
        console.error('[GUACD]', 'GUACD: policy for ' + obj.nodeid + ': ' + JSON.stringify(obj.policy));
        // Session-scoped process blacklist (strip ".exe"); used for the
        // agentless-Windows RDP "initial-program" watchdog (no WinRM/admin).
        obj.processBlacklist = ((obj.policy != null) && (obj.policy.processBlacklist != null)) ?
            obj.policy.processBlacklist
                .map(function (n) { return String(n).trim().replace(/\.exe$/i, ''); })
                .filter(function (n) { return (n !== '') && (n.toLowerCase() !== 'explorer'); }) : [];
        obj.startIdleTimer();
        // Tell the browser client whether clipboard copy/paste is permitted by
        // session policy so its Paste/Copy controls reflect enforcement.
        try { obj.sendStatus('NTCLIP:' + ((obj.policy != null && obj.policy.clipboard === true) ? '1' : '0')); } catch (exClip) { }

        // ---- Restrict apps (process blacklist) in-session watchdog ----
        // Spawns a per-session watchdog on the target that force-kills
        // blacklisted processes while the session is running. Agent devices use
        // the MeshAgent; agentless Linux uses a short-lived SSH connection with
        // the stored (server-side) credentials. Agentless Windows has no
        // enforcement channel yet - keystroke blocking still applies there.
        obj.watchdog = null;
        obj.startProcessWatchdog = function () {
            try {
                const p = obj.policy;
                if ((p == null) || (p.processBlacklist == null) || (p.processBlacklist.length === 0)) return;
                const names = p.processBlacklist;
                const agent = parent.parent.wsagents ? parent.parent.wsagents[obj.nodeid] : null;
                if ((agent != null) && (agent.authenticated == 2) && (agent.agentInfo != null)) {
                    const isWindowsAgent = (node.agent != null) && (((node.agent.id > 0) && (node.agent.id < 5)) || ((node.agent.id > 41) && (node.agent.id < 44)));
                    const wd = isWindowsAgent ? ntpolicy.windowsWatchdog(obj.sessionid, names) : ntpolicy.linuxWatchdog(obj.sessionid, names);
                    try {
                        agent.send(JSON.stringify({ action: 'runcommands', type: isWindowsAgent ? 2 : 3, cmds: wd.startCmd, runAsUser: 0, reply: false }));
                        obj.watchdog = { kind: 'agent', wd: wd, type: isWindowsAgent ? 2 : 3 };
                        console.error('[GUACD]', 'GUACD: process watchdog started via agent for ' + obj.nodeid);
                    } catch (ex) { }
                    return;
                }
                if (isLinux && (sshUser != '') && (sshPass != '')) {
                    const wd = ntpolicy.linuxWatchdog(obj.sessionid, names);
                    const Client = require('ssh2').Client;
                    const conn = new Client();
                    conn.on('ready', function () {
                        conn.exec(wd.startCmd, function (err, stream) {
                            if (err != null) { try { conn.end(); } catch (e) { } return; }
                            stream.on('close', function () { try { conn.end(); } catch (e) { } });
                            stream.on('data', function () { });
                            stream.stderr.on('data', function () { });
                        });
                    });
                    conn.on('error', function () { try { conn.end(); } catch (e) { } });
                    conn.connect({ host: host, port: sshPort, username: sshUser, password: sshPass, readyTimeout: 10000 });
                    obj.watchdog = { kind: 'ssh', wd: wd, host: host, port: sshPort, username: sshUser, password: sshPass };
                    console.error('[GUACD]', 'GUACD: process watchdog started via SSH for ' + obj.nodeid);
                }
            } catch (ex) { console.error('[GUACD]', 'GUACD: watchdog start error: ' + ex); }
        };
        obj.stopProcessWatchdog = function () {
            try {
                const wdt = obj.watchdog;
                if (wdt == null) return;
                obj.watchdog = null;
                if (wdt.kind === 'agent') {
                    const agent = parent.parent.wsagents ? parent.parent.wsagents[obj.nodeid] : null;
                    if (agent != null) { try { agent.send(JSON.stringify({ action: 'runcommands', type: wdt.type, cmds: wdt.wd.killCmd, runAsUser: 0, reply: false })); } catch (ex) { } }
                } else if (wdt.kind === 'ssh') {
                    const Client = require('ssh2').Client;
                    const conn = new Client();
                    conn.on('ready', function () { conn.exec(wdt.wd.killCmd, function (err, stream) { try { conn.end(); } catch (e) { } }); });
                    conn.on('error', function () { try { conn.end(); } catch (e) { } });
                    conn.connect({ host: wdt.host, port: wdt.port, username: wdt.username, password: wdt.password, readyTimeout: 8000 });
                } else if (wdt.kind === 'winrm') {
                    // Remove the watchdog over WinRM (fire and forget).
                    const killScripts = buildWindowsWatchdogScripts(wdt);
                    try {
                        const ntwinrm = require('./ntwinrm.js');
                        ntwinrm.exec({
                            host: wdt.cred.host, port: 5985,
                            username: wdt.cred.username, password: wdt.cred.password, domain: wdt.cred.domain,
                            command: POWERSHELL_PATH + ' -NoProfile -ExecutionPolicy Bypass -EncodedCommand ' + psEncode(killScripts.kill),
                            timeout: 20000
                        }, function () { });
                    } catch (ex) { }
                }
            } catch (ex) { console.error('[GUACD]', 'GUACD: watchdog stop error: ' + ex); }
        };

        // Device credentials live in the "admin vault" (keyed under the site
        // admin, Wallix-style). The connecting user's own credential (if any) is
        // tried first; otherwise we fall back to the admin vault so any user an
        // admin grants device access to can connect without ever seeing the
        // device credential. Keys are matched against both the raw and
        // DB-escaped user id forms.
        const adminVaultId = 'user/' + domain.id + '/admin';
        function findCred(map) {
            if (map == null) return null;
            const ue = parent.common.escapeFieldName(obj.userid);
            const ae = parent.common.escapeFieldName(adminVaultId);
            if (map[obj.userid] != null) return map[obj.userid];
            if (map[ue] != null) return map[ue];
            if (map[adminVaultId] != null) return map[adminVaultId];
            if (map[ae] != null) return map[ae];
            return null;
        }

        // NTCD Credential Vault: bound device credentials are decrypted and
        // injected server-side (the operator never receives the password).
        // Legacy node.rdp / node.ssh fields are only a fallback until the
        // migration strips them from meshcentral.db.
        let vaultRdp = null, vaultSsh = null, vaultCtx = null;
        try {
            const ntv = require('./ntvault.js');
            const vUser = parent.users[obj.userid];
            vaultCtx = {
                actor: obj.userid,
                actorName: (vUser != null && vUser.name) ? vUser.name : '',
                groups: (vUser != null && vUser.links != null) ? Object.keys(vUser.links) : [],
                ip: (req != null && (req.clientIp || req.ip)) || ''
            };
            vaultRdp = ntv.resolveForRef(parent.parent.datapath, 'node_rdp', node._id, Object.assign({}, vaultCtx, { reason: 'guacd-rdp' }));
            vaultSsh = ntv.resolveForRef(parent.parent.datapath, 'node_ssh', node._id, Object.assign({}, vaultCtx, { reason: 'guacd-ssh' }));
        } catch (ex) { console.error('[GUACD] vault credential lookup failed: ' + (ex && ex.message)); }

        // Phase 2: remember which vault credential opened this session so the
        // post-use rotation policy can fire when the session ends.
        if ((vaultRdp != null) || (vaultSsh != null)) {
            const vSec = (vaultRdp != null) ? vaultRdp : vaultSsh;
            obj.vaultRotationInfo = {
                secretId: vSec.secretId,
                bindingKind: (vaultRdp != null) ? 'node_rdp' : 'node_ssh',
                bindingRef: node._id,
                node: { id: node._id, name: node.name, host: node.host, nttype: node.nttype || '', sshport: node.sshport, rdpport: node.rdpport },
                actor: obj.userid, actorName: (vaultCtx != null) ? vaultCtx.actorName : ''
            };
        }

        // Phase 3: JIT access enforcement. Gated targets require an active grant.
        try {
            const ntaccG = require('./ntaccess.js');
            const accG = ntaccG.checkAccess(parent.parent.datapath, {
                user: parent.users[obj.userid], userGroups: parent.userGroups, targetKind: 'node', targetRef: node._id,
                targetName: node.name || obj.nodeid, ip: (req != null && (req.clientIp || req.ip)) || '', audit: true
            });
            if (accG.allowed !== true) {
                const denyMsg = accG.message || 'Access requires an approved access grant.';
                console.error('[GUACD] access denied for ' + obj.userid + ' on ' + (node.name || obj.nodeid) + ': ' + denyMsg);
                try { obj.sendStatus('NTDISCONNECT:' + denyMsg); } catch (e) { }
                setTimeout(function () { try { obj.close('access-denied'); } catch (e) { } }, 1500);
                return;
            }
            obj.ntAccessGrant = (accG.gated === true && accG.grant != null) ? accG.grant : null;
        } catch (eAcc) {
            console.error('[GUACD] access check error: ' + ((eAcc && eAcc.message) || eAcc));
            try { obj.sendStatus('NTDISCONNECT:Access check unavailable. Try again or contact an administrator.'); } catch (e) { }
            setTimeout(function () { try { obj.close('access-check-error'); } catch (e) { } }, 1500);
            return;
        }

        // RDP credentials (vault binding first, legacy DB fields as fallback).
        let username = '', password = '', rdpdomain = '';
        if (vaultRdp != null) {
            username = vaultRdp.username || '';
            password = vaultRdp.password || '';
            rdpdomain = vaultRdp.domain || '';
        } else {
            const rdpCred = findCred(node.rdp);
            if (rdpCred != null) {
                if (typeof rdpCred.u == 'string') username = rdpCred.u;
                if (typeof rdpCred.p == 'string') password = rdpCred.p;
                if (typeof rdpCred.d == 'string') rdpdomain = rdpCred.d;
            }
            if ((username == '') && (node.rdp != null) && (typeof node.rdp.u == 'string')) username = node.rdp.u;
            if ((password == '') && (node.rdp != null) && (typeof node.rdp.p == 'string')) password = node.rdp.p;
            if ((rdpdomain == '') && (node.rdp != null) && (typeof node.rdp.d == 'string')) rdpdomain = node.rdp.d;
        }

        // SSH credentials (used for the in-session watchdog and Linux auto-provisioning).
        let sshUser = '', sshPass = '', sshPort = 22;
        if (vaultSsh != null) {
            sshUser = vaultSsh.username || '';
            sshPass = vaultSsh.password || '';
        } else {
            const sshCred = findCred(node.ssh);
            if (sshCred != null) {
                if (typeof sshCred.u == 'string') sshUser = sshCred.u;
                if (typeof sshCred.p == 'string') sshPass = sshCred.p;
            }
            if ((sshUser == '') && (node.ssh != null) && (typeof node.ssh.u == 'string')) sshUser = node.ssh.u;
            if ((sshPass == '') && (node.ssh != null) && (typeof node.ssh.p == 'string')) sshPass = node.ssh.p;
        }
        if (node.sshport != null) { sshPort = node.sshport; }
        // Linux GUI devices share the same account for SSH and RDP.
        if (sshUser == '') { sshUser = username; }
        if (sshPass == '') { sshPass = password; }

        // Auto-provisioning applies only to "Linux" devices (the Linux desktop
        // type added in the "Add Devices" dialog). SSH-only devices have no
        // nttype and no rdp credentials, so they never reach this relay anyway.
        const isLinux = (node.nttype === 'linux') || ((node.agent != null) && (node.agent.id === 6) && (node.rdp != null));
        // Agentless "Windows" devices connect straight to RDP (no agent, no
        // auto-provisioning), Wallix-style. Windows requires NLA/CredSSP, so we
        // let guacd negotiate the security mode instead of forcing TLS.
        const isWindows = (node.nttype === 'windows');

        if ((host == null) || (host == '')) {
            console.error('[GUACD]', 'GUACD: no host for device ' + obj.nodeid);
            obj.close();
            return;
        }

        // Full user session: identity, recording, agent/SSH watchdog and the
        // guacamole connection.
        function startUserSession() {
            if (obj.closed) return;
            // Generate a session id and announce the session start / recording.
            obj.sessionid = Buffer.from(parent.crypto.randomBytes(9), 'binary').toString('base64').replace(/\+/g, '@').replace(/\//g, '$');
            // NTCD file transfer: Windows sessions use ntdrive.ashx over WinRM
            // directly (no redirected drive). Linux/xrdp sessions keep the
            // per-session shared drive guacd exposes as "NTCD Files".
            try {
                parent.ntDriveSessions = parent.ntDriveSessions || {};
                if (isWindows) {
                    parent.ntDriveSessions[obj.sessionid] = { userid: obj.userid, nodeid: obj.nodeid, mode: 'winrm', host: host, port: 5985, username: username, password: password, domain: rdpdomain || '', expires: Date.now() + (12 * 3600 * 1000) };
                } else {
                    const driveSafe = obj.sessionid.replace(/[^A-Za-z0-9@$_-]/g, '_');
                    const driveHostDir = parent.parent.path.join(parent.parent.datapath, '..', 'meshcentral-files', 'ntdrive', driveSafe);
                    parent.parent.fs.mkdirSync(driveHostDir, { recursive: true, mode: 0o777 });
                    try { parent.parent.fs.chmodSync(driveHostDir, 0o777); } catch (e) { }
                    parent.ntDriveSessions[obj.sessionid] = { userid: obj.userid, nodeid: obj.nodeid, mode: 'drive', dirHost: parent.parent.path.normalize(driveHostDir), dirGuacd: '/tmp/ntdrive/' + driveSafe, expires: Date.now() + (12 * 3600 * 1000) };
                }
                obj.driveToken = obj.sessionid;
            } catch (ex) { console.error('[GUACD]', 'GUACD: drive setup error: ' + ex); }
            obj.dispatchStartEvent();
            obj.registerLiveSession();
            if (obj.ntAccessGrant != null) {
                try {
                    obj.ntAccessSessionToken = require('./ntaccess.js').registerSession({
                        userId: obj.userid, userName: (vaultCtx != null) ? vaultCtx.actorName : '', targetKind: 'node', targetRef: node._id, targetName: node.name || '', grantId: obj.ntAccessGrant.id,
                        close: function (reason) { try { obj.disconnectWithReason(reason || 'Access grant ended'); } catch (e) { try { obj.close('access-expired'); } catch (e2) { } } }
                    });
                } catch (e) { }
            }
            obj.startRecording();
            obj.startProcessWatchdog();
            if (obj.driveToken) {
                obj.sendStatus('NTFILES:' + (isWindows ? 'winrm' : 'drive'));
                obj.sendStatus('NTSESSION:' + obj.driveToken);
            }

        // Map connect parameters by name, then project through ARGS order.
        const V = {
            hostname: host,
            port: String(port),
            username: username,
            password: password,
            domain: rdpdomain,
            width: String(sessionWidth),
            height: String(sessionHeight),
            dpi: '96',
            'color-depth': '24',
            'disable-audio': 'true',
            'disable-copy': 'true',
            'disable-paste': 'true',
            security: isWindows ? 'any' : 'tls',
            'ignore-cert': 'true',
            // Flicker reduction: classic RDP performance settings. Wallpaper,
            // theming, menu animations, composition and full-window drag are
            // expensive repaint sources over a relayed RDP stream; bitmap and
            // offscreen caches stay enabled (they reduce re-transmission).
            // Lossless image updates: guacd sends PNG instead of lossy JPEG,
            // which removes the blocky/pixelated text and gradients.
            'force-lossless': 'true',
            // Windows 11 sends cached offscreen bitmaps that guacd 1.5.5
            // composites incorrectly (duplicated taskbar, stale overlays,
            // black regions). Disabling both caches forces full redraws.
            'disable-bitmap-caching': 'true',
            'disable-offscreen-caching': 'true',
            'enable-wallpaper': 'true',
            'enable-theming': 'false',
            'enable-font-smoothing': 'true',
            'enable-full-window-drag': 'false',
            'enable-desktop-composition': 'false',
            'enable-menu-animations': 'false',
            timezone: 'Asia/Kuala_Lumpur'
        };
        // xrdp (xorgxrdp 0.9.x) compatibility: guacd's default dynamic display
        // resize (DSR) and RemoteFX negotiation make xorgxrdp drop the channel
        // ("dynamic_monitor_open_response: error") and leave a black screen.
        // Disable those for Linux/xrdp targets only; Windows uses NLA/native RDP
        // and works fine with the defaults.
        // Windows accepts client-driven display resizes (DSR), which the page
        // uses to fit the browser and to lower the resolution on slow links.
        // xrdp drops the channel on dynamic resize, so Linux keeps 'none' and
        // the session stays at the size picked when it was created.
        V['resize-method'] = isWindows ? 'display-update' : 'none';
        // Linux/xrdp keeps the redirected drive; Windows transfers files
        // through WinRM instead, so no drive is mapped in the RDP session.
        if (!isWindows) {
            V['enable-drive'] = 'true';
            V['drive-name'] = 'NTCD Files';
            V['drive-path'] = (parent.ntDriveSessions && parent.ntDriveSessions[obj.sessionid]) ? parent.ntDriveSessions[obj.sessionid].dirGuacd : '';
            V['create-drive-path'] = 'true';
        }
        // NTCD session policy: clipboard control.
        if (obj.policy != null) {
            V['disable-copy'] = obj.policy.clipboard ? 'false' : 'true';
            V['disable-paste'] = obj.policy.clipboard ? 'false' : 'true';
        }
        const VALS = ARGS.map(function (a) { return (V[a] != null) ? V[a] : ''; });

        // Establish the guacd connection and run the server-side handshake.
        function connectGuacd() {
            if (obj.closed) return;
            console.error('[GUACD]', 'GUACD: connecting ' + host + ':' + port + ' user=' + username + ' via guacd ' + GUACD_HOST + ':' + GUACD_PORT);

            obj.guacd = Net.connect(GUACD_PORT, GUACD_HOST, function () {
                if (obj.closed) return;
                obj.guacd.write(instructionParts('select', ['rdp']));
            });

            let inbuf = '';

            obj.guacd.on('data', function (chunk) {
                if (obj.closed) return;
                inbuf += chunk.toString('utf8');
                let idx;
                while ((idx = inbuf.indexOf(';')) !== -1) {
                    const inst = inbuf.substring(0, idx + 1);
                    inbuf = inbuf.substring(idx + 1);

                    if (!obj.handshakeDone) {
                        const op = opcodeOf(inst);
                        if (op === 'args') {
                            obj.handshakeDone = true;
                            obj.guacd.write(instructionParts('size', [String(sessionWidth), String(sessionHeight), '96']));
                            // Advertise only PNG + JPEG. webp is omitted so guacd
                            // does not send webp tiles (the $ocr pipeline only
                            // decodes PNG/JPEG).
                            obj.guacd.write(instructionParts('image', ['image/png', 'image/jpeg']));
                            const guacdArgNames = parseInstruction(inst).slice(1);
                            const connectArgs = ['VERSION_1_5_0'];
                            for (let gi = 1; gi < guacdArgNames.length; gi++) {
                                const argName = guacdArgNames[gi];
                                connectArgs.push((V[argName] != null) ? String(V[argName]) : '');
                            }
                            console.error('[GUACD]', 'connect: guacd expects ' + guacdArgNames.length + ' args, sending ' + connectArgs.length);
                            obj.guacd.write(instructionParts('connect', connectArgs));
                        } else {
                            // Relay anything unexpected (e.g. error) to the browser.
                            if (obj.ws && obj.ws.readyState === 1) { obj.ws.send(inst); }
                            if (op === 'error') { obj.close(); }
                        }
                    } else {
                        obj.recordGuiInstruction(inst);
                        // Feed the graphical instruction stream into the $ocr
                        // framebuffer reconstruction (title-strip detection).
                        try { if (obj.ocr != null) { obj.ocr.feed(parseInstruction(inst)); } } catch (ex) { }
                        if (obj.ws && obj.ws.readyState === 1) { obj.ws.send(inst); }
                        // Mirror the same frame to any silent admin watchers.
                        obj.broadcastToWatchers(inst);
                    }
                }
            });

            obj.guacd.on('error', function (err) {
                console.error('[GUACD]', 'GUACD: guacd socket error: ' + err);
                obj.close();
            });
            obj.guacd.on('close', function () {
                console.error('[GUACD]', 'GUACD: guacd socket closed');
                obj.close();
            });
        }

        if (isLinux) {
            // Probe the RDP port first. If it is already listening we connect
            // immediately; otherwise auto-provision the target over SSH.
            obj.sendStatus('Checking desktop on ' + host + '...');
            obj.probeTcp(host, port, 3000, function (open) {
                if (obj.closed) return;
                if (open) { connectGuacd(); return; }
                if ((sshUser == '') || (sshPass == '')) {
                    obj.sendStatus('Linux desktop is not running and no SSH credentials are available to set it up.');
                    obj.close();
                    return;
                }
                obj.sendStatus('Preparing Linux desktop on ' + host + ' (installing the RDP server, this can take a few minutes)...');
                // Pass the root credential (vault binding node_root first, legacy
                // node.rootcred as fallback) so provisioning can sudo as root even
                // when the login account can't.
                let vaultRoot = null;
                try {
                    if (vaultCtx != null) { vaultRoot = require('./ntvault.js').resolveForRef(parent.parent.datapath, 'node_root', node._id, Object.assign({}, vaultCtx, { reason: 'guacd-provision-root' })); }
                } catch (ex) { console.error('[GUACD] vault root lookup failed: ' + (ex && ex.message)); }
                const rootU = (vaultRoot != null) ? (vaultRoot.username || 'root') : ((node.rootcred && typeof node.rootcred.u == 'string') ? node.rootcred.u : '');
                const rootP = (vaultRoot != null) ? (vaultRoot.password || '') : ((node.rootcred && typeof node.rootcred.p == 'string') ? node.rootcred.p : '');
                ntprovision.provisionLinux({
                    host: host,
                    port: sshPort,
                    username: sshUser,
                    password: sshPass,
                    targetUser: (username != '') ? username : sshUser,
                    rootUsername: rootU,
                    rootPassword: rootP,
                    onProgress: function (line) { obj.sendStatus(line); }
                }, function (err) {
                    if (obj.closed) return;
                    if (err) {
                        console.error('[GUACD]', 'GUACD: provisioning failed: ' + (err.message || err));
                        obj.sendStatus('Provisioning failed: ' + (err.message || err));
                        obj.close();
                        return;
                    }
                    obj.sendStatus('Desktop ready, connecting...');
                    // Give xrdp a moment to finish binding before we connect.
                    setTimeout(function () { if (!obj.closed) { connectGuacd(); } }, 1500);
                });
            });
        } else {
            connectGuacd();
        }
        }

        // ---- Agentless Windows restrict-apps watchdog (Wallix-style) ----
        // No MeshAgent on the target: install the per-session watchdog over
        // WinRM (TCP 5985) when reachable, then connect the user session.
        const agentConnected = (parent.parent.wsagents != null) && (parent.parent.wsagents[obj.nodeid] != null) && (parent.parent.wsagents[obj.nodeid].authenticated == 2);
        const blacklist = ((obj.policy != null) && (obj.policy.processBlacklist != null)) ?
            obj.policy.processBlacklist
                .map(function (n) { return String(n).trim().replace(/\.exe$/i, ''); })
                .filter(function (n) { return (n !== '') && (n.toLowerCase() !== 'explorer'); }) : [];
        if (isWindows && !agentConnected && (password != '')) {
            // Agentless Windows: install the per-session watchdog over WinRM
            // (TCP 5985, NTLM with the stored device credential). The watchdog
            // force-kills blacklisted processes and pops a "blocked" notice via
            // msg.exe. The user session starts immediately; the install runs in
            // the background so the desktop is never delayed.
            const wdSession = Buffer.from(parent.crypto.randomBytes(9), 'binary').toString('base64').replace(/\+/g, '@').replace(/\//g, '$');
            const wdInfo = { kind: 'winrm', session: wdSession, cred: { host: host, port: port, username: username, password: password, domain: rdpdomain }, names: blacklist };
            obj.watchdog = wdInfo;
            const wdScripts = buildWindowsWatchdogScripts(wdInfo);
            console.error('[GUACD]', 'GUACD: Windows agentless watchdog (WinRM) for ' + obj.nodeid + ' blacklist=' + JSON.stringify(blacklist));
            startUserSession();
            obj.probeTcp(host, 5985, 2500, function (winrmOpen) {
                if (obj.closed) return;
                if (!winrmOpen) {
                    console.error('[GUACD]', 'GUACD: WinRM 5985 not reachable on ' + host + ' (keystroke blocking only)');
                    return;
                }
                const ntwinrm = require('./ntwinrm.js');
                ntwinrm.exec({
                    host: host, port: 5985,
                    username: username, password: password, domain: rdpdomain,
                    command: POWERSHELL_PATH + ' -NoProfile -ExecutionPolicy Bypass -EncodedCommand ' + psEncode(wdScripts.phase1),
                    timeout: 45000
                }, function (werr, wout, werrout) {
                    if (werr != null) {
                        console.error('[GUACD]', 'GUACD: WinRM watchdog install FAILED on ' + host + ': ' + (werr.message || werr));
                    } else {
                        console.error('[GUACD]', 'GUACD: WinRM watchdog INSTALLED on ' + host + ' output=' + (wout || '').trim() + ' stderr=' + String(werrout || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').substring(0, 400));
                        // The standard watchdog cannot stop UAC-elevated apps (Task
                        // Manager). Offering the one-time elevation consent lets a
                        // future session install the elevated watchdog.
                        if (String(wout || '').indexOf('elevated=False') >= 0) {
                            ntwinrm.exec({
                                host: host, port: 5985,
                                username: username, password: password, domain: rdpdomain,
                                command: POWERSHELL_PATH + ' -NoProfile -ExecutionPolicy Bypass -EncodedCommand ' + psEncode(buildElevationHelper(username, wdSession)),
                                timeout: 45000
                            }, function (perr, pout) {
                                console.error('[GUACD]', 'GUACD: elevation helper on ' + host + ': ' + (perr ? (perr.message || perr) : String(pout || '').trim()));
                            });
                        }
                    }
                });
            });
        } else {
            console.error('[GUACD]', 'GUACD: no watchdog needed (agent=' + agentConnected + ' blacklist=' + blacklist.length + ' isWin=' + isWindows + ' pass=' + (password != '') + ')');
            startUserSession();
        }
    });

    return obj;
};
