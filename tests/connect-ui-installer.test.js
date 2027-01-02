const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');

const installer = path.join(__dirname, '../scripts/install-connect-ui.sh');
const images = ['connect-logo.svg', 'connect-wordmark-logo.svg', 'connect-wordmark-logo-resized.svg'];

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'connect-installer-test-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const repo = path.join(root, 'repo');
  const mesh = path.join(root, 'mesh');
  const bin = path.join(root, 'bin');
  for (const dir of [repo, mesh]) {
    for (const sub of ['public/scripts', 'public/styles', 'public/images']) {
      fs.mkdirSync(path.join(dir, dir === repo ? 'modules/meshcentral' : '', sub), { recursive: true });
    }
  }
  fs.mkdirSync(path.join(repo, 'scripts'));
  fs.mkdirSync(bin);
  // The fixture copy redirects privileged operations only; never touch host backups.
  let script = fs.readFileSync(installer, 'utf8')
    .replace('[[ $EUID -eq 0 ]]', '[[ 1 -eq 1 ]]')
    .replace('backup_root=/var/backups/ntcd', `backup_root="${root}/backups"`)
    .replace(/stat -c '%u:%g' "\$mesh_dir\/\$js_rel"/, 'printf "0:0"')
    .replace(/stat -c '%u:%g' "\$mesh_dir\/\$css_rel"/, 'printf "0:0"');
  fs.writeFileSync(path.join(repo, 'scripts/install.sh'), script);
  fs.writeFileSync(path.join(bin, 'chown'), '#!/bin/sh\ncase "$*" in *custom.js*) [ -z "${CHOWN_HOOK:-}" ] || sh "$CHOWN_HOOK";; esac\nexit 0\n', { mode: 0o755 });
  const realInstall = execFileSync('which', ['install'], { encoding: 'utf8' }).trim();
  fs.writeFileSync(path.join(bin, 'install'), `#!/bin/sh\ncase "$*" in *connect-wordmark-logo.svg*) if [ "\${FAIL_WORDMARK:-}" = 1 ]; then [ "\${PARTIAL_WRITE:-}" != 1 ] || { for last; do :; done; printf partial > "$last"; }; [ -z "\${HOOK_FILE:-}" ] || sh "$HOOK_FILE"; exit 1; fi;; esac\nexec "${realInstall}" "$@"\n`, { mode: 0o755 });
  const realCat = execFileSync('which', ['cat'], { encoding: 'utf8' }).trim();
  fs.writeFileSync(path.join(bin, 'cat'), `#!/bin/sh\ncase "$*" in */wordmark.output*) if [ "\${FAIL_WORDMARK:-}" = 1 ]; then [ "\${PARTIAL_WRITE:-}" != 1 ] || printf partial; [ -z "\${HOOK_FILE:-}" ] || sh "$HOOK_FILE"; exit 1; fi;; esac\ncase "$*" in *"/\${FAIL_STAGE:-__none__}.output"*) printf partial; exit 1;; esac\nexec "${realCat}" "$@"\n`, { mode: 0o755 });
  const realMv = execFileSync('which', ['mv'], { encoding: 'utf8' }).trim();
  fs.writeFileSync(path.join(bin, 'mv'), `#!/bin/sh\ncase "$*" in *.restore.*) exec "${realMv}" "$@";; esac\ncase "$*" in *"\${SIGNAL_TARGET:-connect-logo.svg}"*) if [ "\${SIGNAL_RENAME:-}" = before ]; then kill -TERM "$PPID"; exit 1; fi; if [ "\${SIGNAL_RENAME:-}" = after ]; then "${realMv}" "$@" || exit $?; kill -TERM "$PPID"; exit 0; fi;; esac\nexec "${realMv}" "$@"\n`, { mode: 0o755 });
  const realCp = execFileSync('which', ['cp'], { encoding: 'utf8' }).trim();
  fs.writeFileSync(path.join(bin, 'cp'), `#!/bin/sh\ncase "$*" in *".\${FAIL_RESTORE:-__none__}.restore."*) for last; do :; done; printf partial > "$last"; exit 1;; esac\ncase "$*" in *.custom.js.restore.*) if [ -n "\${RESTORE_HOOK:-}" ]; then "${realCp}" "$@" || exit $?; sh "$RESTORE_HOOK"; exit $?; fi;; esac\nexec "${realCp}" "$@"\n`, { mode: 0o755 });
  for (const [rel, contents] of [['public/scripts/custom.js', 'const value = 1;\n'], ['public/styles/custom.css', 'body { color: red; }\n']]) {
    fs.writeFileSync(path.join(repo, 'modules/meshcentral', rel), contents);
    fs.writeFileSync(path.join(mesh, rel), contents);
  }
  for (const image of images) fs.writeFileSync(path.join(repo, 'modules/meshcentral/public/images', image), `new ${image}\n`);
  const git = (...args) => execFileSync('git', args, { cwd: repo, stdio: 'pipe', encoding: 'utf8' }).trim();
  git('init', '-q');
  git('add', '.');
  git('-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', 'commit', '-qm', 'baseline');
  const base = git('rev-parse', 'HEAD');
  const run = (args = [], extraEnv = {}) => spawnSync('bash', [path.join(repo, 'scripts/install.sh'), '--mesh-dir', mesh, '--base', base, ...args], {
    encoding: 'utf8', env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, ...extraEnv }
  });
  return { root, repo, mesh, run };
}

test('check rejects symlinks and non-regular image destinations without changes', t => {
  for (const image of images) {
  const { mesh, run } = fixture(t);
  const target = path.join(mesh, 'public/images', image);
  fs.symlinkSync(path.join(mesh, 'missing'), target);
  assert.notEqual(run(['--check']).status, 0);
  fs.unlinkSync(target);
  fs.mkdirSync(target);
  assert.notEqual(run(['--check']).status, 0);
  fs.rmdirSync(target);
  assert.equal(run(['--check']).status, 0);
  assert.equal(fs.existsSync(target), false);
  fs.rmdirSync(path.join(mesh, 'public/images'));
  fs.symlinkSync(path.join(mesh, 'missing'), path.join(mesh, 'public/images'));
  assert.notEqual(run(['--check']).status, 0);
  }
});

test('install backs up existing images and records absent wordmark', t => {
  const { root, repo, mesh, run } = fixture(t);
  fs.writeFileSync(path.join(mesh, 'public/images', images[0]), 'old logo\n');
  fs.writeFileSync(path.join(repo, 'modules/meshcentral/public/images', images[0]), `updated ${images[0]}\n`);
  assert.equal(run(['--replace-images']).status, 0);
  const backup = path.join(root, 'backups', fs.readdirSync(path.join(root, 'backups'))[0]);
  assert.equal(fs.readFileSync(path.join(backup, 'public/images', images[0]), 'utf8'), 'old logo\n');
  assert.ok(fs.existsSync(path.join(backup, 'wordmark-was-absent')));
  assert.ok(fs.existsSync(path.join(backup, 'resized-wordmark-was-absent')));
  for (const image of images) {
    const file = path.join(mesh, 'public/images', image);
    assert.equal(fs.readFileSync(file, 'utf8'), `${image === images[0] ? 'updated' : 'new'} ${image}\n`);
    assert.equal(fs.statSync(file).mode & 0o777, 0o644);
    // chown is stubbed in this unprivileged fixture: this checks the actual
    // resulting owner/group, not a privileged transfer to a different owner.
    assert.equal(fs.statSync(file).uid, process.getuid());
    assert.equal(fs.statSync(file).gid, process.getgid());
  }
});

test('failed installation restores both existing and absent image states', t => {
  for (const existing of [false, true]) {
    const { repo, mesh, run } = fixture(t);
    const logo = path.join(mesh, 'public/images', images[0]);
    const wordmark = path.join(mesh, 'public/images', images[1]);
    fs.writeFileSync(logo, 'old logo\n');
    if (existing) fs.writeFileSync(wordmark, 'old wordmark\n');
    for (const image of images) fs.writeFileSync(path.join(repo, 'modules/meshcentral/public/images', image), `updated ${image}\n`);
    assert.notEqual(run(['--replace-images'], { FAIL_WORDMARK: '1' }).status, 0);
    assert.equal(fs.readFileSync(logo, 'utf8'), 'old logo\n');
    assert.equal(fs.existsSync(wordmark), existing);
    if (existing) assert.equal(fs.readFileSync(wordmark, 'utf8'), 'old wordmark\n');
  }
});

test('three-way image reconciliation protects local changes for all images', t => {
  for (const image of images) {
    const { repo, mesh, run } = fixture(t);
    const target = path.join(mesh, 'public/images', image);
    const source = path.join(repo, 'modules/meshcentral/public/images', image);
    fs.writeFileSync(target, 'local customization\n');
    assert.equal(run().status, 0);
    assert.equal(fs.readFileSync(target, 'utf8'), 'local customization\n');
    fs.writeFileSync(source, 'incoming update\n');
    assert.notEqual(run(['--check']).status, 0);
    assert.notEqual(run().status, 0);
    assert.equal(fs.readFileSync(target, 'utf8'), 'local customization\n');
    assert.equal(run(['--check', '--replace-images']).status, 0);
    assert.equal(run(['--replace-images']).status, 0);
    assert.equal(fs.readFileSync(target, 'utf8'), 'incoming update\n');
  }
});

test('unchanged baseline image updates and missing-baseline conflict requires opt-in', t => {
  const { repo, mesh, run } = fixture(t);
  const target = path.join(mesh, 'public/images', images[0]);
  const source = path.join(repo, 'modules/meshcentral/public/images', images[0]);
  fs.writeFileSync(target, `new ${images[0]}\n`);
  fs.writeFileSync(source, 'incoming update\n');
  assert.equal(run().status, 0);
  assert.equal(fs.readFileSync(target, 'utf8'), 'incoming update\n');

  // Create a new baseline without the wordmark, as with older installations.
  const wordmark = path.join(mesh, 'public/images', images[1]);
  fs.writeFileSync(wordmark, 'local pre-existing wordmark\n');
  execFileSync('git', ['rm', '--cached', '-q', 'modules/meshcentral/public/images/connect-wordmark-logo.svg'], { cwd: repo });
  execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', 'commit', '-qm', 'no wordmark'], { cwd: repo });
  const base = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repo, encoding: 'utf8' }).trim();
  assert.notEqual(run(['--base', base, '--check']).status, 0);
  assert.equal(fs.readFileSync(wordmark, 'utf8'), 'local pre-existing wordmark\n');
  assert.equal(run(['--base', base, '--replace-images']).status, 0);
  assert.equal(fs.readFileSync(wordmark, 'utf8'), `new ${images[1]}\n`);
});

test('rollback leaves kept and concurrently changed images alone', t => {
  for (const scenario of ['kept', 'changed', 'recreated', 'recreated-identical']) {
    const { root, repo, mesh, run } = fixture(t);
    const logo = path.join(mesh, 'public/images', images[0]);
    if (scenario === 'kept') fs.writeFileSync(logo, 'local customization\n');
    if (scenario === 'changed') fs.writeFileSync(logo, `new ${images[0]}\n`);
    if (scenario !== 'kept') fs.writeFileSync(path.join(repo, 'modules/meshcentral/public/images', images[0]), 'incoming logo\n');
    const hook = path.join(root, 'hook.sh');
    const content = scenario === 'recreated-identical' ? 'incoming logo\n' : 'concurrent content\n';
    fs.writeFileSync(hook, `#!/bin/sh\nrm -f "${logo}"\nprintf '%s' '${content}' > "${logo}"\n`);
    const result = run([], { FAIL_WORDMARK: '1', HOOK_FILE: hook });
    assert.notEqual(result.status, 0);
    assert.equal(fs.readFileSync(logo, 'utf8'), content, scenario);
    if (scenario !== 'kept') assert.match(result.stderr, /Skipped rollback/);
  }
});

test('identical existing image is accepted when baseline lacks it', t => {
  const { repo, mesh, run } = fixture(t);
  const target = path.join(mesh, 'public/images', images[1]);
  fs.writeFileSync(target, `new ${images[1]}\n`);
  execFileSync('git', ['rm', '--cached', '-q', 'modules/meshcentral/public/images/connect-wordmark-logo.svg'], { cwd: repo });
  execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', 'commit', '-qm', 'no wordmark'], { cwd: repo });
  const base = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repo, encoding: 'utf8' }).trim();
  assert.equal(run(['--base', base, '--check']).status, 0);
  assert.equal(run(['--base', base]).status, 0);
  assert.equal(fs.readFileSync(target, 'utf8'), `new ${images[1]}\n`);
});

test('destination drift before its write fails closed', t => {
  const { root, mesh, run } = fixture(t);
  const css = path.join(mesh, 'public/styles/custom.css');
  const hook = path.join(root, 'drift.sh');
  fs.writeFileSync(hook, `#!/bin/sh\nprintf 'concurrent stylesheet\\n' > "${css}"\n`);
  const result = run([], { CHOWN_HOOK: hook });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Destination or backup changed/);
  assert.equal(fs.readFileSync(css, 'utf8'), 'concurrent stylesheet\n');
});

test('partial staged write never changes the destination and cleans its temporary file', t => {
  const { mesh, run } = fixture(t);
  const target = path.join(mesh, 'public/images', images[1]);
  const result = run([], { FAIL_WORDMARK: '1', PARTIAL_WRITE: '1' });
  assert.notEqual(result.status, 0);
  assert.equal(fs.existsSync(target), false);
  assert.deepEqual(fs.readdirSync(path.join(mesh, 'public/images')), []);
});

test('interruptions immediately before or after image rename restore only installer output', t => {
  for (const when of ['before', 'after']) {
    const { repo, mesh, run } = fixture(t);
    const logo = path.join(mesh, 'public/images', images[0]);
    fs.writeFileSync(logo, `new ${images[0]}\n`);
    fs.writeFileSync(path.join(repo, 'modules/meshcentral/public/images', images[0]), 'updated logo\n');
    const result = run([], { SIGNAL_RENAME: when });
    assert.notEqual(result.status, 0, when);
    assert.equal(fs.readFileSync(logo, 'utf8'), `new ${images[0]}\n`, when);
    assert.deepEqual(fs.readdirSync(path.join(mesh, 'public/images')), [images[0]], when);
  }
});

test('partial JS and CSS staging leaves originals intact', t => {
  for (const name of ['js', 'css']) {
    const { mesh, run } = fixture(t);
    const js = path.join(mesh, 'public/scripts/custom.js');
    const css = path.join(mesh, 'public/styles/custom.css');
    const result = run([], { FAIL_STAGE: name });
    assert.notEqual(result.status, 0);
    assert.equal(fs.readFileSync(js, 'utf8'), 'const value = 1;\n');
    assert.equal(fs.readFileSync(css, 'utf8'), 'body { color: red; }\n');
    assert.deepEqual(fs.readdirSync(path.dirname(js)), ['custom.js']);
    assert.deepEqual(fs.readdirSync(path.dirname(css)), ['custom.css']);
  }
});

test('interruptions around JS and CSS rename restore original contents and mode', t => {
  for (const filename of ['custom.js', 'custom.css']) {
    for (const when of ['before', 'after']) {
      const { mesh, run } = fixture(t);
      const file = path.join(mesh, filename === 'custom.js' ? 'public/scripts' : 'public/styles', filename);
      const original = fs.readFileSync(file, 'utf8');
      fs.chmodSync(file, 0o600);
      const owner = fs.statSync(file);
      const result = run([], { SIGNAL_TARGET: filename, SIGNAL_RENAME: when });
      assert.notEqual(result.status, 0, `${filename} ${when}`);
      assert.equal(fs.readFileSync(file, 'utf8'), original);
      assert.equal(fs.statSync(file).mode & 0o777, 0o600);
      assert.equal(fs.statSync(file).uid, owner.uid);
      assert.equal(fs.statSync(file).gid, owner.gid);
      assert.deepEqual(fs.readdirSync(path.dirname(file)), [filename]);
    }
  }
});

test('rollback rechecks for unrelated changes after staging the backup', t => {
  const { root, mesh, run } = fixture(t);
  const target = path.join(mesh, 'public/scripts/custom.js');
  const hook = path.join(root, 'restore-hook.sh');
  fs.writeFileSync(hook, `#!/bin/sh\nprintf 'concurrent edit\\n' > "${target}"\n`);
  const result = run([], { FAIL_WORDMARK: '1', RESTORE_HOOK: hook });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Could not safely restore public\/scripts\/custom.js/);
  assert.equal(fs.readFileSync(target, 'utf8'), 'concurrent edit\n');
});

test('rollback preserves metadata-only concurrent changes', t => {
  const { root, mesh, run } = fixture(t);
  const target = path.join(mesh, 'public/scripts/custom.js');
  const hook = path.join(root, 'metadata-hook.sh');
  fs.writeFileSync(hook, `#!/bin/sh\nchmod 0600 "${target}"\n`);
  const result = run([], { FAIL_WORDMARK: '1', HOOK_FILE: hook });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Skipped rollback of changed or unsafe destination: public\/scripts\/custom.js/);
  assert.equal(fs.statSync(target).mode & 0o777, 0o600);
});

test('failed partial restore leaves installed asset intact and backup available', t => {
  const { root, repo, mesh, run } = fixture(t);
  const source = path.join(repo, 'modules/meshcentral/public/scripts/custom.js');
  const target = path.join(mesh, 'public/scripts/custom.js');
  fs.writeFileSync(source, 'const value = 2;\n');
  const result = run([], { FAIL_WORDMARK: '1', FAIL_RESTORE: 'custom.js' });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Could not safely restore public\/scripts\/custom.js/);
  assert.equal(fs.readFileSync(target, 'utf8'), 'const value = 2;\n');
  assert.deepEqual(fs.readdirSync(path.dirname(target)), ['custom.js']);
  const backup = path.join(root, 'backups', fs.readdirSync(path.join(root, 'backups'))[0]);
  assert.equal(fs.readFileSync(path.join(backup, 'public/scripts/custom.js'), 'utf8'), 'const value = 1;\n');
});

test('resized wordmark staging failure and rename interruptions restore present or absent state', t => {
  for (const existing of [false, true]) {
    for (const failure of ['stage', 'before', 'after']) {
      const { root, repo, mesh, run } = fixture(t);
      const target = path.join(mesh, 'public/images', images[2]);
      const source = path.join(repo, 'modules/meshcentral/public/images', images[2]);
      if (existing) {
        fs.writeFileSync(target, `new ${images[2]}\n`);
        fs.chmodSync(target, 0o600);
      }
      fs.writeFileSync(source, 'updated resized wordmark\n');
      const env = failure === 'stage'
        ? { FAIL_STAGE: 'resized_wordmark' }
        : { SIGNAL_TARGET: images[2], SIGNAL_RENAME: failure };
      const result = run([], env);
      assert.notEqual(result.status, 0, `${existing} ${failure}`);
      assert.equal(fs.existsSync(target), existing);
      if (existing) {
        assert.equal(fs.readFileSync(target, 'utf8'), `new ${images[2]}\n`);
        assert.equal(fs.statSync(target).mode & 0o777, 0o600);
      }
      assert.deepEqual(fs.readdirSync(path.dirname(target)), existing ? [images[2]] : []);
      const backup = path.join(root, 'backups', fs.readdirSync(path.join(root, 'backups'))[0]);
      if (existing) {
        assert.equal(fs.readFileSync(path.join(backup, 'public/images', images[2]), 'utf8'), `new ${images[2]}\n`);
      } else {
        assert.ok(fs.existsSync(path.join(backup, 'resized-wordmark-was-absent')));
      }
    }
  }
});

test('resized wordmark without a baseline requires explicit replacement', t => {
  const { repo, mesh, run } = fixture(t);
  const target = path.join(mesh, 'public/images', images[2]);
  fs.writeFileSync(target, 'local resized wordmark\n');
  execFileSync('git', ['rm', '--cached', '-q', `modules/meshcentral/public/images/${images[2]}`], { cwd: repo });
  execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', 'commit', '-qm', 'no resized wordmark'], { cwd: repo });
  const base = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repo, encoding: 'utf8' }).trim();
  assert.notEqual(run(['--base', base, '--check']).status, 0);
  assert.equal(fs.readFileSync(target, 'utf8'), 'local resized wordmark\n');
  assert.equal(run(['--base', base, '--replace-images']).status, 0);
  assert.equal(fs.readFileSync(target, 'utf8'), `new ${images[2]}\n`);
});

test('source and destination may be the same tree without changing asset contents', t => {
  const { repo, run } = fixture(t);
  const mesh = path.join(repo, 'modules/meshcentral');
  const assets = ['public/scripts/custom.js', 'public/styles/custom.css', ...images.map(image => `public/images/${image}`)];
  const before = new Map(assets.map(rel => [rel, fs.readFileSync(path.join(mesh, rel))]));
  const identities = new Map(images.map(image => [image, fs.statSync(path.join(mesh, 'public/images', image))]));
  assert.equal(run(['--mesh-dir', mesh, '--check']).status, 0);
  assert.equal(run(['--mesh-dir', mesh]).status, 0);
  for (const rel of assets) assert.deepEqual(fs.readFileSync(path.join(mesh, rel)), before.get(rel), rel);
  for (const image of images) {
    const after = fs.statSync(path.join(mesh, 'public/images', image));
    const prior = identities.get(image);
    assert.equal(after.ino, prior.ino, image);
    assert.equal(after.uid, prior.uid, image);
    assert.equal(after.gid, prior.gid, image);
  }
});
