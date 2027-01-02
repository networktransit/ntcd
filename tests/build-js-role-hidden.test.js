'use strict';
// Real Chrome tests: a page loaded in a hidden tab must still resolve its role
// when userinfo arrives, without running the heavier navigation work until visible.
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
  window.features = 0x08000000;
  window.xxcurrentView = 1;
  window.meshes = {};
  window.nodes = {};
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
    return { page, errors };
}

test('hidden page load resolves delayed userinfo, removes the loading gate and defers heavy nav work until visible', async () => {
    const browser = await chromium.launch(fs.existsSync(chrome) ? { executablePath: chrome, headless: true } : { headless: true });
    try {
        const { page, errors } = await openPage(browser);
        await page.evaluate(() => {
            window.__forceHidden = true;
            Object.defineProperty(document, 'hidden', { configurable: true, get: function () { return window.__forceHidden === true; } });
            Object.defineProperty(document, 'visibilityState', { configurable: true, get: function () { return window.__forceHidden === true ? 'hidden' : 'visible'; } });
        });
        await page.addScriptTag({ content: js });
        await page.waitForTimeout(250);
        assert.equal(await page.evaluate(() => document.hidden), true);
        assert.equal(await page.evaluate(() => document.body.classList.contains('nt-full-admin')), false, 'role is unresolved before userinfo arrives');

        // Delayed userinfo arrives while the tab is still hidden.
        await page.evaluate(() => { window.userinfo = { siteadmin: 4294967295, _id: 'user//admin', name: 'admin' }; });
        await page.waitForFunction(() => {
            const body = document.body.classList;
            return body.contains('nt-full-admin') && body.contains('nt-role-resolved') && !body.contains('nt-nav-loading');
        }, null, { timeout: 3000 });

        const hiddenResolved = await page.evaluate(() => ({
            bodyClasses: document.body.className,
            fullAdmin: document.body.classList.contains('nt-full-admin'),
            roleResolved: document.body.classList.contains('nt-role-resolved'),
            loading: document.body.classList.contains('nt-nav-loading'),
            shellVisible: getComputedStyle(document.getElementById('column_l')).display !== 'none' &&
                getComputedStyle(document.querySelector('#page_leftbar nav')).visibility !== 'hidden',
            navVisibility: getComputedStyle(document.querySelector('#page_leftbar nav')).visibility,
            settingsExists: !!document.getElementById('ntSettingsPanel') || !!document.getElementById('LeftMenuSettings'),
            workspaceLabel: !!document.getElementById('ntAdminNavWorkspace')
        }));
        assert.equal(hiddenResolved.fullAdmin, true);
        assert.equal(hiddenResolved.roleResolved, true);
        assert.equal(hiddenResolved.loading, false, 'loading gate is released when role resolves');
        assert.equal(hiddenResolved.shellVisible, true, 'Connect shell is no longer suppressed');
        assert.equal(hiddenResolved.navVisibility, 'visible');
        assert.equal(hiddenResolved.settingsExists, false, 'heavy nav-item install is deferred while hidden');
        assert.equal(hiddenResolved.workspaceLabel, false, 'admin shell install is deferred while hidden');

        // Further hidden ticks keep the resolved shell stable and do not run heavy work.
        await page.waitForTimeout(600);
        const stillHidden = await page.evaluate(() => ({
            hidden: document.hidden,
            fullAdmin: document.body.classList.contains('nt-full-admin'),
            roleResolved: document.body.classList.contains('nt-role-resolved'),
            loading: document.body.classList.contains('nt-nav-loading'),
            settingsExists: !!document.getElementById('LeftMenuSettings'),
            devicesCount: document.querySelectorAll('#LeftMenuMyDevices').length
        }));
        assert.equal(stillHidden.hidden, true);
        assert.equal(stillHidden.fullAdmin, true);
        assert.equal(stillHidden.roleResolved, true);
        assert.equal(stillHidden.loading, false);
        assert.equal(stillHidden.settingsExists, false, 'hidden interval does not run the heavy navigation loop');
        assert.equal(stillHidden.devicesCount, 1, 'no duplicate navigation nodes');

        // Becoming visible runs the deferred navigation installs and leaves a stable shell.
        await page.evaluate(() => {
            window.__forceHidden = false;
            document.dispatchEvent(new Event('visibilitychange'));
        });
        await page.waitForFunction(() => !!document.getElementById('LeftMenuSettings') && !!document.getElementById('ntAdminNavWorkspace'), null, { timeout: 5000 });
        await page.waitForFunction(() => {
            const body = document.body.classList;
            return body.contains('nt-full-admin') && body.contains('nt-role-resolved') && !body.contains('nt-nav-loading');
        }, null, { timeout: 5000 });
        const visible = await page.evaluate(() => ({
            settingsCount: document.querySelectorAll('#LeftMenuSettings').length,
            devicesCount: document.querySelectorAll('#LeftMenuMyDevices').length,
            loading: document.body.classList.contains('nt-nav-loading'),
            labels: Array.from(document.querySelectorAll('#page_leftbar .nt-admin-nav-label')).map(el => el.textContent)
        }));
        assert.equal(visible.settingsCount, 1);
        assert.equal(visible.devicesCount, 1);
        assert.equal(visible.loading, false);
        assert.deepEqual(visible.labels, ['Workspace', 'Activity', 'Access Management', 'System']);
        assert.deepEqual(errors, []);
        await page.close();
    } finally {
        await browser.close();
    }
});

test('admin shell breadcrumb and admin-only labels are removed on demotion and restored on promotion', async () => {
    const browser = await chromium.launch(fs.existsSync(chrome) ? { executablePath: chrome, headless: true } : { headless: true });
    try {
        const { page, errors } = await openPage(browser);
        await page.addScriptTag({ content: js });
        await page.evaluate(() => { window.userinfo = { siteadmin: 4294967295, _id: 'user//admin', name: 'admin' }; });
        await page.waitForFunction(() => document.body.classList.contains('nt-full-admin') && !!document.getElementById('ntAdminBreadcrumb') && !!document.getElementById('ntAdminNavWorkspace'), null, { timeout: 5000 });
        assert.equal(await page.evaluate(() => document.getElementById('ntAdminBreadcrumb').parentElement.id), 'masthead');

        await page.evaluate(() => { window.userinfo = { siteadmin: 0, _id: 'user//admin', name: 'admin' }; });
        await page.waitForFunction(() => {
            return document.body.classList.contains('nt-operator-view') && !document.body.classList.contains('nt-full-admin') &&
                !document.getElementById('ntAdminBreadcrumb') && !document.getElementById('ntAdminBrand') &&
                !document.getElementById('ntAdminNavWorkspace') && !document.getElementById('ntAdminNavManage');
        }, null, { timeout: 5000 });
        const demoted = await page.evaluate(() => ({
            crumb: !!document.getElementById('ntAdminBreadcrumb'),
            brand: !!document.getElementById('ntAdminBrand'),
            workspaceLabel: !!document.getElementById('ntAdminNavWorkspace'),
            manageLabel: !!document.getElementById('ntAdminNavManage'),
            devicesDisplay: getComputedStyle(document.getElementById('LeftMenuMyDevices')).display,
            policyDisplay: getComputedStyle(document.getElementById('LeftMenuSessionPolicy')).display
        }));
        assert.equal(demoted.crumb, false, 'breadcrumb is removed on demotion');
        assert.equal(demoted.brand, false);
        assert.equal(demoted.workspaceLabel, false);
        assert.equal(demoted.manageLabel, false);
        assert.notEqual(demoted.devicesDisplay, 'none', 'operator still sees My Devices');
        assert.equal(demoted.policyDisplay, 'none', 'operator does not see Session Policy');

        await page.evaluate(() => { window.userinfo = { siteadmin: 4294967295, _id: 'user//admin', name: 'admin' }; });
        await page.waitForFunction(() => {
            const crumbs = document.querySelectorAll('#masthead #ntAdminBreadcrumb');
            return document.body.classList.contains('nt-full-admin') && crumbs.length === 1 &&
                !!document.getElementById('ntAdminBrand') && !!document.getElementById('ntAdminNavWorkspace') &&
                !!document.getElementById('ntAdminNavManage');
        }, null, { timeout: 5000 });
        const promoted = await page.evaluate(() => ({
            crumbs: document.querySelectorAll('#masthead #ntAdminBreadcrumb').length,
            crumbParent: document.getElementById('ntAdminBreadcrumb').parentElement.id,
            labels: Array.from(document.querySelectorAll('#page_leftbar .nt-admin-nav-label')).map(el => el.textContent)
        }));
        assert.equal(promoted.crumbs, 1, 'breadcrumb is restored once on promotion');
        assert.equal(promoted.crumbParent, 'masthead');
        assert.deepEqual(promoted.labels, ['Workspace', 'Activity', 'Access Management', 'System']);
        assert.deepEqual(errors, []);
        await page.close();
    } finally {
        await browser.close();
    }
});

test('normal visible page load still resolves role and finishes navigation installs', async () => {
    const browser = await chromium.launch(fs.existsSync(chrome) ? { executablePath: chrome, headless: true } : { headless: true });
    try {
        const { page, errors } = await openPage(browser);
        await page.addScriptTag({ content: js });
        await page.waitForTimeout(250);
        await page.evaluate(() => { window.userinfo = { siteadmin: 4294967295, _id: 'user//admin', name: 'admin' }; });
        await page.waitForFunction(() => {
            const body = document.body.classList;
            return body.contains('nt-full-admin') && body.contains('nt-role-resolved') && !body.contains('nt-nav-loading') &&
                !!document.getElementById('LeftMenuSettings') && !!document.getElementById('ntAdminNavWorkspace');
        }, null, { timeout: 5000 });
        const state = await page.evaluate(() => ({
            hidden: document.hidden,
            settingsCount: document.querySelectorAll('#LeftMenuSettings').length,
            liveCount: document.querySelectorAll('#LeftMenuLiveSessions').length,
            labels: Array.from(document.querySelectorAll('#page_leftbar .nt-admin-nav-label')).map(el => el.textContent),
            loading: document.body.classList.contains('nt-nav-loading')
        }));
        assert.equal(state.hidden, false);
        assert.equal(state.settingsCount, 1);
        assert.equal(state.liveCount, 1);
        assert.deepEqual(state.labels, ['Workspace', 'Activity', 'Access Management', 'System']);
        assert.equal(state.loading, false);

        // Repeated visible interval ticks stay idempotent (no duplicate entries).
        const before = await page.evaluate(() => ({
            navChildren: document.querySelectorAll('#page_leftbar nav > *').length,
            settings: document.querySelectorAll('#LeftMenuSettings').length,
            labels: document.querySelectorAll('.nt-admin-nav-label').length
        }));
        await page.waitForTimeout(600);
        const after = await page.evaluate(() => ({
            navChildren: document.querySelectorAll('#page_leftbar nav > *').length,
            settings: document.querySelectorAll('#LeftMenuSettings').length,
            labels: document.querySelectorAll('.nt-admin-nav-label').length
        }));
        assert.deepEqual(after, before, 'repeated interval ticks do not duplicate navigation work');
        assert.deepEqual(errors, []);
        await page.close();
    } finally {
        await browser.close();
    }
});
