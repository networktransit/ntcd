#!/usr/bin/env node
// NTCD: remove all MeshAgent devices and MeshAgent-type device groups.
// Keeps agentless devices (mtype 3: RDP / xrdp / SSH / network) and all web apps.
// Run with meshcentral.service stopped:  node nt-remove-agents.js [--apply]
'use strict';
const fs = require('fs');
const path = require('path');
const datapath = process.argv.indexOf('--datapath') >= 0 ? process.argv[process.argv.indexOf('--datapath') + 1] : '/opt/meshcentral/meshcentral-data';
const dbPath = path.join(datapath, 'meshcentral.db');
const apply = process.argv.indexOf('--apply') >= 0;
const lines = fs.readFileSync(dbPath, 'utf8').split(/\r?\n/).filter(function (l) { return l.trim() !== ''; });
const recs = lines.map(function (l) { try { return JSON.parse(l); } catch (e) { return null; } });
const agentMeshes = {};
recs.forEach(function (r) { if ((r != null) && (r.type === 'mesh') && (r.mtype === 2)) agentMeshes[r._id] = r.name; });
const agentNodes = recs.filter(function (r) { return (r != null) && (r.type === 'node') && ((r.mtype === 2) || (agentMeshes[r.meshid] != null)); });
console.log('MeshAgent meshes found: ' + Object.keys(agentMeshes).length + (Object.keys(agentMeshes).length ? (' (' + Object.values(agentMeshes).join(', ') + ')') : ''));
console.log('MeshAgent nodes found: ' + agentNodes.length + (agentNodes.length ? (' (' + agentNodes.map(function (n) { return n.name || n._id; }).join(', ') + ')') : ''));
function normKey(k) { return String(k).replace(/%25/g, '%').replace(/%2E/g, '.').replace(/%24/g, '$').replace(/%2C/g, ','); }
const nodeIdSet = {};
agentNodes.forEach(function (n) { nodeIdSet[n._id] = true; });
function isAgentRef(k) { const n = normKey(k); return (agentMeshes[n] != null) || (nodeIdSet[n] === true); }
let linkRefs = 0;
recs.forEach(function (r) {
    if ((r == null) || (r.links == null) || (typeof r.links !== 'object')) return;
    for (const k in r.links) { if (isAgentRef(k)) linkRefs++; }
});
console.log('references to remove from user/group links: ' + linkRefs);
if (!apply) { console.log('Dry run only. Stop meshcentral.service and re-run with --apply to remove.'); process.exit(0); }
const nodeIds = {}; agentNodes.forEach(function (n) { nodeIds[n._id] = true; });
const ts = new Date().toISOString().replace(/[-:T]/g, '').substring(0, 14);
const backup = dbPath + '.bak-agents-' + ts;
const mode = fs.statSync(dbPath).mode & 0o777;
fs.copyFileSync(dbPath, backup); try { fs.chmodSync(backup, mode); } catch (e) { }
const kept = [];
let removedMeshes = 0, removedNodes = 0, strippedLinks = 0;
recs.forEach(function (r) {
    if (r == null) return;
    if ((r.type === 'mesh') && (r.mtype === 2)) { removedMeshes++; return; }
    if ((r.type === 'node') && nodeIds[r._id]) { removedNodes++; return; }
    kept.push(JSON.stringify(r));
});
// strip links referencing removed meshes/nodes (link keys may be escaped: %24 etc.)
const finalRecs = kept.map(function (l) {
    let r; try { r = JSON.parse(l); } catch (e) { return l; }
    if ((r.links != null) && (typeof r.links === 'object')) {
        let changed = false;
        for (const k in r.links) {
            if (isAgentRef(k)) { delete r.links[k]; strippedLinks++; changed = true; }
        }
        if (changed) return JSON.stringify(r);
    }
    return l;
});
const tmp = dbPath + '.agents-new-' + process.pid;
fs.writeFileSync(tmp, finalRecs.join('\n') + '\n', { mode: mode });
try { fs.chmodSync(tmp, mode); } catch (e) { }
fs.renameSync(tmp, dbPath);
console.log('backup: ' + backup);
console.log('removed meshes: ' + removedMeshes + ', removed nodes: ' + removedNodes + ', link references removed: ' + strippedLinks);
