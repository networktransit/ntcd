'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');

// Point this at an installed Playwright package when running outside this Mac.
const playwright = require('playwright');
const chrome = process.env.NTCD_CHROME ||
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const publicDir = path.join(__dirname, '../modules/meshcentral/public');
const src = fs.readFileSync(path.join(publicDir, 'scripts/custom.js'), 'utf8');
const css = fs.readFileSync(path.join(publicDir, 'styles/custom.css'), 'utf8');
const start = src.indexOf('/* A device-scoped operator lands');
const end = src.indexOf('/* Responsive full-admin navigation:', start);
assert(start >= 0 && end > start, 'role navigation section exists');
const roleScript = src.slice(start, end);

test('head-loaded role gate precedes startup and reveals each resolved role', async () => {
    const browser = await playwright.chromium.launch(fs.existsSync(chrome) ? { executablePath: chrome } : {});
    try {
        for (const role of [0, 2, 8, 512, 2048, 2560, 2561, 0xFFFFFFFF]) {
            for (const early of [false, true]) {
                const page = await browser.newPage();
                try {
                    const initialRole = early ? `window.userinfo={siteadmin:${role}};` : '';
                    await page.setContent(`<html><head><style>${css}</style><script>
                        window.headBodyAbsent = !document.body;
                        window.features = 0x08000000;
                        ${initialRole}
                        ${roleScript}
                        </script></head><body onload="window.atStartup={
                            gate:document.body.classList.contains('nt-nav-loading'),
                            userVisibility:getComputedStyle(document.getElementById('LeftMenuMyUsers')).display
                        }"><div id="page_leftbar"><nav>
                        <a id="LeftMenuMyDevices">Devices</a>
                        <a id="LeftMenuMyEvents">Events</a>
                        <a id="LeftMenuMyUsers">Users</a>
                        </nav></div></body></html>`);
                    assert.equal(await page.evaluate(() => window.headBodyAbsent), true);
                    const startup = await page.evaluate(() => window.atStartup);
                    if (!early) {
                        assert.equal(startup.gate, true, `role ${role}: gate at startup`);
                        assert.equal(startup.userVisibility, 'none', `role ${role}: no pre-role user link`);
                        await page.evaluate(value => { window.userinfo = { siteadmin: value }; }, role);
                    }
                    if (role === 0xFFFFFFFF) {
                        await page.waitForSelector('#LeftMenuSettings', { state: 'attached' });
                        await page.evaluate(() => {
                            for (const [id, attr] of [
                                ['LeftMenuRecordedEvents', 'data-nt-recordings-bound'],
                                ['LeftMenuSessionPolicy', 'data-nt-policy-nav'],
                                ['LeftMenuLiveSessions', 'data-nt-live-nav'],
                                ['LeftMenuVault', 'data-nt-vault-bound'],
                                ['LeftMenuAccess', 'data-nt-access-bound'],
                                ['LeftMenuSettings', 'data-nt-settings-bound']
                            ]) document.getElementById(id).setAttribute(attr, '1');
                        });
                    }
                    await page.waitForFunction(() => !document.body.classList.contains('nt-nav-loading'), null, { timeout: 2500 });
                    const result = await page.evaluate(() => ({
                        classes: document.body.className,
                        users: document.getElementById('LeftMenuMyUsers').style.display
                    }));
                    assert.equal(result.classes.includes('nt-full-admin'), role === 0xFFFFFFFF);
                    assert.equal(result.classes.includes('nt-auditor'), role === 2560);
                    assert.equal(result.classes.includes('nt-operator-view'), role === 0);
                    assert.equal(result.users, '', 'role decoration does not mutate native inline visibility');
                } finally {
                    await page.close();
                }
            }
        }
        const page = await browser.newPage();
        try {
            await page.setContent(`<html><head><script>
                window.headBodyAbsent = !document.body;
                ${roleScript}
                </script></head><body class="login" onload="window.startClass=document.body.className"></body></html>`);
            assert.equal(await page.evaluate(() => window.headBodyAbsent), true);
            assert.equal(await page.evaluate(() => window.startClass), 'login');
        } finally {
            await page.close();
        }
    } finally {
        await browser.close();
    }
});

test('stylesheet hides unresolved navigation during parser streaming and without JavaScript', async () => {
    const snapshotViews = path.join(__dirname, '../modules/meshcentral/views');
    for (const name of ['default.handlebars', 'default-min.handlebars', 'default3.handlebars', 'default3-min.handlebars']) {
        const template = fs.readFileSync(path.join(snapshotViews, name), 'utf8').toLowerCase();
        const cssTag = template.indexOf('{{{customcsstags}}}');
        const jsTag = template.indexOf('{{{customjstags}}}');
        const body = template.indexOf('<body');
        assert(cssTag >= 0 && cssTag < jsTag && jsTag < body, name + ' head asset ordering');
    }
    let pending;
    const server = http.createServer((req, res) => {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
        res.write(`<html><head><style>${css}</style><script>
            window.headBodyAbsent = !document.body;
            window.features = 0x08000000;
            ${roleScript}
            </script></head><body><div id="page_leftbar"><nav>
            <a id="LeftMenuMyDevices">Devices</a><a id="LeftMenuMyEvents">Events</a>
            <a id="LeftMenuMyUsers">Users</a></nav></div>
            <div id="MainMenuSpan"><table><tr><td id="MainMenuMyDevices">Devices</td>
            <td id="MainMenuMyUsers">Users</td></tr></table></div>
            <button id="AddDevicesButton">Add</button><div id="parser-sentinel">Loading</div>`);
        pending = res;
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const browser = await playwright.chromium.launch(fs.existsSync(chrome) ? { executablePath: chrome } : {});
    try {
        for (const role of [0, 2, 8, 512, 2048, 2560, 2561, 0xFFFFFFFF, null]) {
            const context = await browser.newContext({ javaScriptEnabled: role !== null });
            const page = await context.newPage();
            try {
                await page.goto(`http://127.0.0.1:${server.address().port}/`, { waitUntil: 'commit' });
                await page.waitForSelector('#parser-sentinel', { state: 'attached' });
                const before = await page.evaluate(() => ({
                    ready: document.readyState,
                    role: document.body.classList.contains('nt-role-resolved'),
                    loading: document.body.classList.contains('nt-nav-loading'),
                    users: getComputedStyle(document.getElementById('LeftMenuMyUsers')).display,
                    topUsers: getComputedStyle(document.getElementById('MainMenuMyUsers')).display,
                    add: getComputedStyle(document.getElementById('AddDevicesButton')).display
                }));
                assert.equal(before.ready, 'loading');
                assert.equal(before.role, false);
                assert.equal(before.loading, false, 'CSS must work before DOMContentLoaded gate');
                assert.equal(before.users, 'none');
                assert.equal(before.topUsers, 'none');
                assert.equal(before.add, 'none');
                pending.end('</body></html>');
                await page.waitForLoadState('domcontentloaded');
                if (role === null) {
                    assert.equal(await page.locator('#LeftMenuMyUsers').evaluate(el => getComputedStyle(el).display), 'none');
                    continue;
                }
                await page.evaluate(value => { window.userinfo = { siteadmin: value }; }, role);
                await page.waitForFunction(() => document.body.classList.contains('nt-role-resolved'));
                if (role === 0xFFFFFFFF) {
                    assert.equal(await page.evaluate(() => document.body.classList.contains('nt-nav-loading')), true);
                    await page.waitForSelector('#LeftMenuSettings', { state: 'attached' });
                    await page.evaluate(() => {
                        for (const [id, attr] of [
                            ['LeftMenuRecordedEvents', 'data-nt-recordings-bound'],
                            ['LeftMenuSessionPolicy', 'data-nt-policy-nav'],
                            ['LeftMenuLiveSessions', 'data-nt-live-nav'],
                            ['LeftMenuVault', 'data-nt-vault-bound'],
                            ['LeftMenuAccess', 'data-nt-access-bound'],
                            ['LeftMenuSettings', 'data-nt-settings-bound']
                        ]) document.getElementById(id).setAttribute(attr, '1');
                    });
                }
                await page.waitForFunction(() => !document.body.classList.contains('nt-nav-loading'), null, { timeout: 2500 });
                const after = await page.evaluate(() => ({
                    classes: document.body.className,
                    usersInline: document.getElementById('LeftMenuMyUsers').style.display
                }));
                assert.equal(after.classes.includes('nt-operator-view'), role === 0);
                assert.equal(after.classes.includes('nt-auditor'), role === 2560);
                assert.equal(after.classes.includes('nt-full-admin'), role === 0xFFFFFFFF);
                assert.equal(after.usersInline, '', 'role decoration does not mutate native inline visibility');
            } finally {
                if (pending && !pending.writableEnded) pending.end('</body></html>');
                await context.close();
            }
        }
        const login = await browser.newPage({ javaScriptEnabled: false });
        try {
            await login.setContent(`<style>${css}</style><body class="login"><button id="AddDevicesButton">Login</button></body>`);
            assert.notEqual(await login.locator('#AddDevicesButton').evaluate(el => getComputedStyle(el).display), 'none');
        } finally { await login.close(); }
    } finally {
        await browser.close();
        await new Promise(resolve => server.close(resolve));
    }
});
