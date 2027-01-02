'use strict';

// Browser-level regressions for the native bulk action code. In particular,
// HTMLFormElement.submit() does NOT dispatch a submit event.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { chromium } = require('playwright');

const variants = ['default', 'default-min', 'default3', 'default3-min'];
const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

async function fixture(variant, uploadResult = 'success') {
    const source = fs.readFileSync(`modules/meshcentral/views/${variant}.handlebars`, 'utf8');
    const group = source.indexOf('function groupActionFunction()');
    const helper = source.indexOf('function captureBulkDeviceContext(');
    const start = helper !== -1 && helper < group ? helper : group;
    const end = source.indexOf('function onSortSelectChange(', start);
    assert(start >= 0 && end > start, `${variant}: bulk action code missing`);
    const responseStart = source.search(/case\s*['"]getDeviceDetails['"]\s*:/);
    const next = source.slice(responseStart).search(/case\s*['"]createLoginToken['"]\s*:/);
    assert(responseStart >= 0 && next > 0, `${variant}: response handler missing`);
    const customStart = source.indexOf('function customUIAction(');
    const customEnd = source.indexOf('function adjustPanels(', customStart);
    const starStart = source.indexOf('function cmaction(');
    const starEnd = source.indexOf('function cmmeshaction(', starStart);
    assert(customStart >= 0 && customEnd > customStart && starStart >= 0 && starEnd > starStart);
    const browser = await chromium.launch({
        headless: true,
        ...(process.env.CHROME ? { executablePath: process.env.CHROME } :
            fs.existsSync(chrome) ? { executablePath: chrome } : {})
    });
    const page = await browser.newPage();
    const requests = [];
    let releaseUpload;
    const uploadReleased = new Promise(resolve => { releaseUpload = resolve; });
    await page.route('http://bulk.test/**', async route => {
        if (route.request().url().includes('uploadfilebatch.ashx')) {
            requests.push(route.request().postData());
            if (uploadResult.startsWith('delayed-')) await uploadReleased;
            if (uploadResult.endsWith('network')) return route.abort('failed');
            if (uploadResult.endsWith('http')) return route.fulfill({ status: 503, body: 'Unavailable' });
        }
        await route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html>' });
    });
    await page.goto('http://bulk.test/');
    await page.setContent('<div id="dialog"></div><div id="content"></div><iframe name="fileUploadFrame"></iframe>');
    await page.addScriptTag({ content: `
        var checkedNodeids = { A: true }, nodes = [], features = 0, features2 = 0;
        var userinfo = {siteadmin: 0}, authCookie = 'cookie', meshes = {};
        var xxdialogMode = 0, ntModalRevision = 0, xxModal = {_isShown:true};
        var sent = [], saved = [], reads = [], callbacks = [], rights = 0xffffffff;
        function Q(id) { return document.getElementById(id); }
        function QE(id, enabled) { var e = Q(id); if (e) e.disabled = !enabled; }
        function QV() {}
        function getNodeFromId(id) { return {_id:id, name:id, conn:1, agent:{}, tags:[], meshid:'m'}; }
        function GetNodeRights() { return rights; }
        function isWindowsNode() { return true; }
        function nameSort() { return 0; }
        function format(s, n) { return s.replace('{0}', n); }
        function EscapeHtml(s) { return s; }
        function addHtmlFormFloating(a, b) { return b; }
        function addHtmlValue(a, b) { return b; }
        function setModalContent(id, title, html) { ntModalRevision++; Q('content').innerHTML = html; }
        function showModal(id, button, cb) { xxModal = {_isShown:true}; if (cb) callbacks.push(cb); }
        function setDialogMode(mode, title, buttons, cb, html, tag) {
            ntModalRevision++; xxdialogMode = mode; xxdialogTag = tag;
            if (html) Q('content').innerHTML = html;
            if (cb) callbacks.push(() => { xxdialogMode = 0; cb(cb.name === 'showCustomUiDialogEx' ? 1 : 3, tag); });
        }
        var meshserver = {send: m => sent.push(JSON.parse(JSON.stringify(m)))};
        function getstore() { return '{}'; }
        function putstore() {}
        function getLang() { return 'en'; }
        function saveAs() { saved.push(Array.from(arguments)); }
        function stringToUtf8Blob(s) { return s; }
        window.FileReader = function() { reads.push(this); this.readAsText = function() {}; };
        ${source.slice(start, end)}
        function receiveDetails(message) { var t = message; switch (message.action) { ${source.slice(responseStart, responseStart + next)} } }
        function openAction(op) {
            groupActionFunction();
            Q('d2groupop').value = String(op);
            callbacks.pop()();
        }
        var customui = {devicesbarbuttons:{test:{action:'event'}}}, stars = {};
        var contextelement;
        function updateDevices() {}
        function updateDeviceViewDevice() {}
        function p1updateInfo() {}
        ${source.slice(customStart, customEnd)}
        ${source.slice(starStart, starEnd)}
    ` });
    return { browser, page, requests, releaseUpload };
}

for (const variant of variants) {
    test(`${variant}: legacy uncorrelated export warns and cancels its timeout`, async () => {
        const h = await fixture(variant);
        try {
            await h.page.clock.install();
            await h.page.evaluate(() => {
                openAction(105);
                Q('d2DevInfoDetailsCheck').checked = true;
                p2downloadDeviceInfoJSON();
                receiveDetails({action:'getDeviceDetails', type:'json', data:'legacy response'});
            });
            assert.equal(await h.page.evaluate(() => saved.length), 0);
            const legacyStatus = await h.page.locator('body').innerText();
            assert.match(legacyStatus, /request.?id|correlat|incompatib/i);
            assert.match(legacyStatus, /retry|try again/i);
            await h.page.clock.fastForward(130000);
            const visible = await h.page.locator('body').innerText();
            assert.match(visible, /request.?id|correlat|incompatib/i);
            assert.doesNotMatch(visible, /timed?\s*out|timeout/i);
            assert.match(visible, /retry|try again/i);
            assert.deepEqual(await h.page.evaluate(() => Object.keys(checkedNodeids)), ['A']);
        } finally { await h.browser.close(); }
    });

    test(`${variant}: stale export retry preserves newer selection and unrelated modal`, async () => {
        const h = await fixture(variant);
        try {
            await h.page.clock.install();
            await h.page.evaluate(() => {
                openAction(105);
                Q('d2DevInfoDetailsCheck').checked = true;
                p2downloadDeviceInfoJSON();
                window.oldRequest = sent.find(m => m.action === 'getDeviceDetails');
                checkedNodeids = {B:true};
                receiveDetails({action:'getDeviceDetails', type:'json', data:'stale', requestId:oldRequest.requestId});
            });
            const status = await h.page.locator('body').innerText();
            assert.match(status, /selection|changed|stale/i);
            assert.match(status, /retry|try again|select.*again/i);
            await h.page.evaluate(() => {
                setModalContent('xxAddAgent', 'Unrelated', '<p>NEW MODAL CONTENT</p>');
                showModal('xxAddAgentModal', 'idx_dlgOkButton');
            });
            await h.page.clock.fastForward(130000);
            assert.match(await h.page.locator('#content').innerText(), /NEW MODAL CONTENT/);
            assert.deepEqual(await h.page.evaluate(() => Object.keys(checkedNodeids)), ['B']);
            assert.equal(await h.page.evaluate(() => saved.length), 0);
        } finally { await h.browser.close(); }
    });

    test(`${variant}: matched detailed export downloads exactly once`, async () => {
        const h = await fixture(variant);
        try {
            const result = await h.page.evaluate(() => {
                openAction(105);
                Q('d2DevInfoDetailsCheck').checked = true;
                p2downloadDeviceInfoJSON();
                const request = sent.find(m => m.action === 'getDeviceDetails');
                if (!request || !request.requestId) throw new Error('correlated request missing');
                const reply = {action:'getDeviceDetails', type:'json', data:'details', requestId:request.requestId};
                receiveDetails(reply);
                receiveDetails(reply);
                return {count:saved.length, filename:saved[0] && saved[0][1], selection:Object.keys(checkedNodeids)};
            });
            assert.equal(result.count, 1);
            assert.equal(result.filename, 'devicelist.json');
            assert.deepEqual(result.selection, ['A']);
        } finally { await h.browser.close(); }
    });

    {
        for (const outcome of ['http', 'network', 'success']) {
            test(`${variant}: upload ${outcome} reports visible server status without claiming device delivery`, async () => {
                const h = await fixture(variant, outcome);
                try {
                    await h.page.evaluate(() => openAction(109));
                    await h.page.locator('#d2uploadinput').setInputFiles({name:'sample.txt', mimeType:'text/plain', buffer:Buffer.from('hello')});
                    await h.page.locator('#d2winuploadpath').fill('C:\\temp');
                    const request = h.page.waitForRequest(req => req.url().includes('uploadfilebatch.ashx') && req.method() === 'POST');
                    await h.page.evaluate(() => callbacks.pop()());
                    const posted = await request;
                    assert.match(posted.postData(), /name="nodeIds"\r\n\r\nA\r\n/);
                    assert.match(posted.postData(), /filename="sample.txt"/);
                    const status = outcome === 'success'
                        ? h.page.getByRole('status').filter({hasText:/server.*(accept|receiv|respond)|(?:accept|receiv).*server/i})
                        : h.page.getByRole('log').filter({hasText:outcome === 'http' ? /HTTP.*503/i : /network|redirect/i});
                    await status.waitFor({state:'visible', timeout:3000});
                    await h.page.waitForTimeout(500);
                    assert.equal(await status.isVisible(), true, 'upload status must remain visible');
                    const text = await status.innerText();
                    assert.doesNotMatch(text, /(?:successfully\s+)?(?:delivered|uploaded|transferred)\s+to\s+(?:all\s+)?(?:the\s+)?devices/i);
                    if (outcome !== 'success') {
                        assert.match(text, /retry|try again/i);
                        assert.match(text, /not confirmed|uncertain|unverified|cannot be verified/i);
                    }
                    assert.deepEqual(await h.page.evaluate(() => Object.keys(checkedNodeids)), ['A']);
                } finally { await h.browser.close(); }
            });
        }
    }

    for (const credential of ['cookie', '']) {
        test(`${variant}: multipart upload ${credential ? 'includes auth credential' : 'omits absent auth credential'}`, async () => {
            const h = await fixture(variant);
            try {
                await h.page.evaluate(value => { authCookie = value; openAction(109); }, credential);
                await h.page.locator('#d2uploadinput').setInputFiles({name:'sample.txt', mimeType:'text/plain', buffer:Buffer.from('hello')});
                await h.page.locator('#d2winuploadpath').fill('C:\\temp');
                const request = h.page.waitForRequest(req => req.url().includes('uploadfilebatch.ashx') && req.method() === 'POST');
                await h.page.evaluate(() => callbacks.pop()());
                const body = (await request).postData();
                if (credential) assert.match(body, /name="auth"\r\n\r\ncookie\r\n/);
                // An empty field is harmless: the server falls back to the session
                // when decoding it fails. Never send a stale or stringified credential.
                else {
                    const auth = body.match(/name="auth"\r\n\r\n([^\r]*)\r\n/g) || [];
                    assert(auth.length <= 1);
                    if (auth.length) assert.match(auth[0], /name="auth"\r\n\r\n\r\n/);
                }
            } finally { await h.browser.close(); }
        });
    }

    for (const outcome of ['http', 'network']) {
        test(`${variant}: delayed upload ${outcome} warns without replacing newer bulk workflow`, async () => {
            const h = await fixture(variant, `delayed-${outcome}`);
            try {
                await h.page.evaluate(() => openAction(109));
                await h.page.locator('#d2uploadinput').setInputFiles({name:'sample.txt', mimeType:'text/plain', buffer:Buffer.from('hello')});
                await h.page.locator('#d2winuploadpath').fill('C:\\temp');
                const request = h.page.waitForRequest(req => req.url().includes('uploadfilebatch.ashx') && req.method() === 'POST');
                await h.page.evaluate(() => callbacks.pop()());
                await request;
                await h.page.evaluate(() => { checkedNodeids = {B:true}; groupActionFunction(); });
                const before = await h.page.locator('#content').innerHTML();
                assert.match(before, /d2groupop/);
                h.releaseUpload();
                const warning = h.page.getByRole('log').filter({hasText:outcome === 'http' ? /HTTP.*503/i : /network|redirect/i});
                await warning.first().waitFor({state:'visible', timeout:3000});
                assert.match(await warning.first().innerText(), /retry|try again/i);
                assert.match(await warning.first().innerText(), /not confirmed|uncertain|unverified|cannot be verified/i);
                assert.doesNotMatch(await warning.first().innerText(), /accept|success|receiv/i);
                assert.equal(await h.page.locator('#content').innerHTML(), before);
                assert.deepEqual(await h.page.evaluate(() => Object.keys(checkedNodeids)), ['B']);
            } finally { h.releaseUpload(); await h.browser.close(); }
        });
    }

    for (const order of ['old-first', 'new-first']) {
        test(`${variant}: ${order} correlated replies cannot poison a newer export`, async () => {
            const h = await fixture(variant);
            try {
                await h.page.clock.install();
                await h.page.evaluate(() => {
                    openAction(105);
                    Q('d2DevInfoDetailsCheck').checked = true;
                    p2downloadDeviceInfoJSON();
                    window.oldExport = sent.filter(m => m.action === 'getDeviceDetails').at(-1);
                    openAction(105);
                    Q('d2DevInfoDetailsCheck').checked = true;
                    p2downloadDeviceInfoJSON();
                    window.newExport = sent.filter(m => m.action === 'getDeviceDetails').at(-1);
                    if (!oldExport.requestId || !newExport.requestId || oldExport.requestId === newExport.requestId)
                        throw new Error('exports must have distinct request IDs');
                });
                await h.page.evaluate(order => {
                    const reply = (request, data) => receiveDetails({action:'getDeviceDetails', type:'json', data, requestId:request.requestId});
                    if (order === 'old-first') { reply(oldExport, 'old'); reply(newExport, 'new'); }
                    else { reply(newExport, 'new'); reply(oldExport, 'old'); }
                }, order);
                assert.deepEqual(await h.page.evaluate(() => Promise.all(saved.map(entry => entry[0].text()))), ['new']);
                const before = await h.page.locator('body').innerText();
                await h.page.clock.fastForward(130000);
                assert.equal(await h.page.locator('body').innerText(), before, 'settled requests must not leave a timeout behind');
                assert.deepEqual(await h.page.evaluate(() => Object.keys(checkedNodeids)), ['A']);
            } finally { await h.browser.close(); }
        });
    }

    test(`${variant}: retry after uncorrelated response ignores old reply and timeout`, async () => {
        const h = await fixture(variant);
        try {
            await h.page.clock.install();
            await h.page.evaluate(() => {
                openAction(105);
                Q('d2DevInfoDetailsCheck').checked = true;
                p2downloadDeviceInfoJSON();
                window.oldExport = sent.filter(m => m.action === 'getDeviceDetails').at(-1);
                receiveDetails({action:'getDeviceDetails', type:'json', data:'legacy'});
            });
            await h.page.clock.fastForward(60000);
            await h.page.evaluate(() => {
                openAction(105);
                Q('d2DevInfoDetailsCheck').checked = true;
                p2downloadDeviceInfoJSON();
                window.newExport = sent.filter(m => m.action === 'getDeviceDetails').at(-1);
                if (!newExport.requestId || newExport.requestId === oldExport.requestId) throw new Error('retry must have a new ID');
                receiveDetails({action:'getDeviceDetails', type:'json', data:'old', requestId:oldExport.requestId});
                setModalContent('xxAddAgent', 'Unrelated', '<p>NEW MODAL CONTENT</p>');
            });
            await h.page.clock.fastForward(70000);
            assert.doesNotMatch(await h.page.locator('body').innerText(), /timed?\s*out|timeout/i);
            assert.match(await h.page.locator('#content').innerText(), /NEW MODAL CONTENT/);
            await h.page.evaluate(() => receiveDetails({action:'getDeviceDetails', type:'json', data:'new', requestId:newExport.requestId}));
            assert.deepEqual(await h.page.evaluate(() => Promise.all(saved.map(entry => entry[0].text()))), ['new']);
            assert.match(await h.page.locator('#content').innerText(), /NEW MODAL CONTENT/);
        } finally { await h.browser.close(); }
    });

    test(`${variant}: status has an accessible dismiss control that safely clears it`, async () => {
        const h = await fixture(variant);
        try {
            await h.page.evaluate(() => {
                openAction(105);
                Q('d2DevInfoDetailsCheck').checked = true;
                p2downloadDeviceInfoJSON();
                receiveDetails({action:'getDeviceDetails', type:'json', data:'legacy'});
                setModalContent('xxAddAgent', 'Unrelated', '<p>NEW MODAL CONTENT</p>');
            });
            const status = h.page.getByRole('status');
            assert.equal(await status.isVisible(), true);
            const dismiss = h.page.getByRole('button', {name:/dismiss|close|clear/i});
            assert.equal(await dismiss.count(), 1);
            await dismiss.focus();
            await h.page.keyboard.press('Enter');
            assert.equal(await status.isVisible(), false);
            assert.match(await h.page.locator('#content').innerText(), /NEW MODAL CONTENT/);
            assert.deepEqual(await h.page.evaluate(() => Object.keys(checkedNodeids)), ['A']);
        } finally { await h.browser.close(); }
    });
    test(`${variant}: native form.submit cannot submit stale targets`, async () => {
        const h = await fixture(variant);
        try {
            await h.page.evaluate(() => {
                openAction(109);
                const button = Q('d2batchUploadSubmit');
                window.oldForm = button && button.form;
                checkedNodeids = { B: true };
                if (oldForm) oldForm.submit();
            });
            // A genuine form navigation crosses the browser network boundary.
            await h.page.waitForTimeout(300);
            assert.equal(h.requests.length, 0, 'stale native submit reached the server');
            assert.deepEqual(await h.page.evaluate(() => Object.keys(checkedNodeids)), ['B']);
        } finally { await h.browser.close(); }
    });

    test(`${variant}: validated upload sends captured target and stale confirmation sends nothing`, async () => {
        const h = await fixture(variant);
        try {
            await h.page.evaluate(() => openAction(109));
            await h.page.locator('#d2uploadinput').setInputFiles({name:'sample.txt', mimeType:'text/plain', buffer:Buffer.from('hello')});
            await h.page.locator('#d2winuploadpath').fill('C:\\temp');
            const request = h.page.waitForRequest(req => req.url().includes('uploadfilebatch.ashx') && req.method() === 'POST');
            await h.page.evaluate(() => callbacks.pop()());
            const posted = await request;
            assert.match(posted.postData(), /name="nodeIds"\r\n\r\nA\r\n/);
            assert.match(posted.postData(), /filename="sample.txt"/);
            await h.page.evaluate(() => { checkedNodeids = {A:true}; openAction(109); });
            await h.page.locator('#d2uploadinput').setInputFiles({name:'sample.txt', mimeType:'text/plain', buffer:Buffer.from('hello')});
            await h.page.locator('#d2winuploadpath').fill('C:\\temp');
            await h.page.evaluate(() => { checkedNodeids = {B:true}; callbacks.pop()(); });
            await h.page.waitForTimeout(300);
            assert.equal(h.requests.length, 1);
            assert.deepEqual(await h.page.evaluate(() => Object.keys(checkedNodeids)), ['B']);
        } finally { await h.browser.close(); }
    });

    test(`${variant}: custom bar and star use rendered checked boxes, with star fallback`, async () => {
        const h = await fixture(variant);
        try {
            const result = await h.page.evaluate(() => {
                Q('content').innerHTML = '<input class="DeviceCheckbox" value="devid_A" type="checkbox" checked>' +
                    '<input class="DeviceCheckbox" value="devid_B" type="checkbox">' +
                    '<div style="display:none"><input class="DeviceCheckbox" value="devid_DISPLAY" type="checkbox" checked></div>' +
                    '<div style="visibility:hidden"><input class="DeviceCheckbox" value="devid_VISIBILITY" type="checkbox" checked></div>' +
                    '<div style="opacity:0"><input class="DeviceCheckbox" value="devid_OPACITY" type="checkbox" checked></div>' +
                    '<input disabled class="DeviceCheckbox" value="devid_DISABLED" type="checkbox" checked>' +
                    '<select id="viewselect"><option value="2">2</option></select>' +
                    '<select id="DevFilterSelect"><option value="0">0</option></select>';
                checkedNodeids = { A:true, B:true, HIDDEN:true };
                customUIAction({srcElement:{id:'cui:test'}}, 'devicesbarbuttons');
                contextelement = document.createElement('div');
                contextelement.innerHTML = `<span></span><span onmouseup="gotoDevice('FALLBACK',null,null,event)"></span>`;
                cmaction(10);
                const first = Object.keys(stars);
                Q('content').querySelector('.DeviceCheckbox').checked = false;
                cmaction(10);
                return { selected:sent[0].selectedDevices, first, second:Object.keys(stars) };
            });
            assert.deepEqual(result.selected, ['A']);
            assert.deepEqual(result.first, ['A']);
            assert.deepEqual(result.second.sort(), ['A', 'FALLBACK'].sort());
        } finally { await h.browser.close(); }
    });

    for (const scenario of ['event', 'dialog', 'dialog-selection-changed']) {
        test(`${variant}: custom ${scenario} only deselects acted-on visible devices`, async () => {
            const h = await fixture(variant);
            try {
                await h.page.evaluate(scenario => {
                    const selection = document.createElement('div');
                    selection.id = 'device-selection';
                    selection.innerHTML = '<input class="DeviceCheckbox" value="devid_A" type="checkbox" checked>' +
                        '<div style="display:none"><input class="DeviceCheckbox" value="devid_HIDDEN" type="checkbox" checked></div>' +
                        '<input class="DeviceCheckbox" value="devid_B" type="checkbox">';
                    document.body.appendChild(selection);
                    checkedNodeids = {A:true, HIDDEN:true};
                    customui.devicesbarbuttons.test = scenario === 'event'
                        ? {action:'event', deselectdevices:true}
                        : {action:'dialog:confirm'};
                    customui.dialogs = {confirm:{title:'Confirm', text:'Confirm custom action', deselectdevices:true, elements:{note:{type:'text', name:'Note'}}}};
                    customUIAction({srcElement:{id:'cui:test'}}, 'devicesbarbuttons');
                }, scenario);
                if (scenario !== 'event') {
                    assert.match(await h.page.locator('#content').innerText(), /Confirm custom action/);
                    await h.page.locator('[id="cui:note"]').fill('checked');
                    if (scenario === 'dialog-selection-changed') {
                        await h.page.evaluate(() => {
                            checkedNodeids.B = true;
                            document.querySelector('[value="devid_B"]').checked = true;
                        });
                    }
                    await h.page.evaluate(() => callbacks.pop()());
                }
                const result = await h.page.evaluate(() => ({
                    selected:Object.keys(checkedNodeids).sort(),
                    boxes:Array.from(document.querySelectorAll('#device-selection input')).map(e => [e.value, e.checked]),
                    events:sent.filter(m => m.action === 'uicustomevent')
                }));
                if (scenario === 'dialog-selection-changed') {
                    assert.deepEqual(result.selected, ['A', 'B', 'HIDDEN']);
                    assert.deepEqual(result.boxes.map(x => x[1]), [true, true, true]);
                    assert.equal(result.events.length, 0);
                } else {
                    assert.deepEqual(result.selected, ['HIDDEN']);
                    assert.deepEqual(result.boxes.map(x => x[1]), [false, true, false]);
                    assert.equal(result.events.length, 1);
                    assert.deepEqual(scenario === 'event' ? result.events[0].selectedDevices : result.events[0].src.selectedDevices, ['A']);
                    if (scenario === 'dialog') assert.equal(result.events[0].values.note, 'checked');
                }
            } finally { await h.browser.close(); }
        });
    }

    test(`${variant}: unrelated modal invalidates delayed bulk file read`, async () => {
        const h = await fixture(variant);
        try {
            await h.page.evaluate(() => {
                openAction(106);
                Q('d2cmdsource').value = '1';
                Object.defineProperty(Q('d2runfileex'), 'files', {value: [new File(['hello'], 'x.txt')]});
                callbacks.pop()();
                if (reads.length !== 1) throw new Error('file read did not start');
                setModalContent('xxAddAgent', 'Unrelated', 'unrelated');
                showModal('xxAddAgentModal', 'idx_dlgOkButton');
                Q('dialog').style.display = 'block';
                Q('dialog').style.display = 'none';
                xxModal = null;
                reads[0].onload({target:{result:'test command'}});
            });
            assert.deepEqual(await h.page.evaluate(() => sent), []);
            assert.deepEqual(await h.page.evaluate(() => Object.keys(checkedNodeids)), ['A']);
        } finally { await h.browser.close(); }
    });

    test(`${variant}: pending export is stale after a new operation with the same selection`, async () => {
        const h = await fixture(variant);
        try {
            await h.page.evaluate(() => {
                openAction(105);
                Q('d2DevInfoDetailsCheck').checked = true;
                p2downloadDeviceInfoJSON();
                window.request = sent.find(m => m.action === 'getDeviceDetails');
                if (!request) throw new Error('details request missing');
                groupActionFunction();
                receiveDetails({action:'getDeviceDetails', type:'json', data:'details', requestId:request.requestId});
            });
            assert.equal(await h.page.evaluate(() => saved.length), 0);
            assert.deepEqual(await h.page.evaluate(() => Object.keys(checkedNodeids)), ['A']);
        } finally { await h.browser.close(); }
    });

    test(`${variant}: group action identifies hidden selected devices in its target scope`, async () => {
        const h = await fixture(variant);
        try {
            const text = await h.page.evaluate(() => {
                checkedNodeids = { A: true, HIDDEN: true };
                groupActionFunction();
                return Q('content').textContent;
            });
            assert.match(text, /hidden/i);
            assert.match(text, /A/);
            assert.match(text, /HIDDEN/);
        } finally { await h.browser.close(); }
    });

    test(`${variant}: large hidden selection remains reviewable without hiding operation control`, async () => {
        const h = await fixture(variant);
        try {
            const result = await h.page.evaluate(() => {
                checkedNodeids = Object.fromEntries(Array.from({length:80}, (_, i) => [`TARGET_${i}`, true]));
                groupActionFunction();
                const control = Q('d2groupop');
                const list = Q('content').querySelector('ul');
                const scope = list && list.parentElement;
                return { text: scope && scope.textContent, scroll: scope && scope.scrollHeight,
                    height: scope && scope.clientHeight, visible: !!control && control.getClientRects().length > 0 };
            });
            assert.match(result.text, /TARGET_0/);
            assert.match(result.text, /TARGET_79/);
            assert(result.scroll > result.height, 'large scope should be scrollable');
            assert(result.visible, 'operation control must remain visible');
        } finally { await h.browser.close(); }
    });

    test(`${variant}: custom device-bar action invalidates a pending export without retargeting hidden selections`, async () => {
        const h = await fixture(variant);
        try {
            const result = await h.page.evaluate(() => {
                checkedNodeids = { A: true, HIDDEN: true };
                openAction(105);
                Q('d2DevInfoDetailsCheck').checked = true;
                p2downloadDeviceInfoJSON();
                const request = sent.find(m => m.action === 'getDeviceDetails');
                if (!request) throw new Error('details request missing');
                Q('content').innerHTML = '<input class="DeviceCheckbox" value="devid_A" type="checkbox" checked>';
                customUIAction({srcElement:{id:'cui:test'}}, 'devicesbarbuttons');
                receiveDetails({action:'getDeviceDetails', type:'json', data:'details', requestId:request.requestId});
                return { saved: saved.length, selection: Object.keys(checkedNodeids), action: sent.find(m => m.action === 'uicustomevent') };
            });
            assert.equal(result.saved, 0, 'new custom action must invalidate the pending export');
            assert.deepEqual(result.selection.sort(), ['A', 'HIDDEN']);
            assert.deepEqual(result.action.selectedDevices, ['A']);
        } finally { await h.browser.close(); }
    });

    test(`${variant}: rights changes invalidate a pending delete`, async () => {
        const h = await fixture(variant);
        try {
            await h.page.evaluate(() => {
                openAction(101);
                rights = 0;
                callbacks.pop()();
            });
            assert.deepEqual(await h.page.evaluate(() => sent), []);
            assert.deepEqual(await h.page.evaluate(() => Object.keys(checkedNodeids)), ['A']);
        } finally { await h.browser.close(); }
    });
}
