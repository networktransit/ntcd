'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const js = fs.readFileSync(path.join(__dirname, '../modules/meshcentral/public/scripts/custom.js'), 'utf8');
const chrome = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const start = js.indexOf('/* NT Device status dashboard */');
const end = js.indexOf('/* ============================================================\n   NT Session Policy side panel', start);
assert(start >= 0 && end > start, 'dashboard section exists');
const dashboard = js.slice(start, end);

const hiddenIds = ['CollapseAllButton2', 'connectAll', 'disconnectAll', 'autoConnectDesktopCheckbox', 'kvmScrollTop', 'kvmSettings', 'KvmSearchInput', 'mapSearchLocation', 'mapSearch', 'refreshmap'];
const visibleIds = ['SelectAllButton', 'GroupActionButton', 'SearchInput', 'DevFilterSelect', 'RealNameCheckBox', 'sortselect', 'devListToolbarSettings'];

const markup = `<!doctype html><html><head><base href="http://fixture.invalid/">
    <style>
        body { margin: 0; }
        .visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; }
    </style></head><body>
    <div id="p1">
        <div id="p1title"><span class="fs-4">Devices</span></div>
        <div id="devListToolbarSpan">
            <div id="devListToolbar">
                <button id="CollapseAllButton" title="Collapse All">X</button>
                <input id="SelectAllButton" type="button" value="Select All">
                <input id="GroupActionButton" type="button" value="Group Action">
                <input id="SearchInput" type="text" placeholder="Filter">
                <select id="DevFilterSelect"><option value="0">All</option><option value="1">Online</option></select>
                <input id="RealNameCheckBox" type="checkbox"><label for="RealNameCheckBox">OS Name</label>
            </div>
            <div id="kvmListToolbar" class="visually-hidden">
                <button id="CollapseAllButton2" title="Collapse All">X</button>
                <input id="connectAll" type="button" value="Connect All">
                <input id="disconnectAll" type="button" value="Disconnect All">
                <input id="autoConnectDesktopCheckbox" type="checkbox">
                <input id="kvmScrollTop" type="button" value="Scroll To Top">
                <input id="kvmSettings" type="button" value="Settings">
                <input id="KvmSearchInput" type="text" placeholder="Filter">
            </div>
            <div id="devMapToolbar" class="visually-hidden">
                <input id="mapSearchLocation" type="search" placeholder="Search Location">
                <input id="mapSearch" type="button" value="Search">
                <input id="refreshmap" type="button" value="Reset">
            </div>
            <div>
                <div id="devListToolbarView" style="display:none">
                    <select id="viewselect"><option value="1" selected>Columns</option><option value="2">List</option><option value="3">Desktops Fixed Width</option><option value="4">Map</option><option value="5">Desktops</option></select>
                </div>
                <select id="sortselect"><option>Group</option><option>Device</option></select>
                <i id="devListToolbarSettings" role="button" tabindex="0" aria-label="Device view settings">g</i>
            </div>
        </div>
        <div id="xdevices"></div>
    </div>
</body></html>`;

test('hidden legacy toolbar controls are removed from the Tab order in card view and restored for native views', async () => {
    const browser = await chromium.launch(fs.existsSync(chrome) ? { executablePath: chrome, headless: true } : { headless: true });
    try {
        const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        await page.route('http://fixture.invalid/**', route => {
            const url = new URL(route.request().url());
            if (url.pathname.endsWith('/ntwebapps.ashx')) return route.fulfill({ status: 200, contentType: 'application/json', body: '{"apps":[]}' });
            return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
        });
        await page.setContent(markup);
        await page.evaluate(() => {
            window.userinfo = { siteadmin: 0xFFFFFFFF, _id: 'user//admin', name: 'admin' };
            window.features = 0x08000000;
            window.meshes = {};
            window.nodes = { 'node/online': { _id: 'node/online', name: 'Core', conn: 1, rdp: true, nttype: 'windows' } };
        });
        await page.addScriptTag({ content: dashboard });
        await page.waitForFunction(() => document.querySelectorAll('#ntDeviceCards .nt-device-card').length === 1, null, { timeout: 5000 });
        await page.waitForFunction(() => document.getElementById('kvmListToolbar').inert === true, null, { timeout: 5000 });

        const state = await page.evaluate(({ hiddenIds, visibleIds }) => {
            const read = id => {
                const el = document.getElementById(id);
                return {
                    tabindex: el.getAttribute('tabindex'),
                    ariaHidden: el.getAttribute('aria-hidden'),
                    inert: el.inert === true,
                    marker: el.getAttribute('data-nt-toolbar-inert')
                };
            };
            return {
                collapseHidden: document.getElementById('CollapseAllButton').hidden,
                collapseTab: document.getElementById('CollapseAllButton').getAttribute('tabindex'),
                kvmContainer: { inert: document.getElementById('kvmListToolbar').inert, ariaHidden: document.getElementById('kvmListToolbar').getAttribute('aria-hidden') },
                mapContainer: { inert: document.getElementById('devMapToolbar').inert, ariaHidden: document.getElementById('devMapToolbar').getAttribute('aria-hidden') },
                hidden: Object.fromEntries(hiddenIds.map(id => [id, read(id)])),
                visible: Object.fromEntries(visibleIds.map(id => [id, read(id)]))
            };
        }, { hiddenIds, visibleIds });

        assert.equal(state.collapseHidden, true, 'Collapse All is hidden in card view');
        assert.equal(state.collapseTab, '-1');
        assert.deepEqual(state.kvmContainer, { inert: true, ariaHidden: 'true' });
        assert.deepEqual(state.mapContainer, { inert: true, ariaHidden: 'true' });
        for (const id of hiddenIds) {
            assert.equal(state.hidden[id].marker, '1', `${id} marked inert`);
            assert.equal(state.hidden[id].tabindex, '-1', `${id} tabindex -1`);
            assert.equal(state.hidden[id].ariaHidden, 'true', `${id} aria-hidden`);
        }
        for (const id of visibleIds) {
            assert.equal(state.visible[id].marker, null, `${id} left functional`);
            assert.notEqual(state.visible[id].tabindex, '-1', `${id} keeps its tab order`);
            assert.equal(state.visible[id].ariaHidden, null, `${id} not aria-hidden`);
            assert.equal(state.visible[id].inert, false, `${id} not inert`);
        }

        // Real Tab sequence from Select All through the visible toolbar.
        await page.locator('#SelectAllButton').focus();
        const sequence = [await page.evaluate(() => document.activeElement.id)];
        for (let i = 0; i < 12; i++) {
            await page.keyboard.press('Tab');
            sequence.push(await page.evaluate(() => document.activeElement ? (document.activeElement.id || document.activeElement.tagName) : null));
        }
        for (const id of hiddenIds) assert.equal(sequence.includes(id), false, `${id} is not reachable by Tab`);
        assert.equal(sequence.includes('CollapseAllButton'), false, 'Collapse All is not reachable by Tab');
        for (const id of visibleIds) assert.equal(sequence.includes(id), true, `${id} is reachable by Tab: ${sequence.join(' > ')}`);

        // Native desktop preview view restores the KVM toolbar controls.
        await page.evaluate(() => {
            const view = document.getElementById('viewselect');
            view.value = '3';
            view.dispatchEvent(new Event('change', { bubbles: true }));
        });
        await page.waitForFunction(() => document.getElementById('kvmListToolbar').inert === false, null, { timeout: 3000 });
        const kvmRestored = await page.evaluate(() => ({
            connectAllTab: document.getElementById('connectAll').getAttribute('tabindex'),
            connectAllAria: document.getElementById('connectAll').getAttribute('aria-hidden'),
            collapse2Tab: document.getElementById('CollapseAllButton2').getAttribute('tabindex'),
            mapInert: document.getElementById('devMapToolbar').inert,
            mapTab: document.getElementById('mapSearchLocation').getAttribute('tabindex'),
            collapseHidden: document.getElementById('CollapseAllButton').hidden
        }));
        assert.equal(kvmRestored.connectAllTab, null);
        assert.equal(kvmRestored.connectAllAria, null);
        assert.equal(kvmRestored.collapse2Tab, null);
        assert.equal(kvmRestored.mapInert, true);
        assert.equal(kvmRestored.mapTab, '-1');
        assert.equal(kvmRestored.collapseHidden, false);
        await page.locator('#connectAll').focus();
        assert.equal(await page.evaluate(() => document.activeElement.id), 'connectAll');

        // Map view (operator/native view 4) restores only the map toolbar.
        await page.evaluate(() => {
            window.userinfo.siteadmin = 0;
            const view = document.getElementById('viewselect');
            view.value = '4';
            view.dispatchEvent(new Event('change', { bubbles: true }));
        });
        await page.waitForFunction(() => document.getElementById('devMapToolbar').inert === false && document.getElementById('kvmListToolbar').inert === true, null, { timeout: 3000 });
        assert.equal(await page.evaluate(() => document.getElementById('mapSearchLocation').getAttribute('tabindex')), null);
        await page.locator('#mapSearchLocation').focus();
        assert.equal(await page.evaluate(() => document.activeElement.id), 'mapSearchLocation');

        // Returning to card view hides them again.
        await page.evaluate(() => {
            window.userinfo.siteadmin = 0xFFFFFFFF;
            const view = document.getElementById('viewselect');
            view.value = '1';
            view.dispatchEvent(new Event('change', { bubbles: true }));
        });
        await page.waitForFunction(() => document.getElementById('devMapToolbar').inert === true && document.getElementById('CollapseAllButton').hidden === true, null, { timeout: 3000 });
        assert.equal(await page.evaluate(() => document.getElementById('connectAll').getAttribute('tabindex')), '-1');
        assert.deepEqual(errors, []);
        await page.close();
    } finally {
        await browser.close();
    }
});
