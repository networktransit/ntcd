#!/usr/bin/env node
'use strict';

/*
 * Build minified production copies of Connect's custom JS/CSS without
 * modifying the editable source files. Output defaults to
 * dist/connect-assets/modules/meshcentral/...
 */
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { minify } = require('terser');
const CleanCSS = require('clean-css');

const root = path.resolve(__dirname, '..');
const sourceJs = path.join(root, 'modules/meshcentral/public/scripts/custom.js');
const sourceCss = path.join(root, 'modules/meshcentral/public/styles/custom.css');
const relJs = 'modules/meshcentral/public/scripts/custom.js';
const relCss = 'modules/meshcentral/public/styles/custom.css';

function sha256(data) {
    return crypto.createHash('sha256').update(data).digest('hex');
}

async function build(outDir) {
    const target = path.resolve(outDir || path.join(root, 'dist/connect-assets'));
    const sourceTree = path.join(root, 'modules') + path.sep;
    if (target === root || target === path.join(root, 'modules') || target.startsWith(sourceTree)) {
        throw new Error('Refusing to write build output inside the editable source tree: ' + target);
    }
    const outJs = path.join(target, relJs);
    const outCss = path.join(target, relCss);
    if (outJs === sourceJs || outCss === sourceCss) {
        throw new Error('Refusing to overwrite editable source files with build output');
    }
    fs.mkdirSync(path.dirname(outJs), { recursive: true });
    fs.mkdirSync(path.dirname(outCss), { recursive: true });

    const rawJs = fs.readFileSync(sourceJs, 'utf8');
    const rawCss = fs.readFileSync(sourceCss, 'utf8');

    const jsResult = await minify(rawJs, {
        compress: true,
        mangle: true,
        format: { comments: false }
    });
    if (jsResult.error) throw jsResult.error;
    if (!jsResult.code) throw new Error('JavaScript minifier produced no output');

    const cssResult = new CleanCSS({ level: 2 }).minify(rawCss);
    if (cssResult.errors.length) throw new Error('CSS minifier errors: ' + cssResult.errors.join('; '));
    if (!cssResult.styles) throw new Error('CSS minifier produced no output');

    fs.writeFileSync(outJs, jsResult.code + '\n', 'utf8');
    fs.writeFileSync(outCss, cssResult.styles + '\n', 'utf8');

    const manifest = {
        generatedAt: new Date().toISOString(),
        source: {
            [relJs]: { sha256: sha256(rawJs), bytes: Buffer.byteLength(rawJs) },
            [relCss]: { sha256: sha256(rawCss), bytes: Buffer.byteLength(rawCss) }
        },
        output: {
            [relJs]: { sha256: sha256(fs.readFileSync(outJs)), bytes: fs.statSync(outJs).size },
            [relCss]: { sha256: sha256(fs.readFileSync(outCss)), bytes: fs.statSync(outCss).size }
        }
    };
    fs.writeFileSync(path.join(target, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');
    return manifest;
}

if (require.main === module) {
    const argIndex = process.argv.indexOf('--out');
    const outDir = argIndex >= 0 ? process.argv[argIndex + 1] : undefined;
    build(outDir).then(manifest => {
        console.log(JSON.stringify(manifest, null, 2));
    }).catch(err => {
        console.error(err && err.stack ? err.stack : err);
        process.exitCode = 1;
    });
}

module.exports = { build };
