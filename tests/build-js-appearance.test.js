'use strict';
// Real Chrome tests for the Connect appearance toggle and role gates.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const js = fs.readFileSync(path.join(__dirname, '../modules/meshcentral/public/scripts/custom.js'), 'utf8');
const css = fs.readFileSync(path.join(__dirname, '../modules/meshcentral/public/styles/custom.css'), 'utf8');
const chrome = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

function pageMarkup(siteadmin) {
    return `<!doctype html><html lang="en"><head><base href="http://fixture.invalid/"><style>${css}</style></head>
<body>
<div id="masthead"><div class="masthead-left"></div><div class="masthead-right"><button id="existingAction" type="button">Action</button></div></div>
<div id="page_leftbar"><nav class="nav flex-column">
  <a class="nav-link" id="LeftMenuMyDevices">Devices</a>
  <a class="nav-link" id="LeftMenuMyAccount">Account</a>
  <a class="nav-link" id="LeftMenuMyEvents">Events</a>
  <a class="nav-link" id="LeftMenuMyUsers">Users</a>
</nav></div>
<div id="column_l">
  <div id="p1"><div id="p1title"><div class="fs-4 fw-bold"><span class="nt-device-page-title">My Devices</span></div></div>
    <div id="devListToolbarSpan"><div id="devListToolbar"><input id="SelectAllButton" type="button" value="Select All"><input id="SearchInput"><select id="DevFilterSelect"><option value="0">All</option></select><select id="viewselect"><option value="1" selected>Columns</option></select><select id="sortselect"><option>Group</option></select></div></div>
    <div id="xdevices"></div></div>
  <div id="p4"><div id="p4title"><div class="fs-4 fw-bold">Users Account</div></div></div>
  <div id="p60"></div>
</div>
<div id="footer"></div>
<script>
  window.userinfo = { siteadmin: ${siteadmin}, _id: 'user//test', name: 'test' };
  window.features = 0x08000000;
  window.xxcurrentView = 1;
  window.meshes = {};
  window.nodes = {};
  window.meshserver = { send: function () {}, onMessage: function () {}, onStateChanged: function () {} };
  window.go = function (v) { window.xxcurrentView = v; };
  window.QV = function (id, visible) { var el = document.getElementById(id); if (el) el.style.display = visible ? '' : 'none'; };
</script>
<script src="/custom.js"></script>
</body></html>`;
}

async function openApp(browser, siteadmin) {
    const context = await browser.newContext({ viewport: { width: 1270, height: 900 } });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') errors.push('console: ' + message.text()); });
    await page.route('http://fixture.invalid/**', route => {
        const url = new URL(route.request().url());
        if (url.pathname === '/app') return route.fulfill({ status: 200, contentType: 'text/html', body: pageMarkup(siteadmin) });
        if (url.pathname === '/custom.js') return route.fulfill({ status: 200, contentType: 'application/javascript', body: js });
        if (url.pathname.endsWith('/ntwebapps.ashx')) return route.fulfill({ status: 200, contentType: 'application/json', body: '{"apps":[]}' });
        if (url.pathname.endsWith('/ntgroups.ashx')) return route.fulfill({ status: 200, contentType: 'application/json', body: '{"groups":[]}' });
        return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
    });
    await page.goto('http://fixture.invalid/app', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => document.getElementById('ntConnectAppearance') && document.body.classList.contains('nt-role-resolved'), null, { timeout: 5000 });
    return { context, page, errors };
}

function readState(page) {
    return page.evaluate(() => {
        const button = document.getElementById('ntConnectAppearance');
        return {
            connectDark: document.body.classList.contains('nt-connect-dark'),
            adminPreview: document.body.classList.contains('nt-admin-dark-preview'),
            text: button ? button.textContent : null,
            ariaLabel: button ? button.getAttribute('aria-label') : null,
            pressed: button ? button.getAttribute('aria-pressed') : null,
            stored: (() => { try { return localStorage.getItem('connect-ui-appearance'); } catch (e) { return 'ERROR'; } })(),
            bodyClasses: document.body.className
        };
    });
}

async function setStored(page, value) {
    await page.evaluate(v => {
        if (v === null) localStorage.removeItem('connect-ui-appearance');
        else localStorage.setItem('connect-ui-appearance', v);
    }, value);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => document.getElementById('ntConnectAppearance') && document.body.classList.contains('nt-role-resolved'), null, { timeout: 5000 });
}

test('full admin defaults to light, toggles both dark classes, persists, and toggles back', async () => {
    const browser = await chromium.launch(fs.existsSync(chrome) ? { executablePath: chrome, headless: true } : { headless: true });
    try {
        const { context, page, errors } = await openApp(browser, 0xFFFFFFFF);
        await page.waitForFunction(() => document.body.classList.contains('nt-full-admin'), null, { timeout: 5000 });
        const initial = await readState(page);
        assert.equal(initial.connectDark, false, 'light is the default with no stored preference');
        assert.equal(initial.adminPreview, false, 'light default has no admin dark preview');
        assert.equal(initial.stored, null);
        assert.equal(initial.text, 'Dark');
        assert.equal(initial.ariaLabel, 'Switch to dark appearance');
        assert.equal(initial.pressed, 'false');

        await page.locator('#ntConnectAppearance').click();
        await page.waitForFunction(() => document.body.classList.contains('nt-connect-dark') && document.body.classList.contains('nt-admin-dark-preview'), null, { timeout: 3000 });
        const dark = await readState(page);
        assert.equal(dark.connectDark, true);
        assert.equal(dark.adminPreview, true, 'full admin dark enables the admin preview class');
        assert.equal(dark.text, 'Light');
        assert.equal(dark.ariaLabel, 'Switch to light appearance');
        assert.equal(dark.pressed, 'true');
        assert.equal(dark.stored, 'dark');
        assert.match(dark.bodyClasses, /\bnt-full-admin\b/);

        await page.reload({ waitUntil: 'domcontentloaded' });
        await page.waitForFunction(() => document.body.classList.contains('nt-role-resolved') && document.getElementById('ntConnectAppearance') && document.body.classList.contains('nt-connect-dark'), null, { timeout: 5000 });
        const persistedDark = await readState(page);
        assert.equal(persistedDark.connectDark, true, 'dark persists after reload');
        assert.equal(persistedDark.adminPreview, true, 'admin preview persists after reload');
        assert.equal(persistedDark.stored, 'dark');
        assert.equal(persistedDark.text, 'Light');
        assert.equal(persistedDark.pressed, 'true');

        await page.locator('#ntConnectAppearance').click();
        await page.waitForFunction(() => !document.body.classList.contains('nt-connect-dark') && !document.body.classList.contains('nt-admin-dark-preview'), null, { timeout: 3000 });
        const light = await readState(page);
        assert.equal(light.connectDark, false, 'light removes nt-connect-dark');
        assert.equal(light.adminPreview, false, 'light removes nt-admin-dark-preview');
        assert.equal(light.text, 'Dark');
        assert.equal(light.ariaLabel, 'Switch to dark appearance');
        assert.equal(light.pressed, 'false');
        assert.equal(light.stored, 'light');

        await page.reload({ waitUntil: 'domcontentloaded' });
        await page.waitForFunction(() => document.body.classList.contains('nt-role-resolved') && document.getElementById('ntConnectAppearance'), null, { timeout: 5000 });
        const persistedLight = await readState(page);
        assert.equal(persistedLight.connectDark, false, 'light persists after reload');
        assert.equal(persistedLight.adminPreview, false);
        assert.equal(persistedLight.stored, 'light');
        assert.deepEqual(errors, []);
        await context.close();
    } finally {
        await browser.close();
    }
});

test('operator view keeps nt-connect-dark and never receives the admin dark preview', async () => {
    const browser = await chromium.launch(fs.existsSync(chrome) ? { executablePath: chrome, headless: true } : { headless: true });
    try {
        const { context, page, errors } = await openApp(browser, 0);
        await page.waitForFunction(() => document.body.classList.contains('nt-operator-view'), null, { timeout: 5000 });
        await setStored(page, 'dark');
        await page.waitForFunction(() => document.body.classList.contains('nt-connect-dark'), null, { timeout: 5000 });
        let state = await readState(page);
        assert.match(state.bodyClasses, /\bnt-operator-view\b/);
        assert.equal(state.connectDark, true, 'operator keeps nt-connect-dark');
        assert.equal(state.adminPreview, false, 'operator never gets nt-admin-dark-preview');
        assert.equal(state.text, 'Light');
        assert.equal(state.pressed, 'true');

        // Toggling light removes the Connect dark class and still has no preview class.
        await page.evaluate(() => document.getElementById('ntConnectAppearance').click());
        await page.waitForFunction(() => !document.body.classList.contains('nt-connect-dark'), null, { timeout: 3000 });
        state = await readState(page);
        assert.equal(state.connectDark, false);
        assert.equal(state.adminPreview, false);

        // Toggling dark again keeps the operator guard.
        await page.evaluate(() => document.getElementById('ntConnectAppearance').click());
        await page.waitForFunction(() => document.body.classList.contains('nt-connect-dark'), null, { timeout: 3000 });
        state = await readState(page);
        assert.equal(state.connectDark, true);
        assert.equal(state.adminPreview, false);

        // A live promotion to full admin enables the preview; demotion removes it.
        await page.evaluate(() => { window.userinfo = { siteadmin: 4294967295, _id: 'user//test', name: 'test' }; });
        await page.waitForFunction(() => document.body.classList.contains('nt-full-admin') && document.body.classList.contains('nt-admin-dark-preview'), null, { timeout: 3000 });
        await page.evaluate(() => { window.userinfo = { siteadmin: 0, _id: 'user//test', name: 'test' }; });
        await page.waitForFunction(() => document.body.classList.contains('nt-operator-view') && !document.body.classList.contains('nt-admin-dark-preview'), null, { timeout: 3000 });
        assert.equal((await readState(page)).connectDark, true);

        assert.deepEqual(errors, []);
        await context.close();
    } finally {
        await browser.close();
    }
});

test('auditor and other non-admin roles never receive the admin dark preview', async () => {
    const browser = await chromium.launch(fs.existsSync(chrome) ? { executablePath: chrome, headless: true } : { headless: true });
    try {
        for (const role of [2560, 512, 8]) {
            const { context, page, errors } = await openApp(browser, role);
            await setStored(page, 'dark');
            await page.waitForFunction(() => document.body.classList.contains('nt-connect-dark'), null, { timeout: 5000 });
            const state = await readState(page);
            assert.equal(state.connectDark, true, `role ${role} keeps Connect dark`);
            assert.equal(state.adminPreview, false, `role ${role} never gets admin dark preview`);
            assert.equal(state.text, 'Light');
            assert.equal(state.pressed, 'true');
            await page.evaluate(() => document.getElementById('ntConnectAppearance').click());
            await page.waitForFunction(() => !document.body.classList.contains('nt-connect-dark'), null, { timeout: 3000 });
            const light = await readState(page);
            assert.equal(light.connectDark, false);
            assert.equal(light.adminPreview, false);
            assert.equal(light.stored, 'light');
            assert.deepEqual(errors, []);
            await context.close();
        }
    } finally {
        await browser.close();
    }
});
