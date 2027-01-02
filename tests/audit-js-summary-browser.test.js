'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const src = fs.readFileSync(path.join(__dirname, '../modules/meshcentral/public/scripts/custom.js'), 'utf8');
const chrome = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const chartStart = src.indexOf('    function summaryLineChartMarkup(');
const chartEnd = src.indexOf('    function summaryGroupTableHtml(', chartStart);
const escapeStart = src.indexOf('    function escapeHtml(value) {', chartEnd);
const escapeEnd = src.indexOf('\n    function ', escapeStart + 1);
assert(chartStart >= 0 && chartEnd > chartStart && escapeStart > chartEnd && escapeEnd > escapeStart, 'chart markup section exists');
const chartCode = src.slice(escapeStart, escapeEnd) + src.slice(chartStart, chartEnd);

test('summary line charts fill their panel at responsive width and retain data fallback', async () => {
    const browser = await chromium.launch(fs.existsSync(chrome) ? { executablePath: chrome, headless: true } : { headless: true });
    try {
        const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
        await page.setContent('<div id="host" style="width:420px"></div>');
        await page.addScriptTag({ content: chartCode + `
            window.buildChart = function () {
                var labels = [];
                var first = [], second = [];
                for (var i = 0; i < 30; i++) {
                    labels.push('2026-12-' + String(i + 1).padStart(2, '0'));
                    first.push((i % 5) + 1);
                    second.push((i % 3) + 1);
                }
                document.getElementById('host').innerHTML = summaryLineChartMarkup([
                    { name: 'Sessions', color: '#718bec', fill: true, values: first, unit: 'sessions' },
                    { name: 'Account activity', color: '#af90e6', values: second, unit: 'events' }
                ], labels);
            };
        ` });
        const markup = await page.evaluate(() => {
            window.buildChart();
            return document.getElementById('host').innerHTML;
        });
        assert.doesNotMatch(markup, /width:1096px/);
        assert.doesNotMatch(markup, /max-width:none/);
        assert.match(markup, /style="width:100%;height:auto;display:block"/);
        assert.match(markup, /viewBox="0 0 \d+ 230"/);
        const rendered = await page.evaluate(() => {
            const svg = document.querySelector('#host svg.nt-summary-line-svg');
            const box = svg.getBoundingClientRect();
            const host = document.getElementById('host').getBoundingClientRect();
            return {
                width: box.width,
                height: box.height,
                hostWidth: host.width,
                viewBox: svg.getAttribute('viewBox'),
                role: svg.getAttribute('role'),
                ariaLabel: svg.getAttribute('aria-label'),
                circles: svg.querySelectorAll('circle').length,
                lines: svg.querySelectorAll('polyline').length,
                xLabels: svg.querySelectorAll('text[y="220"]').length,
                tableRows: document.querySelectorAll('#host details.nt-summary-chart-data tbody tr').length,
                summaryText: document.querySelector('#host details.nt-summary-chart-data summary').textContent,
                firstRow: document.querySelector('#host details.nt-summary-chart-data tbody tr').textContent,
                lastRow: Array.from(document.querySelectorAll('#host details.nt-summary-chart-data tbody tr')).pop().textContent
            };
        });
        assert.ok(rendered.width > 0 && rendered.width <= rendered.hostWidth + 0.5, JSON.stringify(rendered));
        assert.equal(rendered.hostWidth, 420);
        assert.ok(rendered.height > 0);
        assert.match(rendered.viewBox, /^0 0 \d+ 230$/);
        assert.equal(rendered.role, 'img');
        assert.equal(rendered.ariaLabel, 'Sessions and Account activity by date');
        assert.equal(rendered.circles, 60, 'every data point is still rendered');
        assert.equal(rendered.lines, 2);
        assert.ok(rendered.xLabels >= 1 && rendered.xLabels <= 8, `x tick density is reduced (${rendered.xLabels})`);
        assert.equal(rendered.tableRows, 30, 'data table fallback has every date');
        assert.equal(rendered.summaryText, 'View chart data');
        assert.match(rendered.firstRow, /2026-12-01/);
        assert.match(rendered.lastRow, /2026-12-30/);
        await page.close();
    } finally {
        await browser.close();
    }
});
