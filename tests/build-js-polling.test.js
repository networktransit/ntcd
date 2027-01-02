'use strict';
// Real Chrome test: count active intervals on All Devices and verify background-tab guards.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const js = fs.readFileSync(path.join(__dirname, '../modules/meshcentral/public/scripts/custom.js'), 'utf8');
const chrome = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

const markup = `<!doctype html><html lang="en"><head><base href="http://fixture.invalid/"></head>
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
      <div id="devListToolbarSpan">
        <div id="devListToolbar">
          <input id="SelectAllButton" type="button" value="Select All">
          <input id="SearchInput" type="text">
          <select id="DevFilterSelect"><option value="0">All</option></select>
          <select id="viewselect"><option value="1" selected>Columns</option><option value="2">List</option><option value="3">Desktops</option><option value="5">Desktops</option></select>
          <select id="sortselect"><option>Group</option></select>
        </div>
      </div>
      <div id="xdevices"></div>
    </div>
    <div id="p52"><div id="p52title"><div class="fs-4">My User Recordings</div></div><div id="p52recordings"></div></div>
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
  window.nodes = {
    'node/a': { _id: 'node/a', name: 'Alpha Host', conn: 1, rdp: true, nttype: 'windows', v: true },
    'node/b': { _id: 'node/b', name: 'Beta Host', conn: 0, rdp: true, nttype: 'windows', v: true }
  };
  window.meshserver = { send: function () {}, onMessage: function () {}, onStateChanged: function () {} };
  window.go = function (v) { window.xxcurrentView = v; };
  window.QV = function (id, visible) { var el = document.getElementById(id); if (el) el.style.display = visible ? '' : 'none'; };
</script>
</body></html>`;

async function openPage(browser) {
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
    await page.evaluate(() => {
        window.__activeIntervals = new Map();
        const originalSet = window.setInterval.bind(window);
        const originalClear = window.clearInterval.bind(window);
        let nextId = 100000;
        window.setInterval = function (fn, ms) {
            const id = originalSet(function () { return fn.apply(this, arguments); }, ms);
            window.__activeIntervals.set(id, { ms: Number(ms), src: String(fn), fn });
            return id;
        };
        window.clearInterval = function (id) {
            window.__activeIntervals.delete(id);
            return originalClear(id);
        };
    });
    await page.addScriptTag({ content: js });
    await page.waitForFunction(() => document.querySelectorAll('#ntDeviceCards .nt-device-card[data-nt-card-kind="device"]').length === 2, null, { timeout: 5000 });
    await page.waitForTimeout(400);
    return { page, errors };
}

test('All Devices registers a small consolidated set of guarded intervals instead of per-feature install loops', async () => {
    const browser = await chromium.launch(fs.existsSync(chrome) ? { executablePath: chrome, headless: true } : { headless: true });
    try {
        const { page, errors } = await openPage(browser);
        const state = await page.evaluate(() => {
            const list = Array.from(window.__activeIntervals.values()).map(item => ({ ms: item.ms }));
            return {
                count: window.__activeIntervals.size,
                delays: list.map(item => item.ms).sort((a, b) => a - b)
            };
        });
        // Baseline measured on the equivalent fixture before the change: 25 active
        // intervals (180ms-2500ms install/sync loops). Live staging reported 28 in the plan.
        assert.ok(state.count <= 5, `active interval count is reduced (got ${state.count}: ${JSON.stringify(state.delays)})`);
        assert.ok(state.count < 25, 'material reduction from the 25-interval fixture baseline');
        assert.deepEqual(state.delays, [180, 200, 1000, 1500, 10000], 'only the role gate, MFA gate, clock, dashboard refresh and Session Audit refresh remain');
        assert.deepEqual(errors, []);
        await page.close();
    } finally {
        await browser.close();
    }
});

test('hidden tabs stop interval refreshes and scheduled UI installs until the tab is visible again', async () => {
    const browser = await chromium.launch(fs.existsSync(chrome) ? { executablePath: chrome, headless: true } : { headless: true });
    try {
        const { page, errors } = await openPage(browser);
        // Let the one-shot startup install timeouts (500ms/2000ms) settle before
        // measuring interval behavior.
        await page.waitForTimeout(2200);
        assert.equal(await page.evaluate(() => document.querySelector('[data-nt-card-id="node/a"] .nt-device-name').textContent), 'Alpha Host');
        await page.evaluate(() => {
            window.__forceHidden = true;
            Object.defineProperty(document, 'hidden', { configurable: true, get: function () { return window.__forceHidden === true; } });
            window.__hiddenStart = Date.now();
        });
        assert.equal(await page.evaluate(() => document.hidden), true);

        // Invoke every registered interval callback once while hidden: every
        // callback must return without touching the UI (behavior, not source text).
        const manualHiddenState = await page.evaluate(() => {
            const before = {
                clock: document.getElementById('ntFooterClock') ? document.getElementById('ntFooterClock').textContent : '',
                card: document.querySelector('[data-nt-card-id="node/a"] .nt-device-name').textContent,
                navLabels: Array.from(document.querySelectorAll('#page_leftbar .nt-admin-nav-label')).map(el => el.textContent)
            };
            window.nodes['node/a'].name = 'Alpha Host Renamed';
            const actions = document.createElement('div');
            actions.id = 'p2AccountPassActions';
            document.body.appendChild(actions);
            Array.from(window.__activeIntervals.values()).forEach(item => { try { item.fn(); } catch (ignore) { } });
            return {
                before,
                after: {
                    clock: document.getElementById('ntFooterClock') ? document.getElementById('ntFooterClock').textContent : '',
                    card: document.querySelector('[data-nt-card-id="node/a"] .nt-device-name').textContent,
                    accountAction: !!document.getElementById('ntAccountUsernameAction')
                }
            };
        });
        assert.equal(manualHiddenState.after.clock, manualHiddenState.before.clock, 'clock callback is guarded while hidden');
        assert.equal(manualHiddenState.after.card, manualHiddenState.before.card, 'dashboard refresh callback is guarded while hidden');
        assert.equal(manualHiddenState.after.accountAction, false, 'scheduled DOM install is guarded while hidden');

        const start = await page.evaluate(() => ({
            clock: document.getElementById('ntFooterClock') ? document.getElementById('ntFooterClock').textContent : '',
            card: document.querySelector('[data-nt-card-id="node/a"] .nt-device-name').textContent
        }));
        // Queue work while hidden: node data change (dashboard refresh interval)
        // and a DOM addition (scheduler-driven account action install).
        await page.evaluate(() => {
            window.nodes['node/a'].name = 'Alpha Host Renamed';
            const actions = document.createElement('div');
            actions.id = 'p2AccountPassActions';
            document.body.appendChild(actions);
        });
        await page.waitForTimeout(1800);
        const hidden = await page.evaluate(() => ({
            clock: document.getElementById('ntFooterClock') ? document.getElementById('ntFooterClock').textContent : '',
            card: document.querySelector('[data-nt-card-id="node/a"] .nt-device-name').textContent,
            accountAction: !!document.getElementById('ntAccountUsernameAction')
        }));
        assert.equal(hidden.card, start.card, 'dashboard refresh interval does no work while hidden');
        assert.equal(hidden.clock, start.clock, 'clock interval does no work while hidden');
        assert.equal(hidden.accountAction, false, 'scheduled DOM install waits while hidden');
        assert.ok(Date.now() >= 0);

        await page.evaluate(() => {
            window.__forceHidden = false;
            document.dispatchEvent(new Event('visibilitychange'));
        });
        await page.waitForFunction(() => !!document.getElementById('ntAccountUsernameAction'), null, { timeout: 3000 });
        await page.waitForFunction(() => {
            const name = document.querySelector('[data-nt-card-id="node/a"] .nt-device-name');
            return name && name.textContent === 'Alpha Host Renamed';
        }, null, { timeout: 4000 });
        assert.deepEqual(errors, []);
        await page.close();
    } finally {
        await browser.close();
    }
});
