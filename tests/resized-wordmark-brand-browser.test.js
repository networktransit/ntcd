'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const root = path.join(__dirname, '..');
const publicDir = path.join(root, 'modules/meshcentral/public');
const name = 'connect-wordmark-logo-resized.svg';
const svg = fs.readFileSync(path.join(publicDir, 'images', name));
const js = fs.readFileSync(path.join(publicDir, 'scripts/custom.js'), 'utf8');
const css = fs.readFileSync(path.join(publicDir, 'styles/custom.css'), 'utf8');
const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const loginCode = js.slice(js.indexOf('    function openLogin()'), js.indexOf('    function internalEmailFor('));
const shellCode = js.slice(js.indexOf('/* Full-admin shell decoration.'));

test('resized wordmark is the unmodified uploaded asset', () => {
    assert.deepEqual(svg, fs.readFileSync(path.join(root, 'design/prototypes/connect-wordmark-logo-resize-new.svg')));
});

test('resized wordmark respects login startup and all role placements', async () => {
    const browser = await chromium.launch(fs.existsSync(chrome) ? { executablePath: chrome } : {});
    try {
        const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
        await page.route('**/images/' + name, route => route.fulfill({ contentType: 'image/svg+xml', body: svg }));
        await page.setContent(`<base href="http://brand.test/tenant/"><style>${css}</style><body class="login"><img id="loginPicture"><div id="loginpanel"><input id="username"></div></body>`);
        await page.evaluate(`(() => { ${loginCode} installLogoGate(); })()`);
        const login = page.locator('#loginPicture');
        assert.equal(await login.isVisible(), false);
        await login.evaluate(el => { el.src = 'loginlogo.png'; });
        await page.waitForFunction(expected => document.querySelector('#loginPicture').getAttribute('src') === expected, 'images/' + name);
        assert.equal(await login.getAttribute('alt'), 'Connect Secure Access');
        assert.equal(await page.locator('#loginpanel').isVisible(), true);
        await login.evaluate(el => el.decode());
        await assertProportions(login);
        await login.evaluate(el => el.removeAttribute('src'));
        assert.equal(await login.isVisible(), false);

        for (const [role, siteadmin, selector] of [
            ['nt-full-admin', 0xFFFFFFFF, '#ntAdminBrand img'],
            ['nt-operator-view', 0, '#masthead .masthead-left > #ntOperatorBrand'],
            ['nt-auditor', 2560, '#page_leftbar > #ntAuditorBrand']
        ]) {
            await page.setContent(`<base href="http://brand.test/tenant/"><style>${css}</style><body class="${role}"><header id="masthead"><div class="masthead-left"></div><div class="masthead-right"></div></header><div id="page_leftbar"><nav><a id="LeftMenuMyDevices" href="#devices">Devices</a></nav></div></body>`);
            await page.evaluate(`window.userinfo = { siteadmin: ${siteadmin} }; ${shellCode}`);
            const image = page.locator(selector);
            await image.evaluate(el => el.decode());
            assert.equal(await image.getAttribute('src'), 'images/' + name);
            assert.equal(await image.getAttribute('alt'), 'Connect Secure Access');
            await assertProportions(image);
            assert.equal(await page.locator('#LeftMenuMyDevices').count(), 1);
        }
    } finally {
        await browser.close();
    }
});

async function assertProportions(image) {
    const dimensions = await image.evaluate(el => {
        const box = el.getBoundingClientRect();
        return { width: box.width, height: box.height, naturalWidth: el.naturalWidth, naturalHeight: el.naturalHeight, fit: getComputedStyle(el).objectFit };
    });
    assert.ok(dimensions.width > 0 && dimensions.height > 0, JSON.stringify(dimensions));
    assert.ok(Math.abs(dimensions.width / dimensions.height - dimensions.naturalWidth / dimensions.naturalHeight) < 0.01, JSON.stringify(dimensions));
    assert.equal(dimensions.fit, 'contain');
}
