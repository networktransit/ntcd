'use strict';
// Uses the pinned Bootstrap and Playwright test dependencies; no server mutations.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { execFileSync } = require('node:child_process');
const { chromium } = require('playwright');
const bootstrap = process.env.BOOTSTRAP_JS || require.resolve('bootstrap/dist/js/bootstrap.bundle.min.js');
if (!fs.existsSync(bootstrap)) throw new Error('Bootstrap asset not found: ' + bootstrap);
const js = fs.readFileSync('modules/meshcentral/public/scripts/custom.js', 'utf8');
const template = fs.readFileSync(process.env.TEMPLATE_VARIANT === 'min' ? 'modules/meshcentral/views/default3-min.handlebars' : 'modules/meshcentral/views/default3.handlebars', 'utf8');
const functions = js.slice(js.indexOf('    var ntWebApps = []'), js.indexOf('    function installAddDevicesEntry()'));
const setContent = template.slice(template.indexOf('function setModalContent('), template.indexOf('function showModal('));
const show = template.slice(template.indexOf('function showModal('), template.indexOf('function copyAgentIdValue(', template.indexOf('function showModal(')));
const dialogMode = template.slice(template.indexOf('function setDialogMode('), template.indexOf('function dialogclose(', template.indexOf('function setDialogMode(')));
function sectionAfter(marker) {
    const begin = js.indexOf('(function () {', js.indexOf(marker));
    const end = js.indexOf('\n}());', begin);
    assert(begin >= 0 && end > begin);
    return js.slice(begin, end + '\n}());'.length);
}
const userGroups = sectionAfter('User account -> Access Groups.');
const groupApi = sectionAfter('NTCD Access Groups shared API + admin UI.');
const groupDevices = js.slice(js.indexOf('    function openGroupDevicesDialog(gid)'), js.indexOf('    function bindGroupsSection(', js.indexOf('    function openGroupDevicesDialog(gid)')));
// closeAddModal takes an ownership token; select the first (vault) implementation.
const vaultCloseStart = js.indexOf('    function closeAddModal(owner)');
const vaultCloseFunction = js.slice(vaultCloseStart, js.indexOf('    function api(method, body, cb)', vaultCloseStart));
const vaultDialogs = js.slice(js.indexOf('    function openPolicyDialog()'), js.indexOf('    function startDiscovery()', js.indexOf('    function openPolicyDialog()')));
assert(functions.includes('function ntShowAddDevicesDialog') && show.includes('function showModal'));
(async () => {
    const browser = await chromium.launch({ ...(process.env.CHROME ? { executablePath: process.env.CHROME } : {}), headless: true });
    try {
        const page = await browser.newPage();
        await page.setContent(`<!doctype html><style>.modal{display:none;position:fixed;inset:0}.modal.show{display:block}.fade{transition:opacity .1s linear;opacity:0}.fade.show{opacity:1}.modal-dialog{transition:transform .1s linear}</style>
        <div id="uiMenu"></div><div id="dialog"></div><div id="id_dialogclose"></div><div id="idx_dlgButtonBar"></div><div id="idx_dlgMoreButtons"></div><div id="id_dialogOptions"></div><div id="id_dialogMessage"></div>
        <div id="xxAddAgentModal" class="modal fade" tabindex="-1"><div class="modal-dialog" id="xxAddAgentModalConf"><h5 id="xxAddAgentTitle"></h5>${Array.from({length:23}, (_, i) => `<div id="dialog${i + 1}"></div>`).join('')}<button id="idx_dlgOkButton">OK</button><button id="idx_dlgCancelButton">Cancel</button><button id="idx_dlgDeleteButton">Delete</button></div></div>`);
        await page.addScriptTag({ path: bootstrap });
        await page.addScriptTag({ content: `
        var xxModal, xxdialogMode = 0, ntModalRevision = 0, ntNavigationRevision = 0, ntAddDialogOpening = false, lastSignature = '';
        var userinfo = { siteadmin: 4294967295 }, groupQueue = [], xhrQueue = [];
        var ntAccessGroups = { fetchGroups: cb => groupQueue.push(cb) };
        function Q(id) { return document.getElementById(id); }
        function QH(id, html) { Q(id).innerHTML = html; }
        function QE(id, enabled) { Q(id).disabled = !enabled; }
        function QV(id, visible) { Q(id).style.display = visible ? '' : 'none'; }
        function setSessionActivity() {}
        function MoreToggle() {}
        ${setContent}
        ${dialogMode}
        function refresh() {}
        function escapeText(s) { return String(s); }
        window.confirm = () => true;
        window.XMLHttpRequest = function () {
            this.open = (method, url) => { this.method = method; this.url = url; };
            this.setRequestHeader = () => {};
            this.send = () => xhrQueue.push(this);
        };
        function finishXhr(index, apps) { const x = xhrQueue.splice(index, 1)[0]; x.responseText = JSON.stringify({apps}); x.onload(); }
        ${show}
        ${functions}
        ` });
        const ready = () => page.waitForFunction(() => xxModal && !xxModal._isTransitioning && document.querySelector('#xxAddAgentModal.show'));
        const close = async () => { await page.evaluate(() => xxModal.hide()); await page.waitForFunction(() => xxModal == null); };
        const add = async () => {
            await page.evaluate(() => { ntShowAddDevicesDialog(); groupQueue.pop()([]); });
            await ready();
            await page.fill('#dpAddDevIp', 'example');
        };
        const checkAdd = async () => {
            assert.equal(await page.locator('#xxAddAgentTitle').textContent(), 'Add Devices');
            assert.equal(await page.locator('#dpAddDevIp').inputValue(), 'example');
        };
        // A stale groups response must not replace the newly opened Add Devices dialog.
        await page.evaluate(() => renderWebAppGroupsDialog({ id:'a', name:'App', groups:[] }));
        await add();
        await page.evaluate(() => groupQueue.shift()([{id:'g',name:'Group'}]));
        await checkAdd();
        await close();
        // General delete must not hide whatever dialog owns the modal later.
        await page.evaluate(() => openWebAppGeneral({ id:'a', name:'App', url:'https://example.invalid' }));
        await ready();
        await page.click('#ntWebAppGeneralDelete');
        await close();
        await add();
        await page.evaluate(() => finishXhr(0, []));
        await checkAdd();
        await close();
        // List delete completion must not rerender over a newer owner.
        await page.evaluate(() => { ntWebApps = [{id:'a',name:'App',url:'https://example.invalid'}]; renderWebAppsDialog(); });
        await ready();
        await page.click('[data-nt-web-del]');
        await close();
        await add();
        await page.evaluate(() => finishXhr(0, []));
        await checkAdd();
        await close();
        // Pending Add Devices is invalidated by an away-and-back navigation generation.
        await page.evaluate(() => { ntShowAddDevicesDialog(); ntNavigationRevision++; ntNavigationRevision++; groupQueue.pop()([]); });
        assert.equal(await page.evaluate(() => xxModal == null), true);
        // Initial list fetch is also invalidated when navigation changes.
        await page.evaluate(() => { openWebAppsDialog(); groupQueue.pop()([]); ntNavigationRevision++; finishXhr(0, []); });
        assert.equal(await page.evaluate(() => xxModal == null), true);
        // A prevented Bootstrap show must release the shared instance itself.
        await page.evaluate(() => {
            Q('xxAddAgentModal').addEventListener('show.bs.modal', e => e.preventDefault(), {once:true});
            ntShowAddDevicesDialog(); groupQueue.pop()([]);
        });
        assert.equal(await page.evaluate(() => xxModal == null && !bootstrap.Modal.getInstance(Q('xxAddAgentModal'))), true);
        // Native code can set the legacy mode after installing the OK handler.
        await page.evaluate(() => {
            setModalContent('xxAddAgent', 'Native', '<p>Native dialog</p>');
            showModal('xxAddAgentModal', 'idx_dlgOkButton');
            setDialogMode(2, 'Native', 3);
        });
        await ready();
        await page.click('#idx_dlgOkButton');
        await page.waitForFunction(() => xxModal == null);
        // A response during backdrop fade, before .show, must not be discarded.
        assert.equal(await page.evaluate(() => {
            ntActivityApp = 'a'; ntActivityRaw = false;
            renderActivityView();
            const early = !Q('xxAddAgentModal').classList.contains('show') && xxModal._isShown;
            const request = xhrQueue.pop();
            request.responseText = JSON.stringify({ sessions: [] });
            request.onload();
            return early && Q('ntWebActivityBody').textContent.includes('No sessions');
        }), true);
        await ready();
        await close();
        await page.evaluate(() => { ntActivityApp = null; });
        // A throw after Bootstrap queued the backdrop callback must not leave a
        // lock or let the late callback use the disposed instance.
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        await page.evaluate(() => {
            const proto = bootstrap.Modal.prototype, original = proto.show;
            proto.show = function () { original.call(this); throw new Error('test'); };
            try { setModalContent('xxAddAgent', 'Failure', '<p>test</p>'); showModal('xxAddAgentModal', 'idx_dlgOkButton'); }
            catch (e) { if (e.message !== 'test') throw e; }
            finally { proto.show = original; }
        });
        await page.waitForFunction(() => xxModal == null);
        await page.waitForTimeout(250);
        assert.equal(await page.evaluate(() => !document.body.classList.contains('modal-open') && !document.querySelector('.modal-backdrop')), true);
        assert.deepEqual(errors, []);
        // Intentional list -> groups -> list transition keeps the same owner.
        await page.evaluate(() => { ntWebApps = [{id:'a',name:'App',url:'https://example.invalid'}]; renderWebAppsDialog(); });
        await ready();
        await page.click('[data-nt-web-groups]');
        await page.evaluate(() => groupQueue.pop()([{id:'g',name:'Group'}]));
        assert.equal(await page.locator('#xxAddAgentTitle').textContent(), 'Assign Web Application Groups');
        await page.click('#idx_dlgOkButton');
        await page.evaluate(() => finishXhr(0, [{id:'a',name:'App',url:'https://example.invalid'}]));
        assert.equal(await page.locator('#xxAddAgentTitle').textContent(), 'Web Applications');
        assert.equal(await page.evaluate(() => !!xxModal), true);
        await close();
        // Load the actual group-manager and account-access callbacks, not a
        // reimplementation. Only network and periodic UI installation are faked.
        await page.addScriptTag({ content: `
        window.ntAccessGroups = null;
        window.meshserver = { sent: [], send: function (cmd) { this.sent.push(cmd); } };
        var savedInterval = window.setInterval;
        window.setInterval = function (fn) { fn(); return 0; };
        ${groupApi}
        ${userGroups}
        window.setInterval = savedInterval;
        function finishGroup(index, groups) {
            const x = xhrQueue.splice(index, 1)[0]; x.status = 200;
            x.responseText = JSON.stringify({groups}); x.onload();
        }
        function allNodes() { return []; }
        ${groupDevices}
        ` });
        const addWithApi = async () => {
            await page.evaluate(() => { ntShowAddDevicesDialog(); finishGroup(xhrQueue.length - 1, []); });
            await ready();
            await page.fill('#dpAddDevIp', 'example');
        };
        await page.evaluate(() => ntAssignDeviceGroups({_id:'node/a',name:'Device'}));
        await addWithApi();
        await page.evaluate(() => finishGroup(0, []));
        await checkAdd();
        await close();
        await page.evaluate(() => ntAccessGroups.openGroupManager());
        await addWithApi();
        await page.evaluate(() => finishGroup(0, []));
        await checkAdd();
        await close();
        await page.evaluate(() => openGroupDevicesDialog('ugrp/a'));
        await addWithApi();
        await page.evaluate(() => finishGroup(0, [{id:'ugrp/a',name:'Group'}]));
        await checkAdd();
        await close();
        // A click during an occupied modal must not install an unowned retry.
        await addWithApi();
        await page.evaluate(() => openGroupDevicesDialog('ugrp/a'));
        await page.waitForTimeout(450);
        await checkAdd();
        await close();
        // The real assignment callback may reopen its own dialog on failure,
        // but may not retry after a newer dialog takes ownership.
        const group = [{id:'ugrp/a',name:'Group',nodes:[],users:[]}];
        await page.evaluate(group => { ntAssignDeviceGroups({_id:'node/a',name:'Device'}); finishGroup(0, group); }, group);
        await ready();
        await page.check('input[name="ntDeviceGroup"]');
        await page.click('#idx_dlgOkButton');
        await page.evaluate(() => {
            const command = meshserver.sent.pop();
            meshserver.onMessage(null, {responseid:command.responseid, result:'failed'});
            finishGroup(0, [{id:'ugrp/a',name:'Group',nodes:[],users:[]}]);
        });
        assert.match(await page.locator('#dialog2').innerText(), /Some assignments failed/);
        await page.check('input[name="ntDeviceGroup"]');
        await page.click('#idx_dlgOkButton');
        await close();
        await addWithApi();
        await page.evaluate(() => {
            const command = meshserver.sent.pop();
            meshserver.onMessage(null, {responseid:command.responseid, result:'failed'});
        });
        await checkAdd();
        assert.equal(await page.evaluate(() => xhrQueue.length), 0);
        await close();
        await page.evaluate(() => {
            window.currentUser = {_id:'user/test/alice',name:'Alice'};
            const title = document.createElement('div'); title.id = 'p30title';
            title.innerHTML = '<span id="p30userName"></span>'; document.body.appendChild(title);
        });
        // User-access installer registers itself on its interval.
        await page.addScriptTag({ content: `window.setInterval = function(fn){ fn(); return 0; }; ${userGroups} window.setInterval = savedInterval;` });
        await page.click('#ntUserAccessGroups');
        await addWithApi();
        await page.evaluate(() => finishGroup(0, []));
        await checkAdd();
        await close();
        // Real vault reveal and save callbacks receive deferred fake responses.
        await page.addScriptTag({ content: `
        var state = {data:{}}, vaultCallbacks = [];
        function esc(s) { return String(s == null ? '' : s); }
        function rotationsData() { return {}; }
        function api(method, body, cb) { vaultCallbacks.push(cb); }
        function setNotice() {}
        function load() {}
        ${vaultCloseFunction}
        ${vaultDialogs}
        ` });
        await page.evaluate(() => showReveal({id:'example'}));
        await addWithApi();
        await page.evaluate(() => vaultCallbacks.shift()(null, {secret:{name:'dummy'}}));
        await checkAdd();
        await close();
        await page.evaluate(() => openPolicyDialog());
        await ready();
        await page.click('#idx_dlgOkButton');
        await close();
        await addWithApi();
        await page.evaluate(() => vaultCallbacks.shift()(null, {}));
        await checkAdd();
        await close();
        console.log('Web Application ownership tests passed with Bootstrap ' + await page.evaluate(() => bootstrap.Modal.VERSION) + '.');
    } finally { await browser.close(); }
})().then(() => {
    // The normal suite must cover both checked-in templates, not just whichever
    // one was selected by the caller.
    if (!process.env.TEMPLATE_VARIANT) {
        execFileSync(process.execPath, [__filename], {
            env: { ...process.env, TEMPLATE_VARIANT: 'min' }, stdio: 'inherit', timeout: 60000
        });
    }
}).catch(err => { console.error(err); process.exitCode = 1; });
