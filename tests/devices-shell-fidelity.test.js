'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const js = fs.readFileSync('modules/meshcentral/public/scripts/custom.js', 'utf8');
const css = fs.readFileSync('modules/meshcentral/public/styles/custom.css', 'utf8');
const template = fs.readFileSync('modules/meshcentral/views/default3.handlebars', 'utf8');

const start = js.indexOf('    window.ntNavPanelVisible = function (panel) {');
const end = js.indexOf('\n    // Expose the single source-of-truth', start);
assert(start >= 0 && end > start);
const ids = ['LeftMenuMyDevices', 'LeftMenuMyAccount', 'LeftMenuMyEvents', 'LeftMenuMyFiles',
    'LeftMenuMyUsers', 'LeftMenuMyServer', 'LeftMenuRecordedEvents', 'LeftMenuSessionPolicy',
    'LeftMenuLiveSessions', 'LeftMenuVault', 'LeftMenuAccess', 'LeftMenuSettings'];
const elements = {};
for (const id of ids) {
    const classes = new Set();
    elements[id] = { classes, classList: {
        contains: name => classes.has(name),
        toggle: (name, on) => on ? classes.add(name) : classes.delete(name),
        remove: (...names) => names.forEach(name => classes.delete(name))
    } };
}
const listeners = {}, timers = [], observations = [];
let modal = null;
const document = {
    body: {}, documentElement: {},
    getElementById: id => elements[id] || null,
    addEventListener(type, handler, capture) {
        (listeners[type] || (listeners[type] = [])).push({ handler, capture });
    },
    querySelectorAll(selector) {
        if (selector.includes('#xxAddAgentModal')) return modal ? [modal] : [];
        return [];
    }
};
document.activeElement = document.body;
class MutationObserver {
    constructor(callback) { this.callback = callback; }
    observe(target, options) { observations.push({ observer: this, target, options }); }
}
const context = { navigationLabels: Object.fromEntries(ids.map(id => [id, id])), document, MutationObserver,
    window: { xxcurrentView: 1, ntNavigationRevision: 1, MutationObserver,
        setTimeout: handler => timers.push(handler),
        getComputedStyle: node => ({
            display: node.style.display || 'block', visibility: node.style.visibility || 'visible'
        }) } };
vm.runInNewContext(js.slice(start, end), context);
assert.equal(listeners.close.length, 1);
assert.equal(listeners.close[0].capture, true);
assert.equal(listeners['hidden.bs.modal'].length, 1);
assert.equal(listeners['hidden.bs.modal'][0].capture, true);
assert.equal(observations.length, 1);
assert.equal(observations[0].target, document.documentElement);
assert.equal(observations[0].options.subtree, true);
const active = () => ids.filter(id => elements[id].classes.has('nt-active'));
elements.LeftMenuMyDevices.classes.add('lbbuttonsel2');
context.syncActiveNavigation();
assert.deepEqual(active(), ['LeftMenuMyDevices']);
elements.LeftMenuMyDevices.classes.delete('lbbuttonsel2');
elements.LeftMenuMyAccount.classes.add('lbbuttonsel2');
context.window.xxcurrentView = 2;
context.syncActiveNavigation();
assert.deepEqual(active(), ['LeftMenuMyAccount']);
const vaultParent = { isConnected: true, nodeType: 1, style: {}, parentElement: null };
elements.ntVaultPanel = { isConnected: true, nodeType: 1, style: { display: 'flex' }, parentElement: vaultParent };
context.syncActiveNavigation();
assert.deepEqual(active(), ['LeftMenuVault']);
vaultParent.style.display = 'none';
context.syncActiveNavigation();
assert.deepEqual(active(), ['LeftMenuMyAccount']);
vaultParent.style.display = '';
elements.ntVaultPanel.hidden = true;
context.syncActiveNavigation();
assert.deepEqual(active(), ['LeftMenuMyAccount']);
elements.ntVaultPanel.hidden = false;
context.syncActiveNavigation();
assert.deepEqual(active(), ['LeftMenuVault']);
elements.ntVaultPanel.style.display = 'none';
context.window.xxcurrentView = 52;
context.syncActiveNavigation();
assert.deepEqual(active(), ['LeftMenuRecordedEvents']);
context.window.xxcurrentView = 53;
context.syncActiveNavigation();
assert.deepEqual(active(), ['LeftMenuMyEvents']);
elements.LeftMenuMyAccount.classes.delete('lbbuttonsel2');
context.window.xxcurrentView = 5;
context.syncActiveNavigation();
assert.deepEqual(active(), ['LeftMenuMyFiles']);

// Exercise the real isolation helper and its cooperative inert ownership.
const workspace = elements.column_l = { inert: false };
const footer = elements.footer = { inert: true };
const attrs = new Set();
const vault = elements.ntVaultPanel;
vault.style.display = 'flex';
vault.hasAttribute = name => attrs.has(name);
vault.setAttribute = name => attrs.add(name);
vault.querySelector = () => null;
vault.focus = () => { document.activeElement = vault; };
context.window.ntPanelIsolation.begin();
context.window.ntPanelIsolation.shown(vault);
assert.equal(workspace.inert, true);
assert.equal(footer.inert, true);
assert.equal(document.activeElement, vault);
const otherOwner = {};
context.window.ntInertLocks.acquire(workspace, otherOwner);
vault.style.display = 'none';
context.window.ntPanelIsolation.hidden();
assert.equal(workspace.inert, true, 'another registered owner retains inert');
assert.equal(footer.inert, true, 'pre-existing inert is preserved');
context.window.ntInertLocks.release(workspace, otherOwner);
assert.equal(workspace.inert, false);

// A visible dialog keeps focus; its captured close event hands off afterwards.
modal = { isConnected: true, nodeType: 1, parentElement: null, style: {} };
const dialogControl = { closest: () => modal };
document.activeElement = dialogControl;
vault.style.display = 'flex';
context.window.ntPanelIsolation.begin();
context.window.ntPanelIsolation.shown(vault);
assert.equal(document.activeElement, dialogControl);
modal = null;
document.activeElement = document.body;
listeners.close[0].handler({ type: 'close' });
assert.equal(timers.length, 1);
timers.shift()();
assert.equal(document.activeElement, vault);
vault.style.display = 'none';
context.window.ntPanelIsolation.hidden();
assert.equal(workspace.inert, false);
assert.equal(footer.inert, true);

const p1 = template.slice(template.indexOf('<div id=p1 '), template.indexOf('<div id=NoMeshesPanel'));
assert(p1.indexOf('id="p1title"') < p1.indexOf('id="devListToolbarSpan"'));
assert.match(js, /header\.parentNode === panel/);
assert.match(js, /toolbar\.parentNode === panel/);
assert.match(js, /Devices visible to this account/);
assert.match(js, /cpuText\(0\).*cpuText\(1\).*cpuText\(2\)/);
const statStart = js.indexOf('    function renderServerStatistics(panel, afterResources) {');
const statEnd = js.indexOf('\n    function render(list) {', statStart);
assert(statStart >= 0 && statEnd > statStart);
const statNodes = {};
const parent = {
    firstChild: { id: 'other' },
    insertBefore(node, before) { node.parentNode = this; this.inserted = node; this.before = before; }
};
const statsContext = {
    document: {
        getElementById: id => statNodes[id] || null,
        createElement: () => ({})
    },
    window: { nodes: [{ _id: 'node/1' }] },
    isAdminUser: () => true,
    allNodes: () => [{ _id: 'node/1' }]
};
vm.runInNewContext(js.slice(statStart, statEnd), statsContext);
statsContext.renderServerStatistics(parent);
assert.equal(parent.inserted.id, 'ntServerStatsSummary', 'alternate DOM must not drop statistics');
assert.equal(parent.before, parent.firstChild);
assert.match(parent.inserted.innerHTML, /Devices visible to this account/);
const dashboard = { appendChild(node) { this.appended = node; } };
statsContext.renderServerStatistics(parent, dashboard);
assert.equal(dashboard.appended.id, 'ntServerStatsSummary', 'card view places statistics after resources');
assert.match(css, /grid-template-rows:\s*65px 38px auto 32px/);
assert.match(css, /grid-template-rows:\s*56px 38px auto 32px/);
assert.match(css, /body:not\(\.login\):not\(\.nt-full-admin\)\.fullscreen #container\s*\{[^}]*grid-template-rows:\s*46px[^}]*!important/s);
assert.doesNotMatch(css, /grid-template-rows:\s*(?:65|56)px[^;}]*!important/);
assert.match(css, /fullscreen\.nofooter[^{}]*#container\s*\{\s*grid-template-rows:\s*65px 38px auto 0/);
assert.match(css, /fullscreen:not\(\.login\):has\(#page_leftbar nav\)/);
assert.doesNotMatch(css, /nt-auditor #page_leftbar nav > #LeftMenuLiveSessions\s*\{\s*display:\s*flex\s*!important/);
console.log('Devices and shell fidelity tests passed.');
