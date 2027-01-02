'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { chromium } = require('playwright');

const css = fs.readFileSync('modules/meshcentral/public/styles/custom.css', 'utf8');

(async () => {
    const browser = await chromium.launch({ ...(process.env.CHROME ? { executablePath: process.env.CHROME } : {}), headless: true });
    try {
        const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
        await page.setContent(`<style>${css}</style><body class="nt-full-admin fullscreen"><svg id="devListToolbarSettings" role="button" tabindex="0" width="16" height="16"></svg></body>`);
        const mobile = await page.evaluate(() => {
            const e = document.getElementById('devListToolbarSettings');
            const r = e.getBoundingClientRect();
            return { width: r.width, height: r.height, boxSizing: getComputedStyle(e).boxSizing };
        });
        assert.equal(mobile.width, 44, 'mobile gear hit area is 44px wide');
        assert.equal(mobile.height, 44, 'mobile gear hit area is 44px high');
        assert.equal(mobile.boxSizing, 'border-box', 'gear sizing includes its padding');

        await page.setViewportSize({ width: 1270, height: 873 });
        const desktop = await page.evaluate(() => {
            const r = document.getElementById('devListToolbarSettings').getBoundingClientRect();
            return { width: r.width, height: r.height };
        });
        assert.equal(desktop.width, 16, 'desktop gear keeps its compact width');
        assert.equal(desktop.height, 16, 'desktop gear keeps its compact height');

        console.log('Device-view settings gear touch target passed.');
    } finally {
        await browser.close();
    }
})().catch(err => { console.error(err); process.exitCode = 1; });
