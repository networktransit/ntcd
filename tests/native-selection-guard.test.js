'use strict';
// Exercise the native group-action code without a running MeshCentral server.
// Stale bulk operations must fail closed and preserve the newer selection.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const variants = ['default', 'default-min', 'default3', 'default3-min'];
function harness(variant) {
    const src = fs.readFileSync(`modules/meshcentral/views/${variant}.handlebars`, 'utf8');
    const groupStart = src.indexOf('function groupActionFunction()');
    const helperStart = src.indexOf('function captureBulkDeviceContext(');
    const start = helperStart !== -1 && helperStart < groupStart ? helperStart : groupStart;
    const end = src.indexOf('function onSortSelectChange(', start);
    assert(start !== -1 && end > start, `${variant}: group action functions missing`);
    const sent = [], dialogs = [], reads = [], saved = [], timers = new Map(), elements = {
        d2groupop: { value: '101' }, d2check: { checked: true },
        d2cmdtype: { value: '1' }, d2cmduser: { value: '0' },
        d2cmdsource: { value: '1' }, d2runcmd: { value: '', focus() {} },
        d2runfileex: { files: [{}] }, d2DevInfoDetailsCheck: { checked: true },
        d2uploadinput: { files: [{}] }, d2winuploadpath: { value: 'C:\\temp' },
        d2linuxuploadpath: null, dialog: {}
    };
    function render(html) {
        ctx.html = html;
        if (!html || !html.includes('d2batchUploadSubmit')) return;
        const match = html.match(/name=nodeIds\s+value=(?:["']([^"']*)["']|([^\s>]+))/);
        assert(match, 'batch upload form must contain target input');
        const handlers = [];
        const form = {
            elements: { nodeIds: { value: match[1] ?? match[2] } },
            addEventListener(type, handler) { if (type === 'submit') handlers.push(handler); },
            requestSubmit() {
                const event = { defaultPrevented: false, preventDefault() { this.defaultPrevented = true; } };
                for (const handler of handlers) handler(event);
                if (typeof form.onsubmit === 'function' && form.onsubmit(event) === false) event.preventDefault();
                if (!event.defaultPrevented) sent.push({ action: 'upload-submit', nodeIds: form.elements.nodeIds.value });
            }
        };
        elements.d2batchUploadForm = form;
        elements.d2batchUploadSubmit = { form, click() { form.requestSubmit(); } };
    }
    let nextTimer = 0;
    const ctx = {
        checkedNodeids: { A: true }, nodes: [], features: 0, features2: 0, xxdialogMode: 0,
        userinfo: { siteadmin: 0 }, authCookie: 'cookie', meshes: {}, console,
        Q: id => elements[id] || null, QE() {}, QV() {},
        document: { getElementsByClassName: () => [], getElementById: id => elements[id] || null },
        getNodeFromId: id => ({ _id: id, name: id, conn: 1, agent: {}, tags: [] }),
        GetNodeRights: () => 0xffffffff, isWindowsNode: () => true,
        nameSort: () => 0, format: (s, n) => s.replace('{0}', n),
        EscapeHtml: s => s, addHtmlFormFloating: (a, b) => b, addHtmlValue: (a, b) => b,
        setModalContent: (id, title, html) => { render(html); },
        showModal: (id, button, cb) => { dialogs.push(cb); },
        setDialogMode: (mode, title, buttons, cb, html, tag) => {
            render(html);
            ctx.xxdialogMode = mode;
            ctx.xxdialogTag = tag;
            dialogs.push(cb && (() => { ctx.xxdialogMode = 0; return cb(3, tag); }));
        },
        meshserver: { send: m => sent.push(JSON.parse(JSON.stringify(m))) },
        getstore: () => '{}', putstore() {}, getLang: () => 'en',
        FileReader: function () { reads.push(this); this.readAsText = () => {}; },
        MutationObserver: function () { this.observe = () => {}; this.takeRecords = () => []; this.disconnect = () => {}; },
        Intl, Date, Blob,
        setTimeout(fn, delay) { const id = ++nextTimer; timers.set(id, { fn, delay }); return id; },
        clearTimeout(id) { timers.delete(id); },
        saveAs: (...args) => saved.push(args), stringToUtf8Blob: s => s
    };
    vm.createContext(ctx);
    vm.runInContext(src.slice(start, end), ctx, { filename: variant });
    const responseStart = src.search(/case\s*['"]getDeviceDetails['"]\s*:/);
    const nextCase = src.slice(responseStart).search(/case\s*['"]createLoginToken['"]\s*:/);
    const responseEnd = responseStart + nextCase;
    assert(responseStart !== -1 && responseEnd > responseStart, `${variant}: response handler missing`);
    vm.runInContext(`function receiveDetails(message) { var t = message; switch (message.action) { ${src.slice(responseStart, responseEnd)} } }`, ctx);
    return { ctx, sent, dialogs, reads, saved, elements, timers };
}
function openAction(h, op) {
    h.ctx.groupActionFunction();
    h.elements.d2groupop.value = String(op);
    const next = h.dialogs.pop();
    assert.equal(typeof next, 'function');
    next();
}
function selectB(h) { h.ctx.checkedNodeids = { B: true }; }
function rejected(h) {
    assert.deepEqual(h.sent, [], 'stale action must not send or submit');
    assert.deepEqual(h.saved, [], 'stale action must not download');
    assert.deepEqual(Object.keys(h.ctx.checkedNodeids), ['B'], 'new selection must remain intact');
}
for (const variant of variants) {
    test(`${variant}: stale single-device delete is rejected`, () => {
        const h = harness(variant);
        openAction(h, 101);
        const confirm = h.dialogs.pop();
        assert.equal(typeof confirm, 'function');
        selectB(h);
        confirm();
        rejected(h);
    });
    test(`${variant}: delayed command file cannot retarget a new selection`, () => {
        const h = harness(variant);
        openAction(h, 106);
        const confirm = h.dialogs.pop();
        assert.equal(typeof confirm, 'function');
        confirm();
        assert.equal(h.reads.length, 1);
        selectB(h);
        h.reads[0].onload({ target: { result: 'test command' } });
        rejected(h);
    });
    test(`${variant}: batch upload cannot submit newly selected devices`, () => {
        const h = harness(variant);
        openAction(h, 109);
        const confirm = h.dialogs.pop();
        assert.equal(typeof confirm, 'function');
        selectB(h);
        confirm();
        rejected(h);
    });
    // Real native submission and positive upload tests live in
    // bulk-review-independent-browser.test.js; the VM cannot model form.submit.
    test(`${variant}: detailed export ignores missing and unmatched correlation IDs`, () => {
        const h = harness(variant);
        openAction(h, 105);
        h.ctx.p2downloadDeviceInfoCSV();
        const requests = h.sent.filter(m => m.action === 'getDeviceDetails');
        assert.equal(requests.length, 1);
        const id = requests[0].requestId;
        assert.match(id, /^[A-Za-z0-9_-]{1,128}$/);
        const reply = { action: 'getDeviceDetails', type: 'csv', data: 'details' };
        h.ctx.receiveDetails({ ...reply, requestId: id + '_other' });
        assert.equal(h.saved.length, 0, 'uncorrelated responses must not be downloaded');
        assert.equal(h.timers.size, 1, 'unmatched response must not cancel the active request');
        h.ctx.receiveDetails({ ...reply, requestId: id });
        assert.equal(h.saved.length, 1, 'matching response should be downloaded');
        assert.equal(h.timers.size, 0, 'matching response must cancel its timeout');
        h.ctx.receiveDetails({ ...reply, requestId: id });
        assert.equal(h.saved.length, 1, 'a replay must not trigger another download');
    });
    test(`${variant}: incompatible export retires its timeout and rejects late responses`, () => {
        const h = harness(variant);
        openAction(h, 105);
        h.ctx.p2downloadDeviceInfoCSV();
        const request = h.sent.find(m => m.action === 'getDeviceDetails');
        assert.equal(h.timers.size, 1);
        h.ctx.receiveDetails({ action: 'getDeviceDetails', type: 'csv', data: 'details' });
        assert.equal(h.timers.size, 0, 'incompatible response must retire the pending timeout');
        h.ctx.receiveDetails({ action: 'getDeviceDetails', type: 'csv', data: 'details', requestId: request.requestId });
        assert.equal(h.saved.length, 0, 'a retired request must not download');
    });
    test(`${variant}: a newer bulk operation cancels the superseded export timeout`, () => {
        const h = harness(variant);
        openAction(h, 105);
        h.ctx.p2downloadDeviceInfoCSV();
        const request = h.sent.find(m => m.action === 'getDeviceDetails');
        assert.equal(h.timers.size, 1);
        h.ctx.groupActionFunction();
        assert.equal(h.timers.size, 0, 'superseded export must not leave a timeout');
        h.ctx.receiveDetails({ action: 'getDeviceDetails', type: 'csv', data: 'details', requestId: request.requestId });
        assert.equal(h.saved.length, 0);
    });
    test(`${variant}: changed selection while detailed response is pending rejects it`, () => {
        const h = harness(variant);
        openAction(h, 105);
        h.ctx.p2downloadDeviceInfoJSON();
        assert.equal(h.sent.length, 1);
        const request = h.sent.pop();
        assert.equal(request.action, 'getDeviceDetails');
        assert.match(request.requestId, /^[A-Za-z0-9_-]{1,128}$/);
        selectB(h);
        h.ctx.receiveDetails({ action: 'getDeviceDetails', type: 'json', data: 'details', requestId: request.requestId });
        rejected(h);
    });
    for (const [op, action] of [[100, 'wakedevices'], [2, 'poweraction']]) {
        test(`${variant}: stale immediate ${action} is rejected`, () => {
            const h = harness(variant);
            h.ctx.groupActionFunction();
            const choose = h.dialogs.pop();
            h.elements.d2groupop.value = String(op);
            selectB(h);
            choose();
            rejected(h);
        });
        test(`${variant}: unchanged immediate ${action} works`, () => {
            const h = harness(variant);
            openAction(h, op);
            assert.equal(h.sent.length, 1);
            assert.equal(h.sent[0].action, action);
            assert.deepEqual(h.sent[0].nodeids, ['A']);
        });
    }
    test(`${variant}: stale multi-device confirmation is rejected`, () => {
        const h = harness(variant);
        h.ctx.checkedNodeids = { A: true, C: true };
        openAction(h, 101);
        const confirm = h.dialogs.pop();
        selectB(h);
        confirm();
        rejected(h);
    });
    test(`${variant}: unchanged multi-device confirmation works`, () => {
        const h = harness(variant);
        h.ctx.checkedNodeids = { A: true, C: true };
        openAction(h, 101);
        h.dialogs.pop()();
        assert.equal(h.sent.length, 1);
        assert.equal(h.sent[0].action, 'removedevices');
        assert.deepEqual([...h.sent[0].nodeids].sort(), ['A', 'C']);
    });
    test(`${variant}: unchanged delayed command works`, () => {
        const h = harness(variant);
        openAction(h, 106);
        h.dialogs.pop()();
        assert.equal(h.reads.length, 1);
        h.reads[0].onload({ target: { result: 'test command' } });
        assert.equal(h.sent.length, 1);
        assert.equal(h.sent[0].action, 'runcommands');
        assert.deepEqual(h.sent[0].nodeids, ['A']);
    });
    test(`${variant}: shared single-device command works without a bulk selection`, () => {
        const h = harness(variant);
        h.ctx.checkedNodeids = {};
        h.ctx.d2runCommandDialog({ nodeids: ['A'], selectedFile: { name: 'example.sh' } });
        const confirm = h.dialogs.pop();
        assert.equal(typeof confirm, 'function');
        confirm();
        assert.equal(h.reads.length, 1);
        h.reads[0].onload({ target: { result: 'test command' } });
        assert.equal(h.sent.length, 1);
        assert.equal(h.sent[0].action, 'runcommands');
        assert.deepEqual(h.sent[0].nodeids, ['A']);
    });
}
