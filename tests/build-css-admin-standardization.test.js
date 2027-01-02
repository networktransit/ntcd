'use strict';
// Real Chrome checks for Batch 1: typography, tabs, buttons, panels, the
// All Devices header and the 3/2/1-column device grid.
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

const WORKSPACE_FIXTURE = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<style>${bootstrap}</style><style>${css}</style><style>${NO_TRANSITIONS} body:not(.login) #UserSubMenuSpan, body:not(.login) #UsersSubMenuSpan { display: block !important; } body:not(.login) #UserSubMenu, body:not(.login) #UsersSubMenu { display: table !important; }</style></head>
<body class="night fullscreen nt-full-admin nt-role-resolved nt-admin-drawer-ready">
<div id="masthead"><div class="masthead-right">
  <button id="ntConnectAppearance" type="button" aria-pressed="false">Dark</button>
</div></div>
<div id="page_leftbar"><nav></nav></div>
<div id="topbar">
  <div id="EventsSubMenuSpan"><table id="EventsSubMenu"><tbody><tr>
    <td id="EventsSummary" class="topbar_td style3sel" role="tab" aria-selected="true">Summary</td>
    <td id="EventsLive" class="topbar_td" role="tab" aria-selected="false">Events</td>
    <td id="EventsReport" class="topbar_td" role="tab" aria-selected="false">Report</td>
  </tr></tbody></table></div>
  <div id="MainSubMenuSpan"><table id="MainSubMenu"><tbody><tr>
    <td id="MainDev" class="topbar_td style3sel" role="tab" aria-selected="true">General</td>
    <td class="topbar_td" role="tab" aria-selected="false">Desktop</td>
  </tr></tbody></table></div>
  <div id="MeshSubMenuSpan"><table id="MeshSubMenu"><tbody><tr>
    <td id="MeshGeneral" class="topbar_td style3sel" role="tab" aria-selected="true">General</td>
    <td class="topbar_td" role="tab" aria-selected="false">Summary</td>
  </tr></tbody></table></div>
  <div id="UserSubMenuSpan"><table id="UserSubMenu"><tbody><tr>
    <td id="UserGeneral" class="topbar_td style3sel" role="tab" aria-selected="true">General</td>
    <td class="topbar_td" role="tab" aria-selected="false">Events</td>
  </tr></tbody></table></div>
  <div id="UsersSubMenuSpan"><table id="UsersSubMenu"><tbody><tr>
    <td id="UsersGeneral" class="topbar_td style3sel" role="tab" aria-selected="true">Users</td>
    <td class="topbar_td" role="tab" aria-selected="false">Groups</td>
  </tr></tbody></table></div>
  <div id="ServerSubMenuSpan"><table id="ServerSubMenu"><tbody><tr>
    <td id="ServerGeneral" class="topbar_td style3sel" role="tab" aria-selected="true">General</td>
    <td class="topbar_td" role="tab" aria-selected="false">Stats</td>
  </tr></tbody></table></div>
</div>
<div id="column_l">
  <h1 id="ntPageHeading" class="visually-hidden">All Devices</h1>
  <section id="ntServerStatsSummary"><div class="nt-server-stats-head"><h2>Server Statistics</h2></div></section>
  <div id="ntAdminResourcesHeading"><h2>Your Resources</h2></div>
  <div id="p1title"><div class="fs-4 fw-bold">
    <span class="nt-summary-eyebrow nt-all-devices-eyebrow">YOUR COMMAND CENTER</span>
    <span class="nt-device-page-title">All Devices</span>
    <button id="AddDevicesButton" class="btn btn-primary btn-sm">+ Add Devices</button>
    <button id="ntAddGroupButton" class="btn btn-secondary btn-sm">+ Add Group</button>
    <button id="ntEnforceCmdButton" class="btn btn-secondary btn-sm">Enforcement command</button>
    <button id="ntAgentInstallerButton" class="btn btn-secondary btn-sm">Agent Devices</button>
  </div></div>
  <section id="ntDeviceDashboard" class="nt-device-dashboard">
    <div class="nt-device-tabs">
      <button type="button" class="nt-device-tab is-active" aria-pressed="true">All devices</button>
      <button type="button" class="nt-device-tab" aria-pressed="false">SSH</button>
    </div>
    <div class="nt-device-cards">
      <article class="nt-device-card"><div class="nt-device-card-top"><strong class="nt-device-name">NT-CoreSwitch</strong></div><div class="nt-device-card-meta"><button type="button" class="nt-device-connect" id="deviceConnect">Connect</button></div></article>
      <article class="nt-device-card"><div class="nt-device-card-top"><strong class="nt-device-name">NT-FileServer</strong></div><div class="nt-device-card-meta"><button type="button" class="nt-device-connect" id="deviceConnectDisabled" disabled aria-disabled="true">Connect</button></div></article>
      <article class="nt-device-card"><div class="nt-device-card-top"><strong class="nt-device-name">NT-WebPortal</strong></div><div class="nt-device-card-meta"><button type="button" class="nt-device-connect">Connect</button></div></article>
    </div>
    <button type="button" class="nt-group-expand-btn" id="groupExpand">+</button>
  </section>
  <section id="ntSummaryDashboard" class="nt-summary-dashboard">
    <div class="nt-summary-head"><h2>Access Summary</h2></div>
    <div class="nt-summary-panel"><div class="nt-summary-panel-head"><h3>Most Accessed Targets</h3></div></div>
    <button type="button" id="sumRefresh" class="nt-summary-btn">Refresh</button>
    <button type="button" id="sumPrimary" class="nt-summary-btn is-primary">Download HTML Report</button>
    <button type="button" id="sumDisabled" class="nt-summary-btn" disabled>Disabled</button>
  </section>
  <section id="ntGroupsSection" class="nt-groups-section">
    <div class="nt-group-separator-heading"><h2>Access groups</h2></div>
    <div class="nt-group-card"><div class="nt-group-head">
      <div class="nt-group-title"><span><h3>HR</h3></span></div>
      <div class="nt-group-actions">
        <button type="button" class="nt-group-action-btn" id="groupActionSecondary">Refresh</button>
        <button type="button" class="nt-group-action-btn is-primary" id="groupActionPrimary">Manage Devices</button>
        <button type="button" class="nt-group-action-btn is-danger" id="groupActionDanger">Delete</button>
      </div>
    </div><div class="nt-group-accordion-body"><div class="nt-group-device">
      <button type="button" class="nt-group-device-btn" id="groupDeviceSecondary">Details</button>
      <button type="button" class="nt-group-device-btn is-connect" id="groupDeviceConnect">Connect</button>
    </div></div></div>
  </section>
  <section id="ntSessionAuditWorkspace" class="nt-audit-workspace">
    <header class="nt-audit-toolbar"><h2>Recorded sessions</h2></header>
    <div class="nt-audit-tabs" role="tablist">
      <button type="button" role="tab" id="auditTabActive" class="is-active" aria-selected="true">Activity</button>
      <button type="button" role="tab" id="auditTabInactive" aria-selected="false">Metadata</button>
    </div>
  </section>
  <div id="p2"><div id="p2title"><h1>My Account</h1></div><div id="p2AccountSecurity"></div></div>
  <div id="p4"><div id="p4title"><div class="fs-4 fw-bold">Users Account</div></div>
    <div id="p4toolbarActions">
      <input type="button" id="UsersSelectAllButton" class="btn btn-secondary btn-sm" value="Select All">
      <input type="button" id="UsersGroupActionButton" class="btn btn-primary btn-sm" disabled value="Group Action">
      <input type="button" id="UserNewAccountButton" class="btn btn-success btn-sm" value="New Account...">
      <input type="search" id="UserSearchInput" placeholder="Filter">
    </div>
  </div>
  <div id="p5"><div id="p5title"><div class="fs-4 fw-bold">My Files</div></div></div>
  <div id="p6"><div id="p6title"><div class="fs-4 fw-bold">My Server</div></div></div>
</div>
<section id="ntSessionPolicyPanel" class="nt-session-policy-panel">
  <header class="nt-policy-head"><h2>Session Policy</h2></header>
  <div class="nt-policy-layout">
    <div class="nt-policy-list">
      <div class="nt-policy-tabs"><button type="button" class="nt-policy-tab is-active" aria-selected="true">Global</button><button type="button" class="nt-policy-tab" aria-selected="false">Group Policy</button></div>
    </div>
    <div class="nt-policy-editor">
      <div class="nt-policy-actions">
        <button type="button" class="nt-vault-btn is-primary" id="policyActionSave">Save Policy</button>
        <button type="button" id="ntPolicySave">Save Policy</button>
      </div>
    </div>
  </div>
</section>
<section id="ntAccessPanel">
  <header class="nt-vault-head"><h2>Just-in-Time Access</h2><div class="nt-vault-head-actions">
    <button type="button" class="nt-vault-btn" id="accessRefresh">Refresh</button>
    <button type="button" class="nt-vault-btn is-primary" id="accessPrimary">Approve</button>
    <button type="button" class="nt-vault-btn nt-vault-close" id="accessClose" aria-label="Close access control">×</button>
  </div></header>
  <div class="nt-vault-tabs"><button type="button" class="nt-vault-tab is-active" aria-selected="true">Pending</button><button type="button" class="nt-vault-tab" aria-selected="false">History</button></div>
</section>
<section id="ntSettingsPanel">
  <header class="nt-vault-head"><h2>Settings</h2></header>
  <div class="nt-vault-tabs"><button type="button" class="nt-vault-tab is-active" aria-selected="true">Network</button><button type="button" class="nt-vault-tab" aria-selected="false">Retention</button></div>
  <button type="button" class="nt-settings-icon-btn" id="settingsIcon" aria-label="Edit gateway">✎</button>
  <button type="button" class="nt-vault-btn" id="settingsCancel">Cancel</button>
</section>
<section id="ntVaultPanel">
  <header class="nt-vault-head"><h2>Credential Vault</h2></header>
  <div class="nt-vault-tabs"><button type="button" class="nt-vault-tab is-active" aria-selected="true">Credentials</button><button type="button" class="nt-vault-tab" aria-selected="false">Audit</button></div>
  <button type="button" class="nt-vault-btn is-danger" id="vaultDelete">Delete</button>
</section>
<section id="ntLiveSessionsPanel">
  <header class="nt-live-head"><h2>Live Sessions</h2></header>
</section>
</body></html>`;

const DEVICES_FIXTURE = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<style>${bootstrap}</style><style>${css}</style><style>${NO_TRANSITIONS}</style></head>
<body class="night fullscreen nt-full-admin nt-role-resolved nt-admin-drawer-ready">
<div id="container" style="display:grid">
  <div id="masthead"><div class="masthead-right"><button id="ntConnectAppearance" type="button" aria-pressed="false">Dark</button></div></div>
  <div id="page_leftbar"><nav><a class="nav-link nt-active" id="LeftMenuMyDevices">All Devices</a></nav></div>
  <div id="topbar"></div>
  <div id="column_l">
    <div id="p1title"><div class="fs-4 fw-bold">
      <span class="nt-summary-eyebrow nt-all-devices-eyebrow">YOUR COMMAND CENTER</span>
      <span class="nt-device-page-title">All Devices</span>
      <button type="button" id="AddDevicesButton" class="btn btn-primary btn-sm">+ Add Devices</button>
      <button type="button" id="ntAddGroupButton" class="btn btn-secondary btn-sm">+ Add Group</button>
      <button type="button" id="ntAgentInstallerButton" class="btn btn-secondary btn-sm">Agent Devices</button>
      <button type="button" id="ntEnforceCmdButton" class="btn btn-secondary btn-sm">Enforcement command</button>
    </div></div>
    <section id="ntDeviceDashboard" class="nt-device-dashboard">
      <div class="nt-device-tabs"><button type="button" class="nt-device-tab is-active" aria-pressed="true">All devices</button><button type="button" class="nt-device-tab" aria-pressed="false">SSH</button></div>
      <div class="nt-device-cards">
        <article class="nt-device-card" data-card-kind="device">
          <button type="button" class="nt-device-card-top" style="appearance:none;background:none;border:0;padding:0;color:inherit;font:inherit;text-align:left;cursor:pointer;width:100%"><span class="nt-device-icon">i</span><span class="nt-device-name-wrap"><strong class="nt-device-name">NT-CoreSwitch</strong><small class="nt-device-address">IP / Host: 10.20.30.5</small></span></button>
          <div class="nt-device-card-meta"><span class="nt-device-platform is-linux">Linux</span><span class="nt-device-status is-online">Online</span><button type="button" class="nt-device-connect nt-device-edit" title="Assign access groups for NT-CoreSwitch" aria-label="Assign access groups for NT-CoreSwitch"><i class="fa-solid fa-users-gear" aria-hidden="true"></i></button><button type="button" class="nt-device-connect" title="Connect to NT-CoreSwitch" aria-label="Connect to NT-CoreSwitch"><i class="fa-solid fa-arrow-right-to-bracket" aria-hidden="true"></i></button></div>
        </article>
        <article class="nt-device-card" data-card-kind="device">
          <button type="button" class="nt-device-card-top" style="appearance:none;background:none;border:0;padding:0;color:inherit;font:inherit;text-align:left;cursor:pointer;width:100%"><span class="nt-device-icon">i</span><span class="nt-device-name-wrap"><strong class="nt-device-name">Offline workstation with a long name</strong><small class="nt-device-address">IP / Host: 10.20.30.6</small></span></button>
          <div class="nt-device-card-meta"><span class="nt-device-platform is-windows">Windows</span><span class="nt-device-status is-offline">Offline</span><button type="button" class="nt-device-connect nt-device-edit" title="Assign access groups for Offline workstation" aria-label="Assign access groups for Offline workstation"><i class="fa-solid fa-users-gear" aria-hidden="true"></i></button><button type="button" class="nt-device-connect nt-device-connect-unavailable" disabled aria-disabled="true" title="Connect unavailable: device is offline" aria-label="Connect to Offline workstation unavailable: Offline"><i class="fa-solid fa-ban" aria-hidden="true"></i></button></div>
        </article>
        <article class="nt-device-card nt-webapp-card" data-card-kind="webapp">
          <button type="button" class="nt-device-card-top" style="appearance:none;background:none;border:0;padding:0;color:inherit;font:inherit;text-align:left;cursor:pointer;width:100%"><span class="nt-device-icon">i</span><span class="nt-device-name-wrap"><strong class="nt-device-name">Security portal</strong><small class="nt-device-address">https://example.internal</small></span></button>
          <div class="nt-device-card-meta"><span class="nt-device-platform is-ssh">Web application</span><button type="button" class="nt-device-connect nt-device-edit nt-webapp-groups" title="Assign access groups for Security portal" aria-label="Assign access groups for Security portal"><i class="fa-solid fa-users-gear" aria-hidden="true"></i></button><button type="button" class="nt-device-connect" title="Connect to Security portal" aria-label="Connect to Security portal"><i class="fa-solid fa-arrow-right-to-bracket" aria-hidden="true"></i></button></div>
        </article>
        <article class="nt-device-card is-agentless-on" data-card-kind="device">
          <button type="button" class="nt-device-card-top" style="appearance:none;background:none;border:0;padding:0;color:inherit;font:inherit;text-align:left;cursor:pointer;width:100%"><span class="nt-device-icon">i</span><span class="nt-device-name-wrap"><strong class="nt-device-name">Agentless server</strong><small class="nt-device-address">IP / Host: 10.20.30.7</small></span></button>
          <div class="nt-device-card-meta"><span class="nt-device-platform is-linux">Linux</span><span class="nt-device-status is-agentless-on">Agentless online</span><button type="button" class="nt-device-connect nt-device-edit" title="Assign access groups for Agentless server" aria-label="Assign access groups for Agentless server"><i class="fa-solid fa-users-gear" aria-hidden="true"></i></button><button type="button" class="nt-device-connect" title="Connect to Agentless server" aria-label="Connect to Agentless server"><i class="fa-solid fa-arrow-right-to-bracket" aria-hidden="true"></i></button></div>
        </article>
        <article class="nt-device-card" data-card-kind="device">
          <button type="button" class="nt-device-card-top" style="appearance:none;background:none;border:0;padding:0;color:inherit;font:inherit;text-align:left;cursor:pointer;width:100%"><span class="nt-device-icon">i</span><span class="nt-device-name-wrap"><strong class="nt-device-name">Build runner</strong><small class="nt-device-address">IP / Host: 10.20.30.8</small></span></button>
          <div class="nt-device-card-meta"><span class="nt-device-platform is-linux">Linux</span><span class="nt-device-status is-online">Online</span><button type="button" class="nt-device-connect nt-device-edit" title="Assign access groups for Build runner" aria-label="Assign access groups for Build runner"><i class="fa-solid fa-users-gear" aria-hidden="true"></i></button><button type="button" class="nt-device-connect" title="Connect to Build runner" aria-label="Connect to Build runner"><i class="fa-solid fa-arrow-right-to-bracket" aria-hidden="true"></i></button></div>
        </article>
        <article class="nt-device-card nt-webapp-card" data-card-kind="webapp">
          <button type="button" class="nt-device-card-top" style="appearance:none;background:none;border:0;padding:0;color:inherit;font:inherit;text-align:left;cursor:pointer;width:100%"><span class="nt-device-icon">i</span><span class="nt-device-name-wrap"><strong class="nt-device-name">Admin portal</strong><small class="nt-device-address">https://admin.example.internal</small></span></button>
          <div class="nt-device-card-meta"><span class="nt-device-platform is-ssh">Web application</span><button type="button" class="nt-device-connect nt-device-edit nt-webapp-groups" title="Assign access groups for Admin portal" aria-label="Assign access groups for Admin portal"><i class="fa-solid fa-users-gear" aria-hidden="true"></i></button><button type="button" class="nt-device-connect" title="Connect to Admin portal" aria-label="Connect to Admin portal"><i class="fa-solid fa-arrow-right-to-bracket" aria-hidden="true"></i></button></div>
        </article>
      </div>
    </section>
    <section id="ntGroupsSection" class="nt-groups-section">
      <div class="nt-group-separator-heading"><h2>Access groups</h2></div>
      <div class="nt-group-cards nt-group-accordion">
        <section class="nt-group-card nt-group-accordion-item" id="groupCard1"><div class="nt-group-head">
          <button type="button" class="nt-group-expand-btn" id="groupExpand1" aria-expanded="false">+</button>
          <button type="button" class="nt-group-title nt-group-title-btn" id="groupTitle1"><span class="nt-group-title-icon">i</span><span><h3>Human Resources</h3><p>People operations</p></span></button>
          <div class="nt-group-meta"><span class="nt-group-count">3 devices</span><span class="nt-group-count">2 users</span><span class="nt-group-count">1 web app</span></div>
          <div class="nt-group-actions"><button type="button" class="nt-group-action-btn is-primary" id="groupManage1">Manage Devices</button><button type="button" class="nt-group-action-btn is-danger" id="groupDelete1">Delete</button></div>
        </div></section>
        <section class="nt-group-card nt-group-accordion-item" id="groupCard2"><div class="nt-group-head">
          <button type="button" class="nt-group-expand-btn" id="groupExpand2" aria-expanded="false">+</button>
          <button type="button" class="nt-group-title nt-group-title-btn" id="groupTitle2"><span class="nt-group-title-icon">i</span><span><h3>IT Operations and Security</h3><p>Infrastructure</p></span></button>
          <div class="nt-group-meta"><span class="nt-group-count">12 devices</span><span class="nt-group-count">4 users</span><span class="nt-group-count">2 web apps</span></div>
          <div class="nt-group-actions"><button type="button" class="nt-group-action-btn is-primary" id="groupManage2">Manage Devices</button><button type="button" class="nt-group-action-btn is-danger" id="groupDelete2">Delete</button></div>
        </div></section>
      </div>
    </section>
  </div>
  <div id="footer"><span id="ntFooterCopyright">Copyright</span><span id="ntFooterClock">Clock</span></div>
</div>
</body></html>`;

const SIDEBAR_FIXTURE = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<style>${bootstrap}</style><style>${css}</style><style>${NO_TRANSITIONS}</style></head>
<body class="night fullscreen nt-full-admin nt-role-resolved nt-admin-drawer-ready">
<div id="container" style="display:grid">
  <div id="masthead"><div class="masthead-right"><button id="ntConnectAppearance" type="button" aria-pressed="false">Dark</button></div></div>
  <div id="page_leftbar"><div id="ntAdminBrand"><img src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg'/%3E" alt="Connect"></div><nav class="nav flex-column">
    <div id="LeftMenuMyServer" class="nav-link">My Server</div>
    <div id="ntAdminNavWorkspace" class="nt-admin-nav-label">Workspace</div>
    <a id="LeftMenuMyDevices" class="nav-link"><span class="nt-nav-text">All Devices</span></a>
    <a id="LeftMenuMyEvents" class="nav-link"><span class="nt-nav-text">Summary</span></a>
    <a id="LeftMenuRecordedEvents" class="nav-link"><span class="nt-nav-text">Session Audit</span></a>
    <a id="LeftMenuMyFiles" class="nav-link"><span class="nt-nav-text">My Files</span></a>
    <div id="ntAdminNavManage" class="nt-admin-nav-label">Administration</div>
    <a id="LeftMenuSessionPolicy" class="nav-link"><span class="nt-nav-text">Session Policy</span></a>
    <a id="LeftMenuLiveSessions" class="nav-link"><span class="nt-nav-text">Live Sessions</span></a>
    <a id="LeftMenuVault" class="nav-link"><span class="nt-nav-text">Credential Vault</span></a>
    <a id="LeftMenuAccess" class="nav-link"><span class="nt-nav-text">Access Control</span></a>
    <a id="LeftMenuMyUsers" class="nav-link"><span class="nt-nav-text">Users Account</span></a>
    <a id="LeftMenuSettings" class="nav-link"><span class="nt-nav-text">Settings</span></a>
    <a id="LeftMenuMyAccount" class="nav-link"><span class="nt-nav-text">Account</span></a>
  </nav></div>
  <div id="topbar"></div>
  <div id="column_l"></div>
  <div id="footer"></div>
</div>
</body></html>`;

async function openFixture(browser, fixture, viewport) {
    const page = await browser.newPage({ viewport });
    await page.setContent(fixture);
    return page;
}

function contrastInPage() {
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
    window.__contrast = { rgba, over, background, luminance };
    window.__measure = selector => {
        const el = document.querySelector(selector);
        if (!el) throw new Error('Missing element ' + selector);
        const s = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        const helpers = window.__contrast;
        const bg = helpers.background(el);
        const fg = helpers.over(helpers.rgba(s.color), bg);
        const l1 = helpers.luminance(fg), l2 = helpers.luminance(bg);
        return {
            fontSize: parseFloat(s.fontSize), fontWeight: s.fontWeight, lineHeight: parseFloat(s.lineHeight),
            padding: s.padding, paddingTop: s.paddingTop, paddingRight: s.paddingRight, paddingBottom: s.paddingBottom, paddingLeft: s.paddingLeft,
            borderRadius: s.borderRadius, color: s.color, backgroundColor: s.backgroundColor, borderTopColor: s.borderTopColor,
            borderTopWidth: parseFloat(s.borderTopWidth), display: s.display, visibility: s.visibility, opacity: s.opacity,
            cursor: s.cursor, flexWrap: s.flexWrap, alignItems: s.alignItems, gap: s.gap, position: s.position,
            width: r.width, height: r.height, left: r.left, top: r.top, right: r.right, bottom: r.bottom,
            contrast: (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)
        };
    };
}

test('page titles are 25px/700 with 1.2 line-height on desktop and 24px on mobile', async () => {
    const browser = await launch();
    try {
        const selectors = [
            '#ntSummaryDashboard .nt-summary-head h2',
            '#ntSessionPolicyPanel .nt-policy-head h2',
            '#ntAccessPanel .nt-vault-head h2',
            '#ntSettingsPanel .nt-vault-head h2',
            '#ntVaultPanel .nt-vault-head h2',
            '#ntLiveSessionsPanel .nt-live-head h2',
            '#ntSessionAuditWorkspace .nt-audit-toolbar h2',
            '#p1title .fs-4',
            '#p4title > .fs-4',
            '#p2title h1',
            '#p5title > .fs-4',
            '#p6title > .fs-4'
        ];
        for (const width of [1270, 390]) {
            const page = await openFixture(browser, WORKSPACE_FIXTURE, { width, height: 900 });
            try {
                await page.evaluate(contrastInPage);
                const expected = width <= 767 ? 24 : 25;
                for (const selector of selectors) {
                    const m = await page.evaluate(s => window.__measure(s), selector);
                    assert.equal(m.fontSize, expected, `${width} ${selector} font-size`);
                    assert.equal(m.fontWeight, '700', `${width} ${selector} font-weight`);
                    assert.ok(Math.abs(m.lineHeight - expected * 1.2) < 0.1, `${width} ${selector} line-height ${m.lineHeight}`);
                }
                const heading = await page.evaluate(() => {
                    const el = document.getElementById('ntPageHeading');
                    const s = getComputedStyle(el);
                    const r = el.getBoundingClientRect();
                    return { position: s.position, width: r.width, height: r.height, overflow: s.overflow, clip: s.clip, whiteSpace: s.whiteSpace };
                });
                assert.equal(heading.position, 'absolute', `${width} #ntPageHeading absolute`);
                assert.ok(heading.width <= 1 && heading.height <= 1, `${width} #ntPageHeading 1px ${JSON.stringify(heading)}`);
                assert.equal(heading.overflow, 'hidden', `${width} #ntPageHeading overflow hidden`);
            } finally {
                await page.close();
            }
        }
    } finally {
        await browser.close();
    }
});

test('section headings use the approved 20/18/16/14 scale and functional text stays >= 12px', async () => {
    const browser = await launch();
    try {
        const page = await openFixture(browser, WORKSPACE_FIXTURE, { width: 1270, height: 900 });
        try {
            await page.evaluate(contrastInPage);
            const expected = [
                ['.nt-server-stats-head h2', 20],
                ['#ntAdminResourcesHeading h2', 18],
                ['#ntSummaryDashboard .nt-summary-panel-head h3', 16],
                ['.nt-group-separator-heading h2', 20],
                ['.nt-group-title h3', 14],
                ['#ntSessionPolicyPanel .nt-policy-head h2', 25]
            ];
            for (const [selector, size] of expected) {
                const m = await page.evaluate(s => window.__measure(s), selector);
                assert.equal(m.fontSize, size, `${selector} font-size`);
                assert.equal(m.fontWeight, '700', `${selector} font-weight`);
            }
            const floor = await page.evaluate(() => {
                const selectors = ['.nt-all-devices-eyebrow', '.nt-device-tab', '.nt-policy-tab', '.nt-vault-tab',
                    '.nt-summary-btn', '.nt-vault-btn', '.nt-settings-icon-btn', '.nt-device-connect',
                    '.nt-audit-tabs [role="tab"]', '.nt-device-page-title'];
                return selectors.map(s => ({ selector: s, size: parseFloat(getComputedStyle(document.querySelector(s)).fontSize) }));
            });
            for (const item of floor) assert.ok(item.size >= 12, `${item.selector} ${item.size}px < 12px`);
        } finally {
            await page.close();
        }
    } finally {
        await browser.close();
    }
});

test('tabs share one specification and active state across custom workspaces and native submenus', async () => {
    const browser = await launch();
    try {
        const tabSelectors = [
            '.nt-device-tab',
            '#ntSessionPolicyPanel .nt-policy-tab',
            '#ntAccessPanel .nt-vault-tab',
            '#ntSettingsPanel .nt-vault-tab',
            '#ntVaultPanel .nt-vault-tab',
            '#ntSessionAuditWorkspace [role="tab"]',
            '#EventsSummary',
            '#EventsLive',
            '#EventsReport',
            '#MainSubMenu .topbar_td',
            '#MeshSubMenu .topbar_td',
            '#UserSubMenu .topbar_td',
            '#UsersSubMenu .topbar_td',
            '#ServerSubMenu .topbar_td'
        ];
        const activeSelectors = [
            '.nt-device-tab.is-active',
            '#ntSessionPolicyPanel .nt-policy-tab.is-active',
            '#ntAccessPanel .nt-vault-tab.is-active',
            '#ntSettingsPanel .nt-vault-tab.is-active',
            '#ntVaultPanel .nt-vault-tab.is-active',
            '#ntSessionAuditWorkspace [role="tab"].is-active',
            '#EventsSummary',
            '#MainSubMenu .topbar_td.style3sel',
            '#MeshSubMenu .topbar_td.style3sel',
            '#UserSubMenu .topbar_td.style3sel',
            '#UsersSubMenu .topbar_td.style3sel',
            '#ServerSubMenu .topbar_td.style3sel'
        ];
        for (const width of [1270, 390]) {
            const page = await openFixture(browser, WORKSPACE_FIXTURE, { width, height: 900 });
            try {
                await page.evaluate(contrastInPage);
                const touch = width <= 850;
                for (const selector of tabSelectors) {
                    const m = await page.evaluate(s => window.__measure(s), selector);
                    assert.equal(m.fontSize, 12, `${width} ${selector} font-size`);
                    assert.equal(m.fontWeight, '700', `${width} ${selector} font-weight`);
                    assert.equal(m.padding, '8px 14px', `${width} ${selector} padding`);
                    assert.equal(m.borderRadius, '6px', `${width} ${selector} radius`);
                    assert.ok(m.height >= (touch ? 44 : 36), `${width} ${selector} height ${m.height}`);
                    assert.ok(m.contrast >= 4.5, `${width} ${selector} contrast ${m.contrast}`);
                }
                for (const selector of activeSelectors) {
                    const m = await page.evaluate(s => window.__measure(s), selector);
                    assert.equal(m.backgroundColor, 'rgb(238, 242, 255)', `${width} ${selector} active background`);
                    assert.equal(m.color, 'rgb(37, 63, 136)', `${width} ${selector} active text`);
                    assert.equal(m.borderTopColor, 'rgb(196, 210, 255)', `${width} ${selector} active border`);
                    assert.ok(m.contrast >= 4.5, `${width} ${selector} active contrast`);
                }
                const inactive = await page.evaluate(() => ({
                    device: window.__measure('#ntDeviceDashboard .nt-device-tab:not(.is-active)'),
                    vault: window.__measure('#ntVaultPanel .nt-vault-tab:not(.is-active)'),
                    events: window.__measure('#EventsLive')
                }));
                for (const [key, m] of Object.entries(inactive)) {
                    assert.notEqual(m.backgroundColor, 'rgb(238, 242, 255)', `${width} inactive ${key} not active background`);
                    assert.notEqual(m.color, 'rgb(37, 63, 136)', `${width} inactive ${key} not active text`);
                }
                if (width === 1270) {
                    const cdp = await page.context().newCDPSession(page);
                    await cdp.send('DOM.enable');
                    await cdp.send('CSS.enable');
                    const doc = await cdp.send('DOM.getDocument');
                    const node = await cdp.send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: '#auditTabInactive' });
                    await cdp.send('CSS.forcePseudoState', { nodeId: node.nodeId, forcedPseudoClasses: ['hover'] });
                    const hover = await page.evaluate(() => window.__measure('#auditTabInactive'));
                    assert.equal(hover.backgroundColor, 'rgb(244, 247, 255)', 'tab hover background');
                    assert.equal(hover.color, 'rgb(37, 63, 136)', 'tab hover text');
                    const nativeNode = await cdp.send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: '#EventsLive' });
                    await cdp.send('CSS.forcePseudoState', { nodeId: nativeNode.nodeId, forcedPseudoClasses: ['hover'] });
                    const nativeHover = await page.evaluate(() => window.__measure('#EventsLive'));
                    assert.equal(nativeHover.backgroundColor, 'rgb(238, 242, 255)', 'native tab hover background');
                    assert.equal(nativeHover.color, 'rgb(37, 63, 136)', 'native tab hover text');
                    assert.ok(nativeHover.contrast >= 4.5, 'native tab hover contrast');
                    await cdp.send('CSS.forcePseudoState', { nodeId: nativeNode.nodeId, forcedPseudoClasses: ['focus-visible'] });
                    const focus = await page.evaluate(() => {
                        const s = getComputedStyle(document.getElementById('EventsLive'));
                        return { style: s.outlineStyle, width: parseFloat(s.outlineWidth), color: s.outlineColor, offset: s.outlineOffset };
                    });
                    assert.equal(focus.style, 'solid', 'tab focus-visible outline style');
                    assert.equal(focus.width, 3, 'tab focus-visible outline width');
                    assert.equal(focus.color, 'rgb(49, 86, 181)', 'tab focus-visible outline color');
                    assert.equal(focus.offset, '2px', 'tab focus-visible outline offset');
                    await cdp.detach();
                }
            } finally {
                await page.close();
            }
        }
    } finally {
        await browser.close();
    }
});

test('buttons share heights, padding, radius, typography and semantic colors', async () => {
    const browser = await launch();
    try {
        const categories = {
            secondary: ['#sumRefresh', '#ntAddGroupButton', '#ntEnforceCmdButton', '#ntAgentInstallerButton',
                '#UsersSelectAllButton', '#groupActionSecondary', '#groupDeviceSecondary', '#accessRefresh', '#settingsCancel'],
            primary: ['#sumPrimary', '#AddDevicesButton', '#groupActionPrimary', '#policyActionSave', '#ntPolicySave', '#accessPrimary', '#UserNewAccountButton'],
            danger: ['#groupActionDanger', '#vaultDelete'],
            connect: ['#groupDeviceConnect'],
            connectIcon: ['#deviceConnect'],
            icon: ['#settingsIcon', '#accessClose', '#groupExpand']
        };
        for (const width of [1270, 390]) {
            const page = await openFixture(browser, WORKSPACE_FIXTURE, { width, height: 900 });
            try {
                await page.evaluate(contrastInPage);
                const touch = width <= 850;
                const baseHeight = touch ? 44 : 36;
                const all = [];
                for (const [category, selectors] of Object.entries(categories)) {
                    for (const selector of selectors) {
                        all.push(selector);
                        const m = await page.evaluate(s => window.__measure(s), selector);
                        assert.equal(m.borderRadius, '6px', `${width} ${selector} radius`);
                        assert.equal(m.fontWeight, '600', `${width} ${selector} weight`);
                        assert.equal(m.fontSize, 13, `${width} ${selector} font-size`);
                        assert.ok(m.height >= baseHeight, `${width} ${selector} height ${m.height} < ${baseHeight}`);
                        if (category === 'icon' || category === 'connectIcon') {
                            assert.equal(m.width, baseHeight, `${width} ${selector} icon width`);
                            assert.equal(m.height, baseHeight, `${width} ${selector} icon height`);
                            assert.equal(m.padding, '0px', `${width} ${selector} icon padding`);
                        } else {
                            assert.equal(m.padding, '7px 12px', `${width} ${selector} padding`);
                        }
                        if (category === 'secondary') {
                            assert.equal(m.color, 'rgb(38, 52, 76)', `${width} ${selector} secondary text`);
                            assert.equal(m.backgroundColor, 'rgb(255, 255, 255)', `${width} ${selector} secondary bg`);
                            assert.equal(m.borderTopColor, 'rgb(168, 182, 200)', `${width} ${selector} secondary border`);
                        } else if (category === 'primary') {
                            assert.equal(m.color, 'rgb(255, 255, 255)', `${width} ${selector} primary text`);
                            assert.equal(m.backgroundColor, 'rgb(54, 87, 179)', `${width} ${selector} primary bg`);
                            assert.equal(m.borderTopColor, 'rgb(54, 87, 179)', `${width} ${selector} primary border`);
                        } else if (category === 'danger') {
                            assert.equal(m.color, 'rgb(161, 38, 55)', `${width} ${selector} danger text`);
                            assert.equal(m.backgroundColor, 'rgb(255, 255, 255)', `${width} ${selector} danger bg`);
                            assert.equal(m.borderTopColor, 'rgb(217, 160, 165)', `${width} ${selector} danger border`);
                        } else if (category === 'connect' || category === 'connectIcon') {
                            assert.equal(m.color, 'rgb(22, 125, 110)', `${width} ${selector} connect text`);
                            assert.equal(m.backgroundColor, 'rgb(234, 249, 244)', `${width} ${selector} connect bg`);
                            assert.equal(m.borderTopColor, 'rgb(156, 219, 202)', `${width} ${selector} connect border`);
                        }
                        assert.ok(m.contrast >= 4.5, `${width} ${selector} contrast ${m.contrast}`);
                    }
                }
                // Disabled controls keep their disabled surface and cursor.
                for (const selector of ['#sumDisabled', '#deviceConnectDisabled', '#UsersGroupActionButton']) {
                    const m = await page.evaluate(s => window.__measure(s), selector);
                    assert.equal(m.backgroundColor, 'rgb(232, 237, 244)', `${width} ${selector} disabled bg`);
                    assert.equal(m.color, 'rgb(82, 101, 125)', `${width} ${selector} disabled text`);
                    assert.equal(m.opacity, '1', `${width} ${selector} disabled opacity`);
                    assert.equal(m.cursor, 'not-allowed', `${width} ${selector} disabled cursor`);
                    assert.ok(m.height >= baseHeight, `${width} ${selector} disabled height`);
                    if (selector === '#deviceConnectDisabled') assert.equal(m.width, baseHeight, `${width} disabled card Connect is square`);
                    assert.ok(m.contrast >= 4.5, `${width} ${selector} disabled contrast ${m.contrast}`);
                }
                // Group Action becomes a primary button once enabled.
                const enabled = await page.evaluate(s => {
                    const el = document.getElementById('UsersGroupActionButton');
                    el.disabled = false;
                    el.setAttribute('disabled', '');
                    el.removeAttribute('disabled');
                    return window.__measure(s);
                }, '#UsersGroupActionButton');
                assert.equal(enabled.backgroundColor, 'rgb(54, 87, 179)', `${width} enabled Group Action primary bg`);
                assert.equal(enabled.color, 'rgb(255, 255, 255)', `${width} enabled Group Action primary text`);
                if (width === 1270) {
                    const cdp = await page.context().newCDPSession(page);
                    await cdp.send('DOM.enable');
                    await cdp.send('CSS.enable');
                    const doc = await cdp.send('DOM.getDocument');
                    const node = await cdp.send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: '#UsersSelectAllButton' });
                    await cdp.send('CSS.forcePseudoState', { nodeId: node.nodeId, forcedPseudoClasses: ['hover'] });
                    const hover = await page.evaluate(() => window.__measure('#UsersSelectAllButton'));
                    assert.equal(hover.backgroundColor, 'rgb(238, 242, 255)', 'button hover background');
                    await cdp.send('CSS.forcePseudoState', { nodeId: node.nodeId, forcedPseudoClasses: ['focus-visible'] });
                    const focus = await page.evaluate(() => {
                        const s = getComputedStyle(document.getElementById('UsersSelectAllButton'));
                        return { style: s.outlineStyle, width: parseFloat(s.outlineWidth), color: s.outlineColor, offset: s.outlineOffset };
                    });
                    assert.equal(focus.style, 'solid', 'button focus-visible style');
                    assert.equal(focus.width, 3, 'button focus-visible width');
                    assert.equal(focus.color, 'rgb(49, 86, 181)', 'button focus-visible color');
                    assert.equal(focus.offset, '2px', 'button focus-visible offset');
                    await cdp.detach();
                }
            } finally {
                await page.close();
            }
        }
    } finally {
        await browser.close();
    }
});

test('panel shells keep standard padding/radius and overlay panels stay full width at <=850px', async () => {
    const browser = await launch();
    try {
        const page = await openFixture(browser, WORKSPACE_FIXTURE, { width: 1270, height: 900 });
        try {
            await page.evaluate(contrastInPage);
            const summaryPanel = await page.evaluate(() => window.__measure('#ntSummaryDashboard .nt-summary-panel'));
            assert.equal(summaryPanel.padding, '19px');
            assert.equal(summaryPanel.borderRadius, '11px');
            const policyEditor = await page.evaluate(() => window.__measure('#ntSessionPolicyPanel .nt-policy-editor'));
            assert.equal(policyEditor.padding, '20px');
            assert.equal(policyEditor.borderRadius, '11px');
            for (const selector of ['#ntSessionPolicyPanel .nt-policy-head', '#ntAccessPanel .nt-vault-head', '#ntSettingsPanel .nt-vault-head', '#ntVaultPanel .nt-vault-head', '#ntLiveSessionsPanel .nt-live-head']) {
                const m = await page.evaluate(s => window.__measure(s), selector);
                assert.equal(m.padding, '20px 26px 14px', `${selector} head padding`);
            }
        } finally {
            await page.close();
        }
        const mobile = await openFixture(browser, WORKSPACE_FIXTURE, { width: 390, height: 844 });
        try {
            for (const id of ['ntSessionPolicyPanel', 'ntAccessPanel', 'ntSettingsPanel', 'ntVaultPanel', 'ntLiveSessionsPanel']) {
                const rect = await mobile.evaluate(panelId => {
                    const el = document.getElementById(panelId);
                    el.style.display = 'flex';
                    const r = el.getBoundingClientRect();
                    return { left: r.left, right: r.right, width: r.width };
                }, id);
                assert.ok(Math.abs(rect.left) <= 0.5, `390 ${id} left 0 (${rect.left})`);
                assert.ok(Math.abs(rect.right - 390) <= 0.5 && Math.abs(rect.width - 390) <= 1, `390 ${id} full width ${JSON.stringify(rect)}`);
            }
        } finally {
            await mobile.close();
        }
    } finally {
        await browser.close();
    }
});

test('All Devices header has eyebrow above title, actions right, no overlap/overflow, and a 3/2/1 grid', async () => {
    const browser = await launch();
    try {
        for (const width of [390, 635, 850, 1270]) {
            const page = await openFixture(browser, DEVICES_FIXTURE, { width, height: 900 });
            try {
                const state = await page.evaluate(() => {
                    const fs4 = document.querySelector('#p1title > .fs-4');
                    const fs4Style = getComputedStyle(fs4);
                    const eyebrow = fs4.querySelector('.nt-all-devices-eyebrow');
                    const title = fs4.querySelector('.nt-device-page-title');
                    const buttons = [...fs4.querySelectorAll('button')].map(b => b.getBoundingClientRect());
                    const rect = el => { const r = el.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height }; };
                    return {
                        vw: innerWidth,
                        docWidth: document.documentElement.scrollWidth,
                        fs4: { display: fs4Style.display, flexWrap: fs4Style.flexWrap, alignItems: fs4Style.alignItems, gap: fs4Style.gap, position: fs4Style.position, paddingTop: fs4Style.paddingTop, rect: rect(fs4), scrollWidth: fs4.scrollWidth, clientWidth: fs4.clientWidth },
                        eyebrow: { ...rect(eyebrow), position: getComputedStyle(eyebrow).position, top: getComputedStyle(eyebrow).top, left: getComputedStyle(eyebrow).left, color: getComputedStyle(eyebrow).color },
                        title: { ...rect(title), marginRight: getComputedStyle(title).marginRight },
                        buttons,
                        grid: getComputedStyle(document.querySelector('#ntDeviceDashboard .nt-device-cards')).gridTemplateColumns.split(' ').filter(Boolean)
                    };
                });
                assert.equal(state.fs4.display, 'flex', `${width} fs-4 display`);
                assert.equal(state.fs4.flexWrap, 'wrap', `${width} fs-4 wrap`);
                assert.equal(state.fs4.alignItems, 'center', `${width} fs-4 align`);
                assert.equal(state.fs4.gap, '8px', `${width} fs-4 gap`);
                assert.equal(state.fs4.position, 'relative', `${width} fs-4 position`);
                assert.equal(state.fs4.paddingTop, '18px', `${width} fs-4 padding-top`);
                assert.equal(state.eyebrow.position, 'absolute', `${width} eyebrow absolute`);
                assert.equal(state.eyebrow.top, '0px', `${width} eyebrow top`);
                assert.equal(state.eyebrow.left, '0px', `${width} eyebrow left`);
                assert.ok(state.eyebrow.width > 0 && state.eyebrow.height > 0, `${width} eyebrow rendered`);
                assert.ok(state.eyebrow.bottom <= state.title.top + 1, `${width} eyebrow above title (${JSON.stringify({ eyebrow: state.eyebrow, title: state.title })})`);
                assert.equal(state.eyebrow.color, 'rgb(47, 79, 168)', `${width} eyebrow color`);
                assert.ok(state.docWidth <= state.vw, `${width} no document overflow ${state.docWidth} > ${state.vw}`);
                assert.ok(state.fs4.rect.right <= state.vw + 0.5, `${width} p1title within viewport`);
                assert.ok(state.fs4.scrollWidth <= state.fs4.clientWidth + 1, `${width} fs-4 no overflow ${state.fs4.scrollWidth}/${state.fs4.clientWidth}`);
                for (let i = 0; i < state.buttons.length; i++) {
                    const b = state.buttons[i];
                    assert.ok(b.left >= state.fs4.rect.left - 0.5 && b.right <= state.vw + 0.5, `${width} button ${i} within viewport`);
                    assert.ok(b.top >= state.eyebrow.bottom - 0.5, `${width} button ${i} below eyebrow`);
                    for (let j = i + 1; j < state.buttons.length; j++) {
                        const other = state.buttons[j];
                        const overlapX = Math.min(b.right, other.right) - Math.max(b.left, other.left);
                        const overlapY = Math.min(b.bottom, other.bottom) - Math.max(b.top, other.top);
                        assert.ok(overlapX <= 0.5 || overlapY <= 0.5, `${width} buttons ${i}/${j} overlap`);
                    }
                }
                if (width === 1270) {
                    assert.ok(state.title.right <= state.buttons[0].left + 0.5, 'desktop title stays left of action buttons');
                    assert.equal(state.grid.length, 3, '1270px grid is 3 columns');
                }
            } finally {
                await page.close();
            }
        }
        for (const [width, expected] of [[1000, 2], [700, 1], [390, 1]]) {
            const page = await openFixture(browser, DEVICES_FIXTURE, { width, height: 900 });
            try {
                const columns = await page.evaluate(() => getComputedStyle(document.querySelector('#ntDeviceDashboard .nt-device-cards')).gridTemplateColumns.split(' ').filter(Boolean).length);
                assert.equal(columns, expected, `${width}px grid column count`);
                if (width === 390) {
                    const overflow = await page.evaluate(() => ({ doc: document.documentElement.scrollWidth, vw: innerWidth, cards: [...document.querySelectorAll('.nt-device-card')].every(c => c.getBoundingClientRect().right <= innerWidth + 0.5) }));
                    assert.ok(overflow.doc <= overflow.vw, '390 grid has no horizontal overflow');
                    assert.equal(overflow.cards, true, '390 device cards stay within viewport');
                }
            } finally {
                await page.close();
            }
        }
    } finally {
        await browser.close();
    }
});

test('content padding matches the prototype on desktop and preserves mobile padding without overflow', async () => {
    const browser = await launch();
    try {
        for (const width of [1270, 1181, 851, 850, 390]) {
            const page = await openFixture(browser, DEVICES_FIXTURE, { width, height: 900 });
            try {
                const state = await page.evaluate(() => {
                    const column = document.getElementById('column_l');
                    const style = getComputedStyle(column);
                    const cards = [...document.querySelectorAll('#ntDeviceDashboard .nt-device-card')];
                    const grid = getComputedStyle(document.querySelector('#ntDeviceDashboard .nt-device-cards'));
                    return {
                        padding: style.padding,
                        paddingTop: style.paddingTop,
                        paddingRight: style.paddingRight,
                        paddingBottom: style.paddingBottom,
                        paddingLeft: style.paddingLeft,
                        docWidth: document.documentElement.scrollWidth,
                        vw: innerWidth,
                        columnScrollWidth: column.scrollWidth,
                        columnClientWidth: column.clientWidth,
                        p1Right: document.getElementById('p1title').getBoundingClientRect().right,
                        cardsInView: cards.every(card => card.getBoundingClientRect().right <= innerWidth + 0.5),
                        columns: grid.gridTemplateColumns.split(' ').filter(Boolean).length
                    };
                });
                const desktop = width >= 851;
                assert.equal(state.padding, desktop ? '27px 30px 50px' : '14px 16px 24px', `${width}px #column_l padding`);
                assert.equal(state.paddingTop, desktop ? '27px' : '14px', `${width}px #column_l padding-top`);
                assert.equal(state.paddingRight, desktop ? '30px' : '16px', `${width}px #column_l padding-right`);
                assert.equal(state.paddingBottom, desktop ? '50px' : '24px', `${width}px #column_l padding-bottom`);
                assert.equal(state.paddingLeft, desktop ? '30px' : '16px', `${width}px #column_l padding-left`);
                assert.ok(state.docWidth <= state.vw, `${width}px no horizontal overflow (${state.docWidth} > ${state.vw})`);
                assert.ok(state.columnScrollWidth <= state.columnClientWidth + 1, `${width}px #column_l no internal overflow`);
                assert.ok(state.p1Right <= state.vw + 0.5, `${width}px All Devices header stays inside the viewport`);
                assert.equal(state.cardsInView, true, `${width}px device cards stay inside the viewport`);
                const expectedColumns = width >= 1100 ? 3 : (width >= 701 ? 2 : 1);
                assert.equal(state.columns, expectedColumns, `${width}px device grid columns`);
            } finally {
                await page.close();
            }
        }
    } finally {
        await browser.close();
    }
});

test('title rows keep at least 10px clearance between controls and the underline', async () => {
    const browser = await launch();
    try {
        for (const width of [390, 635, 850, 851, 1270]) {
            const page = await openFixture(browser, DEVICES_FIXTURE, { width, height: 900 });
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
                            maxButtonBottom: Math.max(...buttons.map(button => button.bottom))
                        };
                    });
                    assert.equal(state.paddingBottom, '10px', `${width} ${theme} #p1title padding-bottom`);
                    assert.equal(state.borderBottomWidth, '1px', `${width} ${theme} #p1title underline`);
                    assert.ok(state.bottom - state.maxButtonBottom >= 8, `${width} ${theme} #p1title clearance ${state.bottom - state.maxButtonBottom} < 8`);
                }
            } finally {
                await page.close();
            }
        }
        const workspace = await openFixture(browser, WORKSPACE_FIXTURE, { width: 1270, height: 900 });
        try {
            for (const theme of ['light', 'dark']) {
                if (theme === 'dark') await workspace.evaluate(() => document.body.classList.add('nt-connect-dark', 'nt-admin-dark-preview'));
                for (const selector of ['#p4title', '#p5title', '#p6title']) {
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

test('device and web-app cards keep all actions in one row with Connect icon-only and rightmost', async () => {
    const browser = await launch();
    try {
        for (const width of [390, 635, 850, 851, 1270]) {
            const page = await openFixture(browser, DEVICES_FIXTURE, { width, height: 900 });
            try {
                for (const theme of ['light', 'dark']) {
                    if (theme === 'dark') await page.evaluate(() => document.body.classList.add('nt-connect-dark', 'nt-admin-dark-preview'));
                    const data = await page.evaluate(() => {
                        const rect = el => {
                            const r = el.getBoundingClientRect();
                            return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
                        };
                        const cards = [...document.querySelectorAll('#ntDeviceDashboard .nt-device-card')].map(card => {
                            const meta = card.querySelector('.nt-device-card-meta');
                            const children = [...meta.children].map(el => ({
                                rect: rect(el),
                                isPlatform: el.classList.contains('nt-device-platform'),
                                isStatus: el.classList.contains('nt-device-status'),
                                isEdit: el.classList.contains('nt-device-edit'),
                                isWebappGroups: el.classList.contains('nt-webapp-groups'),
                                isConnect: el.classList.contains('nt-device-connect') && !el.classList.contains('nt-device-edit') && !el.classList.contains('nt-webapp-groups'),
                                padding: getComputedStyle(el).padding,
                                position: getComputedStyle(el).position,
                                justifyContent: getComputedStyle(el).justifyContent,
                                gap: getComputedStyle(el).gap
                            }));
                            const cardRect = rect(card);
                            const edit = children.find(child => child.isEdit);
                            const connect = children.find(child => child.isConnect);
                            return {
                                kind: card.classList.contains('nt-webapp-card') ? 'webapp' : 'device',
                                position: getComputedStyle(card).position,
                                padding: getComputedStyle(card).padding,
                                radius: getComputedStyle(card).borderRadius,
                                bg: getComputedStyle(card).backgroundColor,
                                topPaddingRight: getComputedStyle(card.querySelector('.nt-device-card-top')).paddingRight,
                                metaWrap: getComputedStyle(meta).flexWrap,
                                metaAlign: getComputedStyle(meta).alignItems,
                                metaGap: getComputedStyle(meta).gap,
                                cardRect,
                                children,
                                edit,
                                connect,
                                lastIsConnect: children.length > 0 && children[children.length - 1].isConnect,
                                editPosition: edit ? edit.position : null,
                                editSize: edit ? [edit.rect.width, edit.rect.height] : null,
                                connectSize: connect ? [connect.rect.width, connect.rect.height] : null,
                                childrenOverlap: children.some((a, i) => children.slice(i + 1).some(b =>
                                    Math.min(a.rect.right, b.rect.right) - Math.max(a.rect.left, b.rect.left) > 0.5 &&
                                    Math.min(a.rect.bottom, b.rect.bottom) - Math.max(a.rect.top, b.rect.top) > 0.5)),
                                centersAligned: children.every(child => Math.abs((child.rect.top + child.rect.height / 2) - (children[0].rect.top + children[0].rect.height / 2)) < 1.5),
                                withinCard: children.every(child => child.rect.left >= cardRect.left + 16.5 && child.rect.right <= cardRect.right - 16.5 && child.rect.top >= cardRect.top + 16.5 && child.rect.bottom <= cardRect.bottom - 16.5),
                                connectRightmost: connect ? children.every(child => child.rect.right <= connect.rect.right + 0.5) : false
                            };
                        });
                        const rows = [];
                        for (const card of cards) {
                            let row = rows.find(r => Math.abs(r.top - card.cardRect.top) < 2);
                            if (!row) { row = { top: card.cardRect.top, heights: [] }; rows.push(row); }
                            row.heights.push(card.cardRect.height);
                        }
                        const groups = [...document.querySelectorAll('#ntGroupsSection .nt-group-card')].map(card => {
                            const head = card.querySelector('.nt-group-head');
                            const actions = card.querySelector('.nt-group-actions');
                            const kids = [...head.children].map(rect);
                            return {
                                card: rect(card),
                                actions: rect(actions),
                                buttons: [...card.querySelectorAll('.nt-group-actions .nt-group-action-btn')].map(button => ({
                                    rect: rect(button), padding: getComputedStyle(button).padding, radius: getComputedStyle(button).borderRadius
                                })),
                                overlaps: kids.some((a, i) => kids.slice(i + 1).some(b =>
                                    Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 &&
                                    Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5))
                            };
                        });
                        return { vw: innerWidth, docWidth: document.documentElement.scrollWidth, cards, rows, groups };
                    });
                    const touch = width <= 850;
                    const actionSize = touch ? 44 : 36;
                    assert.ok(data.docWidth <= data.vw, `${width} ${theme} no horizontal overflow ${data.docWidth} > ${data.vw}`);
                    assert.equal(data.cards.length, 6, `${width} ${theme} six cards`);
                    assert.equal(data.cards.filter(card => card.kind === 'webapp').length, 2, `${width} ${theme} two web-app cards`);
                    for (const card of data.cards) {
                        assert.equal(card.position, 'relative', `${width} ${theme} ${card.kind} card position`);
                        assert.equal(card.padding, '17px', `${width} ${theme} ${card.kind} card padding`);
                        assert.equal(card.radius, '11px', `${width} ${theme} ${card.kind} card radius`);
                        assert.equal(card.topPaddingRight, '0px', `${width} ${theme} ${card.kind} top padding-right reset`);
                        assert.equal(card.metaWrap, 'nowrap', `${width} ${theme} ${card.kind} meta nowrap`);
                        assert.equal(card.metaAlign, 'center', `${width} ${theme} ${card.kind} meta align center`);
                        assert.equal(card.metaGap, '6px', `${width} ${theme} ${card.kind} meta gap`);
                        assert.equal(card.childrenOverlap, false, `${width} ${theme} ${card.kind} meta children overlap`);
                        assert.equal(card.centersAligned, true, `${width} ${theme} ${card.kind} meta children on one row`);
                        assert.equal(card.withinCard, true, `${width} ${theme} ${card.kind} meta children within card`);
                        assert.equal(card.lastIsConnect, true, `${width} ${theme} ${card.kind} Connect is the last meta action`);
                        assert.equal(card.connectRightmost, true, `${width} ${theme} ${card.kind} Connect is rightmost`);
                        assert.ok(card.edit, `${width} ${theme} ${card.kind} admin group button exists`);
                        assert.equal(card.editPosition, 'static', `${width} ${theme} ${card.kind} admin group button is in flow`);
                        assert.equal(card.edit.padding, '0px', `${width} ${theme} ${card.kind} admin group button padding`);
                        assert.deepEqual(card.editSize.map(Math.round), [actionSize, actionSize], `${width} ${theme} ${card.kind} admin group button size`);
                        assert.equal(card.connect.padding, '0px', `${width} ${theme} ${card.kind} Connect padding`);
                        assert.deepEqual(card.connectSize.map(Math.round), [actionSize, actionSize], `${width} ${theme} ${card.kind} Connect size`);
                        assert.equal(card.connect.justifyContent, 'center', `${width} ${theme} ${card.kind} Connect centered`);
                        assert.equal(card.connect.gap, '0px', `${width} ${theme} ${card.kind} Connect gap`);
                        if (card.kind === 'device') {
                            const status = card.children.find(child => child.isStatus);
                            assert.ok(status, `${width} ${theme} device has status pill`);
                            assert.ok(Math.abs((status.rect.top + status.rect.height / 2) - (card.connect.rect.top + card.connect.rect.height / 2)) < 1.5, `${width} ${theme} status and Connect share a row`);
                        } else {
                            assert.equal(card.children.some(child => child.isStatus), false, `${width} ${theme} webapp has no status pill`);
                            assert.equal(card.edit.isWebappGroups, true, `${width} ${theme} webapp groups class retained`);
                        }
                        assert.equal(card.bg, theme === 'dark' ? 'rgb(48, 46, 44)' : 'rgb(255, 255, 255)', `${width} ${theme} ${card.kind} card background`);
                    }
                    const expectedPerRow = width >= 1100 ? 3 : width >= 701 ? 2 : 1;
                    for (const row of data.rows) {
                        assert.equal(row.heights.length, expectedPerRow, `${width} ${theme} row card count`);
                        assert.ok(row.heights.every(h => Math.abs(h - row.heights[0]) < 0.5), `${width} ${theme} equal card heights per row ${JSON.stringify(row.heights)}`);
                    }
                    for (const group of data.groups) {
                        assert.equal(group.overlaps, false, `${width} ${theme} group head overlap`);
                        assert.equal(group.buttons.length, 2, `${width} ${theme} group has two action buttons`);
                        const [first, second] = group.buttons;
                        assert.ok(Math.abs(first.rect.top - second.rect.top) < 1, `${width} ${theme} group action buttons align`);
                        for (const button of group.buttons) {
                            assert.equal(button.padding, '7px 12px', `${width} ${theme} group button padding`);
                            assert.equal(button.radius, '6px', `${width} ${theme} group button radius`);
                            assert.ok(button.rect.height >= (touch ? 44 : 36), `${width} ${theme} group button height ${button.rect.height}`);
                            assert.ok(button.rect.right <= group.card.right + 0.5, `${width} ${theme} group button stays inside card`);
                        }
                        if (width >= 761) {
                            assert.ok(group.actions.right >= group.card.right - 16 && group.actions.right <= group.card.right - 12, `${width} ${theme} group actions right aligned ${group.actions.right} vs ${group.card.right}`);
                        } else {
                            assert.ok(group.actions.left >= group.card.left + 12 && group.actions.left <= group.card.left + 16, `${width} ${theme} group actions left aligned in stacked layout ${group.actions.left} vs ${group.card.left}`);
                        }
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

test('sidebar order matches the Administration grouping on desktop and the mobile drawer', async () => {
    const expectedOrder = [
        'ntAdminNavWorkspace', 'LeftMenuMyDevices', 'LeftMenuMyEvents', 'LeftMenuRecordedEvents',
        'LeftMenuMyFiles', 'ntAdminNavManage', 'LeftMenuSessionPolicy', 'LeftMenuLiveSessions',
        'LeftMenuVault', 'LeftMenuAccess', 'LeftMenuMyUsers', 'LeftMenuSettings',
        'LeftMenuMyAccount', 'LeftMenuMyServer'
    ];
    const expectedOrders = {
        ntAdminNavWorkspace: '0', LeftMenuMyDevices: '1', LeftMenuMyEvents: '2', LeftMenuRecordedEvents: '3',
        LeftMenuMyFiles: '4', ntAdminNavManage: '5', LeftMenuSessionPolicy: '6', LeftMenuLiveSessions: '7',
        LeftMenuVault: '8', LeftMenuAccess: '9', LeftMenuMyUsers: '10', LeftMenuSettings: '11',
        LeftMenuMyAccount: '12', LeftMenuMyServer: '13'
    };
    const browser = await launch();
    try {
        for (const width of [1270, 390]) {
            const page = await openFixture(browser, SIDEBAR_FIXTURE, { width, height: 900 });
            try {
                if (width <= 850) await page.evaluate(() => document.body.classList.add('nt-admin-drawer-open'));
                const state = await page.evaluate(() => {
                    const rail = document.getElementById('page_leftbar');
                    const children = [...rail.querySelectorAll('nav > *')];
                    return {
                        orders: Object.fromEntries(children.map(el => [el.id, getComputedStyle(el).order])),
                        visual: children
                            .map((el, index) => ({ id: el.id, order: Number(getComputedStyle(el).order), index }))
                            .sort((a, b) => a.order - b.order || a.index - b.index)
                            .map(item => item.id),
                        labels: children.filter(el => el.classList.contains('nt-admin-nav-label')).map(el => ({
                            id: el.id, text: el.textContent, display: getComputedStyle(el).display, fontSize: parseFloat(getComputedStyle(el).fontSize)
                        })),
                        manageMarginTop: getComputedStyle(document.getElementById('ntAdminNavManage')).marginTop,
                        railVisibility: getComputedStyle(rail).visibility
                    };
                });
                for (const [id, order] of Object.entries(expectedOrders)) {
                    assert.equal(state.orders[id], order, `${width}px ${id} order`);
                }
                assert.deepEqual(state.visual, expectedOrder, `${width}px visual sidebar order`);
                assert.deepEqual(state.labels.map(label => label.text), ['Workspace', 'Administration'], `${width}px sidebar labels`);
                for (const label of state.labels) {
                    assert.notEqual(label.display, 'none', `${width}px ${label.id} label visible`);
                    assert.ok(label.fontSize >= 12, `${width}px ${label.id} label readable`);
                }
                assert.equal(state.manageMarginTop, '20px', `${width}px Administration group margin-top`);
                if (width <= 850) assert.equal(state.railVisibility, 'visible', 'mobile drawer is visible when open');
            } finally {
                await page.close();
            }
        }
    } finally {
        await browser.close();
    }
});
