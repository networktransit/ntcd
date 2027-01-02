'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const src = fs.readFileSync('modules/meshcentral/public/scripts/custom.js', 'utf8');

const layoutStart = src.indexOf('    function syncDeviceCardLayout() {');
const layoutEnd = src.indexOf('\n    function refresh() {', layoutStart);
assert(layoutStart >= 0 && layoutEnd > layoutStart);
let admin = true, hasPreview = false;
const classes = {};
const root = { hidden: false, classList: { toggle(name, value) { classes[name] = value; } } };
const view = { value: '3' };
const notice = { hidden: false };
const native = {
    classList: { toggle(name, value) { classes[name] = value; } },
    querySelector() { return hasPreview ? {} : null; }
};
const elements = { ntDeviceDashboard: root, viewselect: view, xdevices: native, ntPreviewEmpty: notice };
const context = { document: { getElementById(id) { return elements[id] || null; } }, isAdminUser: () => admin };
vm.createContext(context);
vm.runInContext(src.slice(layoutStart, layoutEnd), context);
for (const value of ['3', '5']) {
    view.value = value;
    context.syncDeviceCardLayout();
    assert.equal(root.hidden, true);
    assert.equal(classes['nt-native-devices-hidden'], false);
    assert.equal(notice.hidden, false);
    hasPreview = true;
    context.syncDeviceCardLayout();
    assert.equal(notice.hidden, true);
    hasPreview = false;
}
view.value = '2';
context.syncDeviceCardLayout();
assert.equal(root.hidden, false);
assert.equal(classes['nt-native-devices-hidden'], true);
assert.equal(classes['nt-device-list-view'], true);
admin = false;
context.syncDeviceCardLayout();
assert.equal(root.hidden, true);
assert.equal(classes['nt-native-devices-hidden'], false);
view.value = '4';
context.syncDeviceCardLayout();
assert.equal(classes['nt-native-devices-hidden'], true);

const blockStart = src.indexOf('   Device page: add the admin');
const blockEnd = src.indexOf('   NTCD Access Groups shared API', blockStart);
assert(blockStart >= 0 && blockEnd > blockStart);
const block = src.slice(blockStart, blockEnd);
assert.doesNotMatch(block, /MainDev(?:Desktop|Terminal|Files|Info|Apps|Amt|Console|Plugins)/);
assert.doesNotMatch(block, /style\.display\s*=/);
console.log('Admin native device tests passed.');
