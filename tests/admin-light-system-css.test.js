'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');

const css = fs.readFileSync('modules/meshcentral/public/styles/custom.css', 'utf8');
const start = css.indexOf('/* Admin light system:');
const end = css.indexOf('/* Light admin fidelity:', start);
assert(start >= 0 && end > start);
const block = css.slice(start, end);
assert.match(block, /#xxAddAgentModal \.nt-add-agent-flow \.form-floating > label\s*\{[^}]*color:\s*#40536d/s);
assert.match(block, /#xxAddAgentModal \.nt-add-agent-flow \.form-floating > label::after\s*\{[^}]*background-color:\s*transparent/s);
assert.match(block, /#ntVaultPanel \.nt-vault-table-wrap/);
assert.match(block, /#ntSettingsPanel/);
assert.match(block, /nt-ssh-replay-toolbar[\s\S]*?min-height:\s*36px/);
assert.match(block, /pointer:\s*coarse[\s\S]*?min-height:\s*44px/);
assert.match(block, /:disabled\s*\{[^}]*opacity:\s*1/s);
assert.doesNotMatch(block, /\b(?:display|visibility|overflow)\s*:/);
assert.doesNotMatch(block, /(?:\.nt-ssh-replay-screen|#terminal|\.xterm)\s*\{/);
for (const [, selector] of block.matchAll(/([^{}]+)\{[^{}]*\}/g)) {
    const cleaned = selector.replace(/\/\*[\s\S]*?\*\//g, '').trim();
    if (!cleaned || cleaned.startsWith('@media')) continue;
    assert.match(cleaned, /body\.nt-full-admin:not\(\.nt-operator-view\):not\(\.login\):not\(:is\(\.nt-connect-dark\.nt-admin-dark-preview\)\)/);
}
console.log('Admin light system CSS tests passed.');
