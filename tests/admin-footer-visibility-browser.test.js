'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { chromium } = require('playwright');

const css = fs.readFileSync('modules/meshcentral/public/styles/custom.css', 'utf8');

(async () => {
    const browser = await chromium.launch({ ...(process.env.CHROME ? { executablePath: process.env.CHROME } : {}), headless: true });
    try {
        const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
        await page.setContent(`<style>${css}</style><body class="nt-full-admin fullscreen">
            <div id="container" style="display:grid"><div id="page_leftbar"><nav></nav></div>
            <div id="footer">Footer</div></div></body>`);
        const footer = page.locator('#footer');
        const display = () => footer.evaluate(el => getComputedStyle(el).display);

        assert.notEqual(await display(), 'none', 'full-admin footer is visible by default');
        await page.locator('body').evaluate(el => el.classList.add('nofooter'));
        assert.equal(await display(), 'none', 'nofooter hides the footer');
        await page.locator('body').evaluate(el => el.classList.remove('nofooter'));
        assert.notEqual(await display(), 'none', 'removing nofooter restores the footer');

        await footer.evaluate(el => { el.hidden = true; });
        assert.equal(await display(), 'none', 'hidden attribute hides the footer');
        await footer.evaluate(el => { el.hidden = false; });
        assert.notEqual(await display(), 'none', 'removing hidden restores the footer');

        for (const style of ['display: none', 'display:none', 'display: NONE']) {
            await footer.evaluate((el, value) => el.setAttribute('style', value), style);
            assert.equal(await display(), 'none', `inline ${style} hides the footer`);
        }
        await footer.evaluate(el => el.removeAttribute('style'));
        assert.notEqual(await display(), 'none', 'removing inline display restores the footer');
        console.log('Full-admin footer visibility tests passed.');
    } finally {
        await browser.close();
    }
})().catch(err => { console.error(err); process.exitCode = 1; });
