'use strict';
// Real Chrome test: Live Sessions empty state omits the legacy eye graphic.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const js = fs.readFileSync(path.join(__dirname, '../modules/meshcentral/public/scripts/custom.js'), 'utf8');
const css = fs.readFileSync(path.join(__dirname, '../modules/meshcentral/public/styles/custom.css'), 'utf8');
const chrome = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

const markup = `<!doctype html><html lang="en"><head><base href="http://fixture.invalid/"><style>${css}</style></head>
<body class="fullscreen">
<div id="masthead"><div class="masthead-left"></div><div class="masthead-right"></div></div>
<div id="container">
  <div id="page_leftbar"><nav class="nav flex-column">
    <a class="nav-link" id="LeftMenuMyDevices">Devices</a>
    <a class="nav-link" id="LeftMenuMyAccount">Account</a>
    <a class="nav-link" id="LeftMenuMyEvents">Events</a>
    <a class="nav-link" id="LeftMenuMyFiles">Files</a>
    <a class="nav-link" id="LeftMenuMyUsers">Users</a>
    <a class="nav-link" id="LeftMenuMyServer">Server</a>
  </nav></div>
  <div id="topbar"><table id="MainMenuSpan" style="display:none"><tr><td id="MainMenuMyDevices" class="topbar_td">My Devices</td></tr></table>
    <div id="EventsSubMenuSpan" style="display:none"><table id="EventsSubMenu"><tr><td id="EventsLive" class="topbar_td">Events</td></tr></table></div></div>
  <div id="column_l">
    <div id="p1">
      <div id="p1title"><div class="fs-4 fw-bold"><span class="nt-device-page-title">My Devices</span></div></div>
      <div id="devListToolbarSpan"><div id="devListToolbar">
        <input id="SelectAllButton" type="button" value="Select All"><input id="SearchInput" type="text">
        <select id="DevFilterSelect"><option value="0">All</option></select>
        <select id="viewselect"><option value="1" selected>Columns</option><option value="2">List</option><option value="3">Desktops</option><option value="5">Desktops</option></select>
        <select id="sortselect"><option>Group</option></select>
      </div></div>
      <div id="xdevices"></div>
    </div>
    <div id="p4"><div id="p4title"><div class="fs-4 fw-bold">Users Account</div></div></div>
    <div id="p60"></div>
  </div>
  <div id="footer"></div>
</div>
<script>
  window.userinfo = { siteadmin: 4294967295, _id: 'user//admin', name: 'admin' };
  window.features = 0x08000000;
  window.xxcurrentView = 1;
  window.meshes = {};
  window.nodes = {};
  window.meshserver = { send: function () {}, onMessage: function () {}, onStateChanged: function () {} };
  window.go = function (v) { window.xxcurrentView = v; };
  window.QV = function (id, visible) { var el = document.getElementById(id); if (el) el.style.display = visible ? '' : 'none'; };
</script>
</body></html>`;

test('Live Sessions empty state omits the legacy eye graphic and keeps its message', async () => {
    const browser = await chromium.launch(fs.existsSync(chrome) ? { executablePath: chrome, headless: true } : { headless: true });
    try {
        const page = await browser.newPage({ viewport: { width: 1270, height: 900 } });
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        page.on('console', message => { if (message.type() === 'error') errors.push('console: ' + message.text()); });
        await page.route('http://fixture.invalid/**', route => {
            const url = new URL(route.request().url());
            if (url.pathname.endsWith('/ntwebapps.ashx')) return route.fulfill({ status: 200, contentType: 'application/json', body: '{"apps":[]}' });
            if (url.pathname.endsWith('/ntgroups.ashx')) return route.fulfill({ status: 200, contentType: 'application/json', body: '{"groups":[]}' });
            return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
        });
        await page.setContent(markup);
        await page.addScriptTag({ content: js });
        await page.waitForFunction(() => document.body.classList.contains('nt-full-admin') && typeof window.ntShowLiveSessions === 'function', null, { timeout: 5000 });
        await page.evaluate(() => window.ntShowLiveSessions());
        await page.waitForFunction(() => !!document.querySelector('#ntLiveSessionsPanel .nt-live-empty strong'), null, { timeout: 5000 });
        const state = await page.evaluate(() => ({
            iconCount: document.querySelectorAll('#ntLiveSessionsPanel .nt-live-empty-icon').length,
            emptyText: document.querySelector('#ntLiveSessionsPanel .nt-live-empty').innerText.replace(/\s+/g, ' ').trim(),
            emptyTitle: document.querySelector('#ntLiveSessionsPanel .nt-live-empty strong').textContent,
            panelDisplay: getComputedStyle(document.getElementById('ntLiveSessionsPanel')).display
        }));
        assert.equal(state.iconCount, 0, 'legacy eye icon is removed from the empty state');
        assert.equal(state.emptyTitle, 'No active sessions');
        assert.match(state.emptyText, /When a user connects to a device/);
        assert.notEqual(state.panelDisplay, 'none');
        assert.deepEqual(errors, []);
        await page.close();
    } finally {
        await browser.close();
    }
});
