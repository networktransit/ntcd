'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('modules/meshcentral/public/scripts/custom.js', 'utf8');
const start = source.indexOf('    function renderAuditDetail(workspace, recordings) {');
const end = source.indexOf('        auditState.selectedFile = recording.file;', start);
assert(start >= 0 && end > start);
const context = {
    auditState: { selectedWeb: null, selectedFile: null },
    findAuditRecording: () => null
};
vm.createContext(context);
vm.runInContext(source.slice(start, end) + '    }\n', context);
function render(hasSessions) {
    const detail = { innerHTML: '' };
    const workspace = { querySelector: (selector) => selector === '.nt-audit-detail' ? detail : (hasSessions ? {} : null) };
    context.renderAuditDetail(workspace, []);
    return detail.innerHTML;
}
assert.match(render(true), /Select a session/);
assert.doesNotMatch(render(true), /No recorded sessions/);
assert.match(render(false), /No sessions to show/);
console.log('Audit empty-state tests passed.');
