'use strict';
// Isolated tests of the real panel action dialog; not a browser or server auth test.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const src = fs.readFileSync('modules/meshcentral/public/scripts/custom.js', 'utf8');
const start = src.indexOf('    function openPanelAction(action, id, opener) {');
const end = src.indexOf('    function ensurePanel()', start);
assert(start >= 0 && end > start);
let dialog, calls, notice, loads, blocked, refresh;
function element() { return { listeners: {}, value: '', textContent: '', disabled: false, addEventListener(t, f) { this.listeners[t] = f; }, focus() { this.focused = true; } }; }
function makeDialog() {
  const children = Object.fromEntries(['form', '#ntAccActionValue', '#ntAccActionStatus', '#ntAccActionSubmit', '#ntAccActionCancel'].map(x => [x, element()]));
  return Object.assign(element(), { children, setAttribute(k, v) { this[k] = v; }, querySelector(s) { return children[s]; }, showModal() { this.open = true; }, close() { this.open = false; this.listeners.close(); }, remove() { dialog = null; } });
}
const context = {
  window: { ntPanelIsolation: { canRestore() { return true; }, dialogClosed() {} } },
  PANEL_ID: 'ntAccessPanel', state: {busy: {}}, document: { createElement() { return makeDialog(); }, body: { appendChild(el) { dialog = el; } }, getElementById(id) { return id === 'ntAccActionDialog' ? dialog : id === 'ntAccessPanel' ? {querySelector() { return refresh; }} : null; }, querySelector() { return blocked ? {} : null; } },
  esc: x => String(x).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),
  api(method, query, body, cb) { calls.push({body, cb}); }, setNotice(text) { notice = text; }, load() { loads++; }, render() {},
};
vm.createContext(context); vm.runInContext(src.slice(start, end), context);
function reset() { dialog = null; calls = []; notice = ''; loads = 0; blocked = false; refresh = element(); context.state.busy = {}; }
function open(action, id = '12') { const opener = {isConnected:true, focus() { this.focused = true; }}; context.openPanelAction(action, id, opener); return opener; }
function submit() { dialog.children.form.listeners.submit({preventDefault() {}}); }
reset(); let opener = open('approve'); assert.equal(dialog['aria-labelledby'], 'ntAccActionTitle'); dialog.children['#ntAccActionCancel'].listeners.click(); assert.equal(calls.length, 0); assert(opener.focused);
reset(); opener = open('approve'); submit(); assert.equal(calls[0].body.comment, ''); submit(); assert.equal(calls.length, 1); calls[0].cb(null, {status:'pending'}); assert(refresh.focused); assert(!opener.focused); assert.match(notice, /awaiting a second administrator/); assert.equal(loads, 1);
reset(); opener = open('deny'); opener.isConnected = false; dialog.children['#ntAccActionCancel'].listeners.click(); assert(refresh.focused);
reset(); open('deny'); dialog.children['#ntAccActionValue'].value = ' reason '; submit(); assert.equal(calls[0].body.comment, ' reason '); calls[0].cb('Forbidden'); assert.match(dialog.children['#ntAccActionStatus'].textContent, /Deny failed: Forbidden/); assert.equal(loads, 0); submit(); assert.equal(calls.length, 2);
reset(); open('revoke'); submit(); assert.equal(calls[0].body.reason, ''); assert.equal(calls[0].body.grantId, 12); calls[0].cb(null, {kicked: 3}); assert.match(notice, /3 live session/);
reset(); open('review'); dialog.children['#ntAccActionValue'].value = '  '; submit(); assert.equal(calls.length, 0); assert.match(dialog.children['#ntAccActionStatus'].textContent, /required/); dialog.children['#ntAccActionValue'].value = '  reviewed  '; submit(); assert.equal(calls[0].body.note, '  reviewed  '); calls[0].cb(null, {}); assert.match(notice, /reviewed/);
reset(); open('cancel-req'); submit(); assert.equal(calls[0].body.action, 'cancel'); assert.equal(calls[0].body.id, 12); let prevented = false; dialog.listeners.cancel({preventDefault() { prevented = true; }}); assert(prevented); calls[0].cb('Forbidden'); assert.match(dialog.children['#ntAccActionStatus'].textContent, /Cancel failed/);
reset(); blocked = true; open('approve'); assert.equal(dialog, null); assert.equal(calls.length, 0);
reset(); context.state.busy.req12 = true; open('deny'); assert.equal(dialog, null);
console.log('JIT panel dialog unit tests passed.');
