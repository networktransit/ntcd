'use strict';
// Real Chrome tests against markup and functions extracted from both default3
// templates. No server, no live mutations.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { chromium } = require('playwright');

const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const variants = [
    { name: 'default3', file: 'modules/meshcentral/views/default3.handlebars' },
    { name: 'default3-min', file: 'modules/meshcentral/views/default3-min.handlebars' }
];

function read(file) { return fs.readFileSync(file, 'utf8'); }
function tagWithId(source, tag, id) {
    const re = new RegExp('<' + tag + '\\b[^>]*\\bid=(?:"' + id + '"|' + id + '(?=[\\s/>]))[^>]*>');
    const match = source.match(re);
    assert(match, `${tag}#${id} not found`);
    return match[0];
}
function spanWithId(source, id) {
    const re = new RegExp('<span\\b[^>]*\\bid=(?:"' + id + '"|' + id + '(?=[\\s/>]))[^>]*>[\\s\\S]*?<\\/span>');
    const match = source.match(re);
    assert(match, `span#${id} not found`);
    return match[0];
}
function between(source, startText, endText) {
    const start = source.indexOf(startText);
    assert(start >= 0, `Missing ${startText}`);
    const end = source.indexOf(endText, start + startText.length);
    assert(end > start, `Missing ${endText}`);
    return source.slice(start, end);
}

(async () => {
    const browser = await chromium.launch({ headless: true, executablePath: CHROME });
    try {
        for (const variant of variants) {
            const source = read(variant.file);
            const label = variant.name;

            // 1. View-selector keyboard operability (Enter/Space once, mouse unchanged).
            {
                const ids = [1, 2, 3, 4, 5];
                const names = { 1: 'Columns', 2: 'List', 3: 'Desktops Fixed Width', 4: 'Map', 5: 'Desktops' };
                const markup = ids.map(id => spanWithId(source, 'devViewButton' + id)).join('\n');
                const page = await browser.newPage();
                try {
                    await page.setContent(`<!doctype html><style>#viewport span{display:inline-block;width:24px;height:24px}</style><div id="viewport">${markup}</div>
                        <script>
                            window.calls = [];
                            function onDeviceViewChange(n) { window.calls.push(n); }
                            document.addEventListener('keydown', function (event) {
                                var control = event.target && event.target.closest && event.target.closest('#devViewButton1, #devViewButton2, #devViewButton3, #devViewButton4, #devViewButton5');
                                if (!control || (event.key !== 'Enter' && event.key !== ' ')) return;
                                if (event.key === 'Enter' && (control.id === 'devViewButton3' || control.id === 'devViewButton5')) return;
                                event.preventDefault();
                                control.click();
                            });
                        </script>`);
                    await page.evaluate(() => {
                        for (var i = 1; i <= 5; i++) document.getElementById('devViewButton' + i).style.display = '';
                    });
                    for (const id of ids) {
                        const button = page.locator('#devViewButton' + id);
                        assert.equal(await button.getAttribute('role'), 'button', `${label} devViewButton${id} role`);
                        assert.equal(await button.getAttribute('tabindex'), '0', `${label} devViewButton${id} tabindex`);
                        assert.equal(await button.getAttribute('aria-label'), names[id], `${label} devViewButton${id} aria-label`);
                        assert.ok(await button.getAttribute('title'), `${label} devViewButton${id} title`);
                        assert.equal(await button.getAttribute('onkeypress'), null, `${label} devViewButton${id} duplicate onkeypress removed`);
                        const keydown = await button.getAttribute('onkeydown');
                        assert.match(keydown, /event\.key === 'Enter'/, `${label} devViewButton${id} Enter handler`);
                        assert.match(keydown, /event\.key === ' '/, `${label} devViewButton${id} Space handler`);
                        assert.match(keydown, /!event\.repeat/, `${label} devViewButton${id} repeat guard`);
                        assert.match(keydown, /event\.preventDefault\(\)/, `${label} devViewButton${id} preventDefault`);

                        // Mouse click remains a single invocation.
                        await page.evaluate(() => { window.calls = []; });
                        await button.click();
                        assert.deepEqual(await page.evaluate(() => window.calls), [id], `${label} devViewButton${id} mouse click`);

                        // Enter activates exactly once (including with custom.js's document keydown adapter present).
                        await page.evaluate(() => { window.calls = []; });
                        await button.focus();
                        await page.keyboard.press('Enter');
                        assert.deepEqual(await page.evaluate(() => window.calls), [id], `${label} devViewButton${id} Enter once`);

                        // Space activates exactly once.
                        await page.evaluate(() => { window.calls = []; });
                        await button.focus();
                        await page.keyboard.press('Space');
                        assert.deepEqual(await page.evaluate(() => window.calls), [id], `${label} devViewButton${id} Space once`);
                    }
                    // Held key repeats must not re-trigger.
                    await page.evaluate(() => {
                        window.calls = [];
                        const button = document.getElementById('devViewButton1');
                        button.focus();
                        for (const key of ['Enter', ' ']) {
                            button.dispatchEvent(new KeyboardEvent('keydown', { key, repeat: true, bubbles: true, cancelable: true }));
                        }
                    });
                    assert.deepEqual(await page.evaluate(() => window.calls), [], `${label} devViewButton1 repeat guarded`);
                } finally {
                    await page.close();
                }
            }

            // 2. Skip link and landmarks.
            {
                const bodyTag = source.match(/<body\b[^>]*>/)[0];
                const afterBody = source.slice(source.indexOf(bodyTag) + bodyTag.length);
                const firstScript = afterBody.indexOf('<script');
                assert(firstScript >= 0, `${label} first script after body`);
                const bodyPrefix = afterBody.slice(0, firstScript);
                const skipLink = '<a class="nt-skip-link" href="#column_l">Skip to main content</a>';
                assert.ok(bodyPrefix.includes(skipLink), `${label} skip link directly after body`);

                const masthead = tagWithId(source, 'div', 'masthead');
                const nav = source.match(/<nav\b[^>]*>/);
                assert(nav, `${label} nav landmark`);
                const column = tagWithId(source, 'div', 'column_l');
                const footer = tagWithId(source, 'div', 'footer');

                // No duplicate landmark markup.
                for (const [tag, id] of [['div', 'masthead'], ['div', 'column_l'], ['div', 'footer']]) {
                    const re = new RegExp('<' + tag + '\\b[^>]*\\bid=(?:"' + id + '"|' + id + '(?=[\\s/>]))', 'g');
                    assert.equal((source.match(re) || []).length, 1, `${label} unique ${id}`);
                }
                assert.equal((source.match(/<nav\b/g) || []).length, 1, `${label} unique nav`);
                assert.equal((source.match(/role="banner"/g) || []).length, 1, `${label} single banner`);
                assert.equal((source.match(/role="main"/g) || []).length, 1, `${label} single main`);
                assert.equal((source.match(/role="contentinfo"/g) || []).length, 1, `${label} single contentinfo`);

                const page = await browser.newPage();
                try {
                    await page.setContent(`<!doctype html><html><head></head>${bodyTag}${bodyPrefix}
                        ${masthead}</div>
                        <div id="page_leftbar">${nav[0]}</nav></div>
                        ${column}</div>
                        ${footer}</div>
                    </body></html>`);
                    const result = await page.evaluate(() => {
                        const first = document.body.firstElementChild;
                        const skips = Array.from(document.querySelectorAll('.nt-skip-link'));
                        return {
                            firstTag: first && first.tagName,
                            firstClass: first && first.className,
                            firstHref: first && first.getAttribute('href'),
                            firstText: first && first.textContent.trim(),
                            skipCount: skips.length,
                            mastheadRole: document.getElementById('masthead').getAttribute('role'),
                            navLabel: document.querySelector('#page_leftbar nav').getAttribute('aria-label'),
                            columnRole: document.getElementById('column_l').getAttribute('role'),
                            columnTabIndex: document.getElementById('column_l').getAttribute('tabindex'),
                            footerRole: document.getElementById('footer').getAttribute('role')
                        };
                    });
                    assert.equal(result.firstTag, 'A', `${label} skip link is first body element`);
                    assert.equal(result.firstClass, 'nt-skip-link', `${label} skip link class`);
                    assert.equal(result.firstHref, '#column_l', `${label} skip link target`);
                    assert.equal(result.firstText, 'Skip to main content', `${label} skip link text`);
                    assert.equal(result.skipCount, 1, `${label} one skip link`);
                    assert.equal(result.mastheadRole, 'banner', `${label} masthead banner`);
                    assert.equal(result.navLabel, 'Primary', `${label} nav label`);
                    assert.equal(result.columnRole, 'main', `${label} column main`);
                    assert.equal(result.columnTabIndex, '-1', `${label} main target focusable`);
                    assert.equal(result.footerRole, 'contentinfo', `${label} footer contentinfo`);
                } finally {
                    await page.close();
                }
            }

            // 4. Notification popup semantics and close control name/keyboard.
            {
                const boxTag = tagWithId(source, 'div', 'notifiyBox');
                assert.match(boxTag, /role="status"|role=status/, `${label} notifiyBox role=status`);
                assert.match(boxTag, /aria-live="polite"|aria-live=polite/, `${label} notifiyBox aria-live`);
                const drawFunctions = between(source, 'function drawNotifications(', 'function notificationSelected(');
                assert.match(drawFunctions, /data-notification-action="clear"/, `${label} clear control present`);
                assert.match(drawFunctions, /aria-label="' \+ "Clear this notification" \+ '"/, `${label} clear control accessible name`);

                const page = await browser.newPage();
                try {
                    await page.setContent(`${boxTag}
                        <script>
                            var notifications = [{ id: 1, text: 'First', time: 1 }, { id: 2, text: 'Second', time: 2 }];
                            window.deleted = [];
                            function Q(id) { return document.getElementById(id); }
                            function QH(id, html) { Q(id).innerHTML = html; }
                            function getstore() { return 0; }
                            function format(s) { return s; }
                            function printDateTime() { return 'date'; }
                            function EscapeHtml(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
                            function notificationDelete(id) { window.deleted.push(id); }
                            ${drawFunctions}
                            drawNotifications();
                            Q('notifiyBox').style.display = '';
                        </script>`);
                    assert.equal(await page.locator('#notifiyBox').getAttribute('role'), 'status', `${label} runtime role`);
                    assert.equal(await page.locator('#notifiyBox').getAttribute('aria-live'), 'polite', `${label} runtime aria-live`);
                    const clearButtons = page.getByRole('button', { name: 'Clear this notification' });
                    assert.equal(await clearButtons.count(), 2, `${label} two named clear buttons`);
                    const firstClear = page.locator('#notifyx1 [data-notification-action="clear"]');
                    assert.equal(await firstClear.evaluate(el => el.tagName), 'BUTTON', `${label} clear is native button`);
                    assert.equal(await firstClear.getAttribute('type'), 'button', `${label} clear type`);
                    assert.equal(await firstClear.getAttribute('aria-label'), 'Clear this notification', `${label} clear aria-label`);
                    await firstClear.focus();
                    await page.keyboard.press('Enter');
                    await page.keyboard.press('Space');
                    assert.deepEqual(await page.evaluate(() => window.deleted), [1, 1], `${label} clear Enter/Space`);
                } finally {
                    await page.close();
                }
            }

            // 6. Static search/filter/control accessible names.
            {
                const expected = {
                    SearchInput: 'Search devices',
                    KvmSearchInput: 'Search devices',
                    UserSearchInput: 'Filter users',
                    sortselect: 'Sort devices',
                    viewselect: 'Device view',
                    sizeselect: 'Device size',
                    DevFilterSelect: 'Filter devices',
                    mapSearchLocation: 'Search location',
                    p18SearchInput: 'Search software'
                };
                const parts = [];
                for (const id of Object.keys(expected)) {
                    const tag = (id === 'SearchInput' || id === 'KvmSearchInput' || id === 'UserSearchInput' || id === 'mapSearchLocation' || id === 'p18SearchInput') ? 'input' : 'select';
                    const markup = tagWithId(source, tag, id);
                    parts.push(markup + (tag === 'select' ? '</select>' : ''));
                }
                const page = await browser.newPage();
                try {
                    await page.setContent(`<!doctype html><div id="fixture">${parts.join('\n')}</div>`);
                    for (const [id, name] of Object.entries(expected)) {
                        assert.equal(await page.locator('#' + id).getAttribute('aria-label'), name, `${label} #${id} aria-label`);
                        assert.equal(await page.getByLabel(name, { exact: true }).count() >= 1, true, `${label} #${id} accessible name`);
                    }
                    assert.equal(await page.getByLabel('Search devices', { exact: true }).count(), 2, `${label} both device searches named`);
                    const searchTitle = await page.locator('#SearchInput').getAttribute('title');
                    assert.match(searchTitle, /^Filter devices by name or prefix/, `${label} SearchInput hint preserved in title`);
                    assert.ok(searchTitle.length > 80, `${label} SearchInput hint is not the accessible name`);
                    const kvmTitle = await page.locator('#KvmSearchInput').getAttribute('title');
                    assert.match(kvmTitle, /^Filter devices by name or prefix/, `${label} KvmSearchInput hint preserved in title`);
                    assert.equal(await page.locator('#SearchInput').getAttribute('placeholder'), 'Filter', `${label} SearchInput placeholder preserved`);
                } finally {
                    await page.close();
                }
            }

            // 7. Native night-mode toggle hidden for Connect admin/operator/auditor roles.
            {
                const toggleMatch = source.match(/<div[^>]*id=(?:"toggleNightMenuItem"|toggleNightMenuItem)[^>]*>[\s\S]*?<\/div>/);
                assert(toggleMatch, `${label} toggleNightMenuItem markup`);
                const toggleMarkup = toggleMatch[0];
                assert.match(toggleMarkup, /style="display:none"|style=display:none/, `${label} night toggle hidden by default`);
                const helperStart = source.indexOf('function isConnectManagedRole(');
                assert(helperStart >= 0, `${label} isConnectManagedRole`);
                const helperEnd = source.indexOf('document.addEventListener(', helperStart);
                assert(helperEnd > helperStart, `${label} night helper end`);
                const helpers = source.slice(helperStart, helperEnd);
                const userDropdownStart = source.indexOf('function updateUserDropdown(');
                assert(userDropdownStart >= 0, `${label} updateUserDropdown`);
                const userDropdown = source.slice(userDropdownStart, userDropdownStart + 600);
                assert.match(userDropdown, /updateNightModeMenuItem\(\)/, `${label} updateUserDropdown syncs night mode item`);
                assert.ok(!source.includes("QV('toggleNightMenuItem', ((features2 & 0x00100000) == 0)"), `${label} startup no longer shows native toggle unconditionally`);
                assert.ok(!source.includes('QV("toggleNightMenuItem",!(1048576&features2||2097152&features2))'), `${label} minified startup no longer shows native toggle unconditionally`);

                const page = await browser.newPage();
                try {
                    await page.setContent(`${toggleMarkup}
                        <script>
                            var userinfo = null, features2 = 0;
                            function Q(id) { return document.getElementById(id); }
                            function QV(id, visible) { var el = Q(id); if (el) el.style.display = visible ? '' : 'none'; }
                            ${helpers}
                            window.syncNight = function (role, flags) {
                                userinfo = role === null ? null : { siteadmin: role };
                                features2 = flags || 0;
                                updateNightModeMenuItem();
                                const item = document.getElementById('toggleNightMenuItem');
                                return { display: item.style.display, hiddenAttr: item.getAttribute('aria-hidden') };
                            };
                            window.syncNightIcon = function () {
                                updateNightModeIcon();
                                const item = document.getElementById('toggleNightMenuItem');
                                return { display: item.style.display, hiddenAttr: item.getAttribute('aria-hidden'), text: document.getElementById('nightModeText').textContent };
                            };
                        </script>`);
                    for (const role of [0xFFFFFFFF, 0, 2560]) {
                        const result = await page.evaluate(r => window.syncNight(r, 0), role);
                        assert.equal(result.display, 'none', `${label} role ${role} hides night toggle`);
                        assert.equal(result.hiddenAttr, 'true', `${label} role ${role} aria-hidden`);
                        const iconResult = await page.evaluate(() => window.syncNightIcon());
                        assert.equal(iconResult.display, 'none', `${label} role ${role} stays hidden on updateNightModeIcon`);
                        assert.equal(iconResult.hiddenAttr, 'true', `${label} role ${role} aria-hidden after icon sync`);
                    }
                    for (const role of [2, 8, 512, 2048, 4096]) {
                        const result = await page.evaluate(r => window.syncNight(r, 0), role);
                        assert.equal(result.display, '', `${label} native role ${role} keeps night toggle`);
                        assert.equal(result.hiddenAttr, null, `${label} native role ${role} no aria-hidden`);
                    }
                    const unknown = await page.evaluate(() => window.syncNight(null, 0));
                    assert.equal(unknown.display, 'none', `${label} unknown role hides until resolved`);
                    for (const flag of [0x00100000, 0x00200000]) {
                        const permanent = await page.evaluate(f => window.syncNight(2, f), flag);
                        assert.equal(permanent.display, 'none', `${label} permanent mode ${flag} still hides toggle`);
                    }
                    const nativeIcon = await page.evaluate(() => window.syncNightIcon());
                    assert.equal(nativeIcon.display, 'none', `${label} unknown role stays hidden on updateNightModeIcon`);
                } finally {
                    await page.close();
                }
            }

            // 8. Detector/source cleanup: OTP font stack, placeholder image sources.
            {
                assert.ok(!source.includes('font-family:Arial'), `${label} no Arial font-family`);
                const stack = 'font-family:-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
                assert.equal(source.split(stack).length - 1, 2, `${label} two OTP dialogs use system stack`);
                assert.ok(source.includes('images/icons256-'), `${label} dynamic MainComputerImage source preserved`);
                assert.ok(source.includes('images/login/twitter64.png'), `${label} dynamic auth service logo source preserved`);

                const computer = tagWithId(source, 'img', 'MainComputerImage');
                const authLogo = tagWithId(source, 'img', 'p30userAuthServiceLogo');
                for (const [name, markup] of [['MainComputerImage', computer], ['p30userAuthServiceLogo', authLogo]]) {
                    const src = markup.match(/\bsrc=(?:"([^"]*)"|([^\s>]+))/);
                    assert(src, `${label} ${name} src attribute`);
                    const value = src[1] !== undefined ? src[1] : src[2];
                    assert.ok(value.startsWith('data:image/'), `${label} ${name} placeholder data URI`);
                    assert.ok(!value.includes('commander.ashx'), `${label} ${name} no remote src`);
                    assert.match(markup, /\balt=(?:"[^"]*"|[^\s>]+)/, `${label} ${name} alt attribute`);
                }

                const page = await browser.newPage();
                try {
                    await page.setContent(`<!doctype html><div>${computer}</div><div>${authLogo}</div>`);
                    await page.evaluate(() => { document.getElementById('p30userAuthServiceLogo').style.display = ''; });
                    await page.waitForFunction(() => {
                        const a = document.getElementById('MainComputerImage');
                        const b = document.getElementById('p30userAuthServiceLogo');
                        return a.complete && b.complete && a.naturalWidth > 0 && b.naturalWidth > 0;
                    });
                    const images = await page.evaluate(() => {
                        const read = id => {
                            const img = document.getElementById(id);
                            return { naturalWidth: img.naturalWidth, naturalHeight: img.naturalHeight, alt: img.getAttribute('alt'), src: img.getAttribute('src') };
                        };
                        return { computer: read('MainComputerImage'), logo: read('p30userAuthServiceLogo') };
                    });
                    assert.ok(images.computer.naturalWidth > 0, `${label} MainComputerImage placeholder decodes`);
                    assert.ok(images.logo.naturalWidth > 0, `${label} p30userAuthServiceLogo placeholder decodes`);
                    assert.equal(images.computer.alt, '', `${label} MainComputerImage decorative alt`);
                    assert.equal(images.logo.alt, '', `${label} p30userAuthServiceLogo decorative alt`);
                } finally {
                    await page.close();
                }
            }
            console.log(`audit template markup checks passed: ${label}`);
        }
    } finally {
        await browser.close();
    }
})().catch(error => { console.error(error); process.exitCode = 1; });
