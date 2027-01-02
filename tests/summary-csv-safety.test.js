'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const src = fs.readFileSync('modules/meshcentral/public/scripts/custom.js', 'utf8');
const start = src.indexOf('    function summaryCsvText()');
const end = src.indexOf('    function summaryHtmlReport()', start);
assert(start >= 0 && end > start);
const context = {
    ntSummary: {sessions: [
        {user: '=1+1', target: '+cmd', type: '-cmd', protocol: '@cmd', duration: -42},
        {user: ' \t=1+1', target: '\r\n+cmd', type: '\x00\x1f-cmd', protocol: '\u00a0@cmd', duration: 42},
        {user: ' =SUM("a","b")', target: 'normal "name", ok', type: 'user@example.com', protocol: 'plain', duration: 0}
    ]},
    fmtSummaryDuration: n => String(n)
};
vm.createContext(context);
vm.runInContext(src.slice(start, end), context);
// Parse quoted CSV fields including embedded line breaks and doubled quotes.
function parse(csv) {
    const rows = []; let row = [], value = '', quoted = false;
    for (let i = 0; i < csv.length; i++) {
        const c = csv[i];
        if (quoted && c === '"' && csv[i + 1] === '"') { value += '"'; i++; }
        else if (c === '"') quoted = !quoted;
        else if (!quoted && c === ',') { row.push(value); value = ''; }
        else if (!quoted && c === '\r' && csv[i + 1] === '\n') { row.push(value); rows.push(row); row = []; value = ''; i++; }
        else value += c;
    }
    assert(!quoted); row.push(value); rows.push(row); return rows;
}
const rows = parse(context.summaryCsvText());
assert.deepEqual(rows[1].slice(1, 6), ["'=1+1", "'+cmd", "'-cmd", "'@cmd", '-42']);
assert.deepEqual(rows[2].slice(1, 6), ["' \t=1+1", "'\r\n+cmd", "'\x00\x1f-cmd", "'\u00a0@cmd", '42']);
assert.deepEqual(rows[3].slice(1, 6), ['\' =SUM("a","b")', 'normal "name", ok', 'user@example.com', 'plain', '0']);
assert(context.summaryCsvText().includes('""a""'), 'embedded quotes remain CSV escaped');
console.log('summary CSV safety tests passed');
