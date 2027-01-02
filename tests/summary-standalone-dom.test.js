'use strict';
// Run with node tests/summary-standalone-dom.test.js. Uses local headless Chromium.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const chrome = process.env.CHROME || process.env.CHROME_BIN || require('playwright').chromium.executablePath();
if (!fs.existsSync(chrome)) {
    throw new Error('Chromium not found; run npx playwright install chromium or set CHROME');
}
const src = fs.readFileSync('modules/meshcentral/public/scripts/custom.js', 'utf8');
function section(from, to) {
    const start = src.indexOf(from), end = src.indexOf(to, start);
    assert(start >= 0 && end > start, `missing source section: ${from}`);
    return src.slice(start, end);
}
const state = section('    var ntSummary = null;', '    var ntGroupsView = null;');
const summary = section('    function fmtSummaryDuration(', '    function downloadSummaryFile(');
const api = section('    window.ntSummaryStandalone = {', '\n\n    if (document.readyState');
const standalone = section('/* ============================================================\n   NTCD Summary view:', '/* Hide top navigation tabs/');
const harness = `
var requests = [], lastSignature = '';
${state}
function isAdminUser() { return true; }
function refresh() {}
function escapeHtml(s) { var el = document.createElement('div'); el.textContent = String(s); return el.innerHTML.replace(/"/g, '&quot;'); }
var escapeText = escapeHtml;
function downloadSummaryCsv() {} function downloadSummaryHtmlReport() {}
window.XMLHttpRequest = class {
  constructor() { requests.push(this); }
  open(method, url) { this.url = url; }
  send() {}
  respond(status, data) { this.status = status; this.responseText = JSON.stringify(data); this.onload(); }
};
${summary}
${api}
window.xxcurrentView = 53;
${standalone}
(async function () {
  function check(ok, message) { if (!ok) throw Error(message); }
  function el(id) { var e = document.getElementById(id); check(e, 'missing ' + id); return e; }
  function tick() { return new Promise(resolve => setTimeout(resolve, 550)); }
  function data(user, sessions) { return { generatedAt: user, totals: {sessions}, topUsers: [{user, sessions}] }; }
  try {
    await tick();
    check(requests.length === 1 && requests[0].url.includes('days=30'), 'initial request');
    requests[0].respond(200, data('original-user', 1));
    await tick();
    check(el('ntSummaryViewRoot').textContent.includes('original-user'), 'initial data rendered');
    var range = el('ntSummaryRange'); range.value = 'custom'; range.dispatchEvent(new Event('change', {bubbles:true}));
    await tick();
    var from = el('ntSummaryFrom'), to = el('ntSummaryTo');
    from.value = '2026-11-01T10:00'; from.dispatchEvent(new Event('input', {bubbles:true}));
    to.value = '2026-11-02T10:00'; to.dispatchEvent(new Event('input', {bubbles:true}));
    // Force the real standalone sync to recreate its dashboard, as happens when
    // its DOM is replaced by the host, then verify both draft values survive.
    el('ntSummaryDashboard').remove();
    await tick();
    check(el('ntSummaryFrom').value === '2026-11-01T10:00' && el('ntSummaryTo').value === '2026-11-02T10:00', 'draft lost after replacement');
    el('ntSummaryApplyRange').click();
    check(requests.length === 2 && requests[1].url.includes('from=') && requests[1].url.includes('to='), 'custom apply request');
    await tick();
    check(el('ntSummaryViewRoot').textContent.includes('original-user'), 'old data missing while updating');
    requests[1].respond(200, data('custom-user', 2));
    await tick();
    check(el('ntSummaryViewRoot').textContent.includes('custom-user'), 'custom data not rendered');
    el('ntSummaryRefresh').click();
    requests[2].respond(503, {});
    await tick();
    check(el('ntSummaryViewRoot').textContent.includes('503') && el('ntSummaryViewRoot').textContent.includes('custom-user'), 'refresh failure or retained data missing');
    el('ntSummaryRetry').click();
    check(requests.length === 4 && requests[3].url.includes('from='), 'retry did not retain custom range');
    requests[3].respond(200, data('recovered-user', 3));
    await tick();
    check(el('ntSummaryViewRoot').textContent.includes('recovered-user') && !el('ntSummaryViewRoot').textContent.includes('503'), 'retry did not recover');
    document.body.dataset.result = 'PASS';
  } catch (e) { document.body.dataset.result = 'FAIL: ' + (e.stack || e.message); }
})();`;
const base = process.env.TMPDIR || os.tmpdir();
const dir = fs.mkdtempSync(path.join(base, 'summary-dom-'));
try {
    const fixture = path.join(dir, 'fixture.html');
    fs.writeFileSync(fixture, '<!doctype html><body><div id="p60"></div><script>' + harness.replace(/<\/script/gi, '<\\/script') + '</script></body>');
    const run = spawnSync(chrome, ['--headless', '--disable-gpu', '--no-sandbox', '--user-data-dir=' + path.join(dir, 'profile'), '--virtual-time-budget=8000', '--dump-dom', 'file://' + fixture], {encoding:'utf8', timeout:30000, maxBuffer:10 * 1024 * 1024});
    assert.equal(run.status, 0, `Chrome failed: ${run.error || run.stderr}`);
    const result = run.stdout.match(/data-result="([^"]*)"/);
    assert(result && result[1] === 'PASS', `browser test failed: ${result ? result[1] : 'no result'}\n${run.stderr}`);
    console.log('summary standalone DOM synchronization test passed');
} finally {
    fs.rmSync(dir, {recursive:true, force:true});
}
