'use strict';
// Real Chrome checks for the remaining live-staging CSS findings.
// Markup mirrors default3.handlebars, custom.js and the MeshCentral dark
// defaults that ship before custom.css.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { chromium } = require('playwright');

const css = fs.readFileSync('modules/meshcentral/public/styles/custom.css', 'utf8');
const bootstrap = fs.readFileSync('node_modules/bootstrap/dist/css/bootstrap.min.css', 'utf8');
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const launch = () => chromium.launch({ ...(fs.existsSync(CHROME) ? { executablePath: CHROME } : {}), headless: true });

// Legacy MeshCentral style.css/style-bootstrap.css defaults that load before
// custom.css in the real page. They provide the dark native widget surfaces
// that the light administrator overrides must replace.
const LEGACY_DARK = `
html, body { margin: 0; }
body { font-family: "Trebuchet MS", Arial, Helvetica, sans-serif; font-size: 13px; color: #fff; background-color: #1b1b1b; }
:root, body.night {
  --bs-body-bg: #212529;
  --bs-body-color: #dee2e6;
  --bs-border-color: #495057;
  --bs-dropdown-bg: #1c1c1e;
  --bs-dropdown-color: #f8f9fa;
  --bs-dropdown-border-color: #495057;
}
.dropdown-menu { color: #fff; background-color: #1c1c1e; border-color: #495057; }
.dropdown-item { color: #fff; }
#userDropdownMenu { color: #e7eef8; background-color: #292c2c; }
#userDropdownMenuContainer { color: #e7eef8; background-color: #292c2c; }
.userDropdownMenuItem { color: #e7eef8; }
#notifiyBox { display: none; }
.user-menu-container { position: relative; }
#userDropdownMenu { position: absolute; top: 100%; right: 0; z-index: 1000; min-width: 190px; }
#p4 .dropdown-menu { right: 0; left: auto; }
@media (max-width: 850px) { .desktopAction { display: none !important; } }
`;

const SHELL_HEADER = `
  <div id="masthead" class="noselect masthead-container" role="banner">
    <button id="ntAdminMenuButton" type="button">Menu</button>
    <div class="masthead-left"><div class="masthead-title">NT</div><div class="masthead-titles-container"><div class="title">NT Central</div><div class="title2">Control Center</div></div></div>
    <div class="masthead-right">
      <div id="notificationCount" role="button" tabindex="0" aria-label="Notifications" aria-controls="notifiyBox" aria-expanded="false" class="notification-icon position-relative" title="Click to view current notifications" style="display: none;"><i class="fa-solid fa-bell fa-xl text-white"></i><span id="notificationBadge" class="position-absolute top-1 start-100 translate-middle badge rounded-pill bg-danger">2</span></div>
      <div class="user-menu-container">
        <div id="userDropdown">
          <div id="userDropdownButton">
            <img id="userDropdownImage" src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='24' height='24'/%3E" alt="User" />
            <span id="userDropdownName" class="LogoffLinkColor">adib</span>
            <i class="fa fa-chevron-down LogoffLinkColor" style="font-size: 12px;"></i>
          </div>
          <div id="userDropdownMenu" style="display: none">
            <div id="userDropdownMenuContainer">
              <div class="userDropdownMenuItem" data-action="notes"><i class="fa fa-sticky-note userDropdownMenuIcon"></i><span>Personal Notes</span></div>
              <div class="userDropdownMenuItem" data-action="account"><i class="fa fa-user userDropdownMenuIcon"></i><span>My Account</span></div>
              <div class="userDropdownMenuItem" data-action="logout"><i class="fa fa-sign-out userDropdownMenuIcon"></i><span>Log out</span></div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
  <div class="sidebar flex-column" id="page_leftbar">
    <nav class="nav flex-column">
      <div id="ntAdminNavWorkspace" class="nt-admin-nav-label">Workspace</div>
      <a class="nav-link nt-active nt-has-nav-text" id="LeftMenuMyDevices" href="#" aria-label="All Devices"><i class="fa-solid fa-computer"></i><span class="nt-nav-text">All Devices</span></a>
      <a class="nav-link nt-has-nav-text" id="LeftMenuMyEvents" href="#" aria-label="Summary"><i class="fa-solid fa-calendar-alt"></i><span class="nt-nav-text">Summary</span></a>
      <a class="nav-link nt-has-nav-text" id="LeftMenuVault" href="#" aria-label="Credential Vault"><i class="fa-solid fa-key"></i><span class="nt-nav-text">Credential Vault</span></a>
      <a class="nav-link nt-has-nav-text" id="LeftMenuAccess" href="#" aria-label="Access Control"><i class="fa-solid fa-user-lock"></i><span class="nt-nav-text">Access Control</span></a>
      <a class="nav-link nt-has-nav-text" id="LeftMenuMyUsers" href="#" aria-label="Users Account"><i class="fa-solid fa-users"></i><span class="nt-nav-text">Users Account</span></a>
      <a class="nav-link nt-has-nav-text" id="LeftMenuSettings" href="#" aria-label="Settings"><i class="fa-solid fa-gear"></i><span class="nt-nav-text">Settings</span></a>
    </nav>
  </div>
`;

const SHELL_FOOTER = `
  <div id="footer">
    <span id="ntFooterCopyright">Copyright © NT360 Sdn Bhd</span>
    <div class="footer1"></div>
    <div class="footer2"><div class="row"><div class="col-md-6"></div><div class="col-md-6"><a id="verifyEmailId2" style="display:none" href="#">Verify Email</a> &nbsp;<a id="termsLinkFooter" href="terms">Terms &amp; Privacy</a></div></div></div>
    <span id="ntFooterClock">Fri, 01 Jan 2027, 23:55:37 GMT+8 · Malaysia</span>
  </div>
`;

const WORKSPACE_FIXTURE = `<!doctype html><html><head><meta charset="utf-8"><style>${bootstrap}</style><style>${LEGACY_DARK}</style><style>${css}</style><style>*, *::before, *::after { transition: none !important; animation: none !important; }</style></head>
<body class="night fullscreen nt-full-admin nt-role-resolved nt-admin-drawer-ready">
<a class="nt-skip-link" href="#column_l">Skip to main content</a>
<div id="container" style="display:grid">
  ${SHELL_HEADER}
  <div id="column_l">
    <section id="ntSummaryDashboard" class="nt-summary-dashboard">
      <div class="nt-summary-head"><div><span class="nt-summary-eyebrow">CONNECT ANALYTICS</span><h2>Access Summary</h2><p>Understand access patterns, session activity and peak connection times.</p></div></div>
      <div class="nt-summary-panel"><div class="nt-summary-bars">
        <div class="nt-summary-bar-row"><span class="nt-summary-rank">1</span><div class="nt-summary-bar-main"><div class="nt-summary-bar-label"><strong>NT-CoreSwitch</strong><span class="nt-summary-badge">Device</span></div><div class="nt-summary-bar-track"><span style="width:80%"></span></div></div><div class="nt-summary-bar-value"><strong>5</strong><small>1h 20m</small></div></div>
      </div></div>
      <div class="nt-summary-panel"><div class="nt-summary-pairs">
        <div class="nt-summary-pair"><span class="nt-summary-rank">1</span><div class="nt-summary-pair-main"><div class="nt-summary-pair-label"><strong>admin</strong><span class="nt-summary-arrow">→</span><strong>NT-CoreSwitch</strong><span class="nt-summary-badge">Device</span></div><div class="nt-summary-bar-track"><span style="width:60%"></span></div></div><div class="nt-summary-bar-value"><strong>3</strong><small>45m</small></div></div>
      </div></div>
      <div class="nt-summary-panel"><div class="nt-summary-list">
        <div class="nt-summary-list-row"><span class="nt-summary-rank">1</span><div class="nt-summary-list-main"><strong>admin</strong><small>2 targets</small></div><div class="nt-summary-bar-value"><strong>4</strong><small>1h</small></div></div>
      </div></div>
    </section>

    <section id="ntGroupsSection" class="nt-groups-section">
      <div class="nt-group-separator-heading">
        <div><span class="nt-summary-eyebrow">ACCESS CONTROL</span><h2>Access groups</h2><p>Access Groups and the devices assigned to each group.</p></div>
        <div class="nt-groups-controls">
          <label class="nt-groups-search"><i class="fa-solid fa-magnifying-glass"></i><input id="ntGroupsSearch" type="search" aria-label="Search access groups" placeholder="Search groups or devices..."></label>
          <button type="button" class="nt-summary-btn" id="ntGroupsRefresh"><i class="fa-solid fa-rotate"></i> Refresh</button>
          <button type="button" class="nt-summary-btn is-primary" id="ntGroupsManageGroups"><i class="fa-solid fa-users-gear"></i> Manage Groups</button>
        </div>
      </div>
    </section>

    <section id="ntSessionAuditWorkspace">
      <header class="nt-audit-toolbar"><div><span class="nt-audit-eyebrow">AUDIT EVIDENCE</span><h2>Recorded sessions</h2><p>Replay privileged access and investigate who connected, where they connected and what occurred.</p></div></header>
      <div class="nt-audit-layout">
        <aside class="nt-audit-list" aria-label="Recorded sessions">
          <button type="button" class="nt-audit-recording is-selected">
            <span class="nt-audit-recording-icon"><i class="fa-solid fa-display"></i></span>
            <span class="nt-audit-recording-copy"><strong>NT-CoreSwitch</strong><small>admin</small><span>2027-01-01 · 10:00</span></span>
            <span class="nt-audit-duration">12 minutes</span>
          </button>
        </aside>
        <section class="nt-audit-detail"></section>
      </div>
    </section>

    <section id="ntVaultPanel" style="display:none">
      <header class="nt-vault-head"><div class="nt-vault-head-text"><span class="nt-vault-eyebrow">PRIVILEGED ACCESS</span><h2>Credential Vault</h2><p>Manage credentials for devices and web applications.</p></div>
        <div class="nt-vault-head-right"><div class="nt-vault-head-actions"><button type="button" class="nt-vault-btn">Refresh</button><button type="button" class="nt-vault-btn is-primary">Add Credential</button><button type="button" class="nt-vault-btn nt-vault-close" title="Close" aria-label="Close credential vault">×</button></div></div></header>
      <div class="nt-vault-body">
        <div class="nt-vault-tabs"><button type="button" class="nt-vault-tab is-active">Credentials</button><button type="button" class="nt-vault-tab">Directories</button><button type="button" class="nt-vault-tab">Audit</button></div>
        <div class="nt-vault-table-wrap"><table class="nt-vault-table"><thead><tr><th>Name</th><th>Status</th></tr></thead><tbody><tr><td class="nt-vault-empty-cell" colspan="2">No credentials yet.</td></tr></tbody></table></div>
      </div>
    </section>

    <section id="ntAccessPanel" style="display:none">
      <header class="nt-vault-head"><div class="nt-vault-head-text"><span class="nt-vault-eyebrow">ACCESS CONTROL</span><h2>Just-in-Time Access</h2><p>Approve or deny elevated access requests.</p></div>
        <div class="nt-vault-head-right"><div class="nt-vault-head-actions"><button type="button" class="nt-vault-btn">Refresh</button><button type="button" class="nt-vault-btn is-primary">Approve</button><button type="button" class="nt-vault-btn nt-vault-close" title="Close" aria-label="Close access control">×</button></div></div></header>
      <div class="nt-vault-body">
        <div class="nt-vault-tabs"><button type="button" class="nt-vault-tab is-active">Approvals</button><button type="button" class="nt-vault-tab">My Requests</button></div>
        <div class="nt-vault-table-wrap"><table class="nt-vault-table"><thead><tr><th>Target</th><th>Status</th></tr></thead><tbody><tr><td class="nt-vault-empty-cell" colspan="2">No pending access requests.</td></tr></tbody></table></div>
      </div>
    </section>

    <section id="ntSettingsPanel" style="display:none">
      <header class="nt-vault-head"><div class="nt-vault-head-text"><span class="nt-vault-eyebrow">ADMINISTRATION</span><h2>Settings</h2><p>Manage server integration and retention.</p></div>
        <div class="nt-vault-head-right"><div class="nt-vault-head-actions"><button type="button" class="nt-vault-btn">Refresh</button><button type="button" class="nt-vault-btn is-primary">Save Settings</button><button type="button" class="nt-vault-btn nt-vault-close" title="Close" aria-label="Close settings">×</button></div></div></header>
      <div class="nt-vault-body"><div class="nt-settings-card"><div class="nt-settings-card-head"><div><h3>Network</h3></div><button type="button" class="nt-settings-icon-btn" aria-label="Edit gateway">✎</button></div><div class="nt-settings-actions"><button type="button" class="nt-vault-btn is-primary">Apply</button><button type="button" class="nt-vault-btn">Cancel</button></div></div></div>
    </section>

    <section id="ntLiveSessionsPanel" style="display:none">
      <header class="nt-live-head"><div><span class="nt-live-eyebrow">REAL-TIME AUDIT</span><h2>Live Sessions</h2><p>Monitor and control active connections.</p></div>
        <div class="nt-live-head-actions"><button type="button" class="nt-live-close" title="Close">×</button><button type="button" class="nt-vault-btn nt-vault-close" title="Close" aria-label="Close live sessions">×</button><button type="button" class="nt-live-refresh">Refresh now</button></div></header>
      <div class="nt-live-body"><table class="nt-live-table"><thead><tr><th>User</th><th>Device</th></tr></thead><tbody><tr><td class="nt-live-user-name">admin</td><td>NT-CoreSwitch</td></tr></tbody></table></div>
    </section>

    <section id="ntSessionPolicyPanel" style="display:none">
      <header class="nt-policy-head"><div><span class="nt-policy-eyebrow">ACCESS CONTROL</span><h2>Session Policy</h2><p>Session idle timeout and restrictions.</p></div>
        <div class="nt-policy-actions"><button type="button" class="nt-policy-close nt-vault-btn" title="Close">×</button></div></header>
      <div class="nt-policy-layout"><div class="nt-policy-list"><div class="nt-policy-tabs"><button type="button" class="nt-policy-tab is-active">Global</button><button type="button" class="nt-policy-tab">Group Policy</button></div></div><div class="nt-policy-editor"><div class="nt-policy-actions"><button type="button" class="nt-vault-btn is-primary" id="ntPolicySave">Save Policy</button></div></div></div>
    </section>
  </div>
  ${SHELL_FOOTER}
</div>
</body></html>`;

const NATIVE_ADMIN_FIXTURE = `<!doctype html><html><head><meta charset="utf-8"><style>${bootstrap}</style><style>${LEGACY_DARK}</style><style>${css}</style><style>*, *::before, *::after { transition: none !important; animation: none !important; }</style></head>
<body class="night fullscreen nt-full-admin nt-role-resolved nt-admin-drawer-ready">
<div id="container" style="display:grid">
  ${SHELL_HEADER}
  <div id="column_l">
    <div id="devListToolbarSpan" class="noselect d-flex align-items-center p-1">
      <div id="devListToolbar" class="d-flex align-items-center visually-hidden">
        <input type="button" class="btn btn-secondary me-1 btn-sm" id="SelectAllButton" value="Select All" />
        <input type="button" class="btn btn-primary me-1 btn-sm" id="GroupActionButton" disabled="disabled" value="Group Action" />
        <div class="form-check" title="Show devices operating system name"><input class="form-check-input me-1" type="checkbox" id="RealNameCheckBox" /><label class="form-check-label" for="RealNameCheckBox">OS Name</label></div>
      </div>
      <div id="kvmListToolbar" class="d-flex align-items-center style14 visually-hidden" inert>
        <button class="btn btn-secondary btn-sm fa-layers fa-fw me-1" style="width: 30px; height: 31px; display:none" title="Collapse All" id="CollapseAllButton2" onclick="cmexpandaction(2)"><i class="fa-solid fa-chevron-up"></i><i class="fa-solid fa-chevron-down"></i></button>
        <span id="KvmDesktopButtons">
          <input type="button" class="btn btn-success me-1 btn-sm" value="Connect All" />
          <div class="form-check form-check-inline me-1 align-middle" title="Automatic connect"><input class="form-check-input me-1" type="checkbox" id="autoConnectDesktopCheckbox" /><label class="form-check-label" for="autoConnectDesktopCheckbox">Auto</label></div>
        </span>
      </div>
    </div>

    <div id="p3">
      <div id="p3title" class="d-flex align-items-center"><div class="fs-4 fw-bold">My Events</div></div>
      <table class="pTable"><tr>
        <td class="auto-style1 d-flex justify-content-end p-1"><div class="d-flex align-items-center"><label for="p3filterevents" class="me-1">Filter</label><select id="p3filterevents" class="form-select-sm me-2"><option>All Logs</option></select><label for="p3limitdropdown" class="me-1">Show</label><select id="p3limitdropdown" class="form-select-sm me-2"><option>Last 60</option></select><a href="#" onclick="return false"><i class="fa-solid fa-download" title="Download Events"></i></a></div></td>
      </tr></table>
      <div id="p3events"><table class="table table-hover p3eventsTable" cellpadding="0" cellspacing="0"><tr><td colspan="4" class="DevSt">1/2/2027</td></tr><tr onclick="return false" role="button"><td style="width:18px"><i class="fa-fw fa-solid fa-computer"></i></td><td class="g1">&nbsp;</td><td class="style10">10:00 - admin → Device connected</td></tr><tr></tr></table></div>
    </div>

    <div id="p4">
      <div id="p4title" class="d-flex align-items-center"><div class="fs-4 fw-bold">Users Account</div></div>
      <table class="pTable"><tr>
        <td id="p4toolbarActions" class="style14 d-flex align-items-center flex-wrap p-1">
          <div class="d-flex align-items-center">
            <input type="button" id="UsersSelectAllButton" class="btn btn-secondary btn-sm me-1" value="Select All" />
            <input type="button" id="UsersGroupActionButton" class="btn btn-primary btn-sm me-1" disabled="disabled" value="Group Action" />
            <input id="UserNewAccountButton" class="btn btn-success btn-sm me-1" type="button" value="New Account..." />
            <div class="btn-group me-1 mobileActionDropdown">
              <button type="button" class="btn btn-secondary btn-sm" data-bs-toggle="dropdown" aria-expanded="false">More&nbsp;<i class="fa-solid fa-chevron-down fa-xs"></i></button>
              <div class="dropdown-menu show">
                <button type="button" class="dropdown-item">Broadcast</button>
                <button type="button" class="dropdown-item">Download user information</button>
                <button type="button" id="p4MobileUserBatchCreate" class="dropdown-item" style="display:none">Batch create accounts</button>
                <button type="button" class="dropdown-item">Settings</button>
              </div>
            </div>
            <div class="d-inline-flex align-items-center">
              <input id="UserSearchInput" type="search" class="form-control-sm me-1" aria-label="Filter users" placeholder="Filter" autocomplete="off" />
            </div>
          </div>
          <div class="d-flex align-items-center ms-auto desktopAction">
            <input type="button" class="btn btn-primary btn-sm me-2" style="margin-right:6px" value="Broadcast" />
            <a href="#" onclick="return false"><i role="button" class="fa-solid fa-download me-2" title="Download user information"></i></a>
            <a href="#" onclick="return false"><i role="button" id="p4UserBatchCreate" style="display:none" title="Batch create many user accounts" class="fa-solid fa-upload me-1"></i></a>
            <i style="cursor:pointer;margin-top:3px;margin-left:6px" id="usersListToolbarSettings" class="fa-solid fa-cog" title="Settings" role="button" tabindex="0" aria-label="User view settings"></i>
          </div>
        </td>
      </tr></table>
      <div id="p3users"><table class="table table-hover" cellpadding="0" cellspacing="0">
        <thead><tr><th>Name</th><th style="width:80px">Device Groups</th><th style="width:120px">Last Access</th><th style="width:120px">Permissions</th></tr></thead>
        <tbody>
          <tr><td class="userTableHeader" colspan="4">Online Users</td></tr>
          <tr tabindex="0">
            <td><div><div class="baricon"><input class="UserCheckbox form-check-input me-2" value="user%2F%2Fadmin" type="checkbox" checked /></div><div style="cursor:pointer"><div class="baricon"><i class="fa-fw fa-solid fa-user"></i></div><div><div><span style="line-height:24px">admin <a href="mailto:admin@example.com">admin@example.com</a></span></div></div></div></div></td>
            <td style="text-align:center">0</td><td style="text-align:center"><span>1/1/2027</span></td><td style="text-align:center"><a href="#" style="cursor:pointer"><span title="Server Permissions">Administrator</span></a></td>
          </tr>
          <tr><td class="userTableHeader" colspan="4">Offline Users</td></tr>
          <tr tabindex="0">
            <td><div><div class="baricon"><input class="UserCheckbox form-check-input me-2" value="user%2F%2Fadib" type="checkbox" /></div><div style="cursor:pointer"><div class="baricon"><i class="fa-fw fa-solid fa-user gray"></i></div><div><div><span style="line-height:24px">adib <a href="mailto:adib@example.com">adib@example.com</a></span></div></div></div></div></td>
            <td style="text-align:center">1</td><td style="text-align:center"><span>1/1/2027</span></td><td style="text-align:center"><a href="#" style="cursor:pointer"><span title="Server Permissions">User</span></a></td>
          </tr>
        </tbody>
      </table></div>
    </div>
  </div>
  ${SHELL_FOOTER}
</div>
</body></html>`;

function installHelpers() {
    window.__audit = {
        rgba(value) {
            const v = String(value).match(/[\d.]+/g);
            if (!v) return [0, 0, 0, 0];
            const n = v.map(Number);
            return [n[0], n[1], n[2], n.length > 3 ? n[3] : 1];
        },
        over(fg, bg) {
            const a = fg[3] + bg[3] * (1 - fg[3]);
            if (!a) return [0, 0, 0, 0];
            return [0, 1, 2].map(i => (fg[i] * fg[3] + bg[i] * bg[3] * (1 - fg[3])) / a).concat(a);
        },
        background(el) {
            const stack = [];
            for (let e = el; e; e = e.parentElement) stack.push(this.rgba(getComputedStyle(e).backgroundColor));
            return stack.reverse().reduce((bg, fg) => this.over(fg, bg), [255, 255, 255, 1]);
        },
        style(sel, pseudo) {
            const el = typeof sel === 'string' ? document.querySelector(sel) : sel;
            if (!el) throw new Error('Missing element ' + sel);
            const s = getComputedStyle(el, pseudo);
            const r = el.getBoundingClientRect();
            return {
                color: s.color,
                colorRgba: this.rgba(s.color),
                bg: this.background(el),
                bgCss: s.backgroundColor,
                backgroundImage: s.backgroundImage,
                borderColor: s.borderColor,
                borderWidth: parseFloat(s.borderWidth),
                fontSize: parseFloat(s.fontSize),
                fontWeight: s.fontWeight,
                display: s.display,
                visibility: s.visibility,
                minWidth: parseFloat(s.minWidth) || 0,
                minHeight: parseFloat(s.minHeight) || 0,
                opacity: s.opacity,
                cursor: s.cursor,
                checked: !!el.checked,
                inert: !!el.inert,
                rect: { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height },
                scrollWidth: el.scrollWidth,
                clientWidth: el.clientWidth,
                text: (el.textContent || '').trim().slice(0, 80)
            };
        }
    };
}

function parseColorRgba(value) {
    const m = String(value).match(/[\d.]+/g);
    if (!m) return null;
    const n = m.map(Number);
    return [n[0], n[1], n[2], n.length > 3 ? n[3] : 1];
}
function over(fg, bg) {
    const a = fg[3] + bg[3] * (1 - fg[3]);
    if (!a) return [0, 0, 0, 0];
    return [0, 1, 2].map(i => (fg[i] * fg[3] + bg[i] * bg[3] * (1 - fg[3])) / a).concat(a);
}
function luminance(color) {
    return color.slice(0, 3).map(v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; })
        .reduce((sum, value, i) => sum + value * [0.2126, 0.7152, 0.0722][i], 0);
}
function contrast(a, b) {
    const x = luminance(a), y = luminance(b);
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
function assertContrast(label, metric, min = 4.5) {
    const fg = metric.colorRgba || parseColorRgba(metric.color);
    const bg = metric.bg || parseColorRgba(metric.bg);
    const ratio = contrast(over(fg, bg), bg);
    assert.ok(ratio >= min, `${label}: contrast ${ratio.toFixed(2)} < ${min} (${metric.color} on rgba(${bg.map(v => Math.round(v)).join(',')}))`);
    return ratio;
}
function assertLight(metric, expected, label) {
    for (let i = 0; i < 3; i++) {
        assert.ok(Math.abs(metric.bg[i] - expected[i]) <= 1, `${label}: background rgba(${metric.bg.map(v => Math.round(v)).join(',')}) != rgb(${expected.join(',')})`);
    }
}
const rgb = (r, g, b) => [r, g, b];

const VIEWPORTS = [
    { name: 'desktop 1270x873', width: 1270, height: 873 },
    { name: 'mobile 390x844', width: 390, height: 844 },
    { name: 'zoom 635x437', width: 635, height: 437 }
];

const PANELS = ['ntVaultPanel', 'ntAccessPanel', 'ntSettingsPanel', 'ntLiveSessionsPanel', 'ntSessionPolicyPanel'];

(async () => {
    const browser = await launch();
    try {
        for (const vp of VIEWPORTS) {
            const mobile = vp.width <= 850;
            const page = await browser.newPage({ viewport: { width: vp.width, height: vp.height } });
            await page.setContent(WORKSPACE_FIXTURE);
            await page.evaluate(installHelpers);
            await page.evaluate(() => { document.getElementById('notificationCount').style.display = ''; });

            const shell = await page.evaluate(() => ({
                vw: innerWidth,
                docWidth: document.documentElement.scrollWidth,
                style: window.__audit.style('#column_l')
            }));
            assert.ok(shell.docWidth <= shell.vw, `${vp.name}: no horizontal overflow (${shell.docWidth} > ${shell.vw})`);

            // 1. Summary labels and arrows meet 4.5:1 on the light summary surfaces.
            const summary = await page.evaluate(() => {
                const s = window.__audit.style.bind(window.__audit);
                return {
                    barSmall: s('.nt-summary-bar-row .nt-summary-bar-value small'),
                    listSmall: s('.nt-summary-list-main small'),
                    pairValue: s('.nt-summary-pair .nt-summary-bar-value'),
                    pairSmall: s('.nt-summary-pair .nt-summary-bar-value small'),
                    arrow: s('.nt-summary-arrow')
                };
            });
            for (const key of ['barSmall', 'listSmall', 'pairValue', 'pairSmall', 'arrow']) {
                assertContrast(`${vp.name} summary ${key}`, summary[key]);
                assert.ok(summary[key].fontSize >= 12, `${vp.name} summary ${key}: font-size ${summary[key].fontSize} < 12`);
            }
            assert.notEqual(summary.barSmall.color, 'rgb(116, 132, 154)', `${vp.name}: bar value small no longer uses #74849a`);
            assert.notEqual(summary.listSmall.color, 'rgb(116, 132, 154)', `${vp.name}: list small no longer uses #74849a`);
            assert.notEqual(summary.arrow.color, 'rgb(107, 127, 213)', `${vp.name}: summary arrow no longer uses #6b7fd5`);

            // 2. Functional text floor: audit eyebrow, recording span, notification badge.
            const smallText = await page.evaluate(() => {
                const s = window.__audit.style.bind(window.__audit);
                return {
                    eyebrow: s('.nt-audit-eyebrow'),
                    recordingSpan: s('.nt-audit-recording-copy span'),
                    badge: s('#notificationBadge'),
                    host: s('#notificationCount')
                };
            });
            assert.ok(smallText.eyebrow.fontSize >= 12, `${vp.name}: audit eyebrow ${smallText.eyebrow.fontSize} < 12`);
            assert.ok(smallText.recordingSpan.fontSize >= 12, `${vp.name}: recording copy span ${smallText.recordingSpan.fontSize} < 12`);
            assert.ok(smallText.badge.fontSize >= 12, `${vp.name}: notification badge ${smallText.badge.fontSize} < 12`);
            assertContrast(`${vp.name} notification badge`, smallText.badge);
            assert.ok(smallText.badge.rect.left >= smallText.host.rect.left - 0.5, `${vp.name}: badge not clipped left`);
            assert.ok(smallText.badge.rect.right <= smallText.host.rect.right + 0.5, `${vp.name}: badge not clipped right`);
            assert.ok(smallText.badge.rect.top >= smallText.host.rect.top - 0.5, `${vp.name}: badge not clipped top`);
            assert.ok(smallText.badge.rect.bottom <= smallText.host.rect.bottom + 0.5, `${vp.name}: badge not clipped bottom`);
            assert.ok(smallText.badge.rect.left >= -0.5 && smallText.badge.rect.right <= vp.width + 0.5, `${vp.name}: badge within viewport`);

            // 3 + 4 + 6. Groups controls, notifications, account button and theme.
            const chrome = await page.evaluate(() => {
                const s = window.__audit.style.bind(window.__audit);
                return {
                    groupsRefresh: s('#ntGroupsRefresh'),
                    groupsManage: s('#ntGroupsManageGroups'),
                    groupsSearch: s('#ntGroupsSearch'),
                    groupsSearchWrap: s('.nt-groups-search'),
                    notificationCount: s('#notificationCount'),
                    userButton: s('#userDropdownButton'),
                    terms: s('#termsLinkFooter')
                };
            });
            for (const key of ['groupsRefresh', 'groupsManage']) {
                assertContrast(`${vp.name} ${key}`, chrome[key]);
                if (mobile) assert.ok(chrome[key].rect.height >= 44, `${vp.name} ${key}: height ${chrome[key].rect.height} < 44`);
                else assert.ok(chrome[key].rect.height >= 36, `${vp.name} ${key}: desktop height ${chrome[key].rect.height} < 36`);
            }
            assertLight(chrome.groupsRefresh, rgb(255, 255, 255), `${vp.name}: Refresh stays a white bordered button`);
            assertLight(chrome.groupsManage, rgb(54, 87, 179), `${vp.name}: Manage Groups uses Connect primary`);
            if (mobile) {
                assert.ok(chrome.groupsSearch.rect.height >= 44, `${vp.name}: groups search height ${chrome.groupsSearch.rect.height} < 44`);
                assert.ok(chrome.groupsSearchWrap.rect.height >= 44, `${vp.name}: groups search wrapper height ${chrome.groupsSearchWrap.rect.height} < 44`);
                assert.ok(chrome.notificationCount.rect.width >= 44 && chrome.notificationCount.rect.height >= 44, `${vp.name}: notification icon ${chrome.notificationCount.rect.width}x${chrome.notificationCount.rect.height} < 44`);
                assert.ok(chrome.userButton.rect.height >= 44, `${vp.name}: user dropdown height ${chrome.userButton.rect.height} < 44`);
                assert.ok(chrome.terms.rect.height >= 44, `${vp.name}: footer terms target ${chrome.terms.rect.height} < 44`);
            } else {
                assert.ok(chrome.groupsSearch.rect.height >= 36, `${vp.name}: desktop groups search height ${chrome.groupsSearch.rect.height} < 36`);
                assert.ok(chrome.notificationCount.rect.width >= 36 && chrome.notificationCount.rect.height >= 36, `${vp.name}: notification icon desktop ${chrome.notificationCount.rect.width}x${chrome.notificationCount.rect.height}`);
                assert.ok(chrome.userButton.rect.height >= 36, `${vp.name}: user dropdown desktop height ${chrome.userButton.rect.height}`);
            }
            assertContrast(`${vp.name} footer terms`, chrome.terms);

            // Panels: font size for empty cells and 44px touch targets on mobile/coarse.
            for (const id of PANELS) {
                const panel = await page.evaluate(([panelIds, target]) => {
                    for (const panelId of panelIds) document.getElementById(panelId).style.display = panelId === target ? 'flex' : 'none';
                    const el = document.getElementById(target);
                    const rect = el.getBoundingClientRect();
                    const buttons = [...el.querySelectorAll('button')].filter(b => b.getClientRects().length && getComputedStyle(b).visibility !== 'hidden').map(b => {
                        const r = b.getBoundingClientRect();
                        const s = getComputedStyle(b);
                        return { cls: b.className, text: (b.textContent || '').trim(), width: r.width, height: r.height, minWidth: parseFloat(s.minWidth) || 0, minHeight: parseFloat(s.minHeight) || 0 };
                    });
                    const empty = el.querySelector('.nt-vault-empty-cell');
                    const emptyStyle = empty ? window.__audit.style(empty) : null;
                    const liveClose = el.querySelector('.nt-live-close');
                    const liveCloseStyle = liveClose ? window.__audit.style(liveClose) : null;
                    return { rect: { left: rect.left, right: rect.right, width: rect.width }, scrollWidth: el.scrollWidth, clientWidth: el.clientWidth, buttons, emptyStyle, liveCloseStyle };
                }, [PANELS, id]);
                if (mobile) {
                    assert.ok(panel.rect.left >= -0.5 && panel.rect.right <= vp.width + 0.5, `${vp.name} ${id}: fits viewport ${JSON.stringify(panel.rect)}`);
                    assert.ok(panel.scrollWidth <= panel.clientWidth + 1, `${vp.name} ${id}: no horizontal overflow ${panel.scrollWidth}/${panel.clientWidth}`);
                }
                assert.ok(panel.buttons.length > 0, `${vp.name} ${id}: has visible buttons`);
                for (const button of panel.buttons) {
                    if (mobile) {
                        assert.ok(button.width >= 44 && button.height >= 44, `${vp.name} ${id} button "${button.text}" (${button.cls}) is ${button.width}x${button.height} < 44`);
                    } else {
                        assert.ok(button.height >= 36, `${vp.name} ${id} button "${button.text}" desktop height ${button.height} < 36`);
                    }
                }
                if (panel.emptyStyle) {
                    assert.ok(panel.emptyStyle.fontSize >= 12, `${vp.name} ${id} empty cell ${panel.emptyStyle.fontSize} < 12`);
                    assertContrast(`${vp.name} ${id} empty cell`, panel.emptyStyle);
                }
                if (panel.liveCloseStyle && mobile) {
                    assert.ok(panel.liveCloseStyle.minWidth >= 44 || panel.liveCloseStyle.rect.width >= 44, `${vp.name} ${id}: .nt-live-close min-width ${panel.liveCloseStyle.minWidth} width ${panel.liveCloseStyle.rect.width}`);
                }
            }
            await page.evaluate((panelIds) => { for (const panelId of panelIds) document.getElementById(panelId).style.display = 'none'; }, PANELS);

            // 4. Light user dropdown menu and hover/focus states.
            await page.evaluate(() => { document.getElementById('userDropdownMenu').style.display = 'block'; });
            const menu = await page.evaluate(() => {
                const s = window.__audit.style.bind(window.__audit);
                return {
                    menu: s('#userDropdownMenu'),
                    container: s('#userDropdownMenuContainer'),
                    item: s('#userDropdownMenu .userDropdownMenuItem')
                };
            });
            assertLight(menu.menu, rgb(255, 255, 255), `${vp.name}: #userDropdownMenu light surface`);
            assertLight(menu.container, rgb(255, 255, 255), `${vp.name}: #userDropdownMenuContainer light surface`);
            assertContrast(`${vp.name} user menu item`, menu.item);
            assert.equal(menu.item.color, 'rgb(38, 52, 76)', `${vp.name}: user menu item dark ink`);
            await page.hover('#userDropdownMenu .userDropdownMenuItem');
            await page.waitForTimeout(250);
            const hovered = await page.evaluate(() => window.__audit.style('#userDropdownMenu .userDropdownMenuItem'));
            assertLight(hovered, rgb(238, 242, 255), `${vp.name}: user menu hover background`);
            assertContrast(`${vp.name} user menu hover`, hovered);
            await page.mouse.move(0, 0);
            const focusCdp = await page.context().newCDPSession(page);
            await focusCdp.send('DOM.enable'); await focusCdp.send('CSS.enable');
            const focusDoc = await focusCdp.send('DOM.getDocument');
            const focusNode = await focusCdp.send('DOM.querySelector', { nodeId: focusDoc.root.nodeId, selector: '#userDropdownMenu .userDropdownMenuItem' });
            await focusCdp.send('CSS.forcePseudoState', { nodeId: focusNode.nodeId, forcedPseudoClasses: ['focus-visible'] });
            await page.waitForTimeout(250);
            const focused = await page.evaluate(() => window.__audit.style('#userDropdownMenu .userDropdownMenuItem'));
            assertLight(focused, rgb(238, 242, 255), `${vp.name}: user menu focus-visible background`);
            assertContrast(`${vp.name} user menu focus-visible`, focused);
            await focusCdp.send('CSS.forcePseudoState', { nodeId: focusNode.nodeId, forcedPseudoClasses: [] });
            await focusCdp.detach();
            await page.evaluate(() => { document.getElementById('userDropdownMenu').style.display = 'none'; });

            // Dark preview remains dark and unaffected.
            await page.evaluate(() => document.body.classList.add('nt-connect-dark', 'nt-admin-dark-preview'));
            await page.waitForTimeout(250);
            const dark = await page.evaluate(() => {
                const s = window.__audit.style.bind(window.__audit);
                document.getElementById('userDropdownMenu').style.display = 'block';
                const out = {
                    arrow: s('.nt-summary-arrow'),
                    barSmall: s('.nt-summary-bar-row .nt-summary-bar-value small'),
                    menu: s('#userDropdownMenu'),
                    container: s('#userDropdownMenuContainer'),
                    summary: s('#ntSummaryDashboard'),
                    groupsRefresh: s('#ntGroupsRefresh')
                };
                document.getElementById('userDropdownMenu').style.display = 'none';
                return out;
            });
            assert.ok(luminance(dark.summary.bg) < 0.15, `${vp.name}: dark preview summary stays dark`);
            assert.equal(dark.arrow.color, 'rgb(211, 193, 255)', `${vp.name}: dark preview arrow keeps #d3c1ff`);
            assert.equal(dark.barSmall.color, 'rgb(208, 199, 189)', `${vp.name}: dark preview summary small keeps #d0c7bd`);
            assert.ok(luminance(dark.menu.bg) < 0.15, `${vp.name}: dark preview user dropdown stays dark`);
            assert.ok(luminance(dark.container.bg) < 0.15, `${vp.name}: dark preview user dropdown container stays dark`);
            assert.ok(luminance(dark.groupsRefresh.bg) < 0.15, `${vp.name}: dark preview groups button stays dark`);
            await page.evaluate(() => document.body.classList.remove('nt-connect-dark', 'nt-admin-dark-preview'));
            await page.waitForTimeout(250);

            console.log(`Remaining CSS workspace checks passed at ${vp.name}.`);
            await page.close();
        }

        // Native Events and Users Account pages.
        for (const vp of VIEWPORTS) {
            const mobile = vp.width <= 850;
            const page = await browser.newPage({ viewport: { width: vp.width, height: vp.height } });
            await page.setContent(NATIVE_ADMIN_FIXTURE);
            await page.evaluate(installHelpers);

            const docWidth = await page.evaluate(() => document.documentElement.scrollWidth);
            assert.ok(docWidth <= vp.width, `${vp.name} native: no horizontal overflow (${docWidth} > ${vp.width})`);

            // 4. Events date header is light; Users More menu is light; checkboxes are light.
            const native = await page.evaluate(() => {
                const s = window.__audit.style.bind(window.__audit);
                const checkboxes = [...document.querySelectorAll('.UserCheckbox')].map(el => s(el));
                return {
                    eventHead: s('#p3events .p3eventsTable td.DevSt'),
                    eventRow: s('#p3events .p3eventsTable td.style10'),
                    dropdown: s('#p4 .dropdown-menu'),
                    dropdownItem: s('#p4 .dropdown-menu .dropdown-item'),
                    checkboxes,
                    realName: s('#RealNameCheckBox'),
                    autoConnect: s('#autoConnectDesktopCheckbox'),
                    collapse: s('#CollapseAllButton2'),
                    collapseInert: !!document.getElementById('CollapseAllButton2').closest('[inert]'),
                    userIdLink: s('#p3users td a'),
                    userRow: s('#p3users tbody tr:nth-child(2)')
                };
            });
            assertLight(native.eventHead, rgb(238, 243, 250), `${vp.name}: Events date header light surface`);
            assert.equal(native.eventHead.color, 'rgb(52, 74, 103)', `${vp.name}: Events date header dark text`);
            assertContrast(`${vp.name} Events date header`, native.eventHead);
            assertLight(native.dropdown, rgb(255, 255, 255), `${vp.name}: Users More menu light surface`);
            assertContrast(`${vp.name} Users More item`, native.dropdownItem);
            assert.equal(native.dropdownItem.color, 'rgb(38, 52, 76)', `${vp.name}: Users More item dark ink`);
            await page.hover('#p4 .dropdown-menu .dropdown-item');
            await page.waitForTimeout(250);
            const dropdownHover = await page.evaluate(() => window.__audit.style('#p4 .dropdown-menu .dropdown-item'));
            assertLight(dropdownHover, rgb(238, 242, 255), `${vp.name}: Users More item hover surface`);
            assertContrast(`${vp.name} Users More item hover`, dropdownHover);
            await page.mouse.move(0, 0);
            const dropdownCdp = await page.context().newCDPSession(page);
            await dropdownCdp.send('DOM.enable'); await dropdownCdp.send('CSS.enable');
            const dropdownDoc = await dropdownCdp.send('DOM.getDocument');
            const dropdownNode = await dropdownCdp.send('DOM.querySelector', { nodeId: dropdownDoc.root.nodeId, selector: '#p4 .dropdown-menu .dropdown-item' });
            await dropdownCdp.send('CSS.forcePseudoState', { nodeId: dropdownNode.nodeId, forcedPseudoClasses: ['focus-visible'] });
            await page.waitForTimeout(250);
            const dropdownFocus = await page.evaluate(() => window.__audit.style('#p4 .dropdown-menu .dropdown-item'));
            assertLight(dropdownFocus, rgb(238, 242, 255), `${vp.name}: Users More item focus-visible surface`);
            assertContrast(`${vp.name} Users More item focus-visible`, dropdownFocus);
            await dropdownCdp.send('CSS.forcePseudoState', { nodeId: dropdownNode.nodeId, forcedPseudoClasses: [] });
            await dropdownCdp.detach();

            for (const [label, box] of [['RealNameCheckBox', native.realName], ['autoConnectDesktopCheckbox', native.autoConnect], ['UserCheckbox unchecked', native.checkboxes[1]]]) {
                assert.ok(Math.max(box.bg[0], box.bg[1], box.bg[2]) > 180, `${vp.name} ${label}: light checkbox surface rgba(${box.bg.map(v => Math.round(v)).join(',')})`);
                assert.ok(contrast(parseColorRgba(box.borderColor), [255, 255, 255]) >= 3, `${vp.name} ${label}: visible border ${box.borderColor}`);
            }
            assert.equal(native.checkboxes[0].checked, true, `${vp.name}: checked UserCheckbox preserves checked state`);
            assert.equal(native.checkboxes[1].checked, false, `${vp.name}: unchecked UserCheckbox stays unchecked`);
            assert.equal(native.checkboxes[0].bgCss, 'rgb(54, 87, 179)', `${vp.name}: checked UserCheckbox uses Connect primary`);
            assert.notEqual(native.checkboxes[0].backgroundImage, 'none', `${vp.name}: checked UserCheckbox keeps its check mark`);
            assert.ok(contrast(parseColorRgba(native.checkboxes[0].borderColor), [255, 255, 255]) >= 3, `${vp.name}: checked UserCheckbox border ${native.checkboxes[0].borderColor}`);
            assert.equal(native.realName.checked, false, `${vp.name}: RealNameCheckBox starts unchecked`);
            await page.evaluate(() => { const el = document.getElementById('RealNameCheckBox'); el.checked = true; el.dispatchEvent(new Event('change', { bubbles: true })); });
            const realChecked = await page.evaluate(() => window.__audit.style('#RealNameCheckBox'));
            assert.equal(realChecked.checked, true, `${vp.name}: RealNameCheckBox toggles to checked`);
            assert.ok(realChecked.bgCss === 'rgb(54, 87, 179)' || realChecked.backgroundImage !== 'none', `${vp.name}: RealNameCheckBox checked appearance (${realChecked.bgCss}, ${realChecked.backgroundImage})`);
            assert.equal(native.collapse.display, 'none', `${vp.name}: CollapseAllButton2 remains hidden`);
            assert.equal(native.collapseInert, true, `${vp.name}: CollapseAllButton2 remains inside the inert legacy toolbar`);
            assertContrast(`${vp.name} Events row`, native.eventRow);

            // 3. Touch targets for native checkboxes, users table links and checkboxes.
            if (mobile) {
                assert.ok(native.realName.rect.width >= 44 && native.realName.rect.height >= 44, `${vp.name}: RealNameCheckBox ${native.realName.rect.width}x${native.realName.rect.height}`);
                assert.ok(native.autoConnect.rect.width >= 44 && native.autoConnect.rect.height >= 44, `${vp.name}: autoConnectDesktopCheckbox ${native.autoConnect.rect.width}x${native.autoConnect.rect.height}`);
                assert.ok(native.userIdLink.rect.width >= 44 && native.userIdLink.rect.height >= 44, `${vp.name}: users table link ${native.userIdLink.rect.width}x${native.userIdLink.rect.height}`);
                const allUserLinks = await page.evaluate(() => [...document.querySelectorAll('#p3users td a')].map(a => { const r = a.getBoundingClientRect(); return { text: a.textContent.trim(), width: r.width, height: r.height }; }));
                assert.ok(allUserLinks.length >= 2, `${vp.name}: users table links captured`);
                for (const link of allUserLinks) assert.ok(link.width >= 44 && link.height >= 44, `${vp.name}: users table link "${link.text}" ${link.width}x${link.height} < 44`);
                assert.ok(native.userRow.rect.height >= 44, `${vp.name}: user row height ${native.userRow.rect.height}`);
                for (const box of native.checkboxes) {
                    assert.ok(box.rect.width >= 44 && box.rect.height >= 44, `${vp.name}: UserCheckbox ${box.rect.width}x${box.rect.height}`);
                }
                const wrappers = await page.evaluate(() => ({
                    realNameForm: window.__audit.style('#RealNameCheckBox').rect.height,
                    realNameLabel: document.querySelector('label[for="RealNameCheckBox"]').getBoundingClientRect().height,
                    autoLabel: document.querySelector('label[for="autoConnectDesktopCheckbox"]').getBoundingClientRect().height,
                    userCheckboxWrap: document.querySelector('#p3users .baricon').getBoundingClientRect(),
                    autoForm: document.querySelector('#autoConnectDesktopCheckbox').closest('.form-check').getBoundingClientRect(),
                    realForm: document.querySelector('#RealNameCheckBox').closest('.form-check').getBoundingClientRect()
                }));
                assert.ok(wrappers.realForm.height >= 44, `${vp.name}: RealNameCheckBox form row ${wrappers.realForm.height} < 44`);
                assert.ok(wrappers.autoForm.height >= 44, `${vp.name}: autoConnect form row ${wrappers.autoForm.height} < 44`);
                assert.ok(wrappers.realNameLabel >= 44, `${vp.name}: RealNameCheckBox label ${wrappers.realNameLabel} < 44`);
                assert.ok(wrappers.autoLabel >= 44, `${vp.name}: autoConnect label ${wrappers.autoLabel} < 44`);
                assert.ok(wrappers.userCheckboxWrap.width >= 44 && wrappers.userCheckboxWrap.height >= 44, `${vp.name}: user checkbox wrapper ${wrappers.userCheckboxWrap.width}x${wrappers.userCheckboxWrap.height}`);
            }

            // 5. Users Account toolbar controls.
            const toolbar = await page.evaluate(() => {
                const s = window.__audit.style.bind(window.__audit);
                return {
                    newAccount: s('#UserNewAccountButton'),
                    search: s('#UserSearchInput'),
                    selectAll: s('#UsersSelectAllButton'),
                    groupAction: s('#UsersGroupActionButton'),
                    more: s('#p4 .mobileActionDropdown > button'),
                    items: [...document.querySelectorAll('#p4toolbarActions button:not(.dropdown-item), #p4toolbarActions input[type="button"], #p4toolbarActions input[type="search"]')]
                        .filter(el => el.getClientRects().length).map(el => ({ id: el.id, value: el.value || el.textContent.trim(), ...s(el) }))
                };
            });
            assert.equal(toolbar.newAccount.color, 'rgb(255, 255, 255)', `${vp.name}: New Account white text`);
            assertLight(toolbar.newAccount, rgb(54, 87, 179), `${vp.name}: New Account is Connect primary`);
            assertContrast(`${vp.name} New Account`, toolbar.newAccount);
            if (mobile) {
                assert.ok(toolbar.newAccount.rect.height >= 44, `${vp.name}: New Account height ${toolbar.newAccount.rect.height} < 44`);
                assert.ok(toolbar.search.rect.height >= 44, `${vp.name}: User search height ${toolbar.search.rect.height} < 44`);
                for (const item of toolbar.items) {
                    assert.ok(item.rect.height >= 44, `${vp.name}: toolbar control ${item.id || item.value} height ${item.rect.height} < 44`);
                }
            } else {
                assert.ok(toolbar.newAccount.rect.height >= 36, `${vp.name}: New Account desktop height ${toolbar.newAccount.rect.height} < 36`);
                assert.ok(toolbar.search.rect.height >= 36, `${vp.name}: User search desktop height ${toolbar.search.rect.height} < 36`);
                assert.ok(toolbar.selectAll.rect.height >= 36 && toolbar.more.rect.height >= 36, `${vp.name}: toolbar peers stay >= 36px`);
            }
            for (const item of toolbar.items) {
                if (item.value) assertContrast(`${vp.name} toolbar control "${item.value}"`, item);
            }

            // Users toolbar dropdown remains light for all viewports.
            assertLight(toolbar.newAccount, rgb(54, 87, 179), `${vp.name}: toolbar primary stays light theme`);

            console.log(`Remaining CSS native admin checks passed at ${vp.name}.`);
            await page.close();
        }
    } finally {
        await browser.close();
    }
})().catch(err => { console.error(err); process.exitCode = 1; });
