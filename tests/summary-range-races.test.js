'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const src = fs.readFileSync('modules/meshcentral/public/scripts/custom.js', 'utf8');
const start = src.indexOf('    function fmtSummaryDuration(');
const end = src.indexOf('    function downloadSummaryFile(', start);
assert(start >= 0 && end > start);
const requests = [], handlers = {}, elements = {};
class Request {
    constructor() { requests.push(this); }
    open(method, url) { this.url = url; }
    send() {}
    respond(status, body) { this.status = status; this.responseText = typeof body === 'string' ? body : JSON.stringify(body); this.onload(); }
}
for (const id of ['ntSummaryRange','ntSummaryFrom','ntSummaryTo','ntSummaryApplyRange','ntSummaryRefresh','ntSummaryRetry','ntSummaryDownloadCsv','ntSummaryDownloadHtml']) {
    elements['#' + id] = {value:'', addEventListener(type, fn) { handlers[id + ':' + type] = fn; }};
}
let panel;
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const c = {
    ntSummary:null, ntSummaryDays:30, ntSummaryCustom:false, ntSummaryFrom:0, ntSummaryTo:0,
    ntSummaryDataRange:null, ntSummaryCustomDraftOpen:false, ntSummaryDraftFrom:null, ntSummaryDraftTo:null, ntSummaryDraftError:'',
    ntSummaryLoading:false, ntSummaryError:'', ntSummaryLoadedAt:0, ntSummaryRequestId:0, lastSignature:'',
    isAdminUser:() => true, XMLHttpRequest:Request, window:{domainurl:'/'}, refresh() {},
    escapeHtml:esc, escapeText:esc, downloadSummaryCsv() {}, downloadSummaryHtmlReport() {},
    document:{createElement() { return {querySelector(sel) { return elements[sel] || null; }}; }}
};
vm.createContext(c);
vm.runInContext(src.slice(start, end), c);
function render() { c.renderSummaryDashboard({appendChild(p) { panel = p; }}); return panel.innerHTML; }
function choose(v) { elements['#ntSummaryRange'].value = v; handlers['ntSummaryRange:change'](); }
function payload(user) { return {totals:{sessions:1}, daily:[{date:'2026-12-01', sessions:1}], sessions:[{user, target:'Server'}]}; }
c.loadSummary(true);
assert.match(requests[0].url, /days=30/);
requests[0].respond(200, payload('original'));
render();
choose('custom');
assert.equal(c.ntSummaryCustom, false);
assert.equal(c.summaryRangeLabel(), 'Last 30 days');
assert.match(c.summaryHtmlReport(), /Range: Last 30 days/);
assert.match(c.summaryCsvText(), /original/);
assert.equal(requests.length, 1);
render();
handlers['ntSummaryApplyRange:click']();
assert.equal(requests.length, 1);
assert.match(render(), /Enter valid start and end dates/);
elements['#ntSummaryFrom'].value = '2026-11-01T10:00';
elements['#ntSummaryTo'].value = '2026-11-02T10:00';
handlers['ntSummaryFrom:input'](); handlers['ntSummaryTo:input']();
handlers['ntSummaryApplyRange:click']();
assert.match(requests[1].url, /from=/);
assert.equal(c.summaryRangeLabel(), 'Last 30 days');
assert.match(c.summaryHtmlReport(), /Range: Last 30 days/);
assert.match(render(), /Updating summary.*previously loaded data/);
requests[1].respond(200, payload('custom-user'));
const customLabel = c.summaryRangeLabel();
assert.notEqual(customLabel, 'Last 30 days');
assert(c.summaryHtmlReport().includes(esc(customLabel)));
assert.match(c.summaryCsvText(), /custom-user/);
render();
handlers['ntSummaryRefresh:click']();
requests[2].respond(503, '');
let output = render();
assert.match(output, /role="alert"/);
assert.match(output, /previously loaded data/);
assert.match(output, /503/);
assert.match(c.summaryCsvText(), /custom-user/);
handlers['ntSummaryRetry:click']();
assert.match(render(), /Updating summary/);
requests[3].respond(200, payload('recovered'));
assert.equal(c.ntSummaryError, '');
assert.doesNotMatch(render(), /latest update failed/);
assert.match(c.summaryCsvText(), /recovered/);
choose('7');
render(); choose('30');
assert.match(requests[4].url, /days=7/);
assert.match(requests[5].url, /days=30/);
requests[5].respond(200, payload('newest'));
requests[4].respond(200, payload('obsolete'));
requests[4].onerror();
assert.equal(c.summaryRangeLabel(), 'Last 30 days');
assert.equal(c.ntSummaryError, '');
assert.match(c.summaryCsvText(), /newest/);
assert.doesNotMatch(c.summaryCsvText(), /obsolete/);
assert.match(c.summaryHtmlReport(), /Range: Last 30 days/);
console.log('summary range and request race tests passed');
