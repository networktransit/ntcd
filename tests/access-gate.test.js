'use strict';
// Exercise the actual access-gate functions with a fake transport and modal.
// These tests do not replace browser, backend, or authorization testing.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const src = fs.readFileSync('modules/meshcentral/public/scripts/custom.js', 'utf8');
const start = src.indexOf('    function checkAccess(kind, ref, callback) {');
const end = src.indexOf('    window.ntAccessGate = { gateConnect: gateConnect, checkAccess: checkAccess };', start);
assert(start >= 0 && end > start, 'access gate functions found');
let elements, calls, alertText, modal, submit, response, transportError, admin, connected, backdrop, bootstrapModals, modalRevision, navigationRevision, owner, deferred;
function reset() {
  elements = Object.create(null); calls = []; alertText = ''; modal = ''; submit = null;
  response = null; transportError = null; admin = false; connected = 0; backdrop = false; bootstrapModals = [];
  modalRevision = 0; navigationRevision = 0; owner = null; deferred = null;
  for (const id of ['ntAccReqDuration', 'ntAccReqReason', 'ntAccReqTicket', 'ntAccReqStatus', 'idx_dlgOkButton']) {
    elements[id] = { value: '', textContent: '', className: '', addEventListener(type, fn) { this[type] = fn; } };
  }
}
const context = {
  window: {
    alert(message) { alertText = message; },
    setModalContent(id, title, html) { modalRevision++; modal = html; },
    showModal(id, button, cb) { submit = cb; owner = {}; },
    ntSharedModalSnapshot() { return { revision: modalRevision, navigation: navigationRevision, owner }; },
    ntSharedModalCurrent(s) { return !!s && s.revision === modalRevision && s.navigation === navigationRevision && s.owner === owner; },
    confirm() { return false; }
  },
  document: { getElementById(id) { return elements[id] || null; }, querySelector() { return backdrop ? {} : null; }, querySelectorAll() { return bootstrapModals; } },
  api(method, query, body, cb) { calls.push({ method, query, body }); if (deferred) deferred.push(cb); else cb(transportError, response); },
  esc: x => String(x == null ? '' : x).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),
  kindLabel: x => x, durLabel: x => x + ' min', ageLabel: () => 'just now',
  isFullAdmin: () => admin, closeAddModal() {}, setNotice() {}, load() {}, fmtShort: () => 'later',
};
vm.createContext(context);
vm.runInContext(src.slice(start, end), context);
const connect = () => { connected++; };
reset(); transportError = 'unavailable'; context.gateConnect('node', 'n', 'Device', connect);
assert.match(alertText, /Access check failed: unavailable/); assert.equal(connected, 0);
reset(); response = { allowed: true }; context.gateConnect('node', 'node/a?b', 'Device', connect);
assert.equal(connected, 1); assert.match(calls[0].query, /ref=node%2Fa%3Fb/);
reset(); response = { allowed: false, gated: false, message: 'Denied' }; context.gateConnect('webapp', 'a', 'App', connect);
assert.equal(alertText, 'Denied'); assert.equal(connected, 0);
reset(); response = { gated: true, target: { kind: 'node', ref: 'n', name: '<device>' }, policy: { durations: [15, 60], ticketRequired: true, breakGlass: true } };
context.gateConnect('node', 'n', '<device>', connect);
assert.match(modal, /&lt;device&gt;/); assert.match(modal, /Ticket Reference \(Required\)/); assert.match(modal, /aria-required="true"/);
assert.doesNotMatch(modal, /ntAccBreakGlass/);
elements.ntAccReqDuration.value = '15'; elements.ntAccReqReason.value = 'Maintenance'; submit();
assert.match(elements.ntAccReqStatus.textContent, /ticket reference is required/i); assert.equal(calls.length, 1);
elements.ntAccReqTicket.value = 'CHG-1'; transportError = 'temporarily unavailable'; submit();
assert.match(elements.ntAccReqStatus.textContent, /Request failed: temporarily unavailable/); assert.equal(connected, 0);
transportError = null; response = { request: { id: 7 } }; submit();
assert.equal(calls[2].body.action, 'request'); assert.equal(calls[2].body.durationMinutes, 15); assert.match(alertText, /awaiting|approve/i); assert.equal(connected, 0);
reset(); admin = true; response = { gated: true, target: {kind:'node',ref:'n',name:'D'}, policy: {breakGlass:true} };
context.gateConnect('node', 'n', 'D', connect); assert.match(modal, /ntAccBreakGlass/);
reset(); response = { gated: true, target: {kind:'node',ref:'n',name:'D'}, policy: {durations:[15]} };
context.gateConnect('node', 'n', 'D', connect); elements.ntAccReqDuration.value = '15'; elements.ntAccReqReason.value = 'Maintenance';
response = {autoApproved:true, grant:{expiresAt:123}}; submit(); assert.equal(connected, 1);
reset(); elements.ntAccCancelPending = {addEventListener(type, fn) { this[type] = fn; }}; response = { gated: true, target: {kind:'node',ref:'n',name:'D'}, pending: {id: 8, durationMinutes: 60, reason:'Maintenance'} };
context.gateConnect('node', 'n', 'D', connect); assert.match(modal, /pending approval/); assert.match(modal, /ntAccCancelPending/);
response = {}; elements.ntAccCancelPending.click(); assert.equal(calls[1].body.action, 'cancel'); assert.equal(calls[1].body.id, 8);
reset(); response = {gated:true, target:{name:'D'}, policy:{}};
let checks = 0;
context.gateConnect('node', 'n', 'D', connect, null, null, () => { checks++; return false; }); assert.equal(checks, 1); assert.equal(modal, '');
context.gateConnect('node', 'n', 'D', connect, null, null, () => { throw Error('unavailable'); }); assert.equal(modal, '');
backdrop = true; context.gateConnect('node', 'n', 'D', connect, null, null, () => true); assert.equal(modal, '');
backdrop = false;
for (const active of ['show', 'showing', 'hiding']) {
  bootstrapModals = [{classList:{contains(c) {return c === active;}}, style:{display:''}}];
  context.gateConnect('node', 'n', 'D', connect, null, null, () => true); assert.equal(modal, '');
}
bootstrapModals = [{classList:{contains() {return false;}}, style:{display:'block'}}];
context.gateConnect('node', 'n', 'D', connect, null, null, () => true); assert.equal(modal, '');
bootstrapModals = [{classList:{contains() {return false;}}, style:{display:''}}];
context.window.bootstrap = {Modal:{getInstance() { return {_isTransitioning:true}; }}};
context.gateConnect('node', 'n', 'D', connect, null, null, () => true); assert.equal(modal, '');
delete context.window.bootstrap;
bootstrapModals = []; context.gateConnect('node', 'n', 'D', connect, null, null, () => true); assert.notEqual(modal, '');
reset(); response = {gated:true, target:{name:'D'}, policy:{}}; backdrop = true;
context.gateConnect('node', 'n', 'D', connect); assert.notEqual(modal, ''); // Existing callers remain unchanged.
reset(); deferred = [];
context.gateConnect('node', 'n', 'D', connect);
navigationRevision++;
deferred.shift()(null, {allowed:true});
assert.equal(connected, 0, 'navigation invalidates a deferred allowed result');
reset(); deferred = [];
context.gateConnect('node', 'n', 'D', connect);
context.window.setModalContent('xxAddAgent', 'Newer', 'new owner');
context.window.showModal('xxAddAgentModal', 'ok', null);
deferred.shift()(null, {gated:true, target:{name:'D'}, policy:{}});
assert.equal(modal, 'new owner', 'a deferred denial cannot replace a newer dialog');
console.log('Access-gate unit tests passed.');
