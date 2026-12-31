// ntprovision.js - Auto-provision a fresh Linux host for GUI (RDP) access.
//
// This module is used by guacdrelay.js when a "Linux" device is connected but
// the RDP port (3389) is not answering. It logs in over SSH (using the same
// username/password the operator entered in the "Add Devices" dialog) and:
//
//   1. installs xrdp + xorgxrdp + xfce4
//   2. writes the dbus black-screen fix into ~/.xsession
//   3. enables + starts xrdp
//   4. opens port 3389 if ufw is active
//
// The SSH account must have password-sudo (the password is the same login
// password). If the account is root, no password is needed. Progress lines are
// emitted through opts.onProgress so the relay can show them in the browser.
//
// Depends on the ssh2 npm module (already present as MeshCentral's SSH library).

'use strict';

const { Client } = require('ssh2');

// One-shot provisioning script. Written to /tmp/nt-provision.sh on the target
// and executed with `sudo -S -p '' bash /tmp/nt-provision.sh <username>`.
// Every stage echoes a "NT-PROVISION ..." line; completion echoes
// "NT-PROVISION-DONE" which the caller uses to detect success.
const PROVISION_SCRIPT = [
    '#!/bin/bash',
    'set -e',
    'export DEBIAN_FRONTEND=noninteractive',
    'USERNAME="${1:-}"',
    'if [ -z "$USERNAME" ]; then',
    '    echo "NT-PROVISION-ERROR: missing username" >&2',
    '    exit 1',
    'fi',
    'echo "NT-PROVISION [1/4] Installing RDP server (xrdp) + Xfce desktop..."',
    'apt-get update -y',
    'apt-get install -y xrdp xorgxrdp xfce4',
    'echo "NT-PROVISION [1b/4] Configuring xrdp runtime user/group (xrdp 0.10+ requires both)..."',
    'if [ -f /etc/xrdp/xrdp.ini ] && grep -q "^\[Globals\]" /etc/xrdp/xrdp.ini && ! grep -q "^runtime_user=" /etc/xrdp/xrdp.ini; then',
    '    _xu=xrdp; _xg=xrdp; if ! id -u "$_xu" >/dev/null 2>&1; then _xu=root; _xg=root; fi',
    '    sed -i "/^\[Globals\]/a runtime_user=$_xu" /etc/xrdp/xrdp.ini',
    '    sed -i "/^runtime_user=/a runtime_group=$_xg" /etc/xrdp/xrdp.ini',
    'fi',
    'if id -u xrdp >/dev/null 2>&1; then (adduser xrdp ssl-cert >/dev/null 2>&1 || usermod -aG ssl-cert xrdp >/dev/null 2>&1 || true); fi',
    'echo "NT-PROVISION [2/4] Ensuring user \'$USERNAME\' exists..."',
    'if ! id "$USERNAME" >/dev/null 2>&1; then',
    '    adduser --disabled-password --gecos "" "$USERNAME"',
    'fi',
    'echo "NT-PROVISION [3/4] Applying the dbus black-screen fix (.xsession)..."',
    'HOMEDIR="$(getent passwd "$USERNAME" | cut -d: -f6)"',
    "printf 'dbus-run-session -- startxfce4\\n' > \"$HOMEDIR/.xsession\"",
    'chown "$USERNAME:$USERNAME" "$HOMEDIR/.xsession"',
    'chmod 755 "$HOMEDIR/.xsession"',
    'echo "NT-PROVISION [4/4] Enabling + starting xrdp..."',
    'systemctl enable --now xrdp',
    'systemctl restart xrdp',
    'if systemctl list-unit-files 2>/dev/null | grep -q "^xrdp-sesman"; then systemctl enable xrdp-sesman >/dev/null 2>&1 || true; systemctl restart xrdp-sesman >/dev/null 2>&1 || true; fi',
    'sleep 1',
    'if ! systemctl is-active --quiet xrdp; then echo "NT-PROVISION-ERROR: xrdp failed to start" >&2; systemctl status xrdp --no-pager -l 2>&1 | tail -15 >&2; exit 1; fi',
    'if command -v ufw >/dev/null 2>&1 && ufw status 2>/dev/null | grep -q \'Status: active\'; then',
    '    ufw allow 3389/tcp >/dev/null 2>&1 || true',
    'fi',
    'echo ""',
    'echo "NT-PROVISION-DONE"'
].join('\n');

// Quote a value for safe inclusion in a single-quoted shell argument.
function shellQuote(s) {
    return "'" + String(s).replace(/'/g, "'\\''") + "'";
}

// Provision a Linux target over SSH.
//
// opts:
//   host        target IP / hostname
//   port        SSH port (default 22)
//   username    SSH login account (also the RDP login account)
//   password    SSH / sudo password
//   targetUser  RDP login account (defaults to username)
//   rootUsername  optional separate root/sudo account (for the admin-vault "root credential")
//   rootPassword  password for rootUsername (used for sudo -S when the login account is not root)
//   onProgress  function(line) called with human-readable progress lines
//   timeoutMs   overall timeout (default 20 minutes)
//
// done(err, result): err is null on success; result = { code, output }.
function provisionLinux(opts, done) {
    const host = opts.host;
    const port = (opts.port != null) ? opts.port : 22;
    const username = opts.username || '';
    const password = opts.password || '';
    const targetUser = opts.targetUser || username;
    const rootUsername = opts.rootUsername || '';
    const rootPassword = opts.rootPassword || '';
    const onProgress = (typeof opts.onProgress === 'function') ? opts.onProgress : function () { };
    const timeoutMs = opts.timeoutMs || (20 * 60 * 1000);

    if ((host == null) || (host === '') || (username == null) || (username === '')) {
        done(new Error('Provisioning requires a host and username'));
        return;
    }

    const conn = new Client();
    let finished = false;

    function finish(err, result) {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        try { conn.end(); } catch (e) { }
        done(err, result);
    }

    const timer = setTimeout(function () {
        finish(new Error('Provisioning timed out after ' + Math.round(timeoutMs / 1000) + 's'));
    }, timeoutMs);

    let lastProgress = 0;
    function emitProgress(raw) {
        const line = String(raw).replace(/\r/g, '').trim();
        if (line === '') return;
        const isMarker = (line.indexOf('NT-PROVISION') === 0);
        const now = Date.now();
        if (!isMarker && (now - lastProgress < 500)) return;
        lastProgress = now;
        try { onProgress(line.length > 200 ? line.substring(0, 200) : line); } catch (e) { }
    }

    conn.on('ready', function () {
        // Determine whether we are already root (no sudo password needed).
        conn.exec('id -u', function (err, stream) {
            if (err) { finish(new Error('SSH exec failed: ' + err.message)); return; }
            let out = '';
            stream.on('data', function (d) { out += d.toString(); });
            stream.stderr.on('data', function () { });
            stream.on('close', function () {
                const isRoot = (out.trim() === '0');
                uploadAndRun(isRoot);
            });
        });
    });

    function uploadAndRun(isRoot) {
        conn.sftp(function (err, sftp) {
            if (err) { finish(new Error('SFTP failed: ' + err.message)); return; }
            sftp.writeFile('/tmp/nt-provision.sh', PROVISION_SCRIPT, { mode: 0o755 }, function (err2) {
                if (err2) { finish(new Error('SFTP write failed: ' + err2.message)); return; }
                // If a separate root credential was supplied, run `sudo -u <rootUsername> -S`
                // so the provisioning script executes as that account (root by default).
                const sudoUser = (rootUsername !== '') ? ('-u ' + shellQuote(rootUsername) + ' ') : '';
                const cmd = (isRoot ? 'bash' : ("sudo -S " + sudoUser + "-p '' bash")) + ' /tmp/nt-provision.sh ' + shellQuote(targetUser);
                conn.exec(cmd, function (err3, stream) {
                    if (err3) { finish(new Error('SSH exec failed: ' + err3.message)); return; }
                    const sudoPass = (rootPassword !== '') ? rootPassword : password;
                    if (!isRoot && sudoPass !== '') {
                        // Feed the sudo password; `sudo -S` reads one line from stdin.
                        stream.write(sudoPass + '\n');
                    }
                    stream.end();
                    let output = '';
                    stream.on('data', function (d) { output += d.toString(); emitProgress(d.toString()); });
                    stream.stderr.on('data', function (d) { output += d.toString(); emitProgress(d.toString()); });
                    stream.on('close', function (code) {
                        if (output.indexOf('NT-PROVISION-DONE') >= 0) {
                            finish(null, { code: code, output: output });
                        } else {
                            const tail = output.split(/\r?\n/).filter(function (l) { return l.trim() !== ''; }).slice(-3).join(' | ');
                            finish(new Error('Provisioning script did not complete' + (code != null ? ' (exit ' + code + ')' : '') + (tail ? ': ' + tail : '')), { code: code, output: output });
                        }
                    });
                });
            });
        });
    }

    conn.on('error', function (err) {
        finish(new Error('SSH connection failed: ' + err.message));
    });
    conn.on('close', function () {
        if (!finished) finish(new Error('SSH connection closed unexpectedly'));
    });

    conn.connect({
        host: host,
        port: port,
        username: username,
        password: password,
        readyTimeout: 30000,
        keepaliveInterval: 10000,
        keepaliveCountMax: 3
    });
}

module.exports = {
    provisionLinux: provisionLinux,
    PROVISION_SCRIPT: PROVISION_SCRIPT
};
