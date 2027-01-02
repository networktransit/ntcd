'use strict';
// Tests actual generated classic markup without contacting a server or changing permissions.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { chromium } = require('playwright');

function section(text, first, next) {
    const a = text.indexOf(`function ${first}(`), b = text.indexOf(`function ${next}(`, a);
    assert(a >= 0 && b > a, first);
    return text.slice(a, b);
}

(async () => {
    const browser = await chromium.launch({
        headless: true,
        executablePath: process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
    });
    try {
        for (const variant of ['default', 'default-min']) {
            const source = fs.readFileSync(`modules/meshcentral/views/${variant}.handlebars`, 'utf8');
            assert(!source.includes('<span onclick=showEditNodeValueDialog(1) style=cursor:pointer>'),
                `${variant}: read-only hostname must not contain an edit handler`);
            const page = await browser.newPage();
            const nav = source.match(/<div\b(?=[^>]*\bid=LeftMenuMyDevices\b)[^>]*>/);
            assert(nav, variant);
            const nativeLink = source.match(/<a\b(?=[^>]*\bhref=#)(?=[^>]*\bonclick=(?:"return account_managePhone\(\)"|return[^>]*account_managePhone\(\)))[^>]*>[\s\S]*?<\/a>/);
            assert(nativeLink, `${variant}: native navigation link`);
            const buttonLink = source.match(/<a\b(?=[^>]*\bonclick=(?:"account_manageImage\(0\)"|account_manageImage\(0\)))[^>]*>[\s\S]*?<\/a>/);
            assert(buttonLink, `${variant}: button-like anchor`);
            await page.setContent(`${nav[0]}</div>${nativeLink[0]}${buttonLink[0]}<div id=generated></div><div id=perm_list_global_allow_read></div>`);
            await page.addScriptTag({ content: `
                var calls=[];
                function go(view){calls.push(['go',view])}
                function sampleAction(){calls.push(['edit'])}
                function keyAction(){calls.push(['key'])}
                function account_managePhone(){calls.push(['phone']);return false}
                function account_manageImage(){calls.push(['image'])}
                function EscapeHtml(s){return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/"/g,'&quot;')}
                var permissionState={}, permissionListData={users:[{_id:'user/a',name:'Alice'}]};
                function addPermEntityFromDropdown(el){calls.push(['permission',el.dataset.actualid])}
                ${section(source, 'addLink', 'addKeyLinkConditional')}
                ${section(source, 'searchPermEntities', 'addPermEntityFromDropdown')}
                document.getElementById('generated').innerHTML =
                    addLinkConditional('Host A','sampleAction()',true) +
                    addLinkConditional('Host B','sampleAction()',false) +
                    addKeyLink('','keyAction()');
                searchPermEntities({value:'ali'},'read','global','allow','');
            ` });
            const checks = [
                [page.locator('#LeftMenuMyDevices'), ['go', 1]],
                [page.getByRole('button', { name: 'Host A' }), ['edit']],
                [page.getByRole('button', { name: 'Show recovery key information' }), ['key']],
                [page.getByRole('button', { name: /Alice/ }), ['permission', 'user/a']]
            ];
            assert.equal(await page.getByRole('button', { name: 'Host B' }).count(), 0, `${variant}: rights`);
            assert.equal(await page.getByText('Host B').count(), 1);
            const native = page.getByRole('link', { name: 'Manage phone number' });
            await native.focus();
            const beforeNative = await page.evaluate(() => calls.length);
            await page.keyboard.press('Enter');
            assert.equal(await page.evaluate(() => calls.length), beforeNative + 1, `${variant}: native link Enter once`);
            assert.deepEqual(await page.evaluate(() => calls.at(-1)), ['phone']);
            const image = page.getByRole('button', { name: 'Change image' });
            for (const key of ['Enter', 'Space']) {
                await image.focus();
                const before = await page.evaluate(() => calls.length);
                await page.keyboard.press(key);
                assert.equal(await page.evaluate(() => calls.length), before + 1, `${variant}: image anchor ${key}`);
                assert.deepEqual(await page.evaluate(() => calls.at(-1)), ['image']);
            }
            for (const [control, expected] of checks) {
                for (const key of ['Enter', 'Space']) {
                    await control.focus();
                    const before = await page.evaluate(() => calls.length);
                    await page.keyboard.press(key);
                    assert.equal(await page.evaluate(() => calls.length), before + 1, `${variant}: ${key}`);
                    assert.deepEqual(await page.evaluate(() => calls.at(-1)), expected);
                }
            }
            const first = checks[1][0];
            await first.focus();
            const before = await page.evaluate(() => calls.length);
            await page.keyboard.down('Enter');
            await page.keyboard.down('Enter');
            await page.keyboard.up('Enter');
            assert.equal(await page.evaluate(() => calls.length), before + 1, `${variant}: repeat`);
            await page.close();
        }
    } finally {
        await browser.close();
    }
})().catch(error => { console.error(error); process.exitCode = 1; });
