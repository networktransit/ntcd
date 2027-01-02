'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const js = fs.readFileSync('modules/meshcentral/public/scripts/custom.js', 'utf8');
const native = fs.readFileSync('modules/meshcentral/views/default3.handlebars', 'utf8');
const render = js.slice(js.indexOf('    function render(list) {'), js.indexOf('    function renderWebAppCards', js.indexOf('    function render(list) {')));
assert.match(render, /list\.forEach\(function \(node\)/);
assert.doesNotMatch(render, /list(?:\.slice\(\))?\.sort\(/);
for (const comparator of ['meshSort', 'powerSort', 'deviceSort', 'lastConnectSort', 'lastBootUpTimeSort']) {
    assert(native.includes('nodes.sort(' + comparator + ')'), comparator + ' must remain native-owned');
}

const allNodes = js.slice(js.indexOf('    function allNodes() {', js.indexOf('window.__ntDeviceStatusDashboard')), js.indexOf('    function osInfo', js.indexOf('window.__ntDeviceStatusDashboard')));
const signature = js.slice(js.indexOf('    function nodeSignature(list) {'), js.indexOf('    function makeIcon', js.indexOf('    function nodeSignature(list) {')));
const context = { window: { nodes: [{ _id: 'z', name: 'Zebra' }, { _id: 'a', name: 'Apple' }] } };
vm.runInNewContext(allNodes + signature, context);
assert.deepEqual(Array.from(context.allNodes(), n => n._id), ['z', 'a']);
const before = context.nodeSignature(context.allNodes());
context.window.nodes.reverse();
assert.notEqual(context.nodeSignature(context.allNodes()), before, 'native reordering must trigger a card refresh');
console.log('Device card native ordering tests passed.');
