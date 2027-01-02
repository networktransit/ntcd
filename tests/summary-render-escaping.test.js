'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const src = fs.readFileSync('modules/meshcentral/public/scripts/custom.js', 'utf8');
function section(from, to) {
    const start = src.indexOf(from), end = src.indexOf(to, start);
    assert(start >= 0 && end > start, `missing ${from}`);
    return src.slice(start, end);
}
const payload = '<img src=x onerror=alert(1)>&"\'';
const escaped = '&lt;img src=x onerror=alert(1)&gt;&amp;&quot;&#39;';
const data = {
    totals: {}, topUserGroups: [{name: payload, lastDate: payload, sessions: 2}],
    topTargetGroups: [{name: payload, lastDate: payload, sessions: 1}],
    topTargets: [{name: payload, sessions: 1}], topUsers: [{user: payload, sessions: 1}],
    topUserAccess: [{user: payload, target: payload, sessions: 1}],
    longestSessions: [{user: payload, target: payload, userGroups: [payload], targetGroups: [payload], protocol: payload}]
};
let panel;
const context = {
    ntSummary: data, ntSummaryDays: 30, ntSummaryCustom: false, ntSummaryFrom: 0, ntSummaryTo: 0,
    ntSummaryDataRange: null, ntSummaryCustomDraftOpen: false, ntSummaryDraftFrom: null,
    ntSummaryDraftTo: null, ntSummaryDraftError: '', ntSummaryError: '', ntSummaryLoading: false,
    escapeText: value => String(value == null ? '' : value),
    document: {createElement() { return {querySelector() { return null; }}; }},
    downloadSummaryCsv() {}, downloadSummaryHtmlReport() {}
};
vm.createContext(context);
vm.runInContext(section('    function escapeHtml(value) {', '    function loadWebAppGroups(') +
    section('    function fmtSummaryDuration(', '    function downloadSummaryFile('), context);
context.renderSummaryDashboard({appendChild(node) { panel = node; }});
for (const [name, output] of [['dashboard', panel.innerHTML], ['report', context.summaryHtmlReport()]]) {
    assert(!output.includes(payload), `${name} contains raw payload`);
    assert.equal((output.match(/&lt;img src=x onerror=alert\(1\)&gt;&amp;&quot;&#39;/g) || []).length, 13, `${name} must preserve all escaped values`);
    assert(output.includes('nt-summary-table'), `${name} retains group tables`);
}
assert(context.summaryGroupTableHtml([], payload).includes(escaped), 'empty state must escape text');
assert(panel.innerHTML.includes('id="ntSummaryDownloadHtml"'), 'download control remains');
console.log('summary rendering escaping tests passed');
