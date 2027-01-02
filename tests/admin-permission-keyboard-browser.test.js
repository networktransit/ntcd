'use strict';
// Exercise generated markup in Chrome without a server or live permissions.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { chromium } = require('playwright');
(async () => {
    const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' });
    try {
        for (const variant of ['default3', 'default3-min']) {
            const source = fs.readFileSync(`modules/meshcentral/views/${variant}.handlebars`, 'utf8');
            const start = source.indexOf('function buildPermTag(');
            const end = source.indexOf('function buildMeshNodeSection(', start);
            assert(start >= 0 && end > start, variant);
            const page = await browser.newPage();
            await page.setContent('<input id="perm_input_global_allowed_read"><div id="tags"></div>');
            await page.addScriptTag({content: `
                var calls = 0, permissionState={read:{allowed:{users:[],userGroups:[],meshes:[],nodes:[]}}};
                function Q(id) { return document.getElementById(id); }
                function EscapeHtml(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'); }
                ${source.slice(start, end)}
                var actualRemove = removePermTag;
                removePermTag = function() { calls++; return actualRemove.apply(this, arguments); };
            `});
            const button = page.getByRole('button', {name:'Remove Alice'});
            for (const key of ['Enter', 'Space']) {
                await page.evaluate(() => {
                    permissionState.read.allowed.users=['user/x/alice'];
                    Q('tags').innerHTML = buildPermTag({_id:'user/x/alice',name:'Alice'}, 'read', 'global', 'allowed', 'user', '');
                });
                await button.focus();
                const before = await page.evaluate(() => calls);
                await page.keyboard.press(key);
                assert.equal(await page.evaluate(() => calls), before + 1, `${variant}: ${key}`);
                assert.deepEqual(await page.evaluate(() => permissionState.read.allowed.users), [], `${variant}: actual state removal`);
                assert.equal(await button.count(), 0, `${variant}: tag removed`);
                assert.equal(await page.evaluate(() => document.activeElement.id), 'perm_input_global_allowed_read', `${variant}: focus restored`);
            }
            await page.close();
        }
    } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
