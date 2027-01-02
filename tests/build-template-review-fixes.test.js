'use strict';
// Real Chrome tests for the independent-review template fixes across all four
// admin templates: default3, default3-min, default and default-min.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const root = path.resolve(__dirname, '..');
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const variants = [
    { name: 'default3', classic: false, file: path.join(root, 'modules/meshcentral/views/default3.handlebars') },
    { name: 'default3-min', classic: false, file: path.join(root, 'modules/meshcentral/views/default3-min.handlebars') },
    { name: 'default', classic: true, file: path.join(root, 'modules/meshcentral/views/default.handlebars') },
    { name: 'default-min', classic: true, file: path.join(root, 'modules/meshcentral/views/default-min.handlebars') }
];
const classicVariants = variants.filter(variant => variant.classic);
const submenuIds = ['MainSubMenu', 'MeshSubMenu', 'EventsSubMenu', 'UserSubMenu', 'UsersSubMenu', 'ServerSubMenu'];
const panels = {
    3: 'EventsLive', 4: 'UsersGeneral', 10: 'MainDev', 11: 'MainDevDesktop',
    12: 'MainDevTerminal', 13: 'MainDevFiles', 14: 'MainDevAmt', 15: 'MainDevConsole',
    16: 'MainDevEvents', 17: 'MainDevInfo', 18: 'MainDevApps', 19: 'MainDevPlugins',
    20: 'MeshGeneral', 21: 'MeshSummary', 30: 'UserGeneral', 31: 'UserEvents',
    6: 'ServerGeneral', 40: 'ServerStats', 41: 'ServerTrace', 42: 'ServerPlugins',
    50: 'UsersGroups', 52: 'UsersRecordings', 60: 'EventsReport', 115: 'ServerConsole'
};
const escapeScript = `function EscapeHtml(x) { return String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'); }`;

function launch() {
    return chromium.launch({ headless: true, executablePath: CHROME });
}
function sourceOf(variant) {
    return fs.readFileSync(variant.file, 'utf8');
}
function jsFunction(source, name, next) {
    const start = source.indexOf(`function ${name}(`);
    assert(start >= 0, `function ${name} not found`);
    const end = source.indexOf(`function ${next}(`, start + 1);
    assert(end > start, `function ${next} not found after ${name}`);
    return source.slice(start, end);
}
function extractTopbar(source) {
    const start = source.indexOf('<div id=topbar');
    assert(start >= 0, 'topbar not found');
    const rest = source.slice(start);
    const end = rest.search(/<div\b[^>]*\bid="?column_l"?(?=[\s>])/);
    assert(end > 0, 'column_l not found after topbar');
    return rest.slice(0, end);
}
function extractPanel(source, id, nextId) {
    const startMatch = source.match(new RegExp('<div\\b[^>]*\\bid="?' + id + '"?(?=[\\s>])[^>]*>'));
    assert(startMatch, `#${id} not found`);
    const rest = source.slice(startMatch.index + startMatch[0].length);
    const endMatch = rest.match(new RegExp('<div\\b[^>]*\\bid="?' + nextId + '"?(?=[\\s>])'));
    assert(endMatch, `#${nextId} not found after #${id}`);
    return source.slice(startMatch.index, startMatch.index + startMatch[0].length + endMatch.index);
}
async function routeFixture(page) {
    await page.route('http://fixture.invalid/**', route => route.fulfill({ status: 200, contentType: 'text/html', body: '' }));
}
function extractGo(source) {
    const start = source.indexOf('function go(');
    assert(start >= 0, 'go function');
    const end = source.indexOf('function updatePluginList(', start);
    assert(end > start, 'go function end');
    return source.slice(start, end)
        .replace(/\{\{\{domainurl\}\}\}/g, '/')
        .replace(/\{\{\{currentNode\}\}\}/g, '')
        .replace(/\{\{currentNode\}\}/g, '')
        .replace(/\{\{\{extitle\}\}\}/g, 'Test');
}

test('Topbar tabs expose roles and activate once on Enter and Space in all four templates', async () => {
    const browser = await launch();
    try {
        for (const variant of variants) {
            const source = sourceOf(variant);
            assert.equal(source.includes('<h1>My Users</h1>'), false, `${variant.name} no My Users title`);
            if (variant.classic) {
                assert.match(source, /id="?p4title"?[^>]*>\s*<h1>Users Account<\/h1>/, `${variant.name} p4title says Users Account`);
            } else {
                assert.match(source, /id="?p4title"?[^>]*>\s*<div class="fs-4 fw-bold">Users Account<\/div>/, `${variant.name} p4title says Users Account`);
            }
            assert.match(source, /id="?p13sizedropdown"?[^>]*aria-label="(?:File size|File size format)"/, `${variant.name} p13 size dropdown label`);
            assert.match(source, /id="?p13sortdropdown"?[^>]*aria-label="Sort files"/, `${variant.name} p13 sort dropdown label`);
            const topbar = extractTopbar(source);
            const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
            const errors = [];
            page.on('pageerror', error => errors.push(error.message));
            try {
                await page.setContent(`<!doctype html><html lang="en"><body>${topbar}<div id="column_l"></div></body></html>`);
                const result = await page.evaluate(() => {
                    window.goCalls = [];
                    window.go = function (n, event) { window.goCalls.push({ n, hasEvent: !!event }); };
                    const tabs = Array.from(document.querySelectorAll('#topbar td.topbar_td'));
                    const attrs = tabs.map(td => ({
                        id: td.id,
                        role: td.getAttribute('role'),
                        ariaSelected: td.getAttribute('aria-selected'),
                        onmouseup: td.getAttribute('onmouseup'),
                        onkeypress: td.getAttribute('onkeypress'),
                        onkeydown: td.getAttribute('onkeydown')
                    }));
                    const events = [];
                    const mouseups = [];
                    for (const td of tabs) {
                        const n = Number(td.getAttribute('onmouseup').match(/go\((\d+),event\)/)[1]);
                        for (const key of ['Enter', ' ']) {
                            window.goCalls = [];
                            const ev = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
                            const dispatchResult = td.dispatchEvent(ev);
                            const once = window.goCalls.slice();
                            const repeatEv = new KeyboardEvent('keydown', { key, repeat: true, bubbles: true, cancelable: true });
                            const repeatDispatch = td.dispatchEvent(repeatEv);
                            events.push({
                                id: td.id, n, key, dispatchResult, repeatDispatch,
                                defaultPrevented: ev.defaultPrevented, once, afterRepeat: window.goCalls.slice()
                            });
                        }
                        window.goCalls = [];
                        td.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true, button: 0 }));
                        mouseups.push({ id: td.id, n, calls: window.goCalls.slice() });
                    }
                    return {
                        attrs,
                        events,
                        mouseups,
                        tablists: Array.from(document.querySelectorAll('#topbar table[role="tablist"]')).map(t => t.id).sort()
                    };
                });
                assert.equal(result.attrs.length, 30, `${variant.name} 30 topbar tabs`);
                assert.deepEqual(result.tablists, submenuIds.slice().sort(), `${variant.name} six submenu tablists`);
                for (const attr of result.attrs) {
                    assert.match(attr.onmouseup, /^go\(\d+,event\)$/, `${variant.name} #${attr.id} onmouseup preserved`);
                    assert.equal(attr.onkeypress, null, `${variant.name} #${attr.id} no Enter-only onkeypress`);
                    assert.match(attr.onkeydown, /event\.key === 'Enter'/, `${variant.name} #${attr.id} Enter handler`);
                    assert.match(attr.onkeydown, /event\.key === ' '/, `${variant.name} #${attr.id} Space handler`);
                    assert.match(attr.onkeydown, /event\.preventDefault\(\)/, `${variant.name} #${attr.id} preventDefault`);
                    assert.match(attr.onkeydown, /!event\.repeat/, `${variant.name} #${attr.id} repeat guard`);
                    if (!attr.id.startsWith('MainMenuMy')) {
                        assert.equal(attr.role, 'tab', `${variant.name} #${attr.id} role=tab`);
                        assert.equal(attr.ariaSelected, 'false', `${variant.name} #${attr.id} aria-selected=false`);
                    } else if (variant.classic) {
                        assert.equal(attr.role, 'button', `${variant.name} #${attr.id} keeps role=button`);
                    } else {
                        assert.equal(attr.role, null, `${variant.name} #${attr.id} has no role`);
                    }
                }
                for (const event of result.events) {
                    assert.equal(event.defaultPrevented, true, `${variant.name} #${event.id} ${JSON.stringify(event.key)} preventDefault`);
                    assert.equal(event.dispatchResult, false, `${variant.name} #${event.id} ${JSON.stringify(event.key)} dispatch canceled`);
                    assert.deepEqual(event.once, [{ n: event.n, hasEvent: false }], `${variant.name} #${event.id} ${JSON.stringify(event.key)} activates once`);
                    assert.deepEqual(event.afterRepeat, [{ n: event.n, hasEvent: false }], `${variant.name} #${event.id} ${JSON.stringify(event.key)} repeat guarded`);
                }
                for (const mouseup of result.mouseups) {
                    assert.deepEqual(mouseup.calls, [{ n: mouseup.n, hasEvent: true }], `${variant.name} #${mouseup.id} mouseup preserved`);
                }
                assert.deepEqual(errors, [], `${variant.name} no page errors`);
            } finally {
                await page.close();
            }
        }
    } finally {
        await browser.close();
    }
});

test('View buttons activate once on Enter and Space in all four templates', async () => {
    const browser = await launch();
    try {
        const names = { 1: 'Columns', 2: 'List', 3: 'Desktops Fixed Width', 4: 'Map', 5: 'Desktops' };
        for (const variant of variants) {
            const source = sourceOf(variant);
            const tags = [1, 2, 3, 4, 5].map(id => {
                const match = source.match(new RegExp('<([a-zA-Z0-9]+)\\b[^>]*\\bid="?devViewButton' + id + '"?[^>]*>'));
                assert(match, `${variant.name} devViewButton${id} exists`);
                return match[0] + (match[1].toLowerCase() === 'span' ? '</span>' : '</div>');
            }).join('');
            const page = await browser.newPage();
            const errors = [];
            page.on('pageerror', error => errors.push(error.message));
            try {
                await page.setContent(`<!doctype html><html lang="en"><head><style>.viewSelector, [id^="devViewButton"]{display:inline-block;width:24px;height:24px}</style></head><body>${tags}</body></html>`);
                await page.addScriptTag({ content: `window.calls = []; function onDeviceViewChange(n) { window.calls.push(n); }` });
                await page.evaluate(() => { for (let i = 1; i <= 5; i++) document.getElementById('devViewButton' + i).style.display = ''; });
                for (const id of [1, 2, 3, 4, 5]) {
                    const button = page.locator('#devViewButton' + id);
                    assert.equal(await button.getAttribute('role'), 'button', `${variant.name} devViewButton${id} role`);
                    assert.equal(await button.getAttribute('tabindex'), '0', `${variant.name} devViewButton${id} tabindex`);
                    assert.equal(await button.getAttribute('aria-label'), names[id], `${variant.name} devViewButton${id} aria-label`);
                    assert.equal(await button.getAttribute('onkeypress'), null, `${variant.name} devViewButton${id} no onkeypress`);
                    const keydown = await button.getAttribute('onkeydown');
                    assert.match(keydown, /event\.key === 'Enter'/, `${variant.name} devViewButton${id} Enter handler`);
                    assert.match(keydown, /event\.key === ' '/, `${variant.name} devViewButton${id} Space handler`);
                    assert.match(keydown, /event\.preventDefault\(\)/, `${variant.name} devViewButton${id} preventDefault`);
                    assert.match(keydown, /!event\.repeat/, `${variant.name} devViewButton${id} repeat guard`);
                    for (const key of ['Enter', 'Space']) {
                        await page.evaluate(() => { window.calls = []; });
                        await button.focus();
                        await page.keyboard.press(key);
                        assert.deepEqual(await page.evaluate(() => window.calls), [id], `${variant.name} devViewButton${id} ${key} activates once`);
                    }
                    await page.evaluate(() => { window.calls = []; });
                    const repeat = await page.evaluate(id => {
                        const el = document.getElementById('devViewButton' + id);
                        el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', repeat: true, bubbles: true, cancelable: true }));
                        return window.calls.slice();
                    }, id);
                    assert.deepEqual(repeat, [], `${variant.name} devViewButton${id} held Enter guarded`);
                    await page.evaluate(() => { window.calls = []; });
                    await button.click();
                    assert.deepEqual(await page.evaluate(() => window.calls), [id], `${variant.name} devViewButton${id} mouse click`);
                }
                assert.deepEqual(errors, [], `${variant.name} no page errors`);
            } finally {
                await page.close();
            }
        }
    } finally {
        await browser.close();
    }
});

test('Create Account validation toggles .nt-field-invalid without inline colors in all four templates', async () => {
    const browser = await launch();
    try {
        for (const variant of variants) {
            const validate = jsFunction(sourceOf(variant), 'showCreateNewAccountDialogValidate', 'showCreateNewAccountDialogEx');
            const page = await browser.newPage();
            const errors = [];
            page.on('pageerror', error => errors.push(error.message));
            try {
                await page.setContent(`<!doctype html><html lang="en"><body>
                    <div><label><span id="p4hname" style="color:#7b241c">Username</span><input id="p4name" onchange="showCreateNewAccountDialogValidate()" onkeyup="showCreateNewAccountDialogValidate()"></label></div>
                    <div><label><span id="p4hemail" style="color:black">Email</span><input id="p4email" type="email" onchange="showCreateNewAccountDialogValidate()" onkeyup="showCreateNewAccountDialogValidate()"></label></div>
                    <div><label><span id="p4hp1" style="color:#7b241c">Password</span><input id="p4pass1" type="password" onchange="showCreateNewAccountDialogValidate()" onkeyup="showCreateNewAccountDialogValidate()"></label></div>
                    <div><label><span id="p4hp2" style="color:black">Confirm Password</span><input id="p4pass2" type="password" onchange="showCreateNewAccountDialogValidate()" onkeyup="showCreateNewAccountDialogValidate()"></label></div>
                    <label><input id="p4randomPassword" type="checkbox" onchange="showCreateNewAccountDialogValidate()"> Randomize the password.</label>
                    <button type="button" id="idx_dlgOkButton" disabled>OK</button>
                </body></html>`);
                await page.addScriptTag({ content: `
                    var features = 0, serverinfo = { emailcheck: false }, passRequirements = { min: 8 };
                    window.qsColorWrites = [];
                    function Q(id) { return document.getElementById(id); }
                    function QE(id, enabled) { var el = Q(id); if (el) el.disabled = !enabled; }
                    function QS(id) { return new Proxy({}, { set: function (target, prop, value) { if (prop === 'color') window.qsColorWrites.push([id, value]); target[prop] = value; return true; } }); }
                    function validateEmail(value) { return /^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(String(value)); }
                    function checkPasswordRequirements(value) { return String(value).length >= 8 && /\\d/.test(value) && /[A-Z]/.test(value); }
                    ${validate}
                    showCreateNewAccountDialogValidate();
                `});
                const read = () => page.evaluate(() => {
                    const ids = ['p4hname', 'p4hemail', 'p4hp1', 'p4hp2'];
                    return {
                        invalid: Object.fromEntries(ids.map(id => [id, document.getElementById(id).classList.contains('nt-field-invalid')])),
                        inlineColor: Object.fromEntries(ids.map(id => [id, document.getElementById(id).style.color])),
                        styleAttr: Object.fromEntries(ids.map(id => [id, document.getElementById(id).getAttribute('style') || ''])),
                        okDisabled: document.getElementById('idx_dlgOkButton').disabled,
                        qsColorWrites: window.qsColorWrites.slice()
                    };
                });
                const clean = (state, label) => {
                    assert.deepEqual(state.inlineColor, { p4hname: '', p4hemail: '', p4hp1: '', p4hp2: '' }, `${variant.name} ${label} no inline style.color`);
                    for (const [id, style] of Object.entries(state.styleAttr)) assert.equal(/color/i.test(style), false, `${variant.name} ${label} #${id} style has no color`);
                    assert.deepEqual(state.qsColorWrites, [], `${variant.name} ${label} no QS color writes`);
                };
                let state = await read();
                assert.deepEqual(state.invalid, { p4hname: true, p4hemail: true, p4hp1: true, p4hp2: true }, `${variant.name} empty form marks all invalid`);
                assert.equal(state.okDisabled, true, `${variant.name} empty form disables OK`);
                clean(state, 'initial');

                await page.locator('#p4name').pressSequentially('alice');
                state = await read();
                assert.equal(state.invalid.p4hname, false, `${variant.name} valid username clears invalid`);
                clean(state, 'valid username');

                await page.locator('#p4name').fill('');
                await page.locator('#p4name').pressSequentially('alice smith');
                state = await read();
                assert.equal(state.invalid.p4hname, true, `${variant.name} username with space is invalid`);
                clean(state, 'invalid username');

                await page.locator('#p4name').fill('');
                await page.locator('#p4name').pressSequentially('alice');
                await page.locator('#p4email').pressSequentially('alice@example.com');
                state = await read();
                assert.equal(state.invalid.p4hemail, false, `${variant.name} valid email clears invalid`);
                assert.equal(state.invalid.p4hp1, true, `${variant.name} empty password stays invalid`);
                clean(state, 'valid name and email');

                await page.locator('#p4email').fill('');
                await page.locator('#p4email').pressSequentially('not-an-email');
                state = await read();
                assert.equal(state.invalid.p4hemail, true, `${variant.name} invalid email marks field`);
                clean(state, 'invalid email');

                await page.locator('#p4email').fill('');
                await page.locator('#p4email').pressSequentially('alice@example.com');
                await page.locator('#p4pass1').pressSequentially('Secret123!');
                state = await read();
                assert.equal(state.invalid.p4hp1, true, `${variant.name} password without confirmation stays invalid`);
                assert.equal(state.okDisabled, true, `${variant.name} mismatched password disables OK`);
                await page.locator('#p4pass2').pressSequentially('Secret123!');
                state = await read();
                assert.equal(state.invalid.p4hp1, false, `${variant.name} valid password clears invalid`);
                assert.equal(state.invalid.p4hp2, false, `${variant.name} matching confirmation clears invalid`);
                assert.equal(state.okDisabled, false, `${variant.name} valid form enables OK`);
                clean(state, 'valid password');

                await page.locator('#p4pass2').fill('');
                await page.locator('#p4pass2').pressSequentially('Secret123?');
                state = await read();
                assert.equal(state.invalid.p4hp1, true, `${variant.name} mismatched confirmation marks password`);
                assert.equal(state.invalid.p4hp2, true, `${variant.name} mismatched confirmation marks confirmation`);
                assert.equal(state.okDisabled, true, `${variant.name} mismatch disables OK`);
                clean(state, 'mismatched password');

                await page.locator('#p4randomPassword').check();
                state = await read();
                assert.equal(state.invalid.p4hp1, false, `${variant.name} random password clears password invalid`);
                assert.equal(state.invalid.p4hp2, false, `${variant.name} random password clears confirmation invalid`);
                assert.equal(state.okDisabled, false, `${variant.name} random password enables OK`);
                clean(state, 'random password checked');

                await page.locator('#p4randomPassword').uncheck();
                state = await read();
                assert.equal(state.invalid.p4hp1, true, `${variant.name} unchecking random restores password invalid`);
                assert.equal(state.okDisabled, true, `${variant.name} unchecking random disables OK`);
                clean(state, 'random password unchecked');
                assert.deepEqual(errors, [], `${variant.name} no page errors`);
            } finally {
                await page.close();
            }
        }
    } finally {
        await browser.close();
    }
});

test('Generated Account and user-detail markup has no native .mi/.m99/.m4/.m2 in all four templates', async () => {
    const browser = await launch();
    const outputs = {};
    try {
        for (const variant of variants) {
            const source = sourceOf(variant);
            for (const pattern of [/class="mi(?:\s|")/g, /class=mi(?:\s|>)/g, /class="m99(?:\s|")/g, /class=m99(?:\s|>)/g, /class="m4(?:\s|")/g, /class=m4(?:\s|>)/g, /class="m2(?:\s|")/g, /class=m2(?:\s|>)/g, /class=m['"]/g]) {
                assert.equal((source.match(pattern) || []).length, 0, `${variant.name} no native ${pattern}`);
            }
            const page = await browser.newPage();
            const errors = [];
            page.on('pageerror', error => errors.push(error.message));
            try {
                // Account mesh cards (static mi -> fa-users).
                await page.setContent(`<!doctype html><html lang="en"><head><style>.fa-users,.fa-layer-group,.fa-user{display:inline-block;width:16px;height:16px}</style></head><body><div id="p2meshes"></div><div id="p2noMeshFound"></div></body></html>`);
                await page.addScriptTag({ content: `
                    var meshes = { 'mesh/d/alpha': { _id: 'mesh/d/alpha', name: 'Alpha Group' }, 'mesh/d/beta': { _id: 'mesh/d/beta', name: 'Beta Group' } };
                    var meshcount = 0;
                    window.meshCalls = [];
                    function nameSort(a, b) { return a.name < b.name ? -1 : a.name > b.name ? 1 : 0; }
                    function GetMeshRights(mesh) { return 0xFFFFFFFF; }
                    function devGrpMouseHover() {}
                    ${escapeScript}
                    function QH(id, html) { document.getElementById(id).innerHTML = html; }
                    function QV(id, visible) { var el = document.getElementById(id); if (el) el.style.display = visible ? '' : 'none'; }
                    function gotoMesh(id) { window.meshCalls.push(id); }
                    ${jsFunction(source, 'updateMeshes', 'updateLoginTokens')}
                    updateMeshes();
                `});
                const account = await page.evaluate(() => {
                    const root = document.getElementById('p2meshes');
                    const icons = Array.from(root.querySelectorAll('.fa-users'));
                    return {
                        html: root.innerHTML,
                        nativeIcons: root.querySelectorAll('.mi, .m99, .m4, .m2').length,
                        icons: icons.map(icon => ({ tag: icon.tagName, classes: Array.from(icon.classList), ariaHidden: icon.getAttribute('aria-hidden') }))
                    };
                });
                assert.equal(account.nativeIcons, 0, `${variant.name} updateMeshes native icons removed`);
                assert.equal(account.icons.length, 2, `${variant.name} updateMeshes FA icons`);
                for (const icon of account.icons) {
                    assert.equal(icon.tag, 'I', `${variant.name} account icon is i`);
                    assert.equal(icon.classes.includes('fa-users'), true, `${variant.name} account icon uses fa-users`);
                    assert.equal(icon.classes.includes('fa-solid'), true, `${variant.name} account icon uses fa-solid`);
                    assert.equal(icon.ariaHidden, 'true', `${variant.name} account icon aria-hidden`);
                }
                assert.equal(account.html.includes('Alpha Group') && account.html.includes('Beta Group'), true, `${variant.name} account names preserved`);
                await page.locator('#p2meshes .fa-users').first().click();
                assert.deepEqual(await page.evaluate(() => window.meshCalls), ['mesh/d/alpha'], `${variant.name} mesh card click preserved`);

                // User detail permissions (m99 -> fa-layer-group, m4 -> fa-users).
                await page.setContent(`<!doctype html><html lang="en"><body><div id="p30html2"></div></body></html>`);
                await page.addScriptTag({ content: `
                    var meshes = { 'mesh/d/m1': { _id: 'mesh/d/m1', name: 'Device Group One' } };
                    var usergroups = { 'ugrp/d/g1': { _id: 'ugrp/d/g1', name: 'User Group One', membershipType: null } };
                    var currentUser = { _id: 'user/d/alice', name: 'Alice', links: { 'mesh/d/m1': { rights: 1 }, 'ugrp/d/g1': { rights: 1 } } };
                    var userinfo = { _id: 'user/d/admin', name: 'Admin', siteadmin: 0xFFFFFFFF, links: {} };
                    window.navCalls = [];
                    ${escapeScript}
                    function encodeURIComponentEx(x) { return encodeURIComponent(x); }
                    function getOrderedList(list) { return list; }
                    function makeDeviceGroupRightsString(r) { return 'Rights ' + r; }
                    function makeUserDeviceRightsString(r) { return 'Rights ' + r; }
                    function GetNodeRights(node) { return 0; }
                    function getNodeFromId(id) { return null; }
                    function nameSort(a, b) { return 0; }
                    function QH(id, html) { document.getElementById(id).innerHTML = html; }
                    function gotoMesh(id) { window.navCalls.push(['mesh', decodeURIComponent(id)]); }
                    function gotoUserGroup(id) { window.navCalls.push(['ugroup', decodeURIComponent(id)]); }
                    function haltEvent(event) { if (event && event.preventDefault) event.preventDefault(); }
                    ${jsFunction(source, 'drawUserPermissions', 'p30removeDeviceSharing')}
                    drawUserPermissions();
                `});
                const detail = await page.evaluate(() => {
                    const root = document.getElementById('p30html2');
                    const layer = root.querySelector('.fa-layer-group');
                    const users = root.querySelector('.fa-users');
                    return {
                        html: root.innerHTML,
                        nativeIcons: root.querySelectorAll('.mi, .m99, .m4, .m2').length,
                        layer: layer ? { tag: layer.tagName, classes: Array.from(layer.classList), ariaHidden: layer.getAttribute('aria-hidden'), title: layer.getAttribute('title') } : null,
                        users: users ? { tag: users.tagName, classes: Array.from(users.classList), ariaHidden: users.getAttribute('aria-hidden'), title: users.getAttribute('title') } : null
                    };
                });
                assert.equal(detail.nativeIcons, 0, `${variant.name} user detail native icons removed`);
                assert.equal(detail.layer.tag, 'I', `${variant.name} device group icon is i`);
                assert.equal(detail.layer.classes.includes('fa-layer-group'), true, `${variant.name} device group icon class`);
                assert.equal(detail.layer.ariaHidden, 'true', `${variant.name} device group icon aria-hidden`);
                assert.equal(detail.users.tag, 'I', `${variant.name} user group icon is i`);
                assert.equal(detail.users.classes.includes('fa-users'), true, `${variant.name} user group icon class`);
                assert.equal(detail.users.ariaHidden, 'true', `${variant.name} user group icon aria-hidden`);
                await page.locator('#p30html2 a', { hasText: 'Device Group One' }).click();
                await page.locator('#p30html2 a', { hasText: 'User Group One' }).click();
                assert.deepEqual(await page.evaluate(() => window.navCalls), [['mesh', 'mesh/d/m1'], ['ugroup', 'ugrp/d/g1']], `${variant.name} user detail navigation preserved`);

                // Report format mesh/nodemesh inline click behavior.
                await page.setContent(`<!doctype html><html lang="en"><head><style>.fa-layer-group{display:inline-block;width:16px;height:16px}</style></head><body><div id="reportMesh"></div><div id="reportNodeMesh"></div></body></html>`);
                await page.addScriptTag({ content: `
                    var meshes = { 'mesh/d/m1': { _id: 'mesh/d/m1', name: 'Device Group One' } };
                    var nodes = { 'node/d/n1': { _id: 'node/d/n1', name: 'Node One', icon: '1' } };
                    window.reportCalls = [];
                    window.haltCalls = 0;
                    ${escapeScript}
                    function getNodeFromId(id) { return nodes[id] || null; }
                    function gotoMesh(id) { window.reportCalls.push(['mesh', id]); }
                    function gotoDevice(id) { window.reportCalls.push(['node', id]); }
                    function haltEvent(event) { window.haltCalls++; if (event && event.preventDefault) event.preventDefault(); }
                    ${jsFunction(source, 'renderReportFormat', 'renderReportFormatCSV')}
                    document.getElementById('reportMesh').innerHTML = renderReportFormat('mesh/d/m1', 'mesh');
                    document.getElementById('reportNodeMesh').innerHTML = renderReportFormat('node/d/n1/mesh/d/m1', 'nodemesh');
                `});
                const report = await page.evaluate(() => {
                    const root = document.getElementById('reportMesh');
                    const nodeRoot = document.getElementById('reportNodeMesh');
                    const icon = root.querySelector('.fa-layer-group');
                    return {
                        nativeIcons: root.querySelectorAll('.m99, .m4, .m2, .mi').length + nodeRoot.querySelectorAll('.m99, .m4, .m2, .mi').length,
                        icon: icon ? { tag: icon.tagName, classes: Array.from(icon.classList), ariaHidden: icon.getAttribute('aria-hidden'), onclick: icon.getAttribute('onclick') } : null,
                        meshText: root.textContent.trim(),
                        nodeText: nodeRoot.textContent.trim()
                    };
                });
                assert.equal(report.nativeIcons, 0, `${variant.name} report format native icons removed`);
                assert.equal(report.icon.tag, 'I', `${variant.name} report icon is i`);
                assert.equal(report.icon.classes.includes('fa-layer-group'), true, `${variant.name} report icon class`);
                assert.equal(report.icon.ariaHidden, 'true', `${variant.name} report icon aria-hidden`);
                assert.match(report.icon.onclick, /gotoMesh\(/, `${variant.name} report icon keeps gotoMesh`);
                assert.match(report.icon.onclick, /haltEvent\(event\)/, `${variant.name} report icon keeps haltEvent`);
                assert.equal(report.meshText, 'Device Group One', `${variant.name} report mesh text`);
                assert.equal(report.nodeText.includes('Node One') && report.nodeText.includes('Device Group One'), true, `${variant.name} report nodemesh text`);
                await page.locator('#reportMesh .fa-layer-group').click();
                await page.locator('#reportNodeMesh .fa-layer-group').click();
                assert.deepEqual(await page.evaluate(() => window.reportCalls), [['mesh', 'mesh/d/m1'], ['mesh', 'mesh/d/m1']], `${variant.name} report icon click preserved`);
                assert.ok(await page.evaluate(() => window.haltCalls) >= 2, `${variant.name} report icon haltEvent preserved`);

                // User-group list icon (m4 -> fa-users).
                await page.setContent(`<!doctype html><html lang="en"><head><style>.fa-users{display:inline-block;width:16px;height:16px}</style></head><body><div id="groupRow"></div></body></html>`);
                await page.addScriptTag({ content: `
                    var serverinfo = { crossDomain: null };
                    window.groupCalls = [];
                    ${escapeScript}
                    function encodeURIComponentEx(x) { return encodeURIComponent(x); }
                    function gotoUserGroup(id) { window.groupCalls.push(decodeURIComponent(id)); }
                    function p50updateInfo() {}
                    ${jsFunction(source, 'addUserGroupHtml', 'p50updateInfo')}
                    document.getElementById('groupRow').innerHTML = addUserGroupHtml({ _id: 'ugrp/d/g1', name: 'Group One', links: {} });
                `});
                const group = await page.evaluate(() => {
                    const root = document.getElementById('groupRow');
                    const icon = root.querySelector('.fa-users');
                    return {
                        html: root.innerHTML,
                        nativeIcons: root.querySelectorAll('.mi, .m99, .m4, .m2').length,
                        icon: icon ? { tag: icon.tagName, classes: Array.from(icon.classList), ariaHidden: icon.getAttribute('aria-hidden') } : null
                    };
                });
                assert.equal(group.nativeIcons, 0, `${variant.name} user group row native icons removed`);
                assert.equal(group.icon.tag, 'I', `${variant.name} user group row icon is i`);
                assert.equal(group.icon.classes.includes('fa-users'), true, `${variant.name} user group row icon class`);
                assert.equal(group.icon.ariaHidden, 'true', `${variant.name} user group row icon aria-hidden`);
                await page.locator('#groupRow .fa-users').click();
                assert.deepEqual(await page.evaluate(() => window.groupCalls), ['ugrp/d/g1'], `${variant.name} user group row click preserved`);

                outputs[variant.name] = { account: account.html, detail: detail.html, report: report.meshText + '|' + report.nodeText, group: group.html };
                assert.deepEqual(errors, [], `${variant.name} no page errors`);
            } finally {
                await page.close();
            }
        }
        for (const [normalName, minName] of [['default3', 'default3-min'], ['default', 'default-min']]) {
            assert.deepEqual(outputs[minName], outputs[normalName], `${normalName} generated markup parity`);
        }
    } finally {
        await browser.close();
    }
});

test('Classic event lists generate Font Awesome event icons instead of .m2/.m4', async () => {
    const browser = await launch();
    const outputs = {};
    try {
        for (const variant of classicVariants) {
            const source = sourceOf(variant);
            const page = await browser.newPage();
            const errors = [];
            page.on('pageerror', error => errors.push(error.message));
            try {
                await page.setContent(`<!doctype html><html lang="en"><body><div id="p3events"></div><div id="p16events"></div></body></html>`);
                await page.addScriptTag({ content: `
                    var events = [
                        { h: 1, time: Date.now(), msg: 'user event', etype: 'user' },
                        { h: 2, time: Date.now(), msg: 'group event', etype: 'ugrp' },
                        { h: 3, time: Date.now(), msg: 'relay event', etype: 'relay' }
                    ];
                    var currentDeviceEvents = [{ h: 1, time: Date.now(), msg: 'user device event', etype: 'user' }];
                    var eventsMessageId = {}, eventsShortMessageId = {};
                    function printDate() { return 'date'; }
                    function printTime() { return 'time'; }
                    function printFlexDateTime() { return 'datetime'; }
                    function eventMouseHover() {}
                    ${escapeScript}
                    function QH(id, html) { document.getElementById(id).innerHTML = html; }
                    function getNodeFromId() { return null; }
                    ${jsFunction(source, 'eventsUpdate', 'refreshEvents')}
                    ${jsFunction(source, 'deviceEventsUpdate', 'refreshDeviceEvents')}
                    eventsUpdate();
                    deviceEventsUpdate();
                `});
                const state = await page.evaluate(() => ({
                    p3: document.getElementById('p3events').innerHTML,
                    p16: document.getElementById('p16events').innerHTML,
                    nativeIcons: document.querySelectorAll('#p3events .mi, #p3events .m99, #p3events .m4, #p3events .m2, #p16events .mi, #p16events .m99, #p16events .m4, #p16events .m2').length
                }));
                assert.equal(state.nativeIcons, 0, `${variant.name} events have no native icon elements`);
                assert.match(state.p3, /fa-solid fa-users/, `${variant.name} group event uses fa-users`);
                assert.match(state.p3, /fa-solid fa-user/, `${variant.name} user event uses fa-user`);
                assert.match(state.p3, /fa-solid fa-arrow-right-arrow-left/, `${variant.name} relay event uses FA icon`);
                assert.match(state.p3, /aria-hidden="true"/, `${variant.name} event icons aria-hidden`);
                assert.match(state.p16, /fa-solid fa-user/, `${variant.name} device event uses fa-user`);
                outputs[variant.name] = state;
                assert.deepEqual(errors, [], `${variant.name} event fixture no page errors`);
            } finally {
                await page.close();
            }
        }
        assert.deepEqual(outputs['default-min'], outputs.default, 'classic event markup parity');
    } finally {
        await browser.close();
    }
});

test('#p10deviceStar is keyboard accessible and calls showDeviceSessions once on Enter/Space in all four templates', async () => {
    const browser = await launch();
    try {
        for (const variant of variants) {
            const source = sourceOf(variant);
            const match = source.match(/<([a-zA-Z0-9]+)\b[^>]*\bid="?p10deviceStar"?[^>]*>/);
            assert(match, `${variant.name} p10deviceStar exists`);
            const tag = match[0];
            const markup = tag + (match[1].toLowerCase() === 'i' ? '</i>' : '');
            const page = await browser.newPage();
            const errors = [];
            page.on('pageerror', error => errors.push(error.message));
            try {
                await page.setContent(`<!doctype html><html lang="en"><body>${markup}</body></html>`);
                await page.addScriptTag({ content: `window.calls = []; function showDeviceSessions(a, b, event) { window.calls.push([a, b, event && event.type]); }` });
                const star = page.locator('#p10deviceStar');
                assert.equal(await star.getAttribute('role'), 'button', `${variant.name} star role`);
                assert.equal(await star.getAttribute('tabindex'), '0', `${variant.name} star tabindex`);
                const label = await star.getAttribute('aria-label');
                assert(label && label.length > 0, `${variant.name} star aria-label`);
                const keydown = await star.getAttribute('onkeydown');
                assert.match(keydown, /event\.key === 'Enter'/, `${variant.name} star Enter handler`);
                assert.match(keydown, /event\.key === ' '/, `${variant.name} star Space handler`);
                assert.match(keydown, /!event\.repeat/, `${variant.name} star repeat guard`);
                assert.match(keydown, /event\.preventDefault\(\)/, `${variant.name} star preventDefault`);
                assert.match(keydown, /showDeviceSessions\(null,\s*null,\s*event\)/, `${variant.name} star calls showDeviceSessions`);
                for (const key of ['Enter', ' ']) {
                    await page.evaluate(() => { window.calls = []; });
                    const result = await page.evaluate(key => {
                        const el = document.getElementById('p10deviceStar');
                        const ev = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
                        const dispatch = el.dispatchEvent(ev);
                        const once = window.calls.slice();
                        el.dispatchEvent(new KeyboardEvent('keydown', { key, repeat: true, bubbles: true, cancelable: true }));
                        return { dispatch, defaultPrevented: ev.defaultPrevented, once, afterRepeat: window.calls.slice() };
                    }, key);
                    assert.equal(result.defaultPrevented, true, `${variant.name} star ${JSON.stringify(key)} preventDefault`);
                    assert.equal(result.dispatch, false, `${variant.name} star ${JSON.stringify(key)} dispatch canceled`);
                    assert.deepEqual(result.once, [[null, null, 'keydown']], `${variant.name} star ${JSON.stringify(key)} activates once`);
                    assert.deepEqual(result.afterRepeat, [[null, null, 'keydown']], `${variant.name} star ${JSON.stringify(key)} repeat guarded`);
                }
                if (!variant.classic) {
                    await page.evaluate(() => { window.calls = []; document.getElementById('p10deviceStar').click(); });
                    assert.deepEqual(await page.evaluate(() => window.calls), [[null, null, 'click']], `${variant.name} star click preserved`);
                }
                assert.deepEqual(errors, [], `${variant.name} no page errors`);
            } finally {
                await page.close();
            }
        }
    } finally {
        await browser.close();
    }
});

test('p6 and p20 use nt-server-icon Font Awesome hooks and no native mesh images in all four templates', async () => {
    const browser = await launch();
    try {
        for (const variant of variants) {
            const source = sourceOf(variant);
            assert.equal(source.includes('MainMeshImage'), false, `${variant.name} no MainMeshImage`);
            assert.equal(source.includes('serverpic.ashx'), false, `${variant.name} no serverpic.ashx`);
            assert.equal(source.includes('mesh-256'), false, `${variant.name} no mesh-256`);
            assert.equal((source.match(/class="nt-server-icon/g) || []).length, 2, `${variant.name} two nt-server-icon hooks`);
            assert.ok(source.includes('<i class="fa-solid fa-server"></i>'), `${variant.name} fa-server icon`);
            assert.ok(source.includes('<i class="fa-solid fa-layer-group"></i>'), `${variant.name} fa-layer-group icon`);

            const markup = extractPanel(source, 'p6', 'p10') + extractPanel(source, 'p20', 'p21');
            const page = await browser.newPage();
            try {
                await routeFixture(page);
                await page.setContent(`<!doctype html><html lang="en"><head><base href="http://fixture.invalid/"></head><body>${markup}</body></html>`);
                const state = await page.evaluate(() => {
                    const p6 = document.querySelector('#p6 .nt-server-icon');
                    const p20 = document.querySelector('#p20 .nt-server-icon');
                    const read = el => el ? { tag: el.tagName, classes: Array.from(el.classList), ariaHidden: el.getAttribute('aria-hidden'), fa: el.querySelector('i') && el.querySelector('i').className } : null;
                    return {
                        p6: read(p6),
                        p20: read(p20),
                        p6Count: document.querySelectorAll('#p6 .nt-server-icon').length,
                        p20Count: document.querySelectorAll('#p20 .nt-server-icon').length,
                        mainMeshIds: document.querySelectorAll('#MainMeshImage').length,
                        serverPics: document.querySelectorAll('img[src*="serverpic.ashx"]').length,
                        meshImages: document.querySelectorAll('img[src*="mesh-256"]').length
                    };
                });
                assert.equal(state.p6Count, 1, `${variant.name} p6 icon count`);
                assert.equal(state.p20Count, 1, `${variant.name} p20 icon count`);
                assert.equal(state.p6.tag, 'SPAN', `${variant.name} p6 icon tag`);
                assert.equal(state.p6.classes.includes('nt-server-icon'), true, `${variant.name} p6 hook class`);
                assert.equal(state.p6.ariaHidden, 'true', `${variant.name} p6 aria-hidden`);
                assert.equal(state.p6.fa, 'fa-solid fa-server', `${variant.name} p6 fa class`);
                assert.equal(state.p20.tag, 'SPAN', `${variant.name} p20 icon tag`);
                assert.equal(state.p20.classes.includes('nt-server-icon'), true, `${variant.name} p20 hook class`);
                assert.equal(state.p20.ariaHidden, 'true', `${variant.name} p20 aria-hidden`);
                assert.equal(state.p20.fa, 'fa-solid fa-layer-group', `${variant.name} p20 fa class`);
                assert.equal(state.mainMeshIds, 0, `${variant.name} no rendered MainMeshImage`);
                assert.equal(state.serverPics, 0, `${variant.name} no rendered serverpic image`);
                assert.equal(state.meshImages, 0, `${variant.name} no rendered mesh-256 image`);
            } finally {
                await page.close();
            }
        }
    } finally {
        await browser.close();
    }
});

test('Classic and default3 revision counters are initialized, incremented and classic go() syncs aria-selected', async () => {
    const browser = await launch();
    try {
        for (const variant of variants) {
            const source = sourceOf(variant);
            assert.match(source, /(?:var\s+|,)ntModalRevision\s*=\s*0/, `${variant.name} ntModalRevision initialized`);
            assert.match(source, /(?:var\s+ntNavigationRevision|,ntNavigationRevision)\s*=\s*0/, `${variant.name} ntNavigationRevision initialized`);
            assert.match(source, /ntModalRevision\s*\+\+/, `${variant.name} ntModalRevision incremented`);
            assert.match(source, /ntNavigationRevision\s*\+\+/, `${variant.name} ntNavigationRevision incremented`);
            if (variant.classic) {
                assert.match(source, /ntModalRevision\+\+[^;]*;/, `${variant.name} classic modal revision increment`);
                assert.match(source, /ntNavigationRevision\+\+[^;]*;/, `${variant.name} classic navigation revision increment`);
            }
        }

        for (const variant of classicVariants) {
            const source = sourceOf(variant);
            const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
            const errors = [];
            page.on('pageerror', error => errors.push(error.message));
            try {
                await page.setContent(`<!doctype html><html lang="en"><body>${extractTopbar(source)}<div id="column_l"></div></body></html>`);
                await page.addScriptTag({ content: `
                    var features = 0x08000000, features2 = 0, features3 = 0, xxdialogMode = 0, xxcurrentView = -1;
                    var ntModalRevision = 0, ntNavigationRevision = 0, autoPreviewGeneration = 0;
                    var fullscreen = false, webPageStackMenu = false, webPageFullScreen = true;
                    var currentNode = { _id: 'node/domain/test', name: 'Test Device', meshid: 'mesh/domain/group' };
                    var currentMesh = { _id: 'mesh/domain/group' };
                    var currentUser = { _id: 'user/domain/alice' };
                    var currentUserGroup = { _id: 'ugrp/domain/team' };
                    var meshes = { 'mesh/domain/group': { name: 'Group' } };
                    var desktop = null, goBackStack = [], args = { hide: 0 }, urlargs = {};
                    var serverTimelineStats = {}, installedAppsData = { desktop: [{ name: 'App' }], store: [] };
                    var pluginHandler = { callHook: function () {} }, xtermfit = null, Notification = null;
                    var userinfo = { siteadmin: 0xFFFFFFFF, _id: 'user/domain/admin' };
                    var serverinfo = { crossDomain: false };
                    var p52recordings = null;
                    function count2factoraAuths() { return 0; }
                    function invalidateNativePreviews() {}
                    function setModalContent() {}
                    function showModal() {}
                    function setSessionActivity() {}
                    function Q(id) { return document.getElementById(id); }
                    function QV(id, v) { var el = document.getElementById(id); if (el) el.style.display = v ? '' : 'none'; }
                    function QC(id) { var el = document.getElementById(id); return { add: function (c) { if (el) el.classList.add(c); }, remove: function (c) { if (el) el.classList.remove(c); } }; }
                    function QS(id) { var el = document.getElementById(id); return el ? el.style : {}; }
                    function QH(id, v) {}
                    function deskToggleFull() {}
                    function deskAdjust() {}
                    function deskRecordSession() {}
                    function mainUpdate() {}
                    function setupConsole() {}
                    function refreshServerTimelineStats() {}
                    function refreshPluginLatest() {}
                    function p21updateMesh() {}
                    function refreshRecodings() {}
                    function updateRecordings() {}
                    function loadInstalledApps() {}
                    function loadAmtCommander() {}
                    function deviceDetailsStatsClear() {}
                    function safeNewWindow() {}
                    ${extractGo(source)}
                    window.__fixture = {
                        go: function (view) { go(view); },
                        state: function () {
                            var tabs = Array.from(document.querySelectorAll('#topbar td[role="tab"]'));
                            return {
                                revision: ntNavigationRevision,
                                selected: tabs.filter(function (t) { return t.getAttribute('aria-selected') === 'true'; }).map(function (t) { return t.id; }),
                                active: tabs.filter(function (t) { return t.classList.contains('style3sel'); }).map(function (t) { return t.id; }),
                                mismatched: tabs.filter(function (t) { return (t.getAttribute('aria-selected') === 'true') !== t.classList.contains('style3sel'); }).map(function (t) { return t.id; }),
                                roles: tabs.length,
                                aria: Object.fromEntries(tabs.map(function (t) { return [t.id, t.getAttribute('aria-selected')]; }))
                            };
                        }
                    };
                ` });
                let state = await page.evaluate(() => window.__fixture.state());
                assert.equal(state.roles, 24, `${variant.name} 24 submenu tabs`);
                for (const id of Object.values(panels)) assert.equal(state.aria[id], 'false', `${variant.name} #${id} initial aria-selected=false`);
                await page.evaluate(() => window.__fixture.go(10));
                state = await page.evaluate(() => window.__fixture.state());
                assert.equal(state.revision, 1, `${variant.name} go increments ntNavigationRevision`);
                assert.deepEqual(state.selected, ['MainDev'], `${variant.name} go(10) selects MainDev`);
                assert.deepEqual(state.active, ['MainDev'], `${variant.name} go(10) active MainDev`);
                assert.deepEqual(state.mismatched, [], `${variant.name} go(10) aria matches class`);
                await page.evaluate(() => window.__fixture.go(10));
                state = await page.evaluate(() => window.__fixture.state());
                assert.equal(state.revision, 1, `${variant.name} same view does not increment revision`);
                await page.evaluate(() => window.__fixture.go(6));
                state = await page.evaluate(() => window.__fixture.state());
                assert.equal(state.revision, 2, `${variant.name} go(6) increments revision`);
                assert.deepEqual(state.selected, ['ServerGeneral'], `${variant.name} go(6) selects ServerGeneral`);
                assert.deepEqual(state.active, ['ServerGeneral'], `${variant.name} go(6) active ServerGeneral`);
                assert.equal(state.aria.MainDev, 'false', `${variant.name} previous tab aria-selected cleared`);
                await page.evaluate(() => window.__fixture.go(1));
                state = await page.evaluate(() => window.__fixture.state());
                assert.equal(state.revision, 3, `${variant.name} go(1) increments revision`);
                assert.deepEqual(state.selected, [], `${variant.name} go(1) clears tab selection`);
                assert.deepEqual(state.mismatched, [], `${variant.name} go(1) aria matches class`);
            } finally {
                await page.close();
            }

            // Classic setDialogMode modal revision increments on open and close.
            const dialogPage = await browser.newPage();
            const dialogErrors = [];
            dialogPage.on('pageerror', error => dialogErrors.push(error.message));
            try {
                const ids = ['uiMenu', 'idx_dlgOkButton', 'idx_dlgCancelButton', 'id_dialogclose', 'idx_dlgDeleteButton', 'idx_dlgButtonBar', 'idx_dlgMoreButtons', 'id_dialogtitle', 'id_dialogOptions', 'id_dialogMessage', 'dialogBody'];
                for (let i = 1; i < 24; i++) ids.push('dialog' + i);
                ids.push('dialog');
                await dialogPage.setContent('<!doctype html><html lang="en"><body>' + ids.map(id => `<div id="${id}"></div>`).join('') + '</body></html>');
                await dialogPage.addScriptTag({ content: `
                    var xxdialogMode, xxdialogFunc, xxdialogButtons, xxdialogTag;
                    var ntModalRevision = 0;
                    function setSessionActivity() {}
                    function Q(id) { return document.getElementById(id); }
                    function QV(id, v) { var el = Q(id); if (el) el.style.display = v ? '' : 'none'; }
                    function QE(id, v) { var el = Q(id); if (el) el.disabled = !v; }
                    function QS(id) { var el = Q(id); return el ? el.style : {}; }
                    function QH(id, v) { var el = Q(id); if (el) el.innerHTML = v; }
                    function MoreToggle() {}
                    ${jsFunction(source, 'setDialogMode', 'dialogclose')}
                    ${jsFunction(source, 'dialogclose', 'center')}
                    window.openDialog = function () { setDialogMode(2, 'Title', 3); return ntModalRevision; };
                    window.closeDialog = function () { dialogclose(0); return ntModalRevision; };
                    window.plainClose = function () { setDialogMode(); return ntModalRevision; };
                ` });
                assert.equal(await dialogPage.evaluate(() => window.openDialog()), 1, `${variant.name} setDialogMode increments on open`);
                assert.equal(await dialogPage.evaluate(() => window.closeDialog()), 2, `${variant.name} dialogclose increments on close`);
                assert.equal(await dialogPage.evaluate(() => window.openDialog()), 3, `${variant.name} setDialogMode increments on reopen`);
                assert.equal(await dialogPage.evaluate(() => window.plainClose()), 4, `${variant.name} setDialogMode() increments on close`);
                assert.deepEqual(dialogErrors, [], `${variant.name} dialog no page errors`);
            } finally {
                await dialogPage.close();
            }
            assert.deepEqual(errors, [], `${variant.name} go fixture no page errors`);
        }
    } finally {
        await browser.close();
    }
});
