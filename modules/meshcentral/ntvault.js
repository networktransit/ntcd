// NTCD Credential Vault (SQLite + AES-256-GCM envelope encryption).
//
// Wallix-style PAM vault:
//   - Secrets are stored encrypted in <datapath>/nt-vault.db (SQLite, node:sqlite).
//   - A random 256-bit Data Encryption Key (DEK) encrypts each secret with
//     AES-256-GCM (unique IV, AAD bound to the secret id).
//   - The DEK is wrapped by a 256-bit Key Encryption Key (KEK) kept in
//     <datapath>/nt-vault.key (0600) or NT_VAULT_KEY (base64) / NT_VAULT_KEY_FILE.
//   - Bindings attach a secret to a device credential slot (node_rdp, node_ssh,
//     node_root) or a web application (webapp_basic) so relays/proxies inject it
//     server-side; the operator never receives the password.
//   - Optional grants restrict "use" (without reveal) to users / access groups.
//   - Every read/use/reveal/change is written to an audit table.
//
// This module is synchronous and has no dependencies beyond Node's built-in
// node:sqlite (Node >= 22) and node:crypto.

'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// node:sqlite prints an ExperimentalWarning on load. Suppress only that one
// startup message (restoring process.emitWarning immediately afterwards) so
// the MeshCentral journal is not polluted with a scary "ERR:" line.
let DatabaseSync = null;
try {
    const origEmitWarning = process.emitWarning;
    process.emitWarning = function (warning) {
        if (String(warning).indexOf('SQLite is an experimental feature') >= 0) return;
        return origEmitWarning.apply(process, arguments);
    };
    try { DatabaseSync = require('node:sqlite').DatabaseSync; }
    finally { process.emitWarning = origEmitWarning; }
} catch (e) { DatabaseSync = null; }

const KINDS = ['node_rdp', 'node_ssh', 'node_root', 'webapp_basic', 'generic'];
const SECRET_TYPES = ['password', 'ssh_key', 'token'];
const KIND_LABELS = { node_rdp: 'RDP', node_ssh: 'SSH', node_root: 'Root', webapp_basic: 'Web App', generic: 'Generic' };

const CONNS = new Map(); // datapath -> { db, dek, kek, keySource }

function dbFile(datapath) { return path.join(datapath, 'nt-vault.db'); }
function keyFile(datapath) { return process.env.NT_VAULT_KEY_FILE || path.join(datapath, 'nt-vault.key'); }
function nowMs() { return Date.now(); }

function safeRequireSqlite() {
    if (DatabaseSync == null) {
        throw new Error('node:sqlite is not available in this Node.js runtime (requires Node.js 22+)');
    }
}

// ---------------------------------------------------------------------------
// Crypto helpers
// ---------------------------------------------------------------------------
function b64(buf) { return Buffer.from(buf).toString('base64'); }
function unb64(str) { return Buffer.from(String(str), 'base64'); }

function encryptGcm(key, plaintextBuf, aad) {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    if (aad != null) cipher.setAAD(Buffer.from(String(aad), 'utf8'));
    const ct = Buffer.concat([cipher.update(Buffer.from(plaintextBuf)), cipher.final()]);
    const tag = cipher.getAuthTag();
    return { iv: iv, tag: tag, ct: ct };
}
function decryptGcm(key, iv, tag, ct, aad) {
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(iv));
    if (aad != null) decipher.setAAD(Buffer.from(String(aad), 'utf8'));
    decipher.setAuthTag(Buffer.from(tag));
    return Buffer.concat([decipher.update(Buffer.from(ct)), decipher.final()]);
}
function secretAad(id) { return 'ntvault:secret:' + id + ':v1'; }
const DEK_AAD = 'ntvault:dek:v1';

function wrapDek(kek, dek) {
    const e = encryptGcm(kek, dek, DEK_AAD);
    return { iv: b64(e.iv), tag: b64(e.tag), ct: b64(e.ct) };
}
function unwrapDek(kek, wrapped) {
    return decryptGcm(kek, unb64(wrapped.iv), unb64(wrapped.tag), unb64(wrapped.ct), DEK_AAD);
}

// ---------------------------------------------------------------------------
// Key management
// ---------------------------------------------------------------------------
function readKeyFile(file) {
    try {
        const raw = fs.readFileSync(file, 'utf8').trim();
        if (raw === '') return null;
        let text = raw;
        // Accept a plain base64 string or a {"key":"..."} JSON document.
        if (raw[0] === '{') {
            try { const j = JSON.parse(raw); text = j.key || j.kek || ''; } catch (e) { text = ''; }
        }
        const key = Buffer.from(text, 'base64');
        if (key.length !== 32) throw new Error('invalid vault key length in ' + file);
        return key;
    } catch (e) {
        if (e && e.code === 'ENOENT') return null;
        throw e;
    }
}

function writeKeyFile(file, key) {
    const dir = path.dirname(file);
    try { fs.mkdirSync(dir, { recursive: true, mode: 0o700 }); } catch (e) { }
    const tmp = file + '.tmp-' + process.pid;
    const body = JSON.stringify({ format: 'ntvault-kek-v1', created: nowMs(), key: b64(key) }) + '\n';
    fs.writeFileSync(tmp, body, { mode: 0o600 });
    try { fs.chmodSync(tmp, 0o600); } catch (e) { }
    fs.renameSync(tmp, file);
    try { fs.chmodSync(file, 0o600); } catch (e) { }
}

function statKeyFile(file) {
    try {
        const st = fs.statSync(file);
        return { exists: true, mtimeMs: st.mtimeMs, size: st.size, mode: st.mode & 0o777 };
    } catch (e) { return { exists: false }; }
}

// ---------------------------------------------------------------------------
// Schema + connection
// ---------------------------------------------------------------------------
const SCHEMA = [
    "CREATE TABLE IF NOT EXISTS vault_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)",
    "CREATE TABLE IF NOT EXISTS secrets (" +
    " id TEXT PRIMARY KEY," +
    " name TEXT NOT NULL," +
    " type TEXT NOT NULL DEFAULT 'password'," +
    " username TEXT NOT NULL DEFAULT ''," +
    " domain TEXT NOT NULL DEFAULT ''," +
    " iv BLOB NOT NULL," +
    " tag BLOB NOT NULL," +
    " ciphertext BLOB NOT NULL," +
    " meta TEXT NOT NULL DEFAULT '{}'," +
    " created_at INTEGER NOT NULL," +
    " updated_at INTEGER NOT NULL," +
    " created_by TEXT NOT NULL DEFAULT ''," +
    " updated_by TEXT NOT NULL DEFAULT ''," +
    " last_used_at INTEGER," +
    " last_used_by TEXT," +
    " use_count INTEGER NOT NULL DEFAULT 0," +
    " last_rotated_at INTEGER" +
    ")",
    "CREATE TABLE IF NOT EXISTS bindings (" +
    " id INTEGER PRIMARY KEY AUTOINCREMENT," +
    " secret_id TEXT NOT NULL REFERENCES secrets(id) ON DELETE CASCADE," +
    " kind TEXT NOT NULL," +
    " ref TEXT NOT NULL," +
    " created_at INTEGER NOT NULL," +
    " created_by TEXT NOT NULL DEFAULT ''," +
    " UNIQUE(kind, ref)" +
    ")",
    "CREATE TABLE IF NOT EXISTS grants (" +
    " secret_id TEXT NOT NULL REFERENCES secrets(id) ON DELETE CASCADE," +
    " principal TEXT NOT NULL," +
    " can_reveal INTEGER NOT NULL DEFAULT 0," +
    " granted_by TEXT NOT NULL DEFAULT ''," +
    " granted_at INTEGER NOT NULL," +
    " PRIMARY KEY(secret_id, principal)" +
    ")",
    "CREATE TABLE IF NOT EXISTS audit (" +
    " id INTEGER PRIMARY KEY AUTOINCREMENT," +
    " ts INTEGER NOT NULL," +
    " action TEXT NOT NULL," +
    " secret_id TEXT," +
    " secret_name TEXT," +
    " actor TEXT NOT NULL DEFAULT ''," +
    " actor_name TEXT NOT NULL DEFAULT ''," +
    " kind TEXT," +
    " ref TEXT," +
    " ip TEXT," +
    " detail TEXT" +
    ")",
    "CREATE INDEX IF NOT EXISTS idx_vault_audit_ts ON audit(ts)",
    "CREATE INDEX IF NOT EXISTS idx_vault_audit_secret ON audit(secret_id)",
    "CREATE INDEX IF NOT EXISTS idx_vault_bindings_secret ON bindings(secret_id)",

    // ---- Phase 2: rotation policy, rotation history, account discovery ----
    "CREATE TABLE IF NOT EXISTS rotation_rules (" +
    " scope TEXT NOT NULL," +                       // 'global' | 'secret'
    " ref TEXT NOT NULL DEFAULT ''," +               // '' for global, secret id for secret overrides
    " max_age_days INTEGER," +                       // global default; NULL = inherit/disabled for secret rows
    " rotate_after_use INTEGER," +                   // 0/1; NULL = inherit for secret rows
    " enabled INTEGER NOT NULL DEFAULT 1," +         // global pause switch
    " discovery_interval_hours INTEGER NOT NULL DEFAULT 24," + // 0 = scheduled discovery off
    " updated_at INTEGER NOT NULL DEFAULT 0," +
    " updated_by TEXT NOT NULL DEFAULT ''," +
    " PRIMARY KEY(scope, ref)" +
    ")",
    "CREATE TABLE IF NOT EXISTS rotation_runs (" +
    " id INTEGER PRIMARY KEY AUTOINCREMENT," +
    " secret_id TEXT NOT NULL," +
    " secret_name TEXT NOT NULL DEFAULT ''," +
    " binding_kind TEXT," +
    " binding_ref TEXT," +
    " trigger TEXT NOT NULL DEFAULT 'manual'," +     // manual|schedule|post-use|cli
    " status TEXT NOT NULL DEFAULT 'running'," +     // running|success|failed|rolled-back|rollback-failed|skipped|manual|dry-run
    " started_at INTEGER NOT NULL," +
    " finished_at INTEGER," +
    " actor TEXT NOT NULL DEFAULT ''," +
    " actor_name TEXT NOT NULL DEFAULT ''," +
    " detail TEXT" +
    ")",
    "CREATE INDEX IF NOT EXISTS idx_rotation_runs_secret ON rotation_runs(secret_id, started_at)",
    "CREATE INDEX IF NOT EXISTS idx_rotation_runs_started ON rotation_runs(started_at)",
    "CREATE TABLE IF NOT EXISTS discovery_scans (" +
    " id INTEGER PRIMARY KEY AUTOINCREMENT," +
    " started_at INTEGER NOT NULL," +
    " finished_at INTEGER," +
    " status TEXT NOT NULL DEFAULT 'running'," +     // running|complete|failed
    " trigger TEXT NOT NULL DEFAULT 'manual'," +     // manual|schedule|cli
    " actor TEXT NOT NULL DEFAULT ''," +
    " actor_name TEXT NOT NULL DEFAULT ''," +
    " devices_total INTEGER NOT NULL DEFAULT 0," +
    " devices_ok INTEGER NOT NULL DEFAULT 0," +
    " devices_failed INTEGER NOT NULL DEFAULT 0," +
    " findings_total INTEGER NOT NULL DEFAULT 0," +
    " detail TEXT" +
    ")",
    "CREATE TABLE IF NOT EXISTS discovery_accounts (" +
    " id INTEGER PRIMARY KEY AUTOINCREMENT," +
    " scan_id INTEGER NOT NULL REFERENCES discovery_scans(id) ON DELETE CASCADE," +
    " node_id TEXT NOT NULL," +
    " node_name TEXT NOT NULL DEFAULT ''," +
    " os TEXT NOT NULL DEFAULT ''," +                // windows|linux|unknown
    " account TEXT NOT NULL," +
    " source TEXT NOT NULL DEFAULT ''," +            // local_admin|rdp_user|sudo|sudoers|ssh_key|service|scheduled_task|root
    " privilege TEXT NOT NULL DEFAULT ''," +         // admin|rdp|sudo|key|service|task|user
    " enabled INTEGER," +
    " detail TEXT," +
    " vault_status TEXT NOT NULL DEFAULT 'unvaulted'," + // vaulted|unvaulted
    " secret_id TEXT," +
    " binding_kind TEXT," +                          // recommended/bound binding kind
    " binding_ref TEXT," +
    " created_at INTEGER NOT NULL" +
    ")",
    "CREATE INDEX IF NOT EXISTS idx_discovery_accounts_scan ON discovery_accounts(scan_id)",
    "CREATE INDEX IF NOT EXISTS idx_discovery_accounts_node ON discovery_accounts(node_id)",

    // ---- Phase 3: JIT access policies, requests, time-bound grants ----
    "CREATE TABLE IF NOT EXISTS access_policies (" +
    " scope TEXT NOT NULL," +                       // global|group|device|webapp
    " ref TEXT NOT NULL DEFAULT ''," +               // '' | ugrp id | node id | app id
    " enabled INTEGER NOT NULL DEFAULT 0," +
    " approval_mode TEXT NOT NULL DEFAULT 'single'," + // single|dual
    " max_duration_minutes INTEGER NOT NULL DEFAULT 1440," +
    " durations TEXT NOT NULL DEFAULT '[15,60,240,480,1440]'," +
    " auto_approve INTEGER NOT NULL DEFAULT 0," +
    " auto_approve_max_minutes INTEGER NOT NULL DEFAULT 60," +
    " break_glass INTEGER NOT NULL DEFAULT 1," +
    " review_hours INTEGER NOT NULL DEFAULT 24," +
    " ticket_required INTEGER NOT NULL DEFAULT 0," +
    " updated_at INTEGER NOT NULL DEFAULT 0," +
    " updated_by TEXT NOT NULL DEFAULT ''," +
    " PRIMARY KEY(scope, ref)" +
    ")",
    "CREATE TABLE IF NOT EXISTS access_requests (" +
    " id INTEGER PRIMARY KEY AUTOINCREMENT," +
    " target_kind TEXT NOT NULL," +                  // node|webapp
    " target_ref TEXT NOT NULL," +
    " target_name TEXT NOT NULL DEFAULT ''," +
    " user_id TEXT NOT NULL," +
    " user_name TEXT NOT NULL DEFAULT ''," +
    " duration_minutes INTEGER NOT NULL," +
    " reason TEXT NOT NULL DEFAULT ''," +
    " ticket TEXT NOT NULL DEFAULT ''," +
    " status TEXT NOT NULL DEFAULT 'pending'," +     // pending|approved|denied|cancelled|expired|revoked
    " approval_mode TEXT NOT NULL DEFAULT 'single'," +
    " approvals TEXT NOT NULL DEFAULT '[]'," +       // JSON [{actor, actorName, at, comment}]
    " created_at INTEGER NOT NULL," +
    " decided_at INTEGER," +
    " decided_by TEXT NOT NULL DEFAULT ''," +
    " decided_by_name TEXT NOT NULL DEFAULT ''," +
    " decision_comment TEXT NOT NULL DEFAULT ''," +
    " expires_at INTEGER," +
    " requested_ip TEXT NOT NULL DEFAULT ''" +
    ")",
    "CREATE INDEX IF NOT EXISTS idx_access_requests_user ON access_requests(user_id, created_at)",
    "CREATE INDEX IF NOT EXISTS idx_access_requests_status ON access_requests(status, created_at)",
    "CREATE TABLE IF NOT EXISTS access_grants (" +
    " id INTEGER PRIMARY KEY AUTOINCREMENT," +
    " request_id INTEGER," +
    " user_id TEXT NOT NULL," +
    " user_name TEXT NOT NULL DEFAULT ''," +
    " target_kind TEXT NOT NULL," +
    " target_ref TEXT NOT NULL," +
    " target_name TEXT NOT NULL DEFAULT ''," +
    " granted_by TEXT NOT NULL DEFAULT ''," +
    " granted_by_name TEXT NOT NULL DEFAULT ''," +
    " grant_type TEXT NOT NULL DEFAULT 'approval'," + // approval|break-glass|auto
    " reason TEXT NOT NULL DEFAULT ''," +
    " created_at INTEGER NOT NULL," +
    " expires_at INTEGER NOT NULL," +
    " revoked_at INTEGER," +
    " revoked_by TEXT NOT NULL DEFAULT ''," +
    " review_required INTEGER NOT NULL DEFAULT 0," +
    " reviewed_at INTEGER," +
    " reviewed_by TEXT NOT NULL DEFAULT ''," +
    " review_note TEXT NOT NULL DEFAULT ''," +
    " review_due_at INTEGER" +
    ")",
    "CREATE INDEX IF NOT EXISTS idx_access_grants_user ON access_grants(user_id, expires_at)",
    "CREATE INDEX IF NOT EXISTS idx_access_grants_target ON access_grants(target_kind, target_ref, expires_at)",
    "CREATE INDEX IF NOT EXISTS idx_access_grants_active ON access_grants(revoked_at, expires_at)",

    // ---- Phase 5: Settings (network/retention/syslog) ----
    "CREATE TABLE IF NOT EXISTS settings_kv (" +
    " key TEXT PRIMARY KEY," +
    " value TEXT NOT NULL," +
    " updated_at INTEGER NOT NULL DEFAULT 0," +
    " updated_by TEXT NOT NULL DEFAULT ''" +
    ")",
    "CREATE TABLE IF NOT EXISTS syslog_destinations (" +
    " id INTEGER PRIMARY KEY AUTOINCREMENT," +
    " name TEXT NOT NULL," +
    " host TEXT NOT NULL," +
    " port INTEGER NOT NULL DEFAULT 514," +
    " transport TEXT NOT NULL DEFAULT 'udp'," +
    " enabled INTEGER NOT NULL DEFAULT 1," +
    " categories TEXT NOT NULL DEFAULT '[\"system\",\"device\",\"vault\",\"jit\"]'," +
    " created_at INTEGER NOT NULL," +
    " updated_at INTEGER NOT NULL," +
    " updated_by TEXT NOT NULL DEFAULT ''" +
    ")"
];

function metaGet(db, key) {
    const row = db.prepare('SELECT value FROM vault_meta WHERE key = ?').get(key);
    return (row == null) ? null : row.value;
}
function metaSet(db, key, value) {
    db.prepare('INSERT INTO vault_meta(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, String(value));
}

function open(datapath) {
    safeRequireSqlite();
    if ((typeof datapath !== 'string') || (datapath === '')) throw new Error('Invalid datapath');
    const cacheKey = path.resolve(datapath);
    if (CONNS.has(cacheKey)) return CONNS.get(cacheKey);

    try { fs.mkdirSync(datapath, { recursive: true, mode: 0o700 }); } catch (e) { }
    const file = dbFile(datapath);
    const db = new DatabaseSync(file);
    try { fs.chmodSync(file, 0o600); } catch (e) { }
    db.exec('PRAGMA journal_mode = WAL');
    db.exec('PRAGMA synchronous = NORMAL');
    db.exec('PRAGMA busy_timeout = 5000');
    db.exec('PRAGMA foreign_keys = ON');
    for (let i = 0; i < SCHEMA.length; i++) db.exec(SCHEMA[i]);

    // Schema version (5 = Phase 5 Settings tables; 3 = Phase 3 JIT tables)
    if (metaGet(db, 'schema_version') !== '5') metaSet(db, 'schema_version', '5');

    // Master key (KEK)
    let kek = null, keySource = '';
    if ((typeof process.env.NT_VAULT_KEY === 'string') && (process.env.NT_VAULT_KEY.trim() !== '')) {
        kek = Buffer.from(process.env.NT_VAULT_KEY.trim(), 'base64');
        if (kek.length !== 32) throw new Error('NT_VAULT_KEY must be 32 bytes (base64)');
        keySource = 'env';
    } else {
        const kf = keyFile(datapath);
        kek = readKeyFile(kf);
        if (kek != null) { keySource = 'file'; }
    }
    const wrappedJson = metaGet(db, 'dek_wrapped');
    if (kek == null) {
        if (wrappedJson != null) {
            db.close();
            throw new Error('Vault key file is missing but the vault already has an encrypted DEK. Restore ' + keyFile(datapath) + ' (or set NT_VAULT_KEY).');
        }
        // Fresh vault: create the master key.
        kek = crypto.randomBytes(32);
        writeKeyFile(keyFile(datapath), kek);
        keySource = 'file';
        metaSet(db, 'kek_created_at', String(nowMs()));
    }

    let dek;
    if (wrappedJson == null) {
        dek = crypto.randomBytes(32);
        const wrapped = wrapDek(kek, dek);
        metaSet(db, 'dek_wrapped', JSON.stringify(wrapped));
        metaSet(db, 'dek_created_at', String(nowMs()));
        metaSet(db, 'dek_rotated_at', String(nowMs()));
    } else {
        let wrapped;
        try { wrapped = JSON.parse(wrappedJson); } catch (e) { db.close(); throw new Error('Corrupt vault metadata: dek_wrapped'); }
        try {
            dek = unwrapDek(kek, wrapped);
        } catch (e) {
            db.close();
            throw new Error('Unable to unwrap the vault DEK with the current master key (wrong key or corrupt vault).');
        }
    }

    const conn = { db: db, dek: dek, kek: kek, keySource: keySource, path: file, datapath: datapath };
    CONNS.set(cacheKey, conn);
    return conn;
}

function init(datapath) {
    const c = open(datapath);
    return { path: c.path, keyPath: keyFile(datapath), keySource: c.keySource };
}

function close(datapath) {
    const keys = (datapath == null) ? Array.from(CONNS.keys()) : [path.resolve(datapath)];
    for (const k of keys) {
        const c = CONNS.get(k);
        if (c == null) continue;
        try { c.db.close(); } catch (e) { }
        CONNS.delete(k);
    }
}

// ---------------------------------------------------------------------------
// Row helpers
// ---------------------------------------------------------------------------
function isPlainObject(v) { return (v != null) && (typeof v === 'object') && !Array.isArray(v); }
function asString(v, max) {
    if (v == null) return '';
    let s = String(v);
    if ((max != null) && (s.length > max)) throw new Error('Value exceeds maximum length (' + max + ')');
    return s;
}
function parseMeta(text) {
    try { const o = JSON.parse(text || '{}'); return isPlainObject(o) ? o : {}; } catch (e) { return {}; }
}

function auditRow(conn, entry) {
    const t = nowMs();
    entry = entry || {};
    conn.db.prepare('INSERT INTO audit(ts, action, secret_id, secret_name, actor, actor_name, kind, ref, ip, detail) VALUES(?,?,?,?,?,?,?,?,?,?)')
        .run(t, entry.action, entry.secretId || null, entry.secretName || null, entry.actor || '', entry.actorName || '',
            entry.kind || null, entry.ref || null, entry.ip || null, entry.detail == null ? null : (typeof entry.detail === 'string' ? entry.detail : JSON.stringify(entry.detail)));
    // Forward audit events to the settings/syslog module. Lazy require avoids
    // a load cycle; failures must never break the vault write itself.
    try {
        if (conn.datapath) {
            const nts = require('./ntsettings.js');
            nts.onAuditEvent(conn.datapath, Object.assign({}, entry, { ts: t }));
        }
    } catch (e) { }
    return t;
}
// Export-free audit writer for callers (webserver / relays rarely need it).
function writeAudit(datapath, entry) {
    const conn = open(datapath);
    return auditRow(conn, entry || {});
}

function rowMeta(r) {
    return {
        id: r.id,
        name: r.name,
        type: r.type,
        username: r.username || '',
        domain: r.domain || '',
        meta: parseMeta(r.meta),
        createdAt: r.created_at,
        updatedAt: r.updated_at,
        createdBy: r.created_by || '',
        updatedBy: r.updated_by || '',
        lastUsedAt: r.last_used_at == null ? null : r.last_used_at,
        lastUsedBy: r.last_used_by || '',
        useCount: r.use_count || 0,
        lastRotatedAt: r.last_rotated_at == null ? null : r.last_rotated_at,
        ageDays: Math.max(0, Math.floor((nowMs() - (r.last_rotated_at || r.created_at)) / 86400000))
    };
}

function getSecretRow(conn, id) {
    const row = conn.db.prepare('SELECT * FROM secrets WHERE id = ?').get(String(id || ''));
    return row || null;
}

function listSecrets(datapath) {
    const conn = open(datapath);
    const rows = conn.db.prepare('SELECT * FROM secrets ORDER BY name COLLATE NOCASE, id').all();
    const out = rows.map(rowMeta);
    const bindings = conn.db.prepare('SELECT secret_id, kind, ref FROM bindings ORDER BY kind, ref').all();
    const grants = conn.db.prepare('SELECT secret_id, principal, can_reveal FROM grants ORDER BY principal').all();
    const byId = {};
    out.forEach(function (s) { byId[s.id] = s; s.bindings = []; s.grants = []; });
    bindings.forEach(function (b) {
        if (byId[b.secret_id] != null) byId[b.secret_id].bindings.push({ kind: b.kind, ref: b.ref });
    });
    grants.forEach(function (g) {
        if (byId[g.secret_id] != null) byId[g.secret_id].grants.push({ principal: g.principal, canReveal: g.can_reveal === 1 });
    });
    return out;
}

function getSecretMeta(datapath, id) {
    const conn = open(datapath);
    const row = getSecretRow(conn, id);
    if (row == null) return null;
    const meta = rowMeta(row);
    meta.bindings = conn.db.prepare('SELECT kind, ref FROM bindings WHERE secret_id = ?').all(row.id).map(function (b) { return { kind: b.kind, ref: b.ref }; });
    meta.grants = conn.db.prepare('SELECT principal, can_reveal FROM grants WHERE secret_id = ?').all(row.id).map(function (g) { return { principal: g.principal, canReveal: g.can_reveal === 1 }; });
    return meta;
}

function encryptPayload(conn, id, payload) {
    const e = encryptGcm(conn.dek, Buffer.from(JSON.stringify(payload), 'utf8'), secretAad(id));
    return { iv: e.iv, tag: e.tag, ct: e.ct };
}
function decryptPayload(conn, row) {
    const buf = decryptGcm(conn.dek, row.iv, row.tag, row.ciphertext, secretAad(row.id));
    let o = null;
    try { o = JSON.parse(buf.toString('utf8')); } catch (e) { o = null; }
    if (!isPlainObject(o)) o = {};
    return { password: (typeof o.p === 'string') ? o.p : '', privateKey: (typeof o.k === 'string') ? o.k : '', privateKeyPass: (typeof o.kp === 'string') ? o.kp : '' };
}
function payloadFromFields(fields, base) {
    const p = { p: (base && base.password) || '', k: (base && base.privateKey) || '', kp: (base && base.privateKeyPass) || '' };
    if (fields.password !== undefined && fields.password !== null) p.p = asString(fields.password, 2048);
    if (fields.privateKey !== undefined && fields.privateKey !== null) p.k = asString(fields.privateKey, 65536);
    if (fields.privateKeyPass !== undefined && fields.privateKeyPass !== null) p.kp = asString(fields.privateKeyPass, 2048);
    return { p: p.p, k: p.k, kp: p.kp };
}
function hasSecretMaterial(fields) {
    return ((fields.password !== undefined && fields.password !== null && fields.password !== '') ||
        (fields.privateKey !== undefined && fields.privateKey !== null && fields.privateKey !== '') ||
        (fields.privateKeyPass !== undefined && fields.privateKeyPass !== null && fields.privateKeyPass !== ''));
}

// ---------------------------------------------------------------------------
// Secret CRUD
// ---------------------------------------------------------------------------
function newSecretId() { return 'sec_' + crypto.randomBytes(8).toString('hex'); }

function createSecret(datapath, data, actor) {
    const conn = open(datapath);
    data = data || {};
    actor = actor || {};
    const name = asString(data.name, 128).trim();
    if (name === '') throw new Error('Credential name is required');
    let type = SECRET_TYPES.indexOf(data.type) >= 0 ? data.type : 'password';
    if ((data.privateKey != null) && (String(data.privateKey) !== '')) type = 'ssh_key';
    const username = asString(data.username, 256);
    const domain = asString(data.domain, 128);
    let meta = data.meta;
    if (meta == null) meta = {};
    if (!isPlainObject(meta)) throw new Error('Invalid metadata');
    const payload = payloadFromFields(data, null);
    if ((type === 'ssh_key') && (payload.k === '')) throw new Error('Private key is required for an SSH key credential');
    if ((payload.p === '') && (payload.k === '')) throw new Error('Password (or private key) is required');

    const id = newSecretId();
    const t = nowMs();
    const enc = encryptPayload(conn, id, payload);
    try {
        conn.db.exec('BEGIN IMMEDIATE');
        conn.db.prepare('INSERT INTO secrets(id, name, type, username, domain, iv, tag, ciphertext, meta, created_at, updated_at, created_by, updated_by, last_rotated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
            .run(id, name, type, username, domain, enc.iv, enc.tag, enc.ct, JSON.stringify(meta), t, t, actor.actor || '', actor.actor || '', t);
        auditRow(conn, { action: 'create', secretId: id, secretName: name, actor: actor.actor, actorName: actor.actorName, ip: actor.ip, detail: { type: type, username: username, domain: domain } });
        conn.db.exec('COMMIT');
    } catch (e) {
        try { conn.db.exec('ROLLBACK'); } catch (e2) { }
        throw e;
    }
    return getSecretMeta(datapath, id);
}

function updateSecret(datapath, id, fields, actor) {
    const conn = open(datapath);
    fields = fields || {};
    actor = actor || {};
    const row = getSecretRow(conn, id);
    if (row == null) throw new Error('Credential not found');

    let name = row.name, type = row.type, username = row.username, domain = row.domain;
    if (fields.name !== undefined) {
        name = asString(fields.name, 128).trim();
        if (name === '') throw new Error('Credential name is required');
    }
    if (fields.type !== undefined) {
        if (SECRET_TYPES.indexOf(fields.type) < 0) throw new Error('Invalid credential type');
        type = fields.type;
    }
    if (fields.username !== undefined) username = asString(fields.username, 256);
    if (fields.domain !== undefined) domain = asString(fields.domain, 128);
    let meta = parseMeta(row.meta);
    if (fields.meta !== undefined) {
        if (!isPlainObject(fields.meta)) throw new Error('Invalid metadata');
        meta = fields.meta;
    }

    const materialChanged = hasSecretMaterial(fields);
    let iv = row.iv, tag = row.tag, ct = row.ciphertext;
    if (materialChanged) {
        let base = null;
        try { base = decryptPayload(conn, row); } catch (e) { throw new Error('Unable to decrypt existing credential'); }
        const payload = payloadFromFields(fields, base);
        if ((payload.p === '') && (payload.k === '')) throw new Error('Password (or private key) is required');
        if ((type === 'ssh_key') && (payload.k === '')) throw new Error('Private key is required for an SSH key credential');
        const enc = encryptPayload(conn, row.id, payload);
        iv = enc.iv; tag = enc.tag; ct = enc.ct;
    }
    const t = nowMs();
    try {
        conn.db.exec('BEGIN IMMEDIATE');
        conn.db.prepare('UPDATE secrets SET name = ?, type = ?, username = ?, domain = ?, iv = ?, tag = ?, ciphertext = ?, meta = ?, updated_at = ?, updated_by = ?' + (materialChanged ? ', last_rotated_at = ?' : '') + ' WHERE id = ?')
            .run(name, type, username, domain, iv, tag, ct, JSON.stringify(meta), t, actor.actor || '', ...(materialChanged ? [t] : []), row.id);
        auditRow(conn, { action: materialChanged ? 'rotate' : 'update', secretId: row.id, secretName: name, actor: actor.actor, actorName: actor.actorName, ip: actor.ip, detail: materialChanged ? { reason: actor.reason || 'credential-rotated', type: type } : { fields: Object.keys(fields) } });
        conn.db.exec('COMMIT');
    } catch (e) {
        try { conn.db.exec('ROLLBACK'); } catch (e2) { }
        throw e;
    }
    return getSecretMeta(datapath, id);
}

function deleteSecret(datapath, id, actor) {
    const conn = open(datapath);
    actor = actor || {};
    const row = getSecretRow(conn, id);
    if (row == null) return false;
    try {
        conn.db.exec('BEGIN IMMEDIATE');
        conn.db.prepare('DELETE FROM secrets WHERE id = ?').run(row.id);
        auditRow(conn, { action: 'delete', secretId: row.id, secretName: row.name, actor: actor.actor, actorName: actor.actorName, ip: actor.ip, detail: { reason: actor.reason || 'deleted' } });
        conn.db.exec('COMMIT');
    } catch (e) {
        try { conn.db.exec('ROLLBACK'); } catch (e2) { }
        throw e;
    }
    return true;
}

// Decrypt and return secret material; logs a 'reveal' audit event.
function revealSecret(datapath, id, ctx) {
    const conn = open(datapath);
    ctx = ctx || {};
    const row = getSecretRow(conn, id);
    if (row == null) throw new Error('Credential not found');
    let payload;
    try { payload = decryptPayload(conn, row); } catch (e) {
        auditRow(conn, { action: 'decrypt_fail', secretId: row.id, secretName: row.name, actor: ctx.actor, actorName: ctx.actorName, ip: ctx.ip, detail: { op: 'reveal' } });
        throw new Error('Unable to decrypt credential');
    }
    auditRow(conn, { action: 'reveal', secretId: row.id, secretName: row.name, actor: ctx.actor, actorName: ctx.actorName, ip: ctx.ip, detail: { reason: ctx.reason || 'reveal' } });
    return { id: row.id, name: row.name, type: row.type, username: row.username || '', domain: row.domain || '', password: payload.password, privateKey: payload.privateKey, privateKeyPass: payload.privateKeyPass, lastRotatedAt: row.last_rotated_at };
}

// Internal read for the rotation engine: decrypts without audit/touch and
// without recording a 'use'. Returns null if missing; throws on decrypt error.
function getSecretValue(datapath, id) {
    const conn = open(datapath);
    const row = getSecretRow(conn, id);
    if (row == null) return null;
    let payload;
    try { payload = decryptPayload(conn, row); } catch (e) { throw new Error('Unable to decrypt credential'); }
    return {
        id: row.id, name: row.name, type: row.type,
        username: row.username || '', domain: row.domain || '',
        password: payload.password, privateKey: payload.privateKey, privateKeyPass: payload.privateKeyPass
    };
}

// Mark a manually-rotated credential as rotated (updates the rotation clock
// and writes a 'rotate' audit event without changing the stored secret).
function markRotated(datapath, id, ctx) {
    const conn = open(datapath);
    ctx = ctx || {};
    const row = getSecretRow(conn, id);
    if (row == null) throw new Error('Credential not found');
    const t = nowMs();
    conn.db.prepare('UPDATE secrets SET last_rotated_at = ?, updated_at = ?, updated_by = ? WHERE id = ?').run(t, t, ctx.actor || '', row.id);
    auditRow(conn, { action: 'rotate', secretId: row.id, secretName: row.name, actor: ctx.actor, actorName: ctx.actorName, ip: ctx.ip, detail: { manualConfirm: true, reason: ctx.reason || 'manual-rotation-confirmed' } });
    return getSecretMeta(datapath, id);
}

// Keyed fingerprint of a secret's material for duplicate ("shared credential")
// detection without exposing or storing plaintext. HMAC-SHA256 keyed by the DEK.
function secretFingerprint(datapath, id) {
    try {
        const conn = open(datapath);
        const row = getSecretRow(conn, id);
        if (row == null) return null;
        const p = decryptPayload(conn, row);
        const canonical = ['v1', p.password || '', p.privateKey || '', p.privateKeyPass || ''].join('\u0000');
        return crypto.createHmac('sha256', conn.dek).update(canonical, 'utf8').digest('hex');
    } catch (e) { return null; }
}

// ---------------------------------------------------------------------------
// Bindings
// ---------------------------------------------------------------------------
function normalizeKind(kind) {
    if (KINDS.indexOf(kind) < 0) throw new Error('Invalid binding kind: ' + kind);
    return kind;
}
function bindingRow(conn, kind, ref) {
    const r = conn.db.prepare('SELECT b.*, s.name AS secret_name FROM bindings b JOIN secrets s ON s.id = b.secret_id WHERE b.kind = ? AND b.ref = ?').get(String(kind), String(ref));
    return r || null;
}
function bindingFor(datapath, kind, ref) {
    const conn = open(datapath);
    const r = bindingRow(conn, kind, ref);
    if (r == null) return null;
    return { secretId: r.secret_id, secretName: r.secret_name, kind: r.kind, ref: r.ref, createdAt: r.created_at, createdBy: r.created_by };
}
function bindingsForSecret(datapath, secretId) {
    const conn = open(datapath);
    return conn.db.prepare('SELECT kind, ref, created_at, created_by FROM bindings WHERE secret_id = ?').all(secretId).map(function (b) {
        return { kind: b.kind, ref: b.ref, createdAt: b.created_at, createdBy: b.created_by };
    });
}
function bindSecret(datapath, secretId, kind, ref, actor) {
    const conn = open(datapath);
    actor = actor || {};
    normalizeKind(kind);
    if ((typeof ref !== 'string') || (ref === '')) throw new Error('Binding target is required');
    const row = getSecretRow(conn, secretId);
    if (row == null) throw new Error('Credential not found');
    const t = nowMs();
    try {
        conn.db.exec('BEGIN IMMEDIATE');
        const prev = bindingRow(conn, kind, ref);
        conn.db.prepare('INSERT INTO bindings(secret_id, kind, ref, created_at, created_by) VALUES(?,?,?,?,?) ON CONFLICT(kind, ref) DO UPDATE SET secret_id = excluded.secret_id, created_at = excluded.created_at, created_by = excluded.created_by')
            .run(row.id, kind, ref, t, actor.actor || '');
        auditRow(conn, { action: 'bind', secretId: row.id, secretName: row.name, actor: actor.actor, actorName: actor.actorName, ip: actor.ip, kind: kind, ref: ref, detail: { previousSecretId: (prev && prev.secret_id !== row.id) ? prev.secret_id : null } });
        conn.db.exec('COMMIT');
    } catch (e) {
        try { conn.db.exec('ROLLBACK'); } catch (e2) { }
        throw e;
    }
    return true;
}
function unbindSecret(datapath, secretId, kind, ref, actor) {
    const conn = open(datapath);
    actor = actor || {};
    const row = getSecretRow(conn, secretId);
    if (row == null) return false;
    const res = conn.db.prepare('DELETE FROM bindings WHERE secret_id = ? AND kind = ? AND ref = ?').run(row.id, String(kind), String(ref));
    if (res.changes > 0) {
        auditRow(conn, { action: 'unbind', secretId: row.id, secretName: row.name, actor: actor.actor, actorName: actor.actorName, ip: actor.ip, kind: kind, ref: ref, detail: { reason: actor.reason || 'unbound' } });
        return true;
    }
    return false;
}
// Replace all bindings of a secret with a single target (used by the editor).
function setSecretBinding(datapath, secretId, kind, ref, actor) {
    const conn = open(datapath);
    actor = actor || {};
    const row = getSecretRow(conn, secretId);
    if (row == null) throw new Error('Credential not found');
    const existing = conn.db.prepare('SELECT kind, ref FROM bindings WHERE secret_id = ?').all(row.id);
    try {
        conn.db.exec('BEGIN IMMEDIATE');
        for (const b of existing) {
            conn.db.prepare('DELETE FROM bindings WHERE secret_id = ? AND kind = ? AND ref = ?').run(row.id, b.kind, b.ref);
            auditRow(conn, { action: 'unbind', secretId: row.id, secretName: row.name, actor: actor.actor, actorName: actor.actorName, ip: actor.ip, kind: b.kind, ref: b.ref, detail: { reason: 'rebind' } });
        }
        if (kind != null) {
            normalizeKind(kind);
            if ((typeof ref !== 'string') || (ref === '')) throw new Error('Binding target is required');
            const prev = bindingRow(conn, kind, ref);
            conn.db.prepare('INSERT INTO bindings(secret_id, kind, ref, created_at, created_by) VALUES(?,?,?,?,?) ON CONFLICT(kind, ref) DO UPDATE SET secret_id = excluded.secret_id, created_at = excluded.created_at, created_by = excluded.created_by')
                .run(row.id, kind, ref, nowMs(), actor.actor || '');
            auditRow(conn, { action: 'bind', secretId: row.id, secretName: row.name, actor: actor.actor, actorName: actor.actorName, ip: actor.ip, kind: kind, ref: ref, detail: { previousSecretId: (prev && prev.secret_id !== row.id) ? prev.secret_id : null } });
        }
        conn.db.exec('COMMIT');
    } catch (e) {
        try { conn.db.exec('ROLLBACK'); } catch (e2) { }
        throw e;
    }
    return bindingsForSecret(datapath, row.id);
}
// Remove the binding for a target; returns the secret id it was attached to.
// When deleteOrphan is true and the secret has no remaining bindings it is deleted.
function unbindRef(datapath, kind, ref, actor, deleteOrphan) {
    const conn = open(datapath);
    actor = actor || {};
    const prev = bindingRow(conn, kind, ref);
    if (prev == null) return null;
    const secretId = prev.secret_id, secretName = prev.secret_name;
    try {
        conn.db.exec('BEGIN IMMEDIATE');
        conn.db.prepare('DELETE FROM bindings WHERE kind = ? AND ref = ?').run(String(kind), String(ref));
        auditRow(conn, { action: 'unbind', secretId: secretId, secretName: secretName, actor: actor.actor, actorName: actor.actorName, ip: actor.ip, kind: kind, ref: ref, detail: { reason: actor.reason || 'target-removed' } });
        if (deleteOrphan === true) {
            const remaining = conn.db.prepare('SELECT COUNT(*) AS n FROM bindings WHERE secret_id = ?').get(secretId);
            if ((remaining == null) || ((remaining.n || 0) === 0)) {
                conn.db.prepare('DELETE FROM secrets WHERE id = ?').run(secretId);
                auditRow(conn, { action: 'delete', secretId: secretId, secretName: secretName, actor: actor.actor, actorName: actor.actorName, ip: actor.ip, detail: { reason: 'orphaned-after-unbind' } });
            }
        }
        conn.db.exec('COMMIT');
    } catch (e) {
        try { conn.db.exec('ROLLBACK'); } catch (e2) { }
        throw e;
    }
    return secretId;
}

// ---------------------------------------------------------------------------
// Grants (use without seeing)
// ---------------------------------------------------------------------------
function listGrants(datapath, secretId) {
    const conn = open(datapath);
    return conn.db.prepare('SELECT principal, can_reveal, granted_by, granted_at FROM grants WHERE secret_id = ? ORDER BY principal').all(String(secretId)).map(function (g) {
        return { principal: g.principal, canReveal: g.can_reveal === 1, grantedBy: g.granted_by || '', grantedAt: g.granted_at };
    });
}
function setGrants(datapath, secretId, grants, actor) {
    const conn = open(datapath);
    actor = actor || {};
    const row = getSecretRow(conn, secretId);
    if (row == null) throw new Error('Credential not found');
    const clean = [];
    const seen = {};
    (Array.isArray(grants) ? grants : []).forEach(function (g) {
        let principal = null, canReveal = false;
        if (typeof g === 'string') principal = g;
        else if (isPlainObject(g)) { principal = g.principal; canReveal = g.canReveal === true; }
        principal = String(principal || '').trim();
        if (principal === '' || seen[principal]) return;
        seen[principal] = true;
        clean.push({ principal: principal, canReveal: canReveal });
    });
    try {
        conn.db.exec('BEGIN IMMEDIATE');
        conn.db.prepare('DELETE FROM grants WHERE secret_id = ?').run(row.id);
        const ins = conn.db.prepare('INSERT INTO grants(secret_id, principal, can_reveal, granted_by, granted_at) VALUES(?,?,?,?,?)');
        for (const g of clean) ins.run(row.id, g.principal, g.canReveal ? 1 : 0, actor.actor || '', nowMs());
        auditRow(conn, { action: 'grant', secretId: row.id, secretName: row.name, actor: actor.actor, actorName: actor.actorName, ip: actor.ip, detail: { principals: clean.map(function (g) { return g.principal; }) } });
        conn.db.exec('COMMIT');
    } catch (e) {
        try { conn.db.exec('ROLLBACK'); } catch (e2) { }
        throw e;
    }
    return listGrants(datapath, row.id);
}

function principalMatches(principal, ctx) {
    if ((principal == null) || (principal === '')) return false;
    const forms = [principal];
    // Tolerate escaped forms stored in MeshCentral links (e.g. %24, %40 etc.).
    if (principal.indexOf('%') >= 0) {
        try { forms.push(decodeURIComponent(principal)); } catch (e) { }
        forms.push(principal.split('%25').join('%').split('%2E').join('.').split('%24').join('$').split('%2C').join(','));
    }
    if (ctx.actor != null) {
        for (const f of forms) {
            if (f === ctx.actor) return true;
            if (f === ('user/' + ctx.actor)) return true;
            if (('user/' + f) === ctx.actor) return true;
        }
    }
    const groups = Array.isArray(ctx.groups) ? ctx.groups : [];
    for (const g of groups) {
        if (g == null) continue;
        for (const f of forms) {
            if (f === g) return true;
            if (f === ('ugrp/' + g)) return true;
            if (('ugrp/' + f) === g) return true;
        }
    }
    return false;
}

function canUse(conn, secretRow, ctx) {
    ctx = ctx || {};
    if (ctx.admin === true) return true;
    const rows = conn.db.prepare('SELECT principal FROM grants WHERE secret_id = ?').all(secretRow.id);
    if (rows.length === 0) return true; // no grants -> rely on the device/app ACL
    for (const r of rows) { if (principalMatches(r.principal, ctx)) return true; }
    return false;
}

// ---------------------------------------------------------------------------
// Use (decrypt for server-side injection) — never returns to the browser.
// ---------------------------------------------------------------------------
function resolveRow(conn, row, ctx, kind, ref) {
    ctx = ctx || {};
    if (!canUse(conn, row, ctx)) {
        auditRow(conn, { action: 'use-denied', secretId: row.id, secretName: row.name, actor: ctx.actor, actorName: ctx.actorName, kind: kind, ref: ref, ip: ctx.ip, detail: { reason: ctx.reason || 'no-grant' } });
        return null;
    }
    let payload;
    try { payload = decryptPayload(conn, row); } catch (e) {
        auditRow(conn, { action: 'decrypt_fail', secretId: row.id, secretName: row.name, actor: ctx.actor, actorName: ctx.actorName, kind: kind, ref: ref, ip: ctx.ip, detail: { reason: ctx.reason || 'use' } });
        return null;
    }
    const t = nowMs();
    const shouldAudit = (ctx.audit !== false);
    const shouldTouch = (ctx.touch !== false);
    if (shouldTouch) {
        conn.db.prepare('UPDATE secrets SET last_used_at = ?, last_used_by = ?, use_count = use_count + 1 WHERE id = ?').run(t, ctx.actor || '', row.id);
    }
    if (shouldAudit) {
        auditRow(conn, { action: 'use', secretId: row.id, secretName: row.name, actor: ctx.actor, actorName: ctx.actorName, kind: kind, ref: ref, ip: ctx.ip, detail: { reason: ctx.reason || 'session' } });
    }
    return {
        secretId: row.id,
        name: row.name,
        type: row.type,
        username: row.username || '',
        domain: row.domain || '',
        password: payload.password,
        privateKey: payload.privateKey,
        privateKeyPass: payload.privateKeyPass
    };
}

// Resolve the credential bound to (kind, ref) for server-side injection.
function resolveForRef(datapath, kind, ref, ctx) {
    if (DatabaseSync == null) return null;
    const conn = open(datapath);
    const b = bindingRow(conn, kind, ref);
    if (b == null) return null;
    const row = getSecretRow(conn, b.secret_id);
    if (row == null) return null;
    return resolveRow(conn, row, ctx, kind, ref);
}

function resolveForSecret(datapath, secretId, ctx) {
    const conn = open(datapath);
    const row = getSecretRow(conn, secretId);
    if (row == null) return null;
    return resolveRow(conn, row, ctx, null, null);
}

// ---------------------------------------------------------------------------
// Device credential helpers (write side — never stores plaintext in meshcentral.db)
// ---------------------------------------------------------------------------
function isAdminUser(user) {
    return (user != null) && (user.siteadmin != null) && (Number(user.siteadmin) === 0xFFFFFFFF);
}

function setDeviceCredential(datapath, kind, ref, cred, ctx) {
    const conn = open(datapath);
    cred = cred || {};
    ctx = ctx || {};
    normalizeKind(kind);
    if ((typeof ref !== 'string') || (ref === '')) throw new Error('Device reference is required');
    const username = asString(cred.username, 256);
    const domain = asString(cred.domain, 128);
    const fields = {};
    if (cred.password !== undefined) fields.password = cred.password;
    if (cred.privateKey !== undefined) fields.privateKey = cred.privateKey;
    if (cred.privateKeyPass !== undefined) fields.privateKeyPass = cred.privateKeyPass;
    if ((fields.password == null || fields.password === '') && (fields.privateKey == null || fields.privateKey === '') && !hasSecretMaterial(fields)) {
        throw new Error('Credential secret is required');
    }
    const existing = bindingRow(conn, kind, ref);
    if (existing != null) {
        updateSecret(datapath, existing.secret_id, {
            username: username, domain: domain,
            password: fields.password, privateKey: fields.privateKey, privateKeyPass: fields.privateKeyPass
        }, { actor: ctx.actor, actorName: ctx.actorName, ip: ctx.ip, reason: ctx.reason || 'device-credential-updated' });
        return { secretId: existing.secret_id, created: false };
    }
    const type = ((fields.privateKey != null) && (String(fields.privateKey) !== '')) ? 'ssh_key' : 'password';
    const label = (typeof ctx.label === 'string' && ctx.label.trim() !== '') ? ctx.label.trim() : (ref + ' — ' + (KIND_LABELS[kind] || kind));
    const sec = createSecret(datapath, {
        name: label, type: type, username: username, domain: domain,
        password: fields.password, privateKey: fields.privateKey, privateKeyPass: fields.privateKeyPass,
        meta: { bindingKind: kind, bindingRef: ref }
    }, { actor: ctx.actor, actorName: ctx.actorName, ip: ctx.ip });
    bindSecret(datapath, sec.id, kind, ref, { actor: ctx.actor, actorName: ctx.actorName, ip: ctx.ip });
    return { secretId: sec.id, created: true };
}

function clearDeviceCredential(datapath, kind, ref, actor) {
    return unbindRef(datapath, kind, ref, actor || {}, true);
}

// ---------------------------------------------------------------------------
// Audit / stats / key rotation
// ---------------------------------------------------------------------------
function auditList(datapath, opts) {
    const conn = open(datapath);
    opts = opts || {};
    let limit = parseInt(opts.limit, 10);
    if (isNaN(limit) || limit < 1) limit = 100;
    if (limit > 1000) limit = 1000;
    const where = [], params = [];
    if (opts.secretId) { where.push('secret_id = ?'); params.push(String(opts.secretId)); }
    if (opts.action) { where.push('action = ?'); params.push(String(opts.action)); }
    if (opts.actor) { where.push('actor = ?'); params.push(String(opts.actor)); }
    if (opts.since) { where.push('ts >= ?'); params.push(Number(opts.since)); }
    const sql = 'SELECT * FROM audit' + (where.length ? (' WHERE ' + where.join(' AND ')) : '') + ' ORDER BY id DESC LIMIT ?';
    params.push(limit);
    return conn.db.prepare(sql).all(...params).map(function (r) {
        let detail = null;
        try { detail = r.detail ? JSON.parse(r.detail) : null; } catch (e) { detail = r.detail || null; }
        return { id: r.id, ts: r.ts, action: r.action, secretId: r.secret_id, secretName: r.secret_name || '', actor: r.actor || '', actorName: r.actor_name || '', kind: r.kind || '', ref: r.ref || '', ip: r.ip || '', detail: detail };
    });
}

function countRows(conn, table) {
    const r = conn.db.prepare('SELECT COUNT(*) AS n FROM ' + table).get();
    return (r == null) ? 0 : (r.n || 0);
}

function stats(datapath) {
    const conn = open(datapath);
    const bound = conn.db.prepare('SELECT COUNT(DISTINCT secret_id) AS n FROM bindings').get();
    const used = conn.db.prepare('SELECT COUNT(*) AS n FROM secrets WHERE last_used_at IS NOT NULL').get();
    const stale = conn.db.prepare('SELECT COUNT(*) AS n FROM secrets WHERE COALESCE(last_used_at, 0) < ? AND COALESCE(last_rotated_at, created_at) < ?').get(nowMs() - (90 * 86400000), nowMs() - (90 * 86400000));
    return {
        secrets: countRows(conn, 'secrets'),
        boundSecrets: (bound == null) ? 0 : (bound.n || 0),
        bindings: countRows(conn, 'bindings'),
        grants: countRows(conn, 'grants'),
        auditEntries: countRows(conn, 'audit'),
        usedSecrets: (used == null) ? 0 : (used.n || 0),
        staleSecrets: (stale == null) ? 0 : (stale.n || 0),
        schemaVersion: metaGet(conn.db, 'schema_version') || '1',
        kekCreatedAt: Number(metaGet(conn.db, 'kek_created_at') || 0) || null,
        dekCreatedAt: Number(metaGet(conn.db, 'dek_created_at') || 0) || null,
        dekRotatedAt: Number(metaGet(conn.db, 'dek_rotated_at') || 0) || null,
        keySource: conn.keySource,
        keyFile: statKeyFile(keyFile(datapath))
    };
}

// Rotate the DEK: re-encrypt every secret with a fresh data key (atomic).
function rotateDek(datapath, actor, actorName) {
    const conn = open(datapath);
    const oldDek = conn.dek;
    const newDek = crypto.randomBytes(32);
    const rows = conn.db.prepare('SELECT * FROM secrets').all();
    const updates = [];
    for (const r of rows) {
        const p = decryptPayload(conn, r); // throws if any row cannot be decrypted -> abort before writing
        const enc = encryptPayload({ dek: newDek }, r.id, { p: p.password, k: p.privateKey, kp: p.privateKeyPass });
        updates.push({ id: r.id, enc: enc });
    }
    const wrapped = wrapDek(conn.kek, newDek);
    try {
        conn.db.exec('BEGIN IMMEDIATE');
        const upd = conn.db.prepare('UPDATE secrets SET iv = ?, tag = ?, ciphertext = ? WHERE id = ?');
        for (const u of updates) upd.run(u.enc.iv, u.enc.tag, u.enc.ct, u.id);
        metaSet(conn.db, 'dek_wrapped', JSON.stringify(wrapped));
        const t = nowMs();
        metaSet(conn.db, 'dek_created_at', String(t));
        metaSet(conn.db, 'dek_rotated_at', String(t));
        auditRow(conn, { action: 'rekey-dek', actor: actor || '', actorName: actorName || '', detail: { secrets: rows.length } });
        conn.db.exec('COMMIT');
    } catch (e) {
        try { conn.db.exec('ROLLBACK'); } catch (e2) { }
        throw e;
    }
    conn.dek = newDek;
    return { secrets: rows.length, rotatedAt: nowMs() };
}

// Replace the KEK (master key): re-wrap the DEK and write the new key file.
function rekeyMaster(datapath, newKek, actor, actorName) {
    if (!Buffer.isBuffer(newKek) || (newKek.length !== 32)) throw new Error('New master key must be 32 bytes');
    const conn = open(datapath);
    const wrapped = wrapDek(newKek, conn.dek);
    try {
        conn.db.exec('BEGIN IMMEDIATE');
        metaSet(conn.db, 'dek_wrapped', JSON.stringify(wrapped));
        metaSet(conn.db, 'kek_updated_at', String(nowMs()));
        auditRow(conn, { action: 'rekey-kek', actor: actor || '', actorName: actorName || '', detail: {} });
        conn.db.exec('COMMIT');
    } catch (e) {
        try { conn.db.exec('ROLLBACK'); } catch (e2) { }
        throw e;
    }
    const kf = keyFile(datapath);
    writeKeyFile(kf, newKek);
    conn.kek = newKek;
    return { keyPath: kf, updatedAt: nowMs() };
}

// Metadata helper for callers that need to map ids to names.
function nameForUser(users, id) {
    const u = users ? users[id] : null;
    return (u != null && u.name) ? u.name : String(id || '');
}

module.exports = {
    init: init,
    open: open,
    close: close,
    dbFile: dbFile,
    keyFile: keyFile,
    KINDS: KINDS,
    SECRET_TYPES: SECRET_TYPES,
    KIND_LABELS: KIND_LABELS,
    listSecrets: listSecrets,
    getSecretMeta: getSecretMeta,
    createSecret: createSecret,
    updateSecret: updateSecret,
    deleteSecret: deleteSecret,
    revealSecret: revealSecret,
    getSecretValue: getSecretValue,
    markRotated: markRotated,
    secretFingerprint: secretFingerprint,
    bindSecret: bindSecret,
    unbindSecret: unbindSecret,
    setSecretBinding: setSecretBinding,
    unbindRef: unbindRef,
    bindingFor: bindingFor,
    bindingsForSecret: bindingsForSecret,
    listGrants: listGrants,
    setGrants: setGrants,
    canUse: canUse,
    resolveForRef: resolveForRef,
    resolveForSecret: resolveForSecret,
    setDeviceCredential: setDeviceCredential,
    clearDeviceCredential: clearDeviceCredential,
    isAdminUser: isAdminUser,
    auditList: auditList,
    writeAudit: writeAudit,
    stats: stats,
    rotateDek: rotateDek,
    rekeyMaster: rekeyMaster,
    nameForUser: nameForUser,
    _internals: { encryptGcm: encryptGcm, decryptGcm: decryptGcm, wrapDek: wrapDek, unwrapDek: unwrapDek, secretAad: secretAad }
};
