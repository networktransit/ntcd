'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const src = fs.readFileSync('modules/meshcentral/public/scripts/custom.js', 'utf8');
const start = src.indexOf('    function installOperatorPreviewGate() {');
const end = src.indexOf('\n    function install() {', start);
assert(start >= 0 && end > start);
let connected = [], alerts = [], checks = [], allowed, checked, admin = false;
const nodes = [{_id:'node/x/a', name:'A', v:true}, {_id:'node/x/b', name:'B', v:true}];
const view = {value:'3'};
const window = { multiDesktop:{}, checkedNodeids:{}, connectMultiDesktop(node) { connected.push(node._id); }, connectAllKvmFunction() { connected.push('admin-all'); }, alert(s) { alerts.push(s); }, ntAccessGate: {
  gateConnect(kind,id,name,yes,done) { allowed = yes; checked = done; },
  checkAccess(kind,id,cb) { checks.push(id); cb(null,{allowed:id.endsWith('/a')}); }
}};
const context = {window, document:{getElementById(id) { return id === 'viewselect' ? view : (id === 'kvmid_a' || id === 'kvmid_b' ? {} : null); }}, isAdminUser:()=>admin, allNodes:()=>nodes};
vm.createContext(context); vm.runInContext(src.slice(start,end), context); context.installOperatorPreviewGate();
window.connectMultiDesktop(nodes[0],1); assert.deepEqual(connected,[]); checked(); allowed(); assert.deepEqual(connected,['node/x/a']);
connected=[]; window.connectMultiDesktop(nodes[0],1); checked(); view.value='1'; allowed(); assert.deepEqual(connected,[]);
view.value='3'; window.connectAllKvmFunction(); assert.deepEqual(checks,['node/x/a','node/x/b']); assert.deepEqual(connected,['node/x/a']); assert.match(alerts[0],/request access/);
connected=[]; window.multiDesktop[nodes[0]._id]={}; window.connectMultiDesktop(nodes[0],1); assert.deepEqual(connected,['node/x/a']);
admin=true; window.connectAllKvmFunction(); assert.equal(connected[1],'admin-all');
console.log('Operator preview access tests passed.');
