'use strict';
// Real Chrome test: the UI scheduler settles to zero rAF/mutations while idle.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const js = fs.readFileSync(path.join(__dirname, '../modules/meshcentral/public/scripts/custom.js'), 'utf8');
const css = fs.readFileSync(path.join(__dirname, '../modules/meshcentral/public/styles/custom.css'), 'utf8');
const chrome = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

function markup(userinfo) {
    return `<!doctype html><html lang="en"><head><base href="http://fixture.invalid/"><style>${css}</style></head>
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
    <div id="p52"><div id="p52title"><div class="fs-4">My User Recordings</div></div><div id="p52recordings"></div></div>
    <div id="p4"><div id="p4title"><div class="fs-4 fw-bold">Users Account</div></div><div id="p2AccountPassActions"></div></div>
    <div id="p60"></div>
  </div>
  <div id="footer"></div>
</div>
<script>
  window.userinfo = ${JSON.stringify(userinfo)};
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
  window.checkedNodeids = {};
  window.p1updateInfo = function () {};
  window.noteBulkSelection = function () {};
</script>
</body></html>`;
}

test('scheduler is fully idle after install for full admin and MFA userinfo', async () => {
    const browser = await chromium.launch(fs.existsSync(chrome) ? { executablePath: chrome, headless: true } : { headless: true });
    try {
        const scenarios = [
            { name: 'full admin', userinfo: { siteadmin: 4294967295, _id: 'user//admin', name: 'admin' } },
            { name: 'MFA full admin', userinfo: { siteadmin: 4294967295, _id: 'user//admin', name: 'admin', otpsecret: 1 } },
            { name: 'MFA operator', userinfo: { siteadmin: 0, _id: 'user//op', name: 'op', otpsecret: 1 } }
        ];
        for (const scenario of scenarios) {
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
            await page.setContent(markup(scenario.userinfo));
            await page.addScriptTag({ content: js });
            await page.waitForFunction(() => document.body.classList.contains('nt-role-resolved') && !!document.getElementById('ntFooterClock'), null, { timeout: 5000 });
            await page.waitForFunction(() => document.querySelectorAll('#ntDeviceCards .nt-device-card[data-nt-card-kind="device"]').length === 2, null, { timeout: 5000 });
            // Let the one-shot 500ms/800ms/2000ms install passes finish.
            await page.waitForTimeout(2600);

            await page.evaluate(() => {
                window.__rafCalls = 0;
                const originalRaf = window.requestAnimationFrame.bind(window);
                window.requestAnimationFrame = function (callback) { window.__rafCalls++; return originalRaf(callback); };
                window.__idleMutations = [];
                const isClock = node => {
                    for (var n = node; n; n = (n.nodeType === 1 ? n.parentElement : n.parentNode)) {
                        if (n.id === 'ntFooterClock') return true;
                    }
                    return false;
                };
                window.__idleObserver = new MutationObserver(records => {
                    records.forEach(record => {
                        if (isClock(record.target)) return;
                        const target = record.target;
                        window.__idleMutations.push({
                            type: record.type,
                            attribute: record.attributeName,
                            target: target && target.nodeType === 1 ? (target.id || target.className || target.tagName) : ((target && target.parentElement && (target.parentElement.id || target.parentElement.className)) || 'text')
                        });
                    });
                });
                window.__idleObserver.observe(document.body, {
                    subtree: true, childList: true, attributes: true, characterData: true
                });
            });
            await page.waitForTimeout(1150);
            const idle = await page.evaluate(() => ({
                rafCalls: window.__rafCalls,
                mutations: window.__idleMutations,
                clockUpdates: document.getElementById('ntFooterClock') ? document.getElementById('ntFooterClock').textContent : '',
                classes: document.body.className
            }));
            assert.equal(idle.rafCalls, 0, `${scenario.name}: zero requestAnimationFrame calls over idle`);
            assert.deepEqual(idle.mutations, [], `${scenario.name}: zero body class/text mutations over idle (excluding the live clock)`);
            assert.match(idle.clockUpdates, /GMT\+8 · Malaysia$/, `${scenario.name}: clock remains alive`);
            assert.match(idle.classes, /\bnt-role-resolved\b/);
            assert.match(idle.classes, scenario.userinfo.siteadmin === 4294967295 ? /\bnt-full-admin\b/ : /\bnt-operator-view\b/);
            assert.deepEqual(errors, []);
            await page.close();
        }
    } finally {
        await browser.close();
    }
});
