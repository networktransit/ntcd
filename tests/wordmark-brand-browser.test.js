const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const root = path.join(__dirname, '..', 'modules', 'meshcentral', 'public');
const js = fs.readFileSync(path.join(root, 'scripts/custom.js'), 'utf8');
const css = fs.readFileSync(path.join(root, 'styles/custom.css'), 'utf8');
const svg = fs.readFileSync(path.join(root, 'images/connect-wordmark-logo-resized.svg'));
const loginCode = js.slice(js.indexOf('    function openLogin()'), js.indexOf('    function internalEmailFor('));
const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

test('login branding preserves each auth panel with and without an existing image', async () => {
    const browser = await chromium.launch(fs.existsSync(chrome) ? { executablePath: chrome } : {});
    try {
        const page = await browser.newPage();
        await page.route('**/images/connect-wordmark-logo-resized.svg', route => route.fulfill({ contentType: 'image/svg+xml', body: svg }));
        for (const existing of [false, true]) {
            const panels = ['loginpanel', 'createpanel', 'resetpasswordpanel', 'tokenpanel', 'checkemailpanel'];
            for (const active of panels) {
                await page.setContent(`<base href="http://brand.test/"><style>${css}</style><body class="login">
                    ${existing ? '<img id="loginPicture" src="old.png" alt="Old">' : ''}
                    <div id="loginpanel" style="display:${active === 'loginpanel' ? 'block' : 'none'}"><form><input id="username"><button>Submit</button></form></div>
                    <div id="createpanel" style="display:${active === 'createpanel' ? 'block' : 'none'}"><form><input id="ausername"><button>Submit</button></form></div>
                    <div id="resetpasswordpanel" style="display:${active === 'resetpasswordpanel' ? 'block' : 'none'}"><form><input id="rpassword1"><button>Submit</button></form></div>
                    <div id="tokenpanel" style="display:${active === 'tokenpanel' ? 'block' : 'none'}"><form><input><button>Submit</button></form></div>
                    <div id="checkemailpanel" style="display:${active === 'checkemailpanel' ? 'block' : 'none'}"><form><input><button>Submit</button></form></div>
                    </body>`);
                await page.evaluate(`(() => { ${loginCode}\ninstallLogoGate(); })()`);
                assert.equal(await page.locator(`#${active}`).isVisible(), true, `${active}, existing=${existing}`);
                for (const id of panels.filter(id => id !== active)) {
                    assert.equal(await page.locator(`#${id}`).isVisible(), false);
                }
                assert.equal(await page.locator('#loginPicture').count(), existing ? 1 : 0);
                if (existing) assert.equal(await page.locator('#loginPicture').getAttribute('alt'), 'Connect Secure Access');
                assert.equal(await page.locator(`#${active} input`).isEditable(), true);
                assert.equal(await page.locator(`#${active} button`).isEnabled(), true);
                assert.equal(await page.locator(`#${active} form`).evaluate(form => {
                    let submitted = false;
                    form.addEventListener('submit', event => { submitted = true; event.preventDefault(); });
                    form.querySelector('button').click();
                    return submitted;
                }), true);
                assert.equal(await page.locator('body').evaluate(el => el.classList.contains('nt-login-open')), true);
            }
        }
    } finally {
        await browser.close();
    }
});

test('rendered login and sidebar artwork remains readable without cropping', async () => {
    const browser = await chromium.launch(fs.existsSync(chrome) ? { executablePath: chrome } : {});
    try {
        const page = await browser.newPage({ deviceScaleFactor: 1 });
        await page.route('**/images/connect-wordmark-logo-resized.svg', route => route.fulfill({ contentType: 'image/svg+xml', body: svg }));
        for (const [bodyClass, markup, selector] of [
            ['login', '<img id="loginPicture" src="images/connect-wordmark-logo-resized.svg">', '#loginPicture'],
            ['nt-full-admin', '<div id="ntAdminBrand"><img src="images/connect-wordmark-logo-resized.svg"></div>', '#ntAdminBrand img'],
            ['nt-operator-view', '<div id="masthead"><div class="masthead-left"><img id="ntOperatorBrand" src="images/connect-wordmark-logo-resized.svg"></div></div>', '#ntOperatorBrand'],
            ['nt-auditor', '<div id="masthead"><div class="masthead-left"><img id="ntAuditorBrand" src="images/connect-wordmark-logo-resized.svg"></div></div>', '#ntAuditorBrand']
        ]) {
            await page.setContent(`<base href="http://brand.test/"><style>${css}\nimg { border-radius: 0 !important; }</style><body class="${bodyClass}">${markup}</body>`);
            const image = page.locator(selector);
            await image.evaluate(el => el.decode());
            const screenshot = await image.screenshot();
            const { bounds, source } = await page.evaluate(async ({ data, svgData }) => {
                const img = new Image();
                img.src = 'data:image/png;base64,' + data;
                await img.decode();
                const original = new Image();
                original.src = 'data:image/svg+xml;base64,' + svgData;
                await original.decode();
                const canvas = document.createElement('canvas');
                canvas.width = img.width; canvas.height = img.height;
                const context = canvas.getContext('2d');
                function measure(image) {
                    context.clearRect(0, 0, img.width, img.height);
                    context.drawImage(image, 0, 0, img.width, img.height);
                    const pixels = context.getImageData(0, 0, img.width, img.height).data;
                    let left = img.width, top = img.height, right = -1, bottom = -1;
                    for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++) {
                        const i = (y * img.width + x) * 4;
                        if (pixels[i + 3] > 8 && Math.min(pixels[i], pixels[i + 1], pixels[i + 2]) < 245) {
                            left = Math.min(left, x); top = Math.min(top, y);
                            right = Math.max(right, x); bottom = Math.max(bottom, y);
                        }
                    }
                    return { width: img.width, height: img.height, left, top, right, bottom };
                }
                return { bounds: measure(img), source: measure(original) };
            }, { data: screenshot.toString('base64'), svgData: svg.toString('base64') });
            assert.ok(bounds.left > 0 && bounds.top > 0 && bounds.right < bounds.width - 1 && bounds.bottom < bounds.height - 1, JSON.stringify(bounds));
            assert.ok(bounds.right - bounds.left + 1 >= bounds.width * 0.5, JSON.stringify(bounds));
            for (const edge of ['left', 'top', 'right', 'bottom']) {
                assert.ok(Math.abs(bounds[edge] - source[edge]) <= 2, JSON.stringify({ bounds, source }));
            }
            console.log(`${bodyClass} rendered wordmark bounds: ${JSON.stringify(bounds)}`);
        }
    } finally {
        await browser.close();
    }
});

test('auditor wordmark preserves role navigation and header controls at desktop and mobile widths', async () => {
    const browser = await chromium.launch(fs.existsSync(chrome) ? { executablePath: chrome } : {});
    const shellCode = js.slice(js.indexOf('/* Full-admin shell decoration.'));
    const roleCode = js.slice(js.indexOf('/* A device-scoped operator lands'), js.indexOf('/* Responsive full-admin navigation:'));
    try {
        for (const width of [1280, 390, 320]) {
            const page = await browser.newPage({ viewport: { width, height: 844 } });
        await page.route('**/images/connect-wordmark-logo-resized.svg', route => route.fulfill({ contentType: 'image/svg+xml', body: svg }));
            await page.setContent(`<base href="http://brand.test/tenant/"><style>
                #masthead { display:flex; align-items:center; justify-content:space-between; }
                .masthead-right { display:flex; gap:8px; }
                ${css}
                </style><body>
                <header id="masthead"><div class="masthead-left"></div><div class="masthead-right"><button id="account">Account</button><button id="signout">Sign out</button></div></header>
                <div id="page_leftbar"><nav><a id="LeftMenuRecordedEvents" href="#audit">Session Audit</a><a id="LeftMenuLiveSessions" href="#live">Live Sessions</a><a id="admin-only" href="#admin">Admin</a></nav></div>
                </body>`);
            const errors = [];
            page.on('pageerror', error => errors.push(error.message));
            assert.equal(await page.locator('#LeftMenuRecordedEvents').isVisible(), false, 'unresolved role stays fail-closed');
            await page.evaluate(`window.userinfo = { siteadmin: 2560 }; window.features = 0x08000000; ${roleCode}\n${shellCode}`);
            await page.waitForFunction(() => document.body.classList.contains('nt-role-resolved') &&
                document.body.classList.contains('nt-auditor') &&
                !document.body.classList.contains('nt-nav-loading'));
            const brand = page.locator('#ntAuditorBrand');
            await brand.evaluate(el => el.decode());
            assert.equal(await brand.getAttribute('alt'), 'Connect Secure Access');
            assert.equal(await brand.getAttribute('src'), 'images/connect-wordmark-logo-resized.svg');
            assert.equal(await page.evaluate(() => document.getElementById('page_leftbar').firstElementChild.id), 'ntAuditorBrand', 'auditor wordmark sits at the top of the rail');
            assert.equal(await page.locator('#masthead .masthead-left #ntAuditorBrand').count(), 0);
            assert.equal(await page.locator('#ntOperatorBrand, #ntAdminBrand').count(), 0);
            assert.equal(await page.locator('#LeftMenuRecordedEvents').isVisible(), true);
            assert.equal(await page.locator('#LeftMenuLiveSessions').isVisible(), true);
            assert.equal(await page.locator('#admin-only').isVisible(), false);
            for (const id of ['LeftMenuRecordedEvents', 'LeftMenuLiveSessions']) {
                const link = page.locator('#' + id);
                await link.focus();
                assert.equal(await link.evaluate(el => document.activeElement === el), true, `${id} remains keyboard focusable`);
            }
            await page.evaluate(() => { window.features = 0; });
            await page.waitForFunction(() => !document.body.classList.contains('nt-audit-available'));
            assert.equal(await page.locator('#LeftMenuRecordedEvents').isVisible(), false);
            assert.equal(await page.locator('#LeftMenuLiveSessions').isVisible(), true);
            for (const id of ['account', 'signout']) {
                const button = page.locator('#' + id);
                assert.equal(await button.isVisible(), true);
                await button.focus();
                assert.equal(await button.evaluate(el => document.activeElement === el), true);
            }
            const layout = await page.evaluate(() => {
                const image = document.querySelector('#ntAuditorBrand').getBoundingClientRect();
                const right = document.querySelector('.masthead-right').getBoundingClientRect();
                return { imageRight: image.right, controlsLeft: right.left, controlsRight: right.right, viewport: innerWidth };
            });
            assert.ok(layout.imageRight <= layout.controlsLeft && layout.controlsRight <= layout.viewport, JSON.stringify(layout));
            if (width === 390) {
                await page.evaluate(() => { window.userinfo.siteadmin = 0; });
                await page.waitForFunction(() => !!document.getElementById('ntOperatorBrand') && !document.getElementById('ntAuditorBrand'));
                await page.evaluate(() => { window.userinfo.siteadmin = 2560; });
                await page.waitForFunction(() => !!document.getElementById('ntAuditorBrand') && !document.getElementById('ntOperatorBrand'));
                await page.evaluate(() => { window.userinfo.siteadmin = 8; });
                await page.waitForFunction(() => !document.getElementById('ntAuditorBrand') && !document.getElementById('ntOperatorBrand'));
                await page.evaluate(() => { window.userinfo.siteadmin = 0; });
                await page.waitForFunction(() => !!document.getElementById('ntOperatorBrand'));
                await page.evaluate(() => {
                    window.userinfo.siteadmin = 0xFFFFFFFF;
                });
                await page.waitForFunction(() => !!document.getElementById('ntAdminBrand') && !document.getElementById('ntOperatorBrand'));
            }
            assert.deepEqual(errors, []);
            await page.close();
        }
    } finally {
        await browser.close();
    }
});
