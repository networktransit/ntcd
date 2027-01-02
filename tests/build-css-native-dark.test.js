'use strict';
// Real Chrome checks for Batch 2 native page reskin, the Batch 5 admin
// appearance pill, dark-preview coverage and the optional dark login.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const root = path.join(__dirname, '..');
const css = fs.readFileSync(path.join(root, 'modules/meshcentral/public/styles/custom.css'), 'utf8');
const bootstrap = fs.readFileSync(path.join(root, 'node_modules/bootstrap/dist/css/bootstrap.min.css'), 'utf8');
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const launch = () => chromium.launch({ ...(fs.existsSync(CHROME) ? { executablePath: CHROME } : {}), headless: true });
const NO_TRANSITIONS = 'html body:not(.login):not(.unused1):not(.unused2):not(.unused3) *, html body:not(.login):not(.unused1):not(.unused2):not(.unused3) *::before, html body:not(.login):not(.unused1):not(.unused2):not(.unused3) *::after, html body.login * { transition: none !important; animation: none !important; }';

const FULL_FIXTURE = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<style>${bootstrap}</style><style>${css}</style><style>${NO_TRANSITIONS}</style></head>
<body class="night fullscreen nt-full-admin nt-role-resolved nt-admin-drawer-ready">
<div id="masthead"><div class="masthead-right">
  <button id="ntConnectAppearance" type="button" aria-pressed="false">Dark</button>
</div></div>
<div id="page_leftbar"><div id="ntAdminBrand"><img src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='1200' height='450'/%3E" alt="Connect Secure Access"></div><nav></nav></div>
<div id="column_l">
  <section id="ntServerStatsSummary">
    <div class="nt-server-stats-head"><div><span class="nt-server-stats-eyebrow">MY SERVER</span><h2>Server Statistics</h2></div><span class="nt-server-stats-updated">Updated now</span></div>
    <div class="nt-server-stats-grid">
      ${[1, 2, 3, 4].map(n => `<article class="nt-server-stat-card"><div class="nt-server-stat-top"><span class="nt-server-stat-icon">i</span><span class="nt-server-stat-label">Metric ${n}</span></div><strong class="nt-server-stat-value">42<small>%</small></strong><div class="nt-server-stat-sub">Sub ${n}</div></article>`).join('')}
    </div>
  </section>
  <div id="p2" class="nt-native-page">
    <div id="p2title"><h1>My Account</h1></div>
    <div id="p2info">
      <div id="p2AccountSecurity"><p><strong>Account security</strong></p><a id="p2SecurityLink" href="#">Manage authenticator app</a></div>
      <div id="p2AccountActions"><p><strong>Account actions</strong></p><a id="p2ActionsLink" href="#">Change password</a></div>
      <label for="p2field">Display name</label><input id="p2field" type="text" placeholder="Name">
      <button type="button" id="p2NewGroup" class="btn btn-primary btn-sm">New</button>
      <div id="p2logintokens"><table><thead><tr><th>Token</th><th>Created</th></tr></thead><tbody><tr><td>cli</td><td>1/1/2027</td></tr></tbody></table></div>
      <div id="p2meshes"><div class="card"><div class="card-header">Device Groups</div><div class="card-body">IT</div></div></div>
    </div>
  </div>
  <div id="p4" class="nt-native-page">
    <div id="p4title"><div class="fs-4 fw-bold">Users Account</div></div>
    <table class="pTable"><tr><td id="p4toolbarActions" class="style14 d-flex align-items-center flex-wrap p-1">
      <div class="d-flex align-items-center">
        <input type="button" id="UsersSelectAllButton" class="btn btn-secondary btn-sm me-1" value="Select All">
        <input type="button" id="UsersGroupActionButton" class="btn btn-primary btn-sm me-1" disabled value="Group Action">
        <input type="button" id="UserNewAccountButton" class="btn btn-success btn-sm me-1" value="New Account...">
        <div class="btn-group me-1 mobileActionDropdown">
          <button type="button" id="p4More" class="btn btn-secondary btn-sm">More</button>
          <div class="dropdown-menu show" style="display:block"><button type="button" class="dropdown-item" id="p4DropdownItem">Broadcast</button><button type="button" class="dropdown-item">Settings</button></div>
        </div>
        <input id="UserSearchInput" type="search" class="form-control-sm me-1" aria-label="Filter users" placeholder="Filter">
      </div>
    </td></tr></table>
    <div id="p3users"><table class="table table-hover">
      <thead><tr><th>Name</th><th>Device Groups</th></tr></thead>
      <tbody>
        <tr><td class="userTableHeader" colspan="2">Online Users</td></tr>
        <tr><td><span class="baricon"><i class="fa-solid fa-user"></i></span><input class="UserCheckbox form-check-input" type="checkbox" checked> admin <a id="p4UserLink" href="mailto:admin@example.com">admin@example.com</a></td><td>0</td></tr>
        <tr><td><input class="UserCheckbox form-check-input" type="checkbox"> adib <a href="mailto:adib@example.com">adib@example.com</a></td><td>1</td></tr>
      </tbody>
    </table></div>
  </div>
  <div id="p5" class="nt-native-page">
    <div id="p5title"><div class="fs-4 fw-bold">My Files</div></div>
    <table id="p5toolbar"><tr><td id="p5filehead" class="d-flex align-items-center">
      <div id="p5rightOfButtons"></div>
      <div class="m-1 d-flex align-items-center">
        <input type="button" id="p5UploadButton" class="btn btn-primary btn-sm me-1" value="Upload">
        <input type="button" id="p5DisabledButton" class="btn btn-secondary btn-sm me-1" disabled value="Delete">
      </div>
    </td></tr><tr><td id="p5filesubhead" class="d-flex align-items-center">
      <span id="p5currentpath">My Files</span>
      <div class="ms-auto"><select id="p5sortdropdown"><option>Sort by name</option></select></div>
    </td></tr></table>
    <div id="p5filetable"><span id="p5files"><div class="filelist"><i></i><a id="p5FileLink" href="#">report.txt</a><span class="fsize">2 KB</span></div></span></div>
    <table id="p5toolbarBottom"><tr><td class="style6"><span id="p5bottomstatus"></span></td></tr></table>
  </div>
  <div id="p6" class="nt-native-page">
    <div id="p6info">
      <div id="p6title"><div class="fs-4 fw-bold">My Server</div><img id="MainMeshImage" src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='10'/%3E" alt=""></div>
      <div id="p2ServerActions"><p><strong>Server actions</strong></p><div><a id="p6BackupLink" href="#">Download server backup</a></div></div>
      <div id="serverStats"><table><tr><th>CPU</th><td>42%</td></tr></table></div>
      <div id="serverStatsTable"><table class="userTableHeader"><thead><tr><th>Stat</th><th>Value</th></tr></thead><tbody><tr><td>Memory</td><td>12%</td></tr></tbody></table></div>
      <div id="serverWarningsDiv" style="display:block"><strong>Server Warnings</strong></div>
    </div>
  </div>
  <div id="p3">
    <div id="p3title"><div class="fs-4 fw-bold">My Events</div></div>
    <div id="p3events"><table class="table table-hover p3eventsTable"><tbody>
      <tr><td colspan="4" class="DevSt">1/2/2027</td></tr>
      <tr><td style="width:18px"></td><td class="g1">&nbsp;</td><td class="style10">10:00 - admin → Device connected</td></tr>
    </tbody></table></div>
  </div>
  <section id="ntSummaryDashboard" class="nt-summary-dashboard">
    <div class="nt-summary-head"><h2>Access Summary</h2></div>
    <div class="nt-summary-controls"><select class="nt-summary-range-select" aria-label="Summary time range"><option>Last 30 days</option></select></div>
    <div class="nt-summary-panel"><div class="nt-summary-panel-head"><h3>Most Accessed Targets</h3></div></div>
    <button type="button" id="sumRefresh" class="nt-summary-btn">Refresh</button>
    <button type="button" id="sumPrimary" class="nt-summary-btn is-primary">Download HTML Report</button>
  </section>
  <section id="ntSessionAuditWorkspace" class="nt-audit-workspace">
    <header class="nt-audit-toolbar"><h2>Recorded sessions</h2></header>
    <div class="nt-audit-tabs" role="tablist">
      <button type="button" role="tab" id="auditTabActive" class="is-active" aria-selected="true">Activity</button>
      <button type="button" role="tab" id="auditTabInactive" aria-selected="false">Metadata</button>
    </div>
  </section>
</div>
<section id="ntSessionPolicyPanel">
  <header class="nt-policy-head"><h2>Session Policy</h2></header>
  <div class="nt-policy-layout"><div class="nt-policy-list"><button type="button" class="nt-policy-tab is-active" aria-selected="true">Global</button></div><div class="nt-policy-editor"><div class="nt-policy-actions"><button type="button" class="nt-vault-btn is-primary" id="ntPolicySave">Save Policy</button></div></div></div>
</section>
<section id="ntAccessPanel">
  <header class="nt-vault-head"><h2>Just-in-Time Access</h2><div class="nt-vault-head-actions"><button type="button" class="nt-vault-btn" id="accessRefresh">Refresh</button></div></header>
</section>
<section id="ntSettingsPanel">
  <header class="nt-vault-head"><h2>Settings</h2></header>
  <div class="nt-settings-card"><div class="nt-settings-card-head"><div><h3>Network</h3></div></div><button type="button" class="nt-settings-icon-btn" aria-label="Edit">✎</button></div>
</section>
<section id="ntVaultPanel">
  <header class="nt-vault-head"><h2>Credential Vault</h2></header>
  <div class="nt-vault-tabs"><button type="button" class="nt-vault-tab is-active" aria-selected="true">Credentials</button></div>
</section>
<section id="ntLiveSessionsPanel">
  <header class="nt-live-head"><h2>Live Sessions</h2></header>
</section>
<div id="notifiyBox" class="notifiyBox" style="display:block">
  <div class="customScroll" style="max-height:170px;overflow-y:auto;margin:5px">
    <button type="button" id="notifyRemoveAll">Clear all</button>
    <div id="notifyx1" class="notification">
      <button type="button" data-notification-action="clear" aria-label="Clear this notification"><b aria-hidden="true">X</b></button>
      <button type="button" data-notification-action="select"><b>ntcd</b>: Two factor authentication enabled</button>
      <div style="margin-left:5px;margin-bottom:5px;color:gray;font-size:10px">1/1/2027, 10:00:00 AM</div>
    </div>
  </div>
</div>
<div class="modal" id="genericModal" style="display:block;position:static">
  <div class="modal-dialog"><div class="modal-content">
    <div class="modal-header"><h5 class="modal-title">Edit item</h5></div>
    <div class="modal-body"><label for="modalField">Name</label><input id="modalField" type="text" placeholder="Name"><div class="form-check"><input class="form-check-input" type="checkbox" id="RealNameCheckBox"><label class="form-check-label" for="RealNameCheckBox">OS Name</label></div></div>
    <div class="modal-footer"><button type="button" id="modalCancel" class="btn btn-secondary">Cancel</button><button type="button" id="modalOk" class="btn btn-primary">OK</button></div>
  </div></div>
</div>
<div class="form-check" style="display:inline-flex"><input class="form-check-input" type="checkbox" id="autoConnectDesktopCheckbox"><label for="autoConnectDesktopCheckbox">Auto</label></div>
</body></html>`;

const ROLE_FIXTURE = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<style>${bootstrap}</style><style>${css}</style><style>${NO_TRANSITIONS}</style></head>
<body class="night nt-operator-view nt-role-resolved">
<div id="masthead"><div class="masthead-right"><button id="ntConnectAppearance" type="button" aria-pressed="false">Dark</button></div></div>
<section id="ntSessionPolicyPanel"><header class="nt-policy-head"><h2>Session Policy</h2></header><div class="nt-policy-tabs"><button type="button" class="nt-policy-tab is-active" aria-selected="true">Global</button></div></section>
<section id="ntVaultPanel"><header class="nt-vault-head"><h2>Credential Vault</h2></header></section>
<div id="devListToolbarSpan">
  <input id="SearchInput" placeholder="Search devices">
  <div id="devListToolbarSort">Sort <select id="sortselect" aria-label="Sort devices"><option>Group</option></select></div>
</div>
<div id="ntDeviceDashboard"><button type="button" class="nt-device-tab is-active" aria-pressed="true">All</button>
  <div class="nt-device-card"><span class="nt-device-status is-online">Online</span><span class="nt-device-status is-offline">Offline</span><span class="nt-device-status is-agentless-off">Unreachable</span></div>
</div>
<div id="xxAddAgentModal" class="modal show" style="display:block"><div class="modal-dialog"><div class="modal-content"><div class="modal-body">
  <div class="nt-access-editor">
    <div class="nt-access-target"><span class="nt-access-badge">Device</span> Host</div>
    <p class="nt-ssh-intro">This target requires an approved access grant.</p>
    <label class="nt-ssh-field">Reason<textarea id="ntAccReqReason" class="form-control" placeholder="Explain why you need access"></textarea></label>
    <div id="ntAccReqStatus" class="nt-vault-editor-status is-error">Enter a reason.</div>
  </div>
</div></div></div></div>
<button type="button" class="nt-summary-btn" id="roleButton">Refresh</button>
</body></html>`;

const LOGIN_FIXTURE = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<style>${bootstrap}</style><style>${css}</style><style>${NO_TRANSITIONS}</style></head>
<body id="body" class="arg_hide login">
<table id="centralTable"><tr><td id="logincell">
  <div id="loginpanel" style="display:block">
    <form id="loginpanelform">
      <div id="message1" role="alert">Invalid username or password.</div>
      <table>
        <tr><td><label class="nt-login-label" for="username">Username or email</label><input id="username" autocomplete="username" placeholder="Username or email" type="text"></td></tr>
        <tr><td><label class="nt-login-label" for="password">Password</label><input id="password" autocomplete="current-password" placeholder="Password" type="password"></td></tr>
        <tr><td><label class="nt-login-label" for="ntLoginMfaToken">Authenticator code</label><input id="ntLoginMfaToken" placeholder="Authenticator code (6 digits)" type="text"></td></tr>
        <tr><td><input id="loginButton" type="button" value="Log In"></td></tr>
      </table>
      <div id="flink"><a href="#">Forgot password?</a></div>
    </form>
  </div>
  <div id="footer">Terms &amp; Privacy</div>
</td></tr></table>
</body></html>`;

function installMeasure() {
    const rgba = value => {
        const m = String(value).match(/[\d.]+/g);
        if (!m) return [0, 0, 0, 0];
        const n = m.map(Number);
        return [n[0], n[1], n[2], n.length > 3 ? n[3] : 1];
    };
    const over = (fg, bg) => {
        const alpha = fg[3] + bg[3] * (1 - fg[3]);
        if (!alpha) return [0, 0, 0, 0];
        return [0, 1, 2].map(i => (fg[i] * fg[3] + bg[i] * bg[3] * (1 - fg[3])) / alpha).concat(alpha);
    };
    const background = el => {
        const layers = [];
        for (let node = el; node; node = node.parentElement) layers.push(rgba(getComputedStyle(node).backgroundColor));
        return layers.reverse().reduce((bg, fg) => over(fg, bg), [255, 255, 255, 1]);
    };
    const luminance = color => color.slice(0, 3)
        .map(v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; })
        .reduce((sum, value, i) => sum + value * [0.2126, 0.7152, 0.0722][i], 0);
    window.__rgba = rgba;
    window.__lum = luminance;
    window.__measure = selector => {
        const el = document.querySelector(selector);
        if (!el) throw new Error('Missing element ' + selector);
        const s = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        const bg = background(el);
        const fg = over(rgba(s.color), bg);
        const l1 = luminance(fg), l2 = luminance(bg);
        const ph = getComputedStyle(el, '::placeholder');
        return {
            fontSize: parseFloat(s.fontSize), fontWeight: s.fontWeight, padding: s.padding, borderRadius: s.borderRadius,
            color: s.color, backgroundColor: s.backgroundColor, backgroundImage: s.backgroundImage, borderTopColor: s.borderTopColor,
            display: s.display, visibility: s.visibility, opacity: s.opacity, cursor: s.cursor, position: s.position,
            width: r.width, height: r.height, left: r.left, top: r.top, right: r.right, bottom: r.bottom,
            contrast: (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05),
            placeholderColor: ph.color,
            bgLuminance: l2
        };
    };
    window.__measureColor = (selector, pseudo) => {
        const el = document.querySelector(selector);
        if (!el) throw new Error('Missing element ' + selector);
        const s = getComputedStyle(el, pseudo);
        const bg = background(el);
        const fg = over(rgba(s.color), bg);
        const l1 = luminance(fg), l2 = luminance(bg);
        return { color: s.color, background: bg.map(v => Math.round(v)), contrast: (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05) };
    };
}

async function openFixture(browser, fixture, viewport, colorScheme) {
    const page = await browser.newPage({ viewport, colorScheme });
    await page.setContent(fixture);
    await page.evaluate(installMeasure);
    return page;
}

test('native pages #p2/#p4/#p5/#p6 use the Connect light system without hiding functions', async () => {
    const browser = await launch();
    try {
        for (const width of [1270, 390]) {
            const page = await openFixture(browser, FULL_FIXTURE, { width, height: 900 });
            try {
                const touch = width <= 850;
                for (const title of ['#p2title h1', '#p4title > .fs-4', '#p5title > .fs-4', '#p6title > .fs-4']) {
                    const m = await page.evaluate(s => window.__measure(s), title);
                    assert.equal(m.fontSize, width <= 767 ? 24 : 25, `${width} ${title} size`);
                    assert.equal(m.fontWeight, '700', `${width} ${title} weight`);
                }
                for (const root of ['#p2', '#p4', '#p5', '#p6']) {
                    const m = await page.evaluate(s => window.__measure(s), root);
                    assert.equal(m.backgroundColor, 'rgb(246, 248, 252)', `${width} ${root} canvas`);
                    assert.equal(m.color, 'rgb(38, 52, 76)', `${width} ${root} ink`);
                    assert.equal(m.display, 'block', `${width} ${root} remains displayed`);
                }
                const surfaces = [
                    ['#p2 #p2AccountSecurity', 'rgb(255, 255, 255)', 'rgb(226, 233, 243)'],
                    ['#p2 #p2AccountActions', 'rgb(255, 255, 255)', 'rgb(226, 233, 243)'],
                    ['#p2 #p2logintokens table', 'rgb(255, 255, 255)', 'rgb(226, 233, 243)'],
                    ['#p4 #p3users > table', 'rgb(255, 255, 255)', 'rgb(226, 233, 243)'],
                    ['#p5 #p5filehead', 'rgb(255, 255, 255)', 'rgb(226, 233, 243)'],
                    ['#p5 #p5filetable', 'rgb(255, 255, 255)', 'rgb(226, 233, 243)'],
                    ['#p6 #p2ServerActions', 'rgb(255, 255, 255)', 'rgb(226, 233, 243)'],
                    ['#p6 #serverStats', 'rgb(255, 255, 255)', 'rgb(226, 233, 243)']
                ];
                for (const [selector, bg, border] of surfaces) {
                    const m = await page.evaluate(s => window.__measure(s), selector);
                    assert.equal(m.backgroundColor, bg, `${width} ${selector} background`);
                    assert.equal(m.borderTopColor, border, `${width} ${selector} border`);
                    const text = await page.evaluate(s => window.__measureColor(s), selector);
                    assert.ok(text.contrast >= 4.5, `${width} ${selector} contrast ${text.contrast}`);
                }
                for (const header of ['#p2logintokens th', '#p4 #p3users .userTableHeader']) {
                    const m = await page.evaluate(s => window.__measure(s), header);
                    assert.equal(m.backgroundColor, 'rgb(238, 243, 250)', `${width} ${header} light header background`);
                    assert.equal(m.color, 'rgb(52, 74, 103)', `${width} ${header} light header ink`);
                    assert.ok(m.contrast >= 4.5, `${width} ${header} contrast ${m.contrast}`);
                }
                for (const link of ['#p2SecurityLink', '#p4UserLink', '#p5FileLink', '#p6BackupLink']) {
                    const m = await page.evaluate(s => window.__measure(s), link);
                    assert.equal(m.color, 'rgb(54, 87, 179)', `${width} ${link} Connect link`);
                    assert.ok(m.contrast >= 4.5, `${width} ${link} contrast ${m.contrast}`);
                }
                for (const [input, expectedBorder] of [['#p2field', 'rgb(135, 155, 182)'], ['#UserSearchInput', 'rgb(135, 155, 182)'], ['#p5sortdropdown', 'rgb(168, 182, 200)']]) {
                    const m = await page.evaluate(s => window.__measure(s), input);
                    assert.equal(m.backgroundColor, 'rgb(255, 255, 255)', `${width} ${input} light input`);
                    assert.equal(m.color, 'rgb(38, 52, 76)', `${width} ${input} input ink`);
                    assert.equal(m.borderTopColor, expectedBorder, `${width} ${input} input border`);
                    assert.ok(m.height >= (touch ? 44 : 36), `${width} ${input} height ${m.height}`);
                }
                const label = await page.evaluate(() => window.__measure('label[for="p2field"]'));
                assert.equal(label.color, 'rgb(38, 52, 76)', `${width} native label ink`);
                assert.equal(label.fontSize, 12, `${width} native label size`);
                const p2Field = await page.evaluate(() => window.__measure('#p2field'));
                assert.equal(p2Field.placeholderColor, 'rgb(82, 101, 125)', `${width} input placeholder color`);

                for (const selector of ['#UsersSelectAllButton', '#UserNewAccountButton', '#p2NewGroup', '#p5UploadButton', '#p4More']) {
                    const m = await page.evaluate(s => window.__measure(s), selector);
                    assert.equal(m.borderRadius, '6px', `${width} ${selector} radius`);
                    assert.equal(m.fontSize, 13, `${width} ${selector} font-size`);
                    assert.equal(m.fontWeight, '600', `${width} ${selector} weight`);
                    assert.ok(m.height >= (touch ? 44 : 36), `${width} ${selector} height ${m.height}`);
                    assert.ok(m.contrast >= 4.5, `${width} ${selector} contrast ${m.contrast}`);
                }
                const newAccount = await page.evaluate(() => window.__measure('#UserNewAccountButton'));
                assert.equal(newAccount.backgroundColor, 'rgb(54, 87, 179)', 'New Account primary background');
                assert.equal(newAccount.color, 'rgb(255, 255, 255)', 'New Account primary text');
                const selectAll = await page.evaluate(() => window.__measure('#UsersSelectAllButton'));
                assert.equal(selectAll.backgroundColor, 'rgb(255, 255, 255)', 'Select All secondary background');
                assert.equal(selectAll.color, 'rgb(38, 52, 76)', 'Select All secondary text');
                assert.equal(selectAll.borderTopColor, 'rgb(168, 182, 200)', 'Select All secondary border');
                const groupAction = await page.evaluate(() => window.__measure('#UsersGroupActionButton'));
                assert.equal(groupAction.backgroundColor, 'rgb(232, 237, 244)', 'disabled Group Action background');
                assert.equal(groupAction.color, 'rgb(82, 101, 125)', 'disabled Group Action text');
                const toolbarVisible = await page.evaluate(() => ({
                    toolbar: getComputedStyle(document.getElementById('p4toolbarActions')).display,
                    search: getComputedStyle(document.getElementById('UserSearchInput')).display,
                    selectAllVisible: document.getElementById('UsersSelectAllButton').getClientRects().length > 0,
                    newAccountVisible: document.getElementById('UserNewAccountButton').getClientRects().length > 0,
                    securityVisible: document.getElementById('p2AccountSecurity').getClientRects().length > 0,
                    actionsVisible: document.getElementById('p2AccountActions').getClientRects().length > 0
                }));
                assert.notEqual(toolbarVisible.toolbar, 'none', `${width} p4 toolbar displayed`);
                assert.notEqual(toolbarVisible.search, 'none', `${width} users search displayed`);
                assert.equal(toolbarVisible.selectAllVisible, true, `${width} Select All visible`);
                assert.equal(toolbarVisible.newAccountVisible, true, `${width} New Account visible`);
                assert.equal(toolbarVisible.securityVisible, true, `${width} Account security visible`);
                assert.equal(toolbarVisible.actionsVisible, true, `${width} Account actions visible`);
            } finally {
                await page.close();
            }
        }
    } finally {
        await browser.close();
    }
});

test('appearance pill is visible and themed for full admins in light and dark preview', async () => {
    const browser = await launch();
    try {
        for (const width of [1270, 390]) {
            const page = await openFixture(browser, FULL_FIXTURE, { width, height: 900 });
            try {
                const expectedHeight = width <= 850 ? 44 : 36;
                const light = await page.evaluate(() => {
                    const el = document.getElementById('ntConnectAppearance');
                    return { ...window.__measure('#ntConnectAppearance'), parent: el.parentElement.className, tag: el.tagName, pressed: el.getAttribute('aria-pressed') };
                });
                assert.equal(light.parent, 'masthead-right', `${width} pill lives in masthead-right`);
                assert.equal(light.tag, 'BUTTON', `${width} pill is a button`);
                assert.equal(light.display, 'inline-flex', `${width} pill display`);
                assert.equal(light.visibility, 'visible', `${width} pill visible`);
                assert.ok(light.width > 0, `${width} pill has width`);
                assert.equal(light.height, expectedHeight, `${width} pill height`);
                assert.equal(light.borderRadius, '999px', `${width} pill radius`);
                assert.equal(light.backgroundColor, 'rgb(255, 255, 255)', `${width} light pill background`);
                assert.equal(light.color, 'rgb(38, 52, 76)', `${width} light pill text`);
                assert.equal(light.borderTopColor, 'rgb(168, 182, 200)', `${width} light pill border`);
                assert.equal(light.pressed, 'false', `${width} pill starts aria-pressed=false`);
                assert.ok(light.contrast >= 4.5, `${width} light pill contrast`);
                const pressed = await page.evaluate(() => {
                    const el = document.getElementById('ntConnectAppearance');
                    el.setAttribute('aria-pressed', 'true');
                    return window.__measure('#ntConnectAppearance');
                });
                assert.equal(pressed.backgroundColor, 'rgb(238, 242, 255)', `${width} light pressed pill bg`);
                assert.equal(pressed.color, 'rgb(37, 63, 136)', `${width} light pressed pill text`);

                await page.evaluate(() => {
                    document.body.classList.add('nt-connect-dark', 'nt-admin-dark-preview');
                    document.getElementById('ntConnectAppearance').setAttribute('aria-pressed', 'false');
                });
                const dark = await page.evaluate(() => window.__measure('#ntConnectAppearance'));
                assert.equal(dark.display, 'inline-flex', `${width} dark pill display`);
                assert.equal(dark.height, expectedHeight, `${width} dark pill height`);
                assert.equal(dark.backgroundColor, 'rgb(57, 54, 51)', `${width} dark pill background`);
                assert.equal(dark.color, 'rgb(244, 240, 235)', `${width} dark pill text`);
                assert.equal(dark.borderTopColor, 'rgb(98, 91, 84)', `${width} dark pill border`);
                assert.ok(dark.contrast >= 4.5, `${width} dark pill contrast`);
                const darkPressed = await page.evaluate(() => {
                    document.getElementById('ntConnectAppearance').setAttribute('aria-pressed', 'true');
                    return window.__measure('#ntConnectAppearance');
                });
                assert.equal(darkPressed.backgroundColor, 'rgb(73, 63, 82)', `${width} dark pressed pill bg`);
                assert.equal(darkPressed.color, 'rgb(211, 193, 255)', `${width} dark pressed pill text`);
                assert.ok(darkPressed.contrast >= 4.5, `${width} dark pressed pill contrast`);
            } finally {
                await page.close();
            }
        }
    } finally {
        await browser.close();
    }
});

test('operator and auditor themes keep their existing styles and token scope', async () => {
    const browser = await launch();
    try {
        for (const role of ['nt-operator-view', 'nt-operator-view nt-connect-dark', 'nt-auditor', 'nt-auditor nt-connect-dark']) {
            const page = await browser.newPage({ viewport: { width: 1270, height: 900 } });
            await page.setContent(ROLE_FIXTURE.replace('nt-operator-view nt-role-resolved', `${role} nt-role-resolved`));
            await page.evaluate(installMeasure);
            try {
                const state = await page.evaluate(() => {
                    const body = getComputedStyle(document.body);
                    const tab = window.__measure('.nt-policy-tab');
                    const button = window.__measure('#roleButton');
                    const pill = window.__measure('#ntConnectAppearance');
                    return {
                        token: body.getPropertyValue('--nt-admin-ink').trim(),
                        titleSize: window.__measure('#ntVaultPanel .nt-vault-head h2').fontSize,
                        tabPadding: tab.padding,
                        tabBackground: tab.backgroundColor,
                        buttonFontSize: button.fontSize,
                        buttonPadding: button.padding,
                        buttonBorder: button.borderTopColor,
                        pillDisplay: pill.display,
                        pillHeight: pill.height,
                        pillRadius: pill.borderRadius,
                        pillBackground: pill.backgroundColor,
                        pillColor: pill.color
                    };
                });
                assert.equal(state.token, '', `${role} does not receive light-admin tokens`);
                assert.equal(state.titleSize, 28, `${role} keeps 28px desktop titles`);
                assert.equal(state.tabPadding, '6px 10px', `${role} keeps legacy tab padding`);
                assert.notEqual(state.tabBackground, 'rgb(238, 242, 255)', `${role} does not receive light active tab background`);
                assert.notEqual(state.buttonFontSize, 13, `${role} keeps legacy button font-size`);
                assert.notEqual(state.buttonPadding, '7px 12px', `${role} keeps legacy button padding`);
                assert.notEqual(state.buttonBorder, 'rgb(168, 182, 200)', `${role} keeps legacy button border`);
                if (role.startsWith('nt-operator-view')) {
                    assert.equal(state.pillDisplay, 'inline-flex', `${role} keeps operator appearance control`);
                    assert.equal(state.pillHeight, 38, `${role} operator appearance control height unchanged`);
                    assert.notEqual(state.pillRadius, '999px', `${role} operator appearance control keeps its legacy radius`);
                    const styles = await page.evaluate(() => ({
                        sortGap: getComputedStyle(document.querySelector('#sortselect')).marginInlineStart,
                        text: ['.nt-access-target', '.nt-access-badge', '.nt-ssh-intro', '#ntAccReqStatus']
                            .map(selector => [selector, window.__measure(selector).contrast]),
                        darkText: [
                            ...['.is-online', '.is-offline', '.is-agentless-off']
                                .map(selector => [selector, window.__measure(selector).contrast]),
                            ...['#SearchInput', '#ntAccReqReason']
                                .map(selector => [selector, window.__measureColor(selector, '::placeholder').contrast])
                        ]
                    }));
                    assert.equal(styles.sortGap, '8px', 'Sort label has space before its dropdown');
                    const text = role.includes('nt-connect-dark') ? styles.text.concat(styles.darkText) : styles.text;
                    for (const [selector, contrast] of text) {
                        assert.ok(contrast >= 4.5, `${role} ${selector} contrast ${contrast}`);
                    }
                } else {
                    assert.equal(state.pillDisplay, 'none', `${role} auditor appearance control stays hidden`);
                }
            } finally {
                await page.close();
            }
        }
    } finally {
        await browser.close();
    }
});

test('dark preview covers custom workspaces, native pages, dialogs, dropdowns, notification, checkboxes and branding', async () => {
    const browser = await launch();
    try {
        const page = await openFixture(browser, FULL_FIXTURE, { width: 1270, height: 900 });
        try {
            // An html dark preference alone (OS/upstream night mode) must not enable admin dark preview.
            await page.evaluate(() => document.documentElement.setAttribute('data-bs-theme', 'dark'));
            const defaultLight = await page.evaluate(() => ({
                body: window.__measure('body'),
                p2: window.__measure('#p2'),
                summary: window.__measure('#ntSummaryDashboard .nt-summary-panel'),
                pill: window.__measure('#ntConnectAppearance')
            }));
            assert.equal(defaultLight.body.backgroundColor, 'rgb(246, 248, 252)', 'default admin shell stays light');
            assert.equal(defaultLight.p2.backgroundColor, 'rgb(246, 248, 252)', 'default native page stays light');
            assert.equal(defaultLight.summary.backgroundColor, 'rgb(255, 255, 255)', 'default summary panel stays light');
            assert.equal(defaultLight.pill.backgroundColor, 'rgb(255, 255, 255)', 'default appearance pill stays light');

            await page.evaluate(() => document.body.classList.add('nt-connect-dark', 'nt-admin-dark-preview'));

            const shell = await page.evaluate(() => ({
                body: window.__measure('body'),
                brand: window.__measure('#ntAdminBrand img'),
                masthead: window.__measure('#masthead')
            }));
            assert.equal(shell.body.backgroundColor, 'rgb(36, 35, 34)', 'dark body background');
            assert.equal(shell.body.color, 'rgb(244, 240, 235)', 'dark body ink');
            assert.equal(shell.masthead.backgroundColor, 'rgb(48, 46, 44)', 'dark masthead');
            assert.equal(shell.brand.backgroundColor, 'rgba(0, 0, 0, 0)', 'brand wordmark no white sticker in dark');

            const custom = await page.evaluate(() => ({
                summary: window.__measure('#ntSummaryDashboard'),
                summaryPanel: window.__measure('#ntSummaryDashboard .nt-summary-panel'),
                summaryTitle: window.__measure('#ntSummaryDashboard .nt-summary-head h2'),
                summaryHeading: window.__measure('#ntSummaryDashboard .nt-summary-panel-head h3'),
                summaryButton: window.__measure('#sumRefresh'),
                summaryPrimary: window.__measure('#sumPrimary'),
                vault: window.__measure('#ntVaultPanel'),
                vaultHead: window.__measure('#ntVaultPanel .nt-vault-head'),
                vaultTitle: window.__measure('#ntVaultPanel .nt-vault-head h2'),
                policy: window.__measure('#ntSessionPolicyPanel'),
                policyHead: window.__measure('#ntSessionPolicyPanel .nt-policy-head'),
                policyTitle: window.__measure('#ntSessionPolicyPanel .nt-policy-head h2'),
                policyEditor: window.__measure('#ntSessionPolicyPanel .nt-policy-editor'),
                settings: window.__measure('#ntSettingsPanel'),
                settingsCard: window.__measure('#ntSettingsPanel .nt-settings-card'),
                settingsTitle: window.__measure('#ntSettingsPanel .nt-vault-head h2'),
                access: window.__measure('#ntAccessPanel'),
                accessTitle: window.__measure('#ntAccessPanel .nt-vault-head h2'),
                live: window.__measure('#ntLiveSessionsPanel'),
                liveHead: window.__measure('#ntLiveSessionsPanel .nt-live-head'),
                liveTitle: window.__measure('#ntLiveSessionsPanel .nt-live-head h2'),
                auditToolbar: window.__measure('#ntSessionAuditWorkspace .nt-audit-toolbar'),
                auditTitle: window.__measure('#ntSessionAuditWorkspace .nt-audit-toolbar h2'),
                auditActiveTab: window.__measure('#auditTabActive'),
                auditInactiveTab: window.__measure('#auditTabInactive')
            }));
            assert.equal(custom.summary.backgroundColor, 'rgb(36, 35, 34)');
            assert.equal(custom.summaryPanel.backgroundColor, 'rgb(48, 46, 44)');
            assert.equal(custom.summaryPanel.borderTopColor, 'rgb(98, 91, 84)');
            assert.equal(custom.summaryTitle.color, 'rgb(244, 240, 235)');
            assert.equal(custom.summaryTitle.fontSize, 25);
            assert.equal(custom.summaryHeading.fontSize, 16);
            assert.equal(custom.summaryButton.backgroundColor, 'rgb(57, 54, 51)');
            assert.equal(custom.summaryButton.color, 'rgb(244, 240, 235)');
            assert.equal(custom.summaryPrimary.backgroundColor, 'rgb(211, 193, 255)');
            assert.equal(custom.summaryPrimary.color, 'rgb(36, 32, 40)');
            assert.ok(custom.summaryButton.contrast >= 4.5);
            assert.equal(custom.vault.backgroundColor, 'rgb(36, 35, 34)');
            assert.equal(custom.vaultHead.backgroundColor, 'rgb(48, 46, 44)');
            assert.equal(custom.vaultTitle.color, 'rgb(244, 240, 235)');
            assert.equal(custom.policy.backgroundColor, 'rgb(36, 35, 34)');
            assert.equal(custom.policyTitle.color, 'rgb(244, 240, 235)');
            assert.equal(custom.policyEditor.backgroundColor, 'rgb(48, 46, 44)');
            assert.equal(custom.settings.backgroundColor, 'rgb(36, 35, 34)');
            assert.equal(custom.settingsCard.backgroundColor, 'rgb(48, 46, 44)');
            assert.equal(custom.settingsTitle.color, 'rgb(244, 240, 235)');
            assert.equal(custom.access.backgroundColor, 'rgb(36, 35, 34)');
            assert.equal(custom.accessTitle.color, 'rgb(244, 240, 235)');
            assert.equal(custom.live.backgroundColor, 'rgb(36, 35, 34)');
            assert.equal(custom.liveHead.backgroundColor, 'rgb(48, 46, 44)');
            assert.equal(custom.liveTitle.color, 'rgb(244, 240, 235)');
            assert.equal(custom.auditToolbar.backgroundColor, 'rgb(48, 46, 44)');
            assert.equal(custom.auditTitle.color, 'rgb(244, 240, 235)');
            assert.equal(custom.auditActiveTab.backgroundColor, 'rgb(73, 63, 82)');
            assert.equal(custom.auditActiveTab.color, 'rgb(211, 193, 255)');
            assert.equal(custom.auditInactiveTab.backgroundColor, 'rgb(57, 54, 51)');
            assert.ok(custom.auditInactiveTab.contrast >= 4.5);
            assert.equal(custom.policyHead.padding, '20px 26px 14px', 'dark policy head padding');
            assert.equal(custom.policyEditor.padding, '20px', 'dark policy editor padding');
            assert.equal(custom.policyEditor.borderRadius, '11px', 'dark policy editor radius');
            assert.equal(custom.liveHead.padding, '20px 26px 14px', 'dark live head padding');

            const native = await page.evaluate(() => ({
                p2: window.__measure('#p2'),
                p4: window.__measure('#p4'),
                p5: window.__measure('#p5'),
                p6: window.__measure('#p6'),
                p2Security: window.__measure('#p2 #p2AccountSecurity'),
                p2Table: window.__measure('#p2 #p2logintokens table'),
                p2Th: window.__measure('#p2 #p2logintokens th'),
                p2Td: window.__measure('#p2 #p2logintokens td'),
                p2Link: window.__measure('#p2SecurityLink'),
                p4Table: window.__measure('#p4 #p3users > table'),
                p4Header: window.__measure('#p4 #p3users .userTableHeader'),
                p4Cell: window.__measure('#p4 #p3users td:not(.userTableHeader)'),
                p4Link: window.__measure('#p4UserLink'),
                p5Head: window.__measure('#p5 #p5filehead'),
                p5Table: window.__measure('#p5 #p5filetable'),
                p5Link: window.__measure('#p5FileLink'),
                p5Button: window.__measure('#p5UploadButton'),
                p5Sort: window.__measure('#p5sortdropdown'),
                p5Disabled: window.__measure('#p5DisabledButton'),
                p6Actions: window.__measure('#p6 #p2ServerActions'),
                p6Stats: window.__measure('#p6 #serverStats'),
                p6Link: window.__measure('#p6 #p6BackupLink'),
                p2Input: window.__measure('#p2field'),
                p4Search: window.__measure('#UserSearchInput'),
                p4SelectAll: window.__measure('#UsersSelectAllButton'),
                p4NewAccount: window.__measure('#UserNewAccountButton'),
                p4GroupAction: window.__measure('#UsersGroupActionButton'),
                p2NewGroup: window.__measure('#p2NewGroup'),
                baricon: window.__measure('#p3users .baricon'),
                eventsDate: window.__measure('#p3events .DevSt'),
                eventsRow: window.__measure('#p3events .style10')
            }));
            for (const key of ['p2', 'p4', 'p5', 'p6']) {
                assert.equal(native[key].backgroundColor, 'rgb(36, 35, 34)', `dark ${key} background`);
                assert.equal(native[key].color, 'rgb(244, 240, 235)', `dark ${key} ink`);
            }
            assert.equal(native.p2Security.backgroundColor, 'rgb(48, 46, 44)');
            assert.equal(native.p2Security.borderTopColor, 'rgb(98, 91, 84)');
            assert.equal(native.p2Security.padding, '20px', 'dark p2 security card padding');
            assert.equal(native.p2Security.borderRadius, '11px', 'dark p2 security card radius');
            assert.equal(native.p2Table.backgroundColor, 'rgb(48, 46, 44)');
            assert.equal(native.p2Th.backgroundColor, 'rgb(57, 54, 51)');
            assert.equal(native.p2Th.color, 'rgb(244, 240, 235)');
            assert.equal(native.p2Td.color, 'rgb(244, 240, 235)');
            assert.equal(native.p2Link.color, 'rgb(211, 193, 255)');
            assert.ok(native.p2Link.contrast >= 4.5, `p2 link contrast ${native.p2Link.contrast}`);
            assert.equal(native.p4Table.backgroundColor, 'rgb(48, 46, 44)');
            assert.equal(native.p4Header.backgroundColor, 'rgb(57, 54, 51)');
            assert.equal(native.p4Header.color, 'rgb(244, 240, 235)');
            assert.equal(native.p4Cell.color, 'rgb(244, 240, 235)');
            assert.ok(native.p4Cell.contrast >= 4.5, `p4 cell contrast ${native.p4Cell.contrast}`);
            assert.equal(native.p4Link.color, 'rgb(211, 193, 255)');
            assert.ok(native.p4Link.contrast >= 4.5, `p4 link contrast ${native.p4Link.contrast}`);
            assert.equal(native.p5Head.backgroundColor, 'rgb(48, 46, 44)');
            assert.equal(native.p5Head.padding, '10px 12px', 'dark p5 file head padding');
            assert.equal(native.p5Head.borderRadius, '8px 8px 0px 0px', 'dark p5 file head radius');
            assert.equal(native.p5Table.backgroundColor, 'rgb(48, 46, 44)');
            assert.equal(native.p5Table.borderRadius, '8px', 'dark p5 file table radius');
            assert.equal(native.p5Sort.padding, '6px 42px 6px 10px', 'dark p5 sort padding');
            assert.equal(native.p5Sort.fontSize, 13, 'dark p5 sort font size');
            assert.equal(native.p5Link.color, 'rgb(211, 193, 255)');
            assert.ok(native.p5Link.contrast >= 4.5, `p5 link contrast ${native.p5Link.contrast}`);
            assert.equal(native.p5Button.backgroundColor, 'rgb(211, 193, 255)', 'dark p5 Upload primary background');
            assert.equal(native.p5Button.color, 'rgb(36, 32, 40)', 'dark p5 Upload primary text');
            assert.ok(native.p5Button.contrast >= 4.5, `p5 button contrast ${native.p5Button.contrast}`);
            assert.equal(native.p5Disabled.backgroundColor, 'rgb(73, 69, 65)', 'dark p5 disabled button background');
            assert.equal(native.p5Disabled.color, 'rgb(208, 199, 189)', 'dark p5 disabled button text');
            assert.equal(native.p6Actions.backgroundColor, 'rgb(48, 46, 44)');
            assert.equal(native.p6Actions.padding, '20px', 'dark p6 actions padding');
            assert.equal(native.p6Actions.borderRadius, '11px', 'dark p6 actions radius');
            assert.equal(native.p6Stats.backgroundColor, 'rgb(48, 46, 44)');
            assert.equal(native.p6Stats.padding, '20px', 'dark p6 stats padding');
            assert.equal(native.p6Stats.borderRadius, '11px', 'dark p6 stats radius');
            assert.equal(native.p6Link.color, 'rgb(211, 193, 255)');
            assert.equal(native.baricon.color, 'rgb(208, 199, 189)', 'dark Users Account icon color');
            assert.equal(native.p2Input.backgroundColor, 'rgb(57, 54, 51)');
            assert.equal(native.p2Input.color, 'rgb(244, 240, 235)');
            assert.equal(native.p2Input.borderTopColor, 'rgb(142, 130, 119)');
            assert.ok(native.p2Input.contrast >= 4.5, `p2 input contrast ${native.p2Input.contrast}`);
            assert.equal(native.p4Search.backgroundColor, 'rgb(57, 54, 51)');
            assert.equal(native.p4Search.color, 'rgb(244, 240, 235)');
            assert.equal(native.p4SelectAll.backgroundColor, 'rgb(57, 54, 51)');
            assert.equal(native.p4SelectAll.color, 'rgb(244, 240, 235)');
            assert.equal(native.p4NewAccount.backgroundColor, 'rgb(211, 193, 255)');
            assert.equal(native.p4NewAccount.color, 'rgb(36, 32, 40)');
            assert.equal(native.p2NewGroup.backgroundColor, 'rgb(211, 193, 255)');
            assert.equal(native.p4GroupAction.backgroundColor, 'rgb(73, 69, 65)');
            assert.equal(native.p4GroupAction.color, 'rgb(208, 199, 189)');
            assert.ok(native.eventsDate.bgLuminance < 0.15, 'dark Events date header surface');
            assert.ok(native.eventsDate.contrast >= 4.5, `dark Events date header contrast ${native.eventsDate.contrast}`);
            assert.ok(native.eventsRow.contrast >= 4.5, `dark Events row contrast ${native.eventsRow.contrast}`);

            const chrome = await page.evaluate(() => ({
                notification: window.__measure('#notifiyBox'),
                notificationItem: window.__measure('#notifiyBox .notification'),
                notificationSelect: window.__measure('#notifiyBox [data-notification-action="select"]'),
                notificationClear: window.__measure('#notifiyBox [data-notification-action="clear"]'),
                notificationTime: window.__measure('#notifiyBox .notification > div:last-child'),
                notifyRemoveAll: window.__measure('#notifyRemoveAll'),
                checkboxUnchecked: window.__measure('#p3users .UserCheckbox:not(:checked)'),
                checkboxChecked: window.__measure('#p3users .UserCheckbox:checked'),
                realName: window.__measure('#RealNameCheckBox'),
                autoConnect: window.__measure('#autoConnectDesktopCheckbox'),
                dialog: window.__measure('#genericModal .modal-content'),
                dialogTitle: window.__measure('#genericModal .modal-title'),
                dialogInput: window.__measure('#modalField'),
                dialogCancel: window.__measure('#modalCancel'),
                dialogOk: window.__measure('#modalOk'),
                dropdown: window.__measure('#p4 .dropdown-menu'),
                dropdownItem: window.__measure('#p4DropdownItem')
            }));
            assert.equal(chrome.notification.backgroundColor, 'rgb(48, 46, 44)', 'dark notification popup background');
            assert.equal(chrome.notification.color, 'rgb(244, 240, 235)', 'dark notification ink');
            assert.notEqual(chrome.notification.backgroundColor, 'rgb(240, 236, 205)', 'notification is not legacy pale yellow');
            assert.equal(chrome.notificationItem.backgroundColor, 'rgb(48, 46, 44)');
            assert.ok(chrome.notificationTime.contrast >= 4.5, `dark notification timestamp contrast ${chrome.notificationTime.contrast}`);
            assert.equal(chrome.notificationClear.width, 44);
            assert.equal(chrome.notificationClear.height, 44);
            assert.equal(chrome.notificationClear.backgroundColor, 'rgb(57, 54, 51)');
            assert.ok(chrome.notificationSelect.contrast >= 4.5);
            assert.ok(chrome.notifyRemoveAll.contrast >= 4.5);
            assert.ok(chrome.checkboxUnchecked.bgLuminance < 0.15, 'dark unchecked checkbox surface');
            assert.equal(chrome.checkboxUnchecked.backgroundColor, 'rgb(57, 54, 51)');
            assert.equal(chrome.checkboxUnchecked.borderTopColor, 'rgb(142, 130, 119)');
            assert.equal(chrome.checkboxChecked.backgroundColor, 'rgb(211, 193, 255)');
            assert.notEqual(chrome.checkboxChecked.backgroundImage, 'none', 'dark checked checkbox keeps a check mark');
            assert.equal(chrome.realName.backgroundColor, 'rgb(57, 54, 51)');
            assert.equal(chrome.autoConnect.backgroundColor, 'rgb(57, 54, 51)');
            assert.equal(chrome.dialog.backgroundColor, 'rgb(48, 46, 44)');
            assert.equal(chrome.dialog.color, 'rgb(244, 240, 235)');
            assert.equal(chrome.dialogTitle.color, 'rgb(244, 240, 235)');
            assert.equal(chrome.dialogInput.backgroundColor, 'rgb(57, 54, 51)');
            assert.equal(chrome.dialogInput.color, 'rgb(244, 240, 235)');
            assert.equal(chrome.dialogInput.borderTopColor, 'rgb(142, 130, 119)');
            assert.equal(chrome.dialogCancel.backgroundColor, 'rgb(57, 54, 51)');
            assert.equal(chrome.dialogCancel.color, 'rgb(244, 240, 235)');
            assert.equal(chrome.dialogOk.backgroundColor, 'rgb(211, 193, 255)');
            assert.equal(chrome.dialogOk.color, 'rgb(36, 32, 40)');
            assert.ok(chrome.dialogCancel.contrast >= 4.5);
            assert.ok(chrome.dialogOk.contrast >= 4.5);
            assert.equal(chrome.dropdown.backgroundColor, 'rgb(48, 46, 44)', 'dark dropdown background');
            assert.equal(chrome.dropdownItem.color, 'rgb(244, 240, 235)', 'dark dropdown item ink');
            assert.ok(chrome.dropdownItem.contrast >= 4.5);
            await page.hover('#p4DropdownItem');
            const hovered = await page.evaluate(() => window.__measure('#p4DropdownItem'));
            assert.equal(hovered.backgroundColor, 'rgb(73, 63, 82)', 'dark dropdown hover bg');
            assert.equal(hovered.color, 'rgb(211, 193, 255)', 'dark dropdown hover ink');
        } finally {
            await page.close();
        }
    } finally {
        await browser.close();
    }
});

test('dark preview keeps page titles, tabs and buttons at their standard metrics on desktop and touch', async () => {
    const browser = await launch();
    try {
        for (const width of [1270, 390]) {
            const page = await openFixture(browser, FULL_FIXTURE, { width, height: 900 });
            try {
                await page.evaluate(() => document.body.classList.add('nt-connect-dark', 'nt-admin-dark-preview'));
                const touch = width <= 850;
                const expectedTitle = width <= 767 ? 24 : 25;
                for (const title of ['#ntSummaryDashboard .nt-summary-head h2', '#ntVaultPanel .nt-vault-head h2', '#ntSettingsPanel .nt-vault-head h2', '#ntLiveSessionsPanel .nt-live-head h2', '#ntSessionAuditWorkspace .nt-audit-toolbar h2', '#p4title > .fs-4']) {
                    const m = await page.evaluate(s => window.__measure(s), title);
                    assert.equal(m.fontSize, expectedTitle, `${width} dark ${title} font-size`);
                    assert.equal(m.fontWeight, '700', `${width} dark ${title} font-weight`);
                }
                for (const selector of ['.nt-policy-tab', '.nt-vault-tab', '#ntSessionAuditWorkspace [role="tab"]']) {
                    const m = await page.evaluate(s => window.__measure(s), selector);
                    assert.equal(m.fontSize, 12, `${width} dark ${selector} font-size`);
                    assert.equal(m.fontWeight, '700', `${width} dark ${selector} weight`);
                    assert.equal(m.padding, '8px 14px', `${width} dark ${selector} padding`);
                    assert.equal(m.borderRadius, '6px', `${width} dark ${selector} radius`);
                    assert.ok(m.height >= (touch ? 44 : 36), `${width} dark ${selector} height ${m.height}`);
                    assert.ok(m.contrast >= 4.5, `${width} dark ${selector} contrast ${m.contrast}`);
                }
                for (const selector of ['#sumRefresh', '#ntPolicySave', '#UsersSelectAllButton', '#UserNewAccountButton', '#p2NewGroup']) {
                    const m = await page.evaluate(s => window.__measure(s), selector);
                    assert.equal(m.fontSize, 13, `${width} dark ${selector} font-size`);
                    assert.equal(m.fontWeight, '600', `${width} dark ${selector} weight`);
                    assert.equal(m.padding, '7px 12px', `${width} dark ${selector} padding`);
                    assert.equal(m.borderRadius, '6px', `${width} dark ${selector} radius`);
                    assert.ok(m.height >= (touch ? 44 : 36), `${width} dark ${selector} height ${m.height}`);
                    assert.ok(m.contrast >= 4.5, `${width} dark ${selector} contrast ${m.contrast}`);
                }
            } finally {
                await page.close();
            }
        }
    } finally {
        await browser.close();
    }
});

test('dark preview hides the Server Statistics eyebrow and keeps the light 4/2/1 grid and content padding', async () => {
    const browser = await launch();
    try {
        for (const [width, expectedColumns] of [[1270, 4], [900, 2], [480, 1], [390, 1]]) {
            const page = await openFixture(browser, FULL_FIXTURE, { width, height: 900 });
            try {
                const read = () => page.evaluate(() => {
                    const grid = document.querySelector('#ntServerStatsSummary .nt-server-stats-grid');
                    const cards = [...grid.children];
                    const eyebrow = document.querySelector('#ntServerStatsSummary .nt-server-stats-eyebrow');
                    const summary = getComputedStyle(document.getElementById('ntServerStatsSummary'));
                    const column = getComputedStyle(document.getElementById('column_l'));
                    return {
                        eyebrowDisplay: getComputedStyle(eyebrow).display,
                        eyebrowRects: eyebrow.getClientRects().length,
                        columns: getComputedStyle(grid).gridTemplateColumns.split(' ').filter(Boolean).length,
                        widths: cards.map(card => card.getBoundingClientRect().width),
                        cardPadding: getComputedStyle(cards[0]).padding,
                        cardRadius: getComputedStyle(cards[0]).borderRadius,
                        headMargin: getComputedStyle(document.querySelector('#ntServerStatsSummary .nt-server-stats-head')).marginBottom,
                        summaryBg: summary.backgroundColor,
                        summaryBorder: summary.borderTopWidth,
                        columnPadding: column.padding,
                        docWidth: document.documentElement.scrollWidth,
                        vw: innerWidth
                    };
                });
                const light = await read();
                assert.equal(light.eyebrowDisplay, 'none', `${width} light eyebrow hidden`);
                assert.equal(light.columns, expectedColumns, `${width} light grid columns`);
                assert.equal(light.cardPadding, '16px', `${width} light card padding`);
                assert.equal(light.cardRadius, '11px', `${width} light card radius`);
                assert.equal(light.headMargin, '10px', `${width} light stats head margin`);
                assert.equal(light.summaryBg, 'rgba(0, 0, 0, 0)', `${width} light stats container transparent`);
                assert.equal(light.summaryBorder, '0px', `${width} light stats container border`);
                assert.equal(light.columnPadding, width >= 851 ? '27px 30px 50px' : '14px 16px 24px', `${width} light content padding`);

                await page.evaluate(() => document.body.classList.add('nt-connect-dark', 'nt-admin-dark-preview'));
                const dark = await read();
                assert.equal(dark.eyebrowDisplay, 'none', `${width} dark eyebrow hidden`);
                assert.equal(dark.eyebrowRects, 0, `${width} dark eyebrow has no rendered box`);
                assert.equal(dark.columns, expectedColumns, `${width} dark grid columns`);
                assert.equal(dark.cardPadding, '16px', `${width} dark card padding`);
                assert.equal(dark.cardRadius, '11px', `${width} dark card radius`);
                assert.equal(dark.headMargin, '10px', `${width} dark stats head margin`);
                assert.equal(dark.summaryBg, 'rgba(0, 0, 0, 0)', `${width} dark stats container transparent`);
                assert.equal(dark.summaryBorder, '0px', `${width} dark stats container border`);
                assert.equal(dark.columnPadding, light.columnPadding, `${width} dark content padding matches light`);
                for (let i = 0; i < 4; i++) {
                    assert.ok(Math.abs(dark.widths[i] - light.widths[i]) <= 1, `${width} dark card ${i} width ${dark.widths[i]} matches light ${light.widths[i]}`);
                }
            } finally {
                await page.close();
            }
        }
    } finally {
        await browser.close();
    }
});

test('login defaults to the light Connect page and follows prefers-color-scheme: dark', async () => {
    const browser = await launch();
    try {
        const page = await openFixture(browser, LOGIN_FIXTURE, { width: 1270, height: 900 }, 'light');
        try {
            const light = await page.evaluate(() => ({
                darkMedia: matchMedia('(prefers-color-scheme: dark)').matches,
                body: window.__measure('body'),
                panel: window.__measure('#loginpanel'),
                input: window.__measure('#username'),
                label: window.__measure('.nt-login-label'),
                button: window.__measure('#loginButton'),
                footer: window.__measure('#footer')
            }));
            assert.equal(light.darkMedia, false);
            assert.equal(light.body.backgroundColor, 'rgb(246, 248, 252)');
            assert.equal(light.panel.backgroundColor, 'rgb(255, 255, 255)');
            assert.equal(light.input.backgroundColor, 'rgb(255, 255, 255)');
            assert.equal(light.input.color, 'rgb(38, 52, 76)');
            assert.equal(light.label.color, 'rgb(38, 52, 76)');
            assert.equal(light.button.backgroundColor, 'rgb(54, 87, 179)');
            assert.equal(light.button.color, 'rgb(255, 255, 255)');
            assert.equal(light.footer.backgroundColor, 'rgb(246, 248, 252)');

            await page.emulateMedia({ colorScheme: 'dark' });
            const dark = await page.evaluate(() => ({
                darkMedia: matchMedia('(prefers-color-scheme: dark)').matches,
                body: window.__measure('body'),
                panel: window.__measure('#loginpanel'),
                input: window.__measure('#username'),
                label: window.__measure('.nt-login-label'),
                button: window.__measure('#loginButton'),
                message: window.__measure('#message1'),
                link: window.__measure('#flink a'),
                footer: window.__measure('#footer')
            }));
            assert.equal(dark.darkMedia, true);
            assert.equal(dark.body.backgroundColor, 'rgb(36, 35, 34)');
            assert.equal(dark.panel.backgroundColor, 'rgb(48, 46, 44)');
            assert.equal(dark.panel.borderTopColor, 'rgb(98, 91, 84)');
            assert.equal(dark.input.backgroundColor, 'rgb(57, 54, 51)');
            assert.equal(dark.input.color, 'rgb(244, 240, 235)');
            assert.equal(dark.input.borderTopColor, 'rgb(142, 130, 119)');
            assert.equal(dark.label.color, 'rgb(244, 240, 235)');
            assert.equal(dark.button.backgroundColor, 'rgb(211, 193, 255)');
            assert.equal(dark.button.color, 'rgb(36, 32, 40)');
            assert.equal(dark.footer.backgroundColor, 'rgb(36, 35, 34)');
            assert.equal(dark.link.color, 'rgb(211, 193, 255)');
            for (const key of ['body', 'input', 'label', 'button', 'link', 'footer']) {
                assert.ok(dark[key].contrast >= 4.5, `dark login ${key} contrast ${dark[key].contrast}`);
            }
        } finally {
            await page.close();
        }
    } finally {
        await browser.close();
    }
});
