#!/usr/bin/env node
// NTCD Credential Vault CLI.
//
// Usage:
//   node ntvault-cli.js migrate [--apply] [--datapath=DIR] [--db=FILE] [--no-strip]
//       Dry-run by default: prints what would be migrated from meshcentral.db.
//       --apply requires meshcentral.service to be stopped: moves RDP/SSH/root
//       credentials into the encrypted vault, binds them to their devices, and
//       strips the plaintext credential fields from meshcentral.db (with backup).
//   node ntvault-cli.js stats [--datapath=DIR]
//   node ntvault-cli.js audit [--limit=N] [--datapath=DIR]
//   node ntvault-cli.js rekey-dek [--datapath=DIR]
//       Rotate the data encryption key (re-encrypts all secrets). Stop the
//       service first so the running server does not keep the old key cached.
//   node ntvault-cli.js rekey-master [--datapath=DIR] [--new-key=BASE64]
//       Replace the master (KEK) key file and re-wrap the DEK. Stop the service
//       first. Prints the new key fingerprint (not the key) unless --new-key.
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const args = process.argv.slice(2);
const cmd = args[0] || 'help';
function flag(name) { return args.indexOf('--' + name) >= 0; }
function opt(name, def) {
    const pre = '--' + name + '=';
    for (let i = 0; i < args.length; i++) { if (args[i].indexOf(pre) === 0) return args[i].substring(pre.length); }
    const i = args.indexOf('--' + name);
    if ((i >= 0) && (i + 1 < args.length) && (args[i + 1].indexOf('--') !== 0)) return args[i + 1];
    return def;
}

const datapath = path.resolve(opt('datapath', path.resolve(__dirname, '..', '..', 'meshcentral-data')));
process.env.NT_DATAPATH = datapath;
const ntv = require('./ntvault.js');

function fmtTime(ms) { if (!ms) return '-'; try { return new Date(ms).toISOString().replace('T', ' ').substring(0, 19); } catch (e) { return String(ms); } }
function fingerprint(keyBuf) { return crypto.createHash('sha256').update(keyBuf).digest('hex').substring(0, 16); }

// ---------------------------------------------------------------------------
// migrate
// ---------------------------------------------------------------------------
function domainIdOfNode(nodeId) {
    const parts = String(nodeId || '').split('/');
    return (parts.length >= 3) ? parts[1] : '';
}
function escapeFieldName(name) {
    if (name.indexOf(',') === -1 && name.indexOf('%') === -1 && name.indexOf('.') === -1 && name.indexOf('$') === -1) return name;
    if (name.indexOf('%2E') !== -1 || name.indexOf('%2C') !== -1 || name.indexOf('%24') !== -1) return name;
    return name.split('%').join('%25').split('.').join('%2E').split('$').join('%24').split(',').join('%2C');
}
function pickCredMap(map, nodeId) {
    if ((map == null) || (typeof map !== 'object') || Array.isArray(map)) return { cred: null, warning: null };
    const domainId = domainIdOfNode(nodeId);
    const adminId = 'user/' + domainId + '/admin';
    const adminEsc = escapeFieldName(adminId);
    const order = [];
    const seen = {};
    function add(key) {
        if (seen[key] || (map[key] == null) || (typeof map[key] !== 'object')) return;
        seen[key] = true; order.push(key);
    }
    add(adminId); add(adminEsc);
    for (const k in map) {
        if ((k.indexOf('user/') === 0) || (k.indexOf('user%2F') === 0)) add(k);
    }
    let warning = null;
    let picked = null, pickedKey = null;
    for (const k of order) {
        const v = map[k];
        if (v == null || typeof v !== 'object') continue;
        if ((typeof v.p === 'string' && v.p !== '') || (typeof v.k === 'string' && v.k !== '') || (typeof v.u === 'string' && v.u !== '')) {
            picked = v; pickedKey = k; break;
        }
    }
    if (picked == null) {
        // Legacy flat node.rdp / node.ssh object: { u, p, d, k, kp }.
        if ((typeof map.u === 'string') || (typeof map.p === 'string') || (typeof map.k === 'string')) {
            picked = map; pickedKey = '(legacy-flat)';
        }
    }
    if (picked != null) {
        const distinct = new Set();
        for (const k in map) {
            const v = map[k];
            if ((k !== pickedKey) && v && (typeof v === 'object') && ((typeof v.p === 'string' && v.p !== '') || (typeof v.k === 'string' && v.k !== ''))) {
                distinct.add([v.u || '', v.p || '', v.d || '', v.k || '', v.kp || ''].join('\u0000'));
            }
        }
        if (distinct.size > 0) warning = 'multiple distinct credentials found; migrating admin entry [' + pickedKey + '] and discarding ' + distinct.size + ' other unique credential(s)';
    }
    return { cred: picked, warning: warning, key: pickedKey };
}

function buildPlan(dbPath) {
    const rawText = fs.readFileSync(dbPath, 'utf8');
    const lines = rawText.split(/\r?\n/);
    const plan = [];
    let totalNodes = 0, stripped = 0;
    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        if (line.trim() === '') continue;
        let rec;
        try { rec = JSON.parse(line); } catch (e) { continue; }
        if ((rec == null) || (rec.type !== 'node')) continue;
        totalNodes++;
        const nodeId = rec._id, nodeName = rec.name || nodeId;
        let nodeHasLegacy = false;

        if (rec.rdp != null) {
            nodeHasLegacy = true;
            const p = pickCredMap(rec.rdp, nodeId);
            if (p.cred != null) {
                plan.push({ kind: 'node_rdp', ref: nodeId, nodeName: nodeName, label: nodeName + ' — RDP',
                    cred: { username: p.cred.u || '', password: p.cred.p || '', domain: p.cred.d || '' }, warning: p.warning });
            }
        }
        if (rec.ssh != null) {
            nodeHasLegacy = true;
            const p = pickCredMap(rec.ssh, nodeId);
            if (p.cred != null) {
                plan.push({ kind: 'node_ssh', ref: nodeId, nodeName: nodeName, label: nodeName + ' — SSH',
                    cred: { username: p.cred.u || '', password: p.cred.p || '', privateKey: p.cred.k || '', privateKeyPass: p.cred.kp || '' }, warning: p.warning });
            }
        }
        if (rec.rootcred != null) {
            nodeHasLegacy = true;
            const rc = rec.rootcred;
            if ((rc != null) && (typeof rc === 'object') && ((rc.p != null && rc.p !== '') || (rc.k != null && rc.k !== ''))) {
                plan.push({ kind: 'node_root', ref: nodeId, nodeName: nodeName, label: nodeName + ' — Root',
                    cred: { username: rc.u || 'root', password: rc.p || '', privateKey: rc.k || '', privateKeyPass: rc.kp || '' }, warning: null });
            } else {
                plan.push({ kind: 'node_root', ref: nodeId, nodeName: nodeName, skip: 'empty rootcred (no secret material)', warning: null });
            }
        }
        if (nodeHasLegacy) {
            stripped++;
            plan.push({ stripLineIndex: i });
        }
    }
    return { rawText: rawText, lines: lines, plan: plan, totalNodes: totalNodes, strippedNodes: stripped };
}

function cmdMigrate() {
    const apply = flag('apply');
    const noStrip = flag('no-strip');
    const dbPath = path.resolve(opt('db', path.join(datapath, 'meshcentral.db')));
    if (!fs.existsSync(dbPath)) { console.error('Database not found: ' + dbPath); process.exit(2); }
    console.log('NTCD vault migration ' + (apply ? '[APPLY]' : '[DRY-RUN - no changes written]'));
    console.log('  datapath: ' + datapath);
    console.log('  database: ' + dbPath);
    console.log('  vault   : ' + path.join(datapath, 'nt-vault.db'));
    const built = buildPlan(dbPath);
    const creds = built.plan.filter(function (p) { return p.kind != null && p.skip == null; });
    const skips = built.plan.filter(function (p) { return p.skip != null; });
    console.log('  nodes: ' + built.totalNodes + ', nodes with legacy credential fields: ' + built.strippedNodes);
    console.log('');
    for (const c of creds) {
        console.log('  ' + (apply ? 'MIGRATE' : 'WOULD MIGRATE') + ' ' + c.kind.padEnd(9) + '  ' + c.nodeName + '  [' + c.ref + ']');
        console.log('      username=' + (c.cred.username || '(none)') + (c.cred.domain ? (' domain=' + c.cred.domain) : '') + ', material=' + (c.cred.privateKey ? 'ssh-key' : (c.cred.password ? 'password(len ' + String(c.cred.password).length + ')' : 'none')));
        if (c.warning) console.log('      WARNING: ' + c.warning);
    }
    for (const s of skips) console.log('  SKIP ' + s.kind + ' ' + s.nodeName + ': ' + s.skip);
    console.log('');
    console.log('  total credentials to migrate: ' + creds.length + ', skipped: ' + skips.length);

    if (!apply) {
        console.log('');
        console.log('Dry-run only. Stop meshcentral.service and re-run with --apply to migrate.');
        return;
    }

    // Refuse to modify the DB while the service could still rewrite it.
    // Detect the real MeshCentral node process (argv[0] is node and an argument
    // is the meshcentral package entry), so shells/editors merely mentioning
    // the path are ignored.
    if (!flag('ignore-running')) {
        try {
            const procFiles = fs.readdirSync('/proc').filter(function (n) { return /^\d+$/.test(n); });
            for (const pid of procFiles) {
                if (pid === String(process.pid)) continue;
                try {
                    const argv = fs.readFileSync('/proc/' + pid + '/cmdline', 'utf8').split('\0').filter(Boolean);
                    if (argv.length === 0) continue;
                    if (!/^node/.test(path.basename(argv[0]))) continue;
                    const joined = argv.join(' ');
                    if (/ntvault-cli/.test(joined)) continue;
                    const isMesh = argv.slice(1).some(function (a) {
                        return (a === '.') || (a === '/') || a.endsWith('/meshcentral') || a.endsWith('/meshcentral.js') || a.includes('/node_modules/meshcentral') || /(^|\/)meshcentral(\.js)?$/.test(a);
                    });
                    if (isMesh) {
                        console.error('Refusing to apply: meshcentral is running (pid ' + pid + ': ' + joined.trim() + '). Stop meshcentral.service first.');
                        process.exit(3);
                    }
                } catch (e) { }
            }
        } catch (e) { /* non-Linux or /proc unavailable: skip check */ }
    }

    const ts = new Date().toISOString().replace(/[-:T]/g, '').substring(0, 14);
    const backupPath = dbPath + '.bak-vault-' + ts;
    const dbMode = fs.statSync(dbPath).mode & 0o777;
    fs.copyFileSync(dbPath, backupPath);
    try { fs.chmodSync(backupPath, dbMode); } catch (e) { }
    console.log('  backup: ' + backupPath);

    const actor = { actor: 'system:ntvault-migrate', actorName: 'ntvault-migrate', ip: '' };
    let migrated = 0, failed = 0;
    ntv.init(datapath);
    const stripIndexes = new Set();
    for (const c of creds) {
        try {
            const r = ntv.setDeviceCredential(datapath, c.kind, c.ref, c.cred, Object.assign({ label: c.label, reason: 'migration' }, actor));
            console.log('  ' + (r.created ? 'created ' : 'updated ') + c.kind + ' ' + c.nodeName + ' -> ' + r.secretId);
            migrated++;
        } catch (e) {
            failed++;
            console.error('  FAILED ' + c.kind + ' ' + c.nodeName + ': ' + (e && e.message));
        }
    }
    if (failed > 0) {
        console.error('Migration aborted: ' + failed + ' credential(s) failed; meshcentral.db was NOT modified. Vault may contain partial entries (re-running is safe).');
        process.exit(4);
    }
    for (const p of built.plan) { if (p.stripLineIndex != null) stripIndexes.add(p.stripLineIndex); }
    if (!noStrip && stripIndexes.size > 0) {
        const outLines = [];
        for (let i = 0; i < built.lines.length; i++) {
            const line = built.lines[i];
            if (line.trim() === '') continue;
            if (!stripIndexes.has(i)) { outLines.push(line); continue; }
            let rec = JSON.parse(line);
            delete rec.rdp; delete rec.ssh; delete rec.rootcred;
            outLines.push(JSON.stringify(rec));
        }
        const newText = outLines.join('\n') + '\n';
        const tmpPath = dbPath + '.vault-new-' + process.pid;
        fs.writeFileSync(tmpPath, newText, { mode: dbMode });
        try { fs.chmodSync(tmpPath, dbMode); } catch (e) { }
        fs.renameSync(tmpPath, dbPath);
        console.log('  stripped credential fields from ' + stripIndexes.size + ' node record(s) in ' + dbPath);
    } else if (noStrip) {
        console.log('  --no-strip: legacy credential fields left in ' + dbPath + ' (legacy fallback still active)');
    }
    console.log('');
    console.log('Migration complete: ' + migrated + ' credential(s) in the vault.');
}

// ---------------------------------------------------------------------------
// stats / audit / rekey
// ---------------------------------------------------------------------------
function cmdStats() {
    ntv.init(datapath);
    console.log('datapath: ' + datapath);
    console.log('vault   : ' + ntv.dbFile(datapath));
    console.log(JSON.stringify(ntv.stats(datapath), null, 2));
}

function cmdAudit() {
    ntv.init(datapath);
    const limit = parseInt(opt('limit', '50'), 10) || 50;
    const rows = ntv.auditList(datapath, { limit: limit });
    for (const r of rows) {
        console.log(fmtTime(r.ts) + '  ' + String(r.action).padEnd(11) + '  actor=' + (r.actorName || r.actor || '-') + '  secret=' + (r.secretName || r.secretId || '-') + ((r.kind || r.ref) ? ('  ' + (r.kind || '') + (r.ref ? (' ' + r.ref) : '')) : '') + (r.detail ? ('  ' + JSON.stringify(r.detail)) : ''));
    }
}

function cmdRekeyDek() {
    ntv.init(datapath);
    const r = ntv.rotateDek(datapath, 'system:ntvault-cli', 'ntvault-cli');
    console.log('DEK rotated. Re-encrypted ' + r.secrets + ' secret(s) at ' + fmtTime(r.rotatedAt) + '. Restart meshcentral.service if it is running.');
}

function cmdRekeyMaster() {
    ntv.init(datapath);
    let newKey;
    const given = opt('new-key', null);
    if (given != null) {
        newKey = Buffer.from(given, 'base64');
        if (newKey.length !== 32) { console.error('--new-key must be 32 bytes base64-encoded.'); process.exit(2); }
    } else {
        newKey = crypto.randomBytes(32);
    }
    const r = ntv.rekeyMaster(datapath, newKey, 'system:ntvault-cli', 'ntvault-cli');
    console.log('Master key replaced at ' + r.keyPath + ' (fingerprint ' + fingerprint(newKey) + '). The DEK was re-wrapped; secrets were not re-encrypted. Restart meshcentral.service if it is running.');
}

// ---------------------------------------------------------------------------
// Phase 2: rotation policy / rotate / discovery / health
// ---------------------------------------------------------------------------
function nodeMapForCli() {
    const dbFile = path.resolve(opt('db', path.join(datapath, 'meshcentral.db')));
    return require('./ntrotation.js').loadNodeMapFromDbFile(dbFile);
}
function yesNo(v) { return (v === true) || (v === 'on') || (v === 'true') || (v === '1'); }
function shortTime(ms) { if (!ms) return '-'; try { return new Date(Number(ms)).toISOString().replace('T', ' ').substring(0, 16); } catch (e) { return String(ms); } }

function cmdPolicy() {
    const ntr = require('./ntrotation.js');
    if (args[1] === 'set') {
        const patch = {};
        if (opt('max-age', null) != null) patch.maxAgeDays = parseInt(opt('max-age'), 10);
        if (opt('after-use', null) != null) patch.rotateAfterUse = yesNo(opt('after-use'));
        if (opt('enabled', null) != null) patch.enabled = yesNo(opt('enabled'));
        if (opt('discovery-hours', null) != null) patch.discoveryIntervalHours = parseInt(opt('discovery-hours'), 10);
        const r = ntr.setGlobalRule(datapath, patch, { actor: 'system:ntvault-cli', actorName: 'ntvault-cli' });
        console.log(JSON.stringify(r, null, 2));
        return;
    }
    const g = ntr.getGlobalRule(datapath);
    console.log('Global rotation policy:');
    console.log('  scheduled rotation : ' + (g.enabled ? 'enabled' : 'DISABLED') + ', max age ' + g.maxAgeDays + ' days' + (g.maxAgeDays === 0 ? ' (scheduled rotation off)' : ''));
    console.log('  rotate after use   : ' + (g.rotateAfterUse ? 'on' : 'off'));
    console.log('  discovery interval : ' + (g.discoveryIntervalHours > 0 ? (g.discoveryIntervalHours + ' hours') : 'disabled'));
    console.log('');
    console.log('Credentials:');
    ntv.listSecrets(datapath).forEach(function (s) {
        const r = ntr.effectiveRule(datapath, s, g);
        const ov = r.override;
        const ovTxt = ((ov.maxAgeDays != null) || (ov.rotateAfterUse != null)) ? (' [override: maxAge=' + (ov.maxAgeDays == null ? 'inherit' : ov.maxAgeDays) + ', afterUse=' + (ov.rotateAfterUse == null ? 'inherit' : (ov.rotateAfterUse ? 'on' : 'off')) + ']') : '';
        console.log('  ' + s.name + '  [' + s.type + ']' + (r.manualOnly ? ' (manual)' : '') + ovTxt);
        console.log('    last rotated ' + shortTime(r.lastRotatedAt) + ' (' + r.ageDays + 'd ago), effective max age ' + r.maxAgeDays + 'd (' + r.maxAgeSource + '), after-use ' + (r.rotateAfterUse ? 'on' : 'off') + ', ' + (r.scheduled ? (r.due ? 'DUE' : ('next due ' + shortTime(r.nextDueAt))) : 'not scheduled'));
    });
}

var CLI_ASYNC = false;
function cmdRotate() {
    CLI_ASYNC = true;
    const ntr = require('./ntrotation.js');
    const id = opt('id', null);
    const dryRun = flag('dry-run');
    if (id == null) { console.error('rotate requires --id=<secret id> (use "policy" or the UI to list ids)'); process.exit(2); }
    const nodeMap = nodeMapForCli();
    ntr.rotateSecret(datapath, id, { trigger: 'cli', actor: 'system:ntvault-cli', actorName: 'ntvault-cli', dryRun: dryRun, nodeMap: nodeMap }, function (err, res) {
        if (err) { console.error('ERROR: ' + ((err && err.message) || err)); process.exit(1); }
        console.log(JSON.stringify(res, null, 2));
        if ((res.status === 'failed') || (res.status === 'rollback-failed')) process.exit(1);
    });
}

function cmdRotateDue() {
    CLI_ASYNC = true;
    const ntr = require('./ntrotation.js');
    const dryRun = flag('dry-run');
    const nodeMap = nodeMapForCli();
    const due = ntr.dueSecrets(datapath);
    if (due.length === 0) { console.log('No credentials are due for rotation.'); return; }
    let idx = 0, failed = 0;
    (function next() {
        if (idx >= due.length) { console.log('Done: ' + due.length + ' due, ' + failed + ' failed.'); process.exit(failed > 0 ? 1 : 0); }
        const item = due[idx++];
        const node = (item.binding && nodeMap[item.binding.ref]) ? nodeMap[item.binding.ref] : null;
        ntr.rotateSecret(datapath, item.secretId, { trigger: 'cli', actor: 'system:ntvault-cli', actorName: 'ntvault-cli', dryRun: dryRun, node: node, nodeMap: nodeMap }, function (err, res) {
            if (err) { failed++; console.log('FAILED ' + item.name + ': ' + ((err && err.message) || err)); }
            else { if ((res.status === 'failed') || (res.status === 'rollback-failed')) failed++; console.log((res.status || '?').toUpperCase() + ' ' + item.name + (res.message ? (' — ' + res.message) : '')); }
            setImmediate(next);
        });
    })();
}

function cmdDiscover() {
    CLI_ASYNC = true;
    const ntr = require('./ntrotation.js');
    const nodeMap = nodeMapForCli();
    const onlyNode = opt('node', null);
    console.log('Running account discovery (read-only)...');
    const started = ntr.startDiscovery(datapath, { trigger: 'cli', actor: 'system:ntvault-cli', actorName: 'ntvault-cli', nodeMap: nodeMap, nodeIds: (onlyNode ? [onlyNode] : null) }, function (err, summary) {
        if (err) { console.error('ERROR: ' + ((err && err.message) || err)); process.exit(1); }
        console.log('Scan #' + summary.scanId + ': ' + summary.status + ' — devices ' + summary.devicesOk + ' ok, ' + summary.devicesFailed + ' failed; findings: ' + summary.findingsTotal);
        if (summary.errors && summary.errors.length) summary.errors.forEach(function (e) { console.log('  ERROR ' + (e.node || '') + ': ' + e.error); });
        const disc = ntr.getLatestDiscovery(datapath, { scanId: summary.scanId, limit: 500 });
        const rows = disc.accounts || [];
        if (rows.length) {
            console.log('');
            console.log('Device                 Account                Source         Privilege  Status');
            rows.forEach(function (a) {
                console.log(String(a.nodeName).padEnd(22).substring(0, 22) + ' ' + String(a.account).padEnd(22).substring(0, 22) + ' ' + String(a.source).padEnd(14).substring(0, 14) + ' ' + String(a.privilege).padEnd(10).substring(0, 10) + ' ' + a.vaultStatus);
            });
        }
        console.log('');
        console.log('Summary: vaulted=' + disc.summary.vaulted + ', unvaulted=' + disc.summary.unvaulted + ', unvaultedPrivileged=' + disc.summary.unvaultedPrivileged);
    });
    if ((started != null) && (started.running === true)) { console.error('Discovery already running (scan #' + started.scanId + ')'); process.exit(1); }
}

function cmdHealth() {
    const ntr = require('./ntrotation.js');
    const nodeMap = nodeMapForCli();
    const h = ntr.getHealth(datapath, nodeMap);
    console.log('Rotation & discovery health:');
    console.log('  credentials            : ' + h.totals.secrets);
    console.log('  stale / due            : ' + h.totals.stale);
    console.log('  last rotation failed   : ' + h.totals.failed);
    console.log('  shared credentials     : ' + h.totals.shared);
    console.log('  orphaned bindings      : ' + h.totals.orphaned);
    console.log('  manual-only credentials: ' + h.totals.manual);
    console.log('  unvaulted privileged   : ' + h.totals.unvaulted + ((h.discovery.summary && h.discovery.summary.lastCompletedAt) ? (' (last scan ' + shortTime(h.discovery.summary.lastCompletedAt) + ')') : ' (no completed scan yet)'));
    ntv.listSecrets(datapath).forEach(function (s) {
        const ps = h.perSecret[s.id];
        if (!ps) return;
        const st = ps.status === 'ok' ? 'ok' : ps.status.toUpperCase();
        console.log('  - ' + s.name + ': ' + st + (ps.shared ? ' [shared]' : '') + (ps.orphaned ? ' [orphaned]' : '') + (ps.lastRun ? (' — last run ' + ps.lastRun.status + ' ' + shortTime(ps.lastRun.startedAt)) : ''));
    });
}

function cmdRuns() {
    const ntr = require('./ntrotation.js');
    const limit = parseInt(opt('limit', '30'), 10) || 30;
    ntr.listRuns(datapath, { limit: limit }).forEach(function (r) {
        const msg = (r.detail && typeof r.detail === 'object' && r.detail.message) ? (' — ' + r.detail.message) : '';
        console.log(shortTime(r.startedAt) + '  ' + String(r.status).padEnd(15) + ' ' + String(r.trigger).padEnd(9) + ' ' + String(r.secretName).padEnd(30).substring(0, 30) + ' ' + (r.actorName || r.actor || '-') + '  ' + (r.durationMs != null ? (Math.round(r.durationMs / 100) / 10 + 's') : '-') + msg);
    });
}

function usage() {
    console.log('Usage: node ntvault-cli.js <command> [options]');
    console.log('  migrate [--apply] [--datapath=DIR] [--db=FILE] [--no-strip]');
    console.log('  stats | audit | health | runs [--limit=N] [--datapath=DIR]');
    console.log('  rekey-dek | rekey-master [--datapath=DIR] [--new-key=BASE64]');
    console.log('  policy [set --max-age=N --after-use=on|off --enabled=on|off --discovery-hours=N]');
    console.log('  rotate --id=SECRET_ID [--dry-run]');
    console.log('  rotate-due [--dry-run]');
    console.log('  discover [--node=NODE_ID]');
}

try {
    if (cmd === 'migrate') cmdMigrate();
    else if (cmd === 'stats') cmdStats();
    else if (cmd === 'audit') cmdAudit();
    else if (cmd === 'rekey-dek') cmdRekeyDek();
    else if (cmd === 'rekey-master') cmdRekeyMaster();
    else if (cmd === 'policy') cmdPolicy();
    else if (cmd === 'rotate') cmdRotate();
    else if (cmd === 'rotate-due') cmdRotateDue();
    else if (cmd === 'discover') cmdDiscover();
    else if (cmd === 'health') cmdHealth();
    else if (cmd === 'runs') cmdRuns();
    else { usage(); process.exit(cmd === 'help' ? 0 : 2); }
} catch (e) {
    console.error('ERROR: ' + ((e && e.stack) || e));
    process.exit(1);
} finally {
    if (!CLI_ASYNC) { try { ntv.close(); } catch (e) { } }
}
