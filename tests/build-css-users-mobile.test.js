'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const root = path.join(__dirname, '..');
const css = fs.readFileSync(path.join(root, 'modules/meshcentral/public/styles/custom.css'), 'utf8');
const chrome = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

test('Users Account header row is removed in the 390px card layout and causes no horizontal overflow', async () => {
    const browser = await chromium.launch(fs.existsSync(chrome) ? { executablePath: chrome, headless: true } : { headless: true });
    try {
        const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
        await page.setContent(`<style>${css}</style><body class="nt-full-admin nt-role-resolved">
          <div id="p4"><div id="p3users" style="width:358px;overflow-x:auto">
            <table class="table table-hover">
              <tbody>
                <tr><th>Name</th><th style="width:80px">Device Groups</th><th style="width:120px">Last Access</th><th style="width:120px">Permissions</th></tr>
                <tr><td>adib</td><td>1</td><td>1/1/2027</td><td>Administrator</td></tr>
              </tbody>
            </table>
          </div></div></body>`);
        const state = await page.evaluate(() => {
            const header = document.querySelector('#p3users tbody tr');
            const wrap = document.getElementById('p3users');
            return {
                headerDisplay: getComputedStyle(header).display,
                clientW: wrap.clientWidth,
                scrollW: wrap.scrollWidth
            };
        });
        assert.equal(state.headerDisplay, 'none', 'redundant header row hidden in card layout');
        assert.ok(state.scrollW <= state.clientW, `no horizontal overflow (${state.scrollW} <= ${state.clientW})`);
        await page.close();
    } finally {
        await browser.close();
    }
});
