'use strict';
// Uses the pinned Bootstrap and Playwright test dependencies by default.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { chromium } = require('playwright');
const bootstrap = process.env.BOOTSTRAP_JS || require.resolve('bootstrap/dist/js/bootstrap.bundle.min.js');
if (!fs.existsSync(bootstrap)) throw new Error('Bootstrap asset not found: ' + bootstrap);
const js = fs.readFileSync('modules/meshcentral/public/scripts/custom.js', 'utf8');
const template = fs.readFileSync('modules/meshcentral/views/default3.handlebars', 'utf8');
const add = js.slice(js.indexOf('    function ntField(label, inputHtml)'), js.indexOf('    function installAddDevicesEntry()'));
const show = template.slice(template.indexOf('        function showModal(modalId'), template.indexOf('        function copyAgentIdValue', template.indexOf('        function showModal(modalId')));
assert(add.includes('function ntShowAddDevicesDialog') && show.includes('function showModal'));

(async () => {
    const browser = await chromium.launch({ ...(process.env.CHROME ? { executablePath: process.env.CHROME } : {}), headless: true });
    try {
        const page = await browser.newPage();
        await page.setContent(`<!doctype html><style>
        .modal { display:none; position:fixed; inset:0; }
        .modal.show { display:block; }
        .fade { transition:opacity .15s linear; opacity:0; }
        .fade.show { opacity:1; }
        .modal-dialog { transition:transform .15s linear; }
        </style><button id="outside">outside</button>
        <div class="modal fade" id="xxAddAgentModal" tabindex="-1"><div class="modal-dialog" id="xxAddAgentModalConf"><div class="modal-content">
        <h5 id="xxAddAgentTitle"></h5><div id="dialog2"></div>
        <button id="idx_dlgOkButton">OK</button><button id="idx_dlgCancelButton">Cancel</button><button id="idx_dlgDeleteButton">Delete</button>
        </div></div></div>`);
        await page.addScriptTag({ path: bootstrap });
        await page.addScriptTag({ content: `
        var xxModal, xxdialogMode = 0, ntModalRevision = 0, ntNavigationRevision = 0, ntAddDialogOpening = false, delayed = false, pending, sent = [];
        function Q(id) { return document.getElementById(id); }
        function QE(id, enabled) { Q(id).disabled = !enabled; }
        function QV(id, visible) { Q(id).style.display = visible ? '' : 'none'; }
        function setModalContent(id, title, html) { ntModalRevision++; Q(id + 'Title').innerHTML = title; Q('dialog2').innerHTML = html; }
        function canManageWebApps() { return true; }
        function isFullAdminUser() { return true; }
        function loadWebAppGroups(cb) { if (delayed) pending = cb; else cb(); }
        function webAppGroupChecklistHtml() { return ''; }
        function escapeHtml(s) { return s; }
        function addHtmlFormFloating(label, input) { return '<div class="row"><div class="form-floating">' + input + '<label class="ms-2">' + label + '</label></div></div>'; }
        function postWebApps(data) { sent.push(data); }
        var meshserver = { send: function(data) { sent.push(data); } };
        ${show}
        ${add}
        ` });
        const waitShown = () => page.waitForFunction(() => document.querySelector('#xxAddAgentModal.show') && document.activeElement.id === 'dpAddDevType');
        await page.evaluate(() => ntShowAddDevicesDialog());
        await waitShown();
        assert.equal(await page.getAttribute('#xxAddAgentModal', 'aria-labelledby'), 'xxAddAgentTitle');
        assert.equal(await page.locator('#dpAddDevType').evaluate(el => el.labels[0].textContent), 'Type');
        await page.keyboard.press('Tab');
        assert.equal(await page.evaluate(() => document.querySelector('#xxAddAgentModal').contains(document.activeElement)), true);
        await page.evaluate(() => xxModal.hide());
        // Bootstrap removes .show immediately, but retains ownership until hidden.
        assert.equal(await page.evaluate(() => !Q('xxAddAgentModal').classList.contains('show') && !!xxModal), true);
        assert.equal(await page.evaluate(() => { const before = Q('dialog2').innerHTML, cb = Q('idx_dlgOkButton').onclick; ntShowAddDevicesDialog(); return before === Q('dialog2').innerHTML && cb === Q('idx_dlgOkButton').onclick; }), true);
        await page.waitForFunction(() => xxModal == null);
        // An independently-owned Bootstrap instance is also a reason to stop.
        assert.equal(await page.evaluate(() => {
            const instance = new bootstrap.Modal(Q('xxAddAgentModal'));
            const title = Q('xxAddAgentTitle').textContent;
            ntShowAddDevicesDialog();
            const unchanged = title === Q('xxAddAgentTitle').textContent && xxModal == null;
            instance.dispose();
            return unchanged;
        }), true);
        await page.evaluate(() => { delayed = true; ntShowAddDevicesDialog(); setModalContent('xxAddAgent', 'Other', '<input id="other">'); showModal('xxAddAgentModal', 'idx_dlgOkButton', () => { window.otherCalled = true; return false; }); });
        await page.waitForFunction(() => Q('xxAddAgentModal').classList.contains('show') && !xxModal._isTransitioning);
        await page.evaluate(() => pending());
        assert.equal(await page.locator('#xxAddAgentTitle').textContent(), 'Other');
        await page.click('#idx_dlgOkButton');
        assert.equal(await page.evaluate(() => window.otherCalled), true);
        await page.evaluate(() => xxModal.hide());
        await page.waitForFunction(() => xxModal == null);
        // A modal opened and closed while the request is pending still cancels it.
        await page.evaluate(() => { ntShowAddDevicesDialog(); setModalContent('xxAddAgent', 'Other again', '<input id="other">'); showModal('xxAddAgentModal', 'idx_dlgOkButton'); });
        await page.waitForFunction(() => Q('xxAddAgentModal').classList.contains('show') && !xxModal._isTransitioning);
        await page.evaluate(() => xxModal.hide());
        await page.waitForFunction(() => xxModal == null);
        await page.evaluate(() => pending());
        assert.equal(await page.locator('#xxAddAgentTitle').textContent(), 'Other again');
        await page.evaluate(() => { delayed = false; ntShowAddDevicesDialog(); });
        await waitShown();
        await page.evaluate(() => xxModal.hide());
        await page.waitForFunction(() => xxModal == null);
        // The listener is registered before show() even without a fade.
        await page.evaluate(() => { Q('xxAddAgentModal').classList.remove('fade'); ntShowAddDevicesDialog(); });
        await waitShown();
        await page.evaluate(() => xxModal.hide());
        await page.waitForFunction(() => xxModal == null);
        // A canceled show must not leave a handler that later steals focus.
        await page.evaluate(() => {
            const modal = Q('xxAddAgentModal');
            modal.addEventListener('show.bs.modal', event => event.preventDefault(), { once: true });
            ntShowAddDevicesDialog();
            if (xxModal !== null || bootstrap.Modal.getInstance(modal)) throw new Error('canceled show retained owner');
            setModalContent('xxAddAgent', 'Final', '<input id="final">');
            showModal('xxAddAgentModal', 'idx_dlgOkButton');
        });
        await page.waitForFunction(() => Q('xxAddAgentModal').classList.contains('show'));
        await page.waitForTimeout(250);
        assert.notEqual(await page.evaluate(() => document.activeElement.id), 'dpAddDevType');
        assert.equal(await page.evaluate(() => sent.length), 0);
        console.log('Add Devices real Bootstrap lifecycle tests passed (Bootstrap ' + await page.evaluate(() => bootstrap.Modal.VERSION) + ').');
    } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
