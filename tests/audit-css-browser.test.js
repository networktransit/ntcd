'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { chromium } = require('playwright');

const css = fs.readFileSync('modules/meshcentral/public/styles/custom.css', 'utf8');
const bootstrap = fs.readFileSync('node_modules/bootstrap/dist/css/bootstrap.min.css', 'utf8');
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const launch = () => chromium.launch({ ...(fs.existsSync(CHROME) ? { executablePath: CHROME } : {}), headless: true });

const BASE_STYLE = `
body { margin: 0; color: black; font-size: 13px; font-family: "Trebuchet MS", Arial, Helvetica, sans-serif; background-color: #d3d9d6; }
.notifiyBox { position:absolute; z-index:1000; top:50px; right:26px; width:300px; text-align:left; background-color:#F0ECCD; border:4px solid #666; border-radius:10px; box-shadow:2px 2px 4px #888; max-height:200px; }
.night .notifiyBox { color: black; }
.notifiyBox:before { content: ' '; position: absolute; width: 0; height: 0; right: 5px; top: -30px; border: 15px solid; border-color: transparent #666 #666 transparent; }
.notifiyBox:after { content: ' '; position: absolute; width: 0; height: 0; right: 7px; top: -24px; border: 12px solid; border-color: transparent #F0ECCD #F0ECCD transparent; }
.notification { width: 100%; min-height: 30px; }
.notification:hover { background-color: #EFE8B6; }
#notificationCount { min-width: 28px; font-size: 20px; border-radius: 5px; background-color: lightblue; text-align: center; margin: 8px; cursor: pointer; padding: 4px; }
`;

const ADMIN_FIXTURE = `<!doctype html><html><head><meta charset="utf-8"><style>${BASE_STYLE}</style><style>${bootstrap}</style><style>${css}</style></head>
<body class="night fullscreen nt-full-admin nt-role-resolved nt-admin-drawer-ready">
<a class="nt-skip-link" href="#column_l">Skip to main content</a>
<div id="container" style="display:grid">
  <div id="notifiyBox" class="notifiyBox" style="display:block">
    <div class="customScroll" style="max-height:170px;overflow-y:auto;margin:5px">
      <button type="button" id="notifyRemoveAll" style="cursor:pointer;margin:5px;color:orange;text-align:right;padding-right:3px;background:transparent;border:0">Clear all</button>
      <div id="notifyx1" class="notification" style="cursor:pointer;border-top:1px solid orange">
        <button type="button" data-notification-action="clear" class="unselectable" aria-label="Clear this notification" style="margin:5px;float:right;color:orange;background:transparent;border:0"><b aria-hidden="true">X</b></button>
        <button type="button" data-notification-action="select" style="margin:5px;text-align:left;background:transparent;border:0;color:inherit"><b>ntcd</b>: Two factor authentication enabled</button>
        <div style="margin-left:5px;margin-bottom:5px;color:gray;font-size:10px">1/1/2027, 10:00:00 AM</div>
      </div>
      <div id="notifyx2" class="notification" style="cursor:pointer;border-top:1px solid orange">
        <button type="button" data-notification-action="clear" class="unselectable" aria-label="Clear this notification" style="margin:5px;float:right;color:orange;background:transparent;border:0"><b aria-hidden="true">X</b></button>
        <button type="button" data-notification-action="select" style="margin:5px;text-align:left;background:transparent;border:0;color:inherit"><b>ntcd</b>: Device connected</button>
        <div style="margin-left:5px;margin-bottom:5px;color:gray;font-size:10px">1/1/2027, 10:05:00 AM</div>
      </div>
    </div>
  </div>
  <div id="masthead" class="noselect masthead-container">
    <button id="ntAdminMenuButton" type="button">Menu</button>
    <div class="masthead-left"><div class="masthead-title">NT</div><div class="masthead-titles-container"><div class="title">NT Central</div><div class="title2">Control Center</div></div></div>
    <nav id="ntAdminBreadcrumb" aria-label="Breadcrumb"><span>Connect</span><span aria-hidden="true"> / </span><strong aria-current="page">All Devices</strong></nav>
    <div class="masthead-right">
      <div id="notificationCount" class="notification-icon position-relative" role="button" tabindex="0" aria-label="Notifications" style="display:block"><i class="fa-solid fa-bell"></i><span id="notificationBadge">2</span></div>
      <div id="userDropdown"><div id="userDropdownButton"><span id="userDropdownName">adib</span><i class="fa fa-chevron-down"></i></div></div>
    </div>
  </div>
  <div class="sidebar flex-column" id="page_leftbar">
    <div id="ntAdminBrand"><img src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='1200' height='450'/%3E" alt="Connect Secure Access"><span><strong>Connect</strong><small>by Network Transit</small></span></div>
    <nav class="nav flex-column">
      <div id="ntAdminNavWorkspace" class="nt-admin-nav-label">Workspace</div>
      <a class="nav-link nt-active nt-has-nav-text" id="LeftMenuMyDevices" href="#" aria-label="All Devices"><i class="fa-solid fa-computer"></i><span class="nt-nav-text">All Devices</span></a>
      <a class="nav-link" id="LeftMenuMyAccount" href="#" aria-label="Account"><i class="fa-solid fa-user-gear"></i></a>
      <a class="nav-link nt-has-nav-text" id="LeftMenuMyEvents" href="#" aria-label="Summary"><i class="fa-solid fa-calendar-alt"></i><span class="nt-nav-text">Summary</span></a>
      <div id="ntAdminNavManage" class="nt-admin-nav-label">Administration</div>
      <a class="nav-link nt-has-nav-text" id="LeftMenuVault" href="#" aria-label="Credential Vault"><i class="fa-solid fa-key"></i><span class="nt-nav-text">Credential Vault</span></a>
      <a class="nav-link" id="LeftMenuAccess" href="#" aria-label="Access Control"><i class="fa-solid fa-user-lock"></i></a>
    </nav>
  </div>
  <div id="topbar" class="noselect"><table id="MainMenuSpan"><tr><td class="topbar_td style3sel">My Devices</td><td class="topbar_td">My Account</td></tr></table></div>
  <div id="column_l">
    <span id="devViewButton1" role="button" tabindex="0">1</span><span id="devViewButton3" role="button" tabindex="0">3</span><span id="devViewButton5" role="button" tabindex="0">5</span>
    <div id="devListToolbarSpan" class="noselect d-flex align-items-center p-1">
      <button type="button" class="btn btn-secondary btn-sm" id="SelectAllButton">Select All</button>
      <button type="button" class="btn btn-primary btn-sm" id="GroupActionButton" disabled>Group Action</button>
      <input type="text" id="SearchInput" class="form-control-sm" placeholder="Filter">
    </div>
    <section id="ntServerStatsSummary">
      <div class="nt-server-stats-head"><div><span class="nt-server-stats-eyebrow">MY SERVER</span><h2>Server Statistics</h2></div></div>
      <div class="nt-server-stat-card"><span class="nt-server-stat-label">CPU</span><strong class="nt-server-stat-value">42<small>%</small></strong><span class="nt-server-stat-sub">8 cores</span><div class="nt-server-stat-metrics"><span>Load 0.4</span></div></div>
    </section>
    <section id="ntDeviceDashboard" class="nt-device-dashboard">
      <div class="nt-device-tabs"><button type="button" class="nt-device-tab is-active">All</button><button type="button" class="nt-device-tab">HR</button></div>
      <div class="nt-device-cards">
        <article class="nt-device-card">
          <button type="button" class="nt-device-card-top" data-nt-card-action="primary-details"><span class="nt-device-icon">i</span><span class="nt-device-name-wrap"><strong class="nt-device-name">NT-CoreSwitch</strong><small class="nt-device-address">IP / Host: 10.20.30.5</small></span></button>
          <div class="nt-device-card-meta"><span class="nt-device-platform is-linux">Linux</span><span class="nt-device-status is-online">Online</span><button type="button" class="nt-device-connect">Connect</button></div>
        </article>
        <article class="nt-device-card">
          <div class="nt-device-card-top"><span class="nt-device-icon">i</span><span class="nt-device-name-wrap"><strong class="nt-device-name">Offline Mac</strong><small class="nt-device-address">IP / Host: 10.20.30.6</small></span></div>
          <div class="nt-device-card-meta"><span class="nt-device-platform is-mac">macOS</span><span class="nt-device-status is-offline">Offline</span><button type="button" class="nt-device-connect" disabled aria-disabled="true">Connect</button></div>
        </article>
        <article class="nt-device-card">
          <div class="nt-device-card-top"><span class="nt-device-icon">i</span><span class="nt-device-name-wrap"><strong class="nt-device-name">Mixed States</strong><small class="nt-device-address">IP / Host: 10.20.30.7</small></span></div>
          <div class="nt-device-card-meta"><span class="nt-device-status is-warning">Warning</span><span class="nt-device-status is-agentless-on">Agentless online</span><span class="nt-device-status is-agentless-off">Agentless offline</span><button type="button" class="nt-device-connect nt-device-edit">Edit groups</button></div>
        </article>
      </div>
    </section>
    <section id="ntSummaryDashboard" class="nt-summary-dashboard">
      <div class="nt-summary-head"><div><span class="nt-summary-eyebrow">CONNECT ANALYTICS</span><h2>Access Summary</h2><p>Understand access patterns, session activity and peak connection times.</p></div>
        <div class="nt-summary-actions"><button type="button" class="nt-summary-btn" id="ntSummaryDownloadCsv">Download CSV</button><button type="button" class="nt-summary-btn is-primary" id="ntSummaryDownloadHtml">Download HTML Report</button></div></div>
      <div class="nt-summary-controls"><button type="button" class="nt-summary-range-btn is-active">7d</button><select class="nt-summary-range-select" id="ntSummaryRange" aria-label="Summary time range"><option>Last 30 days</option></select><button type="button" class="nt-summary-btn" id="ntSummaryRefresh">Refresh</button><input id="ntSummaryPlaceholderProbe" type="search" placeholder="Filter summary"></div>
      <div class="nt-summary-kpis">
        <div class="nt-summary-kpi"><div class="nt-summary-kpi-top"><span>Total Sessions</span><span class="nt-summary-kpi-icon"><i class="fa-solid fa-bolt"></i></span></div><strong class="nt-summary-kpi-value">62</strong><small class="nt-summary-kpi-sub">Recorded access sessions</small></div>
        <div class="nt-summary-kpi"><div class="nt-summary-kpi-copy"><span>Total Connection Time</span><strong>4h 12m</strong><small>Across all sessions</small></div></div>
      </div>
      <div class="nt-summary-grid">
        <section class="nt-summary-panel nt-summary-panel-wide">
          <div class="nt-summary-panel-head"><div><h3>Sessions and Account Activity</h3><p>Sessions started and successful account logins per day</p></div><span class="nt-summary-panel-pill">Last 30 days · 5 days</span></div>
          <div class="nt-summary-chart">
            <div class="nt-summary-chart-legend"><span><i style="background:#718bec"></i>Sessions</span><span><i style="background:#af90e6"></i>Account activity</span></div>
            <svg class="nt-summary-line-svg" width="760" height="220" viewBox="0 0 760 220" role="img" aria-label="Sessions and Account activity by date" style="width:760px;max-width:none;height:auto;display:block">
              <line x1="42" y1="26" x2="742" y2="26" stroke="rgba(112,169,220,.16)" stroke-width="1"></line>
              <text id="svg-axis" x="35" y="29" text-anchor="end" fill="#8fa8c3" font-size="10">0</text>
              <text id="svg-date" x="380" y="29" text-anchor="middle" fill="#8fa8c3" font-size="10">12-29</text>
              <text id="svg-data" x="200" y="100" text-anchor="middle" fill="#6fa8ff" font-size="9.5" font-weight="700" paint-order="stroke" stroke="#ffffff" stroke-width="2.6" stroke-linejoin="round">12</text>
              <polyline fill="none" stroke="#718bec" stroke-width="2.2" points="100,120 200,100 300,110"></polyline>
            </svg>
          </div>
          <div class="nt-summary-hours"><div class="nt-summary-hour"><em class="nt-summary-hour-value">3</em><small>00</small></div></div>
          <div class="nt-summary-days"><div class="nt-summary-day"><em class="nt-summary-day-value">5</em><div class="nt-summary-day-track"><span style="height:50%"></span></div><small>01-01</small></div></div>
          <details class="nt-summary-chart-data" open><summary>View chart data</summary>
            <div class="nt-summary-table-wrap"><table class="nt-summary-table"><thead><tr><th scope="col">Date</th><th scope="col">Sessions</th></tr></thead><tbody><tr><th scope="row">2027-01-01</th><td>12</td></tr></tbody></table></div>
          </details>
        </section>
      </div>
    </section>
    <section id="ntGroupsSection" class="nt-groups-section">
      <div class="nt-group-separator-heading"><div><span class="nt-summary-eyebrow" id="groupsEyebrow">ACCESS CONTROL</span><h2>Access groups</h2><p>Access Groups and the devices assigned to each group.</p></div>
        <div class="nt-groups-controls"><label class="nt-groups-search"><i class="fa-solid fa-magnifying-glass"></i><input id="ntGroupsSearch" type="search" placeholder="Search groups or devices..."></label><button type="button" class="nt-summary-btn" id="ntGroupsRefresh">Refresh</button></div></div>
      <div class="nt-group-cards nt-group-accordion">
        <section class="nt-group-card nt-group-accordion-item is-open">
          <div class="nt-group-head">
            <button type="button" class="nt-group-expand-btn" aria-expanded="true" title="Show devices">+</button>
            <div class="nt-group-title"><span class="nt-group-title-icon">i</span><span><h3>HR</h3><p>Human Resources</p></span></div>
            <div class="nt-group-meta"><span class="nt-group-count">2 devices</span></div>
            <div class="nt-group-actions"><button type="button" class="nt-group-action-btn is-primary">Manage Devices</button><button type="button" class="nt-group-action-btn is-danger">Delete</button></div>
          </div>
          <div class="nt-group-accordion-body"><div class="nt-group-device"><span class="nt-group-device-icon">i</span><span class="nt-group-device-copy"><strong>NT-CoreSwitch</strong><small>Linux · 10.20.30.5</small></span><span class="nt-group-device-actions"><button type="button" class="nt-group-device-btn">Details</button></span></div></div>
        </section>
      </div>
    </section>
    <section id="ntSessionAuditWorkspace">
      <div class="nt-audit-toolbar"><span class="nt-audit-kicker">AUDIT EVIDENCE</span><h2>Recorded sessions</h2><p>Replay privileged access.</p></div>
      <div class="nt-audit-summary"><span>5 recordings</span></div>
      <div class="nt-audit-tabs"><button type="button" class="is-active">Activity</button><button type="button">Metadata</button></div>
      <div class="nt-audit-layout">
        <ol class="nt-audit-timeline"><li class="nt-audit-event"><time>99:59:59</time><span class="nt-audit-event-dot"></span><div><strong>Session started</strong><p>Connected to device</p></div></li></ol>
        <div class="nt-audit-recording-copy"><strong>Session</strong><small>2027-01-01 10:00</small><span>admin</span></div>
        <div class="nt-audit-duration">2 minutes</div>
        <dl class="nt-audit-meta-row"><dt>Target</dt><dd>NT-CoreSwitch</dd></dl>
      </div>
    </section>
    <section class="nt-settings-card"><div class="nt-settings-card-head"><div><h3>Network</h3></div></div><p class="nt-settings-hint">Gateway address used by agents.</p><label class="nt-settings-field">Gateway<input id="ntSettingsGateway" type="text" value="192.0.2.1"><small>Used by local agents.</small></label><div class="nt-settings-preview-grid"><small>Preview hint</small></div><div class="nt-settings-actions"><button type="button" class="nt-vault-btn is-primary">Apply</button><button type="button" class="nt-vault-btn">Cancel</button><button type="button" class="nt-settings-icon-btn" aria-label="Edit gateway">✎</button></div></section>
    <div class="nt-access-group-section"><label class="nt-access-section-label">Access Groups</label><div class="nt-access-group-help">Choose groups.</div><div class="nt-access-check-list"><label class="nt-access-check-row"><input type="checkbox" name="ntCreateAccountGroup" value="g1"><span><strong>Operators</strong><small>2 devices · 3 users</small></span></label></div></div>
  </div>
  <div id="footer">
    <span id="ntFooterCopyright">Copyright © NT360 Sdn Bhd</span>
    <div class="footer1"></div>
    <div class="footer2"><div class="row"><div class="col-md-6"></div><div class="col-md-6"><a id="verifyEmailId2" style="display:none" href="#">Verify Email</a> &nbsp;<a id="termsLinkFooter" href="terms">Terms &amp; Privacy</a></div></div></div>
    <span id="ntFooterClock">Fri, 01 Jan 2027, 23:55:37 GMT+8 · Malaysia</span>
  </div>
</div>
<section id="ntSessionPolicyPanel" style="display:none"><header class="nt-policy-head"><div><span class="nt-policy-eyebrow">ACCESS CONTROL</span><h2>Session Policy</h2><p>NTCD session policy: idle timeout, warning banner, blocked keys, restricted apps and clipboard.</p></div></header><div class="nt-policy-layout"><div class="nt-policy-list"><div class="nt-policy-tabs"><button type="button" class="nt-policy-tab is-active">Global</button><button type="button" class="nt-policy-tab">Group Policy</button></div><button type="button" class="nt-policy-scope-item"><span><strong>Global Policy</strong><small>Applies to all devices</small></span></button><div class="nt-policy-devices-head"><span>Devices</span><input type="search" placeholder="Search devices"></div><label class="nt-policy-device"><input type="checkbox"><span class="nt-policy-device-name">NT-CoreSwitch</span><small>Linux</small></label></div><div class="nt-policy-editor"><label class="nt-ssh-field">Idle timeout (minutes)<input type="number" value="10"></label><div class="nt-policy-grid2"><label>Warning banner<input type="text" value="Inactivity"></label><label>Max sessions<input type="number" value="5"></label></div><label class="nt-policy-switch"><input type="checkbox"> Block clipboard</label><small class="nt-policy-editor-note">Changes apply to new sessions.</small><div class="nt-policy-actions"><button type="button" id="ntPolicySave">Save Policy</button><span id="ntPolicySaveState">Saved</span></div></div></div></section>
<section id="ntAccessPanel" style="display:none"><header class="nt-vault-head"><div class="nt-vault-head-text"><span class="nt-vault-eyebrow">ACCESS CONTROL</span><h2>Just-in-Time Access</h2><p>Approve or deny elevated access requests.</p></div><div class="nt-vault-head-right"><div class="nt-vault-stats"><span><b>2</b> pending</span><span><b>1</b> approved</span></div><div class="nt-vault-head-actions"><button type="button" class="nt-vault-btn">Refresh</button><button type="button" class="nt-vault-btn is-primary">Approve</button></div></div></header><div class="nt-vault-body"><div class="nt-vault-tabs"><button type="button" class="nt-vault-tab is-active">Pending</button><button type="button" class="nt-vault-tab">History</button></div><div class="nt-vault-search"><input type="search" placeholder="Search requests"></div></div></section>
<section id="ntVaultPanel" style="display:none"><header class="nt-vault-head"><div class="nt-vault-head-text"><span class="nt-vault-eyebrow">PRIVILEGED ACCESS</span><h2>Credential Vault</h2><p>Manage credentials for devices and web applications.</p></div><div class="nt-vault-head-right"><div class="nt-vault-stats"><span><b>4</b> credentials</span><span><b>2</b> directories</span></div><div class="nt-vault-head-actions"><button type="button" class="nt-vault-btn">Refresh</button><button type="button" class="nt-vault-btn is-primary">Add Credential</button></div></div></header><div class="nt-vault-body"><div class="nt-vault-tabs"><button type="button" class="nt-vault-tab is-active">Credentials</button><button type="button" class="nt-vault-tab">Directories</button><button type="button" class="nt-vault-tab">Audit</button></div><div class="nt-vault-search"><input type="search" placeholder="Search credentials"></div></div></section>
<section id="ntSettingsPanel" style="display:none"><header class="nt-vault-head"><div class="nt-vault-head-text"><span class="nt-vault-eyebrow">ADMINISTRATION</span><h2>Settings</h2><p>Manage server integration and retention.</p></div><div class="nt-vault-head-right"><div class="nt-vault-head-actions"><button type="button" class="nt-vault-btn">Refresh</button><button type="button" class="nt-vault-btn is-primary">Save Settings</button></div></div></header><div class="nt-vault-body"><div class="nt-settings-card"><div class="nt-settings-card-head"><div><h3>Network</h3><p>Gateway used by agents.</p></div><button type="button" class="nt-settings-icon-btn" aria-label="Edit gateway">✎</button></div><label class="nt-settings-field">Gateway<input id="ntSettingsGateway2" type="text" value="192.0.2.1"></label><small class="nt-settings-hint">Gateway address used by agents.</small><div class="nt-settings-actions"><button type="button" class="nt-vault-btn is-primary">Apply</button><button type="button" class="nt-vault-btn">Cancel</button></div></div></div></section>
<section id="ntLiveSessionsPanel" style="display:none"><header class="nt-live-head"><div><span class="nt-live-eyebrow">REAL-TIME AUDIT</span><h2>Live Sessions</h2><p>Active connections right now.</p></div><div class="nt-live-actions"><button type="button" class="nt-live-close">Close</button><button type="button" class="nt-live-refresh">Refresh</button></div></header><div class="nt-live-body"><table class="nt-live-table"><thead><tr><th>User</th><th>Device</th><th>Duration</th></tr></thead><tbody><tr><td class="nt-live-user-name">admin</td><td>NT-CoreSwitch</td><td>00:12:00</td></tr></tbody></table></div><div class="nt-live-history"><div class="nt-live-history-head"><div><span class="nt-live-history-eyebrow">HISTORY</span><h3>Session history</h3><p>Recent sessions</p></div></div><div class="nt-live-history-body"><table class="nt-live-history-table"><thead><tr><th>User</th><th>Duration</th></tr></thead><tbody><tr><td class="nt-live-history-actor">admin</td><td class="nt-live-history-time">00:12:00</td><td><span class="nt-live-history-role">Administrator</span><button type="button" class="nt-live-history-action">Watch</button></td></tr></tbody></table></div></div><div class="nt-live-foot"><span class="nt-live-count-label">Active sessions</span><span class="nt-live-count">1</span><button type="button" class="nt-live-refresh">Refresh</button></div></section>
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
                borderColor: s.borderColor,
                borderWidth: s.borderWidth,
                fontSize: parseFloat(s.fontSize),
                fontWeight: s.fontWeight,
                fontFamily: s.fontFamily,
                whiteSpace: s.whiteSpace,
                display: s.display,
                visibility: s.visibility,
                cursor: s.cursor,
                outlineColor: s.outlineColor,
                outlineStyle: s.outlineStyle,
                outlineWidth: parseFloat(s.outlineWidth),
                outlineOffset: s.outlineOffset,
                fill: s.fill,
                opacity: s.opacity,
                transform: s.transform,
                zIndex: s.zIndex,
                rect: { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height },
                scrollWidth: el.scrollWidth,
                clientWidth: el.clientWidth,
                text: (el.textContent || '').trim().slice(0, 80)
            };
        },
        placeholder(sel) {
            const el = document.querySelector(sel);
            if (!el) throw new Error('Missing element ' + sel);
            const s = getComputedStyle(el, '::placeholder');
            return { color: s.color, colorRgba: this.rgba(s.color), bg: this.background(el), fontSize: parseFloat(s.fontSize) };
        },
        pseudoContent(sel, pseudo) {
            const el = document.querySelector(sel);
            if (!el) throw new Error('Missing element ' + sel);
            return getComputedStyle(el, pseudo).content;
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

const DIALOG_FIXTURE = `<!doctype html><html><head><meta charset="utf-8"><style>${BASE_STYLE}</style><style>${bootstrap}</style><style>${css}</style></head>
<body class="night nt-full-admin nt-role-resolved">
<div id="xxAddAgentModal" class="modal show" style="display:block;position:static">
  <div class="modal-dialog modal-dialog-centered" style="max-width:800px">
    <div class="modal-content">
      <div class="modal-header"><h5 class="modal-title">Access Groups</h5><button type="button" class="btn-close" aria-label="Close"></button></div>
      <div class="modal-body">
        <p class="nt-ssh-intro">Access Groups bundle devices and web applications.</p>
        <div class="nt-access-error">Create failed: name exists</div>
        <div class="nt-access-group-create">
          <label class="nt-ssh-field">Group name<input id="ntNewGroupName" class="form-control" placeholder="e.g. Network Team"></label>
          <label class="nt-ssh-field">Description (optional)<input id="ntNewGroupDesc" class="form-control" placeholder="Department or purpose"></label>
          <button type="button" class="btn btn-success btn-sm" id="ntCreateGroupBtn">Create Group</button>
          <span id="ntGroupStatus" class="nt-access-status">Enter a group name.</span>
        </div>
        <div class="nt-access-section-label">Existing groups</div>
        <div class="nt-access-group-list">
          <div class="nt-access-group-row" id="groupRow1"><div class="nt-access-group-info"><strong>Network Team</strong><small>Network operations</small><div class="nt-access-group-meta"><span><b>2</b> devices</span><span><b>3</b> users</span></div></div><button type="button" class="btn btn-outline-danger btn-sm">Delete</button></div>
          <div class="nt-access-group-row" id="groupRow2"><div class="nt-access-group-info"><strong>HR</strong><small>Human Resources</small><div class="nt-access-group-meta"><span><b>1</b> device</span><span><b>2</b> users</span></div></div><button type="button" class="btn btn-outline-danger btn-sm">Delete</button></div>
        </div>
        <div class="nt-access-check-list" id="assignList">
          <label class="nt-access-check-row" id="rowUnchecked"><input type="checkbox" id="cbUnchecked"><span><strong>Operators</strong><small>2 devices · 3 users</small></span></label>
          <label class="nt-access-check-row" id="rowChecked"><input type="checkbox" id="cbChecked" checked><span><strong>HR</strong><small>1 device · 2 users</small></span></label>
          <label class="nt-access-check-row" id="rowDisabled"><input type="checkbox" id="cbDisabled" disabled><span><strong>Archived</strong><small>0 devices · 0 users</small></span></label>
        </div>
        <div class="nt-access-empty-note">No access groups yet. Create the first group above, then assign devices, users and web applications to it.</div>
        <div class="nt-access-check-list" id="emptyList"></div>
        <div class="nt-access-badge">JIT</div>
        <div class="nt-access-note">Accounts can belong to more than one group.</div>
        <div class="nt-group-tag">HR</div>
      </div>
      <div class="modal-footer"><button type="button" class="btn btn-secondary" id="idx_dlgCancelButton">Cancel</button><button type="button" class="btn btn-primary" id="idx_dlgOkButton">OK</button></div>
    </div>
  </div>
</div>
</body></html>`;

const VIEWPORTS = [
    { name: 'desktop 1270x873', width: 1270, height: 873 },
    { name: 'mobile 390x844', width: 390, height: 844 },
    { name: 'zoom 635x437', width: 635, height: 437 }
];

(async () => {
    const browser = await launch();
    try {
        for (const vp of VIEWPORTS) {
            const page = await browser.newPage({ viewport: { width: vp.width, height: vp.height } });
            await page.setContent(ADMIN_FIXTURE);
            await page.evaluate(installHelpers);
            const mobile = vp.width <= 850;

            // 1. Light shell at every width, including 390px and 635px zoom.
            const shell = await page.evaluate(() => {
                const s = window.__audit.style.bind(window.__audit);
                return {
                    vw: innerWidth,
                    docWidth: document.documentElement.scrollWidth,
                    body: s('body'), container: s('#container'), column: s('#column_l'), footer: s('#footer'),
                    masthead: s('#masthead'), leftbar: s('#page_leftbar'), topbar: s('#topbar'),
                    terms: s('#termsLinkFooter'), breadcrumb: s('#ntAdminBreadcrumb'),
                    navLabel: s('.nt-admin-nav-label'), brandSmall: s('#ntAdminBrand small'),
                    bodyFont: getComputedStyle(document.body).fontFamily
                };
            });
            assert.ok(shell.docWidth <= shell.vw, `${vp.name}: no horizontal overflow (${shell.docWidth} > ${shell.vw})`);
            for (const key of ['body', 'container', 'column', 'footer']) assertLight(shell[key], rgb(246, 248, 252), `${vp.name} ${key}`);
            for (const key of ['masthead', 'leftbar', 'topbar']) assertLight(shell[key], rgb(255, 255, 255), `${vp.name} ${key}`);
            assert.ok(shell.bodyFont.includes('-apple-system'), `${vp.name}: approved system font stack (${shell.bodyFont})`);
            assertContrast(`${vp.name} footer Terms link`, shell.terms);
            assertContrast(`${vp.name} breadcrumb`, shell.breadcrumb);
            assertContrast(`${vp.name} nav section label`, shell.navLabel);
            assert.ok(shell.navLabel.fontSize >= 12, `${vp.name}: nav section label >= 12px (${shell.navLabel.fontSize})`);

            // Drawer labels at <=850px, span labels at every width.
            const drawer = await page.evaluate(async () => {
                document.body.classList.add('nt-admin-drawer-open');
                await new Promise(resolve => setTimeout(resolve, 260));
                const s = window.__audit.style.bind(window.__audit);
                return {
                    rail: s('#page_leftbar'),
                    label: s('.nt-admin-nav-label'),
                    span: s('#LeftMenuMyDevices .nt-nav-text'),
                    spanAfter: window.__audit.pseudoContent('#LeftMenuMyDevices', '::after'),
                    fallbackAfter: window.__audit.pseudoContent('#LeftMenuMyAccount', '::after')
                };
            });
            assert.equal(drawer.label.visibility, 'visible', `${vp.name}: drawer section label visible when drawer open`);
            assertContrast(`${vp.name} drawer section label`, drawer.label);
            assert.ok(drawer.label.fontSize >= 12, `${vp.name}: drawer section label >= 12px`);
            if (mobile) {
                assert.equal(drawer.rail.visibility, 'visible', `${vp.name}: drawer visible when open`);
                assert.ok(drawer.rail.rect.right <= vp.width + 0.5, `${vp.name}: drawer fits viewport`);
                assert.ok(drawer.label.rect.right <= drawer.rail.rect.right + 0.5, `${vp.name}: drawer label fits drawer`);
            }
            assert.equal(drawer.span.visibility, 'visible', `${vp.name}: nav text span visible`);
            assert.equal(drawer.span.fontSize, mobile ? 13 : 12, `${vp.name}: nav span matches ::after size (${drawer.span.fontSize})`);
            assert.equal(drawer.span.fontWeight, mobile ? '500' : '600', `${vp.name}: nav span weight matches ::after`);
            assert.equal(drawer.span.whiteSpace, 'nowrap', `${vp.name}: nav text stays on one line`);
            assert.equal(drawer.spanAfter, 'none', `${vp.name}: .nt-has-nav-text suppresses duplicate ::after`);
            assert.equal(drawer.fallbackAfter, '"Account"', `${vp.name}: ::after label fallback remains for spans without text`);

            // 11. Skip link hidden until keyboard focus.
            const skipBefore = await page.evaluate(() => window.__audit.style('.nt-skip-link'));
            assert.equal(skipBefore.opacity, '0', `${vp.name}: skip link hidden before focus`);
            await page.keyboard.press('Tab');
            const skipAfter = await page.evaluate(() => {
                const el = document.activeElement;
                const s = window.__audit.style(el);
                return { ...s, isSkip: el.classList.contains('nt-skip-link'), focusVisible: el.matches(':focus-visible') };
            });
            assert.equal(skipAfter.isSkip, true, `${vp.name}: first Tab reaches skip link`);
            assert.equal(skipAfter.focusVisible, true, `${vp.name}: skip link uses :focus-visible`);
            assert.equal(skipAfter.opacity, '1', `${vp.name}: skip link visible on focus`);
            assert.ok(skipAfter.rect.top >= 0 && skipAfter.rect.left >= 0 && skipAfter.rect.right <= vp.width && skipAfter.rect.height >= 44, `${vp.name}: skip link positioned in viewport ${JSON.stringify(skipAfter.rect)}`);
            assert.ok(Number(skipAfter.zIndex) >= 1000, `${vp.name}: skip link above shell`);
            assertContrast(`${vp.name} skip link`, skipAfter);
            assert.equal(skipAfter.outlineStyle, 'solid', `${vp.name}: skip link focus ring`);
            assert.ok(skipAfter.outlineWidth >= 3, `${vp.name}: skip link ring >= 3px`);
            await page.evaluate(() => document.activeElement.blur());

            // 3 + 7. Contrast and typography floor for measured light-theme elements.
            const metrics = await page.evaluate(() => {
                const a = window.__audit;
                const selectors = {
                    terms: '#termsLinkFooter',
                    breadcrumb: '#ntAdminBreadcrumb',
                    summaryEyebrow: '#ntSummaryDashboard .nt-summary-eyebrow',
                    groupsEyebrow: '#groupsEyebrow',
                    summaryIntro: '#ntSummaryDashboard .nt-summary-head p',
                    downloadHtml: '#ntSummaryDownloadHtml',
                    summaryTh: '#ntSummaryDashboard .nt-summary-table th',
                    kpiTop: '#ntSummaryDashboard .nt-summary-kpi-top',
                    kpiSub: '#ntSummaryDashboard .nt-summary-kpi-sub',
                    kpiCopySpan: '#ntSummaryDashboard .nt-summary-kpi-copy span',
                    kpiCopySmall: '#ntSummaryDashboard .nt-summary-kpi-copy small',
                    linux: '#ntDeviceDashboard .nt-device-platform.is-linux',
                    mac: '#ntDeviceDashboard .nt-device-platform.is-mac',
                    address: '#ntDeviceDashboard .nt-device-address',
                    groupCount: '.nt-group-count',
                    auditKicker: '.nt-audit-kicker',
                    auditSummary: '.nt-audit-summary',
                    auditTabs: '.nt-audit-tabs button',
                    auditDuration: '.nt-audit-duration',
                    auditSmall: '.nt-audit-recording-copy small',
                    auditDt: '.nt-audit-meta-row dt',
                    serverStatLabel: '.nt-server-stat-label',
                    serverStatSub: '.nt-server-stat-sub',
                    settingsHint: '.nt-settings-hint',
                    settingsSmall: '.nt-settings-field small',
                    settingsPreviewSmall: '.nt-settings-preview-grid small',
                    navLabel: '.nt-admin-nav-label',
                    badge: '.nt-summary-badge',
                    hourValue: '.nt-summary-hour-value',
                    dayValue: '.nt-summary-day-value',
                    policyEyebrow: '#ntSessionPolicyPanel .nt-policy-eyebrow',
                    liveEyebrow: '#ntLiveSessionsPanel .nt-live-eyebrow',
                    vaultEyebrow: '#ntVaultPanel .nt-vault-eyebrow',
                    accessCheckSmall: '.nt-access-check-row small',
                    accessInfoSmall: '.nt-access-group-info small'
                };
                const out = {};
                for (const [key, sel] of Object.entries(selectors)) out[key] = document.querySelector(sel) ? a.style(sel) : null;
                out.placeholder = a.placeholder('#ntSummaryPlaceholderProbe');
                out.searchPlaceholder = a.placeholder('#SearchInput');
                out.groupsSearchPlaceholder = a.placeholder('#ntGroupsSearch');
                out.svgAxis = getComputedStyle(document.getElementById('svg-axis')).fill;
                out.svgData = getComputedStyle(document.getElementById('svg-data')).fill;
                out.svgDataStroke = getComputedStyle(document.getElementById('svg-data')).stroke;
                out.svgFontSize = parseFloat(getComputedStyle(document.getElementById('svg-axis')).fontSize);
                return out;
            });
            const textKeys = ['terms', 'breadcrumb', 'summaryEyebrow', 'groupsEyebrow', 'summaryIntro', 'downloadHtml', 'summaryTh', 'kpiTop', 'kpiSub', 'kpiCopySpan', 'kpiCopySmall', 'linux', 'mac', 'address', 'groupCount', 'auditKicker', 'auditSummary', 'auditTabs', 'auditDuration', 'auditSmall', 'auditDt', 'serverStatLabel', 'serverStatSub', 'settingsHint', 'settingsSmall', 'settingsPreviewSmall', 'navLabel', 'hourValue', 'dayValue', 'accessCheckSmall'];
            for (const key of textKeys) {
                assert.ok(metrics[key], `${vp.name}: fixture contains ${key}`);
                assertContrast(`${vp.name} ${key}`, metrics[key]);
            }
            const floorKeys = ['terms', 'breadcrumb', 'summaryEyebrow', 'groupsEyebrow', 'summaryIntro', 'downloadHtml', 'summaryTh', 'kpiTop', 'kpiSub', 'kpiCopySpan', 'kpiCopySmall', 'address', 'groupCount', 'auditKicker', 'auditSummary', 'auditTabs', 'auditDuration', 'auditSmall', 'auditDt', 'serverStatLabel', 'serverStatSub', 'settingsHint', 'settingsSmall', 'settingsPreviewSmall', 'navLabel', 'hourValue', 'dayValue', 'accessCheckSmall'];
            for (const key of floorKeys) assert.ok(metrics[key].fontSize >= 12, `${vp.name} ${key}: font-size ${metrics[key].fontSize}px < 12px`);
            assert.ok(metrics.policyEyebrow.fontSize >= 12 && metrics.liveEyebrow.fontSize >= 12 && metrics.vaultEyebrow.fontSize >= 12, `${vp.name}: panel eyebrows >= 12px`);
            assertContrast(`${vp.name} summary placeholder`, metrics.placeholder);
            assertContrast(`${vp.name} toolbar placeholder`, metrics.searchPlaceholder);
            assertContrast(`${vp.name} groups search placeholder`, metrics.groupsSearchPlaceholder);
            assert.ok(metrics.svgFontSize >= 12, `${vp.name}: SVG labels >= 12px (${metrics.svgFontSize})`);
            assert.notEqual(metrics.svgAxis, 'rgb(143, 168, 195)', `${vp.name}: SVG axis label overrides #8fa8c3`);
            assert.notEqual(metrics.svgData, 'rgb(111, 168, 255)', `${vp.name}: SVG data label overrides #6fa8ff`);
            assert.equal(metrics.svgDataStroke, 'rgb(255, 255, 255)', `${vp.name}: SVG label halo remains white`);
            if (mobile) {
                assert.equal(metrics.summaryTh.whiteSpace, 'normal', `${vp.name}: summary th may wrap`);
                assert.equal(metrics.address.whiteSpace, 'normal', `${vp.name}: device address may wrap`);
                assert.equal(metrics.groupCount.whiteSpace, 'normal', `${vp.name}: group count may wrap`);
            }

            // 3 + 6. Device status pills and notification popup.
            const status = await page.evaluate(() => {
                const s = window.__audit.style.bind(window.__audit);
                return {
                    online: s('.nt-device-status.is-online'), offline: s('.nt-device-status.is-offline'),
                    warning: s('.nt-device-status.is-warning'), agentlessOn: s('.nt-device-status.is-agentless-on'),
                    agentlessOff: s('.nt-device-status.is-agentless-off'),
                    connectEnabled: s('button.nt-device-connect:not([disabled])'),
                    connectDisabled: s('button.nt-device-connect[disabled]'),
                    notif: s('#notifiyBox'), notifClose: s('#notifiyBox [data-notification-action="clear"]'),
                    notifCloseText: s('#notifiyBox [data-notification-action="clear"] b'),
                    notifTime: s('#notifiyBox .notification > div:last-child'),
                    notifSelect: s('#notifiyBox [data-notification-action="select"]'),
                    notifAll: s('#notifyRemoveAll'), vw: innerWidth
                };
            });
            for (const key of ['online', 'offline', 'warning', 'agentlessOn', 'agentlessOff']) {
                assertContrast(`${vp.name} device status ${key}`, status[key]);
                assert.ok(status[key].bgCss !== 'rgba(0, 0, 0, 0)', `${vp.name} device status ${key} has a pill background`);
            }
            assertLight(status.notif, rgb(255, 255, 255), `${vp.name}: notification popup light surface`);
            assertLight(status.notifTime, rgb(255, 255, 255), `${vp.name}: notification timestamp light surface`);
            assertLight(metrics.downloadHtml, rgb(54, 87, 179), `${vp.name}: Download HTML Report primary surface`);
            assert.ok(metrics.downloadHtml.fontFamily.includes('-apple-system'), `${vp.name}: summary uses the approved font stack (${metrics.downloadHtml.fontFamily})`);
            assertContrast(`${vp.name} disabled Connect`, status.connectDisabled);
            assert.equal(status.connectDisabled.cursor, 'not-allowed', `${vp.name}: disabled Connect cursor`);
            assert.notDeepEqual(status.connectDisabled.bg, status.connectEnabled.bg, `${vp.name}: disabled Connect differs from enabled`);
            assertContrast(`${vp.name} notification close X`, status.notifCloseText);
            assertContrast(`${vp.name} notification timestamp`, status.notifTime);
            assert.ok(status.notifClose.rect.width >= 44 && status.notifClose.rect.height >= 44, `${vp.name}: notification close hit area ${status.notifClose.rect.width}x${status.notifClose.rect.height}`);
            assert.ok(status.notifSelect.rect.height >= 44, `${vp.name}: notification select hit area`);
            assert.ok(status.notifAll.rect.height >= 44, `${vp.name}: clear-all hit area`);
            assert.ok(status.notif.rect.left >= 0 && status.notif.rect.right <= status.vw + 0.5, `${vp.name}: notification fits viewport ${JSON.stringify(status.notif.rect)}`);
            assert.ok(status.notifSelect.fontSize >= 12 && status.notifTime.fontSize >= 12, `${vp.name}: notification text readable`);

            // 2. Mobile panels: left:0, viewport width, headers/buttons wrap, no clipping.
            const panelIds = ['ntSessionPolicyPanel', 'ntAccessPanel', 'ntVaultPanel', 'ntSettingsPanel', 'ntLiveSessionsPanel'];
            for (const id of panelIds) {
                const panel = await page.evaluate(([ids, target]) => {
                    for (const id of ids) {
                        const el = document.getElementById(id);
                        if (el) el.style.display = id === target ? 'flex' : 'none';
                    }
                    const el = document.getElementById(target);
                    const rect = el.getBoundingClientRect();
                    const header = el.querySelector('header');
                    const headerStyle = header ? getComputedStyle(header) : null;
                    const headerButtons = header ? [...header.querySelectorAll('button')].filter(b => b.offsetParent !== null).map(b => {
                        const r = b.getBoundingClientRect();
                        return { text: (b.textContent || '').trim(), left: r.left, right: r.right, width: r.width, height: r.height };
                    }) : [];
                    const buttons = [...el.querySelectorAll('button')].filter(b => b.offsetParent !== null).map(b => {
                        const r = b.getBoundingClientRect();
                        return { text: (b.textContent || '').trim(), left: r.left, right: r.right, width: r.width, height: r.height };
                    });
                    const style = window.__audit.style(el);
                    el.style.display = 'none';
                    return {
                        rect: { left: rect.left, right: rect.right, width: rect.width },
                        scrollWidth: el.scrollWidth, clientWidth: el.clientWidth,
                        headerFlexDirection: headerStyle && headerStyle.flexDirection,
                        headerButtons, buttons,
                        color: style.color, fontSize: window.__audit.style(header ? header : el).fontSize
                    };
                }, [panelIds, id]);
                if (mobile) {
                    assert.ok(Math.abs(panel.rect.left) <= 0.5, `${vp.name} ${id}: left 0 (${panel.rect.left})`);
                    assert.ok(panel.rect.right <= vp.width + 0.5 && Math.abs(panel.rect.width - vp.width) <= 1, `${vp.name} ${id}: full viewport width ${JSON.stringify(panel.rect)}`);
                    assert.ok(panel.scrollWidth <= panel.clientWidth + 1, `${vp.name} ${id}: no horizontal panel overflow (${panel.scrollWidth}/${panel.clientWidth})`);
                    assert.equal(panel.headerFlexDirection, 'column', `${vp.name} ${id}: header stacks`);
                    for (const button of panel.headerButtons) {
                        assert.ok(button.left >= -0.5 && button.right <= vp.width + 0.5, `${vp.name} ${id} header button "${button.text}" clips: ${JSON.stringify(button)}`);
                        assert.ok(button.height >= 44, `${vp.name} ${id} header button "${button.text}" height ${button.height} < 44`);
                    }
                    for (const button of panel.buttons) {
                        assert.ok(button.height >= 44, `${vp.name} ${id} button "${button.text}" height ${button.height} < 44`);
                        assert.ok(button.width >= 44, `${vp.name} ${id} button "${button.text}" width ${button.width} < 44`);
                    }
                } else {
                    assert.ok(panel.rect.left >= 0 && panel.rect.right <= vp.width + 0.5, `${vp.name} ${id}: fits desktop viewport`);
                }
            }

            // 8. Touch targets and desktop density.
            const touchSelectors = [
                '#devViewButton3', '#SelectAllButton', '#SearchInput', '.nt-device-tab', '.nt-device-connect:not([disabled])',
                '.nt-device-connect[disabled]', '.nt-group-expand-btn', '.nt-group-action-btn', '.nt-group-device-btn',
                '.nt-summary-btn', '.nt-summary-range-btn', '.nt-summary-range-select', '#notifiyBox [data-notification-action="clear"]',
                '#notifiyBox [data-notification-action="select"]', '#notifyRemoveAll', '.nt-access-check-row', '.nt-settings-icon-btn',
                '.nt-settings-actions .nt-vault-btn'
            ];
            if (mobile) touchSelectors.push('#ntAdminMenuButton');
            const targets = await page.evaluate((selectors) => {
                const a = window.__audit;
                const out = {};
                for (const sel of selectors) {
                    const el = document.querySelector(sel);
                    if (!el) continue;
                    out[sel] = a.style(el);
                }
                return out;
            }, touchSelectors);
            for (const sel of touchSelectors) {
                const target = targets[sel];
                assert.ok(target, `${vp.name}: touch target ${sel} exists`);
                if (mobile) {
                    assert.ok(target.rect.height >= 44, `${vp.name} ${sel}: height ${target.rect.height} < 44`);
                } else {
                    assert.ok(target.rect.height >= 32, `${vp.name} ${sel}: reasonable desktop height ${target.rect.height}`);
                }
            }
            const iconOnly = ['#devViewButton3', '.nt-group-expand-btn', '.nt-settings-icon-btn', '#notifiyBox [data-notification-action="clear"]', '#ntAdminMenuButton'];
            for (const sel of iconOnly) {
                if (mobile) assert.ok(targets[sel].rect.width >= 44, `${vp.name} ${sel}: width ${targets[sel].rect.width} < 44`);
            }
            for (const sel of ['.nt-access-check-row', '.nt-group-action-btn', '.nt-settings-actions .nt-vault-btn']) {
                if (mobile) assert.ok(targets[sel].rect.height >= 44, `${vp.name} ${sel}: touch height ${targets[sel].rect.height}`);
            }

            // Disabled Connect does not look active on hover.
            const disabledCdp = await page.context().newCDPSession(page);
            await disabledCdp.send('DOM.enable'); await disabledCdp.send('CSS.enable');
            const disabledDoc = await disabledCdp.send('DOM.getDocument');
            const disabledNode = await disabledCdp.send('DOM.querySelector', { nodeId: disabledDoc.root.nodeId, selector: 'button.nt-device-connect[disabled]' });
            await disabledCdp.send('CSS.forcePseudoState', { nodeId: disabledNode.nodeId, forcedPseudoClasses: ['hover'] });
            await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
            const disabledHover = await page.evaluate(() => window.__audit.style('button.nt-device-connect[disabled]'));
            assertLight(disabledHover, [232, 237, 244], `${vp.name}: disabled Connect hover keeps disabled surface`);
            assertContrast(`${vp.name}: disabled Connect hover text`, disabledHover);
            await disabledCdp.detach();

            // 10. Operator / auditor labels keep using the ::after fallback.
            const rolePage = await browser.newPage({ viewport: { width: vp.width, height: 844 } });
            await rolePage.setContent(`<!doctype html><style>${css}</style><body class="night nt-operator-view nt-role-resolved"><div id="page_leftbar"><nav class="nav flex-column"><a class="nav-link" id="opLink" href="#" aria-label="My Devices"><i></i></a><a class="nav-link nt-has-nav-text" id="opSpanLink" href="#" aria-label="Operator Label"><i></i><span class="nt-nav-text">Operator Label</span></a><div class="lbbutton" id="opLb" aria-label="Legacy Label"></div></nav></div></body>`);
            await rolePage.evaluate(installHelpers);
            for (const role of ['nt-operator-view', 'nt-auditor']) {
                await rolePage.evaluate(cls => { document.body.className = 'night ' + cls + ' nt-role-resolved'; }, role);
                const operator = await rolePage.evaluate(() => ({
                    fallback: window.__audit.pseudoContent('#opLink', '::after'),
                    fallbackSize: window.__audit.style('#opLink', '::after').fontSize,
                    lbFallback: window.__audit.pseudoContent('#opLb', '::after'),
                    lbSize: window.__audit.style('#opLb', '::after').fontSize,
                    spanAfter: window.__audit.pseudoContent('#opSpanLink', '::after'),
                    span: window.__audit.style('#opSpanLink .nt-nav-text')
                }));
                assert.equal(operator.lbFallback, '"Legacy Label"', `${vp.name} ${role}: lbbutton ::after fallback`);
                assert.equal(operator.spanAfter, 'none', `${vp.name} ${role}: span suppresses duplicate ::after`);
                assert.ok(operator.span.fontSize >= 12, `${vp.name} ${role}: span readable`);
                if (!mobile) {
                    assert.equal(operator.fallback, '"My Devices"', `${vp.name} ${role}: nav ::after fallback`);
                    assert.equal(operator.fallbackSize, 13, `${vp.name} ${role}: nav ::after keeps 13px`);
                    assert.equal(operator.lbSize, 13, `${vp.name} ${role}: lbbutton ::after keeps 13px`);
                }
            }
            await rolePage.close();

            console.log(`Audit CSS browser checks passed at ${vp.name}.`);
            await page.close();
        }

        // 4. Shared Access Groups / Assign Groups dialog surfaces.
        for (const vp of VIEWPORTS) {
            const page = await browser.newPage({ viewport: { width: vp.width, height: vp.height } });
            await page.setContent(DIALOG_FIXTURE);
            await page.evaluate(installHelpers);
            const dialog = await page.evaluate(() => {
                const s = window.__audit.style.bind(window.__audit);
                return {
                    vw: innerWidth, docWidth: document.documentElement.scrollWidth,
                    create: s('.nt-access-group-create'), status: s('.nt-access-status'), row: s('#groupRow1'),
                    infoStrong: s('#groupRow1 strong'), infoSmall: s('#groupRow1 small'),
                    meta: s('#groupRow1 .nt-access-group-meta'), metaB: s('#groupRow1 .nt-access-group-meta b'),
                    list: s('#assignList'), rowUnchecked: s('#rowUnchecked'), rowUncheckedStrong: s('#rowUnchecked strong'),
                    rowUncheckedSmall: s('#rowUnchecked small'), rowChecked: s('#rowChecked'),
                    rowCheckedStrong: s('#rowChecked strong'), rowCheckedSmall: s('#rowChecked small'),
                    rowDisabled: s('#rowDisabled'), rowDisabledStrong: s('#rowDisabled strong'), rowDisabledSmall: s('#rowDisabled small'),
                    emptyList: s('#emptyList'), emptyNote: s('.nt-access-empty-note'),
                    badge: s('.nt-access-badge'), note: s('.nt-access-note'), tag: s('.nt-group-tag'), error: s('.nt-access-error')
                };
            });
            assert.ok(dialog.docWidth <= dialog.vw, `${vp.name} dialog: no horizontal overflow`);
            assertLight(dialog.create, rgb(246, 248, 252), `${vp.name} group create background`);
            assertLight(dialog.row, rgb(255, 255, 255), `${vp.name} group row background`);
            assertLight(dialog.list, rgb(246, 248, 252), `${vp.name} check list background`);
            assertLight(dialog.rowChecked, rgb(230, 236, 250), `${vp.name} checked row background`);
            assertLight(dialog.rowDisabled, rgb(232, 237, 244), `${vp.name} disabled row background`);
            assertLight(dialog.emptyList, rgb(246, 248, 252), `${vp.name} empty list background`);
            assert.ok(dialog.emptyList.rect.height >= 44, `${vp.name} empty list height ${dialog.emptyList.rect.height}`);
            for (const key of ['status', 'infoStrong', 'infoSmall', 'meta', 'metaB', 'rowUncheckedStrong', 'rowUncheckedSmall', 'rowCheckedStrong', 'rowCheckedSmall', 'rowDisabledStrong', 'rowDisabledSmall', 'emptyNote', 'badge', 'note', 'tag', 'error']) {
                assertContrast(`${vp.name} dialog ${key}`, dialog[key]);
            }
            assert.equal(dialog.rowDisabled.cursor, 'not-allowed', `${vp.name} disabled check row cursor`);
            for (const key of ['row', 'rowUnchecked', 'infoStrong', 'infoSmall', 'status', 'emptyNote']) {
                assert.ok(dialog[key].fontSize >= 12, `${vp.name} dialog ${key} >= 12px (${dialog[key].fontSize})`);
            }
            if (vp.width <= 850) {
                const checkbox = await page.evaluate(() => {
                    const el = document.getElementById('cbUnchecked');
                    const r = el.getBoundingClientRect();
                    return { width: r.width, height: r.height };
                });
                assert.ok(checkbox.width >= 22 && checkbox.height >= 22, `${vp.name}: checkbox hit area ${JSON.stringify(checkbox)}`);
            }

            // Hover state via CDP on the group row and an unchecked check row.
            const cdp = await page.context().newCDPSession(page);
            await cdp.send('DOM.enable'); await cdp.send('CSS.enable');
            const doc = await cdp.send('DOM.getDocument');
            for (const [selector, key] of [['#groupRow1', 'row'], ['#rowUnchecked', 'rowUnchecked']]) {
                const node = await cdp.send('DOM.querySelector', { nodeId: doc.root.nodeId, selector });
                await cdp.send('CSS.forcePseudoState', { nodeId: node.nodeId, forcedPseudoClasses: ['hover'] });
                await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
                const hover = await page.evaluate(sel => {
                    const a = window.__audit;
                    const el = document.querySelector(sel);
                    return { el: a.style(el), strong: el.querySelector('strong') ? a.style(el.querySelector('strong')) : null, small: el.querySelector('small') ? a.style(el.querySelector('small')) : null };
                }, selector);
                assertLight(hover.el, rgb(244, 247, 252), `${vp.name} ${selector} hover background`);
                if (hover.strong) assertContrast(`${vp.name} ${selector} hover strong`, hover.strong);
                if (hover.small) assertContrast(`${vp.name} ${selector} hover small`, hover.small);
                await cdp.send('CSS.forcePseudoState', { nodeId: node.nodeId, forcedPseudoClasses: [] });
            }
            await cdp.detach();

            // Dark preview keeps its own dark dialog theme.
            await page.evaluate(() => document.body.classList.add('nt-connect-dark', 'nt-admin-dark-preview'));
            const dark = await page.evaluate(() => {
                const s = window.__audit.style.bind(window.__audit);
                return { row: s('#groupRow1'), infoStrong: s('#groupRow1 strong'), list: s('#assignList'), unchecked: s('#rowUnchecked'), uncheckedStrong: s('#rowUnchecked strong'), uncheckedSmall: s('#rowUnchecked small') };
            });
            assert.ok(luminance(dark.row.bg) < 0.15, 'dark preview group row stays dark');
            assert.ok(luminance(dark.list.bg) < 0.15, 'dark preview check list stays dark');
            assert.notDeepEqual(dark.infoStrong.colorRgba, [38, 52, 76, 1], 'dark preview keeps its light ink');
            assertContrast('dark preview group strong', dark.infoStrong);
            assertContrast('dark preview check strong', dark.uncheckedStrong);
            assertContrast('dark preview check small', dark.uncheckedSmall);

            console.log(`Audit CSS dialog checks passed at ${vp.name}.`);
            await page.close();
        }
    } finally {
        await browser.close();
    }
})().catch(err => { console.error(err); process.exitCode = 1; });
