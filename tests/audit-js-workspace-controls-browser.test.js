'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const js = fs.readFileSync(path.join(__dirname, '../modules/meshcentral/public/scripts/custom.js'), 'utf8');
const chrome = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const now = Date.now();

const groups = [
    { id: 'ugrp//domain/hr', name: 'HR', desc: 'Human Resources', nodes: [], users: [], apps: [] },
    { id: 'ugrp//domain/ops', name: 'Ops', desc: 'Operations', nodes: [], users: [], apps: [] }
];
const vault = {
    stats: { secrets: 0, boundSecrets: 0, grants: 0, auditEntries: 1 },
    secrets: [],
    audit: [{ ts: now, action: 'reveal', actor: 'user//admin', actorName: '', secretName: 'Admin key' }],
    nodes: [], users: [], groups: [],
    rotation: {
        health: { totals: {} },
        global: { enabled: true, maxAgeDays: 90, discoveryIntervalHours: 24 },
        runs: [],
        discovery: { scan: null, accounts: [], summary: {}, running: false }
    }
};
const access = {
    me: { id: 'user//admin', isAdmin: true },
    pending: [{ id: 1, userId: 'user//admin', userName: '', targetKind: 'node', targetRef: 'x', targetName: 'Node', durationMinutes: 60, createdAt: now, reason: 'test', approvalMode: 'single', approvals: [] }],
    grants: [{ id: 2, userId: 'user//bob', userName: '', targetKind: 'node', targetRef: 'x', targetName: 'Node', grantType: 'approval', active: true, expiresAt: now + 3600000, reason: 'test', grantedByName: '', grantedBy: 'user//admin' }],
    reviews: [{ id: 3, userId: 'user//carol', userName: '', targetKind: 'node', targetRef: 'x', targetName: 'Node', createdAt: now, expiresAt: now + 3600000, reason: 'emg', reviewDueAt: now + 1000 }],
    myGrants: [], myRequests: [],
    policies: { global: null, rows: [] },
    directory: { groups: [], nodes: [], apps: [] }
};
const settings = {
    network: { hostname: 'host', addresses: ['10.0.0.1'], gateway: '10.0.0.254', dns: ['10.0.0.2'], ntpEnabled: true, ntpSynchronized: true, ntpServers: ['pool.ntp.org'], rollbackSeconds: 180 },
    retention: { config: { enabled: false, recordingsDays: 90, sessionAuditDays: 90, vaultAuditDays: 180 } },
    syslog: { destinations: [], categories: [] }
};

const workspaceMarkup = `<!doctype html><html lang="en"><head><base href="http://fixture.invalid/"></head><body>
    <div id="masthead"><div class="masthead-left"></div><div class="masthead-right"><button id="account">Account</button></div></div>
    <div id="notifiyBox">
        <div class="notification" title="Occured at 01/02/2027, 10:00:00 AM">
            <button type="button" data-notification-action="clear">X</button>
            <button type="button" data-notification-action="select">Two factor authentication: Please add two-factor backup codes. If the current factor is lost, there is no way to recover this account.</button>
            <div style="color:gray">1/2/2027, 10:00:00 AM</div>
        </div>
    </div>
    <div id="container">
        <div id="page_leftbar"><nav class="nav flex-column">
            <a class="nav-link" id="LeftMenuMyDevices"><i class="fa-solid fa-computer me-2"></i></a>
            <a class="nav-link" id="LeftMenuMyAccount"><i class="fa-solid fa-user-gear me-2"></i></a>
            <a class="nav-link" id="LeftMenuMyEvents"><i class="fa-solid fa-calendar-alt me-2"></i></a>
            <a class="nav-link" id="LeftMenuMyFiles"><i class="fa-solid fa-folder-open me-2"></i></a>
            <a class="nav-link" id="LeftMenuMyUsers"><i class="fa-solid fa-users me-2"></i></a>
            <a class="nav-link" id="LeftMenuMyServer"><i class="fa-solid fa-server me-2"></i></a>
        </nav></div>
        <div id="column_l">
            <div id="p1">
                <div id="p1title"><span class="fs-4">Devices</span></div>
                <div id="devListToolbarSpan">
                    <div id="devListToolbar">
                        <input id="SelectAllButton" type="button" value="Select All">
                        <input id="SearchInput" type="text" placeholder="Filter">
                        <select id="DevFilterSelect"><option value="0">All</option></select>
                        <input id="RealNameCheckBox" type="checkbox"><label for="RealNameCheckBox">OS Name</label>
                    </div>
                    <div id="kvmListToolbar"></div>
                    <div id="devMapToolbar"></div>
                    <div>
                        <select id="viewselect"><option value="1" selected>Columns</option><option value="2">List</option><option value="3">Desktops</option><option value="4">Map</option><option value="5">Desktops</option></select>
                        <select id="sortselect"><option>Group</option></select>
                        <select id="sizeselect"><option value="0">Small</option></select>
                        <i id="devListToolbarSettings" role="button" tabindex="0" aria-label="Device view settings">g</i>
                    </div>
                </div>
                <div id="xdevices"></div>
            </div>
            <div id="nativeUsers">
                <input id="UserSearchInput" type="search" placeholder="Filter">
                <table><tbody><tr>
                    <td><div><div class="baricon"><input class="UserCheckbox" type="checkbox" value="user//alice"></div>
                    <div onclick="gotoUser('user//alice',false,event)"><div class="baricon"><i></i></div><div><div><span>alice</span></div></div></div></div></td>
                </tr></tbody></table>
            </div>
        </div>
    </div>
</body></html>`;

async function openWorkspace(browser) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('http://fixture.invalid/**', route => {
        const url = new URL(route.request().url());
        const pathname = url.pathname;
        if (pathname === '/') return route.fulfill({ contentType: 'text/html', body: workspaceMarkup });
        let body = {};
        if (pathname.endsWith('/ntwebapps.ashx')) body = { apps: [] };
        else if (pathname.endsWith('/ntdevstatus.ashx')) body = {};
        else if (pathname.endsWith('/ntgroups.ashx')) body = { groups };
        else if (pathname.endsWith('/ntvault.ashx')) body = vault;
        else if (pathname.endsWith('/ntaccess.ashx')) body = access;
        else if (pathname.endsWith('/ntsettings.ashx')) body = settings;
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    });
    await page.goto('http://fixture.invalid/');
    await page.evaluate(() => {
        window.userinfo = { siteadmin: 0xFFFFFFFF, _id: 'user//admin', name: 'admin' };
        window.features = 0x08000000;
        window.xxcurrentView = 1;
        window.sentCommands = [];
        window.meshserver = { send: function (command) { window.sentCommands.push(command); } };
        window.__modal = null;
        window.setModalContent = function (id, title, html) { window.__modal = { id: id, title: title, html: html }; };
        window.showModal = function () {};
    });
    await page.addScriptTag({ content: js });
    await page.waitForFunction(() => !document.body.classList.contains('nt-nav-loading') && !!document.getElementById('LeftMenuSettings'), null, { timeout: 5000 });
    return { page, errors };
}

test('native labels, notification timestamp, Select All announcement and group disclosure semantics', async () => {
    const browser = await chromium.launch(fs.existsSync(chrome) ? { executablePath: chrome, headless: true } : { headless: true });
    try {
        const { page, errors } = await openWorkspace(browser);
        await page.waitForFunction(() => {
            const cb = document.querySelector('.UserCheckbox');
            return document.getElementById('UserSearchInput').getAttribute('aria-label') === 'Search users' &&
                cb && cb.getAttribute('aria-label') === 'Select user alice';
        }, null, { timeout: 4000 });
        const nativeNames = await page.evaluate(() => ({
            userSearch: document.getElementById('UserSearchInput').getAttribute('aria-label'),
            sort: document.getElementById('sortselect').getAttribute('aria-label'),
            size: document.getElementById('sizeselect').getAttribute('aria-label'),
            status: document.getElementById('DevFilterSelect').getAttribute('aria-label'),
            filter: document.getElementById('SearchInput').getAttribute('aria-label'),
            checkbox: document.querySelector('.UserCheckbox').getAttribute('aria-label')
        }));
        assert.deepEqual(nativeNames, {
            userSearch: 'Search users',
            sort: 'Sort devices',
            size: 'Device view size',
            status: 'Filter devices by status',
            filter: 'Filter devices',
            checkbox: 'Select user alice'
        });

        await page.waitForFunction(() => {
            const row = document.querySelector('#notifiyBox .notification');
            const stamp = row && row.querySelector('div:last-child');
            return stamp && stamp.textContent === 'Action required';
        }, null, { timeout: 4000 });
        const notification = await page.evaluate(() => {
            const row = document.querySelector('#notifiyBox .notification');
            return { title: row.getAttribute('title'), stamp: row.querySelector('div:last-child').textContent };
        });
        assert.equal(notification.stamp, 'Action required');
        assert.doesNotMatch(notification.title, /Occured at/);

        // Select All keeps native behavior and announces its pressed state.
        await page.waitForFunction(() => document.getElementById('SelectAllButton').getAttribute('aria-pressed') === 'false', null, { timeout: 3000 });
        await page.evaluate(() => { document.getElementById('SelectAllButton').value = 'Select None'; });
        await page.waitForFunction(() => document.getElementById('SelectAllButton').getAttribute('aria-pressed') === 'true' &&
            /Devices selected/.test((document.getElementById('ntSelectAllAnnouncement') || {}).textContent || ''), null, { timeout: 3000 });
        assert.equal(await page.locator('#SelectAllButton').inputValue(), 'Select None');
        await page.evaluate(() => { document.getElementById('SelectAllButton').value = 'Select All'; });
        await page.waitForFunction(() => document.getElementById('SelectAllButton').getAttribute('aria-pressed') === 'false' &&
            /Selection cleared/.test((document.getElementById('ntSelectAllAnnouncement') || {}).textContent || ''), null, { timeout: 3000 });
        assert.equal(await page.locator('#SelectAllButton').inputValue(), 'Select All');

        // Group expand buttons have unique names, aria-controls and updated state.
        await page.waitForFunction(() => document.querySelectorAll('#ntGroupsSection .nt-group-card').length === 2, null, { timeout: 5000 });
        const groupsState = await page.evaluate(() => Array.from(document.querySelectorAll('#ntGroupsSection .nt-group-expand-btn')).map(button => {
            const bodyId = button.getAttribute('aria-controls');
            const card = button.closest('.nt-group-card');
            const body = bodyId ? document.getElementById(bodyId) : null;
            return {
                label: button.getAttribute('aria-label'),
                expanded: button.getAttribute('aria-expanded'),
                controls: bodyId,
                bodyExists: !!body,
                bodyDisplay: body ? body.style.display : null,
                card: card ? card.getAttribute('data-nt-group-card') : null
            };
        }));
        assert.equal(groupsState.length, 2);
        assert.equal(groupsState[0].label, 'Show devices in HR');
        assert.equal(groupsState[1].label, 'Show devices in Ops');
        assert.notEqual(groupsState[0].controls, groupsState[1].controls);
        for (const group of groupsState) {
            assert.equal(group.bodyExists, true);
            assert.equal(group.expanded, 'false');
        }
        const hrButton = page.locator('#ntGroupsSection .nt-group-card[data-nt-group-card="ugrp//domain/hr"] .nt-group-expand-btn');
        await hrButton.click();
        await page.waitForFunction(() => {
            const button = document.querySelector('#ntGroupsSection .nt-group-card[data-nt-group-card="ugrp//domain/hr"] .nt-group-expand-btn');
            const body = document.getElementById(button.getAttribute('aria-controls'));
            return button.getAttribute('aria-expanded') === 'true' && button.getAttribute('aria-label') === 'Hide devices in HR' &&
                body && body.style.display !== 'none';
        });
        await hrButton.click();
        await page.waitForFunction(() => {
            const button = document.querySelector('#ntGroupsSection .nt-group-card[data-nt-group-card="ugrp//domain/hr"] .nt-group-expand-btn');
            return button.getAttribute('aria-expanded') === 'false' && button.getAttribute('aria-label') === 'Show devices in HR';
        });
        assert.deepEqual(errors, []);
        await page.close();
    } finally {
        await browser.close();
    }
});

test('custom panels expose tab semantics, close labels, corrected copy and formatted user names', async () => {
    const browser = await chromium.launch(fs.existsSync(chrome) ? { executablePath: chrome, headless: true } : { headless: true });
    try {
        const { page, errors } = await openWorkspace(browser);
        const readTabs = selector => page.evaluate(sel => {
            const list = document.querySelector(sel + ' [role="tablist"]');
            const tabs = Array.from(document.querySelectorAll(sel + ' [role="tab"]'));
            return {
                listLabel: list ? list.getAttribute('aria-label') : null,
                tabs: tabs.map(tab => ({
                    text: tab.textContent.replace(/\s+/g, ' ').trim(),
                    selected: tab.getAttribute('aria-selected'),
                    controls: tab.getAttribute('aria-controls'),
                    active: tab.classList.contains('is-active')
                }))
            };
        }, selector);

        // Credential Vault
        await page.locator('#LeftMenuVault').click();
        await page.waitForFunction(() => document.querySelectorAll('#ntVaultPanel .nt-vault-tab').length === 3, null, { timeout: 4000 });
        const vaultTabs = await readTabs('#ntVaultPanel');
        assert.equal(vaultTabs.listLabel, 'Credential Vault sections');
        assert.deepEqual(vaultTabs.tabs.map(tab => [tab.selected, tab.active, tab.controls]), [
            ['true', true, 'ntVaultTabPanel'], ['false', false, 'ntVaultTabPanel'], ['false', false, 'ntVaultTabPanel']
        ]);
        assert.equal(await page.locator('#ntVaultPanel [role="tabpanel"]').getAttribute('aria-labelledby'), 'ntVaultTab-credentials');
        assert.equal(await page.locator('#ntVaultPanel .nt-vault-close').getAttribute('aria-label'), 'Close credential vault');
        assert.equal(await page.locator('#ntVaultSearch').getAttribute('aria-label'), 'Search credentials');
        const vaultText = await page.locator('#ntVaultPanel').textContent();
        assert.equal(vaultText.includes('user//'), false, 'raw user id is formatted in the vault audit trail');
        assert.match(vaultText, /Admin key/);
        await page.locator('#ntVaultPanel [data-nt-vault="tab"][data-tab="history"]').click();
        await page.waitForFunction(() => document.querySelector('#ntVaultPanel [data-nt-vault="tab"][data-tab="history"]').getAttribute('aria-selected') === 'true');
        assert.equal(await page.locator('#ntVaultPanel [role="tabpanel"]').getAttribute('aria-labelledby'), 'ntVaultTab-history');
        assert.equal(new URL(page.url()).hash, '#connect-credential-vault');
        await page.goBack();
        await page.locator('#ntVaultPanel').waitFor({ state: 'hidden' });
        await page.goForward();
        await page.locator('#ntVaultPanel').waitFor({ state: 'visible' });
        await page.locator('#ntVaultPanel .nt-vault-close').click();

        // Access Control
        await page.locator('#LeftMenuAccess').click();
        await page.waitForFunction(() => document.querySelectorAll('#ntAccessPanel .nt-vault-tab').length === 5, null, { timeout: 4000 });
        const accessTabs = await readTabs('#ntAccessPanel');
        assert.equal(accessTabs.listLabel, 'Access control sections');
        assert.equal(accessTabs.tabs[0].selected, 'true');
        assert.equal(accessTabs.tabs[0].controls, 'ntAccTabPanel');
        assert.equal(await page.locator('#ntAccessPanel .nt-vault-close').getAttribute('aria-label'), 'Close access control');
        assert.equal(await page.locator('#ntAccessPanel [role="tabpanel"]').getAttribute('aria-labelledby'), 'ntAccTab-approvals');

        await page.locator('#ntAccessPanel [data-nt-access="tab"][data-tab="approvals"]').click();
        await page.waitForFunction(() => document.querySelector('#ntAccessPanel [data-nt-access="tab"][data-tab="approvals"]').getAttribute('aria-selected') === 'true');
        assert.match(await page.locator('#ntAccessPanel').textContent(), /admin/);
        assert.equal((await page.locator('#ntAccessPanel').textContent()).includes('user//'), false);

        await page.locator('#ntAccessPanel [data-nt-access="tab"][data-tab="grants"]').click();
        await page.waitForFunction(() => document.querySelector('#ntAccessPanel [data-nt-access="tab"][data-tab="grants"]').getAttribute('aria-selected') === 'true');
        const grantsText = await page.locator('#ntAccessPanel').textContent();
        assert.match(grantsText, /bob/);
        assert.match(grantsText, /by admin/);
        assert.equal(grantsText.includes('user//'), false);

        await page.locator('#ntAccessPanel [data-nt-access="tab"][data-tab="reviews"]').click();
        await page.waitForFunction(() => document.querySelector('#ntAccessPanel [data-nt-access="tab"][data-tab="reviews"]').getAttribute('aria-selected') === 'true');
        const reviewsText = await page.locator('#ntAccessPanel').textContent();
        assert.match(reviewsText, /carol/);
        assert.equal(reviewsText.includes('user//'), false);

        await page.locator('#ntAccessPanel [data-nt-access="tab"][data-tab="policies"]').click();
        await page.waitForFunction(() => document.querySelector('#ntAccessPanel [data-nt-access="tab"][data-tab="policies"]').getAttribute('aria-selected') === 'true');
        const policiesText = await page.locator('#ntAccessPanel').textContent();
        assert.match(policiesText, /JIT is off for this scope; access is controlled by Access Groups only\./);
        assert.doesNotMatch(policiesText, /not configured\s+off/i);
        await page.locator('#ntAccessPanel [data-nt-access="edit-policy"][data-scope="global"]').click();
        const policyModal = await page.evaluate(() => {
            const host = document.createElement('div');
            host.innerHTML = window.__modal ? window.__modal.html : '';
            return {
                title: window.__modal ? window.__modal.title : '',
                header: host.querySelector('.nt-access-target') ? host.querySelector('.nt-access-target').textContent.trim() : '',
                text: host.textContent
            };
        });
        assert.equal(policyModal.title, 'Access Policy — Global');
        assert.equal(policyModal.header, 'Global');
        assert.doesNotMatch(policyModal.text, /Global\s+Global/);

        // Settings
        await page.locator('#LeftMenuSettings').click();
        await page.waitForFunction(() => document.querySelectorAll('#ntSettingsPanel .nt-vault-tab').length === 3 &&
            document.getElementById('ntNetHostnameInput') != null, null, { timeout: 4000 });
        const settingsTabs = await readTabs('#ntSettingsPanel');
        assert.equal(settingsTabs.listLabel, 'Settings sections');
        assert.deepEqual(settingsTabs.tabs.map(tab => [tab.selected, tab.active, tab.controls]), [
            ['true', true, 'ntSettingsTabPanel'], ['false', false, 'ntSettingsTabPanel'], ['false', false, 'ntSettingsTabPanel']
        ]);
        assert.equal(await page.locator('#ntSettingsPanel .nt-vault-close').getAttribute('aria-label'), 'Close settings');
        assert.equal(await page.locator('#ntSettingsPanel [role="tabpanel"]').getAttribute('aria-labelledby'), 'ntSettingsTab-network');
        const settingsNames = await page.evaluate(() => ({
            hostname: document.getElementById('ntNetHostnameInput').getAttribute('aria-label'),
            address: document.getElementById('ntNetAddressInput').getAttribute('aria-label'),
            editHost: document.querySelector('[data-nt-settings="edit-hostname"]').getAttribute('aria-label'),
            editAddress: document.querySelector('[data-nt-settings="edit-address"]').getAttribute('aria-label'),
            dnsInput: document.querySelector('#ntSettingsDnsList .nt-settings-dns-input').getAttribute('aria-label'),
            dnsRemove: document.querySelector('#ntSettingsDnsList [data-nt-settings="dns-remove"]').getAttribute('aria-label'),
            dnsAdd: document.querySelector('[data-nt-settings="dns-add"]').getAttribute('aria-label')
        }));
        assert.deepEqual(settingsNames, {
            hostname: 'Hostname',
            address: 'Address',
            editHost: 'Edit hostname',
            editAddress: 'Edit address',
            dnsInput: 'DNS server',
            dnsRemove: 'Remove DNS server',
            dnsAdd: 'Add DNS server'
        });
        await page.locator('#ntSettingsPanel [data-nt-settings="tab"][data-tab="retention"]').click();
        await page.waitForFunction(() => document.querySelector('#ntSettingsPanel [data-nt-settings="tab"][data-tab="retention"]').getAttribute('aria-selected') === 'true');
        assert.equal(await page.locator('#ntSettingsPanel [role="tabpanel"]').getAttribute('aria-labelledby'), 'ntSettingsTab-retention');

        // Session Policy
        await page.locator('#LeftMenuSessionPolicy').click();
        await page.waitForFunction(() => document.querySelectorAll('.nt-policy-tab').length === 3, null, { timeout: 4000 });
        const policyTabs = await page.evaluate(() => ({
            listLabel: document.querySelector('.nt-policy-tabs').getAttribute('aria-label'),
            tabs: Array.from(document.querySelectorAll('.nt-policy-tab')).map(tab => ({
                text: tab.textContent.trim(), selected: tab.getAttribute('aria-selected'),
                controls: tab.getAttribute('aria-controls'), active: tab.classList.contains('is-active')
            })),
            form: {
                id: document.getElementById('ntSessionPolicyForm') && document.getElementById('ntSessionPolicyForm').id,
                role: document.getElementById('ntSessionPolicyForm') && document.getElementById('ntSessionPolicyForm').getAttribute('role'),
                labelledby: document.getElementById('ntSessionPolicyForm') && document.getElementById('ntSessionPolicyForm').getAttribute('aria-labelledby')
            },
            close: document.querySelector('[data-nt-policy-close]').getAttribute('aria-label')
        }));
        assert.equal(policyTabs.listLabel, 'Session policy scope');
        assert.deepEqual(policyTabs.tabs.map(tab => [tab.selected, tab.active, tab.controls]), [
            ['true', true, 'ntSessionPolicyForm'], ['false', false, 'ntSessionPolicyForm'], ['false', false, 'ntSessionPolicyForm']
        ]);
        assert.deepEqual(policyTabs.form, { id: 'ntSessionPolicyForm', role: 'tabpanel', labelledby: 'ntPolicyTab-global' });
        assert.equal(policyTabs.close, 'Close session policy');

        await page.locator('.nt-policy-tab[data-nt-policy-tab="groups"]').click();
        await page.waitForFunction(() => document.querySelector('.nt-policy-tab[data-nt-policy-tab="groups"]').getAttribute('aria-selected') === 'true' &&
            document.getElementById('ntPolicyGroupSearch') != null, null, { timeout: 4000 });
        assert.equal(await page.locator('#ntPolicyGroupSearch').getAttribute('aria-label'), 'Filter access groups');
        await page.locator('.nt-policy-tab[data-nt-policy-tab="devices"]').click();
        await page.waitForFunction(() => document.getElementById('ntPolicyDeviceSearch') != null, null, { timeout: 4000 });
        assert.equal(await page.locator('#ntPolicyDeviceSearch').getAttribute('aria-label'), 'Filter devices');

        assert.deepEqual(errors, []);
        await page.close();
    } finally {
        await browser.close();
    }
});
