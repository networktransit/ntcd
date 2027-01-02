'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');

const css = fs.readFileSync('modules/meshcentral/public/styles/custom.css', 'utf8');

// Detector findings: no Inter declaration and no layout transition on progress bars.
assert.doesNotMatch(css, /font-family\s*:\s*Inter\b/i, 'custom.css must not request Inter');
assert.doesNotMatch(css, /transition\s*:[^;{}]*\bwidth\b/i, 'progress bars must not transition width');
assert.match(css, /font-family:\s*-apple-system,\s*BlinkMacSystemFont,\s*"Segoe UI",\s*sans-serif/);
assert.match(css, /\.nt-recording-storage-track span\s*\{[^}]*\}/);
assert.match(css, /\.nt-server-stat-bar span\s*\{[^}]*\}/);
assert.match(css, /\.nt-summary-bar-track span\s*\{[^}]*\}/);

// The prepared dark preview and role gates must stay intact.
assert.match(css, /#ntConnectAppearance\s*\{\s*display:\s*none\s*;\s*\}/);
assert.match(css, /body\.nt-full-admin\.nt-connect-dark\.nt-admin-dark-preview/);

// The full-admin light shell must not be wrapped in the old min-width: 851px block.
function mediaBlocks(text) {
    const blocks = [];
    const re = /@media\s*([^{]+)\{/g;
    let match;
    while ((match = re.exec(text))) {
        let depth = 0, i = match.index + match[0].length - 1;
        for (; i < text.length; i++) {
            if (text[i] === '{') depth++;
            else if (text[i] === '}') {
                depth--;
                if (depth === 0) break;
            }
        }
        blocks.push({ condition: match[1].trim(), body: text.slice(match.index + match[0].length, i) });
        re.lastIndex = i + 1;
    }
    return blocks;
}
const minWidthBlocks = mediaBlocks(css).filter(block => /min-width\s*:\s*851px/.test(block.condition));
assert.equal(minWidthBlocks.length, 1, 'only the pre-existing desktop header refinement uses min-width: 851px');
for (const block of minWidthBlocks) {
    assert.doesNotMatch(block.body, /body\.nt-full-admin(?!:not)/, 'full-admin light shell must not be desktop-only');
    assert.doesNotMatch(block.body, /#ntAdminBrand|#ntAdminBreadcrumb|\.nt-admin-nav-label/);
}

// Light shell, labels and contrast rules exist and apply outside a min-width query.
assert.match(css, /body\.nt-full-admin:not\(\.nt-operator-view\):not\(\.login\):not\(:is\(\.nt-connect-dark\.nt-admin-dark-preview\)\)\s*\{[^}]*background:\s*#f6f8fc\s*!important/s);
assert.match(css, /body\.nt-full-admin:not\(\.nt-operator-view\):not\(\.login\):not\(:is\(\.nt-connect-dark\.nt-admin-dark-preview\)\)\s*:is\(#container, #column_l\)\s*\{/);
assert.match(css, /#page_leftbar \.nt-admin-nav-label\s*\{[^}]*color:\s*#40536d\s*!important[^}]*font-size:\s*12px\s*!important/s);
assert.match(css, /#termsLinkFooter, #verifyEmailId2\)\s*\{[^}]*color:\s*#284d9d\s*!important/s);
assert.match(css, /\.nt-summary-eyebrow\s*\{[^}]*color:\s*#2f4fa8\s*!important/s);
assert.match(css, /#ntSummaryDownloadHtml|\.nt-summary-btn\.is-primary\s*\{[^}]*background:\s*#3657b3\s*!important/s);
assert.match(css, /#ntSummaryDashboard \.nt-summary-line-svg text\s*\{[^}]*fill:\s*#33475f\s*!important/s);
assert.match(css, /#ntAdminBreadcrumb\s*\{[^}]*color:\s*#52657d\s*!important/s);

// Mobile admin panels: full width at <=850px with wrapping headers/controls.
assert.match(css, /@media \(max-width: 850px\)\s*\{\s*body:not\(\.login\) :is\(#ntSessionPolicyPanel, #ntAccessPanel, #ntVaultPanel, #ntSettingsPanel, #ntLiveSessionsPanel\)\s*\{\s*left: 0 !important;\s*right: 0 !important;/);
assert.match(css, /:is\(\.nt-vault-head-text, \.nt-vault-head-right, \.nt-policy-head > div, \.nt-live-head > div:first-child\)\s*\{/);
assert.match(css, /:is\(\.nt-vault-head-actions, \.nt-policy-actions, \.nt-live-actions, \.nt-live-head-actions\)\s*\{/);

// Shared light access dialogs.
for (const selector of ['.nt-access-group-create', '.nt-access-group-row', '.nt-access-group-info strong', '.nt-access-group-info small', '.nt-access-group-meta', '.nt-access-check-list', '.nt-access-check-row']) {
    assert.ok(css.includes(selector), `light dialog rule for ${selector}`);
}
assert.match(css, /\.nt-access-check-list:empty\s*\{/);
assert.match(css, /\.nt-access-check-row:hover\s*\{/);
assert.match(css, /\.nt-access-check-row:has\(input:checked\)\s*\{/);
assert.match(css, /\.nt-access-check-row:has\(input:disabled\)\s*\{/);

// Login restyle rules.
assert.match(css, /body\.login#body\s*\{[^}]*background:\s*#f6f8fc\s*!important/s);
assert.match(css, /body\.login \.nt-login-label\s*\{/);
assert.match(css, /body\.login :is\(#loginButton, #eresetButton, #tokenOkButton, #createButton, #resetPassButton\)\s*\{[^}]*background:\s*#3657b3\s*!important/s);
assert.match(css, /body\.login :is\(#loginpanel, #createpanel, #resetpanel, #resetpasswordpanel, #tokenpanel\) :is\(input, button, a, select, textarea\):focus-visible\s*\{[^}]*outline:\s*3px solid #3657b3\s*!important[^}]*outline-offset:\s*2px\s*!important/s);
assert.match(css, /@media \(prefers-reduced-motion: reduce\)\s*\{\s*body\.login :is\(input, button, a, select, textarea\)\s*\{\s*transition:\s*none\s*!important;/);

// Notification popup.
assert.match(css, /#notifiyBox\.notifiyBox\s*\{[^}]*background:\s*#fff\s*!important/s);
assert.match(css, /#notifiyBox \.notification button\[data-notification-action="clear"\]\s*\{[^}]*width:\s*44px\s*!important;[^}]*height:\s*44px\s*!important/s);
assert.match(css, /#notifiyBox \.notification > div:last-child[\s\S]*?color:\s*#52657d\s*!important/s);

// Skip link and real sidebar text labels.
assert.match(css, /body:not\(\.login\) a\.nt-skip-link,\s*\.nt-skip-link\s*\{[^}]*position:\s*fixed\s*!important;[^}]*transform:\s*translateY\(-200%\);[^}]*opacity:\s*0;/s);
assert.match(css, /a\.nt-skip-link:is\(:focus, :focus-visible\),\s*\.nt-skip-link:is\(:focus, :focus-visible\)\s*\{[^}]*opacity:\s*1;/s);
assert.match(css, /:is\(\.nav-link, \.lbbutton\) \.nt-nav-text\s*\{[^}]*white-space:\s*nowrap/s);
assert.match(css, /:is\(\.nav-link, \.lbbutton\)\.nt-has-nav-text::after\s*\{\s*content:\s*none\s*!important;\s*\}/);
assert.match(css, /body:not\(\.login\) #page_leftbar \.lbbutton::after\s*\{\s*content:\s*attr\(aria-label\)/);

// Device status pills and disabled Connect.
for (const state of ['is-online', 'is-offline', 'is-warning', 'is-agentless-on', 'is-agentless-off']) {
    assert.ok(css.includes('.nt-device-status.' + state), `device status pill ${state}`);
}
assert.match(css, /:is\(\.nt-device-connect, \.nt-device-edit\):is\(:disabled, \[aria-disabled="true"\]\)\s*\{[^}]*background:\s*#e8edf4\s*!important/s);

// Typography floor and touch targets.
assert.match(css, /:is\(small, th, dt\)\s*\{\s*font-size:\s*12px\s*!important;\s*\}/);
assert.match(css, /@media \(max-width: 850px\), \(pointer: coarse\)\s*\{/);
assert.match(css, /@media \(max-width: 850px\), \(pointer: coarse\)\s*\{[\s\S]*?min-height:\s*44px;/);

console.log('Audit CSS source checks passed.');
