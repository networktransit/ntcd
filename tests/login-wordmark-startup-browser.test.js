'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const publicDir = path.join(__dirname, '../modules/meshcentral/public');
const js = fs.readFileSync(path.join(publicDir, 'scripts/custom.js'), 'utf8');
const css = fs.readFileSync(path.join(publicDir, 'styles/custom.css'), 'utf8');
const svg = fs.readFileSync(path.join(publicDir, 'images/connect-wordmark-logo-resized.svg'));
const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const meshRoot = process.env.NTCD_TEST_MESHCENTRAL_DIR || path.join(__dirname, '../node_modules/meshcentral');

test('disabled login picture has no computed box or layout gap', async () => {
    const browser = await chromium.launch(fs.existsSync(chrome) ? { executablePath: chrome } : {});
    try {
        const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
        await page.route('**/images/connect-wordmark-logo-resized.svg', route => route.fulfill({ contentType: 'image/svg+xml', body: svg }));
        await page.setContent(`<base href="http://brand.test/tenant/"><style>${css}
            body { margin: 0; } #before, #after { height: 20px; }
            </style><body class="login"><div id="before"></div><img id="loginPicture"><div id="after"></div></body>`);
        const measure = () => page.evaluate(() => {
            const picture = document.getElementById('loginPicture');
            const box = picture.getBoundingClientRect();
            const style = getComputedStyle(picture);
            return {
                display: style.display, width: box.width, height: box.height,
                gap: document.getElementById('after').getBoundingClientRect().top -
                    document.getElementById('before').getBoundingClientRect().bottom
            };
        });
        for (const src of [null, '']) {
            await page.locator('#loginPicture').evaluate((el, value) => {
                if (value === null) el.removeAttribute('src'); else el.setAttribute('src', value);
            }, src);
            assert.deepEqual(await measure(), { display: 'none', width: 0, height: 0, gap: 0 });
        }
        await page.locator('#loginPicture').evaluate(el => { el.src = 'images/connect-wordmark-logo-resized.svg'; });
        await page.locator('#loginPicture').evaluate(el => el.decode());
        const enabled = await measure();
        assert.equal(enabled.display, 'block');
        assert.ok(enabled.width > 0 && enabled.height > 0 && enabled.gap >= enabled.height + 14, JSON.stringify(enabled));
    } finally {
        await browser.close();
    }
});

test('wordmark survives delayed native image writes without changing login controls', async () => {
    const browser = await chromium.launch(fs.existsSync(chrome) ? { executablePath: chrome } : {});
    try {
        const page = await browser.newPage();
        await page.route('**/images/connect-wordmark-logo-resized.svg', route => route.fulfill({ contentType: 'image/svg+xml', body: svg }));
        const loginCode = js.slice(js.indexOf('    function openLogin()'), js.indexOf('    function internalEmailFor('));
        await page.setContent(`<base href="http://brand.test/tenant/"><style>${css}</style><body class="login">
            <img id="loginPicture"><div id="loginpanel"><form><input id="username"><button>Submit</button></form></div></body>`);
        await page.evaluate(`(() => { ${loginCode} installLogoGate(); installLogoGate(); })()`);
        assert.equal(await page.locator('#loginPicture').isVisible(), false);
        for (const src of ['loginlogo.png', 'loginlogo.png?retry=1']) {
            await page.locator('#loginPicture').evaluate((el, value) => { el.src = value; }, src);
            await page.waitForFunction(() => document.querySelector('#loginPicture').getAttribute('src') === 'images/connect-wordmark-logo-resized.svg');
        }
        assert.equal(await page.locator('#loginPicture').getAttribute('alt'), 'Connect Secure Access');
        assert.equal(await page.locator('#loginpanel').isVisible(), true);
        assert.equal(await page.locator('#username').isEditable(), true);
        assert.equal(await page.locator('button').isEnabled(), true);
        await page.locator('#loginPicture').evaluate(el => el.removeAttribute('src'));
        assert.equal(await page.locator('#loginPicture').isVisible(), false);
    } finally {
        await browser.close();
    }
});

for (const templateName of ['login2.handlebars', 'login2-min.handlebars']) {
for (const enabled of [true, false]) {
test(`pinned MeshCentral ${templateName} startup respects login picture enabled=${enabled}`, { skip: !fs.existsSync(path.join(meshRoot, 'views', templateName)) && 'Set NTCD_TEST_MESHCENTRAL_DIR to a local MeshCentral 1.2.1 package' }, async () => {
    const values = {
        customCSSTags: '<link rel="stylesheet" href="styles/custom.css">',
        customJSTags: '<script src="scripts/custom.js"></script>',
        domainurl: '/tenant/', loginpicture: String(enabled), flashErrors: '[]',
        passlogin: 'true', loginmode: '1', features: '0', newAccountPass: '0',
        twoFactorCookieDays: '0', tokenTimeout: '0', messageid: '0', autocomplete: 'autocomplete'
    };
    const html = fs.readFileSync(path.join(meshRoot, 'views', templateName), 'utf8').replace(/\{\{\{?\s*([^{}]+?)\s*\}\}\}?/g, (_, key) => values[key] || '');
    const browser = await chromium.launch(fs.existsSync(chrome) ? { executablePath: chrome } : {});
    try {
        const page = await browser.newPage();
        const errors = [];
        const wordmarkRequests = [];
        page.on('pageerror', error => errors.push(error.message));
        page.on('request', request => {
            if (new URL(request.url()).pathname.endsWith('/images/connect-wordmark-logo-resized.svg')) wordmarkRequests.push(request.url());
        });
        await page.addInitScript(() => {
            const descriptor = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src');
            Object.defineProperty(HTMLImageElement.prototype, 'src', {
                configurable: descriptor.configurable, enumerable: descriptor.enumerable,
                get: descriptor.get,
                set(value) {
                    if (this.id === 'loginPicture' && value === 'loginlogo.png') window.__nativeLoginLogoAssigned = true;
                    descriptor.set.call(this, value);
                }
            });
        });
        await page.route('http://brand.test/**', route => {
            const pathname = new URL(route.request().url()).pathname;
            if (pathname === '/tenant/') return route.fulfill({ contentType: 'text/html', body: html });
            if (pathname === '/tenant/scripts/custom.js') return route.fulfill({ contentType: 'text/javascript', body: js });
            if (pathname === '/tenant/styles/custom.css') return route.fulfill({ contentType: 'text/css', body: css });
            if (pathname === '/tenant/images/connect-wordmark-logo-resized.svg') return route.fulfill({ contentType: 'image/svg+xml', body: svg });
            const relative = pathname.replace(/^\/tenant\//, '');
            const file = path.join(meshRoot, 'public', relative);
            if ((relative.startsWith('scripts/') || relative.startsWith('styles/')) && fs.existsSync(file)) {
                return route.fulfill({ path: file });
            }
            return route.fulfill({ status: 404, body: '' });
        });
        await page.goto('http://brand.test/tenant/', { waitUntil: 'load' });
        if (enabled) await page.waitForFunction(() => document.querySelector('#loginPicture').getAttribute('src') === 'images/connect-wordmark-logo-resized.svg');
        assert.deepEqual(errors, []);
        assert.equal(await page.evaluate(() => window.__nativeLoginLogoAssigned === true), enabled);
        assert.equal(await page.locator('#loginPicture').getAttribute('alt'), 'Connect Secure Access');
        assert.equal(await page.locator('#loginpanel').isVisible(), true);
        assert.equal(await page.locator('#username').isEditable(), true);
        if (enabled) {
            assert.equal(await page.locator('#loginPicture').evaluate(el => el.currentSrc), 'http://brand.test/tenant/images/connect-wordmark-logo-resized.svg');
        } else {
            assert.equal(await page.locator('#loginPicture').getAttribute('src'), null);
            assert.equal(await page.locator('#loginPicture').isVisible(), false);
            assert.deepEqual(await page.locator('#loginPicture').evaluate(el => {
                const box = el.getBoundingClientRect();
                return { display: getComputedStyle(el).display, width: box.width, height: box.height };
            }), { display: 'none', width: 0, height: 0 });
            assert.equal(wordmarkRequests.length, 0);
        }
    } finally {
        await browser.close();
    }
});
}
}
