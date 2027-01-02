'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const root = path.join(__dirname, '..');
const css = fs.readFileSync(path.join(root, 'modules/meshcentral/public/styles/custom.css'), 'utf8');
const chrome = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

test('Account page uses the canvas between cards and keeps card surfaces opaque', async () => {
    const browser = await chromium.launch(fs.existsSync(chrome) ? { executablePath: chrome, headless: true } : { headless: true });
    try {
        for (const theme of ['light', 'dark']) {
            const page = await browser.newPage({ viewport: { width: 1270, height: 900 } });
            const bodyClass = theme === 'dark'
                ? 'nt-full-admin nt-role-resolved nt-connect-dark nt-admin-dark-preview'
                : 'nt-full-admin nt-role-resolved';
            await page.setContent(`<style>${css}</style><body class="${bodyClass}">
              <div id="p2" class="nt-native-page"><div id="p2info">
                <div id="p2AccountImageFrame"><a href="#">Change image</a></div>
                <div id="p2AccountSecurity">Security</div>
                <div id="p2AccountActions">Actions</div>
                <div id="p2meshes"><div class="card">Device group</div></div>
              </div></div></body>`);
            const state = await page.evaluate(() => {
                const bg = id => getComputedStyle(document.getElementById(id)).backgroundColor;
                return {
                    p2: bg('p2'),
                    p2info: bg('p2info'),
                    frame: bg('p2AccountImageFrame'),
                    security: bg('p2AccountSecurity'),
                    actions: bg('p2AccountActions')
                };
            });
            assert.equal(state.p2info, 'rgba(0, 0, 0, 0)', `${theme} Account canvas is transparent between cards`);
            assert.equal(state.p2, theme === 'dark' ? 'rgb(36, 35, 34)' : 'rgb(246, 248, 252)', `${theme} Account page canvas`);
            for (const id of ['frame', 'security', 'actions']) {
                assert.notEqual(state[id], 'rgba(0, 0, 0, 0)', `${theme} ${id} card has an opaque surface`);
            }
            await page.close();
        }
    } finally {
        await browser.close();
    }
});
