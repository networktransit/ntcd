'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const src = fs.readFileSync('modules/meshcentral/public/scripts/custom.js', 'utf8');
const start = src.indexOf('    function installOperatorPreviewGate() {');
const end = src.indexOf('\n    function install() {', start);
assert(start >= 0 && end > start);
function setup(count = 2, actualGate = false, missingObserver = false) {
    let admin = false, nativeAll = 0, confirmations = [];
    const connections = [], checks = [], gates = [], timers = [], notices = [], opened = [], gateResponses = [];
    const nodes = Array.from({length:count}, (_,i)=>({_id:'node/x/' + i, name:String(i), v:true}));
    const listeners = {};
    function propertyObject(key, initial) {
        let value = initial;
        const proto = {}; Object.defineProperty(proto,key,{get() { return value; },set(v) { value = key === 'value' ? String(v) : !!v; },configurable:true});
        const obj = Object.create(proto); obj.addEventListener = (type,fn) => { listeners[key] = fn; }; return obj;
    }
    const view = propertyObject('value','3'), auto = propertyObject('checked',false);
    const canvases = {}, rendered = {}; nodes.forEach((n,i)=>{ canvases['kvmid_'+i] = {}; });
    const modalListeners = new Map();
    const modal = {classList:{contains() { return false; }}, style:{}, addEventListener(type,fn) { if (!modalListeners.has(type)) modalListeners.set(type,new Set()); modalListeners.get(type).add(fn); }, removeEventListener(type,fn) { modalListeners.get(type)?.delete(fn); }, hide() { for (const fn of [...(modalListeners.get('hide.bs.modal') || [])]) fn(); }, hidden() { for (const fn of [...(modalListeners.get('hidden.bs.modal') || [])]) fn(); }, savedHide() { return [...(modalListeners.get('hide.bs.modal') || [])]; }};
    let otherModal = null, backdrop = false;
    const body = {appendChild(node) { notices.push(node); }};
    const window = {multiDesktop:{}, checkedNodeids:{},
        updateSelf() {}, updateSiteAdmin() {}, visibleKvmCanvas() { return true; },
        bulkSelectionVersion:0,
        setTimeout(fn) { timers.push(fn); },
        setModalContent() {},
        showModal(id, button, callback) { confirmations.push(callback); },
        updateDevices() { for (var i in nodes) { var node = nodes[i], key = 'kvmid_' + node._id.split('/')[2]; if (rendered[key]) continue; var c = document.createElement('canvas'); c.setAttribute('id',key); canvases[key] = c; rendered[key] = true; window.setTimeout(function () { window.connectMultiDesktop(node, 1); }, 100); } },
        connectMultiDesktop(node) { connections.push(node._id); window.multiDesktop[node._id] = {}; },
        toggleKvmDevice(node) { window.connectMultiDesktop(node, 1); },
        connectAllKvmFunction(force) { nativeAll++; if (count > 8 && force !== true) { window.showModal('xxAddAgentModal','idx_dlgOkButton', () => window.connectAllKvmFunction(true)); return; } for (const node of nodes) if (node.v && (!Object.keys(window.checkedNodeids).length || window.checkedNodeids[node._id])) window.toggleKvmDevice(node); },
        autoConnectDesktops() { if (auto.checked) window.connectAllKvmFunction(); },
        ntAccessGate: {checkAccess(kind,id,cb) { checks.push({id,cb}); }, gateConnect(kind,id,name,yes,checked,valid,canOpen) {
            gates.push({id,yes,checked,valid,canOpen,respond(err,res) {
                if (valid && !valid()) return;
                if (checked) checked(err,res);
                if (err || !res) return;
                if (res.allowed === true) { yes(); return; }
                if (res.gated && (!canOpen || canOpen())) opened.push(id);
            }});
        }}
    };
    let selectionKey = '[]';
    window.noteBulkSelection = function () {
        const key = JSON.stringify(Object.keys(window.checkedNodeids).sort());
        if (key !== selectionKey) { selectionKey = key; window.bulkSelectionVersion++; }
    };
    const document = {body, createElement() { return {setAttribute(key,value) { this[key]=value; }}; }, querySelector() { return backdrop ? {} : null; }, querySelectorAll() { return otherModal ? [modal,otherModal] : [modal]; }, getElementById(id) { return id === 'viewselect' ? view : id === 'autoConnectDesktopCheckbox' ? auto : id === 'xxAddAgentModal' ? modal : canvases[id] || notices.find(n=>n.id === id) || null; }};
    const context = {window,document,isAdminUser:()=>admin,allNodes:()=>nodes,
        checkAccess(kind,id,cb) { gateResponses.push({id,cb}); },
        openRequestModal(res,yes) { opened.push(res.target || 'request'); context.lastAllowed = yes; }};
    window.alert = function () {};
    if (missingObserver) delete window.updateSelf;
    vm.createContext(context);
    if (actualGate) {
        window.bootstrap = {Modal:{getInstance() { return null; }}};
        const helperStart = src.indexOf('    function ntWebDialogSnapshot()');
        const helperEnd = src.indexOf('    function webAppsUrl()', helperStart);
        assert(helperStart >= 0 && helperEnd > helperStart);
        vm.runInContext(src.slice(helperStart, helperEnd), context);
        const a = src.indexOf('    function gateConnect(kind, ref, name, onAllowed, onChecked, shouldContinue, canOpenRequestModal)');
        const b = src.indexOf('\n    function policySummary(',a);
        assert(a >= 0 && b > a);
        vm.runInContext(src.slice(a,b),context);
        window.ntAccessGate.gateConnect = context.gateConnect;
    }
    vm.runInContext(src.slice(start,end), context); context.installOperatorPreviewGate();
    return {window,nodes,view,auto,canvases,listeners,modal,checks,gates,gateResponses,context,connections,timers,notices,opened, setOtherModal(m) { otherModal=m; }, setBackdrop(v) { backdrop=v; }, rerender() { Object.keys(rendered).forEach(k => delete rendered[k]); }, setAdmin(v) { admin=v; }, confirm(index = confirmations.length-1) { assert(confirmations[index]); confirmations[index](); }, get nativeAll() { return nativeAll; }};
}
{
    const s=setup(); s.auto.checked=true; s.window.autoConnectDesktops(); s.listeners.checked();
    assert.equal(s.nativeAll,1); assert.equal(s.checks.length,2);
    s.checks[0].cb(null,{allowed:true}); s.checks[0].cb(null,{allowed:true}); s.checks[1].cb(null,{allowed:false});
    assert.deepEqual(s.connections,['node/x/0']); assert.equal(s.gates.length,0);
}
{
    const s=setup(); s.auto.checked=true; s.window.updateDevices();
    s.auto.checked=false; s.auto.checked=true; s.timers.splice(0).forEach(fn=>fn()); assert.equal(s.checks.length,0);
    s.rerender(); s.window.updateDevices(); s.timers.splice(0).forEach(fn=>fn()); assert.equal(s.checks.length,2);
    assert.deepEqual(s.checks.map(c => c.id), ['node/x/0','node/x/1'], 'native var closure is bound per canvas');
    s.window.updateDevices(); s.timers.splice(0).forEach(fn=>fn()); assert.equal(s.checks.length,2, 'duplicate scheduled checks');
    s.view.value='1'; s.view.value='3'; s.checks[0].cb(null,{allowed:true}); assert.deepEqual(s.connections,[]);
    s.rerender(); s.window.updateDevices(); s.timers.splice(0).forEach(fn=>fn()); s.canvases.kvmid_0={}; s.checks[2].cb(null,{allowed:true}); assert.deepEqual(s.connections,[]);
    s.nodes.splice(1,1); s.checks[3].cb(null,{allowed:true}); assert.deepEqual(s.connections,[]);
}
{
    const s=setup(); s.window.toggleKvmDevice(s.nodes[0]); s.gates[0].respond(null,{gated:true});
    s.window.toggleKvmDevice(s.nodes[0]); assert.equal(s.gates.length,1);
    s.modal.hide(); s.window.toggleKvmDevice(s.nodes[0]); assert.equal(s.gates.length,2);
    s.gates[0].yes(); assert.deepEqual(s.connections,[]);
    s.gates[1].checked(null,{allowed:true}); s.gates[1].yes(); s.gates[1].yes(); assert.deepEqual(s.connections,['node/x/0']);
}
{
    const s=setup();
    s.window.toggleKvmDevice(s.nodes[0]); s.window.toggleKvmDevice(s.nodes[1]);
    assert.equal(s.gates.length,1, 'only one interactive access check may own the shared modal');
    s.gates[0].respond(null,{gated:true});
    s.window.toggleKvmDevice(s.nodes[1]); assert.equal(s.gates.length,1);
    s.modal.hide(); s.window.toggleKvmDevice(s.nodes[1]); assert.equal(s.gates.length,2);
    s.gates[0].yes(); assert.deepEqual(s.connections,[]);
}
for (const state of ['showing','show','hiding','display','transition','backdrop']) {
    const s=setup();
    const other = {classList:{contains(name) { return name === state; }}, style:{display:state === 'display' ? 'block' : 'none'}};
    s.setOtherModal(other);
    if (state === 'backdrop') s.setBackdrop(true);
    if (state === 'transition') s.window.bootstrap = {Modal:{getInstance(m) { return m === other ? {_isTransitioning:true} : null; }}};
    s.window.toggleKvmDevice(s.nodes[0]); s.gates[0].respond(null,{gated:true});
    assert.deepEqual(s.opened,[], state + ' modal must not be overwritten');
    assert.match(s.notices[0].textContent,/Close it and try/i);
    s.setOtherModal(null); s.setBackdrop(false);
    s.window.toggleKvmDevice(s.nodes[0]); s.gates[1].respond(null,{gated:true});
    assert.deepEqual(s.opened,['node/x/0'], 'retry permitted after ' + state);
    s.modal.hidden(); s.window.toggleKvmDevice(s.nodes[1]); assert.equal(s.gates.length,3, 'hidden releases ownership');
}
for (const state of ['showing','show','hiding','display','transition','backdrop']) {
    const s=setup(2,true);
    const other = {classList:{contains(name) { return name === state; }}, style:{display:state === 'display' ? 'block' : 'none'}};
    s.setOtherModal(other); if (state === 'backdrop') s.setBackdrop(true);
    if (state === 'transition') s.window.bootstrap = {Modal:{getInstance(m) { return m === other ? {_isShown:false,_isTransitioning:true} : null; }}};
    s.window.toggleKvmDevice(s.nodes[0]); s.gateResponses[0].cb(null,{gated:true});
    assert.deepEqual(s.opened,[], 'actual gate blocks ' + state);
    assert.match(s.notices[0].textContent,/Close it and try/i);
    s.setOtherModal(null); s.setBackdrop(false);
    s.window.toggleKvmDevice(s.nodes[0]); assert.equal(s.gateResponses.length,2, 'rejected predicate releases ownership');
    s.gateResponses[1].cb(null,{gated:true,target:'second'});
    assert.deepEqual(s.opened,['second']); s.modal.hidden();
    s.window.toggleKvmDevice(s.nodes[1]); assert.equal(s.gateResponses.length,3);
}
{
    const s=setup(2,true);
    s.window.toggleKvmDevice(s.nodes[0]); s.gateResponses[0].cb(null,{gated:true,target:'first'});
    const oldAllowed=s.context.lastAllowed, oldHide=s.modal.savedHide()[0];
    s.view.value='1'; s.view.value='3'; s.window.toggleKvmDevice(s.nodes[1]);
    oldAllowed(); oldHide(); s.window.toggleKvmDevice(s.nodes[0]);
    assert.equal(s.gateResponses.length,2);
    s.gateResponses[1].cb(null,{allowed:true}); assert.deepEqual(s.connections,['node/x/1']);
}
for (const result of [{allowed:true}, {gated:true}]) {
    const s=setup(2,true);
    s.window.toggleKvmDevice(s.nodes[0]);
    s.window.ntModalRevision = 1; // Another shared-dialog operation supersedes the check.
    s.gateResponses[0].cb(null, result);
    assert.deepEqual(s.connections, []);
    assert.deepEqual(s.opened, []);
    s.window.toggleKvmDevice(s.nodes[0]);
    assert.equal(s.gateResponses.length, 2, 'stale check releases the preview interactive owner');
    s.gateResponses[1].cb(null,{allowed:true});
    assert.deepEqual(s.connections,['node/x/0']);
}
{
    const s=setup(2,true);
    s.window.toggleKvmDevice(s.nodes[0]); s.view.value='1'; s.view.value='3';
    s.window.toggleKvmDevice(s.nodes[1]); s.gateResponses[0].cb(null,{gated:true,target:'stale'});
    assert.deepEqual(s.opened,[]); s.window.toggleKvmDevice(s.nodes[0]); assert.equal(s.gateResponses.length,2);
    s.gateResponses[1].cb(null,{allowed:true}); assert.deepEqual(s.connections,['node/x/1']);
}
{
    const s=setup(); s.window.toggleKvmDevice(s.nodes[0]); s.gates[0].respond(null,{gated:true});
    const oldHide = s.modal.savedHide()[0]; assert(oldHide);
    s.view.value='1'; s.view.value='3';
    s.window.toggleKvmDevice(s.nodes[1]); assert.equal(s.gates.length,2);
    s.gates[0].respond(null,{allowed:true}); s.gates[0].yes(); oldHide();
    s.window.toggleKvmDevice(s.nodes[0]); assert.equal(s.gates.length,2, 'old callbacks cannot release new ownership');
    s.gates[1].respond(null,{allowed:true}); assert.deepEqual(s.connections,['node/x/1']);
}
{
    const s=setup(); s.window.toggleKvmDevice(s.nodes[0]); s.view.value='1'; s.view.value='3';
    s.window.toggleKvmDevice(s.nodes[1]); assert.equal(s.gates.length,2);
    s.gates[0].respond(null,{gated:true}); s.gates[0].yes(); assert.deepEqual(s.opened,[]);
    s.window.toggleKvmDevice(s.nodes[0]); assert.equal(s.gates.length,2);
    s.gates[1].respond(null,{allowed:true}); assert.deepEqual(s.connections,['node/x/1']);
}
{
    // Exercise the actual shared gate with no optional preview predicate.
    const gateStart = src.indexOf('    function gateConnect(kind, ref, name, onAllowed, onChecked, shouldContinue, canOpenRequestModal)');
    const gateEnd = src.indexOf('\n    function policySummary(', gateStart);
    assert(gateStart >= 0 && gateEnd > gateStart);
    let response, opened = 0;
    const context = {checkAccess(kind,id,cb) { response=cb; }, openRequestModal() { opened++; }, window:{alert() {}, bootstrap:{Modal:{getInstance() { return null; }}}},
        document:{getElementById() { return {classList:{contains() { return false; }}}; }, querySelector() { throw Error('ordinary callers must not inspect modals'); }}};
    vm.createContext(context);
    vm.runInContext(src.slice(src.indexOf('    function ntWebDialogSnapshot()'), src.indexOf('    function webAppsUrl()')), context);
    vm.runInContext(src.slice(gateStart,gateEnd),context);
    context.gateConnect('node','id','name',()=>{}); response(null,{gated:true});
    assert.equal(opened,1);
}
{
    const s=setup(); s.window.checkedNodeids[s.nodes[0]._id]=true;
    s.window.connectAllKvmFunction(); assert.equal(s.checks.length,1);
    s.window.checkedNodeids={};
    s.checks[0].cb(null,{allowed:true});
    assert.deepEqual(s.connections,[], 'clearing selection invalidates selected bulk target');
}
{
    const s=setup(); s.window.toggleKvmDevice(s.nodes[0]); s.gates[0].checked('network error'); s.gates[0].yes(); assert.deepEqual(s.connections,[]);
    s.window.toggleKvmDevice(s.nodes[0]); s.view.value='1'; s.view.value='3'; s.gates[1].checked(null,{allowed:true}); s.gates[1].yes(); assert.deepEqual(s.connections,[]);
    s.window.toggleKvmDevice(s.nodes[0]); assert.equal(s.gates.length,3);
    delete s.window.ntAccessGate.gateConnect; s.window.toggleKvmDevice(s.nodes[1]); assert.equal(s.gates.length,3);
}
{
    const s=setup(); s.auto.checked=true; s.window.autoConnectDesktops(); s.checks[0].cb('error',{allowed:true}); s.checks[1].cb(null,{allowed:'true'}); assert.deepEqual(s.connections,[]);
    delete s.window.ntAccessGate.checkAccess; s.window.connectAllKvmFunction(); assert.equal(s.checks.length,2);
    s.setAdmin(true); s.window.autoConnectDesktops(); assert.deepEqual(s.connections,['node/x/0','node/x/1']);
}
{
    const s=setup(2,false,true);
    s.window.connectAllKvmFunction();
    s.window.toggleKvmDevice(s.nodes[0]);
    assert.equal(s.checks.length,0, 'missing identity observer fails closed for bulk');
    assert.equal(s.gates.length,0, 'missing identity observer fails closed for interactive preview');
}
{
    const s=setup();
    delete s.window.visibleKvmCanvas;
    s.window.connectAllKvmFunction();
    s.window.toggleKvmDevice(s.nodes[0]);
    assert.equal(s.checks.length,0, 'missing native visibility check fails closed');
    assert.equal(s.gates.length,0, 'missing visibility cannot open an interactive gate');
}
{
    const s=setup();
    delete s.window.noteBulkSelection;
    s.window.connectAllKvmFunction();
    assert.equal(s.checks.length,0, 'missing selection revision fails closed for bulk previews');
    s.auto.checked=true;
    s.window.updateDevices();
    s.timers.splice(0).forEach(fn=>fn());
    assert.equal(s.checks.length,0, 'missing selection revision fails closed for automatic previews');
}
{
    const s=setup(9); s.auto.checked=true; s.window.autoConnectDesktops(); assert.equal(s.checks.length,0);
    s.auto.checked=false; s.auto.checked=true; s.confirm(); assert.equal(s.checks.length,0);
    s.window.autoConnectDesktops(); s.confirm(0); assert.equal(s.checks.length,0, 'old confirmation cannot use a newer attempt'); s.confirm(); assert.equal(s.checks.length,9);
    s.window.checkedNodeids[s.nodes[1]._id]=true; s.checks[0].cb(null,{allowed:true}); s.checks[1].cb(null,{allowed:true}); assert.deepEqual(s.connections,[]);
}
{
    const s=setup(); s.auto.checked=true; s.window.updateDevices(); s.timers.splice(0).forEach(fn=>fn());
    s.checks[0].cb(null,{allowed:true});
    s.window.updateDevices(); s.timers.splice(0).forEach(fn=>fn());
    assert.deepEqual(s.connections,['node/x/0']); assert.equal(s.checks.length,2, 'connected target is not rechecked');
}
{
    const s=setup(); s.auto.checked=true; s.window.updateDevices(); s.timers.splice(0).forEach(fn=>fn());
    s.checks.forEach(c=>c.cb(null,{allowed:true}));
    assert.deepEqual(s.connections,['node/x/0','node/x/1'], 'each native var-closure timer connects its own canvas');
}
console.log('Operator preview access tests passed.');
