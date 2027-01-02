'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const src = fs.readFileSync('modules/meshcentral/public/scripts/custom.js', 'utf8');
const start = src.indexOf('    function ntField(label, inputHtml)');
const end = src.indexOf('    function installAddDevicesEntry()', start);
assert(start >= 0 && end > start);

function run(floating) {
    const elements = {};
    let html, focused;
    function element(id) {
        return elements[id] || (elements[id] = {
            id, value: '', checked: false, disabled: false, style: {}, listeners: {}, isConnected: true,
            classList: { contains() { return false; } },
            contains() { return true; },
            setAttribute(name, value) { this[name] = value; },
            addEventListener(name, fn) { this.listeners[name] = fn; },
            removeEventListener(name, fn) { if (this.listeners[name] === fn) delete this.listeners[name]; },
            focus() { focused = id; }
        });
    }
    const window = {
        bootstrap: { Modal: { getInstance: () => null } },
        setModalContent(id, title, body) {
            assert.equal(id, 'xxAddAgent');
            assert.equal(title, 'Add Devices');
            html = body;
            for (const match of body.matchAll(/\bid="([^"]+)"/g)) element(match[1]);
            element('dpAddDevType').value = 'windows';
            element('dpAddDevLinux').value = 'gui';
            element('dpAddDevLinuxPriv').value = 'sudo';
            element('dpAddDevSshPort').value = '22';
        },
        showModal(id, button) {
            assert.equal(id, 'xxAddAgentModal');
            assert.equal(button, 'idx_dlgOkButton');
            const modal = element(id);
            modal.listeners['show.bs.modal']({ target: modal });
            modal.listeners['shown.bs.modal']({ target: modal });
        }
    };
    if (floating) window.addHtmlFormFloating = (label, input) =>
        `<div class="row mb-1"><div class="form-floating mb-3 col-md-12">${input}<label class="ms-2">${label}</label></div></div>`;
    const context = {
        window, document: {
            querySelector: () => null,
            getElementById: id => elements[id] || null
        },
        canManageWebApps: () => true, isFullAdminUser: () => true,
        loadWebAppGroups: cb => cb(), webAppGroupChecklistHtml: () => '',
        escapeHtml: s => s, ntAddDialogOpening: false
    };
    element('xxAddAgentModal');
    element('idx_dlgOkButton');
    vm.createContext(context);
    vm.runInContext(src.slice(start, end), context);
    context.ntShowAddDevicesDialog();
    assert.equal(elements.xxAddAgentModal['aria-labelledby'], 'xxAddAgentTitle');
    assert.equal(focused, 'dpAddDevType');
    const labels = {
        dpAddDevType: 'Type', dpAddDevIp: 'IP Address', dpAddDevName: 'Nickname',
        dpAddDevLinux: 'Linux Access', dpAddDevUser: 'Username', dpAddDevPass: 'Password',
        dpAddDevLinuxPriv: 'Linux elevation', dpAddDevRootUser: 'Root Username',
        dpAddDevRootPass: 'Root Password', dpAddDevSshPort: 'SSH Port'
    };
    for (const [id, label] of Object.entries(labels)) {
        if (floating) {
            assert.match(html, new RegExp(`<label for="${id}"[^>]*>${label}</label>`));
        } else {
            assert.match(html, new RegExp(`<label class="nt-ssh-field">${label}<(?:input|select) id="${id}"`));
        }
    }
    for (const [id, label] of [['ntAddWebAppName', 'Name'], ['ntAddWebAppUrl', 'URL']]) {
        assert.match(html, new RegExp(`<label class="nt-ssh-field">${label}<input id="${id}"`));
    }
    assert.match(html, /<label[^>]*><input type="checkbox" id="dpAddDevSshCustom"[^>]*> <span>Custom SSH port<\/span><\/label>/);
    assert.match(html, /<label[^>]*><input type="checkbox" id="dpAddDevCritical"[^>]*> <span>Critical device<\/span><\/label>/);
    assert.equal(elements.idx_dlgOkButton.disabled, true);
    for (const id of ['dpAddDevIp', 'dpAddDevUser', 'dpAddDevPass']) elements[id].value = 'test';
    elements.dpAddDevPass.listeners.input();
    assert.equal(elements.idx_dlgOkButton.disabled, false);
    elements.dpAddDevType.value = 'linux';
    elements.dpAddDevType.listeners.change();
    assert.equal(elements.dpAddDevLinuxRow.style.display, '');
    elements.dpAddDevLinuxPriv.value = 'root';
    elements.dpAddDevLinuxPriv.listeners.change();
    assert.equal(elements.dpAddDevRootRow.style.display, '');
    assert.equal(elements.idx_dlgOkButton.disabled, true);
    elements.dpAddDevType.value = 'network';
    elements.dpAddDevType.listeners.change();
    elements.dpAddDevSshCustom.checked = true;
    elements.dpAddDevSshCustom.listeners.change();
    assert.equal(elements.dpAddDevSshPortRow.style.display, '');
    elements.dpAddDevType.value = 'webapp';
    elements.dpAddDevType.listeners.change();
    assert.equal(elements.ntAddWebAppFields.style.display, '');
    assert.equal(elements.ntAddDeviceFields.style.display, 'none');
    assert.equal(elements.idx_dlgOkButton.disabled, true);
}

run(true);
run(false);
console.log('Add Devices accessibility tests passed.');
