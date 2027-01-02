'use strict';
// Live-Impeccable audit fixes for the classic (default/default-min) templates.
// Uses the real template markup and runtime functions in Google Chrome; no server is contacted.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { chromium } = require('playwright');

const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const variants = ['default', 'default-min'];
const SYSTEM_STACK = 'font-family:-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';

function readTemplate(variant) {
    return fs.readFileSync(`modules/meshcentral/views/${variant}.handlebars`, 'utf8');
}

function bodyMarkup(source) {
    const start = source.indexOf('<body');
    const end = source.indexOf('<script', start);
    assert(start >= 0 && end > start, 'classic body markup');
    return source.slice(start, end);
}

function viewportContent(source) {
    const tag = source.match(/<meta\b[^>]*\bname=["']?viewport["']?[^>]*>/i);
    assert(tag, 'viewport meta tag');
    const content = tag[0].match(/\bcontent=("([^"]*)"|'([^']*)'|([^\s>]+))/i);
    assert(content, 'viewport content');
    return content[2] ?? content[3] ?? content[4];
}

async function stubImageRoutes(page) {
    const gif = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64');
    await page.route('http://fixture.invalid/**', route => route.fulfill({ status: 200, contentType: 'image/gif', body: gif }));
}

(async () => {
    const browser = await chromium.launch({ headless: true, executablePath: CHROME });
    try {
        for (const variant of variants) {
            const source = readTemplate(variant);
            const markup = bodyMarkup(source);

            // 1. Viewport zoom remains enabled and the document language is preserved.
            const viewport = viewportContent(source);
            assert.match(viewport, /user-scalable=1(?:\.0)?(?:,|$)/, `${variant}: user-scalable=1`);
            assert.match(viewport, /initial-scale=1(?:\.0)?(?:,|$)/, `${variant}: initial-scale=1`);
            assert.equal(/maximum-scale/i.test(viewport), false, `${variant}: maximum-scale removed`);
            assert.match(source, /<html\b[^>]*\blang=["']en["']/i, `${variant}: html lang`);

            // 2. Skip link and landmarks in the source markup.
            assert(markup.includes('<a class="nt-skip-link" href="#column_l">Skip to main content</a>'), `${variant}: skip link`);
            assert.match(markup, /<div\b[^>]*\bid=["']?column_l["']?[^>]*\brole=["']?main["']?/i, `${variant}: main landmark`);
            assert.match(markup, /<div\b[^>]*\bid=["']?masthead["']?[^>]*\brole=["']?banner["']?/i, `${variant}: banner landmark`);
            assert.match(markup, /<div\b[^>]*\bid=["']?footer["']?[^>]*\brole=["']?contentinfo["']?/i, `${variant}: contentinfo landmark`);
            assert.match(markup, /<div\b[^>]*\bid=["']?page_leftbar["']?[^>]*\brole=["']?navigation["']?/i, `${variant}: navigation landmark`);
            assert.match(markup, /<div\b[^>]*\bid=["']?page_leftbar["']?[^>]*\baria-label=["']Primary["']/i, `${variant}: primary navigation name`);

            // 3. Notification semantics are present on the static container.
            assert.match(markup, /<div\b[^>]*\bid=["']?notifiyBox["']?[^>]*\brole=["']?status["']?/i, `${variant}: notification role`);
            assert.match(markup, /<div\b[^>]*\bid=["']?notifiyBox["']?[^>]*\baria-live=["']?polite["']?/i, `${variant}: notification aria-live`);

            // 4/5. Lazy Intel AMT commander and detector source cleanup.
            const p14Tag = markup.match(/<iframe\b[^>]*\bid=["']?p14iframe["']?[^>]*>/i);
            assert(p14Tag, `${variant}: p14iframe`);
            assert.equal(/commander\.ashx/i.test(p14Tag[0]), false, `${variant}: no eager commander src`);
            assert(source.includes('function loadAmtCommander()'), `${variant}: loader definition`);
            assert(/if\s*\(x == 14\)\s*\{\s*loadAmtCommander\(\);?\s*\}|14==e&&loadAmtCommander\(\);/.test(source), `${variant}: loader on view 14`);
            assert.equal(source.includes('font-family:Arial'), false, `${variant}: Arial removed`);
            assert.equal(source.split(SYSTEM_STACK).length - 1, 2, `${variant}: approved system font stack`);
            assert.match(markup, /<img\b[^>]*\bid=["']?MainComputerImage["']?[^>]*\bsrc=["'][^"']+["']/i, `${variant}: MainComputerImage placeholder src`);
            assert.match(markup, /<img\b[^>]*\bid=["']?p30userAuthServiceLogo["']?[^>]*\bsrc=["'][^"']+["']/i, `${variant}: p30userAuthServiceLogo placeholder src`);
            const imgTags = [...markup.matchAll(/<img\b[^>]*>/gi)].map(m => m[0]);
            assert.equal(imgTags.filter(tag => !/\bsrc\s*=\s*(?:"[^"]+"|'[^']+'|[^\s>]+)/i.test(tag)).length, 0, `${variant}: no src-less images`);

            // 7. The classic templates have no native "Toggle Light Mode" menu item.
            if (/id=["']?toggleNightMenuItem["']?/i.test(markup)) {
                assert.match(source, /isConnectManagedRole|nt-full-admin|nt-operator-view|nt-auditor/, `${variant}: toggleNightMenuItem must be role-gated`);
            } else {
                assert.equal(markup.includes('Toggle Light Mode'), false, `${variant}: no Toggle Light Mode item`);
            }

            // Render the real classic body markup and verify the DOM landmarks/names.
            const page = await browser.newPage();
            const errors = [];
            page.on('pageerror', error => errors.push(error.message));
            await stubImageRoutes(page);
            await page.setContent(`<!doctype html><base href="http://fixture.invalid/">${markup}`);
            await page.evaluate(() => { document.body.style.display = ''; });
            const dom = await page.evaluate(() => {
                const byId = id => document.getElementById(id);
                const first = document.body.firstElementChild;
                return {
                    firstTag: first && first.tagName,
                    firstClass: first && first.className,
                    firstHref: first && first.getAttribute('href'),
                    firstText: first && first.textContent.trim(),
                    columnRole: byId('column_l') && byId('column_l').getAttribute('role'),
                    columnTabIndex: byId('column_l') && byId('column_l').getAttribute('tabindex'),
                    mastheadRole: byId('masthead') && byId('masthead').getAttribute('role'),
                    footerRole: byId('footer') && byId('footer').getAttribute('role'),
                    leftbarRole: byId('page_leftbar') && byId('page_leftbar').getAttribute('role'),
                    leftbarLabel: byId('page_leftbar') && byId('page_leftbar').getAttribute('aria-label'),
                    notifiyRole: byId('notifiyBox') && byId('notifiyBox').getAttribute('role'),
                    notifiyLive: byId('notifiyBox') && byId('notifiyBox').getAttribute('aria-live'),
                    notifiyLabel: byId('notifiyBox') && byId('notifiyBox').getAttribute('aria-label'),
                    dialogRole: byId('dialog') && byId('dialog').getAttribute('role'),
                    dialogModal: byId('dialog') && byId('dialog').getAttribute('aria-modal'),
                    dialogLabelledby: byId('dialog') && byId('dialog').getAttribute('aria-labelledby'),
                    notificationCount: {
                        role: byId('notificationCount') && byId('notificationCount').getAttribute('role'),
                        label: byId('notificationCount') && byId('notificationCount').getAttribute('aria-label'),
                        tabindex: byId('notificationCount') && byId('notificationCount').getAttribute('tabindex'),
                        controls: byId('notificationCount') && byId('notificationCount').getAttribute('aria-controls'),
                        expanded: byId('notificationCount') && byId('notificationCount').getAttribute('aria-expanded')
                    },
                    labels: Object.fromEntries(['SearchInput', 'KvmSearchInput', 'UserSearchInput', 'sortselect', 'DevFilterSelect', 'viewselect', 'sizeselect', 'mapSearchLocation', 'RealNameCheckBox', 'OnlineCheckBox', 'autoConnectDesktopCheckbox', 'DeskControl', 'p18SearchInput', 'p18ShowStore', 'p40log', 'p13sortdropdown', 'p5sortdropdown'].map(id => [id, byId(id) && byId(id).getAttribute('aria-label')])),
                    titles: Object.fromEntries(['SearchInput', 'KvmSearchInput', 'DevFilterSelect', 'autoConnectDesktopCheckbox'].map(id => [id, byId(id) && byId(id).getAttribute('title')]))
                };
            });
            assert.equal(dom.firstTag, 'A', `${variant}: skip link first element`);
            assert.equal(dom.firstClass, 'nt-skip-link');
            assert.equal(dom.firstHref, '#column_l');
            assert.equal(dom.firstText, 'Skip to main content');
            assert.equal(dom.columnRole, 'main');
            assert.equal(dom.columnTabIndex, '-1');
            assert.equal(dom.mastheadRole, 'banner');
            assert.equal(dom.footerRole, 'contentinfo');
            assert.equal(dom.leftbarRole, 'navigation');
            assert.equal(dom.leftbarLabel, 'Primary');
            assert.equal(dom.notifiyRole, 'status');
            assert.equal(dom.notifiyLive, 'polite');
            assert.equal(dom.notifiyLabel, 'Notifications');
            assert.equal(dom.dialogRole, 'dialog');
            assert.equal(dom.dialogModal, 'true');
            assert.equal(dom.dialogLabelledby, 'id_dialogtitle');
            assert.deepEqual(dom.notificationCount, { role: 'button', label: 'Notifications', tabindex: '0', controls: 'notifiyBox', expanded: 'false' });
            for (const [id, label] of Object.entries(dom.labels)) {
                assert(label && label.trim().length > 0, `${variant}: ${id} accessible name`);
            }
            assert.equal(dom.labels.SearchInput, 'Search devices');
            assert.equal(dom.labels.KvmSearchInput, 'Search devices');
            assert.equal(dom.labels.UserSearchInput, 'Filter users');
            assert.equal(dom.labels.sortselect, 'Sort devices');
            assert.equal(dom.labels.DevFilterSelect, 'Filter devices');
            assert.equal(dom.labels.mapSearchLocation, 'Search location');
            assert.equal(dom.labels.p18SearchInput, 'Search software');
            for (const [id, title] of Object.entries(dom.titles)) {
                assert(title && title.length > 0, `${variant}: ${id} keeps its title hint`);
            }

            // Reveal hidden panels/controls so Chrome computes their accessible names.
            await page.evaluate(() => {
                document.querySelectorAll('[style]').forEach(el => { if (el.style.display === 'none') el.style.display = ''; });
            });
            const roleChecks = [
                ['textbox', 'Search devices', '#SearchInput'],
                ['searchbox', 'Search devices', '#KvmSearchInput'],
                ['searchbox', 'Filter users', '#UserSearchInput'],
                ['combobox', 'Sort devices', '#sortselect'],
                ['combobox', 'Filter devices', '#DevFilterSelect'],
                ['combobox', 'Device view', '#viewselect'],
                ['searchbox', 'Search location', '#mapSearchLocation'],
                ['checkbox', 'OS Name', '#RealNameCheckBox'],
                ['checkbox', 'Online', '#OnlineCheckBox'],
                ['checkbox', 'Auto', '#autoConnectDesktopCheckbox'],
                ['checkbox', 'Input', '#DeskControl'],
                ['textbox', 'Search software', '#p18SearchInput']
            ];
            for (const [role, name, selector] of roleChecks) {
                const count = await page.getByRole(role, { name, exact: true, includeHidden: true }).count();
                assert(count >= 1, `${variant}: ${selector} role=${role} name=${name}`);
            }

            // The placeholder images are valid and decode in Chrome.
            await page.waitForFunction(() => {
                const a = document.getElementById('MainComputerImage');
                const b = document.getElementById('p30userAuthServiceLogo');
                return a && a.complete && a.naturalWidth > 0 && b && b.complete && b.naturalWidth > 0;
            });
            assert.deepEqual(errors, [], `${variant}: no page errors in markup`);

            // 4. Real drawNotifications markup: aria-live container, named/keyboard close control.
            const drawStart = source.indexOf('function drawNotifications(');
            const drawEnd = source.indexOf('function notificationSelected(', drawStart);
            assert(drawStart >= 0 && drawEnd > drawStart, `${variant}: drawNotifications`);
            const notifTag = markup.match(/<div\b[^>]*\bid=["']?notifiyBox["']?[^>]*>/i)[0];
            await page.setContent(`<!doctype html><body>${notifTag}</body>`);
            await page.evaluate(() => { document.getElementById('notifiyBox').style.display = ''; });
            await page.addScriptTag({ content: `
                var notifications=[{id:4,text:'Example notification',time:0},{id:5,text:'Second notification',time:0}];
                var calls=[];
                function getstore(){return 0}
                function format(s){return s}
                function printDateTime(){return 'date'}
                function EscapeHtml(s){return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;')}
                function QH(id,h){document.getElementById(id).innerHTML=h}
                function notificationSelected(id){calls.push(['select',id])}
                function notificationDelete(id){calls.push(['delete',id])}
                function deleteAllNotifications(){calls.push(['clear'])}
                ${source.slice(drawStart, drawEnd)}
                drawNotifications();
            ` });
            assert.equal(await page.locator('#notifiyBox').getAttribute('role'), 'status');
            assert.equal(await page.locator('#notifiyBox').getAttribute('aria-live'), 'polite');
            assert.equal(await page.getByRole('button', { name: 'Clear notification', exact: true }).count(), 2, `${variant}: named close controls`);
            assert.equal(await page.getByRole('button', { name: 'Example notification', exact: true }).count(), 1, `${variant}: named notification selection`);
            const close = page.getByRole('button', { name: 'Clear notification', exact: true }).first();
            assert.equal(await close.getAttribute('tabindex'), '0');
            assert.equal(await close.evaluate(el => el.tagName), 'DIV');
            assert.match(await close.getAttribute('onclick'), /notificationDelete\(4\)/);
            for (const key of ['Enter', 'Space']) {
                await close.focus();
                const before = await page.evaluate(() => calls.length);
                await page.keyboard.press(key);
                assert.equal(await page.evaluate(() => calls.length), before + 1, `${variant}: close ${key}`);
                assert.deepEqual(await page.evaluate(() => calls.at(-1)), ['delete', 4]);
            }
            const select = page.getByRole('button', { name: 'Example notification', exact: true });
            for (const key of ['Enter', 'Space']) {
                await select.focus();
                const before = await page.evaluate(() => calls.length);
                await page.keyboard.press(key);
                assert.equal(await page.evaluate(() => calls.length), before + 1, `${variant}: select ${key}`);
                assert.deepEqual(await page.evaluate(() => calls.at(-1)), ['select', 4]);
            }
            const clearAll = page.getByRole('button', { name: 'Clear all', exact: true });
            await clearAll.focus();
            await page.keyboard.press('Enter');
            assert.deepEqual(await page.evaluate(() => calls.at(-1)), ['clear']);
            await page.close();

            // 5. Real network test: no /commander.ashx until loadAmtCommander() is called.
            const iframeTag = p14Tag[0];
            const commanderSource = source.replace(/\{\{\{domainurl\}\}\}/g, '/');
            const loadStart = commanderSource.indexOf('var p14CommanderLoaded');
            const loadEnd = commanderSource.indexOf('function updateDeviceTimeline(', loadStart);
            assert(loadStart >= 0 && loadEnd > loadStart, `${variant}: commander loader source`);
            const lazyPage = await browser.newPage();
            const lazyErrors = [];
            const requestedPaths = [];
            lazyPage.on('pageerror', error => lazyErrors.push(error.message));
            lazyPage.on('request', request => {
                const u = new URL(request.url());
                if (u.origin === 'http://amt.test') requestedPaths.push(u.pathname);
            });
            await lazyPage.route('http://amt.test/**', route => {
                const pathname = new URL(route.request().url()).pathname;
                if (pathname === '/commander.ashx') {
                    return route.fulfill({
                        status: 200, contentType: 'text/html',
                        body: `<script>
                            window.__amtCalls=[];
                            window.getCurrentMeshNode=function(){window.__amtCalls.push('getCurrentMeshNode');return null};
                            window.disconnect=function(){window.__amtCalls.push('disconnect')};
                            window.setConnectionState=function(v){window.__amtCalls.push('setConnectionState:'+v)};
                            window.setFrameHeight=function(h){window.__amtCalls.push('setFrameHeight:'+h)};
                            window.setAuthCallback=function(cb){window.__amtCalls.push('setAuthCallback:'+typeof cb)};
                        <\/script>` });
                }
                return route.fulfill({ status: 200, contentType: 'text/html', body: `<!doctype html><html><body>${iframeTag}</body></html>` });
            });
            await lazyPage.goto('http://amt.test/', { waitUntil: 'load' });
            await lazyPage.waitForTimeout(250);
            assert.deepEqual(requestedPaths, ['/'], `${variant}: no eager commander.ashx request`);
            await lazyPage.addScriptTag({ content: `
                var currentNode={_id:'node/test/1',conn:4};
                function Q(id){return document.getElementById(id)}
                ${commanderSource.slice(loadStart, loadEnd)}
                window.__guardResult=setupAmtCommanderFrame();
            ` });
            assert.equal(await lazyPage.evaluate(() => window.__guardResult), false, `${variant}: contentWindow guarded before load`);
            const requestPromise = lazyPage.waitForRequest(request => new URL(request.url()).pathname === '/commander.ashx');
            await lazyPage.evaluate(() => loadAmtCommander());
            await requestPromise;
            await lazyPage.waitForFunction(() => {
                const frame = document.getElementById('p14iframe');
                return frame && frame.contentWindow && Array.isArray(frame.contentWindow.__amtCalls) && frame.contentWindow.__amtCalls.includes('setAuthCallback:function');
            });
            const amtCalls = await lazyPage.evaluate(() => document.getElementById('p14iframe').contentWindow.__amtCalls);
            assert(amtCalls.includes('getCurrentMeshNode'), `${variant}: commander sync read node`);
            assert(amtCalls.includes('setConnectionState:true'), `${variant}: commander sync online state`);
            assert(amtCalls.includes('setFrameHeight:650px'), `${variant}: commander sync height`);
            assert(amtCalls.includes('setAuthCallback:function'), `${variant}: commander sync auth callback`);
            assert.equal(requestedPaths.filter(p => p === '/commander.ashx').length, 1, `${variant}: commander loaded once`);
            await lazyPage.evaluate(() => loadAmtCommander());
            await lazyPage.waitForTimeout(100);
            assert.equal(requestedPaths.filter(p => p === '/commander.ashx').length, 1, `${variant}: repeated show does not reload`);
            assert.deepEqual(lazyErrors, [], `${variant}: no commander page errors`);
            await lazyPage.close();
        }
    } finally {
        await browser.close();
    }
    console.log('Classic template audit markup/browser tests passed.');
})().catch(error => { console.error(error); process.exitCode = 1; });
