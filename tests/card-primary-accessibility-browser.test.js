'use strict';
// Exercise real card and summary handlers in Chrome with all connections stubbed.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { chromium } = require('playwright');
const src = fs.readFileSync('modules/meshcentral/public/scripts/custom.js', 'utf8');
function between(start, end) {
    const a = src.indexOf(start), b = src.indexOf(end, a);
    assert(a >= 0 && b > a);
    return src.slice(a, b);
}
const cards = between('    function render(list) {', '    // ---- NTCD Groups tab:');
const summary = between('    function ensureEventsSubMenu() {', '    function ensureNavLabels() {');
(async () => {
    const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' });
    try {
        const page = await browser.newPage();
        await page.setContent('<button id="elsewhere">Elsewhere</button><main id="p1"><div id="xdevices"></div></main><table id="EventsSubMenu"><tr></tr></table>');
        await page.addScriptTag({ content: `
            var admin=false, full=false, deviceGroupTab='all', lastSignature='', calls=[];
            var ntWebApps=[{id:'app-one',name:'Portal',url:'https://example.invalid'}];
            function isAdminUser(){return admin} function isFullAdminUser(){return full}
            function osInfo(){return {key:'linux',icon:'x',style:'x',label:'Linux'}}
            function isAgentless(n){return !!n.connectable} function displayIcon(){return 'x'}
            function makeIcon(){return document.createElement('i')} function escapeText(s){return s}
            function displayAddress(){return 'host'} function allNodes(){return window.testNodes}
            function deviceGroupKey(){return 'linux'} function renderServerStatistics(){}
            function renderGroupsSection(){} function filteredWebApps(a){return a}
            function connectToNode(){calls.push('device-connect')} function openWebApp(){calls.push('app-connect')}
            function openWebAppGeneral(){calls.push('app-details')} function renderWebAppGroupsDialog(){calls.push('app-groups')}
            function refresh(){} window.gotoDevice=()=>calls.push('device-details');
            window.ntAssignDeviceGroups=()=>calls.push('device-groups');
            window.go=()=>calls.push('summary'); var SUMMARY_VIEW=99;
            window.testNodes=[{_id:'one',name:'Device',connectable:true},{_id:'two',name:'Unavailable'}];
            ${cards} ${summary}
            window.draw=(a,f)=>{admin=a;full=f;calls=[];render(testNodes);ensureEventsSubMenu()};
        ` });
        for (const [admin, full] of [[true, true], [false, false], [true, false]]) {
            await page.evaluate(([a, f]) => draw(a, f), [admin, full]);
            const device = page.locator('.nt-device-card:not(.nt-webapp-card)').first();
            const app = page.locator('.nt-webapp-card');
            for (const [card, expected] of [[device, admin ? 'device-details' : 'device-connect'], [app, full ? 'app-details' : 'app-connect']]) {
                for (const key of ['Enter', 'Space']) {
                    await page.evaluate(() => calls=[]);
                    await card.locator('.nt-device-card-top').focus();
                    await page.keyboard.press(key);
                    assert.deepEqual(await page.evaluate(() => calls), [expected]);
                }
                await page.evaluate(() => calls=[]);
                await card.locator('.nt-device-name').click();
                assert.deepEqual(await page.evaluate(() => calls), [expected]);
                assert.equal(await card.locator('button button, [role=button] button').count(), 0);
                for (const action of ['click', 'Enter', 'Space']) {
                    await page.evaluate(() => calls=[]);
                    const connect = card.locator('[data-nt-card-action="connect"]');
                    assert.equal(await connect.count(), 1, 'card has one Connect action');
                    if (action === 'click') await connect.click(); else await connect.press(action);
                    assert.deepEqual(await page.evaluate(() => calls), [card === device ? 'device-connect' : 'app-connect']);
                }
            }
            if (admin) {
                await page.evaluate(() => calls=[]);
                await device.locator('.nt-device-edit').press('Enter');
                assert.deepEqual(await page.evaluate(() => calls), ['device-groups']);
            } else {
                assert.equal(await page.locator('.nt-device-card').nth(1).locator('.nt-device-card-top').evaluate(el => el.tagName), 'DIV');
            }
            if (full) {
                await page.evaluate(() => calls=[]);
                await app.locator('.nt-webapp-groups').press('Space');
                assert.deepEqual(await page.evaluate(() => calls), ['app-groups']);
            }
        }
        for (const action of ['click', 'Enter', 'Space']) {
            await page.evaluate(() => calls=[]);
            const tab = page.locator('#EventsSummary');
            if (action === 'click') await tab.click(); else await tab.press(action);
            assert.deepEqual(await page.evaluate(() => calls), ['summary']);
        }
        await page.evaluate(() => draw(true, true));
        for (const [kind, action] of [
            ['device', 'primary-details'], ['device', 'connect'], ['device', 'groups'],
            ['webapp', 'primary-details'], ['webapp', 'connect'], ['webapp', 'groups']
        ]) {
            const selector = `[data-nt-card-kind="${kind}"] [data-nt-card-action="${action}"]`;
            await page.locator(selector).first().focus();
            await page.evaluate(() => { calls=[]; return new Promise(resolve => setTimeout(() => { render(testNodes); resolve(); }, 0)); });
            assert.equal(await page.locator(selector).first().evaluate(el => el === document.activeElement), true, selector);
            assert.deepEqual(await page.evaluate(() => calls), []);
        }
        // A pending refresh must not override navigation to another control.
        await page.locator('[data-nt-card-kind="device"] [data-nt-card-action="primary-details"]').first().focus();
        await page.evaluate(() => new Promise(resolve => {
            setTimeout(() => { render(testNodes); resolve(); }, 0);
            document.querySelector('#elsewhere').focus();
        }));
        assert.equal(await page.evaluate(() => document.activeElement.id), 'elsewhere');
        // Removed resources and removed actions have no replacement to focus.
        await page.locator('[data-nt-card-kind="webapp"] [data-nt-card-action="groups"]').focus();
        await page.evaluate(() => new Promise(resolve => setTimeout(() => { full=false; render(testNodes); resolve(); }, 0)));
        assert.equal(await page.evaluate(() => document.activeElement === document.body), true);
        await page.locator('[data-nt-card-kind="device"] [data-nt-card-action="primary-details"]').first().focus();
        await page.evaluate(() => new Promise(resolve => setTimeout(() => { render([]); resolve(); }, 0)));
        assert.equal(await page.evaluate(() => document.activeElement === document.body), true);
        assert.deepEqual(await page.evaluate(() => calls), []);
        // Role transitions change the primary action's meaning, even though
        // the resource ID remains the same. Never restore to a different action.
        for (const kind of ['device', 'webapp']) {
            for (const fromAdmin of [true, false]) {
                await page.evaluate(a => draw(a, a), fromAdmin);
                const action = fromAdmin ? 'primary-details' : 'primary-connect';
                await page.locator(`[data-nt-card-kind="${kind}"] [data-nt-card-action="${action}"]`).first().focus();
                await page.evaluate(a => new Promise(resolve => setTimeout(() => {
                    admin=!a; full=!a; render(testNodes); resolve();
                }, 0)), fromAdmin);
                assert.equal(await page.evaluate(() => document.activeElement === document.body), true, `${kind} role transition from ${action}`);
                assert.deepEqual(await page.evaluate(() => calls), []);
            }
        }
        await page.close();
        console.log('Card and summary accessibility verified in Chrome');
    } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
