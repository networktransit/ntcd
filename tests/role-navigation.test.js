'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const src = fs.readFileSync('modules/meshcentral/public/scripts/custom.js', 'utf8');
const css = fs.readFileSync('modules/meshcentral/public/styles/custom.css', 'utf8');
const start = src.indexOf('/* A device-scoped operator lands');
const end = src.indexOf('/* Responsive full-admin navigation:', start);
assert(start >= 0 && end > start);

function run(siteadmin, viewmode, withGo = true, features = 0x08000000) {
    const classes = new Set();
    const classList = {
        contains: c => classes.has(c),
        add: c => classes.add(c),
        remove: c => classes.delete(c),
        toggle: (c, on) => on ? classes.add(c) : classes.delete(c)
    };
    const items = { LeftMenuMyDevices: { style: {} }, LeftMenuMyUsers: { style: {} } };
    const document = { body: { classList }, readyState: 'complete', getElementById: id => items[id] || null };
    const calls = [], timers = [];
    const window = { userinfo: siteadmin === undefined ? {} : { siteadmin }, features, location: { search: '?viewmode=' + viewmode },
        setInterval: fn => timers.push(fn), setTimeout: () => {} };
    if (withGo) window.go = v => calls.push(v);
    vm.runInNewContext(src.slice(start, end), { window, document, URLSearchParams, Date });
    return { classes, calls, timers, items, window };
}
for (const role of [0, undefined, null, '0']) {
    const r = run(role, 3);
    assert(r.classes.has('nt-operator-view'));
    assert.deepEqual(r.calls, []);
    r.timers[0](); r.timers[0]();
    assert.deepEqual(r.calls, [], 'custom navigation must not preempt native startup');
    assert.equal(r.items.LeftMenuMyUsers.style.display, undefined, 'operator gate preserves native inline visibility');
}
for (const role of [2, 8, 512, 2048, 2561, 0xFFFFFFFF]) {
    const r = run(role, 3);
    assert(!r.classes.has('nt-operator-view'));
    assert.deepEqual(r.calls, []);
    assert.equal(r.items.LeftMenuMyUsers.style.display, undefined);
    if (role !== 0xFFFFFFFF) assert(!r.classes.has('nt-nav-loading'));
}
const auditor = run(2560, 3);
assert(auditor.classes.has('nt-auditor'));
assert(!auditor.classes.has('nt-operator-view'));
assert.equal(auditor.items.LeftMenuMyUsers.style.display, undefined);
const delayed = run(0, 9, false);
delayed.window.go = v => delayed.calls.push(v);
delayed.timers[0](); delayed.timers[0]();
assert.deepEqual(delayed.calls, []);
for (const view of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]) assert.deepEqual(run(0, view).calls, []);
for (const role of [0, 2, 8, 2048]) assert(!run(role, 1).classes.has('nt-audit-available'));
for (const role of [512, 2560, 2561, 0xFFFFFFFF]) {
    assert(run(role, 1).classes.has('nt-audit-available'));
    assert(!run(role, 1, true, 0).classes.has('nt-audit-available'));
}
assert(!/body:not\(\.login\):not\(\.nt-full-admin\)\s+#(?:page_leftbar nav|MainMenuSpan|LeftMenu(?!Access)|MainMenu|AddDevicesButton|ntAddGroupButton|ntEnforceCmdButton)/.test(css));
assert(css.includes('body:not(.login).nt-operator-view #LeftMenuSettings'));
assert(css.includes('body:not(.login):not(.nt-audit-available) #LeftMenuRecordedEvents'));
assert(css.includes('body:not(.login):not(.nt-full-admin) #LeftMenuAccess'));
assert(!/nt-auditor #page_leftbar nav > #LeftMenuRecordedEvents\s*[{,]/.test(css));
const auditStart = src.indexOf('    function installRecordedEventsEntry()');
const auditEnd = src.indexOf('\n    var auditState', auditStart);
assert(auditStart >= 0 && auditEnd > auditStart);
function auditEntry(role, features) {
    let created = 0;
    const reference = { parentNode: { insertBefore() {} } };
    const document = { getElementById: id => id === 'LeftMenuMyEvents' ? reference : null,
        createElement: () => { created++; return { setAttribute() {}, getAttribute() { return '1'; } }; },
        querySelector: () => null };
    const context = { window: { userinfo: { siteadmin: role }, features }, document, navigationLabels: {}, installSessionAuditWorkspace() {} };
    vm.runInNewContext(src.slice(auditStart, auditEnd) + '\ninstallRecordedEventsEntry();', context);
    return created;
}
for (const role of [0, 2, 8, 2048]) assert.equal(auditEntry(role, 0x08000000), 0);
for (const role of [512, 2560, 0xFFFFFFFF]) {
    assert.equal(auditEntry(role, 0), 0);
    assert.equal(auditEntry(role, 0x08000000), 1);
}
assert.match(src, /function install\(\) \{\s*if \(!document\.body \|\| document\.body\.classList\.contains\('login'\)\) return;\s*if \(!isFullAdmin\(\)\) return;\s*hookGo\(\);\s*var nav = document\.getElementById\(NAV_ID\)/);
console.log('Role navigation tests passed.');
