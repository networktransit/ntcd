'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const js = fs.readFileSync(path.join(__dirname, '../modules/meshcentral/public/scripts/custom.js'), 'utf8');
const chrome = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const dashboardStart = js.indexOf('/* NT Device status dashboard */');
const dashboardEnd = js.indexOf('/* ============================================================\n   NT Session Policy side panel', dashboardStart);
assert(dashboardStart >= 0 && dashboardEnd > dashboardStart, 'dashboard section exists');
const dashboard = js.slice(dashboardStart, dashboardEnd);

const nodesFixture = {
    'node/online': { _id: 'node/online', name: 'Online Host', conn: 1, rdp: true, nttype: 'windows' },
    'node/offline': { _id: 'node/offline', name: 'Offline Host', conn: 0, rdp: true, nttype: 'windows' },
    'node/ssh': { _id: 'node/ssh', name: 'SSH Host', conn: 0, ssh: true, nttype: 'ssh' },
    'node/warning': { _id: 'node/warning', name: 'Warning Host', conn: 0, warning: true, rdp: true },
    'node/agentless-ok': { _id: 'node/agentless-ok', name: 'Agentless Ready', mtype: 3, nttype: 'linux' },
    'node/agentless-down': { _id: 'node/agentless-down', name: 'Agentless Down', mtype: 3, nttype: 'windows' }
};

const markup = `<!doctype html><html><head><base href="http://fixture.invalid/"></head><body>
    <div id="p1">
        <div id="p1title"><span class="fs-4">Devices</span></div>
        <div id="devListToolbarSpan">
            <div id="devListToolbar">
                <input id="SelectAllButton" type="button" value="Select All">
                <input id="SearchInput" type="text" placeholder="Filter">
                <select id="DevFilterSelect"><option value="0">All</option></select>
            </div>
            <div id="kvmListToolbar"><button type="button">Connect All</button><input id="KvmSearchInput" type="text" placeholder="Filter"></div>
            <div id="devMapToolbar"></div>
            <div>
                <select id="viewselect"><option value="1" selected>Columns</option><option value="2">List</option><option value="3">Desktops</option><option value="5">Desktops</option></select>
                <select id="sortselect"><option>Group</option></select>
                <i id="devListToolbarSettings" tabindex="0" aria-label="Device view settings">g</i>
            </div>
        </div>
        <div id="xdevices"></div>
    </div>
</body></html>`;

async function openDashboard(browser, siteadmin) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    const errors = [], statusRequests = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('http://fixture.invalid/**', route => {
        const url = new URL(route.request().url());
        if (url.pathname.endsWith('/ntwebapps.ashx')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ apps: [] }) });
        if (url.pathname.endsWith('/ntdevstatus.ashx')) {
            statusRequests.push(url.href);
            return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
                'node/agentless-ok': { reachable: true },
                'node/agentless-down': { reachable: false }
            }) });
        }
        return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
    });
    await page.setContent(markup);
    await page.evaluate(({ siteadmin, nodes }) => {
        window.userinfo = { siteadmin, _id: 'user//admin', name: 'admin' };
        window.features = 0x08000000;
        window.meshes = {};
        window.nodes = nodes;
    }, { siteadmin, nodes: nodesFixture });
    await page.addScriptTag({ content: dashboard });
    await page.waitForFunction(() => document.querySelectorAll('#ntDeviceCards .nt-device-card:not(.nt-webapp-card)').length === 6, null, { timeout: 5000 });
    await page.waitForFunction(() => {
        const text = document.getElementById('ntDeviceCards') ? document.getElementById('ntDeviceCards').textContent : '';
        return text.includes('Ready') && text.includes('Unreachable');
    }, null, { timeout: 5000 });
    return { page, errors, statusRequests };
}

function cardInfo() {
    return Array.from(document.querySelectorAll('#ntDeviceCards .nt-device-card:not(.nt-webapp-card)')).map(card => {
        const status = card.querySelector('.nt-device-status');
        const connect = card.querySelector('[data-nt-card-action="connect"]');
        const top = card.querySelector('.nt-device-card-top');
        const box = status ? status.getBoundingClientRect() : { width: 0, height: 0 };
        return {
            id: card.getAttribute('data-nt-card-id'),
            name: card.querySelector('.nt-device-name') ? card.querySelector('.nt-device-name').textContent : '',
            status: status ? status.textContent : null,
            statusClass: status ? status.className : null,
            statusVisible: box.width > 0 && box.height > 0,
            connect: connect ? {
                tag: connect.tagName, disabled: connect.disabled, text: connect.textContent.trim(),
                iconClasses: Array.from(connect.querySelectorAll('i')).map(i => i.className),
                ariaLabel: connect.getAttribute('aria-label'), title: connect.title
            } : null,
            metaChildren: Array.from(card.querySelector('.nt-device-card-meta').children).map(el => ({
                className: el.className, action: el.getAttribute('data-nt-card-action'), text: el.textContent.trim()
            })),
            topTag: top ? top.tagName : null,
            details: !!card.querySelector('[data-nt-card-action="primary-details"]'),
            groups: !!card.querySelector('[data-nt-card-action="groups"]')
        };
    });
}

test('admin device cards show availability, disable offline Connect, keep details/assign and restore focus', async () => {
    const browser = await chromium.launch(fs.existsSync(chrome) ? { executablePath: chrome, headless: true } : { headless: true });
    try {
        const { page, errors, statusRequests } = await openDashboard(browser, 0xFFFFFFFF);
        const cards = await page.evaluate(cardInfo);
        const byId = Object.fromEntries(cards.map(card => [card.id, card]));
        assert.equal(byId['node/online'].status, 'Online');
        assert.match(byId['node/online'].statusClass, /\bis-online\b/);
        assert.equal(byId['node/offline'].status, 'Offline');
        assert.match(byId['node/offline'].statusClass, /\bis-offline\b/);
        assert.equal(byId['node/ssh'].status, 'SSH Ready');
        assert.match(byId['node/ssh'].statusClass, /\bis-ssh\b/);
        assert.equal(byId['node/warning'].status, 'Warning');
        assert.match(byId['node/warning'].statusClass, /\bis-warning\b/);
        assert.equal(byId['node/agentless-ok'].status, 'Ready');
        assert.match(byId['node/agentless-ok'].statusClass, /\bis-agentless-on\b/);
        assert.equal(byId['node/agentless-down'].status, 'Unreachable');
        assert.match(byId['node/agentless-down'].statusClass, /\bis-agentless-off\b/);
        for (const card of cards) assert.equal(card.statusVisible, true, `${card.id} status pill is visible`);

        assert.equal(statusRequests.length >= 1, true, 'agentless status endpoint is used');
        assert.match(statusRequests[0], /ids=node%2Fagentless-ok%2Cnode%2Fagentless-down/);

        assert.equal(byId['node/online'].connect.disabled, false);
        assert.equal(byId['node/online'].connect.text, 'Connect', 'administrator cards label the primary action');
        assert.equal(byId['node/online'].connect.iconClasses.some(c => c.includes('fa-arrow-right-to-bracket')), true);
        assert.equal(byId['node/online'].connect.ariaLabel, 'Connect to Online Host');
        assert.equal(byId['node/online'].connect.title, 'Connect to Online Host');
        assert.equal(byId['node/ssh'].connect.disabled, false);
        assert.equal(byId['node/ssh'].connect.text, 'Connect');
        assert.equal(byId['node/agentless-ok'].connect.disabled, false);
        assert.equal(byId['node/agentless-ok'].connect.text, 'Connect');
        assert.equal(byId['node/offline'].connect.disabled, true, 'offline Connect is disabled');
        assert.equal(byId['node/offline'].connect.text, 'Connect', 'offline Connect keeps the visible label');
        assert.equal(byId['node/offline'].connect.iconClasses.some(c => c.includes('fa-ban')), true);
        assert.equal(byId['node/offline'].connect.ariaLabel, 'Connect to Offline Host unavailable: Offline');
        assert.equal(byId['node/offline'].connect.title, 'Connect unavailable: device is offline');
        assert.equal(byId['node/agentless-down'].connect.disabled, true, 'unreachable Connect is disabled');
        assert.equal(byId['node/agentless-down'].connect.text, 'Connect', 'unreachable Connect keeps the visible label');
        assert.equal(byId['node/agentless-down'].connect.iconClasses.some(c => c.includes('fa-ban')), true);
        assert.equal(byId['node/agentless-down'].connect.ariaLabel, 'Connect to Agentless Down unavailable: Unreachable');

        for (const card of cards) {
            assert.equal(card.details, true, `${card.id} keeps admin details action`);
            assert.equal(card.groups, true, `${card.id} keeps admin assign action`);
            const last = card.metaChildren[card.metaChildren.length - 1];
            assert.equal(last.action, 'connect', `${card.id} Connect is the last meta action`);
            assert.match(last.className, /\bnt-device-connect\b/);
            const connectIndex = card.metaChildren.findIndex(child => child.action === 'connect');
            const groupsIndex = card.metaChildren.findIndex(child => child.action === 'groups');
            assert.ok(groupsIndex >= 0 && groupsIndex < connectIndex, `${card.id} admin edit action precedes Connect`);
            assert.equal(card.metaChildren.filter(child => child.action === 'connect').length, 1, `${card.id} single Connect action`);
        }

        await page.evaluate(() => {
            window.__calls = [];
            window.gotoDevice = (id, panel) => window.__calls.push('details:' + id + ':' + panel);
            window.ntAssignDeviceGroups = node => window.__calls.push('groups:' + node._id);
            window.p10guacd = id => window.__calls.push('connect:' + id);
        });
        await page.locator('[data-nt-card-id="node/offline"] [data-nt-card-action="primary-details"]').click();
        await page.locator('[data-nt-card-id="node/offline"] [data-nt-card-action="groups"]').click();
        await page.evaluate(() => {
            const connect = document.querySelector('[data-nt-card-id="node/offline"] [data-nt-card-action="connect"]');
            connect.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
        });
        assert.deepEqual(await page.evaluate(() => window.__calls), ['details:node/offline:10', 'groups:node/offline']);

        assert.equal(await page.locator('#ntGroupsSearch').getAttribute('aria-label'), 'Search access groups');

        // Focus restoration survives the periodic card rebuild.
        await page.locator('[data-nt-card-id="node/online"] [data-nt-card-action="connect"]').focus();
        await page.evaluate(() => { window.nodes['node/online'].name = 'Online Host Renamed'; });
        await page.waitForFunction(() => {
            const name = document.querySelector('[data-nt-card-id="node/online"] .nt-device-name');
            return name && name.textContent === 'Online Host Renamed';
        }, null, { timeout: 5000 });
        assert.equal(await page.evaluate(() => document.activeElement && document.activeElement.getAttribute('data-nt-card-action')), 'connect');
        assert.equal(await page.evaluate(() => {
            const el = document.activeElement;
            return !!(el && el.closest && el.closest('[data-nt-card-id="node/online"]'));
        }), true);
        assert.deepEqual(errors, []);
        await page.close();
    } finally {
        await browser.close();
    }
});

test('operator offline cards have no primary action and Connect does not fire', async () => {
    const browser = await chromium.launch(fs.existsSync(chrome) ? { executablePath: chrome, headless: true } : { headless: true });
    try {
        const { page, errors } = await openDashboard(browser, 0);
        assert.equal(await page.locator('#devListToolbar > :first-child').getAttribute('id'), 'SearchInput');
        assert.equal(await page.locator('#kvmListToolbar > :first-child').getAttribute('id'), 'KvmSearchInput');
        const cards = await page.evaluate(cardInfo);
        const byId = Object.fromEntries(cards.map(card => [card.id, card]));
        assert.equal(byId['node/online'].topTag, 'BUTTON');
        assert.equal(byId['node/online'].connect.disabled, false);
        assert.equal(byId['node/offline'].topTag, 'DIV', 'offline card is not a primary Connect action');
        assert.equal(byId['node/offline'].connect.disabled, true);
        assert.equal(byId['node/agentless-down'].topTag, 'DIV');
        assert.equal(byId['node/agentless-down'].connect.disabled, true);
        assert.equal(byId['node/offline'].details, false, 'operators keep no admin details action');
        assert.equal(byId['node/offline'].groups, false, 'operators keep no admin assign action');
        for (const card of cards) {
            assert.equal(card.connect.text, 'Connect', `${card.id} shows a visible Connect label`);
            const last = card.metaChildren[card.metaChildren.length - 1];
            assert.equal(last.action, 'connect', `${card.id} operator Connect is the last meta action`);
            assert.equal(card.metaChildren.filter(child => child.action === 'connect').length, 1);
        }
        assert.equal(byId['node/online'].connect.iconClasses.some(c => c.includes('fa-arrow-right-to-bracket')), true);

        await page.evaluate(() => {
            window.__calls = [];
            window.p10guacd = id => window.__calls.push('connect:' + id);
            window.gotoDevice = id => window.__calls.push('details:' + id);
        });
        await page.locator('[data-nt-card-id="node/offline"] .nt-device-name').click();
        assert.deepEqual(await page.evaluate(() => window.__calls), [], 'offline card click does not connect');
        await page.locator('[data-nt-card-id="node/online"] [data-nt-card-action="connect"]').click();
        assert.deepEqual(await page.evaluate(() => window.__calls), ['connect:node/online']);
        await page.locator('#viewselect').selectOption('3');
        assert.equal(await page.locator('#devListToolbar').evaluate(el => el.inert), true);
        assert.equal(await page.locator('#kvmListToolbar').evaluate(el => el.inert), false);
        await page.locator('#viewselect').selectOption('1');
        assert.equal(await page.locator('#devListToolbar').evaluate(el => el.inert), false);
        assert.equal(await page.locator('#kvmListToolbar').evaluate(el => el.inert), true);
        assert.deepEqual(errors, []);
        await page.close();
    } finally {
        await browser.close();
    }
});
