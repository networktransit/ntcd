'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const src = fs.readFileSync('modules/meshcentral/public/scripts/custom.js', 'utf8');
const start = src.indexOf('    function summaryRangeLabel()');
const end = src.indexOf('    function summaryCsvText()', start);
assert(start >= 0 && end > start);
const handlers = {};
const controls = {};
for (const id of ['ntSummaryRange', 'ntSummaryApplyRange', 'ntSummaryRefresh', 'ntSummaryRetry', 'ntSummaryDownloadCsv', 'ntSummaryDownloadHtml']) {
    controls['#' + id] = {addEventListener(type, fn) { handlers[id + ':' + type] = fn; }};
}
let appended, loads = 0, csv = 0, htmlDownloads = 0;
const escape = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const context = {
    ntSummary: {totals:{sessions:4, duration:60, users:2, targets:1}, daily:[{date:'2026-12-01',sessions:4,accountLogins:2}], topTargets:[{name:'Real target',sessions:4}], hourly:[], concurrentDaily:[]},
    ntSummaryDays:30, ntSummaryCustom:false, ntSummaryFrom:0, ntSummaryTo:0, ntSummaryDataRange:null,
    ntSummaryCustomDraftOpen:false, ntSummaryDraftFrom:null, ntSummaryDraftTo:null, ntSummaryDraftError:'', ntSummaryError:'', ntSummaryLoading:false,
    document:{createElement() { return {querySelector(sel) { return controls[sel] || null; }}; }},
    escapeHtml:escape, escapeText:escape, fmtSummaryDuration:n => String(n || 0), fmtSummaryLongDuration:n => String(n || 0),
    summaryTypeBadge:() => '', lastSignature:'', refresh() {}, loadSummary() { loads++; },
    downloadSummaryCsv() { csv++; }, downloadSummaryHtmlReport() { htmlDownloads++; }
};
vm.createContext(context);
vm.runInContext(src.slice(start, end), context);
function render() { context.renderSummaryDashboard({appendChild(node) { appended = node; }}); return appended.innerHTML; }
let output = render();
assert.match(output, /Last 30 days/);
assert.match(output, /Real target/);
assert.match(output, /#718bec/);
assert.match(output, /#af90e6/);
assert.match(output, /aria-label="Sessions and Account activity by date"/);
assert.match(output, /<th scope="row">2026-12-01<\/th><td>4<\/td><td>2<\/td>/);
assert(output.indexOf('Sessions and Account Activity') < output.indexOf('Top 10 Most Accessed'));
assert(output.indexOf('Top 10 Most Accessed') < output.indexOf('Busiest Days'));
assert(output.includes('Busiest Hours'));
for (const label of ['Concurrent Target Sessions', 'Top Longest Sessions', 'Top 10 Most Active User Groups', 'Top 10 Most Used Target Groups', 'User → Device Access', 'Most Active Users']) assert(output.includes(label));
handlers['ntSummaryDownloadCsv:click'](); handlers['ntSummaryDownloadHtml:click']();
assert.equal(csv, 1); assert.equal(htmlDownloads, 1);
controls['#ntSummaryRange'].value = '7'; handlers['ntSummaryRange:change']();
assert.equal(context.ntSummaryDays, 7); assert.equal(loads, 1);
controls['#ntSummaryRange'].value = 'custom'; handlers['ntSummaryRange:change']();
assert.equal(context.ntSummaryCustom, false);
assert.equal(context.ntSummaryCustomDraftOpen, true);
controls['#ntSummaryFrom'] = {value:'2026-12-01T10:00', addEventListener() {}};
controls['#ntSummaryTo'] = {value:'2026-12-02T10:00', addEventListener() {}};
handlers['ntSummaryApplyRange:click']();
assert.equal(loads, 2);
assert.equal(context.ntSummaryFrom, new Date('2026-12-01T10:00').getTime());
assert.equal(context.ntSummaryTo, new Date('2026-12-02T10:00').getTime());
controls['#ntSummaryRange'].value = '0'; handlers['ntSummaryRange:change']();
assert.equal(context.ntSummaryDays, 0); assert.equal(context.ntSummaryCustom, false); assert.equal(loads, 3);
handlers['ntSummaryRefresh:click'](); assert.equal(loads, 4);
context.ntSummary = null; context.ntSummaryError = 'network error'; output = render();
assert.match(output, /Unable to load summary/); assert.match(output, /network error/);
handlers['ntSummaryRetry:click'](); assert.equal(loads, 5);
context.ntSummaryError = ''; output = render(); assert.match(output, /Loading access analytics/);
console.log('summary fidelity tests passed');
