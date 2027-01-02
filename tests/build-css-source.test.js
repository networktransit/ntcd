'use strict';
// Source-level contract for the Connect UI/UX fix plan CSS batch.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const css = fs.readFileSync(path.join(root, 'modules/meshcentral/public/styles/custom.css'), 'utf8');
const marker = '/* ============================================================\n   Connect UI/UX fix plan:';
const start = css.indexOf(marker);
assert.ok(start >= 0, 'UI/UX fix plan CSS block exists');
const block = css.slice(start);

const light = 'body.nt-full-admin:not(.nt-operator-view):not(.login):not(:is(.nt-connect-dark.nt-admin-dark-preview))';
const dark = 'body.nt-full-admin.nt-connect-dark.nt-admin-dark-preview:not(.login)';

test('light-admin semantic token block uses the approved scope and values', () => {
    assert.ok(block.includes(`${light} {`), 'token block uses the light full-admin scope');
    for (const token of [
        '--nt-admin-font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;',
        '--nt-admin-ink: #26344c;',
        '--nt-admin-link: #3657b3;',
        '--nt-admin-canvas: #f6f8fc;',
        '--nt-admin-surface: #fff;',
        '--nt-admin-line: #e2e9f3;',
        '--nt-admin-control-bg: #fff;',
        '--nt-admin-control-ink: #26344c;',
        '--nt-admin-control-border: #a8b6c8;',
        '--nt-admin-primary: #3657b3;',
        '--nt-admin-primary-ink: #fff;',
        '--nt-admin-danger: #a12637;',
        '--nt-admin-danger-border: #d9a0a5;',
        '--nt-admin-connect: #167d6e;',
        '--nt-admin-connect-bg: #eaf9f4;',
        '--nt-admin-tab-active-bg: #eef2ff;',
        '--nt-admin-tab-active-ink: #253f88;',
        '--nt-admin-tab-active-border: #c4d2ff;',
        '--nt-admin-page-title-size: 25px;',
        '--nt-admin-page-title-mobile-size: 24px;',
        '--nt-admin-control-height: 36px;',
        '--nt-admin-control-height-touch: 44px;',
        '--nt-admin-control-radius: 6px;',
        '--nt-admin-control-padding: 7px 12px;',
        '--nt-admin-tab-padding: 8px 14px;',
        '--nt-admin-tab-radius: 6px;',
        '--nt-admin-panel-radius: 11px;',
        '--nt-admin-panel-padding: 19px;',
        '--nt-admin-panel-padding-wide: 20px;',
        '--nt-admin-panel-head-padding: 20px 26px 14px;',
        '--nt-admin-column-padding: 27px 30px 50px;',
        '--nt-admin-column-padding-mobile: 14px 16px 24px;'
    ]) {
        assert.ok(block.includes(token), `token exists: ${token}`);
    }
});

test('page title, tab and control tokens are used by the new rules', () => {
    assert.match(block, /font-size:\s*var\(--nt-admin-page-title-size\)\s*!important/);
    assert.match(block, /font-size:\s*var\(--nt-admin-page-title-mobile-size\)\s*!important/);
    assert.match(block, /min-height:\s*var\(--nt-admin-tab-height\)\s*!important/);
    assert.match(block, /padding:\s*var\(--nt-admin-tab-padding\)\s*!important/);
    assert.match(block, /min-height:\s*var\(--nt-admin-control-height\)\s*!important/);
    assert.match(block, /padding:\s*var\(--nt-admin-control-padding\)\s*!important/);
    for (const selector of [
        '#ntSummaryDashboard .nt-summary-head h2',
        '#ntSessionPolicyPanel .nt-policy-head h2',
        '#ntAccessPanel .nt-vault-head h2',
        '#ntSettingsPanel .nt-vault-head h2',
        '#ntVaultPanel .nt-vault-head h2',
        '#ntLiveSessionsPanel .nt-live-head h2',
        '#ntSessionAuditWorkspace .nt-audit-toolbar h2',
        '#p1title .fs-4',
        '#p2title h1',
        '#p4title > .fs-4',
        '#p5title > .fs-4',
        '#p6title > .fs-4'
    ]) {
        assert.ok(block.includes(selector), `title selector present: ${selector}`);
    }
    for (const selector of [
        '.nt-device-tab',
        '.nt-policy-tab',
        '.nt-vault-tab',
        '#ntSessionAuditWorkspace [role="tab"]',
        '#EventsSummary',
        '#EventsLive',
        '#EventsReport',
        '#MainSubMenu .topbar_td',
        '#MeshSubMenu .topbar_td',
        '#UserSubMenu .topbar_td',
        '#UsersSubMenu .topbar_td',
        '#ServerSubMenu .topbar_td'
    ]) {
        assert.ok(block.includes(selector), `tab selector present: ${selector}`);
    }
    for (const selector of [
        '#AddDevicesButton',
        '#ntAddGroupButton',
        '#ntEnforceCmdButton',
        '#ntAgentInstallerButton',
        '#UserNewAccountButton',
        '#UsersSelectAllButton',
        '#UsersGroupActionButton',
        '.nt-group-action-btn',
        '.nt-group-device-btn',
        '.nt-summary-btn',
        '.nt-vault-btn',
        '.nt-device-connect',
        '.nt-settings-icon-btn',
        '#ntSessionPolicyPanel #ntPolicySave'
    ]) {
        assert.ok(block.includes(selector), `button selector present: ${selector}`);
    }
});

test('dark preview keeps the warm graphite palette and covers the new controls', () => {
    assert.ok(block.includes(`${dark} {`), 'dark preview scope present');
    for (const token of [
        '--connect-bg: #242322;',
        '--connect-surface: #302e2c;',
        '--connect-raised: #393633;',
        '--connect-ink: #f4f0eb;',
        '--connect-muted: #d0c7bd;',
        '--connect-line: #625b54;',
        '--connect-action: #d3c1ff;',
        '--connect-action-bg: #493f52;'
    ]) {
        assert.ok(block.includes(token), `dark palette token exists: ${token}`);
    }
    for (const selector of ['#p2', '#p4', '#p5', '#p6', '#notifiyBox.notifiyBox', '.dropdown-menu', '.modal:not(#xxAddAgentModal)', '.UserCheckbox']) {
        assert.ok(block.includes(selector), `dark coverage selector present: ${selector}`);
    }
    assert.match(block, /#ntAdminBrand img\s*\{[^}]*background:\s*transparent/s);
    assert.match(block, /@media \(prefers-color-scheme: dark\)\s*\{[\s\S]*?body\.login#body\s*\{[\s\S]*?background:\s*#242322/s);
});

test('full-admin appearance control is no longer force-hidden while the shared base rule remains', () => {
    assert.match(css, /#ntConnectAppearance\s*\{\s*display:\s*none\s*;\s*\}/);
    assert.doesNotMatch(css, /body\.nt-full-admin\s+#ntConnectAppearance\s*\{\s*display:\s*none\s*!important;\s*\}/);
    assert.match(block, /body\.nt-full-admin:not\(\.login\):not\(:is\(\.nt-connect-dark\.nt-admin-dark-preview\)\) #ntConnectAppearance\s*\{\s*display:\s*inline-flex\s*!important/s);
    assert.match(block, /body\.nt-full-admin\.nt-connect-dark\.nt-admin-dark-preview:not\(\.login\) #ntConnectAppearance\s*\{[^}]*background:\s*var\(--connect-raised\)/s);
});

test('light shell rules are not wrapped in min-width: 851px and detector patterns stay clean', () => {
    const matches = [...css.matchAll(/@media\s*\(min-width\s*:\s*851px\)/g)];
    assert.equal(matches.length, 1, 'only the pre-existing desktop header refinement uses min-width: 851px');
    assert.doesNotMatch(block, /@media\s*\(min-width\s*:\s*851px\)/);
    assert.doesNotMatch(css, /font-family\s*:\s*Inter\b/i);
    assert.doesNotMatch(css, /transition\s*:[^;{}]*\bwidth\b/i);
    assert.match(block, /grid-template-columns:\s*repeat\(3, minmax\(0, 1fr\)\)\s*!important/);
    assert.match(block, /grid-template-columns:\s*repeat\(2, minmax\(0, 1fr\)\)\s*!important/);
    assert.match(block, /grid-template-columns:\s*minmax\(0, 1fr\)\s*!important/);
    assert.match(block, /@media \(max-width: 850px\), \(pointer: coarse\)\s*\{/);
    assert.match(block, /body\.nt-full-admin:not\(\.nt-operator-view\):not\(\.login\) #p1title > \.fs-4\s*\{[^}]*flex:\s*1 1 auto;[^}]*flex-wrap:\s*wrap;[^}]*gap:\s*8px;[^}]*padding-top:\s*18px;/s);
    assert.match(block, /\.nt-device-page-title\s*\{[^}]*margin-right:\s*auto;/s);
    assert.match(block, /#ntServerStatsSummary \.nt-server-stats-eyebrow\s*\{\s*display:\s*none\s*!important;/);
    assert.match(block, /#ntServerStatsSummary \.nt-server-stats-grid\s*\{[^}]*grid-template-columns:\s*repeat\(4, minmax\(0, 1fr\)\)\s*!important/s);
    assert.match(block, /#ntServerStatsSummary \.nt-server-stats-grid\s*\{[^}]*grid-template-columns:\s*repeat\(2, minmax\(0, 1fr\)\)\s*!important/s);
    assert.match(block, /body\.nt-full-admin:not\(\.nt-operator-view\):not\(\.login\) #column_l\s*\{[^}]*padding:\s*var\(--nt-admin-column-padding, 27px 30px 50px\)\s*!important/s);
    assert.match(block, /@media \(max-width: 850px\)\s*\{\s*body\.nt-full-admin:not\(\.nt-operator-view\):not\(\.login\) #column_l\s*\{[^}]*padding:\s*var\(--nt-admin-column-padding-mobile, 14px 16px 24px\)\s*!important/s);
});

test('live audit CSS fixes cover titles, cards, scrollbars, summary tabs, Session Audit, Live, My Files and clock', () => {
    // 1. Title rows.
    assert.match(block, /#p1title, #p2title, #p3title, #p4title, #p5title, #p6title, #p30title, #p31title\)\s*\{[^}]*padding-bottom:\s*10px\s*!important/s);
    // 2. Card meta in-flow actions, icon-only Connect, reset top padding.
    assert.match(block, /\.nt-device-card-top\s*\{[^}]*padding-right:\s*0\s*!important/s);
    assert.match(block, /\.nt-device-card-meta\s*\{[^}]*flex-wrap:\s*nowrap\s*!important;[^}]*align-items:\s*center\s*!important;[^}]*gap:\s*6px\s*!important/s);
    assert.match(block, /\.nt-device-card-meta > \.nt-device-platform\s*\{[^}]*flex:\s*1 1 auto\s*!important;[^}]*text-overflow:\s*ellipsis\s*!important/s);
    assert.match(block, /\.nt-device-card-meta > :is\(\.nt-device-edit, \.nt-webapp-groups, \.nt-device-connect\):not\(#p1title #AddDevicesButton\)\s*\{[^}]*position:\s*static\s*!important/s);
    // 3. Scrollbars.
    for (const token of [
        'scrollbar-color: #75879e #f4f7fc;',
        'scrollbar-color: #777067 #302e2c;',
        'background: #75879e !important;',
        'background: #777067 !important;',
        '--nt-bg: #f4f7fc;',
        '--nt-bg: #302e2c;'
    ]) {
        assert.ok(block.includes(token), `scrollbar token present: ${token}`);
    }
    assert.doesNotMatch(block, /#091525|#32435a/i, 'no legacy navy scrollbar colors in the new CSS');
    assert.doesNotMatch(block, /#6b6b6b|\boutset\b/i, 'no native grey/outset borders in the new CSS');
    // 4. Summary sub-tabs.
    assert.ok(block.includes('#column_l > #EventsSubMenuSpan.nt-summary-subtabs'));
    assert.match(block, /#column_l > #EventsSubMenuSpan\.nt-summary-subtabs #EventsSubMenu\s*\{[^}]*display:\s*inline-flex\s*!important;[^}]*gap:\s*6px;/s);
    assert.match(block, /#column_l > #EventsSubMenuSpan\.nt-summary-subtabs \.topbar_td_end\s*\{\s*display:\s*none\s*!important;\s*\}/);
    assert.match(block, /#EventsSummary,\s*#EventsLive,\s*#EventsReport/);
    // 5. Session Audit.
    assert.ok(block.includes('#ntSessionAuditWorkspace .nt-audit-filters > label'));
    assert.ok(block.includes('#ntSessionAuditWorkspace .nt-audit-tabs button'));
    assert.ok(block.includes('padding: 10px 0 0 !important;'));
    assert.ok(block.includes('font-weight: 700 !important;'));
    assert.match(block, /\[data-ssh-replay-play\], \[data-gui-replay-play\], \[data-replay-play\]/);
    assert.match(block, /#ntSessionAuditWorkspace \.nt-ssh-replay-toolbar > span\s*\{[^}]*margin-left:\s*auto\s*!important;[^}]*white-space:\s*nowrap\s*!important/s);
    assert.match(block, /@media \(max-width: 700px\)\s*\{[^}]*#ntSessionAuditWorkspace \.nt-ssh-replay-toolbar > span\s*\{[^}]*flex-basis:\s*100%\s*!important/s);
    // 6. Live Sessions.
    assert.match(block, /#ntLiveSessionsPanel \.nt-live-head-actions\s*\{[^}]*display:\s*flex\s*!important;[^}]*flex-direction:\s*row\s*!important;[^}]*align-items:\s*center\s*!important/s);
    // 7. My Files.
    assert.match(block, /\.nt-file-icon\s*\{[^}]*display:\s*inline-flex\s*!important;[^}]*width:\s*20px\s*!important;[^}]*margin:\s*0 8px 0 0\s*!important/s);
    assert.match(block, /\.nt-file-icon-1, \.nt-file-icon-2\)\s*\{\s*color:\s*#3657b3\s*!important;/);
    assert.match(block, /\.nt-file-icon-4\)\s*\{\s*color:\s*#7254b1\s*!important;/);
    assert.match(block, /\.nt-file-icon-5, \.nt-file-icon-6\)\s*\{\s*color:\s*#52657d\s*!important;/);
    for (const color of ['#3657b3', '#7254b1', '#52657d', '#d3c1ff', '#b9a2e6', '#d0c7bd']) {
        assert.ok(block.includes(color), `file icon palette present: ${color}`);
    }
    assert.match(block, /\.fileIcon1, \.fileIcon2, \.fileIcon3, \.fileIcon4, \.fileIcon5, \.fileIcon6\)\s*\{\s*background-image:\s*none\s*!important;\s*\}/s);
    assert.match(block, /#p5 #p5sortdropdown\s*\{[^}]*min-width:\s*170px\s*!important/s);
    assert.match(css, /body:not\(\.login\):not\(\.nt-full-admin\)\s*::-webkit-scrollbar-track\s*\{\s*background:\s*var\(--nt-bg\);\s*\}/);
    assert.doesNotMatch(css, /body:not\(\.login\)\s*::-webkit-scrollbar-track\s*\{\s*background:\s*var\(--nt-bg\);\s*\}/);
    // 8. Top clock and collapsed footer.
    assert.match(block, /\.nt-top-clock\s*\{[^}]*color:\s*#52657d\s*!important/s);
    assert.match(block, /#ntFooterClock\.nt-top-clock,\s*body\.nt-full-admin\.nt-connect-dark\.nt-admin-dark-preview:not\(\.login\) \.nt-top-clock\s*\{\s*color:\s*#d0c7bd\s*!important;\s*\}/s);
    assert.match(block, /@media \(max-width: 1100px\)\s*\{\s*body\.nt-full-admin:not\(\.nt-operator-view\):not\(\.login\) \.nt-top-clock\s*\{\s*display:\s*none\s*!important;\s*\}/s);
    assert.match(block, /body\.nt-full-admin\.fullscreen\.nofooter:not\(\.login\):has\(#page_leftbar nav\) #container\s*\{\s*grid-template-rows:\s*65px 38px auto 0;\s*\}/);
    assert.doesNotMatch(block, /grid-template-rows:\s*(?:65|56)px[^;}]*!important/);
});

test('final all-pages audit CSS covers the reported findings without legacy navy/native colours', () => {
    const marker = '/* ============================================================\n   Final all-pages live audit fixes.';
    const finalStart = css.indexOf(marker);
    assert.ok(finalStart >= 0, 'final audit CSS block exists');
    const finalBlock = css.slice(finalStart);
    for (const forbidden of ['#091525', '#32435a', '#172336', '#111c2b', '#3d8bd0', '#6b6b6b', 'outset']) {
        assert.equal(block.includes(forbidden), false, `audit CSS must not contain ${forbidden}`);
    }
    for (const required of [
        '#xxAddAgentModal .form-floating > label::after',
        'background-color: transparent !important;',
        '#p4hname, #p4hemail, #p4hp1, #p4hp2',
        'color: #b42318 !important;',
        'color: #ffb7bd !important;',
        '.nt-mfa-enroll-title span',
        'color: #8a4b00 !important;',
        'color: #ffd28a !important;',
        '#ntCreateMfaSecret, .nt-mfa-secret-row code',
        'max-height: calc(100vh - 32px) !important;',
        ':is([id^="p"][id$="title"]',
        'border-bottom-color: #e2e9f3 !important;',
        'border-bottom-color: var(--connect-line) !important;',
        '#ntSessionAuditWorkspace .nt-audit-duration',
        '#MainUserState',
        '#ServerSubMenuSpan, #ServerSubMenu',
        '#p15 #consoleTable',
        '#p15 #p15consoleText',
        '#p15 #id_p15consoleClear',
        '#p60 #p60report',
        '#ntUserAccessGroups',
        '--connect-select-arrow: url("data:image/svg+xml',
        'background-position: right 12px center !important;',
        'background-size: 14px 14px !important;',
        '#ntSummaryDashboard .nt-summary-panel-wide',
        'grid-column: 1 / -1 !important;',
        'grid-template-columns: repeat(24, minmax(0, 1fr)) !important;',
        'table-layout: fixed !important;',
        '#p2 #p2meshes',
        '#ntSessionAuditWorkspace .nt-audit-recording-copy span',
        'background-image: linear-gradient(145deg, #393633, #302e2c) !important;',
        'right: 12px !important;',
        'top: 56px !important;',
        '#ntCreateGroupBtn',
        '#ntSettingsPanel h3',
        '#userDropdownImage[src="images/user-256.png"]',
        '#p2AccountImage[src="images/user-256.png"]',
        'background-size: 36px 36px !important;',
        'grid-template-rows: 65px 38px auto 0;'
    ]) {
        assert.ok(block.includes(required), `audit CSS includes ${required}`);
    }
    assert.doesNotMatch(finalBlock, /grid-template-rows:\s*(?:65|56)px[^;}]*!important/);
});

test('latest live UI fixes cover replay, live cards, vault stacking, gear, account, server and settings', () => {
    const marker = '/* ============================================================\n   Latest user-reported UI audit fixes.';
    const start = css.indexOf(marker);
    assert.ok(start >= 0, 'latest fixes CSS block exists');
    const latest = css.slice(start);
    for (const forbidden of ['#091525', '#32435a', '#172336', '#111c2b', '#3d8bd0', '#6b6b6b', 'outset']) {
        assert.equal(latest.includes(forbidden), false, `latest fixes CSS must not contain ${forbidden}`);
    }
    for (const required of [
        '#ntSessionAuditWorkspace :is(.nt-ssh-replay-toolbar, .nt-gui-replay-toolbar)',
        'margin-bottom: 10px !important;',
        '#ntSessionAuditWorkspace .nt-ssh-replay-screen',
        'background: #242322 !important;',
        'background: #1f1e1d !important;',
        'padding: 16px 18px !important;',
        'border: 1px solid #625b54 !important;',
        'border-radius: 8px !important;',
        '#ntSessionAuditWorkspace .nt-gui-replay iframe',
        '#ntLiveSessionsPanel .nt-live-empty-icon',
        '#ntLiveSessionsPanel :is(.nt-live-head, .nt-live-body, .nt-live-history, .nt-live-foot)',
        'margin: 0 0 14px !important;',
        'padding: 20px 26px 14px !important;',
        'padding: 24px !important;',
        'padding: 14px 20px !important;',
        'grid-template-rows: auto auto !important;',
        'align-content: start !important;',
        'min-height: 320px;',
        'max-height: 420px;',
        '#p4toolbarActions #usersListToolbarSettings',
        'width: 18px !important;',
        'height: 18px !important;',
        'margin: 0 6px !important;',
        '#p2 #p2AccountImageFrame',
        'float: none !important;',
        'flex-direction: row !important;',
        'padding: 12px 16px !important;',
        'background-size: 36px 36px !important;',
        '#p2 :is(#p2AccountSecurity, #p2AccountActions)',
        'padding: 20px !important;',
        '#p2 #p2info > strong',
        '#p6 #p6info > strong',
        '#p6 #serverStats :is(#serverCpuChartView, #serverMemoryChartView, #serverDiskChartView)',
        'grid-template-columns: repeat(3, minmax(0, 1fr)) !important;',
        '#p6 #serverStats .chartViewCanvas',
        '#p6 #serverStatsTable > div:first-child',
        '#p6 #serverStatsTable table.serverStateTableCell:not(#p1title #AddDevicesButton)',
        '#p6 #p2ServerActions > div > div > a',
        'grid-template-columns: repeat(2, minmax(0, 1fr)) !important;',
        '#ntSettingsPanel .nt-settings-card',
        'border-top: 1px solid var(--settings-line) !important;'
    ]) {
        assert.ok(latest.includes(required), `latest fixes CSS includes ${required}`);
    }
    assert.doesNotMatch(latest, /grid-template-rows:\s*(?:65|56)px[^;}]*!important/);
});

console.log('Build CSS source contract checks passed.');
