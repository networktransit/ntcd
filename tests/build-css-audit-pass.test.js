'use strict';
// Real Chrome checks for the live UI audit pass:
// 1 title clearance, 2 card meta/icon-only Connect, 3 full-admin scrollbars,
// 4 Summary sub-tabs, 5 Session Audit controls, 6 Live Sessions head actions,
// 7 My Files reskin, 8 top clock/footer relocation, 9 cross-page audit.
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

const LIGHT = 'body.nt-full-admin:not(.nt-operator-view):not(.login):not(:is(.nt-connect-dark.nt-admin-dark-preview))';
const DARK = 'body.nt-full-admin.nt-connect-dark.nt-admin-dark-preview:not(.login)';

const SHELL_FIXTURE = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<style>${bootstrap}</style><style>${css}</style><style>${NO_TRANSITIONS}</style></head>
<body class="night fullscreen nt-full-admin nt-role-resolved nt-admin-drawer-ready nofooter">
<div id="container" style="display:grid">
  <div id="masthead">
    <div class="masthead-left"></div>
    <div class="masthead-right">
      <span id="ntFooterClock" class="nt-top-clock">Sat, 02 Jan 2027, 10:00:00 GMT+8 · Malaysia</span>
      <button id="ntConnectAppearance" type="button" aria-pressed="false">Dark</button>
    </div>
  </div>
  <div id="page_leftbar"><nav><a class="nav-link nt-active" id="LeftMenuMyDevices"><span class="nt-nav-text">All Devices</span></a></nav></div>
  <div id="topbar"></div>
  <div id="column_l">
    <div id="EventsSubMenuSpan" class="nt-summary-subtabs">
      <table id="EventsSubMenu" cellpadding="0" cellspacing="0" class="style1" role="tablist"><tbody><tr>
        <td tabindex="0" id="EventsSummary" class="topbar_td style3x" role="tab" aria-selected="false">Summary</td>
        <td tabindex="0" id="EventsLive" class="topbar_td style3sel" role="tab" aria-selected="true">Events</td>
        <td tabindex="0" id="EventsReport" class="topbar_td style3x" role="tab" aria-selected="false">Report</td>
        <td role="presentation" class="topbar_td_end style3">&nbsp;</td>
      </tr></tbody></table>
    </div>
    <div id="p1title"><div class="fs-4 fw-bold">
      <span class="nt-summary-eyebrow nt-all-devices-eyebrow">YOUR COMMAND CENTER</span>
      <span class="nt-device-page-title">All Devices</span>
      <button type="button" id="AddDevicesButton" class="btn btn-primary btn-sm">+ Add Devices</button>
      <button type="button" id="ntAddGroupButton" class="btn btn-secondary btn-sm">+ Add Group</button>
    </div></div>
    <div id="scrollArea" style="height:60px;overflow:auto"><div style="height:180px">Scrollable</div></div>
    <textarea id="notes">Notes</textarea>
    <table id="scrollTable" style="display:block;height:50px;overflow:auto"><tbody><tr><td>T</td></tr></tbody></table>
    <div id="p1"></div><div id="p2"></div><div id="p3"></div><div id="p4"></div><div id="p5"></div><div id="p6"></div>
    <div id="ntSummaryDashboard"></div>
    <div id="ntSessionPolicyPanel"></div><div id="ntAccessPanel"></div><div id="ntSettingsPanel"></div>
    <div id="ntVaultPanel"></div><div id="ntLiveSessionsPanel"></div><div id="ntSessionAuditWorkspace"></div>
    <div class="modal" id="genericModal" style="display:block;position:static"><div class="modal-content"></div></div>
  </div>
  <div id="footer" hidden><span id="termsLinkFooter">Terms &amp; Privacy</span></div>
</div>
</body></html>`;

const AUDIT_FIXTURE = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<style>${bootstrap}</style><style>${css}</style><style>${NO_TRANSITIONS}</style></head>
<body class="night fullscreen nt-full-admin nt-role-resolved nt-admin-drawer-ready">
<div id="column_l">
<section id="ntSessionAuditWorkspace" class="nt-audit-workspace">
  <header class="nt-audit-toolbar">
    <div><span class="nt-audit-eyebrow">AUDIT EVIDENCE</span><h2>Recorded sessions</h2><p>Replay privileged access.</p></div>
    <div class="nt-audit-filters">
      <label><i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i><input data-audit-search type="search" aria-label="Search sessions by user or device" placeholder="Search user or device"></label>
      <select data-audit-protocol aria-label="Filter by protocol"><option value="all">All protocols</option><option value="SSH">SSH</option></select>
      <button type="button" data-audit-refresh title="Refresh recordings" aria-label="Refresh recordings"><i class="fa-solid fa-rotate" aria-hidden="true"></i></button>
    </div>
  </header>
  <div class="nt-audit-summary"><span data-audit-count><strong>2</strong> sessions</span><span>Native access controls retained</span></div>
  <div class="nt-audit-layout">
    <aside class="nt-audit-list" aria-label="Recorded sessions">
      <button type="button" data-audit-entry class="nt-audit-recording is-selected"><span class="nt-audit-recording-icon"><i class="fa-solid fa-terminal"></i></span><span class="nt-audit-recording-copy"><strong>NT-CoreSwitch</strong><small>admin</small><span>2027-01-01 · 10:00</span></span><span class="nt-audit-duration">12 minutes</span></button>
      <button type="button" data-audit-entry class="nt-audit-recording"><span class="nt-audit-recording-icon"><i class="fa-solid fa-display"></i></span><span class="nt-audit-recording-copy"><strong>NT-FileServer</strong><small>adib</small><span>2027-01-01 · 09:00</span></span><span class="nt-audit-duration">2 minutes</span></button>
    </aside>
    <section class="nt-audit-detail" aria-live="polite">
      <div class="nt-audit-detail-head">
        <div class="nt-audit-avatar">NC</div>
        <div class="nt-audit-heading"><span class="nt-audit-kicker">Completed session</span><h3>NT-CoreSwitch</h3><p>admin · SSH · 12 minutes</p></div>
        <a class="nt-audit-native-link" id="auditNativeLink" href="#"><i class="fa-solid fa-arrow-up-right-from-square"></i> Open player</a>
      </div>
      <div class="nt-audit-tabs" role="tablist" aria-label="Session details">
        <button type="button" role="tab" id="ntAuditTab-replay" class="is-active" aria-selected="true">Replay</button>
        <button type="button" role="tab" id="ntAuditTab-metadata" aria-selected="false">Connection metadata</button>
        <button type="button" role="tab" id="ntAuditTab-transcript" aria-selected="false">Transcript</button>
      </div>
      <div class="nt-audit-panel is-active" role="tabpanel">
        <div class="nt-ssh-replay">
          <div class="nt-ssh-replay-toolbar">
            <button type="button" data-ssh-replay-play id="sshPlay">Play</button>
            <button type="button" data-ssh-replay-pause id="sshPause">Pause</button>
            <button type="button" data-ssh-replay-restart id="sshRestart">Restart</button>
            <label id="sshSpeedLabel">Speed <select data-ssh-replay-speed id="sshSpeed"><option value="0.25">1/4×</option><option value="1" selected>1×</option><option value="4">4×</option></select></label>
            <span id="sshTimeText">Time since first captured audit event: <span data-ssh-replay-time>00:00</span></span>
          </div>
          <pre class="nt-ssh-replay-screen" data-ssh-replay-screen>Loading audit stream…</pre>
        </div>
        <div class="nt-gui-replay">
          <div class="nt-gui-replay-toolbar">
            <label data-gui-replay-speed-wrap><i class="fa-solid fa-gauge-high"></i> Speed <select data-gui-replay-speed id="guiSpeed"><option value="1" selected>1×</option></select></label>
            <span class="nt-gui-replay-hint" data-gui-replay-hint>Visual desktop replay</span>
          </div>
        </div>
      </div>
      <div class="nt-audit-panel">
        <dl class="nt-audit-metadata"><div class="nt-audit-meta-row"><dt>Target</dt><dd>NT-CoreSwitch</dd></div></dl>
      </div>
    </section>
  </div>
</section>
</div>
</body></html>`;

const LIVE_FIXTURE = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<style>${bootstrap}</style><style>${css}</style><style>${NO_TRANSITIONS}</style></head>
<body class="night fullscreen nt-full-admin nt-role-resolved nt-admin-drawer-ready">
<div id="masthead"><div class="masthead-right"><button id="ntConnectAppearance" type="button" aria-pressed="false">Dark</button></div></div>
<div id="column_l"></div>
<section id="ntLiveSessionsPanel">
  <header class="nt-live-head">
    <div><span class="nt-live-eyebrow">REAL-TIME AUDIT</span><h2>Live Sessions</h2><p>Monitor and control active connections.</p></div>
    <div class="nt-live-head-actions">
      <button type="button" class="nt-vault-btn nt-vault-close" id="liveClose" title="Close" aria-label="Close live sessions">×</button>
      <div class="nt-live-count-wrap"><span class="nt-live-count-label">Active</span><span class="nt-live-count">1</span></div>
    </div>
  </header>
  <div class="nt-live-body"><table class="nt-live-table"><thead><tr><th>User</th><th>Device</th><th>Duration</th><th></th></tr></thead><tbody><tr><td class="nt-live-user-name">admin</td><td>NT-CoreSwitch</td><td class="nt-live-dur">00:12</td><td class="nt-live-actions-col"><span class="nt-live-actions"><button type="button" class="nt-live-watch">Watch</button><button type="button" class="nt-live-disconnect">Disconnect</button></span></td></tr></tbody></table></div>
  <footer class="nt-live-foot"><span class="nt-live-hint"><i class="fa-solid fa-circle"></i> Live</span><button type="button" class="nt-live-refresh">Refresh now</button></footer>
</section>
</body></html>`;

const FILE_ROWS = `
<div class="filelist" file="999" id="folderRow">
  <input file="999" style="float:left" name="fc" class="fcb form-check-input m-1" type="checkbox">
  <span style="float:right" title=""></span>
  <span title="HR"><span class="nt-file-icon nt-file-icon-1"><i class="fa-solid fa-folder"></i></span><a href="#">HR</a></span>
</div>
<div class="filelist" file="3" id="fileRow">
  <input file="3" style="float:left" name="fc" class="fcb form-check-input m-1" type="checkbox">
  <span class="fsize">1/1/2027&nbsp;</span>
  <span style="float:right">2 KB</span>
  <span title="report.txt"><span class="nt-file-icon nt-file-icon-3"><i class="fa-solid fa-file"></i></span><a href="#">report.txt</a></span>
</div>
<div class="filelist" file="3" id="meshRow">
  <input file="3" style="float:left" name="fc" class="fcb form-check-input m-1" type="checkbox">
  <span class="fsize">1/1/2027&nbsp;</span>
  <span style="float:right">4 KB</span>
  <span title="mesh"><span class="nt-file-icon nt-file-icon-4"><i class="fa-solid fa-sitemap"></i></span><a href="#">mesh</a></span>
</div>
<div class="filelist" file="3" id="removableRow">
  <input file="3" style="float:left" name="fc" class="fcb form-check-input m-1" type="checkbox">
  <span class="fsize">1/1/2027&nbsp;</span>
  <span style="float:right">1 KB</span>
  <span title="usb.txt"><span class="nt-file-icon nt-file-icon-5"><i class="fa-solid fa-usb"></i></span><a href="#">usb.txt</a></span>
</div>
<div class="filelist" file="999" id="legacyIconRow"><div class="fileIcon1 mt-1"></div></div>`;

const FILES_FIXTURE = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<style>${bootstrap}</style><style>${css}</style><style>${NO_TRANSITIONS}</style></head>
<body class="night fullscreen nt-full-admin nt-role-resolved nt-admin-drawer-ready">
<div id="masthead"><div class="masthead-right"><button id="ntConnectAppearance" type="button" aria-pressed="false">Dark</button></div></div>
<div id="column_l">
  <div id="p5" class="nt-native-page">
    <div id="p5title"><div class="fs-4 fw-bold">My Files</div></div>
    <table id="p5toolbar"><tbody>
      <tr><td id="p5filehead" class="d-flex align-items-center">
        <div id="p5rightOfButtons" class="d-flex align-items-center"></div>
        <div class="m-1 d-flex align-items-center">
          <input type="button" id="p5FolderUp" class="btn btn-secondary btn-sm me-1" disabled="disabled" value="Up">
          <input type="button" id="p5SelectAllButton" class="btn btn-secondary btn-sm me-1" disabled="disabled" value="Select All">
          <input type="button" id="p5RenameFileButton" class="btn btn-primary btn-sm me-1" disabled="disabled" value="Rename">
          <input type="button" id="p5DeleteFileButton" class="btn btn-primary btn-sm me-1" disabled="disabled" value="Delete">
          <input type="button" id="p5ViewFileButton" class="btn btn-primary btn-sm me-1" disabled="disabled" value="Edit">
          <input type="button" id="p5NewFolderButton" class="btn btn-primary btn-sm me-1 desktopAction" disabled="disabled" value="New Folder">
          <input type="button" id="p5UploadButton" class="btn btn-primary btn-sm me-1 desktopAction" disabled="disabled" value="Upload">
          <input type="button" id="p5DownloadButton" class="btn btn-primary btn-sm me-1 desktopAction" disabled="disabled" value="Download">
          <input type="button" id="p5CutButton" class="btn btn-primary btn-sm me-1 desktopAction" disabled="disabled" value="Cut">
          <input type="button" id="p5CopyButton" class="btn btn-primary btn-sm me-1 desktopAction" disabled="disabled" value="Copy">
          <input type="button" id="p5PasteButton" class="btn btn-primary btn-sm me-1 desktopAction" disabled="disabled" value="Paste">
          <div class="btn-group me-1 mobileActionDropdown"><button type="button" class="btn btn-secondary btn-sm" data-bs-toggle="dropdown" id="p5More">More</button><div class="dropdown-menu"><button type="button" class="dropdown-item">New Folder</button></div></div>
        </div>
      </td></tr>
      <tr><td id="p5filesubhead" class="d-flex align-items-center">
        <div class="d-flex align-items-center">&nbsp;&nbsp;<span id="p5currentpath">Root</span></div>
        <div class="d-flex align-items-center ms-auto"><select id="p5sortdropdown" class="form-select-sm"><option>Sort by name</option><option>Sort by size</option></select></div>
      </td></tr>
    </tbody></table>
    <div id="p5filetable"><span id="p5files">${FILE_ROWS}</span></div>
    <table id="p5toolbarBottom"><tbody><tr><td class="style6">&nbsp;<span id="p5bottomstatus">4 items</span></td></tr></tbody></table>
  </div>
</div>
</body></html>`;

const CROSS_PAGE_FIXTURE = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<style>${bootstrap}</style><style>${css}</style><style>${NO_TRANSITIONS}</style></head>
<body class="night fullscreen nt-full-admin nt-role-resolved nt-admin-drawer-ready">
<div id="masthead"><div class="masthead-right"><button id="ntConnectAppearance" type="button" aria-pressed="false">Dark</button></div></div>
<div id="column_l">
  <div id="p2" class="nt-native-page"><div id="p2title"><h1>My Account</h1></div><div id="p2info"><div id="p2AccountSecurity"><p><strong>Account security</strong></p><a id="p2AccountLink" href="#">Manage authenticator</a></div><label for="p2field">Display name</label><input id="p2field" type="text"><div id="p2logintokens"><table><thead><tr><th>Token</th></tr></thead><tbody><tr><td>cli</td></tr></tbody></table></div></div></div>
  <div id="p4" class="nt-native-page"><div id="p4title"><div class="fs-4 fw-bold">Users Account</div></div><div id="p4toolbarActions"><input type="button" id="UsersSelectAllButton" class="btn btn-secondary btn-sm" value="Select All"><input type="button" id="UserNewAccountButton" class="btn btn-success btn-sm" value="New Account..."></div><div id="p3users"><table class="table"><thead><tr><th>Name</th></tr></thead><tbody><tr><td><span class="baricon"><i class="fa-solid fa-user"></i></span> admin <a id="p4Link" href="mailto:a@b">admin@example.com</a></td></tr></tbody></table></div></div>
  <div id="p6" class="nt-native-page"><div id="p6info"><div id="p6title"><div class="fs-4 fw-bold">My Server</div></div><div id="p2ServerActions"><a id="p6Link" href="#">Download server backup</a></div><div id="serverStats"><table><tr><th>CPU</th><td>42%</td></tr></table></div></div></div>
  <div id="p3"><div id="p3title"><div class="fs-4 fw-bold">Events</div></div><table class="pTable"><tr><td><label for="p3filterevents">Filter</label><select id="p3filterevents"><option>All Logs</option></select><label for="p3limitdropdown">Show</label><select id="p3limitdropdown"><option>Last 60</option></select><a href="#" onclick="return false"><i class="fa-solid fa-download" title="Download Events"></i></a></td></tr></table><div id="p3events"><table class="table table-hover p3eventsTable"><tbody><tr><td colspan="4" class="DevSt">1/2/2027</td></tr><tr><td>10:00 - admin → Device connected</td></tr></tbody></table></div></div>
  <section id="ntSummaryDashboard"><div class="nt-summary-head"><h2>Access Summary</h2></div><div class="nt-summary-panel"><div class="nt-summary-panel-head"><h3>Panel</h3></div></div></section>
  <section id="ntSessionPolicyPanel"><header class="nt-policy-head"><h2>Session Policy</h2></header><div class="nt-policy-layout"><div class="nt-policy-list"><button type="button" class="nt-policy-tab is-active">Global</button></div><div class="nt-policy-editor"><label>Idle<input id="policyInput" type="number" value="10"></label><button type="button" id="ntPolicySave">Save Policy</button></div></div></section>
  <section id="ntAccessPanel"><header class="nt-vault-head"><h2>Just-in-Time Access</h2></header><div id="ntAccBody" class="nt-vault-body"><div class="nt-vault-table-wrap"><table class="nt-vault-table"><thead><tr><th>Target</th></tr></thead><tbody><tr><td>NT-CoreSwitch</td></tr></tbody></table></div></div></section>
  <section id="ntSettingsPanel"><header class="nt-vault-head"><h2>Settings</h2></header><div id="ntSettingsBody" class="nt-vault-body"><div class="nt-settings-card"><h3>Network</h3><label class="nt-settings-field">Gateway<input id="ntSettingsGateway" type="text" value="192.0.2.1"><small>Gateway address.</small></label><div class="nt-settings-actions"><button type="button" class="nt-vault-btn is-primary">Apply</button></div></div></div></section>
  <section id="ntVaultPanel"><header class="nt-vault-head"><h2>Credential Vault</h2></header><div id="ntVaultBody" class="nt-vault-body"><div class="nt-vault-table-wrap"><table class="nt-vault-table"><thead><tr><th>Name</th></tr></thead><tbody><tr><td>Core switch admin</td></tr></tbody></table></div></div></section>
  <section id="ntLiveSessionsPanel"><header class="nt-live-head"><div><span class="nt-live-eyebrow">REAL-TIME AUDIT</span><h2>Live Sessions</h2></div><div class="nt-live-head-actions"><button type="button" class="nt-vault-btn nt-vault-close">×</button><div class="nt-live-count-wrap"><span class="nt-live-count-label">Active</span><span class="nt-live-count">1</span></div></div></header></section>
</div>
<div class="modal" id="genericModal" style="display:block;position:static"><div class="modal-dialog"><div class="modal-content"><div class="modal-header"><h5 class="modal-title">Edit</h5></div><div class="modal-body"><label for="modalField">Name</label><input id="modalField" type="text" placeholder="Name"><table class="table"><thead><tr><th>Key</th></tr></thead><tbody><tr><td>Value</td></tr></tbody></table></div><div class="modal-footer"><button type="button" id="modalCancel" class="btn btn-secondary">Cancel</button><button type="button" id="modalOk" class="btn btn-primary">OK</button></div></div></div></div>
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
    window.__rect = el => {
        const r = el.getBoundingClientRect();
        return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
    };
    window.__measure = selector => {
        const el = typeof selector === 'string' ? document.querySelector(selector) : selector;
        if (!el) throw new Error('Missing element ' + selector);
        const s = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        const bg = background(el);
        const fg = over(rgba(s.color), bg);
        const l1 = luminance(fg), l2 = luminance(bg);
        return {
            display: s.display, visibility: s.visibility, opacity: s.opacity, position: s.position,
            fontSize: parseFloat(s.fontSize), fontWeight: s.fontWeight, lineHeight: parseFloat(s.lineHeight),
            padding: s.padding, paddingTop: s.paddingTop, paddingRight: s.paddingRight, paddingBottom: s.paddingBottom, paddingLeft: s.paddingLeft,
            minHeight: s.minHeight, maxHeight: s.maxHeight,
            margin: s.margin, marginTop: s.marginTop, marginRight: s.marginRight, marginBottom: s.marginBottom, marginLeft: s.marginLeft,
            borderRadius: s.borderRadius, color: s.color, backgroundColor: s.backgroundColor,
            borderTopWidth: parseFloat(s.borderTopWidth), borderTopStyle: s.borderTopStyle, borderTopColor: s.borderTopColor,
            borderBottomWidth: parseFloat(s.borderBottomWidth), borderBottomColor: s.borderBottomColor,
            flexDirection: s.flexDirection, flexWrap: s.flexWrap, alignItems: s.alignItems, justifyContent: s.justifyContent,
            gap: s.gap, flexBasis: s.flexBasis, whiteSpace: s.whiteSpace, overflow: s.overflow, overflowX: s.overflowX,
            textOverflow: s.textOverflow, colorScheme: s.colorScheme, scrollbarColor: s.scrollbarColor, cursor: s.cursor,
            width: r.width, height: r.height, left: r.left, top: r.top, right: r.right, bottom: r.bottom,
            scrollWidth: el.scrollWidth, clientWidth: el.clientWidth,
            contrast: (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05),
            bgLuminance: l2
        };
    };
}

async function openFixture(browser, fixture, viewport) {
    const page = await browser.newPage({ viewport });
    await page.setContent(fixture);
    await page.evaluate(installMeasure);
    return page;
}

const rect = el => {
    const r = el.getBoundingClientRect();
    return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
};

test('title rows keep at least 10px clearance between controls and the underline', async () => {
    const browser = await launch();
    try {
        for (const width of [390, 635, 850, 851, 1270]) {
            const page = await openFixture(browser, SHELL_FIXTURE, { width, height: 900 });
            try {
                for (const theme of ['light', 'dark']) {
                    if (theme === 'dark') await page.evaluate(() => document.body.classList.add('nt-connect-dark', 'nt-admin-dark-preview'));
                    const state = await page.evaluate(() => {
                        const title = document.getElementById('p1title');
                        const r = title.getBoundingClientRect();
                        const style = getComputedStyle(title);
                        const buttons = [...title.querySelectorAll('button')].map(button => button.getBoundingClientRect());
                        return {
                            paddingBottom: style.paddingBottom,
                            borderBottomWidth: style.borderBottomWidth,
                            bottom: r.bottom,
                            maxButtonBottom: buttons.length ? Math.max(...buttons.map(button => button.bottom)) : r.bottom
                        };
                    });
                    assert.equal(state.paddingBottom, '10px', `${width} ${theme} #p1title padding-bottom`);
                    assert.equal(state.borderBottomWidth, '1px', `${width} ${theme} #p1title underline`);
                    if (state.maxButtonBottom < state.bottom) {
                        assert.ok(state.bottom - state.maxButtonBottom >= 8, `${width} ${theme} #p1title clearance ${state.bottom - state.maxButtonBottom} < 8`);
                    }
                }
            } finally {
                await page.close();
            }
        }
        const workspace = await openFixture(browser, FULL_FIXTURE_FOR_TITLES, { width: 1270, height: 900 });
        try {
            for (const theme of ['light', 'dark']) {
                if (theme === 'dark') await workspace.evaluate(() => document.body.classList.add('nt-connect-dark', 'nt-admin-dark-preview'));
                for (const selector of ['#p2title', '#p3title', '#p4title', '#p5title', '#p6title']) {
                    const padding = await workspace.evaluate(s => getComputedStyle(document.querySelector(s)).paddingBottom, selector);
                    assert.equal(padding, '10px', `${theme} ${selector} padding-bottom`);
                }
            }
        } finally {
            await workspace.close();
        }
    } finally {
        await browser.close();
    }
});

const FULL_FIXTURE_FOR_TITLES = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<style>${bootstrap}</style><style>${css}</style><style>${NO_TRANSITIONS}</style></head>
<body class="night fullscreen nt-full-admin nt-role-resolved nt-admin-drawer-ready">
<div id="column_l">
  <div id="p2"><div id="p2title"><h1>My Account</h1></div></div>
  <div id="p3"><div id="p3title"><div class="fs-4">Events</div></div></div>
  <div id="p4"><div id="p4title"><div class="fs-4">Users Account</div></div></div>
  <div id="p5"><div id="p5title"><div class="fs-4">My Files</div></div></div>
  <div id="p6"><div id="p6title"><div class="fs-4">My Server</div></div></div>
</div>
</body></html>`;

test('full-admin scrollbars use light and warm graphite tokens everywhere, never legacy navy', async () => {
    const browser = await launch();
    try {
        const page = await openFixture(browser, SHELL_FIXTURE, { width: 1270, height: 900 });
        try {
            const selectors = ['#column_l', '#p1', '#p2', '#p3', '#p4', '#p5', '#p6', '#ntSummaryDashboard', '#topbar',
                '#ntSessionPolicyPanel', '#ntAccessPanel', '#ntSettingsPanel', '#ntVaultPanel', '#ntLiveSessionsPanel',
                '#ntSessionAuditWorkspace', '#genericModal', '#notes', '#scrollTable'];
            for (const theme of ['light', 'dark']) {
                if (theme === 'dark') await page.evaluate(() => document.body.classList.add('nt-connect-dark', 'nt-admin-dark-preview'));
                const state = await page.evaluate(selectors => {
                    const read = sel => {
                        const el = document.querySelector(sel);
                        if (!el) return null;
                        const s = getComputedStyle(el);
                        return {
                            scrollbarColor: s.scrollbarColor,
                            track: getComputedStyle(el, '::-webkit-scrollbar-track').backgroundColor,
                            thumb: getComputedStyle(el, '::-webkit-scrollbar-thumb').backgroundColor
                        };
                    };
                    const pseudo = (el, name) => getComputedStyle(el, name).backgroundColor;
                    return {
                        html: {
                            scrollbarColor: getComputedStyle(document.documentElement).scrollbarColor,
                            track: pseudo(document.documentElement, '::-webkit-scrollbar-track'),
                            thumb: pseudo(document.documentElement, '::-webkit-scrollbar-thumb')
                        },
                        body: {
                            scrollbarColor: getComputedStyle(document.body).scrollbarColor,
                            ntbg: getComputedStyle(document.body).getPropertyValue('--nt-bg').trim(),
                            track: pseudo(document.body, '::-webkit-scrollbar-track'),
                            thumb: pseudo(document.body, '::-webkit-scrollbar-thumb')
                        },
                        items: Object.fromEntries(selectors.map(sel => [sel, read(sel)])),
                        area: {
                            track: pseudo(document.getElementById('scrollArea'), '::-webkit-scrollbar-track'),
                            thumb: pseudo(document.getElementById('scrollArea'), '::-webkit-scrollbar-thumb')
                        },
                        textarea: {
                            track: pseudo(document.getElementById('notes'), '::-webkit-scrollbar-track'),
                            thumb: pseudo(document.getElementById('notes'), '::-webkit-scrollbar-thumb')
                        },
                        table: {
                            track: pseudo(document.getElementById('scrollTable'), '::-webkit-scrollbar-track'),
                            thumb: pseudo(document.getElementById('scrollTable'), '::-webkit-scrollbar-thumb')
                        }
                    };
                }, selectors);
                const expectedColor = theme === 'light'
                    ? 'rgb(117, 135, 158) rgb(244, 247, 252)'
                    : 'rgb(119, 112, 103) rgb(48, 46, 44)';
                const expectedTrack = theme === 'light' ? 'rgb(244, 247, 252)' : 'rgb(48, 46, 44)';
                const expectedThumb = theme === 'light' ? 'rgb(117, 135, 158)' : 'rgb(119, 112, 103)';
                const expectedNtbg = theme === 'light' ? '#f4f7fc' : '#302e2c';
                assert.equal(state.html.scrollbarColor, expectedColor, `${theme} html scrollbar-color`);
                assert.equal(state.html.track, expectedTrack, `${theme} html scrollbar track`);
                assert.equal(state.html.thumb, expectedThumb, `${theme} html scrollbar thumb`);
                assert.equal(state.body.scrollbarColor, expectedColor, `${theme} body scrollbar-color`);
                assert.equal(state.body.ntbg, expectedNtbg, `${theme} --nt-bg`);
                assert.equal(state.area.track, expectedTrack, `${theme} scroll area track`);
                assert.equal(state.area.thumb, expectedThumb, `${theme} scroll area thumb`);
                assert.equal(state.textarea.track, expectedTrack, `${theme} textarea track`);
                assert.equal(state.textarea.thumb, expectedThumb, `${theme} textarea thumb`);
                assert.equal(state.table.track, expectedTrack, `${theme} table track`);
                assert.equal(state.table.thumb, expectedThumb, `${theme} table thumb`);
                for (const sel of selectors) {
                    const item = state.items[sel];
                    assert.ok(item, `${theme} ${sel} exists`);
                    assert.equal(item.scrollbarColor, expectedColor, `${theme} ${sel} scrollbar-color`);
                    assert.equal(item.track, expectedTrack, `${theme} ${sel} scrollbar track`);
                    assert.equal(item.thumb, expectedThumb, `${theme} ${sel} scrollbar thumb`);
                }
                const serialized = JSON.stringify(state);
                assert.equal(serialized.includes('rgb(9, 21, 37)'), false, `${theme} no legacy #091525 scrollbar`);
                assert.equal(serialized.includes('rgb(50, 67, 90)'), false, `${theme} no legacy #32435a scrollbar`);
            }
        } finally {
            await page.close();
        }
    } finally {
        await browser.close();
    }
});

test('Summary sub-tabs render as a compact segmented group in #column_l and hide when inactive', async () => {
    const browser = await launch();
    try {
        for (const width of [1270, 390]) {
            const page = await openFixture(browser, SHELL_FIXTURE, { width, height: 900 });
            try {
                for (const theme of ['light', 'dark']) {
                    if (theme === 'dark') await page.evaluate(() => document.body.classList.add('nt-connect-dark', 'nt-admin-dark-preview'));
                    const state = await page.evaluate(() => {
                        const span = document.getElementById('EventsSubMenuSpan');
                        const sub = document.getElementById('EventsSubMenu');
                        const column = document.getElementById('column_l');
                        const tab = id => window.__measure('#' + id);
                        const end = document.querySelector('.topbar_td_end');
                        return {
                            firstChildId: column.firstElementChild ? column.firstElementChild.id : null,
                            span: window.__measure(span),
                            columnWidth: column.clientWidth,
                            sub: window.__measure(sub),
                            endDisplay: getComputedStyle(end).display,
                            summary: tab('EventsSummary'),
                            live: tab('EventsLive'),
                            report: tab('EventsReport'),
                            docWidth: document.documentElement.scrollWidth,
                            vw: innerWidth
                        };
                    });
                    const base = width <= 850 ? 44 : 36;
                    assert.equal(state.firstChildId, 'EventsSubMenuSpan', `${width} ${theme} tabs are first child of #column_l`);
                    assert.equal(state.span.display, 'block', `${width} ${theme} tabs span display`);
                    assert.equal(state.span.backgroundColor, 'rgba(0, 0, 0, 0)', `${width} ${theme} no full-width bar background`);
                    assert.equal(state.span.borderTopWidth, 0, `${width} ${theme} no full-width bar border`);
                    assert.equal(state.span.marginBottom, '14px', `${width} ${theme} tabs margin-bottom`);
                    assert.ok(state.span.width < state.columnWidth - 1, `${width} ${theme} tabs stay compact (${state.span.width}/${state.columnWidth})`);
                    assert.equal(state.sub.display, 'inline-flex', `${width} ${theme} #EventsSubMenu inline-flex`);
                    assert.equal(state.sub.gap, '6px', `${width} ${theme} #EventsSubMenu gap`);
                    assert.equal(state.sub.backgroundColor, 'rgba(0, 0, 0, 0)', `${width} ${theme} #EventsSubMenu transparent`);
                    assert.equal(state.sub.borderTopWidth, 0, `${width} ${theme} #EventsSubMenu no border`);
                    assert.equal(state.endDisplay, 'none', `${width} ${theme} .topbar_td_end hidden`);
                    for (const [name, tab] of [['summary', state.summary], ['live', state.live], ['report', state.report]]) {
                        assert.equal(tab.fontSize, 12, `${width} ${theme} ${name} font-size`);
                        assert.equal(tab.fontWeight, '700', `${width} ${theme} ${name} weight`);
                        assert.equal(tab.padding, '8px 14px', `${width} ${theme} ${name} padding`);
                        assert.equal(tab.borderRadius, '6px', `${width} ${theme} ${name} radius`);
                        assert.ok(tab.height >= base, `${width} ${theme} ${name} height ${tab.height} < ${base}`);
                    }
                    if (theme === 'light') {
                        assert.equal(state.live.backgroundColor, 'rgb(238, 242, 255)', `${width} active light tab background`);
                        assert.equal(state.live.color, 'rgb(37, 63, 136)', `${width} active light tab text`);
                        assert.equal(state.live.borderTopColor, 'rgb(196, 210, 255)', `${width} active light tab border`);
                        assert.equal(state.summary.backgroundColor, 'rgb(255, 255, 255)', `${width} inactive light tab background`);
                        assert.equal(state.summary.color, 'rgb(38, 52, 76)', `${width} inactive light tab text`);
                        assert.equal(state.summary.borderTopColor, 'rgb(168, 182, 200)', `${width} inactive light tab border`);
                    } else {
                        assert.equal(state.live.backgroundColor, 'rgb(73, 63, 82)', `${width} active dark tab background`);
                        assert.equal(state.live.color, 'rgb(211, 193, 255)', `${width} active dark tab text`);
                        assert.equal(state.live.borderTopColor, 'rgb(211, 193, 255)', `${width} active dark tab border`);
                        assert.equal(state.summary.backgroundColor, 'rgb(57, 54, 51)', `${width} inactive dark tab background`);
                        assert.equal(state.summary.color, 'rgb(208, 199, 189)', `${width} inactive dark tab text`);
                        assert.equal(state.summary.borderTopColor, 'rgb(98, 91, 84)', `${width} inactive dark tab border`);
                    }
                    assert.ok(state.docWidth <= state.vw, `${width} ${theme} no horizontal overflow`);
                    const hidden = await page.evaluate(() => {
                        const span = document.getElementById('EventsSubMenuSpan');
                        span.style.display = 'none';
                        const hiddenDisplay = getComputedStyle(span).display;
                        span.style.display = '';
                        return { hiddenDisplay, shownDisplay: getComputedStyle(span).display };
                    });
                    assert.equal(hidden.hiddenDisplay, 'none', `${width} ${theme} inline display none still hides tabs`);
                    assert.equal(hidden.shownDisplay, 'block', `${width} ${theme} clearing inline display restores tabs`);
                }
                const topbarState = await page.evaluate(() => {
                    const topbar = document.getElementById('topbar');
                    document.body.classList.add('nt-topbar-empty');
                    const emptyDisplay = getComputedStyle(topbar).display;
                    document.body.classList.remove('nt-topbar-empty');
                    return { emptyDisplay, restoredDisplay: getComputedStyle(topbar).display };
                });
                assert.equal(topbarState.emptyDisplay, 'none', `${width} empty #topbar stays hidden`);
                assert.notEqual(topbarState.restoredDisplay, 'none', `${width} #topbar can render when not empty`);
                // Hover, focus and wrapping at 390.
                const cdp = await page.context().newCDPSession(page);
                await cdp.send('DOM.enable');
                await cdp.send('CSS.enable');
                const doc = await cdp.send('DOM.getDocument');
                const node = await cdp.send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: '#EventsSummary' });
                await cdp.send('CSS.forcePseudoState', { nodeId: node.nodeId, forcedPseudoClasses: ['hover'] });
                const hover = await page.evaluate(() => window.__measure('#EventsSummary'));
                const darkNow = await page.evaluate(() => document.body.classList.contains('nt-admin-dark-preview'));
                assert.equal(hover.backgroundColor, darkNow ? 'rgb(73, 63, 82)' : 'rgb(244, 247, 255)', `${width} summary tab hover background`);
                await cdp.send('CSS.forcePseudoState', { nodeId: node.nodeId, forcedPseudoClasses: ['focus-visible'] });
                const focus = await page.evaluate(() => {
                    const s = getComputedStyle(document.getElementById('EventsSummary'));
                    return { style: s.outlineStyle, width: parseFloat(s.outlineWidth), offset: s.outlineOffset };
                });
                assert.equal(focus.style, 'solid', `${width} summary tab focus style`);
                assert.equal(focus.width, 3, `${width} summary tab focus width`);
                assert.equal(focus.offset, '2px', `${width} summary tab focus offset`);
                await cdp.send('CSS.forcePseudoState', { nodeId: node.nodeId, forcedPseudoClasses: [] });
                await cdp.detach();
                if (width === 390) {
                    const wrap = await page.evaluate(() => {
                        const row = document.querySelector('#EventsSubMenu tr');
                        const extra = document.createElement('td');
                        extra.className = 'topbar_td';
                        extra.textContent = 'Additional long audit tab label';
                        row.appendChild(extra);
                        const sub = document.getElementById('EventsSubMenu');
                        const state = {
                            flexWrap: getComputedStyle(sub).flexWrap,
                            docWidth: document.documentElement.scrollWidth,
                            vw: innerWidth,
                            spanScroll: document.getElementById('EventsSubMenuSpan').scrollWidth,
                            spanClient: document.getElementById('EventsSubMenuSpan').clientWidth
                        };
                        extra.remove();
                        return state;
                    });
                    assert.equal(wrap.flexWrap, 'wrap', '390 summary tabs allow wrapping');
                    assert.ok(wrap.docWidth <= wrap.vw, `390 summary tabs no overflow ${wrap.docWidth} > ${wrap.vw}`);
                    assert.ok(wrap.spanScroll <= wrap.spanClient + 1, `390 summary tabs stay inside container ${wrap.spanScroll}/${wrap.spanClient}`);
                }
            } finally {
                await page.close();
            }
        }
    } finally {
        await browser.close();
    }
});

test('Session Audit filters, tabs, replay toolbar and controls use Connect light/dark styling', async () => {
    const browser = await launch();
    try {
        for (const width of [1270, 390]) {
            const page = await openFixture(browser, AUDIT_FIXTURE, { width, height: 900 });
            try {
                for (const theme of ['light', 'dark']) {
                    if (theme === 'dark') await page.evaluate(() => document.body.classList.add('nt-connect-dark', 'nt-admin-dark-preview'));
                    const base = width <= 850 ? 44 : 36;
                    const state = await page.evaluate(() => {
                        const m = window.__measure;
                        const speedSelect = document.querySelector('#ntSessionAuditWorkspace .nt-ssh-replay-toolbar select');
                        const timeSpan = document.getElementById('sshTimeText');
                        const toolbar = document.querySelector('.nt-ssh-replay-toolbar');
                        const tabs = document.querySelector('.nt-audit-tabs');
                        const play = document.getElementById('sshPlay');
                        return {
                            filterLabel: m('#ntSessionAuditWorkspace .nt-audit-filters > label'),
                            filterInput: m('#ntSessionAuditWorkspace .nt-audit-filters input'),
                            filterSelect: m('#ntSessionAuditWorkspace .nt-audit-filters select'),
                            filterButton: m('#ntSessionAuditWorkspace .nt-audit-filters button'),
                            tabActive: m('#ntSessionAuditWorkspace .nt-audit-tabs button.is-active'),
                            tabInactive: m('#ntSessionAuditWorkspace .nt-audit-tabs button:not(.is-active)'),
                            sshToolbar: m('.nt-ssh-replay-toolbar'),
                            guiToolbar: m('.nt-gui-replay-toolbar'),
                            play: m('#sshPlay'),
                            pause: m('#sshPause'),
                            restart: m('#sshRestart'),
                            speedLabel: m('#sshSpeedLabel'),
                            speedSelect: m(speedSelect),
                            timeSpan: m(timeSpan),
                            recordingSelected: m('#ntSessionAuditWorkspace .nt-audit-recording.is-selected'),
                            recordingIcon: m('#ntSessionAuditWorkspace .nt-audit-recording-icon'),
                            detail: m('#ntSessionAuditWorkspace .nt-audit-detail'),
                            metaRow: m('#ntSessionAuditWorkspace .nt-audit-meta-row'),
                            metaDd: m('#ntSessionAuditWorkspace .nt-audit-meta-row dd'),
                            nativeLink: m('#auditNativeLink'),
                            tabsRect: window.__rect(tabs),
                            toolbarRect: window.__rect(toolbar),
                            playRect: window.__rect(play),
                            speedLabelRect: window.__rect(document.getElementById('sshSpeedLabel')),
                            speedSelectRect: window.__rect(speedSelect),
                            timeRect: window.__rect(timeSpan)
                        };
                    });
                    assert.ok(state.filterLabel.height >= base, `${width} ${theme} filter label height ${state.filterLabel.height}`);
                    for (const [name, control] of [['input', state.filterInput], ['select', state.filterSelect], ['button', state.filterButton]]) {
                        assert.ok(control.height >= base, `${width} ${theme} filter ${name} height ${control.height}`);
                        assert.equal(control.fontSize, 13, `${width} ${theme} filter ${name} font-size`);
                        assert.equal(control.fontWeight, '600', `${width} ${theme} filter ${name} weight`);
                        assert.ok(control.contrast >= 4.5, `${width} ${theme} filter ${name} contrast ${control.contrast}`);
                    }
                    assert.equal(state.filterLabel.fontSize, 13, `${width} ${theme} filter label font-size`);
                    assert.equal(state.filterLabel.fontWeight, '600', `${width} ${theme} filter label weight`);
                    assert.equal(state.filterButton.width, base, `${width} ${theme} filter refresh width`);
                    assert.equal(state.filterButton.padding, '0px', `${width} ${theme} filter refresh padding`);
                    if (theme === 'light') {
                        for (const key of ['filterLabel', 'filterSelect', 'filterButton']) assert.equal(state[key].backgroundColor, 'rgb(255, 255, 255)', `${width} light ${key} bg`);
                        assert.equal(state.filterInput.backgroundColor, 'rgba(0, 0, 0, 0)', `${width} light filter input transparent`);
                        assert.equal(state.filterSelect.color, 'rgb(38, 52, 76)', `${width} light filter select ink`);
                        assert.equal(state.filterSelect.borderTopColor, 'rgb(168, 182, 200)', `${width} light filter select border`);
                    } else {
                        for (const key of ['filterLabel', 'filterSelect', 'filterButton']) assert.equal(state[key].backgroundColor, 'rgb(48, 46, 44)', `${width} dark ${key} bg`);
                        assert.equal(state.filterInput.backgroundColor, 'rgba(0, 0, 0, 0)', `${width} dark filter input transparent`);
                        assert.equal(state.filterSelect.color, 'rgb(244, 240, 235)', `${width} dark filter select ink`);
                        assert.equal(state.filterSelect.borderTopColor, 'rgb(142, 130, 119)', `${width} dark filter select border`);
                    }
                    assert.equal(state.tabActive.fontSize, 12, `${width} ${theme} audit active tab size`);
                    assert.equal(state.tabActive.fontWeight, '700', `${width} ${theme} audit active tab weight`);
                    assert.equal(state.tabActive.padding, '8px 14px', `${width} ${theme} audit active tab padding`);
                    assert.equal(state.tabActive.borderRadius, '6px', `${width} ${theme} audit active tab radius`);
                    assert.ok(state.tabActive.height >= base, `${width} ${theme} audit active tab height`);
                    if (theme === 'light') {
                        assert.equal(state.tabActive.backgroundColor, 'rgb(238, 242, 255)');
                        assert.equal(state.tabActive.color, 'rgb(37, 63, 136)');
                        assert.equal(state.tabInactive.backgroundColor, 'rgb(255, 255, 255)');
                    } else {
                        assert.equal(state.tabActive.backgroundColor, 'rgb(73, 63, 82)');
                        assert.equal(state.tabActive.color, 'rgb(211, 193, 255)');
                        assert.equal(state.tabInactive.backgroundColor, 'rgb(57, 54, 51)');
                    }
                    for (const [name, toolbar] of [['ssh', state.sshToolbar], ['gui', state.guiToolbar]]) {
                        assert.equal(toolbar.display, 'flex', `${width} ${theme} ${name} toolbar display`);
                        assert.equal(toolbar.flexWrap, 'wrap', `${width} ${theme} ${name} toolbar wrap`);
                        assert.equal(toolbar.alignItems, 'center', `${width} ${theme} ${name} toolbar align`);
                        assert.equal(toolbar.gap, '8px', `${width} ${theme} ${name} toolbar gap`);
                        assert.equal(toolbar.paddingTop, '10px', `${width} ${theme} ${name} toolbar padding-top`);
                        assert.equal(toolbar.marginTop, '0px', `${width} ${theme} ${name} toolbar margin-top`);
                        assert.equal(toolbar.marginRight, '0px', `${width} ${theme} ${name} toolbar margin-right`);
                        assert.equal(toolbar.marginLeft, '0px', `${width} ${theme} ${name} toolbar margin-left`);
                        assert.equal(toolbar.marginBottom, '10px', `${width} ${theme} ${name} toolbar margin-bottom`);
                        assert.equal(toolbar.backgroundColor, 'rgba(0, 0, 0, 0)', `${width} ${theme} ${name} toolbar transparent`);
                    }
                    assert.ok(state.playRect.top >= state.tabsRect.bottom + 8, `${width} ${theme} replay toolbar has clear spacing below tabs`);
                    const buttonSize = { width: base };
                    for (const [name, button] of [['play', state.play], ['pause', state.pause], ['restart', state.restart]]) {
                        assert.ok(button.height >= base, `${width} ${theme} ${name} height ${button.height}`);
                        assert.equal(button.padding, '7px 12px', `${width} ${theme} ${name} padding`);
                        assert.equal(button.borderRadius, '6px', `${width} ${theme} ${name} radius`);
                        assert.equal(button.fontSize, 13, `${width} ${theme} ${name} font-size`);
                        assert.equal(button.fontWeight, '700', `${width} ${theme} ${name} weight`);
                        assert.equal(button.borderTopStyle, 'solid', `${width} ${theme} ${name} solid border`);
                        assert.notEqual(button.borderTopColor, 'rgb(107, 107, 107)', `${width} ${theme} ${name} no native grey border`);
                        assert.ok(button.contrast >= 4.5, `${width} ${theme} ${name} contrast ${button.contrast}`);
                    }
                    if (theme === 'light') {
                        assert.equal(state.play.backgroundColor, 'rgb(54, 87, 179)');
                        assert.equal(state.play.color, 'rgb(255, 255, 255)');
                        for (const button of [state.pause, state.restart]) {
                            assert.equal(button.backgroundColor, 'rgb(255, 255, 255)');
                            assert.equal(button.color, 'rgb(38, 52, 76)');
                            assert.equal(button.borderTopColor, 'rgb(168, 182, 200)');
                        }
                    } else {
                        assert.equal(state.play.backgroundColor, 'rgb(211, 193, 255)');
                        assert.equal(state.play.color, 'rgb(36, 32, 40)');
                        for (const button of [state.pause, state.restart]) {
                            assert.equal(button.backgroundColor, 'rgb(57, 54, 51)');
                            assert.equal(button.color, 'rgb(244, 240, 235)');
                            assert.equal(button.borderTopColor, 'rgb(142, 130, 119)');
                        }
                    }
                    assert.ok(state.speedLabel.display === 'inline-flex' || state.speedLabel.display === 'flex', `${width} ${theme} speed label display`);
                    assert.equal(state.speedLabel.alignItems, 'center', `${width} ${theme} speed label align`);
                    assert.equal(state.speedLabel.gap, '6px', `${width} ${theme} speed label gap`);
                    assert.equal(state.speedLabel.fontSize, 12, `${width} ${theme} speed label size`);
                    assert.equal(state.speedLabel.fontWeight, '600', `${width} ${theme} speed label weight`);
                    assert.ok(state.speedSelect.height >= base, `${width} ${theme} speed select height`);
                    assert.ok(parseFloat(state.speedSelect.paddingRight) >= 28, `${width} ${theme} speed select padding-right ${state.speedSelect.paddingRight}`);
                    assert.equal(state.speedSelect.fontSize, 13, `${width} ${theme} speed select font-size`);
                    assert.equal(state.speedSelect.colorScheme, theme === 'light' ? 'light' : 'dark', `${width} ${theme} speed select color-scheme`);
                    assert.ok(state.speedSelect.contrast >= 4.5, `${width} ${theme} speed select contrast`);
                    if (theme === 'light') {
                        assert.equal(state.speedSelect.backgroundColor, 'rgb(255, 255, 255)');
                        assert.equal(state.speedSelect.color, 'rgb(38, 52, 76)');
                        assert.equal(state.speedSelect.borderTopColor, 'rgb(168, 182, 200)');
                    } else {
                        assert.equal(state.speedSelect.backgroundColor, 'rgb(57, 54, 51)');
                        assert.equal(state.speedSelect.color, 'rgb(244, 240, 235)');
                        assert.equal(state.speedSelect.borderTopColor, 'rgb(142, 130, 119)');
                    }
                    assert.ok(state.speedSelectRect.left >= state.speedLabelRect.left - 0.5 && state.speedSelectRect.right <= state.speedLabelRect.right + 0.5, `${width} ${theme} speed select stays inside its label`);
                    if (width === 1270) assert.ok(state.speedLabelRect.right <= state.timeRect.left + 0.5, `${width} ${theme} speed label before time span`);
                    assert.equal(state.timeSpan.whiteSpace, 'nowrap', `${width} ${theme} time span nowrap`);
                    assert.equal(state.timeSpan.fontSize, 12, `${width} ${theme} time span size`);
                    assert.equal(state.timeSpan.fontWeight, '500', `${width} ${theme} time span weight`);
                    if (width === 1270) {
                        assert.ok(Math.abs((state.timeRect.top + state.timeRect.height / 2) - (state.playRect.top + state.playRect.height / 2)) < 2, '1270 replay time shares the button row');
                    } else {
                        assert.equal(state.timeSpan.flexBasis, '100%', '390 replay time takes its own line');
                        assert.ok(state.timeRect.top >= state.playRect.bottom - 0.5, '390 replay time sits below the buttons');
                    }
                    if (theme === 'light') {
                        assert.equal(state.recordingSelected.backgroundColor, 'rgb(238, 242, 255)');
                        assert.equal(state.recordingIcon.color, 'rgb(54, 87, 179)');
                        assert.equal(state.detail.backgroundColor, 'rgb(255, 255, 255)');
                        assert.equal(state.metaDd.color, 'rgb(38, 52, 76)');
                        assert.equal(state.nativeLink.color, 'rgb(54, 87, 179)');
                    } else {
                        assert.equal(state.recordingSelected.backgroundColor, 'rgb(73, 63, 82)');
                        assert.equal(state.recordingIcon.color, 'rgb(211, 193, 255)');
                        assert.equal(state.detail.backgroundColor, 'rgb(48, 46, 44)');
                        assert.equal(state.metaDd.color, 'rgb(244, 240, 235)');
                        assert.equal(state.nativeLink.color, 'rgb(211, 193, 255)');
                    }
                    if (width === 1270) {
                        const cdp = await page.context().newCDPSession(page);
                        await cdp.send('DOM.enable');
                        await cdp.send('CSS.enable');
                        const doc = await cdp.send('DOM.getDocument');
                        const node = await cdp.send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: '#sshPause' });
                        await cdp.send('CSS.forcePseudoState', { nodeId: node.nodeId, forcedPseudoClasses: ['hover'] });
                        const hover = await page.evaluate(() => window.__measure('#sshPause'));
                        assert.equal(hover.backgroundColor, theme === 'light' ? 'rgb(238, 242, 255)' : 'rgb(73, 63, 82)', `${theme} replay pause hover`);
                        await cdp.send('CSS.forcePseudoState', { nodeId: node.nodeId, forcedPseudoClasses: [] });
                        await cdp.detach();
                        const disabled = await page.evaluate(() => {
                            const el = document.getElementById('sshPause');
                            el.disabled = true;
                            const m = window.__measure(el);
                            el.disabled = false;
                            return m;
                        });
                        assert.equal(disabled.backgroundColor, theme === 'light' ? 'rgb(232, 237, 244)' : 'rgb(73, 69, 65)', `${theme} replay pause disabled bg`);
                        assert.equal(disabled.color, theme === 'light' ? 'rgb(82, 101, 125)' : 'rgb(208, 199, 189)', `${theme} replay pause disabled text`);
                        assert.equal(disabled.cursor, 'not-allowed', `${theme} replay pause disabled cursor`);
                    }
                }
            } finally {
                await page.close();
            }
        }
    } finally {
        await browser.close();
    }
});

test('Live Sessions Active counter and close control share one top row', async () => {
    const browser = await launch();
    try {
        for (const width of [1270, 390]) {
            const page = await openFixture(browser, LIVE_FIXTURE, { width, height: 900 });
            try {
                for (const theme of ['light', 'dark']) {
                    if (theme === 'dark') await page.evaluate(() => document.body.classList.add('nt-connect-dark', 'nt-admin-dark-preview'));
                    const base = width <= 850 ? 44 : 36;
                    const state = await page.evaluate(() => {
                        const actions = document.querySelector('.nt-live-head-actions');
                        const panel = document.getElementById('ntLiveSessionsPanel');
                        return {
                            actions: window.__measure(actions),
                            panel: window.__measure(panel),
                            close: window.__measure(document.getElementById('liveClose')),
                            counter: window.__measure(document.querySelector('.nt-live-count-wrap')),
                            counterLabel: window.__measure(document.querySelector('.nt-live-count-label')),
                            counterValue: window.__measure(document.querySelector('.nt-live-count')),
                            actionsOrder: getComputedStyle(actions).flexDirection
                        };
                    });
                    assert.equal(state.actions.display, 'flex', `${width} ${theme} live head actions flex`);
                    assert.equal(state.actions.flexDirection, 'row', `${width} ${theme} live head actions row`);
                    assert.equal(state.actions.alignItems, 'center', `${width} ${theme} live head actions align center`);
                    assert.equal(state.actions.flexWrap, width <= 850 ? 'wrap' : 'nowrap', `${width} ${theme} live head actions wrap mode`);
                    const close = state.close, counter = state.counter, counterLabel = state.counterLabel, counterValue = state.counterValue;
                    assert.ok(Math.abs((close.top + close.height / 2) - (counter.top + counter.height / 2)) < 2, `${width} ${theme} close/counter share a row`);
                    assert.ok(counter.right <= close.left + 0.5 || close.right <= counter.left + 0.5, `${width} ${theme} close and counter do not overlap`);
                    const left = counter.right <= close.left ? counter : close;
                    const right = counter.right <= close.left ? close : counter;
                    const gap = right.left - left.right;
                    assert.ok(gap >= 8 && gap <= 12, `${width} ${theme} close/counter gap ${gap}`);
                    assert.ok(close.left >= state.panel.left - 0.5 && close.right <= state.panel.right + 0.5, `${width} ${theme} close inside panel`);
                    assert.ok(counter.left >= state.panel.left - 0.5 && counter.right <= state.panel.right + 0.5, `${width} ${theme} counter inside panel`);
                    assert.ok(counter.width < 100, `${width} ${theme} counter stays compact (${counter.width})`);
                    assert.ok(close.width === base && close.height === base, `${width} ${theme} close is ${base}px square`);
                    assert.equal(close.position, 'static', `${width} ${theme} close stays in the row`);
                    if (theme === 'light') {
                        assert.equal(counter.backgroundColor, 'rgb(234, 248, 244)', 'light live counter bg');
                        assert.equal(counter.borderTopColor, 'rgb(150, 203, 189)', 'light live counter border');
                    } else {
                        assert.equal(counter.backgroundColor, 'rgb(37, 70, 59)', 'dark live counter bg');
                        assert.equal(counter.borderTopColor, 'rgb(112, 173, 152)', 'dark live counter border');
                    }
                    assert.ok(counterLabel.contrast >= 4.5, `${width} ${theme} counter label contrast`);
                    assert.ok(counterValue.contrast >= 4.5, `${width} ${theme} counter value contrast`);
                    assert.ok(close.contrast >= 4.5, `${width} ${theme} close contrast`);
                }
            } finally {
                await page.close();
            }
        }
    } finally {
        await browser.close();
    }
});

test('My Files uses Connect file icons, toolbar, path/sort alignment and file rows', async () => {
    const browser = await launch();
    try {
        for (const width of [1270, 390]) {
            const page = await openFixture(browser, FILES_FIXTURE, { width, height: 900 });
            try {
                for (const theme of ['light', 'dark']) {
                    if (theme === 'dark') await page.evaluate(() => document.body.classList.add('nt-connect-dark', 'nt-admin-dark-preview'));
                    await page.evaluate(() => { document.querySelectorAll('#p5filehead button:not(.dropdown-item), #p5filehead input[type="button"]').forEach(button => { button.disabled = true; }); });
                    const base = width <= 850 ? 44 : 36;
                    const iconState = await page.evaluate(() => {
                        const get = sel => {
                            const el = document.querySelector(sel);
                            const s = getComputedStyle(el);
                            return { display: s.display, width: s.width, height: s.height, marginRight: s.marginRight, color: s.color, bgImage: s.backgroundImage };
                        };
                        return {
                            folder: get('.nt-file-icon-1'),
                            file: get('.nt-file-icon-3'),
                            mesh: get('.nt-file-icon-4'),
                            removable: get('.nt-file-icon-5'),
                            legacy: get('.fileIcon1')
                        };
                    });
                    const iconColors = theme === 'light'
                        ? { folder: 'rgb(54, 87, 179)', mesh: 'rgb(114, 84, 177)', file: 'rgb(82, 101, 125)', removable: 'rgb(82, 101, 125)' }
                        : { folder: 'rgb(211, 193, 255)', mesh: 'rgb(185, 162, 230)', file: 'rgb(208, 199, 189)', removable: 'rgb(208, 199, 189)' };
                    for (const key of ['folder', 'file', 'mesh', 'removable']) {
                        assert.ok(iconState[key].display === 'inline-flex' || iconState[key].display === 'flex', `${width} ${theme} ${key} icon display`);
                        assert.equal(iconState[key].width, '20px', `${width} ${theme} ${key} icon width`);
                        assert.equal(iconState[key].height, '20px', `${width} ${theme} ${key} icon height`);
                        assert.equal(iconState[key].marginRight, '8px', `${width} ${theme} ${key} icon margin-right`);
                        assert.equal(iconState[key].color, iconColors[key], `${width} ${theme} ${key} icon color`);
                        assert.equal(iconState[key].bgImage, 'none', `${width} ${theme} ${key} icon has no native image`);
                    }
                    assert.equal(iconState.legacy.bgImage, 'none', `${width} ${theme} legacy fileIcon background removed`);
                    assert.equal(iconState.legacy.display, 'none', `${width} ${theme} legacy fileIcon hidden in My Files`);

                    const fileState = await page.evaluate(() => {
                        const m = window.__measure;
                        const head = document.getElementById('p5filehead');
                        const buttons = [...head.querySelectorAll('button:not(.dropdown-item), input[type="button"]')];
                        const overlap = buttons.some((a, i) => buttons.slice(i + 1).some(b => {
                            const A = a.getBoundingClientRect(), B = b.getBoundingClientRect();
                            return Math.min(A.right, B.right) - Math.max(A.left, B.left) > 0.5 && Math.min(A.bottom, B.bottom) - Math.max(A.top, B.top) > 0.5;
                        }));
                        const row = document.getElementById('fileRow');
                        const rowStyle = getComputedStyle(row);
                        const children = [...row.children].map(el => ({ cls: el.className, rect: (() => { const r = el.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height }; })() }));
                        const rowRect = sel => { const r = row.querySelector(sel).getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height }; };
                        return {
                            head: m(head),
                            buttonStates: Object.fromEntries(['p5FolderUp', 'p5SelectAllButton', 'p5RenameFileButton', 'p5DeleteFileButton', 'p5NewFolderButton', 'p5UploadButton'].map(id => [id, m(document.getElementById(id))])),
                            buttonCount: buttons.length,
                            buttonOverlap: overlap,
                            buttonsInsideHead: buttons.every(b => { const r = b.getBoundingClientRect(), hr = head.getBoundingClientRect(); return r.left >= hr.left - 0.5 && r.right <= hr.right + 0.5; }),
                            subhead: m(document.getElementById('p5filesubhead')),
                            path: m(document.getElementById('p5currentpath')),
                            sort: m(document.getElementById('p5sortdropdown')),
                            row: { display: rowStyle.display, alignItems: rowStyle.alignItems, minHeight: rowStyle.minHeight, padding: rowStyle.padding, height: row.getBoundingClientRect().height, children,
                                checkbox: rowRect('input[type="checkbox"]'), title: rowRect('span[title]:not([title=""])'), fsize: rowRect('.fsize'), size: (() => { const el = [...row.children].find(child => child.tagName === 'SPAN' && !child.getAttribute('title') && !child.classList.contains('fsize')); const r = el.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height }; })() },
                            linkColor: getComputedStyle(row.querySelector('a')).color,
                            legacyDisplay: getComputedStyle(document.querySelector('#legacyIconRow .fileIcon1')).display,
                            toolbarBottom: m(document.getElementById('p5toolbarBottom')),
                            toolbarBottomTd: m(document.querySelector('#p5toolbarBottom td')),
                            docWidth: document.documentElement.scrollWidth,
                            vw: innerWidth
                        };
                    });
                    assert.equal(fileState.head.display, 'flex', `${width} ${theme} filehead flex`);
                    assert.equal(fileState.head.flexWrap, 'wrap', `${width} ${theme} filehead wraps`);
                    assert.equal(fileState.head.gap, '8px', `${width} ${theme} filehead gap`);
                    assert.equal(fileState.head.padding, '10px 12px', `${width} ${theme} filehead padding`);
                    assert.equal(fileState.buttonOverlap, false, `${width} ${theme} filehead buttons do not overlap`);
                    assert.equal(fileState.buttonsInsideHead, true, `${width} ${theme} filehead buttons stay inside`);
                    for (const [id, button] of Object.entries(fileState.buttonStates)) {
                        if (button.display === 'none') continue;
                        assert.equal(button.margin, '0px', `${width} ${theme} ${id} margin reset`);
                        assert.ok(button.height >= base, `${width} ${theme} ${id} height ${button.height}`);
                        assert.equal(button.borderRadius, '6px', `${width} ${theme} ${id} radius`);
                        assert.equal(button.fontSize, 13, `${width} ${theme} ${id} font-size`);
                        assert.equal(button.fontWeight, '600', `${width} ${theme} ${id} weight`);
                        assert.ok(button.contrast >= 4.5, `${width} ${theme} ${id} contrast`);
                    }
                    // Disabled state before enabling.
                    const disabledExpected = theme === 'light' ? ['rgb(232, 237, 244)', 'rgb(82, 101, 125)'] : ['rgb(73, 69, 65)', 'rgb(208, 199, 189)'];
                    assert.equal(fileState.buttonStates.p5UploadButton.backgroundColor, disabledExpected[0], `${width} ${theme} disabled Upload bg`);
                    assert.equal(fileState.buttonStates.p5UploadButton.color, disabledExpected[1], `${width} ${theme} disabled Upload text`);
                    assert.equal(fileState.buttonStates.p5UploadButton.cursor, 'not-allowed', `${width} ${theme} disabled Upload cursor`);
                    // Enable all and verify semantics.
                    const enabled = await page.evaluate(() => {
                        document.querySelectorAll('#p5filehead button:not(.dropdown-item), #p5filehead input[type="button"]').forEach(button => { button.disabled = false; });
                        const m = window.__measure;
                        return Object.fromEntries(['p5FolderUp', 'p5SelectAllButton', 'p5RenameFileButton', 'p5DeleteFileButton', 'p5NewFolderButton', 'p5UploadButton'].map(id => [id, m(document.getElementById(id))]));
                    });
                    const primary = theme === 'light' ? ['rgb(54, 87, 179)', 'rgb(255, 255, 255)'] : ['rgb(211, 193, 255)', 'rgb(36, 32, 40)'];
                    const secondary = theme === 'light' ? ['rgb(255, 255, 255)', 'rgb(38, 52, 76)'] : ['rgb(57, 54, 51)', 'rgb(244, 240, 235)'];
                    const danger = theme === 'light' ? ['rgb(161, 38, 55)', 'rgb(255, 255, 255)'] : ['rgb(255, 183, 189)', 'rgb(48, 46, 44)'];
                    for (const id of ['p5UploadButton', 'p5NewFolderButton']) {
                        assert.equal(enabled[id].backgroundColor, primary[0], `${width} ${theme} ${id} primary bg`);
                        assert.equal(enabled[id].color, primary[1], `${width} ${theme} ${id} primary text`);
                    }
                    assert.equal(enabled.p5DeleteFileButton.color, danger[0], `${width} ${theme} Delete danger text`);
                    assert.equal(enabled.p5DeleteFileButton.backgroundColor, danger[1], `${width} ${theme} Delete danger bg`);
                    for (const id of ['p5FolderUp', 'p5SelectAllButton', 'p5RenameFileButton']) {
                        assert.equal(enabled[id].backgroundColor, secondary[0], `${width} ${theme} ${id} secondary bg`);
                        assert.equal(enabled[id].color, secondary[1], `${width} ${theme} ${id} secondary text`);
                    }
                    // filesubhead alignment.
                    assert.equal(fileState.subhead.display, 'flex', `${width} ${theme} filesubhead flex`);
                    assert.equal(fileState.subhead.alignItems, 'center', `${width} ${theme} filesubhead align center`);
                    assert.equal(fileState.subhead.minHeight, '48px', `${width} ${theme} filesubhead min-height`);
                    assert.ok(fileState.path.right <= fileState.sort.left + 0.5, `${width} ${theme} path and sort do not overlap`);
                    assert.ok(fileState.sort.right <= fileState.subhead.right - 11 && fileState.sort.right >= fileState.subhead.right - 15, `${width} ${theme} sort is right aligned (${fileState.sort.right}/${fileState.subhead.right})`);
                    assert.ok(fileState.sort.width >= 170, `${width} ${theme} sort width ${fileState.sort.width}`);
                    assert.equal(fileState.sort.height, base, `${width} ${theme} sort height`);
                    assert.equal(fileState.sort.paddingRight, '42px', `${width} ${theme} sort padding-right`);
                    assert.equal(fileState.sort.fontSize, 13, `${width} ${theme} sort font-size`);
                    assert.equal(fileState.sort.fontWeight, '600', `${width} ${theme} sort weight`);
                    if (theme === 'light') {
                        assert.equal(fileState.sort.backgroundColor, 'rgb(255, 255, 255)', 'light sort bg');
                        assert.equal(fileState.sort.color, 'rgb(38, 52, 76)', 'light sort ink');
                        assert.equal(fileState.sort.borderTopColor, 'rgb(168, 182, 200)', 'light sort border');
                    } else {
                        assert.equal(fileState.sort.backgroundColor, 'rgb(57, 54, 51)', 'dark sort bg');
                        assert.equal(fileState.sort.color, 'rgb(244, 240, 235)', 'dark sort ink');
                        assert.equal(fileState.sort.borderTopColor, 'rgb(142, 130, 119)', 'dark sort border');
                    }
                    assert.ok(fileState.sort.contrast >= 4.5, `${width} ${theme} sort contrast`);
                    // File row flex order and metrics.
                    assert.equal(fileState.row.display, 'flex', `${width} ${theme} file row flex`);
                    assert.equal(fileState.row.alignItems, 'center', `${width} ${theme} file row align`);
                    assert.equal(fileState.row.minHeight, '44px', `${width} ${theme} file row min-height`);
                    assert.equal(fileState.row.padding, '8px 12px', `${width} ${theme} file row padding`);
                    assert.ok(fileState.row.height >= 44, `${width} ${theme} file row height`);
                    const checkbox = fileState.row.checkbox;
                    const titleSpan = fileState.row.title;
                    const fsize = fileState.row.fsize;
                    const sizeSpan = fileState.row.size;
                    assert.ok(checkbox && titleSpan && fsize && sizeSpan, `${width} ${theme} file row children present`);
                    assert.ok(checkbox.right <= titleSpan.left + 0.5, `${width} ${theme} checkbox before title`);
                    assert.ok(titleSpan.right <= fsize.left + 0.5, `${width} ${theme} title before date`);
                    assert.ok(fsize.right <= sizeSpan.left + 0.5, `${width} ${theme} date before size`);
                    assert.equal(fileState.linkColor, theme === 'light' ? 'rgb(54, 87, 179)' : 'rgb(211, 193, 255)', `${width} ${theme} file link color`);
                    assert.equal(fileState.legacyDisplay, 'none', `${width} ${theme} legacy file icon hidden`);
                    assert.equal(fileState.toolbarBottom.color, theme === 'light' ? 'rgb(82, 101, 125)' : 'rgb(208, 199, 189)', `${width} ${theme} toolbar bottom color`);
                    assert.equal(fileState.toolbarBottomTd.backgroundColor, 'rgba(0, 0, 0, 0)', `${width} ${theme} toolbar bottom td transparent`);
                    assert.ok(fileState.docWidth <= fileState.vw, `${width} ${theme} My Files no overflow`);
                    // Hover and focus on a file toolbar button, plus disabled state.
                    const cdp = await page.context().newCDPSession(page);
                    await cdp.send('DOM.enable');
                    await cdp.send('CSS.enable');
                    const doc = await cdp.send('DOM.getDocument');
                    const node = await cdp.send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: '#p5RenameFileButton' });
                    await cdp.send('CSS.forcePseudoState', { nodeId: node.nodeId, forcedPseudoClasses: ['hover'] });
                    const hover = await page.evaluate(() => window.__measure('#p5RenameFileButton'));
                    assert.equal(hover.backgroundColor, theme === 'light' ? 'rgb(238, 242, 255)' : 'rgb(73, 63, 82)', `${width} ${theme} filehead hover bg`);
                    await cdp.send('CSS.forcePseudoState', { nodeId: node.nodeId, forcedPseudoClasses: ['focus-visible'] });
                    const focus = await page.evaluate(() => {
                        const s = getComputedStyle(document.getElementById('p5RenameFileButton'));
                        return { style: s.outlineStyle, width: parseFloat(s.outlineWidth), color: s.outlineColor, offset: s.outlineOffset };
                    });
                    assert.equal(focus.style, 'solid', `${width} ${theme} filehead focus style`);
                    assert.equal(focus.width, 3, `${width} ${theme} filehead focus width`);
                    assert.equal(focus.offset, '2px', `${width} ${theme} filehead focus offset`);
                    await cdp.detach();
                    const disabledAgain = await page.evaluate(() => {
                        const el = document.getElementById('p5UploadButton');
                        el.disabled = true;
                        const m = window.__measure(el);
                        el.disabled = false;
                        return m;
                    });
                    assert.equal(disabledAgain.backgroundColor, theme === 'light' ? 'rgb(232, 237, 244)' : 'rgb(73, 69, 65)', `${width} ${theme} Upload disabled again bg`);
                    const rowHover = await (async () => {
                        const cdp2 = await page.context().newCDPSession(page);
                        await cdp2.send('DOM.enable');
                        await cdp2.send('CSS.enable');
                        const d = await cdp2.send('DOM.getDocument');
                        const n = await cdp2.send('DOM.querySelector', { nodeId: d.root.nodeId, selector: '#fileRow' });
                        await cdp2.send('CSS.forcePseudoState', { nodeId: n.nodeId, forcedPseudoClasses: ['hover'] });
                        const m = await page.evaluate(() => window.__measure('#fileRow'));
                        await cdp2.send('CSS.forcePseudoState', { nodeId: n.nodeId, forcedPseudoClasses: [] });
                        await cdp2.detach();
                        return m;
                    })();
                    assert.equal(rowHover.backgroundColor, theme === 'light' ? 'rgb(244, 247, 252)' : 'rgb(57, 54, 51)', `${width} ${theme} file row hover bg`);
                }
            } finally {
                await page.close();
            }
        }
    } finally {
        await browser.close();
    }
});

test('top clock replaces the footer clock, hides at <=1100px and the footer row stays collapsed', async () => {
    const browser = await launch();
    try {
        for (const width of [1270, 1101, 1100, 390]) {
            const page = await openFixture(browser, SHELL_FIXTURE, { width, height: 900 });
            try {
                for (const theme of ['light', 'dark']) {
                    if (theme === 'dark') await page.evaluate(() => document.body.classList.add('nt-connect-dark', 'nt-admin-dark-preview'));
                    const state = await page.evaluate(() => {
                        const clock = document.getElementById('ntFooterClock');
                        const appearance = document.getElementById('ntConnectAppearance');
                        const footer = document.getElementById('footer');
                        const style = getComputedStyle(clock);
                        const r = clock.getBoundingClientRect();
                        const a = appearance.getBoundingClientRect();
                        const rows = getComputedStyle(document.getElementById('container')).gridTemplateRows.split(/\s+/).filter(Boolean);
                        return {
                            parentClass: clock.parentElement.className,
                            display: style.display,
                            fontSize: style.fontSize,
                            fontWeight: style.fontWeight,
                            whiteSpace: style.whiteSpace,
                            color: style.color,
                            marginRight: style.marginRight,
                            rect: { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height },
                            appearance: { left: a.left, top: a.top, right: a.right, bottom: a.bottom },
                            footerDisplay: getComputedStyle(footer).display,
                            footerHidden: footer.hidden,
                            lastRow: rows[rows.length - 1]
                        };
                    });
                    assert.equal(state.parentClass, 'masthead-right', `${width} ${theme} clock in masthead-right`);
                    assert.equal(state.fontSize, '12px', `${width} ${theme} clock size`);
                    assert.equal(state.fontWeight, '500', `${width} ${theme} clock weight`);
                    assert.equal(state.whiteSpace, 'nowrap', `${width} ${theme} clock nowrap`);
                    assert.equal(state.color, theme === 'light' ? 'rgb(82, 101, 125)' : 'rgb(208, 199, 189)', `${width} ${theme} clock color`);
                    if (width > 1100) {
                        assert.equal(state.display, 'inline-flex', `${width} ${theme} clock visible`);
                        assert.equal(state.marginRight, '10px', `${width} ${theme} clock margin-right`);
                        assert.ok(state.rect.right <= state.appearance.left - 8, `${width} ${theme} clock does not crowd appearance (${state.rect.right}/${state.appearance.left})`);
                    } else {
                        assert.equal(state.display, 'none', `${width} ${theme} clock hidden <=1100px`);
                    }
                    assert.equal(state.footerDisplay, 'none', `${width} ${theme} footer hidden`);
                    assert.equal(state.lastRow, '0px', `${width} ${theme} footer grid row collapsed (${state.lastRow})`);
                }
            } finally {
                await page.close();
            }
        }
        // .nofooter hides the footer even when the hidden attribute is removed.
        const page = await openFixture(browser, SHELL_FIXTURE, { width: 1270, height: 900 });
        try {
            const behavior = await page.evaluate(() => {
                const footer = document.getElementById('footer');
                footer.hidden = false;
                const withNoFooter = getComputedStyle(footer).display;
                document.body.classList.remove('nofooter');
                const withoutNoFooter = getComputedStyle(footer).display;
                document.body.classList.add('nofooter');
                const restored = getComputedStyle(footer).display;
                return { withNoFooter, withoutNoFooter, restored };
            });
            assert.equal(behavior.withNoFooter, 'none', '.nofooter keeps footer hidden');
            assert.notEqual(behavior.withoutNoFooter, 'none', 'removing nofooter allows footer');
            assert.equal(behavior.restored, 'none', 'adding nofooter hides footer again');
        } finally {
            await page.close();
        }
    } finally {
        await browser.close();
    }
});

test('cross-page audit: native pages, panels and dialogs keep light/dark tokens with no navy remnants', async () => {
    const browser = await launch();
    try {
        const navy = ['rgb(9, 21, 37)', 'rgb(10, 22, 38)', 'rgb(16, 28, 44)', 'rgb(16, 32, 58)', 'rgb(17, 29, 46)', 'rgb(20, 26, 36)', 'rgb(23, 36, 56)', 'rgb(27, 37, 54)', 'rgb(38, 48, 63)', 'rgb(45, 63, 87)', 'rgb(48, 65, 88)', 'rgb(50, 67, 90)', 'rgb(51, 65, 90)', 'rgb(52, 75, 104)', 'rgb(11, 29, 48)', 'rgb(12, 29, 48)', 'rgb(7, 21, 34)', 'rgb(13, 28, 44)', 'rgb(9, 26, 43)', 'rgb(12, 17, 24)', 'rgb(17, 25, 37)', 'rgb(3, 11, 18)'];
        for (const width of [1270, 390]) {
            const page = await openFixture(browser, CROSS_PAGE_FIXTURE, { width, height: 900 });
            try {
                for (const theme of ['light', 'dark']) {
                    if (theme === 'dark') await page.evaluate(() => document.body.classList.add('nt-connect-dark', 'nt-admin-dark-preview'));
                    const state = await page.evaluate(navy => {
                        const roots = ['#p2', '#p4', '#p6', '#p3', '#ntSummaryDashboard', '#ntSessionPolicyPanel', '#ntAccessPanel', '#ntSettingsPanel', '#ntVaultPanel', '#ntLiveSessionsPanel', '#genericModal'];
                        const navyHits = [];
                        for (const el of document.querySelectorAll('body *')) {
                            const inScope = roots.some(r => { const root = document.querySelector(r); return root && (root === el || root.contains(el)); });
                            if (!inScope) continue;
                            const s = getComputedStyle(el);
                            if (s.display === 'none' || s.visibility === 'hidden') continue;
                            if (navy.includes(s.backgroundColor) || navy.includes(s.borderTopColor)) {
                                navyHits.push({ tag: el.tagName, id: el.id, cls: String(el.className).slice(0, 50), bg: s.backgroundColor, border: s.borderTopColor });
                            }
                        }
                        const m = window.__measure;
                        return {
                            navyHits: navyHits.slice(0, 20),
                            p3Filter: m('#p3filterevents'),
                            p3Limit: m('#p3limitdropdown'),
                            p3Label: m('label[for="p3filterevents"]'),
                            p3Title: m('#p3title > .fs-4'),
                            p3Date: m('#p3events .DevSt'),
                            p3Row: m('#p3events td:not(.DevSt)'),
                            p2Link: m('#p2AccountLink'),
                            p2Table: m('#p2logintokens table'),
                            p4Link: m('#p4Link'),
                            p4Baricon: m('#p3users .baricon'),
                            p6Link: m('#p6Link'),
                            p6Stats: m('#serverStats'),
                            policyInput: m('#policyInput'),
                            policySave: m('#ntPolicySave'),
                            accessTd: m('#ntAccessPanel td'),
                            settingsInput: m('#ntSettingsGateway'),
                            vaultTd: m('#ntVaultPanel td'),
                            liveCount: m('.nt-live-count'),
                            modal: m('#genericModal .modal-content'),
                            modalInput: m('#modalField'),
                            modalCancel: m('#modalCancel'),
                            modalOk: m('#modalOk'),
                            docWidth: document.documentElement.scrollWidth,
                            vw: innerWidth
                        };
                    }, navy);
                    assert.deepEqual(state.navyHits, [], `${width} ${theme} legacy navy remnants: ${JSON.stringify(state.navyHits)}`);
                    assert.ok(state.docWidth <= state.vw, `${width} ${theme} cross-page no overflow`);
                    assert.equal(state.p3Title.fontSize, width <= 767 ? 24 : 25, `${width} ${theme} Events title size`);
                    assert.ok(state.p3Filter.height >= (width <= 850 ? 44 : 36), `${width} ${theme} Events filter height`);
                    assert.ok(state.p3Limit.height >= (width <= 850 ? 44 : 36), `${width} ${theme} Events limit height`);
                    if (theme === 'light') {
                        for (const key of ['p3Filter', 'p3Limit']) {
                            assert.equal(state[key].backgroundColor, 'rgb(255, 255, 255)', `${width} light ${key} bg`);
                            assert.equal(state[key].color, 'rgb(38, 52, 76)', `${width} light ${key} ink`);
                            assert.equal(state[key].borderTopColor, 'rgb(168, 182, 200)', `${width} light ${key} border`);
                        }
                        assert.equal(state.p3Label.color, 'rgb(38, 52, 76)', `${width} light Events label`);
                        assert.equal(state.p3Date.backgroundColor, 'rgb(238, 243, 250)', `${width} light Events date header`);
                        assert.equal(state.p3Date.color, 'rgb(52, 74, 103)', `${width} light Events date text`);
                        assert.equal(state.p2Link.color, 'rgb(54, 87, 179)', `${width} light p2 link`);
                        assert.equal(state.p4Link.color, 'rgb(54, 87, 179)', `${width} light p4 link`);
                        assert.equal(state.p6Link.color, 'rgb(54, 87, 179)', `${width} light p6 link`);
                        assert.equal(state.modal.backgroundColor, 'rgb(255, 255, 255)', `${width} light modal bg`);
                    } else {
                        for (const key of ['p3Filter', 'p3Limit']) {
                            assert.equal(state[key].backgroundColor, 'rgb(57, 54, 51)', `${width} dark ${key} bg`);
                            assert.equal(state[key].color, 'rgb(244, 240, 235)', `${width} dark ${key} ink`);
                            assert.equal(state[key].borderTopColor, 'rgb(142, 130, 119)', `${width} dark ${key} border`);
                        }
                        assert.equal(state.p3Label.color, 'rgb(244, 240, 235)', `${width} dark Events label`);
                        assert.ok(state.p3Date.bgLuminance < 0.15, `${width} dark Events date header surface`);
                        assert.ok(state.p3Date.contrast >= 4.5, `${width} dark Events date contrast`);
                        assert.equal(state.p2Link.color, 'rgb(211, 193, 255)', `${width} dark p2 link`);
                        assert.equal(state.p4Link.color, 'rgb(211, 193, 255)', `${width} dark p4 link`);
                        assert.equal(state.p6Link.color, 'rgb(211, 193, 255)', `${width} dark p6 link`);
                        assert.equal(state.p4Baricon.color, 'rgb(208, 199, 189)', `${width} dark p4 baricon color`);
                        assert.equal(state.modal.backgroundColor, 'rgb(48, 46, 44)', `${width} dark modal bg`);
                        assert.equal(state.modalInput.backgroundColor, 'rgb(57, 54, 51)', `${width} dark modal input bg`);
                    }
                    for (const key of ['p2Link', 'p4Link', 'p6Link', 'p3Row', 'p4Baricon', 'policyInput', 'policySave', 'accessTd', 'settingsInput', 'vaultTd', 'liveCount', 'modal', 'modalCancel', 'modalOk']) {
                        assert.ok(state[key].contrast >= 4.5, `${width} ${theme} ${key} contrast ${state[key].contrast}`);
                    }
                    assert.equal(state.p4Baricon.fontSize >= 12, true, `p4 baricon readable`);
                }
            } finally {
                await page.close();
            }
        }
    } finally {
        await browser.close();
    }
});