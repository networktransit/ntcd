#!/usr/bin/env node
// Encrypt legacy MeshCentral DB backups that still contain plaintext device
// credentials. Key = HMAC-SHA256(vault master key, "ntcd-backup-encryption:v1").
// Each file <name> becomes <name>.enc (AES-256-GCM, JSON envelope, mode 600)
// after a verified decrypt round-trip; the plaintext original is then deleted.
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const datapath = '/opt/meshcentral/meshcentral-data';
const backupDirs = [datapath, '/opt/meshcentral/meshcentral-backups'];
const apply = process.argv.indexOf('--apply') >= 0;
if (process.argv[2] === '--decrypt') {
    // node nt-protect-backups.js --decrypt <file.enc> <output-file>
    const env = JSON.parse(fs.readFileSync(process.argv[3], 'utf8'));
    const kf = path.join(datapath, 'nt-vault.key');
    const kek = Buffer.from(JSON.parse(fs.readFileSync(kf, 'utf8')).key, 'base64');
    const key = crypto.createHmac('sha256', kek).update('ntcd-backup-encryption:v1').digest();
    const d = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(env.iv, 'base64'));
    d.setAuthTag(Buffer.from(env.tag, 'base64'));
    const out = Buffer.concat([d.update(Buffer.from(env.data, 'base64')), d.final()]);
    if (crypto.createHash('sha256').update(out).digest('hex') !== env.sha256) { console.error('integrity check failed'); process.exit(1); }
    fs.writeFileSync(process.argv[4], out);
    console.log('decrypted ' + process.argv[3] + ' -> ' + process.argv[4] + ' (' + out.length + ' bytes)');
    process.exit(0);
}

function loadKey() {
    const kf = path.join(datapath, 'nt-vault.key');
    const j = JSON.parse(fs.readFileSync(kf, 'utf8'));
    const kek = Buffer.from(j.key, 'base64');
    return crypto.createHmac('sha256', kek).update('ntcd-backup-encryption:v1').digest();
}
const KEY = loadKey();
function encryptBuf(buf) {
    const iv = crypto.randomBytes(12);
    const c = crypto.createCipheriv('aes-256-gcm', KEY, iv);
    const ct = Buffer.concat([c.update(buf), c.final()]);
    return { iv: iv.toString('base64'), tag: c.getAuthTag().toString('base64'), data: ct.toString('base64') };
}
function decryptBuf(env) {
    const d = crypto.createDecipheriv('aes-256-gcm', KEY, Buffer.from(env.iv, 'base64'));
    d.setAuthTag(Buffer.from(env.tag, 'base64'));
    return Buffer.concat([d.update(Buffer.from(env.data, 'base64')), d.final()]);
}
function hasPlaintextCreds(file) {
    try {
        const t = fs.readFileSync(file, 'utf8');
        return /"(rdp|ssh|rootcred)"\s*:\s*\{/.test(t);
    } catch (e) { return false; }
}
function protect(file, reason) {
    if (!fs.existsSync(file)) return;
    const buf = fs.readFileSync(file);
    const env = { format: 'ntcd-backup-enc-v1', alg: 'aes-256-gcm', name: path.basename(file), created: new Date().toISOString(), size: buf.length, sha256: crypto.createHash('sha256').update(buf).digest('hex'), iv: encryptBuf(buf).iv, tag: null, data: null };
    const enc = encryptBuf(buf);
    env.iv = enc.iv; env.tag = enc.tag; env.data = enc.data;
    const rt = decryptBuf(env);
    if (crypto.createHash('sha256').update(rt).digest('hex') !== env.sha256) { console.log('ROUNDTRIP FAILED ' + file); process.exitCode = 1; return; }
    const out = file + '.enc';
    if (apply) {
        fs.writeFileSync(out, JSON.stringify(env), { mode: 0o600 });
        fs.chmodSync(out, 0o600);
        fs.unlinkSync(file);
    }
    console.log((apply ? 'encrypted ' : 'WOULD encrypt ') + file + ' (' + buf.length + ' bytes, ' + reason + ') -> ' + path.basename(out));
}

// 1) data-dir backups containing plaintext credentials
const dataFiles = fs.readdirSync(datapath).filter(function (f) { return /^meshcentral\.db\..*/.test(f) && !/\.enc$/.test(f) && f !== 'meshcentral.db'; });
for (const f of dataFiles) {
    const p = path.join(datapath, f);
    if (!fs.statSync(p).isFile()) continue;
    if (hasPlaintextCreds(p)) protect(p, 'plaintext credentials');
}
// 2) MeshCentral auto-backup zips created before the Phase 1 migration (<= 2026-12-27)
const bdir = '/opt/meshcentral/meshcentral-backups';
if (fs.existsSync(bdir)) {
    fs.readdirSync(bdir).filter(function (f) { return /^meshcentral-autobackup-(\d{4}-\d{2}-\d{2})-\d{2}-\d{2}\.zip$/.test(f); }).forEach(function (f) {
        const m = /^meshcentral-autobackup-(\d{4}-\d{2}-\d{2})/.exec(f);
        if (m[1] <= '2026-12-27') protect(path.join(bdir, f), 'pre-vault auto-backup zip');
    });
}
if (!apply) console.log('Dry run only. Re-run with --apply to encrypt + remove plaintext originals.');
