'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn, spawnSync } = require('node:child_process');
const script = path.join(__dirname, '../scripts/stage-reviewed-assets.js');
const files = ['public/scripts/custom.js', 'public/styles/custom.css', 'public/images/connect-logo.svg', 'public/images/connect-wordmark-logo.svg', 'public/images/connect-wordmark-logo-resized.svg', 'views/default.handlebars', 'views/default-min.handlebars', 'views/default3.handlebars', 'views/default3-min.handlebars', 'meshuser.js'];
const hash = b => crypto.createHash('sha256').update(b).digest('hex');
function fixture(t) {
  const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'reviewed-stage-')); t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const dest = path.join(root, 'target'), source = path.join(root, 'source'), backup = path.join(root, 'backup'); fs.mkdirSync(backup, { mode: 0o700 });
  const base = {}, incoming = {};
  for (const f of files) { for (const dir of [dest, source]) fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); const a = Buffer.from('// baseline\n'), b = Buffer.from('// candidate\n'); fs.writeFileSync(path.join(dest, f), a); fs.writeFileSync(path.join(source, f), b); base[f] = hash(a); incoming[f] = hash(b); }
  const bm = path.join(root, 'baseline.json'), cm = path.join(root, 'candidate.json'); fs.writeFileSync(bm, JSON.stringify(base)); fs.writeFileSync(cm, JSON.stringify(incoming));
  const args = ['--mesh-dir', dest, '--candidate-dir', source, '--baseline-manifest', bm, '--candidate-manifest', cm, '--backup-root', backup];
  return { root, dest, source, backup, bm, cm, base, incoming, run: (...x) => spawnSync(process.execPath, [script, ...args, ...x], { encoding: 'utf8' }) };
}
test('preflight is read-only and validates all reviewed assets', t => { const f = fixture(t); const r = f.run('--check'); assert.equal(r.status, 0, r.stderr); assert.equal(fs.readdirSync(f.backup).length, 0); assert.equal(fs.readFileSync(path.join(f.dest, files[0]), 'utf8'), '// baseline\n'); });
test('unknown installed baseline or changed candidate stops before writes', t => { const f = fixture(t); fs.writeFileSync(path.join(f.dest, files[9]), 'local'); let r = f.run('--check'); assert.notEqual(r.status, 0); assert.match(r.stderr, /baseline or local conflict/); fs.writeFileSync(path.join(f.dest, files[9]), '// baseline\n'); fs.writeFileSync(path.join(f.source, files[3]), 'unreviewed'); r = f.run('--check'); assert.notEqual(r.status, 0); assert.match(r.stderr, /reviewed manifest/); });
test('missing manifest entry and unsafe symlink are rejected', t => { const f = fixture(t); delete f.base[files[2]]; fs.writeFileSync(f.bm, JSON.stringify(f.base)); assert.notEqual(f.run('--check').status, 0); fs.writeFileSync(f.bm, JSON.stringify({ ...f.base, [files[2]]: hash('// baseline\n') })); fs.unlinkSync(path.join(f.dest, files[2])); fs.symlinkSync(path.join(f.source, files[2]), path.join(f.dest, files[2])); assert.notEqual(f.run('--check').status, 0); });
test('install and restart fail closed, even with an attacker-controlled PATH', t => {
  const f = fixture(t);
  const marker = path.join(f.root, 'systemctl-ran');
  fs.writeFileSync(path.join(f.root, 'systemctl'), `#!/bin/sh\ntouch "${marker}"\n`, { mode: 0o755 });
  const args = ['--mesh-dir', f.dest, '--candidate-dir', f.source, '--baseline-manifest', f.bm, '--candidate-manifest', f.cm, '--backup-root', f.backup];
  for (const extra of [[], ['--restart'], ['--check', '--restart']]) {
    const r = spawnSync(process.execPath, [script, ...args, ...extra], { encoding: 'utf8', env: { ...process.env, PATH: f.root } });
    assert.notEqual(r.status, 0); assert.match(r.stderr, /disabled/);
  }
  assert.equal(fs.existsSync(marker), false);
  assert.deepEqual(fs.readdirSync(f.backup), []);
  for (const rel of files) assert.equal(fs.readFileSync(path.join(f.dest, rel), 'utf8'), '// baseline\n');
});
test('known absent baseline is accepted only when actually absent', t => {
  const f = fixture(t); const rel = files[4]; fs.unlinkSync(path.join(f.dest, rel)); f.base[rel] = null; fs.writeFileSync(f.bm, JSON.stringify(f.base));
  assert.equal(f.run('--check').status, 0); fs.writeFileSync(path.join(f.dest, rel), 'unexpected'); assert.notEqual(f.run('--check').status, 0);
});
test('install remains disabled while another process modifies a candidate', async t => {
  const f = fixture(t);
  const child = spawn(process.execPath, ['-e', `
    const fs = require('fs');
    const file = process.argv[1];
    process.send('ready');
    let i = 0;
    setInterval(() => fs.writeFileSync(file, String(i++)), 1);
  `, path.join(f.source, files[0])], { stdio: ['ignore', 'ignore', 'ignore', 'ipc'] });
  try {
    await new Promise((resolve, reject) => {
      child.once('message', resolve);
      child.once('error', reject);
      child.once('exit', code => reject(new Error(`writer exited: ${code}`)));
    });
    for (let i = 0; i < 10; i++) {
      const r = f.run();
      assert.notEqual(r.status, 0);
      assert.match(r.stderr, /Installation is disabled/);
    }
    assert.deepEqual(fs.readdirSync(f.backup), []);
    for (const rel of files) assert.equal(fs.readFileSync(path.join(f.dest, rel), 'utf8'), '// baseline\n');
  } finally {
    if (child.exitCode === null && child.signalCode === null) {
      const exited = new Promise(resolve => child.once('exit', resolve));
      child.kill();
      await exited;
    }
  }
});
