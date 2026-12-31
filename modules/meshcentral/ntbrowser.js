// NTCD streamed browser sessions.
//
// Each web-application session gets an isolated kiosk Firefox on its own
// virtual X display, shared to the operator through guacd (VNC). The browser
// loads the application through a local-only reverse proxy (the same
// ntwebproxy used before), so arbitrary HTTPS targets with self-signed
// certificates work without touching the browser trust store.
//
// Sessions are bounded (MAX_SESSIONS), capped by the operator's idle policy,
// and removed with their profile when they end.
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const net = require('net');
const http = require('http');
const crypto = require('crypto');
const { spawn } = require('child_process');

const ROOT = process.env.NTBROWSER_ROOT || path.join(os.homedir(), 'ntbrowser-sessions');
const DOWNLOAD_ROOT = process.env.NTBROWSER_DOWNLOAD_ROOT || path.join(os.homedir(), 'ntbrowser-downloads');
const DISPLAY_MIN = 60;
const MAX_SESSIONS = 8;
// guacd runs in its own network namespace; this is the host address of the
// bridge it shares (see /proc/<guacd>/net/route).
const VNC_HOST = process.env.NTBROWSER_VNC_HOST || '172.20.0.1';
const WIDTH = 1280;
const HEIGHT = 800;
const READY_TIMEOUT_MS = 30000;

const sessions = {};   // sid -> session
const stopTimers = {};  // sid -> timer
let proxyServer = null;
let proxyPort = 0;
let proxyReadyWaiters = [];

function log(msg) {
    try { console.error('[NTBROWSER] ' + msg); } catch (e) { }
}

function ensureRoot() {
    try { fs.mkdirSync(ROOT, { recursive: true, mode: 0o700 }); } catch (e) { }
    try { fs.mkdirSync(DOWNLOAD_ROOT, { recursive: true, mode: 0o700 }); } catch (e) { }
}

function cleanupOldDownloads() {
    try {
        const entries = fs.readdirSync(DOWNLOAD_ROOT);
        const cutoff = Date.now() - 24 * 60 * 60 * 1000;
        for (const sid of entries) {
            if (!/^[a-f0-9]{16,32}$/.test(sid)) continue;
            const dir = path.join(DOWNLOAD_ROOT, sid);
            try {
                const st = fs.statSync(dir);
                if (st.isDirectory() && (st.mtimeMs < cutoff)) fs.rmSync(dir, { recursive: true, force: true });
            } catch (e) { }
        }
    } catch (e) { }
}

// Linux process start time from /proc/<pid>/stat. Stored with every PID so a
// PID reused after a reboot is never mistaken for one of our orphan processes.
function procStart(pid) {
    try {
        const stat = fs.readFileSync('/proc/' + pid + '/stat', 'utf8');
        const at = stat.lastIndexOf(')');
        if (at < 0) return null;
        const fields = stat.substring(at + 2).trim().split(/\s+/);
        return fields[19] || null;
    } catch (e) { return null; }
}

function savePids(session) {
    try {
        const out = {};
        for (const key in session.procs) {
            const pid = session.procs[key];
            const start = procStart(pid);
            if (start) out[key] = { pid: pid, start: start };
        }
        fs.writeFileSync(path.join(session.dir, 'pids.json'), JSON.stringify(out));
    } catch (e) { }
}

function killTree(pid, signal) {
    if (!pid) return;
    try { process.kill(-pid, signal); return; } catch (e) { }
    try { process.kill(pid, signal); } catch (e) { }
}

// A MeshCentral restart must not leave orphan browsers behind.
function cleanupOrphans() {
    ensureRoot();
    let entries = [];
    try { entries = fs.readdirSync(ROOT); } catch (e) { }
    for (const sid of entries) {
        const dir = path.join(ROOT, sid);
        let stat = null;
        try { stat = fs.statSync(dir); } catch (e) { }
        if ((stat == null) || !stat.isDirectory()) continue;
        try {
            const saved = JSON.parse(fs.readFileSync(path.join(dir, 'pids.json'), 'utf8'));
            if (saved && (typeof saved === 'object') && !Array.isArray(saved)) {
                for (const key in saved) {
                    const item = saved[key];
                    if ((item == null) || (typeof item.pid !== 'number')) continue;
                    const start = procStart(item.pid);
                    if ((start != null) && (item.start != null) && (start === item.start)) { killTree(item.pid, 'SIGKILL'); }
                }
            }
        } catch (e) { }
        try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { }
    }
}

function usedDisplay(display) {
    for (const k in sessions) { if (sessions[k].display === display) return true; }
    return false;
}

function pickDisplay() {
    for (let i = DISPLAY_MIN; i < DISPLAY_MIN + MAX_SESSIONS + 8; i++) { if (!usedDisplay(i)) return i; }
    return null;
}

function ensureProxyServer() {
    if (proxyServer) return;
    proxyServer = http.createServer(function (req, res) {
        const m = /^\/ntb\/([a-f0-9]+)\//.exec(req.url || '');
        const session = m ? sessions[m[1]] : null;
        if (!session) { res.writeHead(404, { 'content-type': 'text/plain' }); res.end('Browser session not found'); return; }
        session.last = Date.now();
        require('./ntwebproxy.js').proxyRequest(req, res, session.app, '/ntb/' + session.sid + '/', session.userid, {
            onActivity: function (ev) {
                session.requests++;
                session.bytesOut += (ev.bytesOut || 0);
                session.bytesIn += (ev.bytesIn || 0);
                session.last = Date.now();
            }
        });
    });
    proxyServer.on('error', function (e) { log('local proxy error: ' + (e && e.message)); });
    proxyServer.listen(0, '127.0.0.1', function () {
        proxyPort = proxyServer.address().port;
        const waiters = proxyReadyWaiters;
        proxyReadyWaiters = [];
        waiters.forEach(function (fn) { try { fn(); } catch (e) { } });
    });
}

function whenProxyReady(fn) {
    if (proxyPort) { fn(); return; }
    proxyReadyWaiters.push(fn);
}

function waitFor(check, timeoutMs, cb) {
    const start = Date.now();
    (function poll() {
        let ok = false;
        try { ok = check(); } catch (e) { }
        if (ok) { cb(true); return; }
        if ((Date.now() - start) > timeoutMs) { cb(false); return; }
        setTimeout(poll, 300);
    })();
}

function portOpen(port) {
    return new Promise(function (resolve) {
        const socket = net.connect({ host: VNC_HOST, port: port });
        socket.setTimeout(1000);
        socket.once('connect', function () { socket.destroy(); resolve(true); });
        socket.once('timeout', function () { socket.destroy(); resolve(false); });
        socket.once('error', function () { resolve(false); });
    });
}

function ensureProfile(profile, downloadDir) {
    fs.mkdirSync(profile, { recursive: true, mode: 0o700 });
    fs.mkdirSync(downloadDir, { recursive: true, mode: 0o700 });
    const prefs = [
        'user_pref("browser.shell.checkDefaultBrowser", false);',
        'user_pref("browser.aboutwelcome.enabled", false);',
        'user_pref("datareporting.policy.dataSubmissionEnabled", false);',
        'user_pref("app.update.enabled", false);',
        'user_pref("browser.sessionstore.resume_from_crash", false);',
        'user_pref("toolkit.telemetry.reportingpolicy.firstRun", false);',
        'user_pref("browser.startup.homepage_override.mstone", "ignore");',
        'user_pref("browser.tabs.warnOnClose", false);',
        'user_pref("browser.download.folderList", 2);',
        'user_pref("browser.download.dir", ' + JSON.stringify(downloadDir) + ');',
        'user_pref("browser.download.useDownloadDir", true);',
        'user_pref("browser.download.always_ask_before_handling_new_types", false);',
        'user_pref("browser.download.manager.showWhenStarting", false);',
        'user_pref("browser.download.alwaysOpenPanel", false);',
        'user_pref("browser.helperApps.neverAsk.saveToDisk", "application/octet-stream,application/pdf,application/zip,application/gzip,application/x-gzip,application/xml,text/csv,text/plain,application/json,application/x-config");'
    ].join('\n') + '\n';
    fs.writeFileSync(path.join(profile, 'user.js'), prefs);
}

// Pick an absolute browser path: snap Firefox is /usr/bin/firefox on Ubuntu,
// but the snap wrapper itself lives at /snap/bin/firefox.
function browserBinary() {
    if (typeof process.env.NTBROWSER_FIREFOX === 'string') return process.env.NTBROWSER_FIREFOX;
    for (const p of ['/usr/bin/firefox', '/snap/bin/firefox', '/usr/lib/firefox/firefox']) {
        try { if (fs.existsSync(p)) return p; } catch (e) { }
    }
    return 'firefox';
}

function spawnTracked(session, key, cmd, args, env) {
    const logPath = path.join(session.dir, key + '.log');
    let fd = null;
    try { fd = fs.openSync(logPath, 'a'); } catch (e) { }
    let child;
    try {
        child = spawn(cmd, args, { env: env, detached: true, stdio: ['ignore', fd == null ? 'ignore' : fd, fd == null ? 'ignore' : fd] });
    } catch (e) {
        if (fd != null) { try { fs.closeSync(fd); } catch (x) { } }
        log('spawn ' + key + ' failed: ' + (e && e.message));
        session.procs[key] = null;
        if (key === 'firefox') { session.browserExited = true; session.browserError = String(e && e.message); }
        return null;
    }
    if (fd != null) { try { fs.closeSync(fd); } catch (x) { } }
    if (child.pid == null) {
        log('spawn ' + key + ' produced no pid');
        session.procs[key] = null;
        if (key === 'firefox') { session.browserExited = true; session.browserError = 'failed to spawn'; }
        return child;
    }
    session.procs[key] = child.pid;
    savePids(session);
    child.on('error', function (e) {
        log('process ' + key + ' error: ' + (e && e.message));
        if (key === 'firefox') { session.browserExited = true; session.browserError = String(e && e.message); }
    });
    child.on('exit', function (code, signal) {
        if (key === 'firefox') {
            session.browserExited = true;
            session.browserError = 'exited(' + (code == null ? ('signal ' + signal) : code) + ')';
            log('firefox for ' + session.sid + ' exited: ' + session.browserError);
            // Once the browser is ready, a browser exit ends the session.
            if (session.ready && !session.stopping && (sessions[session.sid] === session)) {
                stop(session.sid, 'browser-exited');
            }
        }
    });
    child.unref();
    return child;
}

function environment(display) {
    return Object.assign({}, process.env, {
        DISPLAY: ':' + display,
        HOME: os.homedir(),
        XDG_RUNTIME_DIR: '/run/user/' + process.getuid()
    });
}

function deliverWaiters(session, err) {
    const waiters = session.waiters || [];
    session.waiters = [];
    for (const fn of waiters) { try { fn(err || null, err ? undefined : session); } catch (e) { } }
}

function failStart(session, reason, message) {
    if (session.failed) return;
    session.failed = true;
    try { stop(session.sid, reason); } catch (e) { }
    deliverWaiters(session, new Error(message));
}

// Start (or reuse) a browser session for this operator + application.
function start(app, userid, datapath, cb) {
    ensureRoot();
    ensureProxyServer();

    function findExisting() {
        for (const sid in sessions) {
            const s = sessions[sid];
            if ((s.app.id === app.id) && (s.userid === userid) && !s.stopping) return s;
        }
        return null;
    }

    const existing = findExisting();
    if (existing) {
        existing.last = Date.now();
        cancelStop(existing.sid);
        if (existing.ready) { if (!(existing.attachments > 0)) scheduleStop(existing.sid, 300000); cb(null, existing); } else { existing.waiters.push(cb); }
        return;
    }
    if (Object.keys(sessions).length >= MAX_SESSIONS) { cb(new Error('Maximum concurrent browser sessions reached (' + MAX_SESSIONS + ')')); return; }
    const display = pickDisplay();
    if (display == null) { cb(new Error('No free display slot')); return; }

    whenProxyReady(function () {
        // Re-check: another request may have created the session while the
        // proxy server was starting.
        const raced = findExisting();
        if (raced) {
            raced.last = Date.now();
            cancelStop(raced.sid);
            if (raced.ready) { if (!(raced.attachments > 0)) scheduleStop(raced.sid, 300000); cb(null, raced); } else { raced.waiters.push(cb); }
            return;
        }
        if (Object.keys(sessions).length >= MAX_SESSIONS) { cb(new Error('Maximum concurrent browser sessions reached (' + MAX_SESSIONS + ')')); return; }
        const sid = crypto.randomBytes(8).toString('hex');
        const dir = path.join(ROOT, sid);
        const profile = path.join(dir, 'profile');
        const downloadDir = path.join(DOWNLOAD_ROOT, sid);
        try { fs.mkdirSync(profile, { recursive: true, mode: 0o700 }); } catch (e) { cb(e); return; }
        try { fs.mkdirSync(downloadDir, { recursive: true, mode: 0o700 }); } catch (e) { cb(e); return; }
        ensureProfile(profile, downloadDir);
        try {
            fs.writeFileSync(path.join(downloadDir, 'meta.json'), JSON.stringify({
                sid: sid, userid: userid, appid: app.id, appName: app.name, started: Date.now()
            }), { mode: 0o600 });
        } catch (eMeta) { }
        const s = {
            sid: sid, app: { id: app.id, name: app.name, url: app.url }, userid: userid,
            display: display, vncPort: 5900 + display, vncHost: VNC_HOST,
            vncPassword: crypto.randomBytes(6).toString('hex').substring(0, 8),
            dir: dir, profile: profile, downloadDir: downloadDir,
            started: Date.now(), last: Date.now(), requests: 0, bytesOut: 0, bytesIn: 0,
            datapath: datapath, procs: {}, stopping: false, ready: false, failed: false, waiters: [cb], attachments: 0
        };
        sessions[sid] = s;
        try {
            require('./ntwebsession.js').logActivity(datapath, { t: Date.now(), ev: 'start', u: userid, a: app.id, sid: sid, ip: '', ua: 'streamed-browser', p: 'browser' });
        } catch (e) { }

        const env = environment(display);
        spawnTracked(s, 'xvfb', 'Xvfb', [':' + display, '-screen', '0', WIDTH + 'x' + HEIGHT + 'x24', '-nolisten', 'tcp'], env);
        waitFor(function () { return fs.existsSync('/tmp/.X11-unix/X' + display); }, 8000, function (ok) {
            if (!ok) { failStart(s, 'xvfb-failed', 'Virtual display did not start'); return; }
            spawnTracked(s, 'openbox', 'openbox', [], env);
            spawnTracked(s, 'x11vnc', 'x11vnc', ['-display', ':' + display, '-rfbport', String(s.vncPort), '-listen', VNC_HOST, '-passwd', s.vncPassword, '-forever', '-shared', '-quiet', '-noxdamage'], env);
            const url = 'http://127.0.0.1:' + proxyPort + '/ntb/' + sid + '/';
            spawnTracked(s, 'firefox', browserBinary(), ['--kiosk', '--new-instance', '--profile', profile, url], env);

            // Only redirect the operator once the virtual desktop exists, VNC
            // is accepting connections and the kiosk browser has actually
            // loaded the application through the local proxy. This prevents
            // an empty (black) VNC desktop if the browser failed to start.
            const readyStart = Date.now();
            let vncReady = false;
            (function waitReady() {
                if (sessions[sid] !== s || s.stopping || s.failed) return;
                if (s.browserExited) { failStart(s, 'browser-failed', 'Browser failed to start (' + (s.browserError || 'exited') + ')'); return; }
                const finish = function (open) {
                    if (sessions[sid] !== s || s.stopping || s.failed) return;
                    if (open) vncReady = true;
                    if (vncReady && (s.requests > 0)) {
                        setTimeout(function () {
                            if ((sessions[sid] !== s) || s.stopping || s.failed) return;
                            if (s.browserExited) { failStart(s, 'browser-failed', 'Browser exited during startup (' + (s.browserError || 'exited') + ')'); return; }
                            s.ready = true;
                            s.last = Date.now();
                            if (!(s.attachments > 0)) scheduleStop(sid, 300000);
                            log('session ' + sid + ' ready (display :' + display + ', app ' + app.name + ', requests ' + s.requests + ')');
                            deliverWaiters(s, null);
                        }, 800);
                        return;
                    }
                    if ((Date.now() - readyStart) > READY_TIMEOUT_MS) {
                        failStart(s, 'browser-not-ready', 'Browser did not load the application in time');
                        return;
                    }
                    setTimeout(waitReady, 400);
                };
                if (vncReady) { finish(true); return; }
                portOpen(s.vncPort).then(finish, function () { finish(false); });
            })();
        });
    });
}

function get(sid) { return sessions[sid] || null; }
function touch(sid) { const s = sessions[sid]; if (s) s.last = Date.now(); }

function downloadInfo(sid) {
    if ((typeof sid !== 'string') || !/^[a-f0-9]{16,32}$/.test(sid)) return null;
    const active = sessions[sid];
    if (active != null) {
        return { sid: sid, userid: active.userid, app: active.app, dir: active.downloadDir || path.join(DOWNLOAD_ROOT, sid) };
    }
    try {
        const dir = path.join(DOWNLOAD_ROOT, sid);
        const meta = JSON.parse(fs.readFileSync(path.join(dir, 'meta.json'), 'utf8'));
        if ((meta == null) || (meta.userid == null)) return null;
        return { sid: sid, userid: String(meta.userid), app: { id: meta.appid, name: meta.appName }, dir: dir };
    } catch (e) { }
    return null;
}

function downloadsDir(sid) {
    if ((typeof sid !== 'string') || !/^[a-f0-9]{16,32}$/.test(sid)) return null;
    return path.join(DOWNLOAD_ROOT, sid);
}

// Track attached Guacamole viewers: while none is attached the session gets a
// short grace period (5 min before the first viewer, 60 s after a viewer
// disconnects) instead of keeping an unattended browser alive indefinitely.
function markAttached(sid) {
    const s = sessions[sid];
    if (!s) return;
    s.attachments = (s.attachments || 0) + 1;
    s.last = Date.now();
    cancelStop(sid);
}
function markDetached(sid) {
    const s = sessions[sid];
    if (!s) return;
    s.attachments = Math.max(0, (s.attachments || 0) - 1);
    s.last = Date.now();
    if (!s.stopping && (s.attachments === 0)) scheduleStop(sid, 60000);
}

function scheduleStop(sid, delayMs) {
    cancelStop(sid);
    stopTimers[sid] = setTimeout(function () { delete stopTimers[sid]; stop(sid, 'disconnected'); }, delayMs || 60000);
    if (stopTimers[sid].unref) stopTimers[sid].unref();
}

function cancelStop(sid) {
    if (stopTimers[sid]) { clearTimeout(stopTimers[sid]); delete stopTimers[sid]; }
}

function stop(sid, reason) {
    const s = sessions[sid];
    if (!s) return null;
    s.stopping = true;
    s.ready = false;
    delete sessions[sid];
    cancelStop(sid);
    for (const key in s.procs) { killTree(s.procs[key], 'SIGTERM'); }
    const dir = s.dir, procs = Object.assign({}, s.procs);
    setTimeout(function () {
        for (const key in procs) { killTree(procs[key], 'SIGKILL'); }
        try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { }
    }, 2000).unref();
    const ended = {
        sid: sid, app: s.app, userid: s.userid, started: s.started, ended: Date.now(),
        duration: Date.now() - s.started, requests: s.requests, bytesOut: s.bytesOut, bytesIn: s.bytesIn,
        reason: reason || 'closed'
    };
    log('session ' + sid + ' stopped (' + ended.reason + ', ' + Math.round(ended.duration / 1000) + 's, requests ' + ended.requests + ', ' + Math.round(ended.bytesOut / 1024) + 'KB)');
    try {
        require('./ntwebsession.js').logActivity(s.datapath, {
            t: ended.ended, ev: 'end', u: s.userid, a: s.app.id, sid: sid, reason: ended.reason,
            dur: ended.duration, req: ended.requests, bo: ended.bytesOut, bi: ended.bytesIn, ip: '', ua: 'streamed-browser'
        });
    } catch (e) { }
    return ended;
}

function stopApp(appid, reason) {
    const out = [];
    for (const sid in sessions) { if (sessions[sid].app.id === appid) { const r = stop(sid, reason); if (r) out.push(r); } }
    return out;
}

function list() {
    return Object.keys(sessions).map(function (sid) {
        const s = sessions[sid];
        return { sid: sid, app: s.app.name, appid: s.app.id, user: s.userid, display: s.display, vncPort: s.vncPort, started: s.started, last: s.last, ready: s.ready, requests: s.requests };
    });
}

// Close sessions that have been idle beyond the global NTCD policy.
function sweep(datapath) {
    let idleMs = 0;
    try {
        const policy = require('./ntpolicy.js').resolve(datapath, '');
        if ((policy != null) && (policy.idleEnabled === true) && (policy.idleMinutes > 0)) idleMs = policy.idleMinutes * 60000;
    } catch (e) { }
    const ended = [];
    for (const sid in sessions) {
        const s = sessions[sid];
        if ((idleMs > 0) && ((Date.now() - s.last) > idleMs)) { ended.push(stop(sid, 'idle')); }
    }
    return ended;
}

cleanupOrphans();
cleanupOldDownloads();

module.exports = {
    start: start,
    stop: stop,
    stopApp: stopApp,
    get: get,
    touch: touch,
    downloadInfo: downloadInfo,
    downloadsDir: downloadsDir,
    markAttached: markAttached,
    markDetached: markDetached,
    scheduleStop: scheduleStop,
    cancelStop: cancelStop,
    sweep: sweep,
    list: list,
    proxyPort: function () { return proxyPort; },
    MAX_SESSIONS: MAX_SESSIONS
};
