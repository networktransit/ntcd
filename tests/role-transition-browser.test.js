'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const chrome = process.env.NTCD_CHROME ||
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const js = fs.readFileSync(path.join(__dirname, '../modules/meshcentral/public/scripts/custom.js'), 'utf8');
const css = fs.readFileSync(path.join(__dirname, '../modules/meshcentral/public/styles/custom.css'), 'utf8');

test('role transitions preserve native visibility while role and admin binding gates apply', async () => {
    const browser = await chromium.launch(fs.existsSync(chrome) ? { executablePath: chrome } : {});
    const page = await browser.newPage({ viewport: { width: 1500, height: 900 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    try {
        await page.route('http://fixture.invalid/**', route => route.fulfill({ status: 200, contentType: 'application/json', body: '{}' }));
        await page.setContent(`<base href="http://fixture.invalid/"><style>${css}</style><body>
            <div id="page_leftbar"><nav>
            <a class="nav-link" id="LeftMenuMyDevices">Devices</a>
            <a class="nav-link" id="LeftMenuMyAccount">Account</a>
            <a class="nav-link" id="LeftMenuMyEvents">Events</a>
            <a class="nav-link" id="LeftMenuMyFiles">Files</a>
            <a class="nav-link" id="LeftMenuMyUsers">Users</a>
            <a class="nav-link" id="LeftMenuMyServer">Server</a>
            <a class="nav-link" id="LeftMenuRecordedEvents">Audit</a>
            </nav></div><div id="MainMenuSpan"><table><tr>
            <td id="MainMenuMyDevices">Devices</td><td id="MainMenuMyAccount">Account</td>
            <td id="MainMenuMyEvents">Events</td><td id="MainMenuMyFiles">Files</td>
            <td id="MainMenuMyUsers">Users</td><td id="MainMenuMyServer">Server</td>
            </tr></table></div><button id="AddDevicesButton">Add Devices</button>
            <a id="termsLinkFooter">Terms</a></body>`);
        await page.evaluate(() => {
            window.features = 0x08000000;
            // Equivalent to MeshCentral's QV style writes; no native permissions are simulated.
            window.QV = (id, visible) => { const el = document.getElementById(id); if (el) el.style.display = visible ? '' : 'none'; };
        });
        await page.addScriptTag({ content: js });
        const state = id => page.locator('#' + id).evaluate(el => ({
            inline: el.style.display,
            display: getComputedStyle(el).display,
            visible: getComputedStyle(el).visibility
        }));
        const setRole = async role => {
            await page.evaluate(value => { window.userinfo = value === null ? null : { siteadmin: value }; }, role);
            if (role === null) {
                await page.waitForFunction(() => !document.body.classList.contains('nt-role-resolved'));
            } else {
                await page.waitForFunction(value => {
                    const body = document.body.classList;
                    return body.contains('nt-role-resolved') &&
                        body.contains('nt-operator-view') === (value === 0) &&
                        body.contains('nt-auditor') === (value === 2560) &&
                        body.contains('nt-full-admin') === (value === 0xFFFFFFFF);
                }, role);
            }
        };
        const bindAdmin = () => page.evaluate(() => {
            for (const [id, attr] of [
                ['LeftMenuRecordedEvents', 'data-nt-recordings-bound'],
                ['LeftMenuSessionPolicy', 'data-nt-policy-nav'],
                ['LeftMenuLiveSessions', 'data-nt-live-nav'],
                ['LeftMenuVault', 'data-nt-vault-bound'],
                ['LeftMenuAccess', 'data-nt-access-bound'],
                ['LeftMenuSettings', 'data-nt-settings-bound']
            ]) { const el = document.getElementById(id); if (el) el.setAttribute(attr, '1'); }
        });
        const settled = () => page.waitForFunction(() => !document.body.classList.contains('nt-nav-loading'));

        assert.equal((await state('LeftMenuMyUsers')).display, 'none', 'unresolved is fail-closed');
        await setRole(0);
        await settled();
        for (const id of ['LeftMenuMyAccount', 'LeftMenuMyEvents', 'LeftMenuMyFiles', 'LeftMenuMyUsers', 'LeftMenuMyServer',
            'LeftMenuRecordedEvents', 'MainMenuMyAccount', 'MainMenuMyEvents', 'MainMenuMyFiles',
            'MainMenuMyUsers', 'MainMenuMyServer', 'AddDevicesButton']) {
            const item = await state(id);
            assert.equal(item.display, 'none', id + ' operator hidden');
            assert.equal(item.inline, '', id + ' native inline state untouched');
        }
        // QV updates while operator CSS hides the element must survive role changes.
        await page.evaluate(() => { QV('LeftMenuMyUsers', false); QV('MainMenuMyUsers', false); QV('AddDevicesButton', false); });
        await setRole(8);
        await settled();
        for (const id of ['LeftMenuMyUsers', 'MainMenuMyUsers', 'AddDevicesButton']) {
            assert.equal((await state(id)).inline, 'none', id + ' native QV hide survives');
            assert.equal((await state(id)).display, 'none');
        }
        await page.evaluate(() => { QV('LeftMenuMyUsers', true); QV('MainMenuMyUsers', true); QV('AddDevicesButton', true); });
        for (const id of ['LeftMenuMyUsers', 'MainMenuMyUsers', 'AddDevicesButton']) assert.notEqual((await state(id)).display, 'none', id + ' native QV reveal respected');

        await setRole(0);
        await settled();
        await page.evaluate(() => { QV('LeftMenuRecordedEvents', true); QV('LeftMenuMyFiles', false); });
        await setRole(2560);
        await settled();
        assert.notEqual((await state('LeftMenuRecordedEvents')).display, 'none', 'auditor audit allowed by recording feature');
        assert.equal((await state('LeftMenuMyUsers')).display, 'none', 'auditor user navigation hidden');
        await page.evaluate(() => { QV('LeftMenuRecordedEvents', false); });
        await setRole(0);
        await settled();
        await setRole(2560);
        await settled();
        assert.equal((await state('LeftMenuRecordedEvents')).display, 'none', 'native audit hide retained');
        await page.evaluate(() => { QV('LeftMenuRecordedEvents', true); window.features = 0; });
        await page.waitForFunction(() => !document.body.classList.contains('nt-audit-available'));
        assert.equal((await state('LeftMenuRecordedEvents')).display, 'none', 'feature gate retained');
        await page.evaluate(() => { window.features = 0x08000000; });
        await page.waitForFunction(() => document.body.classList.contains('nt-audit-available'));

        await setRole(0);
        await settled();
        await setRole(0xFFFFFFFF);
        assert.equal(await page.evaluate(() => document.body.classList.contains('nt-nav-loading')), true, 'admin binding gate re-established');
        await page.waitForSelector('#LeftMenuSettings', { state: 'attached' });
        await bindAdmin();
        await settled();
        assert.notEqual((await state('LeftMenuMyUsers')).display, 'none');
        assert.notEqual((await state('AddDevicesButton')).display, 'none');
        assert.notEqual((await state('termsLinkFooter')).display, 'none');
        assert.equal((await state('LeftMenuMyFiles')).inline, 'none', 'native hide retained through admin transition');
        await setRole(0);
        await settled();
        await setRole(null);
        assert.equal((await state('LeftMenuMyUsers')).display, 'none', 'lost role fails closed');
        assert.deepEqual(errors, [], 'candidate script should not throw in this fixture');
    } finally {
        await page.close();
        await browser.close();
    }
});
