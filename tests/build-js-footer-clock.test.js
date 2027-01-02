'use strict';
// Real Chrome tests for the topbar clock replacing the authenticated footer.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const js = fs.readFileSync(path.join(__dirname, '../modules/meshcentral/public/scripts/custom.js'), 'utf8');
const css = fs.readFileSync(path.join(__dirname, '../modules/meshcentral/public/styles/custom.css'), 'utf8');
const chrome = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

function appMarkup(options) {
    const opts = options || {};
    const mastheadRight = opts.mastheadRight === false ? '' : '<div class="masthead-right"><button id="existingAction" type="button">Action</button></div>';
    const masthead = opts.masthead === false ? '' : `<div id="masthead"><div class="masthead-left"></div>${mastheadRight}</div>`;
    const footer = opts.footerHtml !== undefined ? opts.footerHtml :
        '<div id="footer"><span id="ntFooterCopyright">Copyright © NT360 Sdn Bhd</span><span id="ntFooterClock">old clock</span><div class="footer2"><a id="termsLinkFooter" href="terms">Terms</a></div></div>';
    return `<!doctype html><html lang="en"><head><base href="http://fixture.invalid/"><style>${css}</style></head>
<body>
${masthead}
<div id="container">
  <div id="page_leftbar"><nav class="nav flex-column">
    <a class="nav-link" id="LeftMenuMyDevices">Devices</a>
    <a class="nav-link" id="LeftMenuMyAccount">Account</a>
    <a class="nav-link" id="LeftMenuMyEvents">Events</a>
    <a class="nav-link" id="LeftMenuMyFiles">Files</a>
    <a class="nav-link" id="LeftMenuMyUsers">Users</a>
    <a class="nav-link" id="LeftMenuMyServer">Server</a>
  </nav></div>
  <div id="topbar"><table id="MainMenuSpan" style="display:none"><tr><td id="MainMenuMyDevices" class="topbar_td">My Devices</td></tr></table>
    <div id="EventsSubMenuSpan" style="display:none"><table id="EventsSubMenu"><tr><td id="EventsLive" class="topbar_td">Events</td></tr></table></div></div>
  <div id="column_l">
    <div id="p1">
      <div id="p1title"><div class="fs-4 fw-bold"><span class="nt-device-page-title">My Devices</span></div></div>
      <div id="devListToolbarSpan"><div id="devListToolbar">
        <input id="SelectAllButton" type="button" value="Select All"><input id="SearchInput" type="text">
        <select id="DevFilterSelect"><option value="0">All</option></select>
        <select id="viewselect"><option value="1" selected>Columns</option><option value="2">List</option><option value="3">Desktops</option><option value="5">Desktops</option></select>
        <select id="sortselect"><option>Group</option></select>
      </div></div>
      <div id="xdevices"></div>
    </div>
    <div id="p4"><div id="p4title"><div class="fs-4 fw-bold">Users Account</div></div></div>
    <div id="p60"></div>
  </div>
  ${footer}
</div>
<script>
  window.userinfo = { siteadmin: 4294967295, _id: 'user//admin', name: 'admin' };
  window.features = 0x08000000;
  window.xxcurrentView = 1;
  window.meshes = {};
  window.nodes = {};
  window.meshserver = { send: function () {}, onMessage: function () {}, onStateChanged: function () {} };
  window.go = function (v) { window.xxcurrentView = v; };
  window.QV = function (id, visible) { var el = document.getElementById(id); if (el) el.style.display = visible ? '' : 'none'; };
  ${opts.nativeFooter ? `
  window.footerToggleCalls = 0;
  window.adjustPanels = function () {
      document.body.classList.remove('nofooter');
      var footer = document.getElementById('footer');
      if (footer) { footer.hidden = false; footer.style.display = ''; }
  };
  window.toggleFooterBarMode = function () {
      window.footerToggleCalls++;
      window.adjustPanels();
  };
  ` : ''}
</script>
</body></html>`;
}

async function openApp(browser, options) {
    const page = await browser.newPage({ viewport: { width: 1270, height: 900 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') errors.push('console: ' + message.text()); });
    await page.route('http://fixture.invalid/**', route => {
        const url = new URL(route.request().url());
        if (url.pathname.endsWith('/ntwebapps.ashx')) return route.fulfill({ status: 200, contentType: 'application/json', body: '{"apps":[]}' });
        if (url.pathname.endsWith('/ntgroups.ashx')) return route.fulfill({ status: 200, contentType: 'application/json', body: '{"groups":[]}' });
        return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
    });
    await page.setContent(appMarkup(options));
    await page.addScriptTag({ content: js });
    return { page, errors };
}

test('authenticated footer is hidden and the clock moves into masthead-right as nt-top-clock', async () => {
    const browser = await chromium.launch(fs.existsSync(chrome) ? { executablePath: chrome, headless: true } : { headless: true });
    try {
        const { page, errors } = await openApp(browser);
        await page.waitForFunction(() => {
            const clock = document.getElementById('ntFooterClock');
            return clock && clock.parentElement && clock.parentElement.classList.contains('masthead-right') && !clock.textContent.includes('old clock');
        }, null, { timeout: 5000 });
        const state = await page.evaluate(() => {
            const clock = document.getElementById('ntFooterClock');
            const appearance = document.getElementById('ntConnectAppearance');
            const footer = document.getElementById('footer');
            const terms = document.getElementById('termsLinkFooter');
            return {
                bodyNoFooter: document.body.classList.contains('nofooter'),
                footerHidden: footer ? footer.hidden : null,
                footerDisplay: footer ? getComputedStyle(footer).display : null,
                copyrightExists: !!document.getElementById('ntFooterCopyright'),
                clockParentClass: clock.parentElement ? clock.parentElement.className : null,
                clockClass: clock.className,
                clockText: clock.textContent,
                clockBeforeAppearance: !!(appearance && (clock.compareDocumentPosition(appearance) & Node.DOCUMENT_POSITION_FOLLOWING)),
                appearanceExists: !!appearance,
                existingAction: !!document.getElementById('existingAction'),
                termsInFooter: !!(footer && terms && footer.contains(terms)),
                termsParentId: terms && terms.closest('#footer') ? terms.closest('#footer').id : null,
                mastheadContainsTerms: document.getElementById('masthead').contains(terms)
            };
        });
        assert.equal(state.bodyNoFooter, true, 'body gets nofooter');
        assert.equal(state.footerHidden, true, 'footer is hidden');
        assert.equal(state.footerDisplay, 'none', 'footer has display none');
        assert.equal(state.copyrightExists, false, 'copyright is not created and stale copyright is removed');
        assert.equal(state.clockParentClass, 'masthead-right');
        assert.match(state.clockClass, /\bnt-top-clock\b/);
        assert.match(state.clockText, /GMT\+8 · Malaysia$/);
        assert.equal(state.existingAction, true, 'existing masthead actions are preserved');
        assert.equal(state.appearanceExists, true);
        assert.equal(state.clockBeforeAppearance, true, 'clock is inserted before #ntConnectAppearance');
        assert.equal(state.termsInFooter, true, 'Terms stays in the hidden footer');
        assert.equal(state.termsParentId, 'footer');
        assert.equal(state.mastheadContainsTerms, false, 'Terms is not moved to the masthead');

        const firstClock = state.clockText;
        await page.waitForFunction(previous => {
            const clock = document.getElementById('ntFooterClock');
            return clock && clock.textContent !== previous;
        }, firstClock, { timeout: 2500 });
        const nextClock = await page.evaluate(() => document.getElementById('ntFooterClock').textContent);
        assert.notEqual(nextClock, firstClock, 'clock still updates every second');
        assert.match(nextClock, /GMT\+8 · Malaysia$/);
        assert.deepEqual(errors, []);
        await page.close();
    } finally {
        await browser.close();
    }
});

test('native adjustPanels and toggleFooterBarMode cannot re-enable the hidden footer and wrappers stay single', async () => {
    const browser = await chromium.launch(fs.existsSync(chrome) ? { executablePath: chrome, headless: true } : { headless: true });
    try {
        const { page, errors } = await openApp(browser, { nativeFooter: true });
        await page.waitForFunction(() => document.body.classList.contains('nofooter') && document.getElementById('footer').hidden === true, null, { timeout: 5000 });
        const initial = await page.evaluate(() => {
            window.__adjustRef = window.adjustPanels;
            window.__toggleRef = window.toggleFooterBarMode;
            return {
                adjustLocked: window.adjustPanels.__ntFooterLocked === true,
                toggleLocked: window.toggleFooterBarMode.__ntFooterLocked === true
            };
        });
        assert.deepEqual(initial, { adjustLocked: true, toggleLocked: true });

        const afterAdjust = await page.evaluate(() => {
            window.adjustPanels();
            const footer = document.getElementById('footer');
            return {
                noFooter: document.body.classList.contains('nofooter'),
                hidden: footer.hidden,
                display: getComputedStyle(footer).display,
                sameAdjust: window.adjustPanels === window.__adjustRef,
                sameToggle: window.toggleFooterBarMode === window.__toggleRef
            };
        });
        assert.deepEqual(afterAdjust, { noFooter: true, hidden: true, display: 'none', sameAdjust: true, sameToggle: true }, 'adjustPanels wrapper restores nofooter/footer hidden without rewrapping');

        const afterToggle = await page.evaluate(() => {
            window.toggleFooterBarMode();
            const footer = document.getElementById('footer');
            return {
                toggles: window.footerToggleCalls,
                noFooter: document.body.classList.contains('nofooter'),
                hidden: footer.hidden,
                display: getComputedStyle(footer).display,
                sameAdjust: window.adjustPanels === window.__adjustRef,
                sameToggle: window.toggleFooterBarMode === window.__toggleRef
            };
        });
        assert.deepEqual(afterToggle, { toggles: 1, noFooter: true, hidden: true, display: 'none', sameAdjust: true, sameToggle: true }, 'toggleFooterBarMode wrapper keeps footer hidden and does not rewrap');

        // The 800ms install pass must not double-wrap either native function.
        await page.waitForTimeout(1000);
        const afterLaterInstall = await page.evaluate(() => ({
            sameAdjust: window.adjustPanels === window.__adjustRef,
            sameToggle: window.toggleFooterBarMode === window.__toggleRef,
            noFooter: document.body.classList.contains('nofooter'),
            hidden: document.getElementById('footer').hidden
        }));
        assert.deepEqual(afterLaterInstall, { sameAdjust: true, sameToggle: true, noFooter: true, hidden: true });
        assert.deepEqual(errors, []);
        await page.close();
    } finally {
        await browser.close();
    }
});

test('missing masthead-right falls back to the masthead, while masthead-less SSH/player pages get no injection', async () => {
    const browser = await chromium.launch(fs.existsSync(chrome) ? { executablePath: chrome, headless: true } : { headless: true });
    try {
        const fallback = await openApp(browser, { mastheadRight: false });
        await fallback.page.waitForFunction(() => {
            const clock = document.getElementById('ntFooterClock');
            return clock && clock.classList.contains('nt-top-clock') && /GMT\+8 · Malaysia$/.test(clock.textContent) && !clock.textContent.includes('old clock');
        }, null, { timeout: 5000 });
        const state = await fallback.page.evaluate(() => {
            const clock = document.getElementById('ntFooterClock');
            return {
                parentId: clock.parentElement ? clock.parentElement.id : null,
                parentTag: clock.parentElement ? clock.parentElement.tagName : null,
                text: clock.textContent,
                bodyNoFooter: document.body.classList.contains('nofooter'),
                footerHidden: document.getElementById('footer').hidden,
                copyrightExists: !!document.getElementById('ntFooterCopyright')
            };
        });
        assert.equal(state.parentId, 'masthead');
        assert.equal(state.parentTag, 'DIV');
        assert.match(state.text, /GMT\+8 · Malaysia$/);
        assert.equal(state.bodyNoFooter, true);
        assert.equal(state.footerHidden, true);
        assert.equal(state.copyrightExists, false);
        const first = state.text;
        await fallback.page.waitForFunction(previous => document.getElementById('ntFooterClock').textContent !== previous, first, { timeout: 2500 });
        assert.deepEqual(fallback.errors, []);
        await fallback.page.close();

        // SSH/player pages load custom.js but have no masthead or footer. They
        // must not receive a clock or any layout-affecting footer/body change.
        const page = await browser.newPage({ viewport: { width: 1270, height: 900 } });
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        page.on('console', message => { if (message.type() === 'error') errors.push('console: ' + message.text()); });
        await page.route('**/*', route => route.fulfill({ status: 200, contentType: 'application/json', body: '{}' }));
        await page.setContent(`<!doctype html><html lang="en"><head><base href="http://fixture.invalid/"><style>body{margin:0}#p11{height:120px}</style></head>
            <body><div id="p11">SSH terminal or player surface</div></body></html>`);
        const before = await page.evaluate(() => {
            const rect = document.getElementById('p11').getBoundingClientRect();
            return { top: rect.top, height: rect.height, scrollHeight: document.documentElement.scrollHeight };
        });
        await page.addScriptTag({ content: js });
        await page.waitForTimeout(1200);
        const after = await page.evaluate(() => {
            const rect = document.getElementById('p11').getBoundingClientRect();
            return {
                clock: !!document.getElementById('ntFooterClock'),
                noFooterClass: document.body.classList.contains('nofooter'),
                topbarStyle: !!document.getElementById('ntTopbarEmptyStyle'),
                top: rect.top,
                height: rect.height,
                scrollHeight: document.documentElement.scrollHeight
            };
        });
        assert.equal(after.clock, false, 'SSH/player page receives no clock');
        assert.equal(after.noFooterClass, false, 'SSH/player page is not marked nofooter');
        assert.equal(after.topbarStyle, false, 'no shell style is injected without a masthead');
        assert.equal(after.top, before.top, 'SSH/player content is not pushed down');
        assert.equal(after.height, before.height);
        assert.equal(after.scrollHeight, before.scrollHeight);
        assert.deepEqual(errors, []);
        await page.close();
    } finally {
        await browser.close();
    }
});

test('login page keeps its own footer and does not get the top clock', async () => {
    const browser = await chromium.launch(fs.existsSync(chrome) ? { executablePath: chrome, headless: true } : { headless: true });
    try {
        const page = await browser.newPage({ viewport: { width: 1270, height: 900 } });
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        page.on('console', message => { if (message.type() === 'error') errors.push('console: ' + message.text()); });
        await page.route('**/*', route => route.fulfill({ status: 200, contentType: 'application/json', body: '{}' }));
        await page.setContent(`<!doctype html><html lang="en"><head>
            <meta name="viewport" content="width=device-width,initial-scale=1">
        </head><body class="login">
            <img id="loginPicture">
            <div id="loginpanel"><form id="loginpanelform" action="login" method="post"><table>
                <tr><td id="loginusername">Email:</td><td><input id="username" placeholder="Email"></td></tr>
                <tr><td id="loginpassword">Password:</td><td><input id="password" type="password"></td></tr>
                <tr><td></td><td><input id="loginButton" type="submit" value="Log In"></td></tr>
            </table></form></div>
            <div id="footer"><a id="loginFooterLink" href="terms">Terms</a></div>
        </body></html>`);
        await page.addScriptTag({ content: js });
        await page.waitForFunction(() => document.querySelectorAll('label.nt-login-label').length >= 3, null, { timeout: 4000 });
        const state = await page.evaluate(() => ({
            bodyNoFooter: document.body.classList.contains('nofooter'),
            footerHidden: document.getElementById('footer').hidden,
            footerDisplay: getComputedStyle(document.getElementById('footer')).display,
            loginFooterLink: !!document.getElementById('loginFooterLink'),
            clock: !!document.getElementById('ntFooterClock'),
            copyright: !!document.getElementById('ntFooterCopyright')
        }));
        assert.equal(state.bodyNoFooter, false, 'login page is not marked nofooter');
        assert.equal(state.footerHidden, false, 'login footer is not hidden');
        assert.notEqual(state.footerDisplay, 'none');
        assert.equal(state.loginFooterLink, true, 'login footer content is untouched');
        assert.equal(state.clock, false, 'login page does not mount the authenticated top clock');
        assert.equal(state.copyright, false);
        assert.deepEqual(errors, []);
        await page.close();
    } finally {
        await browser.close();
    }
});
