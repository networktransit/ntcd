'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const js = fs.readFileSync(path.join(__dirname, '../modules/meshcentral/public/scripts/custom.js'), 'utf8');
const chrome = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

const expectedOrder = [
    'LeftMenuMyDevices', 'LeftMenuMyEvents', 'LeftMenuRecordedEvents', 'LeftMenuMyFiles',
    'LeftMenuSessionPolicy', 'LeftMenuLiveSessions', 'LeftMenuVault', 'LeftMenuAccess',
    'LeftMenuMyUsers', 'LeftMenuSettings', 'LeftMenuMyAccount', 'LeftMenuMyServer'
];
const expectedLabels = {
    LeftMenuMyDevices: 'All Devices',
    LeftMenuMyEvents: 'Summary',
    LeftMenuRecordedEvents: 'Session Audit',
    LeftMenuSessionPolicy: 'Session Policy',
    LeftMenuLiveSessions: 'Live Sessions',
    LeftMenuMyFiles: 'My Files',
    LeftMenuVault: 'Credential Vault',
    LeftMenuAccess: 'Access Control',
    LeftMenuMyUsers: 'Users Account',
    LeftMenuSettings: 'Settings',
    LeftMenuMyAccount: 'Account',
    LeftMenuMyServer: 'My Server'
};

test('sidebar renders text spans in the approved order with aria-current, Primary landmark and workspace titles', async () => {
    const browser = await chromium.launch(fs.existsSync(chrome) ? { executablePath: chrome, headless: true } : { headless: true });
    try {
        const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        await page.route('http://fixture.invalid/**', route => {
            const url = new URL(route.request().url());
            const pathname = url.pathname;
            if (pathname.endsWith('/ntgroups.ashx')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ groups: [] }) });
            if (pathname.endsWith('/ntwebapps.ashx')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ apps: [] }) });
            return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
        });
        await page.setContent(`<!doctype html><html lang="en"><head><base href="http://fixture.invalid/"></head><body>
            <div id="masthead"><div class="masthead-left"></div><div class="masthead-right"><button id="account">Account</button></div></div>
            <div id="container">
                <div id="page_leftbar"><nav class="nav flex-column">
                    <a class="nav-link" id="LeftMenuMyDevices"><i class="fa-solid fa-computer me-2"></i></a>
                    <a class="nav-link" id="LeftMenuMyAccount"><i class="fa-solid fa-user-gear me-2"></i></a>
                    <a class="nav-link" id="LeftMenuMyEvents"><i class="fa-solid fa-calendar-alt me-2"></i></a>
                    <a class="nav-link" id="LeftMenuMyFiles" style="display:none"><i class="fa-solid fa-folder-open me-2"></i></a>
                    <a class="nav-link" id="LeftMenuMyUsers"><i class="fa-solid fa-users me-2"></i></a>
                    <a class="nav-link" id="LeftMenuMyServer"><i class="fa-solid fa-server me-2"></i></a>
                </nav></div>
                <div id="column_l"></div>
            </div>
        </body></html>`);
        await page.evaluate(() => {
            window.userinfo = { siteadmin: 0xFFFFFFFF, _id: 'user//admin', name: 'admin' };
            window.features = 0x08000000;
            window.xxcurrentView = 1;
            window.meshserver = { send() {}, onMessage() {} };
        });
        await page.addScriptTag({ content: js });
        await page.waitForFunction(() => {
            if (document.body.classList.contains('nt-nav-loading')) return false;
            return ['LeftMenuMyDevices', 'LeftMenuMyEvents', 'LeftMenuRecordedEvents', 'LeftMenuMyFiles',
                'LeftMenuSessionPolicy', 'LeftMenuLiveSessions', 'LeftMenuVault', 'LeftMenuAccess',
                'LeftMenuMyUsers', 'LeftMenuSettings', 'LeftMenuMyAccount', 'LeftMenuMyServer']
                .every(id => !!document.getElementById(id));
        }, null, { timeout: 5000 });

        const nav = await page.evaluate(() => ({
            order: Array.from(document.querySelectorAll('#page_leftbar nav > a')).map(link => link.id),
            items: Array.from(document.querySelectorAll('#page_leftbar nav > a')).map(link => {
                const span = link.querySelector('.nt-nav-text');
                return {
                    id: link.id,
                    text: span ? span.textContent : null,
                    spanTag: span ? span.tagName : null,
                    hasClass: link.classList.contains('nt-has-nav-text'),
                    aria: link.getAttribute('aria-label'),
                    title: link.title,
                    ariaCurrent: link.getAttribute('aria-current')
                };
            }),
            navLabel: document.querySelector('#page_leftbar nav').getAttribute('aria-label'),
            headings: document.querySelectorAll('#ntPageHeading').length,
            heading: document.getElementById('ntPageHeading') && {
                tag: document.getElementById('ntPageHeading').tagName,
                text: document.getElementById('ntPageHeading').textContent,
                className: document.getElementById('ntPageHeading').className
            },
            title: document.title,
            filesDisplay: document.getElementById('LeftMenuMyFiles').style.display
        }));
        assert.deepEqual(nav.order, expectedOrder);
        assert.equal(nav.navLabel, 'Primary');
        for (const item of nav.items) {
            assert.equal(item.spanTag, 'SPAN', `${item.id} has a real span`);
            assert.equal(item.text, expectedLabels[item.id], `${item.id} text`);
            assert.equal(item.hasClass, true, `${item.id} has nt-has-nav-text`);
            assert.equal(item.aria, expectedLabels[item.id], `${item.id} aria-label`);
            assert.equal(item.title, expectedLabels[item.id], `${item.id} title`);
        }
        assert.equal(nav.items.find(item => item.id === 'LeftMenuMyDevices').ariaCurrent, 'page');
        for (const item of nav.items.filter(item => item.id !== 'LeftMenuMyDevices')) assert.equal(item.ariaCurrent, null);
        assert.equal(nav.headings, 1);
        assert.deepEqual(nav.heading, { tag: 'H1', text: 'All Devices', className: 'visually-hidden' });
        assert.equal(nav.title, 'All Devices — Connect');
        assert.equal(nav.filesDisplay, 'none', 'hidden permission item is preserved in place');

        async function navigate(view, expectedId, expectedText) {
            await page.evaluate(v => {
                window.xxcurrentView = v;
                window.ntSyncActiveNav();
            }, view);
            const state = await page.evaluate(() => ({
                title: document.title,
                heading: document.getElementById('ntPageHeading').textContent,
                active: Array.from(document.querySelectorAll('#page_leftbar [aria-current="page"]')).map(el => el.id)
            }));
            assert.equal(state.title, expectedText + ' — Connect');
            assert.equal(state.heading, expectedText);
            assert.deepEqual(state.active, [expectedId]);
        }
        await navigate(53, 'LeftMenuMyEvents', 'Summary');
        await navigate(52, 'LeftMenuRecordedEvents', 'Session Audit');
        await navigate(4, 'LeftMenuMyUsers', 'Users Account');
        await navigate(2, 'LeftMenuMyAccount', 'Account');

        // A custom overlay workspace takes over the active item and title.
        await page.evaluate(() => {
            const panel = document.createElement('section');
            panel.id = 'ntSessionPolicyPanel';
            panel.style.display = 'block';
            document.body.appendChild(panel);
            window.ntSyncActiveNav();
        });
        assert.equal(await page.title(), 'Session Policy — Connect');
        assert.equal(await page.locator('#ntPageHeading').textContent(), 'Session Policy');
        assert.deepEqual(await page.evaluate(() => Array.from(document.querySelectorAll('#page_leftbar [aria-current="page"]')).map(el => el.id)), ['LeftMenuSessionPolicy']);
        await page.evaluate(() => {
            document.getElementById('ntSessionPolicyPanel').style.display = 'none';
            window.xxcurrentView = 1;
            window.ntSyncActiveNav();
        });
        assert.equal(await page.title(), 'All Devices — Connect');
        assert.deepEqual(errors, []);
        await page.close();
    } finally {
        await browser.close();
    }
});
