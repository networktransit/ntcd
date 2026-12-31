// NTCD Phase 2: Credential Rotation & Account Discovery engine.
//
// Rotation:
//   - policy in nt-vault.db: rotation_rules (global defaults + per-secret overrides)
//     max_age_days (0 = scheduled rotation disabled), rotate_after_use, enabled,
//     discovery_interval_hours
//   - rotators: Windows local accounts over WinRM (ntwinrm.js), Linux/SSH passwords
//     and SSH keys over ssh2, plus drop-in script hooks in ./ntvault-rotators/
//     (override directory: NT_VAULT_ROTATORS_DIR)
//   - every attempt is recorded in rotation_runs and the vault audit log; secrets
//     are only committed to the vault AFTER the new credential has been verified
//     on the target (rollback is attempted when verification fails)
//   - triggers: manual (API/CLI), schedule (scheduler tick), post-use (session end)
//
// Discovery (read-only):
//   - Windows: local Administrators / Remote Desktop Users, local users, services,
//     scheduled tasks (over WinRM, using the bound node_rdp credential)
//   - Linux/SSH: sudo/wheel/admin groups, sudoers entries, authorized_keys per
//     privileged user, systemd service accounts (over SSH via node_ssh or node_rdp)
//   - findings reconciled against vault bindings: vaulted vs unvaulted, with a
//     recommended binding for one-click vaulting.

'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const childProcess = require('child_process');
const ntv = require('./ntvault.js');

const DAY_MS = 86400000;
const PASSWORD_POLICY = {
    length: 20,
    upper: 'ABCDEFGHJKLMNPQRSTUVWXYZ',
    lower: 'abcdefghijkmnopqrstuvwxyz',
    digits: '23456789',
    symbols: '!@#%^*-_=+.'
};

// ===========================================================================
// Small helpers
// ===========================================================================
function log(msg) { try { console.log('[NTROTATION] ' + msg); } catch (e) { } }
function nowMs() { return Date.now(); }
function asInt(v) { const n = parseInt(v, 10); return isNaN(n) ? null : n; }
function truncate(s, n) { s = String(s == null ? '' : s); return (s.length > n) ? (s.substring(0, n) + '…') : s; }
function parseJsonSafe(s) { try { return JSON.parse(s); } catch (e) { return null; } }
function itemArray(v) { if (v == null) return []; return Array.isArray(v) ? v : [v]; }

// ===========================================================================
// Rotation rules
// ===========================================================================
function getGlobalRule(datapath) {
    const db = ntv.open(datapath).db;
    let row = db.prepare("SELECT * FROM rotation_rules WHERE scope = 'global' AND ref = ''").get();
    if (row == null) {
        db.prepare("INSERT OR IGNORE INTO rotation_rules(scope, ref, max_age_days, rotate_after_use, enabled, discovery_interval_hours, updated_at, updated_by) VALUES('global','',90,0,1,24,?,?)")
            .run(nowMs(), 'system');
        row = db.prepare("SELECT * FROM rotation_rules WHERE scope = 'global' AND ref = ''").get();
    }
    return {
        maxAgeDays: (row.max_age_days == null) ? 90 : row.max_age_days,
        rotateAfterUse: row.rotate_after_use === 1,
        enabled: row.enabled !== 0,
        discoveryIntervalHours: (row.discovery_interval_hours == null) ? 24 : row.discovery_interval_hours,
        updatedAt: row.updated_at || 0,
        updatedBy: row.updated_by || ''
    };
}

function setGlobalRule(datapath, patch, actor) {
    patch = patch || {};
    actor = actor || {};
    const db = ntv.open(datapath).db;
    const cur = getGlobalRule(datapath);
    let maxAgeDays = cur.maxAgeDays, rotateAfterUse = cur.rotateAfterUse, enabled = cur.enabled, discoveryIntervalHours = cur.discoveryIntervalHours;
    if (patch.maxAgeDays !== undefined) {
        const n = asInt(patch.maxAgeDays);
        if ((n == null) || (n < 0) || (n > 3650)) throw new Error('maxAgeDays must be between 0 and 3650');
        maxAgeDays = n;
    }
    if (patch.rotateAfterUse !== undefined) rotateAfterUse = parseBool(patch.rotateAfterUse);
    if (patch.enabled !== undefined) enabled = parseBool(patch.enabled);
    if (patch.discoveryIntervalHours !== undefined) {
        const n = asInt(patch.discoveryIntervalHours);
        if ((n == null) || (n < 0) || (n > 720)) throw new Error('discoveryIntervalHours must be between 0 and 720');
        discoveryIntervalHours = n;
    }
    db.prepare("INSERT INTO rotation_rules(scope, ref, max_age_days, rotate_after_use, enabled, discovery_interval_hours, updated_at, updated_by) VALUES('global','',?,?,?,?,?,?) " +
        "ON CONFLICT(scope, ref) DO UPDATE SET max_age_days=excluded.max_age_days, rotate_after_use=excluded.rotate_after_use, enabled=excluded.enabled, discovery_interval_hours=excluded.discovery_interval_hours, updated_at=excluded.updated_at, updated_by=excluded.updated_by")
        .run(maxAgeDays, rotateAfterUse ? 1 : 0, enabled ? 1 : 0, discoveryIntervalHours, nowMs(), actor.actor || '');
    return getGlobalRule(datapath);
}

function parseBool(v) { return (v === true) || (v === 1) || (v === '1') || (v === 'true') || (v === 'on'); }

function getSecretRule(datapath, secretId) {
    const db = ntv.open(datapath).db;
    const row = db.prepare("SELECT * FROM rotation_rules WHERE scope = 'secret' AND ref = ?").get(String(secretId));
    if (row == null) return null;
    return {
        maxAgeDays: (row.max_age_days == null) ? null : row.max_age_days,
        rotateAfterUse: (row.rotate_after_use == null) ? null : (row.rotate_after_use === 1),
        updatedAt: row.updated_at || 0,
        updatedBy: row.updated_by || ''
    };
}

function setSecretRule(datapath, secretId, patch, actor) {
    patch = patch || {};
    actor = actor || {};
    const db = ntv.open(datapath).db;
    if (ntv.getSecretMeta(datapath, secretId) == null) throw new Error('Credential not found');
    const cur = getSecretRule(datapath, secretId) || { maxAgeDays: null, rotateAfterUse: null };
    let maxAgeDays = cur.maxAgeDays, rotateAfterUse = cur.rotateAfterUse;
    if (patch.maxAgeDays !== undefined) {
        if (patch.maxAgeDays === null || patch.maxAgeDays === '' || patch.maxAgeDays === 'inherit') maxAgeDays = null;
        else {
            const n = asInt(patch.maxAgeDays);
            if ((n == null) || (n < 0) || (n > 3650)) throw new Error('maxAgeDays override must be between 0 and 3650, or null to inherit');
            maxAgeDays = n;
        }
    }
    if (patch.rotateAfterUse !== undefined) {
        if (patch.rotateAfterUse === null || patch.rotateAfterUse === 'inherit') rotateAfterUse = null;
        else rotateAfterUse = parseBool(patch.rotateAfterUse);
    }
    if ((maxAgeDays == null) && (rotateAfterUse == null)) {
        db.prepare("DELETE FROM rotation_rules WHERE scope = 'secret' AND ref = ?").run(String(secretId));
        return null;
    }
    db.prepare("INSERT INTO rotation_rules(scope, ref, max_age_days, rotate_after_use, enabled, discovery_interval_hours, updated_at, updated_by) VALUES('secret',?,?,?,1,0,?,?) " +
        "ON CONFLICT(scope, ref) DO UPDATE SET max_age_days=excluded.max_age_days, rotate_after_use=excluded.rotate_after_use, updated_at=excluded.updated_at, updated_by=excluded.updated_by")
        .run(String(secretId), maxAgeDays, (rotateAfterUse == null) ? null : (rotateAfterUse ? 1 : 0), nowMs(), actor.actor || '');
    return getSecretRule(datapath, secretId);
}

function isManualOnlySecret(secret) {
    const bs = secret.bindings || [];
    if (bs.length === 0) return false;
    for (let i = 0; i < bs.length; i++) {
        if ((bs[i].kind !== 'webapp_basic') && (bs[i].kind !== 'generic')) return false;
    }
    return true;
}

function pickNodeBinding(secret) {
    const bs = secret.bindings || [];
    for (let i = 0; i < bs.length; i++) {
        if ((bs[i].kind === 'node_rdp') || (bs[i].kind === 'node_ssh') || (bs[i].kind === 'node_root')) return bs[i];
    }
    return (bs.length > 0) ? bs[0] : null;
}

function effectiveRule(datapath, secret, glob) {
    if (secret == null) return null;
    const g = glob || getGlobalRule(datapath);
    const ov = getSecretRule(datapath, secret.id);
    const hasMax = (ov != null) && (ov.maxAgeDays != null);
    const hasAfter = (ov != null) && (ov.rotateAfterUse != null);
    const maxAgeDays = hasMax ? ov.maxAgeDays : g.maxAgeDays;
    const rotateAfterUse = hasAfter ? ov.rotateAfterUse : g.rotateAfterUse;
    const base = secret.lastRotatedAt || secret.createdAt || 0;
    const dueAt = (maxAgeDays > 0) ? (base + maxAgeDays * DAY_MS) : null;
    const now = nowMs();
    const ageDays = Math.max(0, Math.floor((now - base) / DAY_MS));
    const stale = (maxAgeDays > 0) && (now >= dueAt);
    const binding = pickNodeBinding(secret);
    return {
        maxAgeDays: maxAgeDays, rotateAfterUse: rotateAfterUse,
        maxAgeSource: hasMax ? 'credential' : 'global',
        rotateAfterUseSource: hasAfter ? 'credential' : 'global',
        override: { maxAgeDays: (ov == null) ? null : ov.maxAgeDays, rotateAfterUse: (ov == null) ? null : ov.rotateAfterUse },
        lastRotatedAt: base, ageDays: ageDays,
        dueAt: dueAt, due: stale, stale: stale,
        dueInMs: (dueAt == null) ? null : (dueAt - now),
        staleDays: stale ? Math.max(0, Math.floor((now - dueAt) / DAY_MS)) : 0,
        manualOnly: isManualOnlySecret(secret),
        binding: binding,
        scheduled: (maxAgeDays > 0) && g.enabled && !isManualOnlySecret(secret) && (binding != null) && (['node_rdp', 'node_ssh', 'node_root'].indexOf(binding.kind) >= 0)
    };
}

function dueSecrets(datapath, now) {
    const g = getGlobalRule(datapath);
    if (!g.enabled) return [];
    const t = (now == null) ? nowMs() : now;
    const secrets = ntv.listSecrets(datapath);
    const out = [];
    for (let i = 0; i < secrets.length; i++) {
        const s = secrets[i];
        const r = effectiveRule(datapath, s, g);
        if (!r.scheduled || !r.due || (r.dueAt == null) || (t < r.dueAt)) continue;
        out.push({ secretId: s.id, name: s.name, binding: r.binding, dueAt: r.dueAt, lastRotatedAt: r.lastRotatedAt });
    }
    out.sort(function (a, b) { return (a.dueAt || 0) - (b.dueAt || 0); });
    return out;
}

// ===========================================================================
// Rotation run history
// ===========================================================================
function startRun(datapath, info) {
    const db = ntv.open(datapath).db;
    const res = db.prepare("INSERT INTO rotation_runs(secret_id, secret_name, binding_kind, binding_ref, trigger, status, started_at, actor, actor_name) VALUES(?,?,?,?,?,?,?,?,?)")
        .run(String(info.secretId), info.secretName || '', info.kind || null, info.ref || null, info.trigger || 'manual', 'running', nowMs(), info.actor || '', info.actorName || '');
    return Number(res.lastInsertRowid);
}
function finishRun(datapath, runId, status, detail) {
    const db = ntv.open(datapath).db;
    let detailText = null;
    if (detail != null) detailText = (typeof detail === 'string') ? detail : JSON.stringify(detail);
    db.prepare("UPDATE rotation_runs SET status = ?, finished_at = ?, detail = ? WHERE id = ?").run(status, nowMs(), detailText, runId);
}
function runRow(r) {
    if (r == null) return null;
    return {
        id: r.id, secretId: r.secret_id, secretName: r.secret_name || '', bindingKind: r.binding_kind || '', bindingRef: r.binding_ref || '',
        trigger: r.trigger, status: r.status, startedAt: r.started_at, finishedAt: r.finished_at,
        durationMs: (r.finished_at ? (r.finished_at - r.started_at) : null),
        actor: r.actor || '', actorName: r.actor_name || '', detail: parseJsonSafe(r.detail) || r.detail || null
    };
}
function listRuns(datapath, opts) {
    const db = ntv.open(datapath).db;
    opts = opts || {};
    let limit = asInt(opts.limit); if ((limit == null) || (limit < 1)) limit = 30; if (limit > 500) limit = 500;
    const rows = (opts.secretId != null)
        ? db.prepare("SELECT * FROM rotation_runs WHERE secret_id = ? ORDER BY id DESC LIMIT ?").all(String(opts.secretId), limit)
        : db.prepare("SELECT * FROM rotation_runs ORDER BY id DESC LIMIT ?").all(limit);
    return rows.map(runRow);
}
function latestRunBySecret(datapath) {
    const db = ntv.open(datapath).db;
    const rows = db.prepare("SELECT r.* FROM rotation_runs r JOIN (SELECT secret_id, MAX(id) AS m FROM rotation_runs GROUP BY secret_id) x ON r.id = x.m").all();
    const out = {};
    rows.forEach(function (r) { out[r.secret_id] = runRow(r); });
    return out;
}

// ===========================================================================
// Password generator
// ===========================================================================
function generatePassword(opts) {
    opts = opts || {};
    const length = Math.max(16, Math.min(120, asInt(opts.length) || PASSWORD_POLICY.length));
    const sets = [PASSWORD_POLICY.upper, PASSWORD_POLICY.lower, PASSWORD_POLICY.digits, PASSWORD_POLICY.symbols];
    const all = sets.join('');
    const chars = [];
    for (let i = 0; i < sets.length; i++) chars.push(sets[i][crypto.randomInt(sets[i].length)]);
    while (chars.length < length) chars.push(all[crypto.randomInt(all.length)]);
    for (let i = chars.length - 1; i > 0; i--) {
        const j = crypto.randomInt(i + 1);
        const t = chars[i]; chars[i] = chars[j]; chars[j] = t;
    }
    return chars.join('');
}

// ===========================================================================
// Credential lookup helpers for the engine (no audit/touch; engine logs its own)
// ===========================================================================
function getBindingCred(datapath, kind, nodeId) {
    const b = ntv.bindingFor(datapath, kind, nodeId);
    if (b == null) return null;
    const val = ntv.getSecretValue(datapath, b.secretId);
    if (val == null) return null;
    return { secretId: b.secretId, username: val.username || '', domain: val.domain || '', password: val.password || '', privateKey: val.privateKey || '', privateKeyPass: val.privateKeyPass || '', type: val.type };
}

// ===========================================================================
// SSH primitives (ssh2 1.x)
// ===========================================================================
function connectSsh(opts, cb) {
    let Client;
    try { Client = require('ssh2').Client; } catch (e) { cb(e); return; }
    const conn = new Client();
    let settled = false;
    const timeoutMs = opts.timeoutMs || 12000;
    const finish = function (err, api) {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (err) { try { conn.end(); } catch (e) { } cb(err); return; }
        cb(null, api);
    };
    const timer = setTimeout(function () { finish(new Error('SSH connect timeout')); }, timeoutMs + 2000);
    conn.on('ready', function () {
        const api = {
            exec: function (command, input, cb2) {
                let done = false;
                const to = setTimeout(function () { if (!done) { done = true; try { conn.end(); } catch (e) { } cb2(new Error('SSH exec timeout')); } }, opts.execTimeoutMs || 30000);
                conn.exec(command, function (err, stream) {
                    if (err) { if (!done) { done = true; clearTimeout(to); cb2(err); } return; }
                    let stdout = '', stderr = '', code = null, sig = null;
                    stream.on('data', function (d) { if (stdout.length < 200000) stdout += d.toString('utf8'); });
                    stream.stderr.on('data', function (d) { if (stderr.length < 200000) stderr += d.toString('utf8'); });
                    stream.on('close', function (c, s) {
                        if (done) return; done = true; clearTimeout(to);
                        cb2(null, { code: (c == null) ? 0 : c, signal: s || null, stdout: stdout, stderr: stderr });
                    });
                    try { if (input != null) stream.end(String(input)); else stream.end(); } catch (e) { }
                });
            },
            end: function () { try { conn.end(); } catch (e) { } },
            raw: conn
        };
        finish(null, api);
    });
    conn.on('error', function (err) { finish(err || new Error('SSH connection error')); });
    conn.on('timeout', function () { finish(new Error('SSH handshake timeout')); });
    conn.on('close', function () { if (!settled) finish(new Error('SSH connection closed during handshake')); });
    try {
        const cfg = { host: opts.host, port: opts.port || 22, username: opts.username, readyTimeout: timeoutMs };
        if (opts.password != null) cfg.password = opts.password;
        if (opts.privateKey != null && opts.privateKey !== '') cfg.privateKey = opts.privateKey;
        if (opts.passphrase != null && opts.passphrase !== '') cfg.passphrase = opts.passphrase;
        conn.connect(cfg);
    } catch (e) { finish(e); }
}

function sshRun(opts, command, input, cb) {
    connectSsh(opts, function (err, conn) {
        if (err) { cb(err); return; }
        conn.exec(command, input == null ? null : input, function (err2, res) {
            conn.end();
            cb(err2, res);
        });
    });
}

function shq(s) { return "'" + String(s).replace(/'/g, "'\\''") + "'"; }

function sshPortOf(node) {
    const p = asInt(node && node.sshport);
    return ((p != null) && (p > 0) && (p < 65536)) ? p : 22;
}

// ===========================================================================
// Windows helpers (WinRM via ntwinrm.js)
// ===========================================================================
function psEncode(script) { return Buffer.from(String(script), 'utf16le').toString('base64'); }
function psQuote(s) { return "'" + String(s).replace(/'/g, "''") + "'"; }

function winrmExec(node, username, password, domain, script, timeoutMs, cb) {
    let ntwinrm;
    try { ntwinrm = require('./ntwinrm.js'); } catch (e) { cb(e); return; }
    const command = 'powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -EncodedCommand ' + psEncode(script);
    try {
        ntwinrm.exec({ host: node.host, port: 5985, username: username, password: password, domain: domain || '', command: command, timeout: timeoutMs || 45000 }, function (err, stdout, stderr, exitCode) {
            cb(err || null, { stdout: String(stdout || ''), stderr: String(stderr || ''), exitCode: (exitCode == null) ? null : exitCode });
        });
    } catch (e) { cb(e); }
}
function winrmResultOk(err, r) {
    if (err != null) return false;
    if (r == null) return false;
    if ((r.exitCode != null) && (r.exitCode !== 0)) return false;
    return true;
}
function cleanWinrmErr(err) {
    let msg = (err && err.message) || String(err || '');
    const m = /<f:Message[^>]*>([\s\S]*?)<\/f:Message>/.exec(msg) || /<s:Text[^>]*>([\s\S]*?)<\/s:Text>/.exec(msg);
    if (m) msg = m[1];
    return msg.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}
function describeWinrm(err, r) {
    if (err != null) return truncate(cleanWinrmErr(err), 220);
    if (r == null) return 'no response';
    return truncate(('exit=' + r.exitCode + ' ' + (r.stderr || r.stdout || '')).trim(), 220);
}
function normalizeWindowsAccount(username, domain) {
    let u = String(username || '').trim();
    if (u === '') return null;
    if (u.indexOf('\\') >= 0) {
        const parts = u.split('\\');
        const dom = parts[0];
        if (dom && (dom !== '.') && (dom !== 'localhost')) return null; // domain account
        u = parts.slice(1).join('\\');
    }
    if ((domain != null) && (String(domain).trim() !== '') && (String(domain).trim() !== '.')) return null; // domain account
    if (u.indexOf('@') >= 0) return null;
    if ((u === '') || (u.length > 256)) return null;
    return u;
}

const WIN_PREFLIGHT_SCRIPT = "Write-Output ('NTCD-PREFLIGHT:' + $env:COMPUTERNAME + ':' + [System.Security.Principal.WindowsIdentity]::GetCurrent().Name)";

function setWindowsPasswordScript(user, newPassword) {
    return [
        "$ErrorActionPreference = 'Stop'",
        "try {",
        "  $p = ConvertTo-SecureString -AsPlainText -Force -String " + psQuote(newPassword),
        "  Set-LocalUser -Name " + psQuote(user) + " -Password $p -ErrorAction Stop",
        "  Write-Output 'NTCD-SET-OK'",
        "} catch {",
        "  try {",
        "    $acct = [ADSI]('WinNT://./' + " + psQuote(user) + " + ',user')",
        "    $acct.SetPassword(" + psQuote(newPassword) + ")",
        "    $acct.SetInfo()",
        "    Write-Output 'NTCD-SET-OK'",
        "  } catch {",
        "    Write-Output ('NTCD-SET-FAILED:' + $_.Exception.Message)",
        "    exit 1",
        "  }",
        "}"
    ].join('\r\n');
}

function verifyWindowsCred(node, username, password, domain, attempts, cb) {
    let left = Math.max(1, attempts || 1);
    function tryOnce() {
        winrmExec(node, username, password, domain, WIN_PREFLIGHT_SCRIPT, 25000, function (err, r) {
            if (winrmResultOk(err, r) && (r.stdout.indexOf('NTCD-PREFLIGHT:') >= 0)) { cb(true, 'whoami ok'); return; }
            left--;
            if (left <= 0) { cb(false, describeWinrm(err, r)); return; }
            setTimeout(tryOnce, 1200);
        });
    }
    tryOnce();
}

function rotateWindows(ctx, cb) {
    const node = ctx.node;
    const user = normalizeWindowsAccount(ctx.username, ctx.domain);
    if (user == null) { cb({ message: 'unsupported account for local rotation (domain accounts are not rotated)' }); return; }
    if ((ctx.oldPassword == null) || (ctx.oldPassword === '')) { cb({ message: 'stored credential has no password' }); return; }
    const actor = { username: ctx.username, domain: ctx.domain };

    function preflight(next) {
        winrmExec(node, actor.username, ctx.oldPassword, actor.domain, WIN_PREFLIGHT_SCRIPT, 30000, function (err, r) {
            if (!winrmResultOk(err, r) || (r.stdout.indexOf('NTCD-PREFLIGHT:') < 0)) {
                next('current credential could not authenticate over WinRM: ' + describeWinrm(err, r));
                return;
            }
            next(null, r.stdout.trim());
        });
    }

    preflight(function (perr, who) {
        if (perr) { cb({ message: perr }); return; }
        if (ctx.dryRun === true) { cb(null, { dryRun: true, detail: 'pre-flight ok (' + who + '); would set a new local password via WinRM' }); return; }
        const script = setWindowsPasswordScript(user, ctx.newPassword);
        winrmExec(node, actor.username, ctx.oldPassword, actor.domain, script, 45000, function (err, r) {
            const execDesc = describeWinrm(err, r);
            // Set-LocalUser invalidates the NTLM/WinRM credentials used by this very
            // session: the WSMan request that carries the change (or the polling
            // request right after it) can return 401 AFTER the password was already
            // changed. So the exec result alone is not authoritative — ALWAYS verify
            // the NEW password with a fresh WinRM login before deciding the outcome.
            verifyWindowsCred(node, actor.username, ctx.newPassword, actor.domain, 3, function (vokNew, vdetailNew) {
                if (vokNew) {
                    const early = (err != null) || (r == null) || (r.exitCode != null && r.exitCode !== 0) || (String((r && r.stdout) || '').indexOf('NTCD-SET-OK') < 0) || String((r && r.stdout) || '').indexOf('NTCD-SET-FAILED') >= 0;
                    cb(null, { detail: 'new credential verified via WinRM (' + who + ')' + (early ? ' — change session ended early (' + execDesc + ') but the new password works' : '') });
                    return;
                }
                // New password does not work. Check whether the old one is still valid
                // (i.e. the change never applied / was rejected by the target).
                verifyWindowsCred(node, actor.username, ctx.oldPassword, actor.domain, 2, function (vokOld, vdetailOld) {
                    if (vokOld) { cb({ message: 'password change failed (old credential still valid): ' + execDesc }); return; }
                    // Neither the new nor the old password authenticates. The change most
                    // likely applied but could not be verified (transient WinRM failure?).
                    // Keep the candidate new password in the vault so the credential is
                    // never lost: commitCandidate tells the engine to store newPassword
                    // even though the run is marked failed.
                    cb({ message: 'new password could not be verified (' + vdetailNew + ') and the old credential is no longer accepted (' + vdetailOld + '); candidate password stored in the vault — verify login manually', rolledBack: false, commitCandidate: true });
                });
            });
        });
    });
}

// ===========================================================================
// Linux password rotator (SSH; chpasswd via root binding or sudo -n)
// ===========================================================================
function rotateLinuxPassword(ctx, cb) {
    const node = ctx.node, datapath = ctx.datapath;
    const user = String(ctx.username || '').trim();
    const newPass = String(ctx.newPassword || '');
    if (user === '') { cb({ message: 'stored credential has no username' }); return; }
    if ((ctx.oldPassword == null) || (ctx.oldPassword === '')) { cb({ message: 'stored credential has no password' }); return; }
    if ((user.indexOf(':') >= 0) || (user.indexOf('\n') >= 0) || (newPass.indexOf(':') >= 0) || (newPass.indexOf('\n') >= 0)) { cb({ message: 'invalid characters in username/password' }); return; }

    let rootCred = null;
    try { if (ctx.binding.kind !== 'node_root') rootCred = getBindingCred(datapath, 'node_root', node.id); } catch (e) { }
    if ((rootCred != null) && (!rootCred.password || rootCred.type === 'ssh_key')) {
        // Root binding exists but is an SSH key: connect with the key (no password needed for chpasswd).
    }

    const conns = [];
    function closeAll() { conns.forEach(function (c) { try { c.end(); } catch (e) { } }); }
    function done(err, res) { closeAll(); cb(err, res); }
    function openAs(label, cred, cb2) {
        const opts = { host: node.host, port: sshPortOf(node), username: cred.username, timeoutMs: 12000 };
        if (cred.privateKey) { opts.privateKey = cred.privateKey; if (cred.privateKeyPass) opts.passphrase = cred.privateKeyPass; }
        else opts.password = cred.password;
        connectSsh(opts, function (err, conn) {
            if (err) { cb2(truncate(label + ' SSH connect failed: ' + ((err && err.message) || err), 220)); return; }
            conns.push(conn);
            cb2(null, conn);
        });
    }

    // Step 1: pre-flight with the credential being rotated (unless it is root and root binding exists).
    let targetConn = null;
    if (user === 'root' && rootCred != null) {
        // The node_root binding is the credential being rotated.
        rootCred = null;
    }
    const targetCred = { username: user, password: ctx.oldPassword };
    openAs('current credential', targetCred, function (terr, tconn) {
        if (terr) {
            if (rootCred != null) { targetConn = null; }
            else { done({ message: 'current credential SSH login failed: ' + terr }); return; }
        } else { targetConn = tconn; }

        function afterPreflight() {
            // Choose the channel for chpasswd.
            let changeConn = null, cmd = null, via = '';
            function useRoot() {
                openAs('root credential (node_root)', { username: rootCred.username || 'root', password: rootCred.password, privateKey: rootCred.privateKey || '', privateKeyPass: rootCred.privateKeyPass || '' }, function (rerr, rconn) {
                    if (rerr) { done({ message: 'root credential check failed: ' + rerr }); return; }
                    rconn.exec('id -u', null, function (e, r) {
                        if (e || (r.code !== 0)) { done({ message: 'root credential check failed: ' + ((e && e.message) || (r && r.stderr) || 'not root') }); return; }
                        changeConn = rconn; cmd = 'chpasswd'; via = 'root credential'; apply();
                    });
                });
            }
            function useTargetSudo() {
                if (targetConn == null) { done({ message: 'no usable connection to target' }); return; }
                targetConn.exec('sudo -n true', null, function (e, r) {
                    const outText = (r != null) ? String((r.stdout || '') + (r.stderr || '')).trim() : '';
                    if (!e && (r != null) && (r.code === 0) && (outText === '')) {
                        changeConn = targetConn; cmd = 'sudo -n chpasswd'; via = 'sudo -n'; apply();
                        return;
                    }
                    const denied = /not allowed to execute|may not run sudo|not in the sudoers/i.test(outText);
                    const wantsPw = !denied && (/password is required|a terminal is required|no tty present/i.test(outText) || ((r != null) && (r.code !== 0) && (outText === '')));
                    if (wantsPw) {
                        // Self-service sudo: the user's own current password authenticates sudo (-S)
                        // on the first stdin line; chpasswd reads the remaining line. The password
                        // never appears on the command line. Uses the existing SSH session.
                        changeConn = targetConn; cmd = 'sudo -S chpasswd'; via = 'sudo -S (password)'; apply();
                        return;
                    }
                    let hint = '';
                    if (denied) hint = ' — ' + user + ' is not allowed to run sudo; bind a node_root credential to this device to enable rotation';
                    else if (outText !== '') hint = ' (unexpected shell output: ' + truncate(outText.split(/\r?\n/)[0], 100) + ' — this does not look like a Linux shell; add a rotator hook in ntvault-rotators/ or rotate manually)';
                    done({ message: 'no root credential (node_root) bound and sudo authentication is unavailable for ' + user + hint });
                });
            }
            function useTargetRoot() {
                if (targetConn == null) { done({ message: 'no usable connection to target' }); return; }
                changeConn = targetConn; cmd = 'chpasswd'; via = 'root login'; apply();
            }
            function chpasswdInput(sudoPassword, newPassword) {
                if (cmd === 'sudo -S chpasswd') return String(sudoPassword) + '\n' + user + ':' + String(newPassword) + '\n';
                return user + ':' + String(newPassword) + '\n';
            }
            function apply() {
                if (ctx.dryRun === true) { done(null, { dryRun: true, detail: 'pre-flight ok; would change the password via ' + via + ' chpasswd' }); return; }
                changeConn.exec(cmd, chpasswdInput(ctx.oldPassword, newPass), function (cerr, cres) {
                    const chOut = (cres != null) ? String((cres.stdout || '') + (cres.stderr || '')).trim() : '';
                    if (cerr || (cres == null) || (cres.code !== 0) || /(chpasswd:\s*.*(error|fail)|Unrecognized command|invalid command|syntax error|Sorry, try again|incorrect password|authentication failure)/i.test(chOut)) {
                        done({ message: 'chpasswd failed: ' + truncate(((cerr && cerr.message) || chOut || 'unknown error'), 220) });
                        return;
                    }
                    // Verify: a fresh connection with the new password.
                    openAs('new credential', { username: user, password: newPass }, function (verr, vconn) {
                        if (verr == null) {
                            vconn.exec('id -un', null, function (ie, ir) {
                                if (ie || (ir == null) || (ir.code !== 0)) {
                                    rollback('new-password login check failed: ' + ((ie && ie.message) || (ir && ir.stderr) || 'id failed'));
                                } else {
                                    done(null, { detail: 'new password verified via SSH (' + via + '); id -un=' + ir.stdout.trim() });
                                }
                            });
                            return;
                        }
                        rollback('new credential could not authenticate over SSH: ' + verr);
                    });
                });
                function rollback(reason) {
                    // Restore the old password over the existing change channel (sessions usually survive chpasswd).
                    let oldCmd = cmd;
                    changeConn.exec(oldCmd, chpasswdInput(newPass, ctx.oldPassword), function (rerr, rres) {
                        const setOk = (rerr == null) && (rres != null) && (rres.code === 0);
                        if (!setOk) { done({ message: reason + '; rollback failed: ' + truncate(((rerr && rerr.message) || (rres && (rres.stderr || rres.stdout)) || 'unknown'), 180), rolledBack: false }); return; }
                        openAs('restored credential', { username: user, password: ctx.oldPassword }, function (oerr) {
                            done({ message: reason + (oerr == null ? '; old password restored and verified' : '; old password restore could not be verified'), rolledBack: (oerr == null) });
                        });
                    });
                }
            }

            if (rootCred != null) useRoot();
            else if (user === 'root') useTargetRoot();
            else useTargetSudo();
        }
        afterPreflight();
    });
}

// ===========================================================================
// SSH key rotator (node_ssh binding with type ssh_key)
// ===========================================================================
function rotateSshKey(ctx, cb) {
    const node = ctx.node, datapath = ctx.datapath;
    const user = String(ctx.username || '').trim();
    const oldKey = String(ctx.oldPrivateKey || '');
    const oldPass = ctx.oldPrivateKeyPass || '';
    if ((user === '') || (oldKey === '')) { cb({ message: 'stored credential has no username or private key' }); return; }
    let tmpDir = null;
    const conns = [];
    function cleanup() {
        conns.forEach(function (c) { try { c.end(); } catch (e) { } });
        if (tmpDir != null) { try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (e) { } }
    }
    function done(err, res) { cleanup(); cb(err, res); }
    try {
        tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ntvault-key-'));
        try { fs.chmodSync(tmpDir, 0o700); } catch (e) { }
        const oldKeyPath = path.join(tmpDir, 'old_key');
        const newKeyPath = path.join(tmpDir, 'new_key');
        fs.writeFileSync(oldKeyPath, oldKey.endsWith('\n') ? oldKey : (oldKey + '\n'), { mode: 0o600 });
        let oldPub = '';
        try {
            const args = ['-y', '-f', oldKeyPath];
            if (oldPass) args.push('-P', String(oldPass));
            oldPub = childProcess.execFileSync('ssh-keygen', args, { timeout: 10000, stdio: ['ignore', 'pipe', 'pipe'] }).toString('utf8');
        } catch (e) { done({ message: 'could not derive the public key from the stored private key (wrong passphrase?)' }); return; }
        const oldBlob = String(oldPub).trim().split(/\s+/)[1] || '';
        const oldParts = String(oldPub).trim().split(/\s+/);

        try {
            childProcess.execFileSync('ssh-keygen', ['-t', 'ed25519', '-N', '', '-C', 'ntcd-vault-' + Date.now(), '-q', '-f', newKeyPath], { timeout: 15000, stdio: ['ignore', 'ignore', 'pipe'], mode: 0o600 });
        } catch (e) { done({ message: 'ssh-keygen failed: ' + truncate((e && e.message) || String(e), 200) }); return; }
        const newPriv = fs.readFileSync(newKeyPath, 'utf8');
        const newPub = fs.readFileSync(newKeyPath + '.pub', 'utf8').trim();
        try { fs.unlinkSync(newKeyPath); } catch (e) { }
        try { fs.unlinkSync(newKeyPath + '.pub'); } catch (e) { }

        connectSsh({ host: node.host, port: sshPortOf(node), username: user, privateKey: oldKey, passphrase: oldPass || undefined, timeoutMs: 12000 }, function (err, conn) {
            if (err) { done({ message: 'current SSH key could not authenticate: ' + truncate((err && err.message) || err, 200) }); return; }
            conns.push(conn);
            conn.exec('id -un', null, function (ie, ir) {
                if (ie || (ir == null) || (ir.code !== 0)) { done({ message: 'SSH pre-flight failed: ' + ((ie && ie.message) || (ir && ir.stderr) || 'id failed') }); return; }
                if (ctx.dryRun === true) { done(null, { dryRun: true, detail: 'pre-flight ok (' + ir.stdout.trim() + '); would install a new ed25519 key and remove the old one' }); return; }
                // Append the new public key.
                const appendCmd = 'umask 077; mkdir -p "$HOME/.ssh" && chmod 700 "$HOME/.ssh" && touch "$HOME/.ssh/authorized_keys" && chmod 600 "$HOME/.ssh/authorized_keys" && { grep -qxF ' + shq(newPub) + ' "$HOME/.ssh/authorized_keys" || printf \'%s\\n\' ' + shq(newPub) + ' >> "$HOME/.ssh/authorized_keys"; }';
                conn.exec(appendCmd, null, function (aerr, ares) {
                    if (aerr || (ares == null) || (ares.code !== 0)) { done({ message: 'could not append the new public key: ' + truncate(((aerr && aerr.message) || (ares && (ares.stderr || ares.stdout)) || 'unknown'), 200) }); return; }
                    // Verify the new key with a fresh connection before removing the old key.
                    connectSsh({ host: node.host, port: sshPortOf(node), username: user, privateKey: newPriv, timeoutMs: 12000 }, function (verr, vconn) {
                        const failVerify = function (reason) {
                            // Cleanup: remove the newly added key using the still-open original connection.
                            const rmNew = 'f="$HOME/.ssh/authorized_keys"; grep -vxF ' + shq(newPub) + ' "$f" > "$f.tmp.$$" && mv "$f.tmp.$$" "$f" && chmod 600 "$f"';
                            conn.exec(rmNew, null, function () { done({ message: reason + '; new key removed from authorized_keys', rolledBack: true }); });
                        };
                        if (verr) { failVerify('new key could not authenticate: ' + truncate((verr && verr.message) || verr, 200)); return; }
                        conns.push(vconn);
                        vconn.exec('id -un', null, function (ve, vr) {
                            if (ve || (vr == null) || (vr.code !== 0)) { failVerify('new key login check failed: ' + ((ve && ve.message) || (vr && vr.stderr) || 'id failed')); return; }
                            // Remove the old public key line (match the base64 blob).
                            let removed = true;
                            if (oldBlob !== '') {
                                const rmOld = 'f="$HOME/.ssh/authorized_keys"; grep -vF ' + shq(oldBlob) + ' "$f" > "$f.tmp.$$" && mv "$f.tmp.$$" "$f" && chmod 600 "$f"';
                                conn.exec(rmOld, null, function (re, rr) { removed = (re == null) && (rr != null) && (rr.code === 0); finishRotate(); });
                            } else { finishRotate(); }
                            function finishRotate() {
                                // Success: return the new key material for the engine to store in the vault.
                                done(null, { detail: 'new ed25519 key verified; old key ' + (removed ? 'removed' : 'could NOT be removed from authorized_keys'), newValue: { privateKey: newPriv, privateKeyPass: '' } });
                            }
                        });
                    });
                });
            });
        });
    } catch (e) { done({ message: 'key rotation error: ' + truncate((e && e.message) || String(e), 200) }); }
}

// ===========================================================================
// Drop-in rotator hooks (./ntvault-rotators/*.js)
// ===========================================================================
function hookDir() { return process.env.NT_VAULT_ROTATORS_DIR || path.join(__dirname, 'ntvault-rotators'); }
function loadHooks() {
    const dir = hookDir();
    let files = [];
    try { files = fs.readdirSync(dir).filter(function (f) { return /\.js$/.test(f); }).sort(); } catch (e) { return []; }
    const out = [];
    for (let i = 0; i < files.length; i++) {
        const p = path.join(dir, files[i]);
        try {
            delete require.cache[require.resolve(p)];
            const mod = require(p);
            if ((mod != null) && (typeof mod.rotate === 'function')) out.push({ name: mod.name || files[i], mod: mod });
        } catch (e) { log('hook load failed (' + files[i] + '): ' + ((e && e.message) || e)); }
    }
    return out;
}
function findHook(ctx) {
    const hooks = loadHooks();
    for (let i = 0; i < hooks.length; i++) {
        const mod = hooks[i].mod;
        if (Array.isArray(mod.kinds) && (mod.kinds.indexOf(ctx.binding.kind) < 0)) continue;
        if (typeof mod.match === 'function') {
            try { if (mod.match(ctx) !== true) continue; } catch (e) { continue; }
        }
        return hooks[i];
    }
    return null;
}
function runHook(hook, ctx, cb) {
    let done = false;
    const finish = function (err, res) {
        if (done) return; done = true;
        if (err) { cb({ message: truncate((err && err.message) || String(err), 300), rolledBack: (res && res.rolledBack) === true, commitCandidate: (res && res.commitCandidate) === true || (err && err.commitCandidate) === true }); return; }
        cb(null, res || {});
    };
    const timer = setTimeout(function () { finish(new Error('hook rotation timeout')); }, 120000);
    try {
        hook.mod.rotate(ctx, function (err, res) {
            clearTimeout(timer);
            finish(err, res);
        });
    } catch (e) { clearTimeout(timer); finish(e); }
}

// ===========================================================================
// Rotation engine
// ===========================================================================
const LOCKS = new Map(); // "datapath|secretId" -> true
const POSTUSE_GUARD = new Map(); // "datapath|secretId" -> timestamp

function lockKey(datapath, secretId) { return path.resolve(datapath) + '|' + String(secretId); }

function auditFail(datapath, meta, binding, opts, message) {
    try {
        ntv.writeAudit(datapath, {
            action: 'rotate-failed', secretId: meta.id, secretName: meta.name,
            actor: opts.actor || '', actorName: opts.actorName || '', ip: opts.ip || '',
            kind: binding ? binding.kind : null, ref: binding ? binding.ref : null,
            detail: { trigger: opts.trigger || 'manual', error: truncate(message, 300) }
        });
    } catch (e) { }
}

// rotateSecret(datapath, secretId, opts, cb)
//   opts: { trigger, actor, actorName, ip, dryRun, node, lookupNode }
//   cb(err, result) with result.status in: success | failed | rolled-back |
//     rollback-failed | skipped | manual | dry-run
function rotateSecret(datapath, secretId, opts, cb) {
    opts = opts || {};
    if (typeof cb !== 'function') cb = function () { };
    let meta;
    try { meta = ntv.getSecretMeta(datapath, secretId); } catch (e) { cb(e); return; }
    if (meta == null) { cb(new Error('Credential not found')); return; }
    const key = lockKey(datapath, secretId);
    if (LOCKS.get(key) === true) {
        cb(null, { status: 'skipped', secretId: meta.id, secretName: meta.name, message: 'a rotation for this credential is already running' });
        return;
    }
    const binding = pickNodeBinding(meta);
    const trigger = opts.trigger || 'manual';
    const actor = opts.actor || '', actorName = opts.actorName || '';
    const baseInfo = { secretId: meta.id, secretName: meta.name, kind: binding ? binding.kind : null, ref: binding ? binding.ref : null, trigger: trigger, actor: actor, actorName: actorName };

    function result(status, message, runId, extra) {
        return Object.assign({ status: status, message: message, runId: runId, secretId: meta.id, secretName: meta.name, trigger: trigger }, extra || {});
    }
    function runSkipped(status, message, detail) {
        const runId = startRun(datapath, baseInfo);
        finishRun(datapath, runId, status, detail || { message: message });
        cb(null, result(status, message, runId));
    }

    if (binding == null) { runSkipped('skipped', 'credential is not bound to any target'); return; }
    const manualOnly = isManualOnlySecret(meta);
    const typeIsKey = (meta.type === 'ssh_key');

    // Resolve the node for node_* bindings.
    function withNode(fn) {
        if (opts.node != null) { fn(null, opts.node); return; }
        if (typeof opts.lookupNode === 'function') { opts.lookupNode(binding.ref, function (err, node) { fn(err, node); }); return; }
        if ((opts.nodeMap != null) && (opts.nodeMap[binding.ref] != null)) { fn(null, opts.nodeMap[binding.ref]); return; }
        fn(null, null);
    }

    function proceed(node) {
        // Manual-only targets (web apps / generic): only a hook rotator can rotate them.
        const nonNode = (binding.kind === 'webapp_basic') || (binding.kind === 'generic');
        if (nonNode) {
            const probe = findHook({ binding: binding, node: node || {}, type: meta.type, username: meta.username, secretName: meta.name, datapath: datapath });
            if (probe == null) {
                runSkipped('manual', 'manual rotation required: update the credential on the target system, then use "Mark rotated"');
                return;
            }
        } else if (node == null) {
            runSkipped('skipped', 'target device metadata not found for binding ' + binding.kind + ' ' + binding.ref);
            return;
        }

        LOCKS.set(key, true);
        const runId = startRun(datapath, baseInfo);
        let released = false;
        function release() { if (!released) { released = true; LOCKS.delete(key); } }
        function finish(status, message, extra) {
            const detailObj = Object.assign({ message: message, trigger: trigger }, (extra && extra.detailObject) || {});
            finishRun(datapath, runId, status, detailObj);
            if ((status !== 'success') && (status !== 'dry-run') && (status !== 'manual')) auditFail(datapath, meta, binding, opts, message);
            release();
            cb(null, result(status, message, runId, extra && extra.resultExtra));
        }

        let oldVal;
        try { oldVal = ntv.getSecretValue(datapath, meta.id); } catch (e) { finish('failed', 'unable to decrypt stored credential: ' + ((e && e.message) || e)); return; }
        if (oldVal == null) { finish('failed', 'stored credential missing'); return; }

        const newPassword = generatePassword();
        const hookCtx = {
            secretId: meta.id, secretName: meta.name, type: meta.type, username: meta.username, domain: meta.domain,
            binding: { kind: binding.kind, ref: binding.ref }, node: node, datapath: datapath,
            oldValue: oldVal, newPassword: newPassword, newValue: { password: newPassword },
            dryRun: (opts.dryRun === true), trigger: trigger, actor: actor, actorName: actorName
        };

        function applyResult(err, res) {
            res = res || {};
            if (opts.dryRun === true) {
                if (err) { finish('dry-run', 'pre-flight failed: ' + ((err && err.message) || err), { detailObject: { dryRun: true, preflightOk: false, rotator: res.rotator || hookName } }); return; }
                finish('dry-run', (res.detail || 'dry-run pre-flight ok; would rotate'), { detailObject: { dryRun: true, preflightOk: true, rotator: res.rotator || hookName } });
                return;
            }
            if (err) {
                const rolled = (err.rolledBack === true);
                if ((err.commitCandidate === true) && (meta.type !== 'ssh_key') && !opts.dryRun) {
                    // Never lose a password that was probably applied to the target: store the candidate in the vault.
                    try { ntv.updateSecret(datapath, meta.id, { password: newPassword }, { actor: actor, actorName: actorName, ip: opts.ip || '', reason: 'rotation-candidate:' + trigger }); } catch (e) { }
                }
                finish(rolled ? 'rolled-back' : 'failed', err.message || 'rotation failed', { detailObject: { rolledBack: rolled, candidateStored: err.commitCandidate === true } });
                return;
            }
            // Commit the new secret to the vault only after the target verified it.
            try {
                if ((res.newValue != null) && ((res.newValue.privateKey != null) || (res.newValue.password != null))) {
                    const fields = {};
                    if (res.newValue.privateKey != null) { fields.privateKey = res.newValue.privateKey; fields.privateKeyPass = res.newValue.privateKeyPass || ''; }
                    if (res.newValue.password != null) fields.password = res.newValue.password;
                    ntv.updateSecret(datapath, meta.id, fields, { actor: actor, actorName: actorName, ip: opts.ip || '', reason: 'rotation:' + trigger });
                } else {
                    ntv.updateSecret(datapath, meta.id, { password: newPassword }, { actor: actor, actorName: actorName, ip: opts.ip || '', reason: 'rotation:' + trigger });
                }
            } catch (ue) {
                finish('rollback-failed', 'new credential verified on target but vault update failed: ' + ((ue && ue.message) || ue));
                return;
            }
            finish('success', res.detail || 'rotated and verified', { detailObject: { rotator: res.rotator || hookName, passwordLength: (res.newValue && res.newValue.privateKey != null) ? null : ((res.newValue && res.newValue.password) || newPassword).length } });
        }

        // 1. Drop-in hook first (lets operators override or add rotators).
        const hook = findHook(hookCtx);
        var hookName = null;
        if (hook != null) {
            hookName = hook.name;
            hookCtx.newValue = typeIsKey ? { privateKey: '', privateKeyPass: '' } : { password: newPassword };
            runHook(hook, hookCtx, applyResult);
            return;
        }
        // 2. Built-in rotators.
        if (typeIsKey) {
            if ((binding.kind !== 'node_ssh') && (binding.kind !== 'node_rdp')) { finish('skipped', 'SSH key rotation requires an SSH credential binding'); return; }
            hookName = 'ssh-key';
            runHook({ name: 'ssh-key', mod: { rotate: function (c, done2) { rotateSshKey(Object.assign({}, c, { oldPrivateKey: oldVal.privateKey, oldPrivateKeyPass: oldVal.privateKeyPass }), done2); } } }, hookCtx, applyResult);
            return;
        }
        if (node.nttype === 'windows') {
            hookName = 'windows-winrm';
            runHook({ name: hookName, mod: { rotate: function (c, done2) { rotateWindows(Object.assign({}, c, { oldPassword: oldVal.password, oldDomain: oldVal.domain }), done2); } } }, hookCtx, applyResult);
            return;
        }
        if ((node.nttype === 'linux') || (node.nttype === 'ssh')) {
            hookName = 'linux-ssh';
            runHook({ name: hookName, mod: { rotate: function (c, done2) { rotateLinuxPassword(Object.assign({}, c, { oldPassword: oldVal.password }), done2); } } }, hookCtx, applyResult);
            return;
        }
        finish('failed', 'no rotator available for device type "' + (node.nttype || 'unknown') + '" (add a rotator hook in ntvault-rotators/)');
    }

    if ((binding.kind === 'webapp_basic') || (binding.kind === 'generic')) { proceed(null); return; }
    withNode(function (nerr, node) {
        if (nerr) { cb(nerr); return; }
        proceed(node);
    });
}

// ===========================================================================
// Post-use rotation trigger (called by session relays when a session ends)
// ===========================================================================
function onSessionEnd(datapath, info) {
    try {
        if ((info == null) || (typeof info.secretId !== 'string') || (info.secretId === '')) return;
        const meta = ntv.getSecretMeta(datapath, info.secretId);
        if (meta == null) return;
        const rule = effectiveRule(datapath, meta);
        if (!rule.rotateAfterUse) return;
        if (rule.manualOnly) return;
        const key = lockKey(datapath, info.secretId);
        const last = POSTUSE_GUARD.get(key) || 0;
        if ((nowMs() - last) < 15000) return;
        POSTUSE_GUARD.set(key, nowMs());
        const node = info.node || null;
        setImmediate(function () {
            rotateSecret(datapath, info.secretId, { trigger: 'post-use', actor: info.actor || '', actorName: info.actorName || '', node: node }, function (err, res) {
                if (err) log('post-use rotation error: ' + ((err && err.message) || err));
                else if (res && (res.status !== 'success')) log('post-use rotation ' + res.status + ': ' + (res.message || ''));
            });
        });
    } catch (e) { log('onSessionEnd error: ' + ((e && e.message) || e)); }
}

// markManualRotated: confirm a manual rotation (web app / generic / admin-performed)
function markManualRotated(datapath, secretId, opts) {
    opts = opts || {};
    const meta = ntv.markRotated(datapath, secretId, { actor: opts.actor || '', actorName: opts.actorName || '', ip: opts.ip || '', reason: 'manual-rotation-confirmed' });
    const binding = pickNodeBinding(meta || {});
    const runId = startRun(datapath, { secretId: secretId, secretName: (meta && meta.name) || '', kind: binding ? binding.kind : null, ref: binding ? binding.ref : null, trigger: 'manual', actor: opts.actor || '', actorName: opts.actorName || '' });
    finishRun(datapath, runId, 'manual', { message: 'manual rotation confirmed by administrator' });
    return meta;
}

// ===========================================================================
// Account discovery
// ===========================================================================
const DISCOVERY_RUNNING = new Map(); // datapath -> scanId

function nodeFromRecord(n) {
    return { id: n._id, name: n.name || n._id, host: n.host || '', nttype: n.nttype || '', sshport: n.sshport, rdpport: n.rdpport, mtype: n.mtype, domain: n.domain || '' };
}
function loadNodeMapFromDbFile(dbPath) {
    const map = {};
    let text = '';
    try { text = fs.readFileSync(dbPath, 'utf8'); } catch (e) { return map; }
    const lines = text.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
        const l = lines[i];
        if (l.trim() === '') continue;
        let rec; try { rec = JSON.parse(l); } catch (e) { continue; }
        if ((rec != null) && (rec.type === 'node') && (typeof rec._id === 'string')) map[rec._id] = nodeFromRecord(rec);
    }
    return map;
}
function loadNodeMapFromWeb(webObj, cb) {
    try {
        webObj.db.GetAllType('node', function (err, docs) {
            const map = {};
            if ((err == null) && Array.isArray(docs)) docs.forEach(function (n) { if ((n != null) && (typeof n._id === 'string')) map[n._id] = nodeFromRecord(n); });
            cb(map);
        });
    } catch (e) { cb({}); }
}

function scanWindowsAccounts(node, cred, cb) {
    const ps = [
        "$ErrorActionPreference = 'SilentlyContinue'",
        "[Console]::OutputEncoding = [System.Text.Encoding]::UTF8",
        "$r = @{ administrators = @(); rdpUsers = @(); localUsers = @(); services = @(); tasks = @(); computerName = $env:COMPUTERNAME }",
        "try { $g = Get-LocalGroup -SID 'S-1-5-32-544' -ErrorAction Stop; $r.administrators = @(Get-LocalGroupMember -Group $g.Name -ErrorAction Stop | ForEach-Object { $_.Name }) } catch { try { $r.administrators = @(([ADSI]'WinNT://./Administrators,group').Invoke('Members') | ForEach-Object { $_.GetType().InvokeMember('Name','GetProperty',$null,$_,$null) }) } catch { } }",
        "try { $g2 = Get-LocalGroup -SID 'S-1-5-32-555' -ErrorAction Stop; $r.rdpUsers = @(Get-LocalGroupMember -Group $g2.Name -ErrorAction Stop | ForEach-Object { $_.Name }) } catch { try { $r.rdpUsers = @(([ADSI]'WinNT://./Remote Desktop Users,group').Invoke('Members') | ForEach-Object { $_.GetType().InvokeMember('Name','GetProperty',$null,$_,$null) }) } catch { } }",
        "try { $r.localUsers = @(Get-LocalUser -ErrorAction Stop | ForEach-Object { @{ name = $_.Name; enabled = [bool]$_.Enabled; desc = [string]$_.Description } }) } catch { }",
        "try { $r.services = @(Get-CimInstance Win32_Service -ErrorAction Stop | Where-Object { $_.StartName } | ForEach-Object { @{ name = [string]$_.Name; user = [string]$_.StartName } }) } catch { }",
        "try { $r.tasks = @(Get-ScheduledTask -ErrorAction Stop | Where-Object { $_.Principal -and $_.Principal.UserId } | ForEach-Object { @{ name = [string]$_.TaskName; user = [string]$_.Principal.UserId } }) } catch { }",
        "$r | ConvertTo-Json -Depth 5 -Compress"
    ].join('\r\n');
    winrmExec(node, cred.username, cred.password, cred.domain, ps, 60000, function (err, r) {
        if (!winrmResultOk(err, r)) { cb('WinRM command failed: ' + describeWinrm(err, r)); return; }
        const out = r.stdout || '';
        const a = out.indexOf('{'), b = out.lastIndexOf('}');
        if ((a < 0) || (b <= a)) { cb('unexpected discovery output: ' + truncate(out || r.stderr || '(empty)', 200)); return; }
        let data = null;
        try { data = JSON.parse(out.substring(a, b + 1)); } catch (e) { cb('could not parse discovery output: ' + truncate(String(e && e.message || e), 160)); return; }
        cb(null, {
            administrators: itemArray(data.administrators), rdpUsers: itemArray(data.rdpUsers),
            localUsers: itemArray(data.localUsers), services: itemArray(data.services), tasks: itemArray(data.tasks),
            computerName: String(data.computerName || '')
        });
    });
}

function cleanWindowsName(raw, computerName) {
    let s = String(raw == null ? '' : raw).trim();
    if (s === '') return { name: '', skip: true };
    if (/^(NT AUTHORITY|NT SERVICE|LOCAL SYSTEM|LOCAL SERVICE|NETWORK SERVICE|BUILTIN)\\?/i.test(s)) return { name: s, skip: true };
    let dom = '';
    const bs = s.lastIndexOf('\\');
    if (bs >= 0) { dom = s.substring(0, bs); s = s.substring(bs + 1); }
    if (s === '') return { name: '', skip: true };
    if (s.endsWith('$')) return { name: s, skip: true }; // computer account
    if (/^S-1-/.test(s)) return { name: s, skip: true }; // SID string
    if (dom !== '') {
        const comp = String(computerName || '').trim();
        const isLocal = /^(\.|localhost)$/i.test(dom) || ((comp !== '') && (dom.toLowerCase() === comp.toLowerCase()));
        if (!isLocal) return { name: dom + '\\' + s, skip: false, domain: dom };
    }
    return { name: s, skip: false, domain: '' };
}

function normalizeWindowsFindings(raw) {
    raw = raw || {};
    raw.administrators = itemArray(raw.administrators);
    raw.rdpUsers = itemArray(raw.rdpUsers);
    raw.localUsers = itemArray(raw.localUsers);
    raw.services = itemArray(raw.services);
    raw.tasks = itemArray(raw.tasks);
    const findings = [];
    const seen = {};
    const comp = String(raw.computerName || '');
    function add(account, source, privilege, enabled, detail) {
        const c = cleanWindowsName(account, comp);
        if (c.skip || (c.name === '')) return;
        const key = source + '|' + c.name.toLowerCase();
        if (seen[key]) return;
        seen[key] = true;
        findings.push({ account: c.name, source: source, privilege: privilege, enabled: enabled, detail: detail || '' });
    }
    raw.administrators.forEach(function (a) { add(String(a), 'local_admin', 'admin', null, ''); });
    raw.rdpUsers.forEach(function (a) { add(String(a), 'rdp_user', 'rdp', null, ''); });
    raw.localUsers.forEach(function (u) { /* local users are listed only for info; skip by default */ });
    raw.services.forEach(function (s) {
        const uname = String((s && s.user) || '');
        if (uname === '') return;
        if (/^(LocalSystem|LocalService|NetworkService|NT AUTHORITY\\|NT SERVICE\\)/i.test(uname)) return;
        if (cleanWindowsName(uname, comp).skip) return;
        add(uname, 'service', 'service', null, 'service ' + truncate(s.name || '', 80));
    });
    raw.tasks.forEach(function (t) {
        const uname = String((t && t.user) || '');
        if (uname === '') return;
        if (/^(SYSTEM|NT AUTHORITY\\|NT SERVICE\\|S-1-5-18|S-1-5-19|S-1-5-20)/i.test(uname)) return;
        if (cleanWindowsName(uname, comp).skip) return;
        add(uname, 'scheduled_task', 'task', null, 'task ' + truncate(t.name || '', 80));
    });
    return findings;
}

const LINUX_DISCOVERY_CMD = [
    "echo '===GROUPS==='",
    "getent group sudo wheel admin 2>/dev/null || true",
    "echo '===PASSWD==='",
    "getent passwd 2>/dev/null || true",
    "echo '===SUDOERS==='",
    "(sudo -n cat /etc/sudoers /etc/sudoers.d/* 2>/dev/null || cat /etc/sudoers /etc/sudoers.d/* 2>/dev/null || true)",
    "echo '===KEYS==='",
    "for u in $( { echo root; getent group sudo wheel admin 2>/dev/null | cut -d: -f4 | tr ',' '\\n'; } | sort -u ); do h=$(getent passwd \"$u\" | cut -d: -f6); if [ -n \"$h\" ] && [ -r \"$h/.ssh/authorized_keys\" ]; then n=$(grep -cE '^(ssh-|ecdsa-|sk-)' \"$h/.ssh/authorized_keys\" 2>/dev/null); if [ \"$n\" != \"0\" ] && [ -n \"$n\" ]; then types=$(grep -E '^(ssh-|ecdsa-|sk-)' \"$h/.ssh/authorized_keys\" | awk '{print $1}' | sort | uniq -c | tr '\\n' ';'); echo \"$u|$n|$types\"; fi; fi; done",
    "echo '===SERVICES==='",
    "(systemctl list-unit-files --type=service --state=enabled --no-legend 2>/dev/null | awk '{print $1}' | while read u; do systemctl show -p User --value \"$u\" 2>/dev/null; done | grep -v '^$' | sort -u || true)",
    "echo '===END==='"
].join('\n');

function parseLinuxDiscovery(output) {
    const sections = {};
    let cur = null;
    String(output || '').split(/\r?\n/).forEach(function (line) {
        const m = /^===([A-Z]+)===$/.exec(line.trim());
        if (m) { cur = m[1]; if (!sections[cur]) sections[cur] = []; return; }
        if (cur && !sections[cur].includes(line)) sections[cur].push(line);
    });
    const passwd = {};
    (sections.PASSWD || []).forEach(function (l) {
        const p = l.split(':');
        if (p.length >= 7) passwd[p[0]] = { uid: p[2], gid: p[3], home: p[5], shell: p[6] };
    });
    const findings = [];
    const seen = {};
    function add(account, source, privilege, enabled, detail) {
        const a = String(account || '').trim();
        if (a === '') return;
        const key = source + '|' + a;
        if (seen[key]) return;
        seen[key] = true;
        findings.push({ account: a, source: source, privilege: privilege, enabled: enabled, detail: detail || '' });
    }
    function shellEnabled(u) {
        const p = passwd[u];
        if (!p) return null;
        return !(/nologin|false$/.test(p.shell || ''));
    }
    // sudoers groups
    (sections.GROUPS || []).forEach(function (l) {
        const p = l.split(':');
        if (p.length < 4) return;
        const members = p[3].split(',').map(function (x) { return x.trim(); }).filter(Boolean);
        members.forEach(function (m) { add(m, 'sudo_group', 'sudo', shellEnabled(m), 'group ' + p[0]); });
    });
    // root account always privileged
    if (passwd.root) add('root', 'root', 'sudo', true, 'root account');
    // sudoers entries
    (sections.SUDOERS || []).forEach(function (raw) {
        const line = String(raw || '').trim();
        if ((line === '') || (line[0] === '#') || /^Defaults\b/i.test(line) || /^@includedir\b/i.test(line) || /^#includedir\b/i.test(line) || (line.indexOf('(') < 0)) return;
        const first = line.split(/\s+/)[0];
        if ((first === '') || (first[0] === '#') || (first === 'Defaults') || /^(User_Alias|Runas_Alias|Host_Alias|Cmnd_Alias|ALL)$/i.test(first)) return;
        let acct = first, note = '';
        if (first[0] === '%') { acct = first.substring(1); note = 'group'; }
        else { acct = first.split(',')[0].replace(/^!/, ''); }
        if ((acct === '') || (acct.indexOf('=') >= 0) || (acct.indexOf(')') >= 0)) return;
        add(acct, 'sudoers', 'sudo', shellEnabled(acct), truncate(line.replace(/\s+/g, ' '), 120) + (note ? (' [' + note + ']') : ''));
    });
    // SSH authorized keys per privileged user
    (sections.KEYS || []).forEach(function (l) {
        const p = l.split('|');
        if (p.length < 3) return;
        const count = asInt(p[1]) || 0;
        add(p[0], 'ssh_key', 'key', shellEnabled(p[0]), count + ' authorized key(s): ' + truncate(p[2], 80));
    });
    // systemd service accounts
    (sections.SERVICES || []).forEach(function (u) {
        const name = String(u || '').trim();
        if ((name === '') || (name === 'root') || (/^\d+$/.test(name))) return;
        add(name, 'service', 'service', shellEnabled(name), 'systemd service User=' + name);
    });
    // keep only accounts that exist (or are root/group refs)
    return findings;
}

function normalizeLinuxFindings(node, raw) {
    return raw.map(function (f) {
        return { account: f.account, source: f.source, privilege: f.privilege, enabled: (f.enabled === null) ? null : (f.enabled ? 1 : 0), detail: f.detail, os: (node.nttype === 'linux') ? 'linux' : 'linux' };
    });
}

function windowsAccountKey(name) {
    return String(name || '').toLowerCase().trim();
}
function windowsAccountsMatch(a, b) {
    const x = windowsAccountKey(a), y = windowsAccountKey(b);
    if (x === y) return true;
    const xs = x.lastIndexOf('\\'), ys = y.lastIndexOf('\\');
    // Compare the bare account name only when at least one side has no domain prefix
    // (local accounts are already stripped of the machine name during normalization).
    if ((xs < 0) || (ys < 0)) {
        const xn = (xs >= 0) ? x.substring(xs + 1) : x;
        const yn = (ys >= 0) ? y.substring(ys + 1) : y;
        return xn === yn;
    }
    return false;
}

// Reconcile findings against vault bindings for a node.
// bound: [{secretId, kind, username, type}]
function reconcileFindings(os, findings, bound) {
    return findings.map(function (f) {
        let match = null;
        for (let i = 0; i < bound.length; i++) {
            const b = bound[i];
            if (os === 'windows') {
                if (windowsAccountsMatch(b.username, f.account)) { match = b; break; }
            } else {
                if (b.username === f.account) {
                    if (f.source === 'ssh_key') { if (b.type === 'ssh_key') { match = b; break; } }
                    else { match = b; break; }
                }
            }
        }
        let vaultStatus = 'unvaulted', secretId = null, bindingKind = null;
        if (match != null) { vaultStatus = 'vaulted'; secretId = match.secretId; bindingKind = match.kind; }
        else { bindingKind = (os === 'windows') ? 'node_rdp' : ((f.source === 'ssh_key') ? 'node_ssh' : 'node_ssh'); }
        return Object.assign({}, f, { vault_status: vaultStatus, secret_id: secretId, binding_kind: bindingKind, binding_ref: null });
    });
}

function boundCredsForNode(datapath, nodeId) {
    const secrets = ntv.listSecrets(datapath);
    const out = [];
    for (let i = 0; i < secrets.length; i++) {
        const s = secrets[i];
        for (let j = 0; j < (s.bindings || []).length; j++) {
            if (s.bindings[j].ref === nodeId) out.push({ secretId: s.id, kind: s.bindings[j].kind, username: s.username || '', type: s.type });
        }
    }
    return out;
}

function scanNodeAccounts(datapath, node, bound, cb) {
    const ntype = String(node.nttype || '');
    if (ntype === 'windows') {
        const rdp = getBindingCred(datapath, 'node_rdp', node.id);
        if ((rdp == null) || !rdp.password) { cb('no node_rdp credential bound to this device'); return; }
        scanWindowsAccounts(node, rdp, function (err, raw) {
            if (err) { cb(err); return; }
            cb(null, { os: 'windows', findings: normalizeWindowsFindings(raw) });
        });
        return;
    }
    // Linux / SSH / network devices: use node_ssh first, then node_rdp (Linux GUI login shares the SSH account).
    let cred = getBindingCred(datapath, 'node_ssh', node.id);
    if ((cred == null) || (!cred.password && !cred.privateKey)) cred = getBindingCred(datapath, 'node_rdp', node.id);
    if ((cred == null) || (!cred.password && !cred.privateKey)) { cb('no node_ssh or node_rdp credential bound to this device'); return; }
    const opts = { host: node.host, port: sshPortOf(node), username: cred.username, timeoutMs: 12000 };
    if (cred.privateKey) { opts.privateKey = cred.privateKey; if (cred.privateKeyPass) opts.passphrase = cred.privateKeyPass; } else opts.password = cred.password;
    sshRun(opts, LINUX_DISCOVERY_CMD, null, function (err, res) {
        if (err) { cb('SSH discovery failed: ' + truncate((err && err.message) || err, 200)); return; }
        if ((res == null) || (res.stdout.indexOf('===END===') < 0)) {
            const raw = (res != null) ? String((res.stdout || '') + (res.stderr || '')) : '';
            const firstLine = raw.split(/\r?\n/).map(function (l) { return l.trim(); }).filter(function (l) { return l !== ''; })[0] || '';
            cb('unexpected discovery output: this device shell did not execute the Linux discovery script' + (firstLine ? (' (' + truncate(firstLine, 100) + ')') : ''));
            return;
        }
        const parsed = parseLinuxDiscovery(res.stdout);
        cb(null, { os: 'linux', findings: normalizeLinuxFindings(node, parsed) });
    });
}

// startDiscovery: creates the scan row synchronously and runs async.
// Returns { started, scanId?, running? } and calls opts.done(err, summary) at the end.
function startDiscovery(datapath, opts, done) {
    opts = opts || {};
    if (typeof done !== 'function') done = function () { };
    const key = path.resolve(datapath);
    if (DISCOVERY_RUNNING.has(key)) return { started: false, running: true, scanId: DISCOVERY_RUNNING.get(key) };
    const db = ntv.open(datapath).db;
    const started = nowMs();
    // A previous scan left in 'running' for over 10 minutes was interrupted (crash/restart).
    try { db.prepare("UPDATE discovery_scans SET status = 'failed', finished_at = ?, detail = ? WHERE status = 'running' AND started_at < ?").run(started, JSON.stringify({ errors: ['scan interrupted (stale)'] }), started - (10 * 60000)); } catch (e) { }
    const res = db.prepare("INSERT INTO discovery_scans(started_at, status, trigger, actor, actor_name) VALUES(?,?,?,?,?)")
        .run(started, 'running', opts.trigger || 'manual', opts.actor || '', opts.actorName || '');
    const scanId = Number(res.lastInsertRowid);
    DISCOVERY_RUNNING.set(key, scanId);
    let nodeMap = opts.nodeMap || null;
    function run() {
        if (nodeMap == null) {
            try { nodeMap = loadNodeMapFromDbFile(path.join(datapath, 'meshcentral.db')); } catch (e) { nodeMap = {}; }
        }
        let ids = Object.keys(nodeMap);
        if (Array.isArray(opts.nodeIds) && (opts.nodeIds.length > 0)) ids = ids.filter(function (id) { return opts.nodeIds.indexOf(id) >= 0; });
        // Only nodes that have at least one vault credential binding can be scanned.
        const allSecrets = ntv.listSecrets(datapath);
        const boundRefs = {};
        allSecrets.forEach(function (s) { (s.bindings || []).forEach(function (b) { boundRefs[b.ref] = true; }); });
        ids = ids.filter(function (id) { return boundRefs[id] === true; });

        const errors = [];
        let ok = 0, failed = 0, findingsTotal = 0;
        let idx = 0;

        function finishScan() {
            const status = (failed > 0 && ok === 0 && ids.length > 0) ? 'failed' : 'complete';
            const detail = JSON.stringify({ errors: errors, devices: ids.length, accounts: findingsTotal });
            db.prepare("UPDATE discovery_scans SET finished_at = ?, status = ?, devices_total = ?, devices_ok = ?, devices_failed = ?, findings_total = ?, detail = ? WHERE id = ?")
                .run(nowMs(), status, ids.length, ok, failed, findingsTotal, detail, scanId);
            DISCOVERY_RUNNING.delete(key);
            opts.finishedAt = nowMs();
            done(null, { scanId: scanId, status: status, devicesTotal: ids.length, devicesOk: ok, devicesFailed: failed, findingsTotal: findingsTotal, errors: errors });
        }
        function next() {
            if (idx >= ids.length) { finishScan(); return; }
            const nodeId = ids[idx++];
            const node = nodeMap[nodeId];
            if ((node == null) || !node.host) { failed++; errors.push({ node: nodeId, error: 'missing node metadata/host' }); setImmediate(next); return; }
            let bound;
            try { bound = boundCredsForNode(datapath, nodeId); } catch (e) { bound = []; }
            scanNodeAccounts(datapath, node, bound, function (err, result) {
                if (err) {
                    failed++;
                    errors.push({ node: node.name || nodeId, nodeId: nodeId, error: truncate(err, 240) });
                } else {
                    ok++;
                    try {
                        const reconciled = reconcileFindings(result.os, result.findings, bound);
                        const ins = db.prepare("INSERT INTO discovery_accounts(scan_id, node_id, node_name, os, account, source, privilege, enabled, detail, vault_status, secret_id, binding_kind, binding_ref, created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)");
                        const t = nowMs();
                        reconciled.forEach(function (a) {
                            // Store existing binding kind for vaulted accounts.
                            let bKind = a.binding_kind;
                            if (a.vault_status === 'vaulted') {
                                const b = bound.filter(function (x) { return x.secretId === a.secret_id; })[0];
                                if (b != null) bKind = b.kind;
                            }
                            ins.run(scanId, nodeId, node.name || nodeId, result.os, a.account, a.source, a.privilege, a.enabled, a.detail || '', a.vault_status, a.secret_id, bKind || null, (a.vault_status === 'vaulted') ? nodeId : null, t);
                            findingsTotal++;
                        });
                        // Presence audit: note that the vault was read to reconcile (no secret values written).
                        ntv.writeAudit(datapath, { action: 'discovery-scan', actor: opts.actor || '', actorName: opts.actorName || '', kind: 'node', ref: nodeId, detail: { scanId: scanId, accounts: reconciled.length } });
                    } catch (e2) {
                        failed++;
                        errors.push({ node: node.name || nodeId, nodeId: nodeId, error: 'persist failed: ' + truncate(((e2 && e2.message) || e2), 200) });
                    }
                }
                setImmediate(next);
            });
        }
        next();
    }
    setImmediate(run);
    return { started: true, scanId: scanId };
}

function getLatestDiscovery(datapath, opts) {
    opts = opts || {};
    const db = ntv.open(datapath).db;
    let scan = null;
    if (opts.scanId != null) scan = db.prepare("SELECT * FROM discovery_scans WHERE id = ?").get(String(opts.scanId));
    if (scan == null) scan = db.prepare("SELECT * FROM discovery_scans ORDER BY id DESC LIMIT 1").get();
    let accounts = [];
    let running = DISCOVERY_RUNNING.has(path.resolve(datapath));
    if (scan != null) {
        let limit = asInt(opts.limit); if ((limit == null) || (limit < 1)) limit = 500; if (limit > 2000) limit = 2000;
        accounts = db.prepare("SELECT * FROM discovery_accounts WHERE scan_id = ? ORDER BY node_name COLLATE NOCASE, CASE privilege WHEN 'admin' THEN 0 WHEN 'sudo' THEN 1 WHEN 'key' THEN 2 WHEN 'rdp' THEN 3 ELSE 4 END, account COLLATE NOCASE LIMIT ?").all(scan.id, limit).map(function (a) {
            return {
                id: a.id, nodeId: a.node_id, nodeName: a.node_name || '', os: a.os || '', account: a.account, source: a.source,
                privilege: a.privilege, enabled: (a.enabled == null) ? null : (a.enabled === 1), detail: a.detail || '',
                vaultStatus: a.vault_status, secretId: a.secret_id || null, bindingKind: a.binding_kind || '', bindingRef: a.binding_ref || ''
            };
        });
    }
    // Summary from the most recent completed scan (not necessarily the requested one).
    const latestDone = db.prepare("SELECT * FROM discovery_scans WHERE status != 'running' ORDER BY id DESC LIMIT 1").get();
    let unvaulted = 0, vaulted = 0, unvaultedPriv = 0;
    if (latestDone != null) {
        unvaulted = (db.prepare("SELECT COUNT(*) AS n FROM discovery_accounts WHERE scan_id = ? AND vault_status = 'unvaulted'").get(latestDone.id) || { n: 0 }).n;
        vaulted = (db.prepare("SELECT COUNT(*) AS n FROM discovery_accounts WHERE scan_id = ? AND vault_status = 'vaulted'").get(latestDone.id) || { n: 0 }).n;
        unvaultedPriv = (db.prepare("SELECT COUNT(*) AS n FROM discovery_accounts WHERE scan_id = ? AND vault_status = 'unvaulted' AND privilege IN ('admin','sudo','key','rdp')").get(latestDone.id) || { n: 0 }).n;
    }
    return {
        running: running,
        scan: (scan == null) ? null : {
            id: scan.id, startedAt: scan.started_at, finishedAt: scan.finished_at, status: scan.status, trigger: scan.trigger,
            actor: scan.actor || '', actorName: scan.actor_name || '', devicesTotal: scan.devices_total, devicesOk: scan.devices_ok,
            devicesFailed: scan.devices_failed, findingsTotal: scan.findings_total, detail: parseJsonSafe(scan.detail)
        },
        accounts: accounts,
        summary: { unvaulted: unvaulted, vaulted: vaulted, unvaultedPrivileged: unvaultedPriv, lastCompletedAt: latestDone ? (latestDone.finished_at || latestDone.started_at) : null }
    };
}

// ===========================================================================
// Health summary
// ===========================================================================
function getHealth(datapath, nodeMap) {
    const glob = getGlobalRule(datapath);
    const secrets = ntv.listSecrets(datapath);
    const latestRuns = latestRunBySecret(datapath);
    // Shared-credential detection via keyed fingerprints (never plaintext).
    const fpMap = {};
    secrets.forEach(function (s) {
        const fp = ntv.secretFingerprint(datapath, s.id);
        if (fp == null) return;
        if (fpMap[fp] == null) fpMap[fp] = [];
        fpMap[fp].push(s.id);
    });
    const sharedIds = {};
    Object.keys(fpMap).forEach(function (fp) { if (fpMap[fp].length > 1) fpMap[fp].forEach(function (id) { sharedIds[id] = true; }); });

    const hasNodeMap = (nodeMap != null) && (typeof nodeMap === 'object');
    const totals = { secrets: secrets.length, stale: 0, due: 0, failed: 0, shared: 0, manual: 0, orphaned: 0, unvaulted: 0, dueOrStale: 0 };
    const perSecret = {};
    secrets.forEach(function (s) {
        const rule = effectiveRule(datapath, s, glob);
        const lastRun = latestRuns[s.id] || null;
        const lastStatus = (lastRun != null) ? lastRun.status : '';
        const failed = (lastStatus === 'failed') || (lastStatus === 'rollback-failed');
        let orphaned = false;
        if (hasNodeMap) {
            (s.bindings || []).forEach(function (b) {
                if ((['node_rdp', 'node_ssh', 'node_root'].indexOf(b.kind) >= 0) && (nodeMap[b.ref] == null)) orphaned = true;
            });
        }
        if (rule.stale) { if (!rule.manualOnly) { totals.stale++; totals.due++; totals.dueOrStale++; } }
        if (failed) totals.failed++;
        if (sharedIds[s.id]) totals.shared++;
        if (rule.manualOnly) totals.manual++;
        if (orphaned) totals.orphaned++;
        perSecret[s.id] = {
            rule: rule,
            shared: sharedIds[s.id] === true,
            orphaned: orphaned,
            lastRun: lastRun,
            status: failed ? 'failed' : (rule.stale ? (rule.manualOnly ? 'due-manual' : 'due') : 'ok')
        };
    });
    let disc = null;
    try { disc = getLatestDiscovery(datapath, { limit: 1 }); } catch (e) { disc = null; }
    if (disc != null) totals.unvaulted = disc.summary.unvaultedPrivileged;
    return {
        generatedAt: nowMs(),
        global: glob,
        totals: totals,
        perSecret: perSecret,
        discovery: { running: disc ? disc.running : false, summary: disc ? disc.summary : null }
    };
}

// ===========================================================================
// Scheduler (started once from webserver.js)
// ===========================================================================
function parseNodeMapFromDocs(docs) {
    const map = {};
    if (Array.isArray(docs)) docs.forEach(function (n) { if ((n != null) && (typeof n._id === 'string')) map[n._id] = nodeFromRecord(n); });
    return map;
}

function scheduledTick(webObj, cb) {
    if (typeof cb !== 'function') cb = function () { };
    if (process.env.NT_ROTATION_DISABLED === '1') { cb(); return; }
    if (webObj == null) { cb(); return; }
    const datapath = webObj.__ntRotationDatapath || webObj.datapath || (webObj.parent ? webObj.parent.datapath : null);
    if ((datapath == null) || (webObj.__ntRotationBusy === true)) { cb(); return; }
    webObj.__ntRotationBusy = true;
    loadNodeMapFromWeb(webObj, function (nodeMap) {
        let glob;
        try { glob = getGlobalRule(datapath); } catch (e) { log('scheduler rule read failed: ' + ((e && e.message) || e)); webObj.__ntRotationBusy = false; cb(); return; }
        const due = glob.enabled ? dueSecrets(datapath) : [];
        let idx = 0;
        function nextDue() {
            if (idx >= due.length) { checkDiscovery(glob, nodeMap); return; }
            const item = due[idx++];
            const ref = item.binding ? item.binding.ref : null;
            const node = (ref != null) ? nodeMap[ref] : null;
            rotateSecret(datapath, item.secretId, { trigger: 'schedule', actor: 'system:rotation', actorName: 'scheduler', node: node }, function (err, res) {
                try { log('scheduled rotation ' + item.name + ': ' + (err ? ((err.message) || err) : (res && res.status)) + (res && res.message ? (' — ' + res.message) : '')); } catch (e) { }
                setImmediate(nextDue);
            });
        }
        function checkDiscovery(g, nodes) {
            try {
                if (g.enabled && (g.discoveryIntervalHours > 0)) {
                    const db = ntv.open(datapath).db;
                    const last = db.prepare("SELECT * FROM discovery_scans WHERE status != 'running' ORDER BY id DESC LIMIT 1").get();
                    const lastAt = last ? (last.finished_at || last.started_at) : 0;
                    if ((lastAt === 0) || ((nowMs() - lastAt) >= (g.discoveryIntervalHours * 3600000))) {
                        startDiscovery(datapath, { trigger: 'schedule', actor: 'system:rotation', actorName: 'scheduler', nodeMap: nodes }, function (err, summary) {
                            if (err) log('scheduled discovery error: ' + ((err && err.message) || err));
                            else if (summary) log('scheduled discovery complete: ' + summary.devicesOk + ' ok, ' + summary.devicesFailed + ' failed, ' + summary.findingsTotal + ' findings');
                            webObj.__ntRotationBusy = false; cb();
                        });
                        return;
                    }
                }
            } catch (e) { log('discovery schedule error: ' + ((e && e.message) || e)); }
            webObj.__ntRotationBusy = false; cb();
        }
        nextDue();
    });
}

function startScheduler(webObj, datapath) {
    try {
        if (webObj == null) return;
        if (datapath != null) webObj.__ntRotationDatapath = datapath;
        if (webObj.__ntRotationScheduler != null) return;
        webObj.__ntRotationScheduler = setInterval(function () { scheduledTick(webObj, function () { }); }, 60000);
        if (webObj.__ntRotationScheduler.unref) webObj.__ntRotationScheduler.unref();
        const first = setTimeout(function () { scheduledTick(webObj, function () { }); }, 25000);
        if (first.unref) first.unref();
        log('scheduler started (tick 60s, first check in 25s)');
    } catch (e) { log('startScheduler error: ' + ((e && e.message) || e)); }
}

module.exports = {
    // rules
    getGlobalRule: getGlobalRule,
    setGlobalRule: setGlobalRule,
    getSecretRule: getSecretRule,
    setSecretRule: setSecretRule,
    effectiveRule: effectiveRule,
    dueSecrets: dueSecrets,
    // password / helpers
    generatePassword: generatePassword,
    // rotation
    rotateSecret: rotateSecret,
    markManualRotated: markManualRotated,
    onSessionEnd: onSessionEnd,
    listRuns: listRuns,
    latestRunBySecret: latestRunBySecret,
    // discovery
    loadNodeMapFromDbFile: loadNodeMapFromDbFile,
    loadNodeMapFromWeb: loadNodeMapFromWeb,
    startDiscovery: startDiscovery,
    getLatestDiscovery: getLatestDiscovery,
    parseLinuxDiscovery: parseLinuxDiscovery,
    normalizeWindowsFindings: normalizeWindowsFindings,
    reconcileFindings: reconcileFindings,
    getHealth: getHealth,
    // scheduler
    startScheduler: startScheduler,
    scheduledTick: scheduledTick,
    // internals for tests / diagnostics
    _internals: {
        connectSsh: connectSsh, sshRun: sshRun, rotateWindows: rotateWindows, rotateLinuxPassword: rotateLinuxPassword,
        rotateSshKey: rotateSshKey, cleanWindowsName: cleanWindowsName, normalizeWindowsAccount: normalizeWindowsAccount,
        findHook: findHook, hookDir: hookDir, shq: shq
    }
};
