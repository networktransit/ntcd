'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { build } = require('../scripts/build-connect-assets.js');

const root = path.resolve(__dirname, '..');
const relJs = 'modules/meshcentral/public/scripts/custom.js';
const relCss = 'modules/meshcentral/public/styles/custom.css';
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');

test('build refuses to overwrite the editable source tree', async () => {
    const beforeJs = hash(path.join(root, relJs));
    const beforeCss = hash(path.join(root, relCss));
    await assert.rejects(() => build(root), /Refusing to write build output inside the editable source tree/);
    await assert.rejects(() => build(path.join(root, 'modules')), /Refusing to write build output inside the editable source tree/);
    assert.equal(hash(path.join(root, relJs)), beforeJs);
    assert.equal(hash(path.join(root, relCss)), beforeCss);
});

test('build produces syntax-valid, smaller production JS/CSS with a source/output manifest', async t => {
    const out = fs.mkdtempSync(path.join(os.tmpdir(), 'ntcd-build-assets-'));
    t.after(() => fs.rmSync(out, { recursive: true, force: true }));
    const manifest = await build(out);
    const outJs = path.join(out, relJs);
    const outCss = path.join(out, relCss);

    assert.ok(fs.existsSync(outJs), 'minified JS exists');
    assert.ok(fs.existsSync(outCss), 'minified CSS exists');
    assert.ok(manifest.output[relJs].bytes < manifest.source[relJs].bytes, 'JS is smaller');
    assert.ok(manifest.output[relCss].bytes < manifest.source[relCss].bytes, 'CSS is smaller');
    assert.equal(manifest.output[relJs].sha256, hash(outJs));
    assert.equal(manifest.output[relCss].sha256, hash(outCss));
    assert.equal(manifest.source[relJs].sha256, hash(path.join(root, relJs)));
    assert.equal(manifest.source[relCss].sha256, hash(path.join(root, relCss)));

    execFileSync(process.execPath, ['--check', outJs], { stdio: 'pipe' });
    assert.match(fs.readFileSync(outJs, 'utf8'), /Installation is disabled|meshcentral|MeshCentral/i);
    assert.ok(fs.readFileSync(outCss, 'utf8').includes('body'));
    assert.ok(fs.existsSync(path.join(out, 'manifest.json')));
});
