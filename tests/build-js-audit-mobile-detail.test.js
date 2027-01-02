'use strict';
// Real Chrome tests: selecting a Session Audit recording on a narrow viewport
// scrolls the detail into view without stealing focus; desktop is unchanged.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const js = fs.readFileSync(path.join(__dirname, '../modules/meshcentral/public/scripts/custom.js'), 'utf8');
const css = fs.readFileSync(path.join(__dirname, '../modules/meshcentral/public/styles/custom.css'), 'utf8');
const chrome = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

function recordingRows(count) {
    let html = '';
    for (let i = 0; i < count; i++) {
        const n = String(i + 1).padStart(2, '0');
        html += `<tr>
            <td><a href="player.htm?stream=rec-${n}.mcrec">Play</a> <a onclick="gotoDevice('node//${n}','dev')">Device ${n}</a> <a onclick="gotoUser('user//admin','admin')">admin</a> Terminal Session</td>
            <td>10:${String(10 + i).padStart(2, '0')}</td><td>00:05:00</td><td>4 KB</td>
        </tr>`;
    }
    return html;
}

const markup = `<!doctype html><html lang="en"><head><base href="http://fixture.invalid/"><style>${css}</style></head>
<body class="fullscreen">
<div id="masthead"><div class="masthead-left"></div><div class="masthead-right"></div></div>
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
    <div id="p52" style="display:block">
      <div id="p52title"><div class="fs-4">My User Recordings</div></div>
      <div id="p52recordings"><table><tbody>
        <tr class="userTableHeader"><td colspan="4">12/30/2026</td></tr>
        ${recordingRows(12)}
      </tbody></table></div>
    </div>
    <div id="p4"><div id="p4title"><div class="fs-4 fw-bold">Users Account</div></div></div>
    <div id="p60"></div>
  </div>
  <div id="footer"></div>
</div>
<script>
  window.scrollCalls = [];
  var originalScrollIntoView = Element.prototype.scrollIntoView;
  Element.prototype.scrollIntoView = function (options) {
    window.scrollCalls.push({ className: String(this.className || ''), tag: this.tagName, options: options });
    return originalScrollIntoView ? originalScrollIntoView.call(this, options) : undefined;
  };
  window.userinfo = { siteadmin: 4294967295, _id: 'user//admin', name: 'admin' };
  window.features = 0x08000000;
  window.xxcurrentView = 52;
  window.meshes = {};
  window.nodes = {};
  window.meshserver = { send: function () {}, onMessage: function () {}, onStateChanged: function () {} };
  window.go = function (v) { window.xxcurrentView = v; };
  window.QV = function (id, visible) { var el = document.getElementById(id); if (el) el.style.display = visible ? '' : 'none'; };
</script>
</body></html>`;

async function openAudit(browser, options) {
    const opts = options || {};
    const page = await browser.newPage({ viewport: { width: opts.width || 390, height: opts.height || 480 } });
    if (opts.reducedMotion) await page.emulateMedia({ reducedMotion: 'reduce' });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') errors.push('console: ' + message.text()); });
    await page.route('http://fixture.invalid/**', route => {
        const url = new URL(route.request().url());
        if (url.pathname.endsWith('/ntwebapps.ashx')) return route.fulfill({ status: 200, contentType: 'application/json', body: '{"apps":[]}' });
        if (url.pathname.endsWith('/ntgroups.ashx')) return route.fulfill({ status: 200, contentType: 'application/json', body: '{"groups":[]}' });
        if (url.pathname.endsWith('/ntaudit.ashx')) return route.fulfill({ status: 200, contentType: 'application/json', body: '{"recordings":[]}' });
        return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
    });
    await page.setContent(markup);
    await page.addScriptTag({ content: js });
    await page.waitForFunction(() => document.querySelectorAll('#ntSessionAuditWorkspace [data-audit-entry]').length === 12, null, { timeout: 5000 });
    await page.waitForFunction(() => !!document.querySelector('.nt-audit-detail .nt-audit-detail-head h3'), null, { timeout: 5000 });
    return { page, errors };
}

test('selecting a recording at 390px scrolls the detail heading into view without stealing focus', async () => {
    const browser = await chromium.launch(fs.existsSync(chrome) ? { executablePath: chrome, headless: true } : { headless: true });
    try {
        const { page, errors } = await openAudit(browser, { width: 390, height: 480 });
        await page.waitForTimeout(300);
        const initial = await page.evaluate(() => {
            const heading = document.querySelector('.nt-audit-detail .nt-audit-detail-head h3');
            const rect = heading.getBoundingClientRect();
            return { top: rect.top, bottom: rect.bottom, viewportHeight: window.innerHeight, scrollCalls: window.scrollCalls.length };
        });
        assert.equal(initial.scrollCalls, 0, 'initial render does not scroll the detail');
        assert.ok(initial.top > initial.viewportHeight, `initial detail heading starts below the 390px viewport (top ${initial.top}, viewport ${initial.viewportHeight})`);

        // Refresh re-renders the workspace but must not scroll either.
        await page.locator('[data-audit-refresh]').click();
        await page.waitForTimeout(300);
        assert.equal(await page.evaluate(() => window.scrollCalls.length), 0, 'refresh does not scroll the detail');

        const picker = page.getByRole('combobox', { name: 'Recording', exact: true });
        const otherValue = await picker.evaluate(select => [...select.options].find(option => !option.disabled && option.value !== select.value).value);
        await picker.focus();
        await picker.selectOption(otherValue);
        await page.waitForFunction(() => window.scrollCalls.length > 0, null, { timeout: 3000 });
        const calls = await page.evaluate(() => window.scrollCalls.slice());
        assert.equal(calls.length, 1, 'one detail reveal scroll per selection');
        assert.match(calls[0].className, /\bnt-audit-detail\b/);
        assert.deepEqual(calls[0].options, { block: 'start', behavior: 'smooth' });

        await page.waitForFunction(() => {
            const heading = document.querySelector('.nt-audit-detail .nt-audit-detail-head h3');
            if (!heading) return false;
            const rect = heading.getBoundingClientRect();
            return rect.top >= 0 && rect.top < window.innerHeight;
        }, null, { timeout: 3000 });
        const after = await page.evaluate(() => {
            const heading = document.querySelector('.nt-audit-detail .nt-audit-detail-head h3');
            const rect = heading.getBoundingClientRect();
            const active = document.activeElement;
            return {
                headingTop: rect.top,
                headingText: heading.textContent,
                viewportHeight: window.innerHeight,
                scrollY: window.scrollY,
                activeTag: active ? active.tagName : null,
                activePicker: active ? active.hasAttribute('data-audit-picker') : false
            };
        });
        assert.ok(after.headingTop >= 0 && after.headingTop < after.viewportHeight, 'detail heading is in the viewport after selection');
        assert.ok(after.scrollY > 0, 'page scrolled to reveal the detail');
        assert.equal(after.activeTag, 'SELECT', 'scroll does not steal focus from the recording picker');
        assert.equal(after.activePicker, true, 'focus stays on the recording picker');
        assert.match(after.headingText, /^Device \d+$/);
        assert.deepEqual(errors, []);
        await page.close();
    } finally {
        await browser.close();
    }
});

test('reduced motion uses auto scrolling and desktop does not scroll the detail', async () => {
    const browser = await chromium.launch(fs.existsSync(chrome) ? { executablePath: chrome, headless: true } : { headless: true });
    try {
        const reduced = await openAudit(browser, { width: 390, height: 480, reducedMotion: true });
        const picker = reduced.page.getByRole('combobox', { name: 'Recording', exact: true });
        const otherValue = await picker.evaluate(select => [...select.options].find(option => !option.disabled && option.value !== select.value).value);
        await picker.selectOption(otherValue);
        await reduced.page.waitForFunction(() => window.scrollCalls.length > 0, null, { timeout: 3000 });
        const reducedCalls = await reduced.page.evaluate(() => window.scrollCalls.slice());
        assert.equal(reducedCalls.length, 1);
        assert.deepEqual(reducedCalls[0].options, { block: 'start', behavior: 'auto' });
        assert.deepEqual(reduced.errors, []);
        await reduced.page.close();

        const desktop = await openAudit(browser, { width: 1280, height: 900 });
        const desktopTarget = desktop.page.locator('[data-audit-entry]').nth(1);
        const desktopFile = await desktopTarget.getAttribute('data-audit-recording');
        await desktopTarget.click();
        await desktop.page.waitForTimeout(300);
        const desktopState = await desktop.page.evaluate(file => ({
            scrollCalls: window.scrollCalls.length,
            scrolled: window.scrollY,
            heading: document.querySelector('.nt-audit-detail .nt-audit-detail-head h3').textContent,
            activeFile: document.activeElement ? document.activeElement.getAttribute('data-audit-recording') : null,
            selectedFile: file
        }), desktopFile);
        assert.equal(desktopState.scrollCalls, 0, 'desktop keeps its existing no-scroll behavior');
        assert.match(desktopState.heading, /^Device \d+$/);
        assert.equal(desktopState.activeFile, desktopState.selectedFile, 'desktop selection keeps focus on the clicked recording');
        assert.deepEqual(desktop.errors, []);
        await desktop.page.close();
    } finally {
        await browser.close();
    }
});
