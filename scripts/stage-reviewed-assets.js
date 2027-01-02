#!/usr/bin/env node
'use strict';
// Staging only. See docs/REVIEWED-ASSET-STAGING.md for trust and race limits.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawnSync } = require('child_process');
const FILES = ['public/scripts/custom.js', 'public/styles/custom.css', 'public/images/connect-logo.svg', 'public/images/connect-wordmark-logo.svg', 'public/images/connect-wordmark-logo-resized.svg', 'views/default.handlebars', 'views/default-min.handlebars', 'views/default3.handlebars', 'views/default3-min.handlebars', 'meshuser.js'];
function die(s) { throw new Error(s); }
function hash(b) { return crypto.createHash('sha256').update(b).digest('hex'); }
function meta(s) { return [s.dev, s.ino, s.mode, s.uid, s.gid, s.size, s.mtimeNs, s.ctimeNs].join(':'); }
function stat(p) { try { return fs.lstatSync(p, { bigint: true }); } catch (e) { if (e.code === 'ENOENT') return null; throw e; } }
function safe(root, rel, fileMayBeAbsent = false) {
  let p = root;
  for (const part of rel.split('/').slice(0, -1)) { p = path.join(p, part); const s = stat(p); if (!s || !s.isDirectory() || s.isSymbolicLink()) die(`Unsafe directory: ${p}`); }
  p = path.join(root, rel); const s = stat(p);
  if ((!s && !fileMayBeAbsent) || (s && (!s.isFile() || s.isSymbolicLink()))) die(`Unsafe or missing file: ${p}`);
  return s;
}
function rootDir(p) { if (!path.isAbsolute(p)) die(`Absolute path required: ${p}`); let current = path.parse(p).root; for (const part of p.slice(current.length).split('/').filter(Boolean)) { current = path.join(current, part); const s = stat(current); if (!s || !s.isDirectory() || s.isSymbolicLink()) die(`Unsafe directory: ${current}`); } return p; }
function manifest(p, allowNull) {
  const m = JSON.parse(fs.readFileSync(p, 'utf8'));
  if (!m || Array.isArray(m) || typeof m !== 'object' || Object.keys(m).length !== FILES.length || FILES.some(f => !Object.hasOwn(m, f) || !(allowNull && m[f] === null) && !/^[a-f0-9]{64}$/.test(m[f]))) die(`Invalid manifest: ${p}`);
  return m;
}
function snapshot(root, rel) { const s = safe(root, rel, true); if (!s) return null; const b = fs.readFileSync(path.join(root, rel)); const after = safe(root, rel); if (meta(s) !== meta(after)) die(`Changed while reading: ${rel}`); return { b, fingerprint: meta(s), mode: Number(s.mode & 0o7777n), uid: Number(s.uid), gid: Number(s.gid) }; }
function matches(root, rel, original) { const now = snapshot(root, rel); return original === null ? now === null : !!now && now.fingerprint === original.fingerprint && now.b.equals(original.b); }
function main() {
  const args = process.argv.slice(2), opts = {};
  for (let i = 0; i < args.length; i++) { const a = args[i]; if (a === '--check' || a === '--restart') opts[a] = true; else if (['--mesh-dir', '--candidate-dir', '--baseline-manifest', '--candidate-manifest', '--backup-root'].includes(a) && args[i+1] && !args[i+1].startsWith('--')) opts[a] = args[++i]; else die(`Unknown or incomplete argument: ${a}`); }
  for (const a of ['--mesh-dir', '--candidate-dir', '--baseline-manifest', '--candidate-manifest']) if (!opts[a]) die(`Required: ${a}`);
  if (opts['--restart']) die('Restart is disabled.');
  if (!opts['--check']) die('Installation is disabled pending protected-path hardening and privileged rollback testing. No files were changed.');
  const target = rootDir(opts['--mesh-dir']), source = rootDir(opts['--candidate-dir']);
  const baseline = manifest(opts['--baseline-manifest'], true), candidate = manifest(opts['--candidate-manifest'], false);
  const originals = {}, incoming = {};
  for (const rel of FILES) {
    originals[rel] = snapshot(target, rel); const c = snapshot(source, rel); if (!c) die(`Missing candidate: ${rel}`); incoming[rel] = c.b;
    if ((originals[rel] ? hash(originals[rel].b) : null) !== baseline[rel]) die(`Unknown baseline or local conflict: ${rel}`);
    if (hash(c.b) !== candidate[rel]) die(`Candidate differs from reviewed manifest: ${rel}`);
  }
  for (const rel of ['meshuser.js', 'public/scripts/custom.js']) { const r = spawnSync(process.execPath, ['--check'], { input: incoming[rel] }); if (r.status !== 0) die(`JavaScript syntax check failed: ${rel}: ${r.stderr}`); }
  for (const rel of FILES) if (!matches(target, rel, originals[rel])) die(`Target drift during preflight: ${rel}`);
  console.log(`Content and syntax checks passed for ${FILES.length} manifest-matched assets.`);
  console.log('Read-only check only; manifest provenance and path trust are not verified. Installation and restart are disabled.');
}
try { main(); } catch (e) { console.error(`ERROR: ${e.message}`); process.exitCode = 1; }
