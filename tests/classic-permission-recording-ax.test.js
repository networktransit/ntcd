'use strict';
// Actual classic runtime renderers in Chrome; actions and permission persistence are stubbed.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { chromium } = require('playwright');

function section(src, start, end) {
    const a = src.indexOf(`function ${start}(`), b = src.indexOf(`function ${end}(`, a);
    assert(a >= 0 && b > a, start);
    return src.slice(a, b);
}

(async () => {
    const browser = await chromium.launch({
        headless: true,
        executablePath: process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
    });
    try {
        for (const variant of ['default', 'default-min']) {
            const src = fs.readFileSync(`modules/meshcentral/views/${variant}.handlebars`, 'utf8');
            const page = await browser.newPage();
            await page.setContent('<div id=permissions></div><table><tbody id=recordings></tbody></table>');
            await page.addScriptTag({ content: `
                var calls=[], permissionState={}, meshes={}, users={};
                function EscapeHtml(x){return String(x).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;')}
                function buildAutocompleteSection(){return '<input aria-label="Search members">'}
                function printTime(d){return d.getUTCFullYear().toString()}
                function printDateTime(d){return d.getUTCFullYear().toString()}
                function encodeURIComponentEx(x){return encodeURIComponent(x)}
                function showRecordingDialog(e,i){calls.push(i)}
                function userMouseHover2(){} function pad2(x){return String(x)} function format(x){return x}
                ${section(src, 'permissionDefaultId', 'buildAutocompleteSection')}
                ${section(src, 'addRecordingHtml', 'showRecordingDialog')}
                var defs={read:{title:'Read "devices" <all>',desc:'Read'},write:{title:'Write',desc:'Write'}};
                document.getElementById('permissions').innerHTML=buildPermissionSection(defs,{}, {read:'allowed'},'global');
                document.getElementById('recordings').innerHTML=
                    addRecordingHtml(1,{name:'Alpha "quoted" <node>',meshname:'Group & A',startTime:Date.UTC(2025,0,1)})+
                    addRecordingHtml(2,{name:'Beta',meshname:'Group B',startTime:Date.UTC(2026,0,1)});
            ` });
            const first = page.getByRole('button', { name: 'Toggle Read "devices" <all> permissions' });
            const second = page.getByRole('button', { name: 'Toggle Write permissions' });
            const select = page.getByRole('combobox', { name: 'Default for Read "devices" <all>' });
            assert.equal(await first.getAttribute('aria-expanded'), 'true');
            assert.equal(await second.getAttribute('aria-expanded'), 'false');
            assert.equal(await select.inputValue(), 'allowed');
            assert.equal(await first.locator('select,input,button,a').count(), 0);
            assert.equal(await select.evaluate(el => !!el.closest('button,[role=button]')), false);
            await select.focus();
            await select.click();
            assert.equal(await first.getAttribute('aria-expanded'), 'true');
            await select.selectOption('denied');
            assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Default for Read "devices" <all>');
            assert.equal(await first.getAttribute('aria-expanded'), 'true');
            await first.focus();
            await page.keyboard.press('Space');
            assert.equal(await first.getAttribute('aria-expanded'), 'false');
            assert.equal(await page.locator('#permCollapse-global-read').isVisible(), false);
            assert.equal(await first.evaluate(el => document.activeElement === el), true);
            await page.keyboard.press('Enter');
            assert.equal(await first.getAttribute('aria-expanded'), 'true');
            await second.focus();
            await page.keyboard.press('Enter');
            assert.equal(await second.getAttribute('aria-expanded'), 'true');

            const r1 = page.getByRole('button', { name: 'View recording details: Group & A - Alpha "quoted" <node> - 2025 - Recording 1' });
            const r2 = page.getByRole('button', { name: 'View recording details: Group B - Beta - 2026 - Recording 2' });
            assert.equal(await r1.count(), 1);
            assert.equal(await r2.count(), 1);
            assert.equal(await page.locator('#recordings node').count(), 0, 'untrusted session name must remain text');
            for (const [control, expected] of [[r1, '1'], [r2, '2']]) {
                for (const key of ['Enter', 'Space']) {
                    await control.focus();
                    const before = await page.evaluate(() => calls.length);
                    await page.keyboard.press(key);
                    assert.equal(await page.evaluate(() => calls.length), before + 1);
                    assert.equal(await page.evaluate(() => calls.at(-1)), expected);
                }
            }
            const cdp = await page.context().newCDPSession(page);
            const ax = await cdp.send('Accessibility.getFullAXTree');
            for (const name of ['Toggle Read "devices" <all> permissions', 'Default for Read "devices" <all>', 'View recording details: Group & A - Alpha "quoted" <node> - 2025 - Recording 1', 'View recording details: Group B - Beta - 2026 - Recording 2']) {
                assert(ax.nodes.some(n => n.name?.value === name), `${variant}: missing AX name ${name}`);
            }
            const disclosure = ax.nodes.find(n => n.name?.value === 'Toggle Read "devices" <all> permissions');
            assert(disclosure.properties.some(p => p.name === 'expanded' && p.value.value === true), `${variant}: AX expanded state`);
            await page.close();
        }
    } finally {
        await browser.close();
    }
})().catch(error => { console.error(error); process.exitCode = 1; });
