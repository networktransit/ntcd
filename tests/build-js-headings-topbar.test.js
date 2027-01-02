'use strict';
// Real Chrome tests for the device page heading and the empty topbar band.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const js = fs.readFileSync(path.join(__dirname, '../modules/meshcentral/public/scripts/custom.js'), 'utf8');
const css = fs.readFileSync(path.join(__dirname, '../modules/meshcentral/public/styles/custom.css'), 'utf8');
const chrome = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

const newTitleMarkup = '<div class="fs-4 fw-bold">' +
    '<span class="nt-summary-eyebrow nt-all-devices-eyebrow">YOUR COMMAND CENTER</span> ' +
    '<span class="nt-device-page-title">My Devices</span> ' +
    '<button type="button" id="AddDevicesButton">+ Add Devices</button>' +
    '<button type="button" id="ntAddGroupButton">+ Add Group</button>' +
    '</div>';
const fallbackTitleMarkup = '<div class="fs-4 fw-bold">Devices <button type="button" id="AddDevicesButton">+ Add Devices</button></div>';

const summaryFixture = {
    generatedAt: 1767330000000, days: 30, from: 1767330000000 - 30 * 86400000, to: 1767330000000,
    totals: { sessions: 1, duration: 60, users: 1, targets: 1, devices: 1, apps: 0 },
    daily: [{ date: '2026-12-01', sessions: 1, accountLogins: 0, duration: 60 }],
    hourly: [], topTargets: [], topUsers: [], topUserAccess: [], longestSessions: [],
    concurrentDaily: [], topUserGroups: [], topTargetGroups: [], topHours: [], topDays: []
};

function markup({ siteadmin, titleHtml, mainMenuHidden = true, eventsVisible = false }) {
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
  <div id="topbar">
    <table id="MainMenuSpan"${mainMenuHidden ? ' style="display:none"' : ''}><tr>
      <td id="MainMenuMyDevices" class="topbar_td">My Devices</td>
      <td id="MainMenuMyAccount" class="topbar_td">My Account</td>
    </tr></table>
    <div id="EventsSubMenuSpan" style="${eventsVisible ? '' : 'display:none'}"><table id="EventsSubMenu"><tr>
      <td id="EventsLive" class="topbar_td">Events</td>
      <td id="EventsReport" class="topbar_td">Report</td>
    </tr></table></div>
  </div>
  <div id="column_l">
    <div id="p1">
      <div id="p1title" class="d-flex justify-content-between align-items-center">${titleHtml}</div>
      <div id="devListToolbarSpan">
        <div id="devListToolbar">
          <input id="SelectAllButton" type="button" value="Select All">
          <input id="SearchInput" type="text" placeholder="Filter">
          <select id="DevFilterSelect"><option value="0">All</option></select>
          <select id="viewselect"><option value="1" selected>Columns</option><option value="2">List</option><option value="3">Desktops</option><option value="5">Desktops</option></select>
          <select id="sortselect"><option>Group</option></select>
        </div>
      </div>
      <div id="xdevices"></div>
    </div>
    <div id="p3title"><div class="fs-4 fw-bold">Events</div></div>
    <div id="p4"><div id="p4title"><div class="fs-4 fw-bold">Users Account</div></div></div>
    <div id="p60"><div id="p60title"><div class="fs-4 fw-bold">Report</div></div></div>
  </div>
  <div id="footer"></div>
</div>
<script>
  window.userinfo = { siteadmin: ${siteadmin}, _id: 'user//test', name: 'test' };
  window.features = 0x08000000;
  window.xxcurrentView = 1;
  window.meshes = {};
  window.nodes = {};
  window.meshserver = { send: function () {}, onMessage: function () {}, onStateChanged: function () {} };
  window.go = function (v) {
    window.xxcurrentView = v;
    ['LeftMenuMyDevices', 'LeftMenuMyAccount', 'LeftMenuMyEvents', 'LeftMenuMyFiles', 'LeftMenuMyUsers', 'LeftMenuMyServer'].forEach(function (id) {
      var item = document.getElementById(id);
      if (item) item.classList.remove('lbbuttonsel', 'lbbuttonsel2', 'nt-active');
    });
    var activeId = ({ 1: 'LeftMenuMyDevices', 2: 'LeftMenuMyAccount', 4: 'LeftMenuMyUsers', 5: 'LeftMenuMyFiles', 6: 'LeftMenuMyServer', 53: 'LeftMenuMyEvents' })[v];
    var active = activeId ? document.getElementById(activeId) : null;
    if (active) active.classList.add('lbbuttonsel', 'lbbuttonsel2');
  };
  window.QV = function (id, visible) { var el = document.getElementById(id); if (el) el.style.display = visible ? '' : 'none'; };
</script>
</body></html>`;
}

async function openPage(browser, options) {
    const page = await browser.newPage({ viewport: { width: 1270, height: 900 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') errors.push('console: ' + message.text()); });
    await page.route('http://fixture.invalid/**', route => {
        const url = new URL(route.request().url());
        if (url.pathname.endsWith('/ntwebapps.ashx')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ apps: [] }) });
        if (url.pathname.endsWith('/ntgroups.ashx')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ groups: [] }) });
        if (url.pathname.endsWith('/ntsummary.ashx')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(summaryFixture) });
        return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
    });
    await page.setContent(markup(options));
    await page.addScriptTag({ content: js });
    return { page, errors };
}

test('full admin title span is updated while the eyebrow, actions and Users Account title are preserved', async () => {
    const browser = await chromium.launch(fs.existsSync(chrome) ? { executablePath: chrome, headless: true } : { headless: true });
    try {
        const { page, errors } = await openPage(browser, { siteadmin: 0xFFFFFFFF, titleHtml: newTitleMarkup });
        await page.waitForFunction(() => {
            const span = document.querySelector('#p1title .nt-device-page-title');
            return document.body.classList.contains('nt-full-admin') && span && span.textContent === 'All Devices';
        }, null, { timeout: 5000 });
        await page.waitForTimeout(400);
        const state = await page.evaluate(() => {
            const span = document.querySelector('#p1title .nt-device-page-title');
            const heading = document.getElementById('ntPageHeading');
            const topbar = document.getElementById('topbar');
            return {
                titleSpan: span ? span.textContent : null,
                eyebrow: document.querySelector('#p1title .nt-all-devices-eyebrow') ? document.querySelector('#p1title .nt-all-devices-eyebrow').textContent : null,
                addDevices: document.getElementById('AddDevicesButton') ? document.getElementById('AddDevicesButton').textContent : null,
                addGroup: document.getElementById('ntAddGroupButton') ? document.getElementById('ntAddGroupButton').textContent : null,
                p4Title: document.querySelector('#p4title .fs-4') ? document.querySelector('#p4title .fs-4').textContent : null,
                docTitle: document.title,
                h1: heading ? { tag: heading.tagName, text: heading.textContent, className: heading.className } : null,
                topbar: { hidden: topbar.hidden, display: getComputedStyle(topbar).display, height: topbar.getBoundingClientRect().height, marker: topbar.getAttribute('data-nt-topbar-empty'), bodyEmpty: document.body.classList.contains('nt-topbar-empty') },
                containerRows: getComputedStyle(document.getElementById('container')).gridTemplateRows.split(/\s+/)
            };
        });
        assert.equal(state.titleSpan, 'All Devices');
        assert.equal(state.eyebrow, 'YOUR COMMAND CENTER', 'eyebrow is not overwritten');
        assert.equal(state.addDevices, '+ Add Devices', 'Add Devices button is preserved');
        assert.equal(state.addGroup, '+ Add Group', 'Add Group button is preserved');
        assert.equal(state.p4Title, 'Users Account', 'native Users Account title is not overwritten');
        assert.equal(state.docTitle, 'All Devices — Connect');
        assert.deepEqual(state.h1, { tag: 'H1', text: 'All Devices', className: 'visually-hidden' });
        assert.equal(state.topbar.hidden, true, 'empty topbar is hidden');
        assert.equal(state.topbar.display, 'none', 'empty topbar has display none');
        assert.equal(state.topbar.height, 0, 'empty topbar band has no height');
        assert.equal(state.topbar.marker, 'true');
        assert.equal(state.topbar.bodyEmpty, true);
        assert.equal(state.containerRows[1], '0px', 'empty topbar grid row is collapsed');
        assert.deepEqual(errors, []);
        await page.close();
    } finally {
        await browser.close();
    }
});

test('Summary/Events/Report tabs move into column_l while the empty topbar stays hidden', async () => {
    const browser = await chromium.launch(fs.existsSync(chrome) ? { executablePath: chrome, headless: true } : { headless: true });
    try {
        const { page, errors } = await openPage(browser, { siteadmin: 0xFFFFFFFF, titleHtml: newTitleMarkup, mainMenuHidden: true, eventsVisible: false });
        await page.waitForFunction(() => document.body.classList.contains('nt-role-resolved') && document.getElementById('topbar'), null, { timeout: 5000 });
        await page.waitForFunction(() => document.getElementById('topbar').hidden === true, null, { timeout: 5000 });
        assert.equal(await page.evaluate(() => getComputedStyle(document.getElementById('topbar')).display), 'none');

        const tabsState = await page.evaluate(() => {
            const span = document.getElementById('EventsSubMenuSpan');
            const column = document.getElementById('column_l');
            return {
                parentId: span.parentNode ? span.parentNode.id : null,
                firstChild: column.firstElementChild ? column.firstElementChild.id : null,
                classPresent: span.classList.contains('nt-summary-subtabs'),
                beforeP1: !!(span.compareDocumentPosition(document.getElementById('p1')) & Node.DOCUMENT_POSITION_FOLLOWING),
                display: span.style.display
            };
        });
        assert.equal(tabsState.parentId, 'column_l', 'EventsSubMenuSpan is moved inside column_l');
        assert.equal(tabsState.firstChild, 'EventsSubMenuSpan', 'EventsSubMenuSpan is the first child of column_l');
        assert.equal(tabsState.classPresent, true, 'EventsSubMenuSpan has nt-summary-subtabs');
        assert.equal(tabsState.beforeP1, true, 'tabs appear before p1');

        await page.evaluate(() => { window.go(53); });
        await page.waitForFunction(() => {
            const topbar = document.getElementById('topbar');
            const span = document.getElementById('EventsSubMenuSpan');
            const tabs = ['EventsSummary', 'EventsLive', 'EventsReport'].map(id => document.getElementById(id));
            return topbar.hidden === true && getComputedStyle(span).display !== 'none' &&
                tabs.every(tab => tab && tab.getBoundingClientRect().width > 0 && getComputedStyle(tab).display !== 'none');
        }, null, { timeout: 5000 });
        const summaryState = await page.evaluate(() => ({
            topbarHidden: document.getElementById('topbar').hidden,
            topbarDisplay: getComputedStyle(document.getElementById('topbar')).display,
            tabsParent: document.getElementById('EventsSubMenuSpan').parentNode.id,
            tabsFirst: document.getElementById('column_l').firstElementChild.id,
            tabsDisplay: getComputedStyle(document.getElementById('EventsSubMenuSpan')).display,
            tabs: ['EventsSummary', 'EventsLive', 'EventsReport'].map(id => {
                const tab = document.getElementById(id);
                return { id, text: tab.textContent, role: tab.getAttribute('role'), selected: tab.getAttribute('aria-selected'), width: tab.getBoundingClientRect().width };
            }),
            docTitle: document.title,
            h1: document.getElementById('ntPageHeading').textContent,
            containerRows: getComputedStyle(document.getElementById('container')).gridTemplateRows.split(/\s+/)
        }));
        assert.equal(summaryState.topbarHidden, true, 'Summary topbar is hidden because the tabs moved out of topbar');
        assert.equal(summaryState.topbarDisplay, 'none');
        assert.equal(summaryState.tabsParent, 'column_l');
        assert.equal(summaryState.tabsFirst, 'EventsSubMenuSpan');
        assert.notEqual(summaryState.tabsDisplay, 'none');
        assert.deepEqual(summaryState.tabs.map(tab => tab.text), ['Summary', 'Events', 'Report']);
        assert.deepEqual(summaryState.tabs.map(tab => tab.selected), ['true', 'false', 'false']);
        for (const tab of summaryState.tabs) {
            assert.equal(tab.role, 'tab');
            assert.ok(tab.width > 0, `${tab.id} is visible`);
        }
        assert.equal(summaryState.docTitle, 'Summary — Connect');
        assert.equal(summaryState.h1, 'Summary');
        assert.equal(summaryState.containerRows[1], '0px', 'Summary collapses the empty topbar row');

        for (const [view, activeTab] of [[3, 'EventsLive'], [60, 'EventsReport'], [53, 'EventsSummary']]) {
            await page.evaluate(v => window.go(v), view);
            await page.waitForFunction(id => {
                const topbar = document.getElementById('topbar');
                const tab = document.getElementById(id);
                return topbar.hidden === true && tab && tab.getAttribute('aria-selected') === 'true' && getComputedStyle(tab).display !== 'none';
            }, activeTab, { timeout: 5000 });
            const state = await page.evaluate(id => ({
                topbarHidden: document.getElementById('topbar').hidden,
                topbarDisplay: getComputedStyle(document.getElementById('topbar')).display,
                tabsParent: document.getElementById('EventsSubMenuSpan').parentNode.id,
                tabsFirst: document.getElementById('column_l').firstElementChild.id,
                tabsDisplay: getComputedStyle(document.getElementById('EventsSubMenuSpan')).display,
                activeTab: id,
                tabText: document.getElementById(id).textContent
            }), activeTab);
            assert.equal(state.topbarHidden, true, `view ${view} keeps the empty topbar hidden`);
            assert.equal(state.topbarDisplay, 'none');
            assert.equal(state.tabsParent, 'column_l');
            assert.equal(state.tabsFirst, 'EventsSubMenuSpan');
            assert.notEqual(state.tabsDisplay, 'none', `view ${view} shows Summary tabs`);
        }

        // Keyboard activation still works after the tabs moved into column_l.
        await page.evaluate(() => window.go(3));
        await page.waitForFunction(() => document.getElementById('EventsLive').getAttribute('aria-selected') === 'true', null, { timeout: 5000 });
        await page.locator('#EventsSummary').focus();
        await page.keyboard.press('Enter');
        await page.waitForFunction(() => document.getElementById('EventsSummary').getAttribute('aria-selected') === 'true', null, { timeout: 5000 });
        await page.evaluate(() => window.go(3));
        await page.waitForFunction(() => document.getElementById('EventsLive').getAttribute('aria-selected') === 'true', null, { timeout: 5000 });
        await page.locator('#EventsSummary').focus();
        await page.keyboard.press('Space');
        await page.waitForFunction(() => document.getElementById('EventsSummary').getAttribute('aria-selected') === 'true', null, { timeout: 5000 });

        await page.evaluate(() => { window.go(1); });
        await page.waitForFunction(() => {
            const span = document.getElementById('EventsSubMenuSpan');
            return document.getElementById('topbar').hidden === true && getComputedStyle(span).display === 'none';
        }, null, { timeout: 5000 });
        const backState = await page.evaluate(() => ({
            topbarHidden: document.getElementById('topbar').hidden,
            tabsDisplay: getComputedStyle(document.getElementById('EventsSubMenuSpan')).display,
            tabsFirst: document.getElementById('column_l').firstElementChild.id,
            docTitle: document.title
        }));
        assert.equal(backState.topbarHidden, true);
        assert.equal(backState.tabsDisplay, 'none', 'tabs are hidden on All Devices');
        assert.equal(backState.tabsFirst, 'EventsSubMenuSpan', 'tabs remain the first column_l child but hidden');
        assert.equal(backState.docTitle, 'All Devices — Connect');
        assert.deepEqual(errors, []);
        await page.close();
    } finally {
        await browser.close();
    }
});

test('non-admin heading uses My Devices and the fallback text-node path still works', async () => {
    const browser = await chromium.launch(fs.existsSync(chrome) ? { executablePath: chrome, headless: true } : { headless: true });
    try {
        const { page, errors } = await openPage(browser, { siteadmin: 0, titleHtml: fallbackTitleMarkup });
        await page.waitForFunction(() => {
            const heading = document.querySelector('#p1title .fs-4');
            return heading && heading.textContent.indexOf('My Devices') === 0;
        }, null, { timeout: 5000 });
        const state = await page.evaluate(() => ({
            text: document.querySelector('#p1title .fs-4').textContent,
            button: document.getElementById('AddDevicesButton').textContent,
            docTitle: document.title,
            h1: document.getElementById('ntPageHeading').textContent,
            spanPresent: !!document.querySelector('#p1title .nt-device-page-title')
        }));
        assert.equal(state.spanPresent, false);
        assert.match(state.text, /^My Devices\s/);
        assert.equal(state.button, '+ Add Devices');
        assert.equal(state.docTitle, 'My Devices — Connect');
        assert.equal(state.h1, 'My Devices');
        assert.deepEqual(errors, []);
        await page.close();
    } finally {
        await browser.close();
    }
});
