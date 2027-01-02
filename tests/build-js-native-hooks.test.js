'use strict';
// Real Chrome test: both custom.js modules share one stable p1updateInfo wrapper.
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
  window.nodes = {
    'node/a': { _id: 'node/a', name: 'Alpha Host', conn: 1, rdp: true, nttype: 'windows', v: true },
    'node/b': { _id: 'node/b', name: 'Beta Host', conn: 0, rdp: true, nttype: 'windows', v: true }
  };
  window.meshserver = { send: function () {}, onMessage: function () {}, onStateChanged: function () {} };
  window.go = function (v) { window.xxcurrentView = v; };
  window.QV = function (id, visible) { var el = document.getElementById(id); if (el) el.style.display = visible ? '' : 'none'; };
  window.checkedNodeids = {};
  window.__baseCalls = 0;
  window.__noteCalls = 0;
  window.__stackDepths = [];
  window.p1updateInfo = function () {
    window.__baseCalls++;
    window.__stackDepths.push((new Error('depth').stack || '').split('\\n').length);
  };
  window.noteBulkSelection = function () { window.__noteCalls++; };
  window.__invokeP1 = function () { window.p1updateInfo(); };
</script>
</body></html>`;

test('p1updateInfo/noteBulkSelection keep one stable shared wrapper across scheduler runs', async () => {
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
        await page.waitForFunction(() => document.querySelectorAll('#ntDeviceCards .nt-device-card[data-nt-card-kind="device"]').length === 2, null, { timeout: 5000 });
        await page.waitForFunction(() => {
            const reg = window.__ntNativeFunctionHooks;
            return reg && reg.p1updateInfo && Object.keys(reg.p1updateInfo.callbacks).includes('ntCardSelection') &&
                Object.keys(reg.p1updateInfo.callbacks).includes('ntSelectAllAnnouncement') &&
                reg.noteBulkSelection && reg.noteBulkSelection.callbacks.ntCardSelection;
        }, null, { timeout: 5000 });

        const initialRefs = await page.evaluate(() => {
            window.__p1Ref = window.p1updateInfo;
            window.__noteRef = window.noteBulkSelection;
            for (let i = 0; i < 5; i++) window.__invokeP1();
            return {
                baseCalls: window.__baseCalls,
                stackDepths: window.__stackDepths.slice(),
                p1Keys: Object.keys(window.__ntNativeFunctionHooks.p1updateInfo.callbacks),
                noteKeys: Object.keys(window.__ntNativeFunctionHooks.noteBulkSelection.callbacks),
                sameP1: window.p1updateInfo === window.__p1Ref,
                sameNote: window.noteBulkSelection === window.__noteRef
            };
        });
        assert.equal(initialRefs.baseCalls, 5, 'base p1updateInfo runs once per call');
        assert.deepEqual(initialRefs.p1Keys, ['ntCardSelection', 'ntSelectAllAnnouncement']);
        assert.deepEqual(initialRefs.noteKeys, ['ntCardSelection']);
        assert.equal(initialRefs.sameP1, true);
        assert.equal(initialRefs.sameNote, true);
        assert.equal(new Set(initialRefs.stackDepths).size, 1, 'stack depth is constant across calls: ' + JSON.stringify(initialRefs.stackDepths));

        // Trigger many scheduler passes and DOM mutations; neither module may rewrap.
        await page.evaluate(() => {
            for (let i = 0; i < 12; i++) {
                const el = document.createElement('div');
                el.id = 'churn-' + i;
                document.body.appendChild(el);
                el.remove();
            }
        });
        await page.waitForTimeout(900);
        await page.evaluate(() => { for (let i = 0; i < 5; i++) window.__invokeP1(); });
        const afterChurn = await page.evaluate(() => ({
            baseCalls: window.__baseCalls,
            stackDepths: window.__stackDepths.slice(),
            sameP1: window.p1updateInfo === window.__p1Ref,
            sameNote: window.noteBulkSelection === window.__noteRef,
            p1Keys: Object.keys(window.__ntNativeFunctionHooks.p1updateInfo.callbacks),
            noteKeys: Object.keys(window.__ntNativeFunctionHooks.noteBulkSelection.callbacks)
        }));
        assert.equal(afterChurn.baseCalls, 10);
        assert.equal(afterChurn.sameP1, true, 'p1updateInfo identity is stable after scheduler runs');
        assert.equal(afterChurn.sameNote, true, 'noteBulkSelection identity is stable after scheduler runs');
        assert.deepEqual(afterChurn.p1Keys, ['ntCardSelection', 'ntSelectAllAnnouncement'], 'callbacks are not duplicated or re-registered');
        assert.deepEqual(afterChurn.noteKeys, ['ntCardSelection']);
        assert.equal(new Set(afterChurn.stackDepths).size, 1, 'stack depth does not grow after scheduler runs: ' + JSON.stringify(afterChurn.stackDepths));

        // Count each registered callback: exactly one invocation per native call.
        const counted = await page.evaluate(() => {
            const reg = window.__ntNativeFunctionHooks;
            const p1Callbacks = reg.p1updateInfo.callbacks;
            const noteCallbacks = reg.noteBulkSelection.callbacks;
            const originalCard = p1Callbacks.ntCardSelection;
            const originalAnnounce = p1Callbacks.ntSelectAllAnnouncement;
            const originalNoteCard = noteCallbacks.ntCardSelection;
            window.__counts = { card: 0, announce: 0, noteCard: 0 };
            p1Callbacks.ntCardSelection = function () { window.__counts.card++; return originalCard.apply(this, arguments); };
            p1Callbacks.ntSelectAllAnnouncement = function () { window.__counts.announce++; return originalAnnounce.apply(this, arguments); };
            noteCallbacks.ntCardSelection = function () { window.__counts.noteCard++; return originalNoteCard.apply(this, arguments); };
            window.checkedNodeids = { 'node/a': 1 };
            document.getElementById('SelectAllButton').value = 'Select None';
            for (let i = 0; i < 4; i++) window.__invokeP1();
            const selected = document.querySelector('[data-nt-card-id="node/a"]').classList.contains('is-selected');
            const otherSelected = document.querySelector('[data-nt-card-id="node/b"]').classList.contains('is-selected');
            window.checkedNodeids = {};
            document.getElementById('SelectAllButton').value = 'Select All';
            for (let i = 0; i < 3; i++) window.__invokeP1();
            const cleared = !document.querySelector('[data-nt-card-id="node/a"]').classList.contains('is-selected');
            for (let i = 0; i < 2; i++) window.noteBulkSelection();
            return {
                counts: window.__counts,
                baseCalls: window.__baseCalls,
                noteCalls: window.__noteCalls,
                selected, otherSelected, cleared,
                p1RefStable: window.p1updateInfo === window.__p1Ref,
                noteRefStable: window.noteBulkSelection === window.__noteRef
            };
        });
        assert.deepEqual(counted.counts, { card: 7, announce: 7, noteCard: 2 }, 'each callback runs once per native call');
        assert.equal(counted.baseCalls, 17, 'native function runs once per call');
        assert.equal(counted.noteCalls, 2);
        assert.equal(counted.selected, true);
        assert.equal(counted.otherSelected, false);
        assert.equal(counted.cleared, true);
        assert.equal(counted.p1RefStable, true);
        assert.equal(counted.noteRefStable, true);
        assert.deepEqual(errors, []);
        await page.close();
    } finally {
        await browser.close();
    }
});
