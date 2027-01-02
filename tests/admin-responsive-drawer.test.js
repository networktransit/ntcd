'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const js = fs.readFileSync('modules/meshcentral/public/scripts/custom.js', 'utf8');
const css = fs.readFileSync('modules/meshcentral/public/styles/custom.css', 'utf8');
const start = js.indexOf('/* Responsive full-admin navigation:');
const end = js.indexOf('/* Keyboard support', start);
assert(start >= 0 && end > start);
const classes = new Set();
const classList = {
    contains: x => classes.has(x),
    add: x => classes.add(x),
    remove: x => classes.delete(x),
    toggle(x, on) { if (on) classes.add(x); else classes.delete(x); }
};
const events = {}, winEvents = {}, railEvents = {}, attributes = {};
let button, focused = 0, interval;
const railClasses = new Set();
const ancestor = { nodeType: 1, classList: { contains: () => false }, display: 'block' };
const rail = { nodeType: 1, parentElement: ancestor, display: 'block', classList: { contains: x => railClasses.has(x) }, contains: el => el === document.activeElement && el === rail.focusedChild, addEventListener: (name, fn) => { railEvents[name] = fn; } };
const masthead = { nodeType: 1, classList: { contains: () => false }, display: 'block', firstChild: null, insertBefore(el) { button = el; } };
const fallback = { nodeType: 1, display: 'block', classList: { contains: () => false }, focus() { document.activeElement = this; } };
const document = {
    body: { classList }, readyState: 'complete',
    querySelectorAll: () => [fallback],
    getElementById: id => ({ page_leftbar: rail, masthead })[id],
    addEventListener: (name, fn) => { events[name] = fn; },
    createElement: () => ({
        setAttribute: (name, value) => { attributes[name] = value; },
        addEventListener(name, fn) { this[name] = fn; },
        nodeType: 1, classList: { contains: () => false }, display: 'block',
        focus() { focused++; document.activeElement = this; }
    })
};
const window = {
    innerWidth: 600, userinfo: null,
    getComputedStyle: el => ({ display: el.display || 'block', visibility: el.visibility || 'visible' }),
    addEventListener: (name, fn) => { winEvents[name] = fn; },
    setInterval: fn => { interval = fn; }
};
vm.runInNewContext(js.slice(start, end), { document, window });
assert.equal(button, undefined);
window.userinfo = { siteadmin: 0xFFFFFFFF };
interval();
assert.equal(button.textContent, 'Menu');
assert.equal(attributes['aria-controls'], 'page_leftbar');
assert.equal(attributes['aria-expanded'], 'false');
button.click();
assert(classes.has('nt-admin-drawer-open'));
assert.equal(attributes['aria-expanded'], 'true');
let prevented = false;
events.keydown({ key: 'Escape', preventDefault() { prevented = true; } });
assert(prevented);
assert.equal(focused, 1);
assert(!classes.has('nt-admin-drawer-open'));
button.click();
railEvents.click({ target: { closest: () => ({}) } });
assert.equal(focused, 2);
button.click();
window.innerWidth = 1000;
winEvents.resize();
assert(!classes.has('nt-admin-drawer-open'));
assert.equal(attributes['aria-expanded'], 'false');
window.innerWidth = 600;
button.click();
window.userinfo.siteadmin = 0;
interval();
assert(!classes.has('nt-admin-drawer-ready'));
assert(!classes.has('nt-admin-drawer-open'));
assert.equal(button.hidden, true);
assert.equal(document.activeElement, fallback);
window.userinfo.siteadmin = 0xFFFFFFFF;
interval();
button.click();
railClasses.add('d-none');
interval();
assert(button.hidden);
assert(!classes.has('nt-admin-drawer-open'));
assert.equal(attributes['aria-expanded'], 'false');
railClasses.delete('d-none');
rail.hidden = true;
interval();
assert(button.hidden);
rail.hidden = false;
ancestor.display = 'none';
interval();
assert(button.hidden);
ancestor.display = 'block';
rail.display = 'none';
interval();
assert(button.hidden);
rail.display = 'block';
rail.visibility = 'hidden';
interval();
assert.equal(button.hidden, false);
button.click();
classes.add('nt-mfa-required');
interval();
assert(button.hidden);
assert(!classes.has('nt-admin-drawer-open'));
classes.delete('nt-mfa-required');
interval();
button.click();
classes.add('arg_hide');
interval();
assert(button.hidden);
assert(!classes.has('nt-admin-drawer-open'));
assert.match(css, /#ntAdminMenuButton\[hidden\]\s*\{\s*display:\s*none\s*!important/);
assert.match(css, /overflow-y:\s*auto/);
assert.match(css, /content:\s*attr\(aria-label\)/);
assert.match(css, /\[style\*="display: none"\]/);
assert.match(css, /\[style\*="display:none"\]/);
assert.match(css, /:is\(\.nav-link,\.lbbutton\)\[hidden\]/);
assert.match(css, /:is\(\.nav-link,\.lbbutton\)\.d-none/);
assert.match(css, /fullscreen\.nt-admin-drawer-ready:not\(\.login\):has\(#page_leftbar nav\) #container\s*\{\s*grid-template-columns:\s*0 minmax\(0, 1fr\)/);
assert.doesNotMatch(css, /nt-admin-drawer-open:not\(\.login\):not\(\.nt-mfa-required\):not\(\.arg_hide\) #page_leftbar\s*\{\s*display:\s*block\s*!important/);
assert.doesNotMatch(js.slice(start, end), /preventDefault\(\).*Tab|aria-modal/s);
// Exercise the keyboard adapter independently of native click handlers.
const keyboardEvents = {};
function element(id, parent) {
    return {
        id, parentElement: parent || null, nodeType: 1, style: {}, attrs: {},
        classList: { contains: () => false },
        setAttribute(k, v) { this.attrs[k] = v; },
        contains(el) { for (; el; el = el.parentElement) if (el === this) return true; return false; },
        closest() { return this; },
        focus() { keyboardDoc.activeElement = this; },
        click() { this.clicks = (this.clicks || 0) + 1; }
    };
}
const trigger = element('userDropdownButton');
const menu = element('userDropdownMenu');
const settings = element('settings', menu);
const submenu = element('uiSubmenu', menu);
const row = element('row', submenu);
const view3 = element('devViewButton3'), view5 = element('devViewButton5');
const view = { value: '3' };
menu.style.display = 'none';
submenu.style.display = 'none';
menu.querySelectorAll = () => [settings, row];
menu.querySelector = () => settings;
trigger.click = function () { this.clicks = (this.clicks || 0) + 1; menu.style.display = menu.style.display === 'none' ? 'block' : 'none'; };
settings.click = function () { this.clicks = (this.clicks || 0) + 1; submenu.style.display = submenu.style.display === 'none' ? 'block' : 'none'; };
const keyboardDoc = {
    readyState: 'complete',
    getElementById: id => ({ userDropdownButton: trigger, userDropdownMenu: menu, uiSubmenu: submenu, devViewButton3: view3, devViewButton5: view5, viewselect: view })[id],
    addEventListener: (name, fn) => { keyboardEvents[name] = fn; }
};
let keyboardSync;
const keyboardWindow = {
    getComputedStyle: el => ({ display: el.style.display || 'block', visibility: 'visible' }),
    setTimeout: fn => fn(),
    setInterval: fn => { keyboardSync = fn; }
};
vm.runInNewContext(js.slice(end, js.indexOf('/* Login aliases:', end)), { document: keyboardDoc, window: keyboardWindow });
assert.equal(row.attrs.tabindex, '-1');
assert.equal(view3.attrs['aria-label'], 'Desktops Fixed Width');
assert.equal(view5.attrs['aria-label'], 'Desktops');
assert.equal(view3.attrs['aria-pressed'], 'true');
view.value = '5';
keyboardSync();
assert.equal(view5.attrs['aria-pressed'], 'true');
function key(target, key) {
    keyboardEvents.keydown({ target, key, preventDefault() {}, stopPropagation() {} });
}
key(trigger, 'Enter');
assert.equal(trigger.attrs['aria-expanded'], 'true');
key(settings, ' ');
assert.equal(row.attrs.tabindex, '0');
key(row, 'Escape');
assert.equal(submenu.style.display, 'none');
assert.equal(keyboardDoc.activeElement, settings);
assert.equal(trigger.attrs['aria-expanded'], 'true');
key(settings, 'Escape');
assert.equal(trigger.attrs['aria-expanded'], 'false');
assert.equal(keyboardDoc.activeElement, trigger);
key(view3, 'Enter');
assert.equal(view3.clicks, undefined);
key(view3, ' ');
assert.equal(view3.clicks, 1);
console.log('Admin responsive drawer tests passed.');
