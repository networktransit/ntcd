'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const root = path.join(__dirname, '..');
const css = fs.readFileSync(path.join(root, 'modules/meshcentral/public/styles/custom.css'), 'utf8');
const chrome = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

test('sidebar wordmark is compact and left-aligned with the navigation labels', async () => {
    const browser = await chromium.launch(fs.existsSync(chrome) ? { executablePath: chrome, headless: true } : { headless: true });
    try {
        const page = await browser.newPage({ viewport: { width: 1270, height: 873 } });
        await page.setContent(`<style>${css}</style><body class="nt-full-admin nt-role-resolved">
          <div id="container"><div id="page_leftbar"><div id="ntAdminBrand"><img src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='1600' height='600' viewBox='0 0 1600 600'%3E%3C/svg%3E" alt="Connect Secure Access"></div>
          <nav><div class="nt-admin-nav-label">Workspace</div><a class="nav-link" id="LeftMenuMyDevices"><span class="nt-nav-text">All Devices</span></a></nav></div></div></body>`);
        const state = await page.evaluate(() => {
            const brand = document.getElementById('ntAdminBrand');
            const img = brand.querySelector('img');
            const rail = document.getElementById('page_leftbar');
            const label = document.querySelector('.nt-admin-nav-label');
            const br = brand.getBoundingClientRect();
            const ir = img.getBoundingClientRect();
            const lr = label.getBoundingClientRect();
            const rr = rail.getBoundingClientRect();
            const s = getComputedStyle(brand);
            return {
                imgWidth: ir.width,
                imgHeight: ir.height,
                imgLeft: ir.left,
                labelLeft: lr.left,
                brandPaddingBottom: s.paddingBottom,
                brandLeft: br.left,
                railLeft: rr.left,
                brandTop: br.top
            };
        });
        assert.equal(Math.round(state.imgWidth), 138, 'wordmark is reduced to 138px wide');
        assert.equal(Math.round(state.imgHeight), 52, 'wordmark height follows its 1600:600 aspect ratio');
        assert.equal(state.brandPaddingBottom, '14px', 'space below the wordmark is reduced');
        assert.equal(Math.round(state.imgLeft), Math.round(state.labelLeft), 'wordmark aligns with the navigation section label');
        await page.close();
    } finally {
        await browser.close();
    }
});
