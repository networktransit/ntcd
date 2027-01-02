'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');

const css = fs.readFileSync('modules/meshcentral/public/styles/custom.css', 'utf8');
const marker = '/* Light admin fidelity: keep native controls, visibility and scrolling intact.';
const start = css.indexOf(marker);
assert(start >= 0, 'light admin fidelity block exists');
const end = css.indexOf('/* Shared workspace type roles.', start);
assert(end > start, 'light admin fidelity block ends before shared workspace styles');
const block = css.slice(start, end);
const rules = [...block.matchAll(/([^{}]+)\{([^{}]*)\}/g)];
assert(rules.length > 10);
for (const [, selector, declarations] of rules) {
    for (const part of selector.replace(/\/\*[\s\S]*?\*\//g, '').split(/,(?![^()]*\))/)) {
        assert.match(part, /body\.nt-full-admin:not\(\.nt-operator-view\):not\(\.login\):not\(:is\(\.nt-connect-dark\.nt-admin-dark-preview\)\)/);
    }
    assert.doesNotMatch(declarations, /\b(?:display|visibility|overflow)\s*:/);
}
assert.match(block, /\.topbar_td_end/);
assert.match(block, /border-bottom-color:\s*#4565c5/);
assert.match(block, /#p4toolbarActions[\s\S]*?\.btn-success/);
assert.match(block, /#ntDeviceDashboard \.nt-device-tab:is\(:hover, \.is-active\)/);
assert.match(block, /#ntSettingsPanel \.nt-vault-empty/);
assert.match(block, /nt-settings-error-banner/);
assert.match(block, /#ntAdminResourcesHeading h2[\s\S]*?font-size:\s*18px/);
assert.match(block, /#p1title > \.fs-4/);
assert.doesNotMatch(block, /#p1title > div/);
const colors = block.match(/scrollbar-color:\s*(#[\da-f]{6})\s+(#[\da-f]{6})/i);
assert(colors, 'content scrollbar colors exist');
function luminance(hex) {
    const channels = hex.slice(1).match(/../g).map(x => parseInt(x, 16) / 255);
    return channels.map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
        .reduce((sum, value, i) => sum + value * [0.2126, 0.7152, 0.0722][i], 0);
}
const levels = colors.slice(1).map(luminance).sort((a, b) => b - a);
assert((levels[0] + 0.05) / (levels[1] + 0.05) >= 3, 'scrollbar thumb meets 3:1 against track');
assert.match(block, new RegExp('::-webkit-scrollbar-thumb\\s*\\{\\s*background:\\s*' + colors[1], 'i'));
const scrollbarRules = rules.filter(([, selector]) => /scrollbar/.test(selector));
assert.equal(scrollbarRules.length, 2);
for (const [, selector] of scrollbarRules) {
    assert.doesNotMatch(selector, /#terminal|#Desk|\.xterm|replay|::\-webkit-scrollbar\s*$/);
}
console.log('Admin light fidelity CSS tests passed.');
