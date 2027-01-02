'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const js = fs.readFileSync('modules/meshcentral/public/scripts/custom.js', 'utf8');
const css = fs.readFileSync('modules/meshcentral/public/styles/custom.css', 'utf8');
const start = js.indexOf('/* Full-admin shell decoration.');
assert(start >= 0);
let timer, active = null;
const ids = {};
function element(tag) {
    return { tag, children: [], attrs: {}, textContent: '', setAttribute(k, v) { this.attrs[k] = v; },
        getAttribute(k) { return this.attrs[k]; },
        appendChild(child) { this.children.push(child); ids[child.id] = child; },
        insertBefore(child) { this.appendChild(child); },
        querySelector(selector) { if (selector === 'strong') return this.strong || (this.strong = { textContent: '' }); return null; } };
}
const nav = element('nav'), rail = element('aside'), masthead = element('header');
rail.querySelector = s => s === 'nav' ? nav : s === '.nt-active' ? active : null;
ids.page_leftbar = rail; ids.masthead = masthead;
const document = { body: {}, readyState: 'complete', getElementById: id => ids[id] || null, createElement: element };
const window = { userinfo: { siteadmin: 0 }, setInterval: fn => { timer = fn; } };
vm.runInNewContext(js.slice(start), { document, window });
assert.equal(ids.ntAdminBrand, undefined, 'non-admin must not receive admin shell');
window.userinfo.siteadmin = 0xFFFFFFFF;
active = { getAttribute: () => 'All Devices' };
timer();
assert.equal(ids.ntAdminBreadcrumb.querySelector('strong').textContent, 'All Devices');
active = { getAttribute: () => 'My Files' };
timer();
assert.equal(ids.ntAdminBreadcrumb.querySelector('strong').textContent, 'My Files');
assert.deepEqual(nav.children.map(child => child.textContent), ['Workspace', 'Activity', 'Access Management', 'System'], 'decoration must be idempotent');
assert.match(css, /\.nav-link\)\[hidden\]|\.lbbutton\)\[hidden\]|\.nav-link,\.lbbutton\)\[hidden\]/);
console.log('Admin shell tests passed.');
