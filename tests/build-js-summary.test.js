'use strict';
// Real Chrome tests for Summary range wording and chart label density.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const src = fs.readFileSync(path.join(__dirname, '../modules/meshcentral/public/scripts/custom.js'), 'utf8');
const css = fs.readFileSync(path.join(__dirname, '../modules/meshcentral/public/styles/custom.css'), 'utf8');
const chrome = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

function summaryFixture(days) {
    const to = 1767330000000;
    const from = to - days * 86400000;
    const daily = [];
    for (let i = 0; i < days + 1; i++) {
        const d = new Date(from + i * 86400000);
        const date = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
        daily.push({ date, sessions: (i % 4) + 2, accountLogins: i % 2, duration: 60 });
    }
    const hourly = Array.from({ length: 24 }, (_, hour) => ({
        hour, label: String(hour).padStart(2, '0') + ':00', sessions: hour % 4, duration: 60
    }));
    return {
        generatedAt: to, days, from, to, customRange: false,
        totals: { sessions: daily.length, duration: 60 * daily.length, users: 2, targets: 2, devices: 1, apps: 1 },
        daily,
        hourly, topTargets: [], topUsers: [], topUserAccess: [], longestSessions: [],
        concurrentDaily: [], topUserGroups: [], topTargetGroups: [],
        topHours: [{ hour: 9, label: '09:00', sessions: 2, duration: 60 }],
        topDays: [{ date: daily[0].date, sessions: 3, duration: 60 }]
    };
}

const summaryMarkup = `<!doctype html><html lang="en"><head><base href="http://fixture.invalid/"></head>
<body class="fullscreen">
<div id="masthead"><div class="masthead-left"></div><div class="masthead-right"></div></div>
<div id="container">
  <div id="page_leftbar"><nav class="nav flex-column">
    <a class="nav-link" id="LeftMenuMyDevices">Devices</a>
    <a class="nav-link" id="LeftMenuMyEvents">Events</a>
    <a class="nav-link" id="LeftMenuMyUsers">Users</a>
  </nav></div>
  <div id="topbar"><table id="MainMenuSpan" style="display:none"><tr><td id="MainMenuMyDevices" class="topbar_td">My Devices</td></tr></table>
    <div id="EventsSubMenuSpan"><table id="EventsSubMenu"><tr><td id="EventsLive" class="topbar_td">Events</td><td id="EventsReport" class="topbar_td">Report</td></tr></table></div></div>
  <div id="column_l">
    <div id="p1"><div id="p1title"><div class="fs-4 fw-bold"><span class="nt-device-page-title">My Devices</span></div></div>
      <div id="devListToolbarSpan"><div id="devListToolbar"><input id="SelectAllButton" type="button" value="Select All"><input id="SearchInput"><select id="DevFilterSelect"><option value="0">All</option></select><select id="viewselect"><option value="1" selected>Columns</option></select><select id="sortselect"><option>Group</option></select></div></div>
      <div id="xdevices"></div></div>
    <div id="p4"><div id="p4title"><div class="fs-4 fw-bold">Users Account</div></div></div>
    <div id="p60"></div>
  </div>
  <div id="footer"></div>
</div>
<script>
  window.userinfo = { siteadmin: 4294967295, _id: 'user//admin', name: 'admin' };
  window.features = 0x08000000;
  window.xxcurrentView = 53;
  window.meshes = {};
  window.nodes = {};
  window.meshserver = { send: function () {}, onMessage: function () {}, onStateChanged: function () {} };
  window.go = function (v) { window.xxcurrentView = v; };
  window.QV = function (id, visible) { var el = document.getElementById(id); if (el) el.style.display = visible ? '' : 'none'; };
</script>
</body></html>`;

test('Summary range pill uses the concise selected range instead of a contradictory day count', async () => {
    const browser = await chromium.launch(fs.existsSync(chrome) ? { executablePath: chrome, headless: true } : { headless: true });
    try {
        const page = await browser.newPage({ viewport: { width: 1270, height: 900 } });
        const errors = [];
        const requests = [];
        page.on('pageerror', error => errors.push(error.message));
        page.on('console', message => { if (message.type() === 'error') errors.push('console: ' + message.text()); });
        page.on('request', request => { if (request.url().includes('/ntsummary.ashx')) requests.push(request.url()); });
        await page.route('http://fixture.invalid/**', route => {
            const url = new URL(route.request().url());
            if (url.pathname.endsWith('/ntwebapps.ashx')) return route.fulfill({ status: 200, contentType: 'application/json', body: '{"apps":[]}' });
            if (url.pathname.endsWith('/ntgroups.ashx')) return route.fulfill({ status: 200, contentType: 'application/json', body: '{"groups":[]}' });
            if (url.pathname.endsWith('/ntsummary.ashx')) {
                const days = Number(url.searchParams.get('days') || 30);
                return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(summaryFixture(days === 7 ? 7 : 30)) });
            }
            return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
        });
        await page.setContent(summaryMarkup);
        await page.addScriptTag({ content: src });

        const pillState = () => page.evaluate(() => {
            const panels = Array.from(document.querySelectorAll('#ntSummaryDashboard .nt-summary-panel'));
            const activity = panels.find(panel => {
                const h3 = panel.querySelector('h3');
                return h3 && h3.textContent === 'Sessions and Account Activity';
            });
            const pill = activity ? activity.querySelector('.nt-summary-panel-pill') : null;
            return {
                text: pill ? pill.textContent : null,
                title: pill ? pill.getAttribute('title') : null,
                dashboardText: document.getElementById('ntSummaryDashboard') ? document.getElementById('ntSummaryDashboard').textContent : '',
                rows: activity ? activity.querySelectorAll('details.nt-summary-chart-data tbody tr').length : 0
            };
        });

        await page.waitForFunction(() => {
            const h3 = Array.from(document.querySelectorAll('#ntSummaryDashboard .nt-summary-panel h3')).find(el => el.textContent === 'Sessions and Account Activity');
            return h3 && h3.closest('.nt-summary-panel').querySelector('.nt-summary-panel-pill');
        }, null, { timeout: 5000 });
        await page.waitForFunction(() => {
            const pill = document.querySelector('#ntSummaryDashboard .nt-summary-panel .nt-summary-panel-pill');
            return pill && pill.textContent === 'Last 30 days';
        }, null, { timeout: 5000 });
        const tabsLocation = await page.evaluate(() => ({
            parentId: document.getElementById('EventsSubMenuSpan') ? document.getElementById('EventsSubMenuSpan').parentNode.id : null,
            firstChild: document.getElementById('column_l').firstElementChild.id,
            classPresent: document.getElementById('EventsSubMenuSpan').classList.contains('nt-summary-subtabs'),
            display: getComputedStyle(document.getElementById('EventsSubMenuSpan')).display,
            topbarHidden: document.getElementById('topbar').hidden
        }));
        assert.equal(tabsLocation.parentId, 'column_l', 'Summary tabs live in column_l');
        assert.equal(tabsLocation.firstChild, 'EventsSubMenuSpan', 'Summary tabs are the first column_l child');
        assert.equal(tabsLocation.classPresent, true);
        assert.notEqual(tabsLocation.display, 'none', 'Summary tabs are visible on view 53');
        assert.equal(tabsLocation.topbarHidden, true, 'empty topbar is hidden on Summary');

        const thirty = await pillState();
        assert.equal(thirty.text, 'Last 30 days');
        assert.equal(thirty.dashboardText.includes('Last 30 days · 31 days'), false, 'contradictory 30-day wording is gone');
        assert.equal(thirty.dashboardText.includes('31 days'), false, 'daily bucket count is not shown beside the range label');
        assert.match(thirty.title || '', /\d/, 'tooltip carries the actual date range when from/to are available');
        assert.equal(thirty.rows, 31, 'all 31 daily buckets remain in the text data table');

        const peakPanels = await page.evaluate(() => Array.from(document.querySelectorAll('#ntSummaryDashboard .nt-summary-panel')).filter(panel => {
            const h3 = panel.querySelector('h3');
            return h3 && h3.textContent.indexOf('Peak Connection Times') === 0;
        }).map(panel => ({
            title: panel.querySelector('h3').textContent,
            wide: panel.classList.contains('nt-summary-panel-wide'),
            dayBars: panel.querySelectorAll('.nt-summary-day').length,
            hourBars: panel.querySelectorAll('.nt-summary-hour').length,
            dayTitles: Array.from(panel.querySelectorAll('.nt-summary-day')).filter(el => !!el.getAttribute('title')).length,
            hourTitles: Array.from(panel.querySelectorAll('.nt-summary-hour')).filter(el => !!el.getAttribute('title')).length
        })));
        assert.deepEqual(peakPanels.map(panel => ({ title: panel.title, wide: panel.wide })), [
            { title: 'Peak Connection Times (per day)', wide: true },
            { title: 'Peak Connection Times', wide: true }
        ], 'both Peak Connection Times panels span the full summary width');
        assert.equal(peakPanels[0].dayBars, 31, '31 day bars preserved');
        assert.equal(peakPanels[0].dayTitles, 31, '31 day bar titles preserved');
        assert.equal(peakPanels[1].hourBars, 24, '24 hour bars preserved');
        assert.equal(peakPanels[1].hourTitles, 24, '24 hour bar titles preserved');

        assert.equal(requests.length, 1);
        assert.match(requests[0], /[?&]days=30(?:&|$)/, '30-day server request range is unchanged');
        assert.doesNotMatch(requests[0], /[?&]from=/);

        await page.evaluate(() => {
            const select = document.getElementById('ntSummaryRange');
            select.value = '7';
            select.dispatchEvent(new Event('change', { bubbles: true }));
        });
        await page.waitForFunction(() => {
            const pill = document.querySelector('#ntSummaryDashboard .nt-summary-panel .nt-summary-panel-pill');
            return pill && pill.textContent === 'Last 7 days';
        }, null, { timeout: 5000 });
        const seven = await pillState();
        assert.equal(seven.text, 'Last 7 days');
        assert.equal(seven.dashboardText.includes('Last 7 days · 8 days'), false, 'contradictory 7-day wording is gone');
        assert.equal(seven.dashboardText.includes('8 days'), false);
        assert.equal(seven.rows, 8, 'all 8 daily buckets remain in the text data table');
        assert.equal(requests.length, 2);
        assert.match(requests[1], /[?&]days=7(?:&|$)/, '7-day server request range is unchanged');
        assert.doesNotMatch(requests[1], /[?&]from=/);
        assert.deepEqual(errors, []);
        await page.close();
    } finally {
        await browser.close();
    }
});

test('Summary go hook follows the actual view when go is refused or redirected', async () => {
    const browser = await chromium.launch(fs.existsSync(chrome) ? { executablePath: chrome, headless: true } : { headless: true });
    try {
        const page = await browser.newPage({ viewport: { width: 1270, height: 900 } });
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        page.on('console', message => { if (message.type() === 'error') errors.push('console: ' + message.text()); });
        await page.route('http://fixture.invalid/**', route => {
            const url = new URL(route.request().url());
            if (url.pathname.endsWith('/ntwebapps.ashx')) return route.fulfill({ status: 200, contentType: 'application/json', body: '{"apps":[]}' });
            if (url.pathname.endsWith('/ntgroups.ashx')) return route.fulfill({ status: 200, contentType: 'application/json', body: '{"groups":[]}' });
            if (url.pathname.endsWith('/ntsummary.ashx')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(summaryFixture(30)) });
            return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
        });
        await page.setContent(summaryMarkup);
        await page.evaluate(() => {
            window.xxcurrentView = 1;
            window.__requestedGo = [];
            window.__refuseGo = false;
            window.__redirectTo = null;
            window.go = function (v) {
                window.__requestedGo.push(v);
                if (window.__refuseGo) return;
                window.xxcurrentView = window.__redirectTo || v;
            };
        });
        await page.addScriptTag({ content: src });
        await page.waitForFunction(() => document.body.classList.contains('nt-full-admin') && typeof window.ntSyncSummaryView === 'function', null, { timeout: 5000 });
        await page.waitForTimeout(400);

        const readSummaryState = () => page.evaluate(() => {
            const panel = document.getElementById('p53');
            const span = document.getElementById('EventsSubMenuSpan');
            return {
                view: window.xxcurrentView,
                requested: window.__requestedGo.slice(),
                panelExists: !!panel,
                panelDisplay: panel ? getComputedStyle(panel).display : null,
                panelInline: panel ? panel.style.display : null,
                tabsDisplay: span ? getComputedStyle(span).display : null,
                dashboard: !!document.getElementById('ntSummaryDashboard')
            };
        });

        // Refused go(53): actual view stays 1, so #p53 and the Summary tabs stay hidden.
        await page.evaluate(() => { window.__refuseGo = true; window.__redirectTo = null; window.go(53); });
        await page.waitForTimeout(150);
        const refused = await readSummaryState();
        assert.equal(refused.view, 1);
        assert.deepEqual(refused.requested, [53]);
        assert.equal(refused.panelDisplay, 'none', '#p53 stays hidden when go(53) is refused');
        assert.equal(refused.tabsDisplay, 'none', 'Summary tabs stay hidden when go(53) is refused');
        assert.equal(refused.dashboard, false, 'summary dashboard is not rendered while view 1 remains current');

        // Redirected go(53) to view 52: actual view 52 also keeps summary hidden.
        await page.evaluate(() => { window.__refuseGo = false; window.__redirectTo = 52; window.go(53); });
        await page.waitForTimeout(150);
        const redirected = await readSummaryState();
        assert.equal(redirected.view, 52);
        assert.equal(redirected.panelDisplay, 'none', '#p53 stays hidden when go redirects to another view');
        assert.equal(redirected.tabsDisplay, 'none', 'Summary tabs stay hidden after redirect');

        // A real go(53) still shows the panel and tabs.
        await page.evaluate(() => { window.__redirectTo = 53; window.go(53); });
        await page.waitForFunction(() => document.getElementById('p53') && getComputedStyle(document.getElementById('p53')).display === 'block', null, { timeout: 5000 });
        const accepted = await readSummaryState();
        assert.equal(accepted.view, 53);
        assert.equal(accepted.panelDisplay, 'block');
        assert.notEqual(accepted.tabsDisplay, 'none');

        // Leaving to an actual view 4 hides both again.
        await page.evaluate(() => { window.__redirectTo = 4; window.go(53); });
        await page.waitForTimeout(150);
        const left = await readSummaryState();
        assert.equal(left.view, 4);
        assert.equal(left.panelDisplay, 'none', 'leaving Summary hides #p53');
        assert.equal(left.tabsDisplay, 'none', 'leaving Summary hides the Summary tabs');
        assert.deepEqual(errors, []);
        await page.close();
    } finally {
        await browser.close();
    }
});

const chartStart = src.indexOf('    function summaryLineChartMarkup(');
const chartEnd = src.indexOf('    function summaryGroupTableHtml(', chartStart);
const escapeStart = src.indexOf('    function escapeHtml(value) {', chartEnd);
const escapeEnd = src.indexOf('\n    function ', escapeStart + 1);
assert(chartStart >= 0 && chartEnd > chartStart && escapeStart > chartEnd && escapeEnd > escapeStart, 'chart markup section exists');
const chartCode = src.slice(escapeStart, escapeEnd) + src.slice(chartStart, chartEnd);

test('Summary line chart keeps labels readable at 1270px and 390px without dropping data, titles or tables', async () => {
    const browser = await chromium.launch(fs.existsSync(chrome) ? { executablePath: chrome, headless: true } : { headless: true });
    try {
        for (const width of [1270, 390]) {
            const page = await browser.newPage({ viewport: { width, height: 900 } });
            const errors = [];
            page.on('pageerror', error => errors.push(error.message));
            page.on('console', message => { if (message.type() === 'error') errors.push('console: ' + message.text()); });
            await page.setContent(`<!doctype html><html lang="en"><head><style>${css}
                body { margin: 0; }
                #host { width: ${width}px; max-width: ${width}px; }
            </style></head><body class="nt-full-admin"><div id="host"></div></body></html>`);
            await page.addScriptTag({ content: chartCode + `
                window.buildChart = function () {
                    var labels = [], first = [], second = [];
                    for (var i = 0; i < 31; i++) {
                        labels.push('2026-12-' + String(i + 1).padStart(2, '0'));
                        first.push((i % 4) + 2);
                        second.push(i % 2);
                    }
                    document.getElementById('host').innerHTML = summaryLineChartMarkup([
                        { name: 'Sessions', color: '#718bec', fill: true, values: first, unit: 'sessions' },
                        { name: 'Account activity', color: '#af90e6', values: second, unit: 'logins' }
                    ], labels, { height: 230 });
                };
            ` });
            const result = await page.evaluate(width => {
                window.buildChart();
                const svg = document.querySelector('#host svg.nt-summary-line-svg');
                const texts = Array.from(svg.querySelectorAll('text')).map(el => {
                    const r = el.getBoundingClientRect();
                    return { text: el.textContent, x: r.x, y: r.y, width: r.width, height: r.height, fontSize: el.getAttribute('font-size') };
                });
                let overlaps = [];
                const svgBox = svg.getBoundingClientRect();
                const outsideSvg = texts.filter(t => t.x < svgBox.x - 0.5 || t.x + t.width > svgBox.x + svgBox.width + 0.5 || t.y < svgBox.y - 0.5 || t.y + t.height > svgBox.y + svgBox.height + 0.5).map(t => t.text);
                for (let i = 0; i < texts.length; i++) for (let j = i + 1; j < texts.length; j++) {
                    const a = texts[i], b = texts[j];
                    const ox = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
                    const oy = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
                    if (ox > 0.5 && oy > 0.5) overlaps.push([a.text, b.text, ox, oy]);
                }
                return {
                    hostWidth: document.getElementById('host').getBoundingClientRect().width,
                    svgWidth: svg.getBoundingClientRect().width,
                    outsideSvg,
                    viewBox: svg.getAttribute('viewBox'),
                    role: svg.getAttribute('role'),
                    ariaLabel: svg.getAttribute('aria-label'),
                    xLabels: Array.from(svg.querySelectorAll('text[y="220"]')).map(el => el.textContent),
                    valueLabels: Array.from(svg.querySelectorAll('text[font-size="9.5"]')).map(el => el.textContent),
                    yLabels: Array.from(svg.querySelectorAll('text[font-size="10"]')).filter(el => el.getAttribute('y') !== '220').map(el => el.textContent),
                    circles: svg.querySelectorAll('circle').length,
                    titles: Array.from(svg.querySelectorAll('circle title')).map(el => el.textContent),
                    polylines: svg.querySelectorAll('polyline').length,
                    legend: document.querySelector('#host .nt-summary-chart-legend').textContent,
                    tableRows: document.querySelectorAll('#host details.nt-summary-chart-data tbody tr').length,
                    firstRow: document.querySelector('#host details.nt-summary-chart-data tbody tr').textContent,
                    lastRow: Array.from(document.querySelectorAll('#host details.nt-summary-chart-data tbody tr')).pop().textContent,
                    overlaps,
                    width
                };
            }, width);
            assert.equal(result.hostWidth, width);
            assert.ok(result.svgWidth > 0);
            assert.match(result.viewBox, /^0 0 \d+ 230$/);
            assert.equal(result.role, 'img');
            assert.equal(result.ariaLabel, 'Sessions and Account activity by date');
            assert.ok(result.xLabels.length >= 2 && result.xLabels.length <= 8, `${width}px x labels reduced (${result.xLabels.length})`);
            assert.ok(result.valueLabels.length >= 2 && result.valueLabels.length <= 16, `${width}px point labels reduced (${result.valueLabels.length})`);
            assert.equal(result.circles, 62, `${width}px every data point is still rendered`);
            assert.equal(result.titles.length, 62, `${width}px every point keeps its title`);
            assert.match(result.titles[0], /^2026-12-01: 2 sessions$/);
            assert.match(result.titles[31], /^2026-12-01: 0 logins$/);
            assert.equal(result.polylines, 2);
            assert.equal(result.legend, 'SessionsAccount activity');
            assert.equal(result.tableRows, 31, `${width}px data table keeps every date`);
            assert.match(result.firstRow, /2026-12-01/);
            assert.match(result.lastRow, /2026-12-31/);
            assert.deepEqual(result.overlaps, [], `${width}px labels do not overlap`);
            assert.deepEqual(result.outsideSvg, [], `${width}px labels stay within the chart width`);
            assert.deepEqual(errors, []);
            await page.close();
        }
    } finally {
        await browser.close();
    }
});
