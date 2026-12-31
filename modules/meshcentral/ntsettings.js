// NTCD Settings: host network, storage retention and syslog delivery.
//
// Network changes are applied through the root-owned helper
// /usr/local/sbin/ntcd-settings-helper (allowed through a narrowly scoped
// sudoers rule). Gateway/DNS changes arm an automatic rollback timer before
// touching NetworkManager, so an unreachable server restores itself. NTP uses
// the systemd-timesyncd drop-in. Syslog destinations and retention settings
// live in the vault SQLite database (schema v5). Retention never deletes
// credentials; only old recordings and audit history are eligible.

'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');
const net = require('net');
const dgram = require('dgram');
const { spawnSync } = require('child_process');
const ntv = require('./ntvault.js');

const HELPER = '/usr/local/sbin/ntcd-settings-helper';
const NETWORK_ROLLBACK_SECONDS = 180;
const CATEGORIES = [
    { id: 'system', label: 'System & Security', hint: 'Sign-ins, account changes, server events and settings changes' },
    { id: 'device', label: 'Device & Session', hint: 'Device changes, connections, recordings and session lifecycle' },
    { id: 'vault', label: 'Vault', hint: 'Credential create/update/delete, reveal, use and rotation' },
    { id: 'jit', label: 'JIT', hint: 'Policies, access requests, approvals, grants and break-glass reviews' }
];
const CATEGORY_IDS = CATEGORIES.map(function (c) { return c.id; });
const DEFAULT_RETENTION = { enabled: false, recordingsDays: 90, sessionAuditDays: 90, vaultAuditDays: 180 };

let schedulerStarted = false;
let retentionRunning = false;
const lastSyslogErrorLog = new Map();

// ---------------------------------------------------------------------------
// Generic helpers
// ---------------------------------------------------------------------------
function ensureDb(datapath) {
    return ntv.open(datapath).db;
}
function kvGet(db, key, fallback) {
    const row = db.prepare('SELECT value FROM settings_kv WHERE key = ?').get(key);
    if (row == null) return fallback;
    return row.value;
}
function kvSet(db, key, value, actor) {
    db.prepare('INSERT INTO settings_kv(key, value, updated_at, updated_by) VALUES(?,?,?,?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at, updated_by = excluded.updated_by')
        .run(key, String(value), Date.now(), String(actor || ''));
}
function parseJson(text, fallback) {
    try { const v = JSON.parse(text); return (v == null) ? fallback : v; } catch (e) { return fallback; }
}
function trimStr(v, max) {
    const s = String(v == null ? '' : v).trim();
    return (s.length > max) ? s.substring(0, max) : s;
}
function isIPv4(v) { return net.isIPv4(String(v || '').trim()); }
function isIP(v) { return net.isIP(String(v || '').trim()) !== 0; }
function isHost(v) {
    v = String(v || '').trim();
    if (v === '' || v.length > 253) return false;
    if (isIP(v)) return true;
    return /^[A-Za-z0-9](?:[A-Za-z0-9.-]*[A-Za-z0-9])?$/.test(v) && v.indexOf('..') < 0;
}
function isHostname(v) {
    v = String(v || '').trim();
    if (v === '' || v.length > 253) return false;
    return /^(?=.{1,253}$)[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)*$/.test(v);
}
function normalizeIPv4Cidr(v) {
    v = String(v || '').trim();
    if (v.indexOf('/') < 0) return '';
    const bits = v.split('/');
    if ((bits.length !== 2) || !isIPv4(bits[0]) || !/^\d{1,2}$/.test(bits[1])) return '';
    const prefix = Number(bits[1]);
    if ((prefix < 0) || (prefix > 32)) return '';
    return bits[0] + '/' + prefix;
}
function cleanList(input, maxItems) {
    let parts = [];
    if (Array.isArray(input)) parts = input;
    else parts = String(input == null ? '' : input).split(/[\s,;]+/);
    const out = [], seen = {};
    for (let i = 0; i < parts.length; i++) {
        const s = String(parts[i] == null ? '' : parts[i]).trim();
        if (s === '' || seen[s]) continue;
        seen[s] = true;
        out.push(s);
        if ((maxItems != null) && (out.length >= maxItems)) break;
    }
    return out;
}
function helper(args) {
    let res = null;
    try {
        res = spawnSync('sudo', ['-n', HELPER].concat(args), { encoding: 'utf8', timeout: 40000, maxBuffer: 1024 * 1024 });
    } catch (e) {
        throw new Error('Settings helper could not start: ' + ((e && e.message) || e));
    }
    const out = String(res.stdout || '').trim();
    let data = null;
    try { data = JSON.parse(out); } catch (e) { data = null; }
    if (res.error) {
        if (res.error.code === 'ETIMEDOUT') throw new Error('Settings helper timed out');
        throw new Error('Settings helper failed: ' + (res.error.message || res.error.code));
    }
    if (res.status !== 0) {
        const msg = (data && data.error) ? data.error : String(res.stderr || out || ('helper exit ' + res.status)).trim();
        throw new Error(msg || 'Settings helper failed');
    }
    if ((data == null) || (data.ok !== true)) throw new Error((data && data.error) || 'Settings helper returned an invalid response');
    return data;
}

// ---------------------------------------------------------------------------
// Host network / NTP
// ---------------------------------------------------------------------------
function getNetworkStatus() {
    return helper(['network-status']);
}
function applyNetwork(gateway, dnsInput, hostnameInput, addressInput) {
    const gw = trimStr(gateway, 64);
    if (!isIPv4(gw)) throw new Error('Gateway must be a valid IPv4 address.');
    const dns = cleanList(dnsInput, 8);
    if (dns.length === 0) throw new Error('Add at least one DNS server.');
    for (let i = 0; i < dns.length; i++) {
        if (!isIPv4(dns[i])) throw new Error('Invalid DNS server address: ' + dns[i]);
    }
    const hostname = trimStr(hostnameInput, 253);
    if (!isHostname(hostname)) throw new Error('Hostname must be a valid host name (letters, digits, hyphens and dots; no spaces).');
    const address = normalizeIPv4Cidr(addressInput);
    if (!address) throw new Error('Address must be a valid IPv4 address with prefix (for example 192.0.2.10/24).');
    return helper(['network-apply', gw, dns.join(','), hostname, address]);
}
function confirmNetwork() {
    return helper(['network-confirm']);
}
function revertNetwork() {
    return helper(['network-rollback']);
}
function applyNtp(serversInput) {
    const servers = cleanList(serversInput, 8);
    if (servers.length === 0) throw new Error('Add at least one NTP server.');
    for (let i = 0; i < servers.length; i++) {
        if (!isHost(servers[i])) throw new Error('Invalid NTP server: ' + servers[i]);
    }
    return helper(['ntp-apply', servers.join(',')]);
}

// ---------------------------------------------------------------------------
// Syslog destinations and delivery
// ---------------------------------------------------------------------------
function parseCategories(raw) {
    if (Array.isArray(raw)) return raw.map(function (v) { return String(v); }).filter(function (v) { return CATEGORY_IDS.indexOf(v) >= 0; });
    let arr = null;
    try { arr = JSON.parse(String(raw || '[]')); } catch (e) { arr = String(raw || '').split(','); }
    if (!Array.isArray(arr)) return [];
    const out = [];
    arr.forEach(function (v) { const s = String(v).trim(); if ((CATEGORY_IDS.indexOf(s) >= 0) && (out.indexOf(s) < 0)) out.push(s); });
    return out;
}
function rowToDestination(row) {
    if (row == null) return null;
    return {
        id: row.id,
        name: row.name,
        host: row.host,
        port: row.port,
        transport: row.transport,
        enabled: !!row.enabled,
        categories: parseCategories(row.categories),
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        updatedBy: row.updated_by || ''
    };
}
function listDestinations(datapath) {
    const db = ensureDb(datapath);
    return db.prepare('SELECT * FROM syslog_destinations ORDER BY id').all().map(rowToDestination);
}
function getDestination(datapath, id) {
    const db = ensureDb(datapath);
    return rowToDestination(db.prepare('SELECT * FROM syslog_destinations WHERE id = ?').get(Number(id)));
}
function saveDestination(datapath, input, actor) {
    input = input || {};
    const name = trimStr(input.name, 80);
    const host = trimStr(input.host, 253);
    const port = Number(input.port);
    const transport = (String(input.transport || 'udp').toLowerCase() === 'tcp') ? 'tcp' : 'udp';
    const enabled = (input.enabled === true || input.enabled === 1 || input.enabled === 'true') ? 1 : 0;
    const categories = parseCategories(input.categories);
    if (name === '') throw new Error('Destination name is required.');
    if (!isHost(host)) throw new Error('Enter a valid syslog host name or IP address.');
    if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Port must be a whole number from 1 to 65535.');
    if (categories.length === 0) throw new Error('Select at least one event category.');
    const db = ensureDb(datapath);
    const now = Date.now();
    const cats = JSON.stringify(categories);
    const updatedBy = String(actor || '');
    if (input.id != null && Number(input.id) > 0) {
        const r = db.prepare('UPDATE syslog_destinations SET name=?, host=?, port=?, transport=?, enabled=?, categories=?, updated_at=?, updated_by=? WHERE id=?')
            .run(name, host, port, transport, enabled, cats, now, updatedBy, Number(input.id));
        if (!r || Number(r.changes) === 0) throw new Error('Syslog destination not found.');
        return getDestination(datapath, input.id);
    }
    const r = db.prepare('INSERT INTO syslog_destinations(name, host, port, transport, enabled, categories, created_at, updated_at, updated_by) VALUES(?,?,?,?,?,?,?,?,?)')
        .run(name, host, port, transport, enabled, cats, now, now, updatedBy);
    return getDestination(datapath, r.lastInsertRowid);
}
function deleteDestination(datapath, id) {
    const db = ensureDb(datapath);
    const dest = getDestination(datapath, id);
    if (dest == null) throw new Error('Syslog destination not found.');
    db.prepare('DELETE FROM syslog_destinations WHERE id = ?').run(Number(id));
    return dest;
}
function sanitizeMsgId(v) {
    return String(v || '').replace(/[^A-Za-z0-9_.:-]/g, '_').slice(0, 32) || '-';
}
function formatSyslog(category, action, details) {
    details = details || {};
    const sev = (details.severity === 'error') ? 3 : 6;
    const pri = (16 * 8) + sev; // local0 facility
    const msgid = sanitizeMsgId(String(category || 'system') + '.' + String(action || 'event'));
    const payload = Object.assign({}, details);
    delete payload.severity;
    payload.category = category || 'system';
    payload.action = action || 'event';
    let json = '';
    try { json = JSON.stringify(payload); } catch (e) { json = JSON.stringify({ category: category, action: action, error: 'unserializable-detail' }); }
    return '<' + pri + '>1 ' + new Date().toISOString() + ' ' + os.hostname() + ' ntcd - ' + msgid + ' - ' + json;
}
function sendSyslog(dest, category, action, details, cb) {
    const line = formatSyslog(category, action, details);
    let done = false;
    let timer = null;
    function finish(err) {
        if (done) return;
        done = true;
        if (timer) clearTimeout(timer);
        if (typeof cb === 'function') { try { cb(err || null); } catch (e) { } }
    }
    try {
        if (dest.transport === 'tcp') {
            const sock = net.createConnection({ host: dest.host, port: Number(dest.port) });
            timer = setTimeout(function () { try { sock.destroy(); } catch (e) { } finish(new Error('TCP connection timed out')); }, 5000);
            sock.on('connect', function () {
                try { sock.end(line + '\n', function () { finish(null); }); } catch (e) { finish(e); }
            });
            sock.on('error', function (err) { finish(err); });
            sock.on('close', function () { if (!done) finish(new Error('TCP connection closed before send completed')); });
            return;
        }
        const sock = dgram.createSocket((net.isIP(dest.host) === 6) ? 'udp6' : 'udp4');
        timer = setTimeout(function () { try { sock.close(); } catch (e) { } finish(new Error('UDP send timed out')); }, 4000);
        sock.on('error', function (err) { try { sock.close(); } catch (e) { } finish(err); });
        sock.send(Buffer.from(line, 'utf8'), Number(dest.port), dest.host, function (err) {
            try { sock.close(); } catch (e) { }
            finish(err || null);
        });
    } catch (e) { finish(e); }
}
function logSyslogError(dest, err) {
    const now = Date.now();
    const key = dest.id + '|' + ((err && err.message) || err);
    const last = lastSyslogErrorLog.get(key) || 0;
    if ((now - last) < 60000) return;
    lastSyslogErrorLog.set(key, now);
    try { console.log('[NT SETTINGS] syslog destination "' + dest.name + '" (' + dest.host + ':' + dest.port + '/' + dest.transport + ') failed: ' + ((err && err.message) || err)); } catch (e) { }
}
function emitEvent(datapath, category, action, details) {
    try {
        if (CATEGORY_IDS.indexOf(category) < 0) category = 'system';
        const db = ensureDb(datapath);
        const rows = db.prepare('SELECT * FROM syslog_destinations WHERE enabled = 1').all();
        if (rows.length === 0) return;
        const base = Object.assign({ host: os.hostname(), at: new Date().toISOString() }, details || {});
        rows.forEach(function (row) {
            const dest = rowToDestination(row);
            if (dest.categories.indexOf(category) < 0) return;
            sendSyslog(dest, category, action, base, function (err) { if (err) logSyslogError(dest, err); });
        });
    } catch (e) { }
}
function testDestination(datapath, id, cb) {
    let dest = null;
    try { dest = getDestination(datapath, id); } catch (e) { cb(e); return; }
    if (dest == null) { cb(new Error('Syslog destination not found.')); return; }
    sendSyslog(dest, 'system', 'syslog-test', {
        host: os.hostname(),
        at: new Date().toISOString(),
        message: 'Test event from NTCD Settings',
        transport: dest.transport,
        port: dest.port
    }, cb);
}

// ---------------------------------------------------------------------------
// Audit -> syslog mapping
// ---------------------------------------------------------------------------
function auditCategory(action) {
    action = String(action || '');
    if (/^access-/.test(action)) return 'jit';
    if (/^(settings-|retention-|network-|ntp-|syslog-)/.test(action)) return 'system';
    return 'vault';
}
function onAuditEvent(datapath, entry) {
    try {
        if (!entry || !entry.action) return;
        if (entry.skipSyslog === true) return;
        const category = auditCategory(entry.action);
        let detail = entry.detail;
        if (typeof detail === 'string') {
            try { detail = JSON.parse(detail); } catch (e) { detail = detail.length > 1000 ? detail.slice(0, 1000) : detail; }
        }
        emitEvent(datapath, category, String(entry.action), {
            actor: entry.actorName || entry.actor || '',
            actorId: entry.actor || '',
            ip: entry.ip || '',
            secretId: entry.secretId || null,
            secretName: entry.secretName || null,
            targetKind: entry.kind || null,
            targetRef: entry.ref || '',
            detail: detail == null ? null : detail,
            ts: entry.ts || Date.now()
        });
    } catch (e) { }
}
function observeMeshEvent(datapath, event, fromPeerServer) {
    try {
        if ((fromPeerServer === true) || !event || (typeof event !== 'object')) return;
        const etype = String(event.etype || '');
        const action = String(event.action || '');
        let category = null;
        if (etype === 'user') {
            if (['login', 'logout', 'authfail', 'accountchange', 'accountcreate', 'accountremove', 'passchange', 'resetaccount', 'resetpassword'].indexOf(action) >= 0) category = 'system';
        } else if (etype === 'server') {
            category = 'system';
        } else if (etype === 'ugrp') {
            category = 'system';
        } else if (etype === 'node') {
            category = 'device';
        } else if ((etype === 'relay') && (action === 'recording' || action === 'relaylog')) {
            category = 'device';
        }
        if (category == null) return;
        emitEvent(datapath, category, etype + '.' + action, {
            actor: event.username || event.userid || '',
            actorId: event.userid || '',
            target: event.nodeid || event.meshid || '',
            targetName: (event.node && event.node.name) ? String(event.node.name) : '',
            message: event.msg || '',
            ip: event.ip || '',
            ts: event.time ? new Date(event.time).getTime() : Date.now()
        });
    } catch (e) { }
}

// ---------------------------------------------------------------------------
// Retention
// ---------------------------------------------------------------------------
function normalizeRetention(input, base) {
    const out = Object.assign({}, DEFAULT_RETENTION, base || {});
    if (input && (typeof input === 'object')) {
        if ('enabled' in input) out.enabled = (input.enabled === true || input.enabled === 1 || input.enabled === 'true');
        ['recordingsDays', 'sessionAuditDays', 'vaultAuditDays'].forEach(function (k) {
            if (k in input) {
                let n = Number(input[k]);
                if (!Number.isFinite(n) || Math.floor(n) !== n || n < 0 || n > 3650) throw new Error(k + ' must be a whole number from 0 to 3650.');
                out[k] = n;
            }
        });
    }
    return out;
}
function getRetention(datapath) {
    const db = ensureDb(datapath);
    let cfg = null;
    try { cfg = normalizeRetention(parseJson(kvGet(db, 'retention_config', null), null)); } catch (e) { cfg = Object.assign({}, DEFAULT_RETENTION); }
    const lastRun = parseJson(kvGet(db, 'retention_last_run', null), null);
    return { config: cfg, lastRun: lastRun, defaults: Object.assign({}, DEFAULT_RETENTION) };
}
function saveRetention(datapath, input, actor) {
    const cfg = normalizeRetention(input, null);
    if (cfg.enabled && (cfg.recordingsDays === 0) && (cfg.sessionAuditDays === 0) && (cfg.vaultAuditDays === 0)) {
        throw new Error('Set at least one retention period greater than 0 days, or turn automatic retention off.');
    }
    const db = ensureDb(datapath);
    kvSet(db, 'retention_config', JSON.stringify(cfg), actor);
    return getRetention(datapath);
}
function recordingsDir(context, datapath) {
    if (context && typeof context.recordpath === 'string' && context.recordpath !== '') return context.recordpath;
    return path.join(path.dirname(path.resolve(datapath)), 'meshcentral-recordings');
}
function liveAuditFile(datapath) { return path.join(datapath, 'nt-live-audit-history.jsonl'); }
function cutoffFor(now, days) { return (Number(days) > 0) ? (now - (Number(days) * 86400000)) : null; }
function analyzeRecordings(dir, cutoff) {
    const result = { count: 0, bytes: 0 };
    if (cutoff == null) return result;
    let files = [];
    try { files = fs.readdirSync(dir); } catch (e) { return result; }
    for (let i = 0; i < files.length; i++) {
        if (!/\.mcrec$/i.test(files[i])) continue;
        try {
            const st = fs.statSync(path.join(dir, files[i]));
            if (st.isFile() && (st.mtimeMs < cutoff)) { result.count++; result.bytes += st.size; }
        } catch (e) { }
    }
    return result;
}
function pruneRecordings(dir, cutoff) {
    const result = { removed: 0, bytes: 0, errors: 0 };
    if (cutoff == null) return result;
    let files = [];
    try { files = fs.readdirSync(dir); } catch (e) { return result; }
    for (let i = 0; i < files.length; i++) {
        if (!/\.mcrec$/i.test(files[i])) continue;
        const full = path.join(dir, files[i]);
        try {
            const st = fs.statSync(full);
            if (!st.isFile() || st.mtimeMs >= cutoff) continue;
            fs.unlinkSync(full);
            result.removed++;
            result.bytes += st.size;
        } catch (e) { result.errors++; }
    }
    return result;
}
function analyzeLiveAudit(file, cutoff) {
    const result = { items: 0, bytes: 0 };
    if (cutoff == null) return result;
    let text = '';
    try { text = fs.readFileSync(file, 'utf8'); } catch (e) { return result; }
    const lines = text.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        if (line.trim() === '') continue;
        try {
            const o = JSON.parse(line);
            const at = Number(o && (o.at != null ? o.at : o.ts));
            if (Number.isFinite(at) && (at < cutoff)) { result.items++; result.bytes += Buffer.byteLength(line, 'utf8') + 1; }
        } catch (e) { }
    }
    return result;
}
function pruneLiveAudit(file, cutoff) {
    const result = { removed: 0, bytes: 0 };
    if (cutoff == null) return result;
    let text = '';
    try { text = fs.readFileSync(file, 'utf8'); } catch (e) { return result; }
    const lines = text.split(/\r?\n/);
    const keep = [];
    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        if (line.trim() === '') continue;
        let old = false;
        try {
            const o = JSON.parse(line);
            const at = Number(o && (o.at != null ? o.at : o.ts));
            if (Number.isFinite(at) && (at < cutoff)) { old = true; result.removed++; result.bytes += Buffer.byteLength(line, 'utf8') + 1; }
        } catch (e) { old = false; }
        if (!old) keep.push(line);
    }
    if (result.removed > 0) {
        const tmp = file + '.tmp-' + process.pid + '-' + Date.now();
        fs.writeFileSync(tmp, keep.length ? (keep.join('\n') + '\n') : '', { mode: 0o600 });
        fs.renameSync(tmp, file);
    }
    return result;
}
function vaultAuditCount(db, cutoff) {
    if (cutoff == null) return 0;
    try { const row = db.prepare('SELECT COUNT(*) AS c FROM audit WHERE ts < ?').get(cutoff); return Number(row && row.c) || 0; } catch (e) { return 0; }
}
function vaultAuditDelete(db, cutoff) {
    if (cutoff == null) return 0;
    try { const r = db.prepare('DELETE FROM audit WHERE ts < ?').run(cutoff); return Number(r && r.changes) || 0; } catch (e) { return 0; }
}
function eventsCount(eventsfile, cutoff, cb) {
    if ((cutoff == null) || !eventsfile) { cb(null, 0); return; }
    const query = { time: { $lt: new Date(cutoff) } };
    try {
        if (typeof eventsfile.count === 'function') {
            eventsfile.count(query, function (err, n) { cb(null, (err == null) ? (Number(n) || 0) : 0); });
            return;
        }
        if (typeof eventsfile.countDocuments === 'function') {
            eventsfile.countDocuments(query, function (err, n) { cb(null, (err == null) ? (Number(n) || 0) : 0); });
            return;
        }
    } catch (e) { }
    cb(null, 0);
}
function eventsRemove(eventsfile, cutoff, cb) {
    if ((cutoff == null) || !eventsfile || (typeof eventsfile.remove !== 'function')) { cb(null, 0); return; }
    const query = { time: { $lt: new Date(cutoff) } };
    try {
        eventsfile.remove(query, { multi: true }, function (err, n) { cb(err || null, (err == null) ? (Number(n) || 0) : 0); });
    } catch (e) { cb(e, 0); }
}
function previewRetention(datapath, input, context, cb) {
    let cfg = null;
    try {
        const stored = getRetention(datapath);
        cfg = normalizeRetention(input && (typeof input === 'object') ? input : stored.config, stored.config);
    } catch (e) { cb(e); return; }
    const db = ensureDb(datapath);
    const now = Date.now();
    const recCutoff = cutoffFor(now, cfg.recordingsDays);
    const sesCutoff = cutoffFor(now, cfg.sessionAuditDays);
    const vaultCutoff = cutoffFor(now, cfg.vaultAuditDays);
    const recDir = recordingsDir(context, datapath);
    const rec = analyzeRecordings(recDir, recCutoff);
    const live = analyzeLiveAudit(liveAuditFile(datapath), sesCutoff);
    const vaultCount = vaultAuditCount(db, vaultCutoff);
    eventsCount(context && context.db ? context.db.eventsfile : null, sesCutoff, function (eErr, meshCount) {
        const out = {
            generatedAt: now,
            config: cfg,
            recordings: { days: cfg.recordingsDays, cutoff: recCutoff, path: recDir, count: rec.count, bytes: rec.bytes },
            sessionAudit: { days: cfg.sessionAuditDays, cutoff: sesCutoff, liveEvents: live.items, liveBytes: live.bytes, meshEvents: meshCount, total: live.items + meshCount, bytes: live.bytes },
            vaultAudit: { days: cfg.vaultAuditDays, cutoff: vaultCutoff, count: vaultCount },
            totalItems: rec.count + live.items + meshCount + vaultCount,
            totalBytes: rec.bytes + live.bytes
        };
        cb(null, out);
    });
}
function localDay(ms) {
    const d = new Date(ms);
    const p = function (n) { return String(n).padStart(2, '0'); };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
}
function runRetention(datapath, input, context, cb) {
    if (retentionRunning) { cb(new Error('Retention cleanup is already running.')); return; }
    let cfg = null;
    try {
        const stored = getRetention(datapath);
        cfg = normalizeRetention(input && (typeof input === 'object') ? input : stored.config, stored.config);
    } catch (e) { cb(e); return; }
    retentionRunning = true;
    const db = ensureDb(datapath);
    const now = Date.now();
    const recCutoff = cutoffFor(now, cfg.recordingsDays);
    const sesCutoff = cutoffFor(now, cfg.sessionAuditDays);
    const vaultCutoff = cutoffFor(now, cfg.vaultAuditDays);
    const recDir = recordingsDir(context, datapath);
    let recRemoved = 0, recBytes = 0, recErrors = 0;
    try { const r = pruneRecordings(recDir, recCutoff); recRemoved = r.removed; recBytes = r.bytes; recErrors = r.errors; } catch (e) { recErrors++; }
    let liveRemoved = 0, liveBytes = 0;
    try { const r = pruneLiveAudit(liveAuditFile(datapath), sesCutoff); liveRemoved = r.removed; liveBytes = r.bytes; } catch (e) { }
    let vaultRemoved = 0;
    try { vaultRemoved = vaultAuditDelete(db, vaultCutoff); } catch (e) { }
    eventsRemove(context && context.db ? context.db.eventsfile : null, sesCutoff, function (meshErr, meshRemoved) {
        const actor = (context && context.actor) || 'system';
        const actorName = (context && context.actorName) || 'Retention Scheduler';
        const ip = (context && context.ip) || '';
        const summary = {
            at: now,
            actor: actor,
            actorName: actorName,
            config: cfg,
            recordings: { removed: recRemoved, bytes: recBytes, errors: recErrors },
            sessionAudit: { liveRemoved: liveRemoved, meshRemoved: Number(meshRemoved) || 0, bytes: liveBytes, error: meshErr ? String(meshErr.message || meshErr) : '' },
            vaultAudit: { removed: vaultRemoved },
            totalItems: recRemoved + liveRemoved + (Number(meshRemoved) || 0) + vaultRemoved,
            totalBytes: recBytes + liveBytes
        };
        try {
            kvSet(db, 'retention_last_run', JSON.stringify({ day: localDay(now), at: now, actor: actor, actorName: actorName, ok: true, summary: summary }), actor);
        } catch (e) { }
        try {
            ntv.writeAudit(datapath, {
                action: 'retention-run',
                actor: actor,
                actorName: actorName,
                ip: ip,
                detail: {
                    trigger: (context && context.trigger) || 'manual',
                    totalItems: summary.totalItems,
                    recordingsRemoved: recRemoved,
                    liveAuditRemoved: liveRemoved,
                    meshEventsRemoved: summary.sessionAudit.meshRemoved,
                    vaultAuditRemoved: vaultRemoved,
                    bytesFreed: summary.totalBytes,
                    credentialsDeleted: 0
                }
            });
        } catch (e) { }
        retentionRunning = false;
        cb(null, summary);
    });
}
function startScheduler(parent, obj) {
    if (schedulerStarted) return;
    schedulerStarted = true;
    function tick() {
        try {
            if (!parent || !parent.datapath) return;
            const ret = getRetention(parent.datapath);
            if (!ret.config || !ret.config.enabled) return;
            const now = Date.now();
            const today = localDay(now);
            if (ret.lastRun && ret.lastRun.day === today) return;
            const hour = new Date(now).getHours();
            if (hour !== 3) return; // daily window: 03:00-03:59 local server time
            if (retentionRunning) return;
            runRetention(parent.datapath, ret.config, { db: obj.db, recordpath: parent.recordpath, actor: 'system', actorName: 'Retention Scheduler', trigger: 'scheduled' }, function (err, summary) {
                if (err) { console.log('[NT SETTINGS] retention scheduler error: ' + ((err && err.message) || err)); return; }
                console.log('[NT SETTINGS] scheduled retention cleanup removed ' + summary.totalItems + ' item(s), ' + summary.totalBytes + ' byte(s)');
            });
        } catch (e) { }
    }
    const first = setTimeout(tick, 60000);
    if (first.unref) first.unref();
    const timer = setInterval(tick, 15 * 60 * 1000);
    if (timer.unref) timer.unref();
}

module.exports = {
    CATEGORIES: CATEGORIES,
    NETWORK_ROLLBACK_SECONDS: NETWORK_ROLLBACK_SECONDS,
    DEFAULT_RETENTION: DEFAULT_RETENTION,
    getNetworkStatus: getNetworkStatus,
    applyNetwork: applyNetwork,
    confirmNetwork: confirmNetwork,
    revertNetwork: revertNetwork,
    applyNtp: applyNtp,
    listDestinations: listDestinations,
    getDestination: getDestination,
    saveDestination: saveDestination,
    deleteDestination: deleteDestination,
    testDestination: testDestination,
    emitEvent: emitEvent,
    onAuditEvent: onAuditEvent,
    observeMeshEvent: observeMeshEvent,
    getRetention: getRetention,
    saveRetention: saveRetention,
    previewRetention: previewRetention,
    runRetention: runRetention,
    startScheduler: startScheduler,
    isRetentionEnabled: function (datapath) { try { return getRetention(datapath).config.enabled === true; } catch (e) { return false; } }
};
