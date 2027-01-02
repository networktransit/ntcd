'use strict';
// Real Chrome tests for the all-pages audit template fixes: Create Account
// validation classes, native MeshCentral icon replacement and server/mesh
// icon replacement in both default3 admin templates.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const root = path.resolve(__dirname, '..');
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const variants = [
    { name: 'default3', file: path.join(root, 'modules/meshcentral/views/default3.handlebars') },
    { name: 'default3-min', file: path.join(root, 'modules/meshcentral/views/default3-min.handlebars') }
];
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

function panelMarkup(source, id, nextId) {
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

test('Template sources contain Connect validation, icon and server/mesh hooks in both variants', () => {
    for (const variant of variants) {
        const source = sourceOf(variant);
        for (const legacy of ["QS('p4hname').color", "QS('p4hemail').color", "QS('p4hp1').color", "QS('p4hp2').color"]) {
            assert.equal(source.includes(legacy), false, `${variant.name} no inline ${legacy}`);
        }
        assert.match(source, /nt-field-invalid/, `${variant.name} toggles nt-field-invalid`);

        const nativeIcons = [
            /class="mi(?:\s|")/g, /class=mi(?:\s|>)/g,
            /class="m99(?:\s|")/g, /class=m99(?:\s|>)/g,
            /class="m4(?:\s|")/g, /class=m4(?:\s|>)/g,
            /class="m2(?:\s|")/g, /class=m2(?:\s|>)/g,
            /class=m['"]/g
        ];
        for (const pattern of nativeIcons) {
            assert.equal((source.match(pattern) || []).length, 0, `${variant.name} no native ${pattern}`);
        }
        assert.equal(source.includes('MainMeshImage'), false, `${variant.name} no MainMeshImage`);
        assert.equal(source.includes('serverpic.ashx'), false, `${variant.name} no serverpic.ashx`);
        assert.equal(source.includes('mesh-256'), false, `${variant.name} no native mesh picture`);
        assert.equal((source.match(/class="nt-server-icon/g) || []).length, 2, `${variant.name} two nt-server-icon hooks`);
        assert.ok(source.includes('<i class="fa-solid fa-server"></i>'), `${variant.name} server icon`);
        assert.ok(source.includes('<i class="fa-solid fa-layer-group"></i>'), `${variant.name} mesh icon`);
        assert.ok(source.includes('fa-solid fa-users fa-fw me-1'), `${variant.name} user icon replacement`);
        assert.ok(source.includes('fa-solid fa-layer-group fa-fw'), `${variant.name} layer-group icon replacement`);
    }
});

test('Create Account validation toggles .nt-field-invalid without inline style.color when typing in Chrome', async () => {
    const browser = await launch();
    const results = {};
    try {
        for (const variant of variants) {
            const source = sourceOf(variant);
            const validate = jsFunction(source, 'showCreateNewAccountDialogValidate', 'showCreateNewAccountDialogEx');
            const page = await browser.newPage();
            const errors = [];
            page.on('pageerror', error => errors.push(error.message));
            try {
                await page.setContent(`<!doctype html><html lang="en"><body>
                    <div>
                        <label><span id="p4hname" style="color:#7b241c">Username</span>
                            <input id="p4name" onchange="showCreateNewAccountDialogValidate()" onkeyup="showCreateNewAccountDialogValidate()"></label>
                    </div>
                    <div>
                        <label><span id="p4hemail" style="color:black">Email</span>
                            <input id="p4email" type="email" onchange="showCreateNewAccountDialogValidate()" onkeyup="showCreateNewAccountDialogValidate()"></label>
                    </div>
                    <div>
                        <label><span id="p4hp1" style="color:#7b241c">Password</span>
                            <input id="p4pass1" type="password" onchange="showCreateNewAccountDialogValidate()" onkeyup="showCreateNewAccountDialogValidate()"></label>
                    </div>
                    <div>
                        <label><span id="p4hp2" style="color:black">Confirm Password</span>
                            <input id="p4pass2" type="password" onchange="showCreateNewAccountDialogValidate()" onkeyup="showCreateNewAccountDialogValidate()"></label>
                    </div>
                    <label><input id="p4randomPassword" type="checkbox" onchange="showCreateNewAccountDialogValidate()"> Randomize the password.</label>
                    <button type="button" id="idx_dlgOkButton" disabled>OK</button>
                </body></html>`);
                await page.addScriptTag({ content: `
                    var features = 0, serverinfo = { emailcheck: false }, passRequirements = { min: 8 };
                    window.qsColorWrites = [];
                    function Q(id) { return document.getElementById(id); }
                    function QE(id, enabled) { var el = Q(id); if (el) el.disabled = !enabled; }
                    function QS(id) {
                        return new Proxy({}, {
                            set: function (target, prop, value) {
                                if (prop === 'color') window.qsColorWrites.push([id, value]);
                                target[prop] = value;
                                return true;
                            }
                        });
                    }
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
                    for (const [id, style] of Object.entries(state.styleAttr)) {
                        assert.equal(/color/i.test(style), false, `${variant.name} ${label} #${id} style has no color`);
                    }
                    assert.deepEqual(state.qsColorWrites, [], `${variant.name} ${label} no QS color writes`);
                };

                let state = await read();
                assert.deepEqual(state.invalid, { p4hname: true, p4hemail: true, p4hp1: true, p4hp2: true }, `${variant.name} empty form marks all fields invalid`);
                assert.equal(state.okDisabled, true, `${variant.name} empty form disables OK`);
                clean(state, 'initial');

                await page.locator('#p4name').pressSequentially('alice');
                state = await read();
                assert.equal(state.invalid.p4hname, false, `${variant.name} valid username clears invalid`);
                assert.equal(state.invalid.p4hemail, true, `${variant.name} empty email stays invalid`);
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
                assert.equal(state.invalid.p4hname, false, `${variant.name} username valid again`);
                assert.equal(state.invalid.p4hemail, false, `${variant.name} valid email clears invalid`);
                assert.equal(state.invalid.p4hp1, true, `${variant.name} empty password stays invalid`);
                assert.equal(state.invalid.p4hp2, true, `${variant.name} empty confirmation stays invalid`);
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

                results[variant.name] = { invalid: state.invalid, okDisabled: state.okDisabled, errors };
                assert.deepEqual(errors, [], `${variant.name} no page errors`);
            } finally {
                await page.close();
            }
        }
        assert.deepEqual(results['default3-min'], results.default3, 'default3-min validation behavior parity');
    } finally {
        await browser.close();
    }
});

test('Generated Account and user-detail markup uses Font Awesome instead of .mi/.m99/.m4/.m2 and keeps click behavior', async () => {
    const browser = await launch();
    const outputs = {};
    try {
        for (const variant of variants) {
            const source = sourceOf(variant);
            const page = await browser.newPage();
            const errors = [];
            page.on('pageerror', error => errors.push(error.message));
            try {
                // Account mesh cards (static .mi replacement).
                await page.setContent(`<!doctype html><html lang="en"><body><div id="p2meshes"></div><div id="p2noMeshFound"></div></body></html>`);
                await page.addScriptTag({ content: `
                    var meshes = {
                        'mesh/d/alpha': { _id: 'mesh/d/alpha', name: 'Alpha Group' },
                        'mesh/d/beta': { _id: 'mesh/d/beta', name: 'Beta Group' }
                    };
                    var meshcount = 0;
                    window.meshCalls = [];
                    function nameSort(a, b) { return a.name < b.name ? -1 : a.name > b.name ? 1 : 0; }
                    function GetMeshRights(mesh) { return 0xFFFFFFFF; }
                    ${escapeScript}
                    function QH(id, html) { document.getElementById(id).innerHTML = html; }
                    function QV(id, visible) { var el = document.getElementById(id); if (el) el.style.display = visible ? '' : 'none'; }
                    function gotoMesh(id) { window.meshCalls.push(id); }
                    ${jsFunction(source, 'updateMeshes', 'updateLoginTokens')}
                    updateMeshes();
                `});
                const accountState = await page.evaluate(() => {
                    const root = document.getElementById('p2meshes');
                    const icons = Array.from(root.querySelectorAll('.fa-users'));
                    return {
                        html: root.innerHTML,
                        nativeIcons: root.querySelectorAll('.mi, .m99, .m4, .m2').length,
                        icons: icons.map(icon => ({ tag: icon.tagName, classes: Array.from(icon.classList), ariaHidden: icon.getAttribute('aria-hidden') })),
                        iconCount: icons.length
                    };
                });
                assert.equal(accountState.nativeIcons, 0, `${variant.name} updateMeshes has no native icons`);
                assert.equal(accountState.iconCount, 2, `${variant.name} updateMeshes renders two FA icons`);
                for (const icon of accountState.icons) {
                    assert.equal(icon.tag, 'I', `${variant.name} account icon is <i>`);
                    assert.deepEqual(icon.classes, ['fa-solid', 'fa-users', 'fa-fw', 'me-1'], `${variant.name} account icon classes`);
                    assert.equal(icon.ariaHidden, 'true', `${variant.name} account icon aria-hidden`);
                }
                assert.equal(accountState.html.includes('Alpha Group') && accountState.html.includes('Beta Group'), true, `${variant.name} mesh names preserved`);
                await page.locator('#p2meshes .card').first().click();
                assert.deepEqual(await page.evaluate(() => window.meshCalls), ['mesh/d/alpha'], `${variant.name} mesh card inline click preserved`);

                // User detail permissions (Device Group .m99 and User Group .m4 replacements).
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
                const userDetailState = await page.evaluate(() => {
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
                assert.equal(userDetailState.nativeIcons, 0, `${variant.name} user detail has no native icons`);
                assert.equal(userDetailState.layer.tag, 'I', `${variant.name} device group icon is <i>`);
                assert.deepEqual(userDetailState.layer.classes, ['fa-solid', 'fa-layer-group', 'fa-fw', 'me-1', 'float-start'], `${variant.name} device group icon classes`);
                assert.equal(userDetailState.layer.ariaHidden, 'true', `${variant.name} device group icon aria-hidden`);
                assert.equal(userDetailState.layer.title, 'Device Group', `${variant.name} device group title preserved`);
                assert.equal(userDetailState.users.tag, 'I', `${variant.name} user group icon is <i>`);
                assert.deepEqual(userDetailState.users.classes, ['fa-solid', 'fa-users', 'fa-fw', 'me-1', 'float-start'], `${variant.name} user group icon classes`);
                assert.equal(userDetailState.users.ariaHidden, 'true', `${variant.name} user group icon aria-hidden`);
                assert.equal(userDetailState.users.title, 'User Group', `${variant.name} user group title preserved`);
                assert.equal(userDetailState.html.includes('Device Group One') && userDetailState.html.includes('User Group One'), true, `${variant.name} user detail names preserved`);

                await page.locator('#p30html2 a', { hasText: 'Device Group One' }).click();
                await page.locator('#p30html2 a', { hasText: 'User Group One' }).click();
                assert.deepEqual(await page.evaluate(() => window.navCalls), [['mesh', 'mesh/d/m1'], ['ugroup', 'ugrp/d/g1']], `${variant.name} user detail navigation handlers preserved`);

                // Report format mesh/nodemesh values (inline click handlers on the replaced .m99 element).
                await page.setContent(`<!doctype html><html lang="en"><head><style>i{display:inline-block;min-width:16px;min-height:16px}</style></head><body><div id="reportMesh"></div><div id="reportNodeMesh"></div></body></html>`);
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
                const reportState = await page.evaluate(() => {
                    const meshRoot = document.getElementById('reportMesh');
                    const nodeRoot = document.getElementById('reportNodeMesh');
                    const read = root => {
                        const icon = root.querySelector('.fa-layer-group');
                        return icon ? { tag: icon.tagName, classes: Array.from(icon.classList), ariaHidden: icon.getAttribute('aria-hidden'), onclick: icon.getAttribute('onclick') } : null;
                    };
                    return {
                        meshNative: meshRoot.querySelectorAll('.m99, .m4, .m2, .mi').length,
                        nodeNative: nodeRoot.querySelectorAll('.m99, .m4, .m2, .mi').length,
                        meshIcon: read(meshRoot),
                        nodeIcon: read(nodeRoot),
                        meshText: meshRoot.textContent.trim(),
                        nodeText: nodeRoot.textContent.trim()
                    };
                });
                assert.equal(reportState.meshNative, 0, `${variant.name} mesh report row has no .m99`);
                assert.equal(reportState.nodeNative, 0, `${variant.name} nodemesh report row has no .m99`);
                for (const icon of [reportState.meshIcon, reportState.nodeIcon]) {
                    assert.equal(icon.tag, 'I', `${variant.name} report icon is <i>`);
                    assert.deepEqual(icon.classes, ['fa-solid', 'fa-layer-group', 'fa-fw'], `${variant.name} report icon classes`);
                    assert.equal(icon.ariaHidden, 'true', `${variant.name} report icon aria-hidden`);
                    assert.match(icon.onclick, /gotoMesh\(/, `${variant.name} report icon keeps gotoMesh onclick`);
                    assert.match(icon.onclick, /haltEvent\(event\)/, `${variant.name} report icon keeps haltEvent onclick`);
                }
                assert.equal(reportState.meshText, 'Device Group One', `${variant.name} mesh report text preserved`);
                assert.equal(reportState.nodeText.includes('Node One') && reportState.nodeText.includes('Device Group One'), true, `${variant.name} nodemesh report text preserved`);
                await page.locator('#reportMesh .fa-layer-group').click();
                await page.locator('#reportNodeMesh .fa-layer-group').click();
                assert.deepEqual(await page.evaluate(() => window.reportCalls), [['mesh', 'mesh/d/m1'], ['mesh', 'mesh/d/m1']], `${variant.name} report icon click handlers preserved`);
                assert.ok(await page.evaluate(() => window.haltCalls) >= 2, `${variant.name} report icon haltEvent preserved`);

                outputs[variant.name] = { account: accountState.html, detail: userDetailState.html };
                assert.deepEqual(errors, [], `${variant.name} no page errors`);
            } finally {
                await page.close();
            }
        }
        assert.deepEqual(outputs['default3-min'], outputs.default3, 'default3-min generated icon markup parity');
    } finally {
        await browser.close();
    }
});

test('p6 server and p20 mesh panels use nt-server-icon Font Awesome hooks with no native images', async () => {
    const browser = await launch();
    const descriptors = {};
    try {
        for (const variant of variants) {
            const source = sourceOf(variant);
            const markup = panelMarkup(source, 'p6', 'p10') + panelMarkup(source, 'p20', 'p21');
            const page = await browser.newPage();
            try {
                await routeFixture(page);
                await page.setContent(`<!doctype html><html lang="en"><head><base href="http://fixture.invalid/"></head><body>${markup}</body></html>`);
                const state = await page.evaluate(() => {
                    const p6 = document.querySelector('#p6title .nt-server-icon');
                    const p6fa = p6 && p6.querySelector('i');
                    const p20 = document.querySelector('#p20 .nt-server-icon');
                    const p20fa = p20 && p20.querySelector('i');
                    return {
                        p6: p6 ? { tag: p6.tagName, classes: Array.from(p6.classList), ariaHidden: p6.getAttribute('aria-hidden'), fa: p6fa && p6fa.className } : null,
                        p20: p20 ? { tag: p20.tagName, classes: Array.from(p20.classList), ariaHidden: p20.getAttribute('aria-hidden'), fa: p20fa && p20fa.className } : null,
                        p6ServerIcons: document.querySelectorAll('#p6title .nt-server-icon').length,
                        p20ServerIcons: document.querySelectorAll('#p20 .nt-server-icon').length,
                        mainMeshIds: document.querySelectorAll('#MainMeshImage').length,
                        serverPicImages: document.querySelectorAll('img[src*="serverpic.ashx"]').length,
                        meshImages: document.querySelectorAll('img[src*="mesh-256"]').length
                    };
                });
                assert.deepEqual(state.p6, { tag: 'SPAN', classes: ['nt-server-icon', 'ms-auto'], ariaHidden: 'true', fa: 'fa-solid fa-server' }, `${variant.name} p6 server icon`);
                assert.deepEqual(state.p20, { tag: 'SPAN', classes: ['nt-server-icon'], ariaHidden: 'true', fa: 'fa-solid fa-layer-group' }, `${variant.name} p20 mesh icon`);
                assert.equal(state.p6ServerIcons, 1, `${variant.name} one p6 server icon`);
                assert.equal(state.p20ServerIcons, 1, `${variant.name} one p20 mesh icon`);
                assert.equal(state.mainMeshIds, 0, `${variant.name} no legacy MainMeshImage id`);
                assert.equal(state.serverPicImages, 0, `${variant.name} no serverpic.ashx image`);
                assert.equal(state.meshImages, 0, `${variant.name} no mesh-256 image`);
                descriptors[variant.name] = state;
            } finally {
                await page.close();
            }
        }
        assert.deepEqual(descriptors['default3-min'], descriptors.default3, 'default3-min p6/p20 icon parity');
    } finally {
        await browser.close();
    }
});
