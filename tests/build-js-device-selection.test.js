'use strict';
// Real Chrome test: visible device-card selection mirrors native checkedNodeids.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const js = fs.readFileSync(path.join(__dirname, '../modules/meshcentral/public/scripts/custom.js'), 'utf8');
const chrome = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

const markup = `<!doctype html><html lang="en"><head><base href="http://fixture.invalid/"></head>
<body class="fullscreen">
<div id="masthead"><div class="masthead-left"></div><div class="masthead-right"></div></div>
<div id="container">
  <div id="page_leftbar"><nav class="nav flex-column">
    <a class="nav-link" id="LeftMenuMyDevices">Devices</a>
    <a class="nav-link" id="LeftMenuMyAccount">Account</a>
    <a class="nav-link" id="LeftMenuMyEvents">Events</a>
    <a class="nav-link" id="LeftMenuMyFiles">Files</a>
    <a class="nav-link" id="LeftMenuMyUsers">Users</a>
    <a class="nav-link" id="LeftMenuMyServer">Server</a>
  </nav></div>
  <div id="topbar"><table id="MainMenuSpan"><tr><td id="MainMenuMyDevices" class="topbar_td">My Devices</td></tr></table></div>
  <div id="column_l">
    <div id="p1">
      <div id="p1title"><div class="fs-4 fw-bold"><span class="nt-device-page-title">My Devices</span></div></div>
      <div id="devListToolbarSpan">
        <div id="devListToolbar">
          <input id="SelectAllButton" type="button" value="Select All" onclick="selectallButtonFunction();">
          <input id="GroupActionButton" type="button" value="Group Action" disabled>
          <input id="SearchInput" type="text">
          <select id="DevFilterSelect"><option value="0">All</option></select>
          <select id="viewselect"><option value="1" selected>Columns</option><option value="2">List</option><option value="3">Desktops</option><option value="5">Desktops</option></select>
          <select id="sortselect"><option>Group</option></select>
        </div>
      </div>
      <div id="xdevices">
        <div name="xxdevice1" id="xv1node/a" style="display:inline-block"><input class="DeviceCheckbox" type="checkbox" value="devid_node/a" onchange="p1devcheck(event)"></div>
        <div name="xxdevice1" id="xv1node/b" style="display:inline-block"><input class="DeviceCheckbox" type="checkbox" value="devid_node/b" onchange="p1devcheck(event)"></div>
      </div>
    </div>
    <div id="p4"><div id="p4title"><div class="fs-4 fw-bold">Users Account</div></div></div>
    <div id="p60"></div>
  </div>
  <div id="footer"></div>
</div>
<script>
  window.userinfo = { siteadmin: 4294967295, _id: 'user//admin', name: 'admin' };
  window.features = 0x08000000;
  window.xxcurrentView = 1;
  window.meshes = {};
  window.nodes = {
    'node/a': { _id: 'node/a', name: 'Alpha Host', conn: 1, rdp: true, nttype: 'windows', v: true },
    'node/b': { _id: 'node/b', name: 'Beta Host', conn: 0, rdp: true, nttype: 'windows', v: true }
  };
  window.meshserver = { send: function () {}, onMessage: function () {}, onStateChanged: function () {} };
  window.go = function (v) { window.xxcurrentView = v; };
  window.QV = function (id, visible) { var el = document.getElementById(id); if (el) el.style.display = visible ? '' : 'none'; };
  window.__details = [];
  window.gotoDevice = function (id, panel) { window.__details.push(id + ':' + panel); };
  window.checkedNodeids = {};
  window.bulkSelectionVersion = 0;
  window.noteBulkSelection = function () { window.bulkSelectionVersion++; };
  window.p1updateInfo = function () {
    window.noteBulkSelection();
    var checkcount = Object.keys(window.checkedNodeids).length;
    var button = document.getElementById('SelectAllButton');
    if (button) button.value = checkcount > 0 ? 'Select None' : 'Select All';
    var group = document.getElementById('GroupActionButton');
    if (group) group.disabled = checkcount === 0;
  };
  window.p1devcheck = function (e) {
    var target = e.srcElement || e.target;
    if (target.checked) window.checkedNodeids[target.value.substring(6)] = 1;
    else delete window.checkedNodeids[target.value.substring(6)];
    window.p1updateInfo();
  };
  window.selectallButtonFunction = function () {
    var elements = document.getElementsByClassName('DeviceCheckbox');
    var checkcount = Object.keys(window.checkedNodeids).length;
    for (var i = 0; i < elements.length; i++) elements[i].checked = (checkcount === 0);
    window.checkedNodeids = {};
    if (checkcount === 0) {
      var devdivs = document.getElementsByName('xxdevice' + document.getElementById('viewselect').value);
      for (var j = 0; j < devdivs.length; j++) {
        if ((devdivs[j].parentElement.attributes.style == null) || (devdivs[j].parentElement.attributes.style.value.indexOf('display') < 0)) {
          window.checkedNodeids[devdivs[j].id.substring(3)] = 1;
        }
      }
    }
    window.p1updateInfo();
  };
  window.uncheckAllDevices = function () {
    var elements = document.getElementsByClassName('DeviceCheckbox');
    for (var i = 0; i < elements.length; i++) elements[i].checked = false;
    window.checkedNodeids = {};
    window.noteBulkSelection();
  };
</script>
</body></html>`;

function cardState() {
    return Array.from(document.querySelectorAll('#ntDeviceCards .nt-device-card[data-nt-card-kind="device"]')).map(card => {
        const style = getComputedStyle(card);
        return {
            id: card.getAttribute('data-nt-card-id'),
            selected: card.classList.contains('is-selected'),
            attr: card.getAttribute('data-nt-selected'),
            pressed: card.getAttribute('aria-pressed'),
            outlineStyle: style.outlineStyle,
            outlineWidth: style.outlineWidth,
            outlineColor: style.outlineColor
        };
    });
}

test('Select All, individual native checkboxes and bulk deselection update visible card state without changing the selection model', async () => {
    const browser = await chromium.launch(fs.existsSync(chrome) ? { executablePath: chrome, headless: true } : { headless: true });
    try {
        const page = await browser.newPage({ viewport: { width: 1270, height: 900 } });
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        page.on('console', message => { if (message.type() === 'error') errors.push('console: ' + message.text()); });
        await page.route('http://fixture.invalid/**', route => {
            const url = new URL(route.request().url());
            if (url.pathname.endsWith('/ntwebapps.ashx')) return route.fulfill({ status: 200, contentType: 'application/json', body: '{"apps":[]}' });
            if (url.pathname.endsWith('/ntgroups.ashx')) return route.fulfill({ status: 200, contentType: 'application/json', body: '{"groups":[]}' });
            return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
        });
        await page.setContent(markup);
        await page.addScriptTag({ content: js });
        await page.waitForFunction(() => document.querySelectorAll('#ntDeviceCards .nt-device-card[data-nt-card-kind="device"]').length === 2, null, { timeout: 5000 });
        assert.equal(await page.evaluate(() => typeof window.ntSyncDeviceCardSelection), 'function');

        // No selection initially.
        const initial = await page.evaluate(cardState);
        assert.equal(initial.length, 2);
        for (const card of initial) {
            assert.equal(card.selected, false);
            assert.equal(card.attr, null);
            assert.equal(card.pressed, null);
            assert.equal(card.outlineStyle, 'none');
            assert.equal(card.outlineWidth, '3px', 'no inline outline is applied while unselected');
        }

        const cardCheckbox = page.getByRole('checkbox', { name: 'Select Alpha Host' });
        await cardCheckbox.check();
        assert.deepEqual(await page.evaluate(() => Object.keys(window.checkedNodeids)), ['node/a']);
        assert.equal(await page.locator('.DeviceCheckbox[value="devid_node/a"]').isChecked(), true);
        await cardCheckbox.uncheck();
        assert.deepEqual(await page.evaluate(() => Object.keys(window.checkedNodeids)), []);

        await page.locator('#SelectAllButton').click();
        await page.waitForFunction(() => Array.from(document.querySelectorAll('#ntDeviceCards .nt-device-card[data-nt-card-kind="device"]')).every(card => card.classList.contains('is-selected')), null, { timeout: 3000 });
        const afterSelectAll = await page.evaluate(() => ({
            cards: Array.from(document.querySelectorAll('#ntDeviceCards .nt-device-card[data-nt-card-kind="device"]')).map(card => {
                const style = getComputedStyle(card);
                return {
                    id: card.getAttribute('data-nt-card-id'),
                    selected: card.classList.contains('is-selected'),
                    attr: card.getAttribute('data-nt-selected'),
                    pressed: card.getAttribute('aria-pressed'),
                    outlineStyle: style.outlineStyle,
                    outlineWidth: style.outlineWidth,
                    outlineColor: style.outlineColor
                };
            }),
            selection: Object.keys(window.checkedNodeids).sort(),
            checkboxes: Array.from(document.querySelectorAll('.DeviceCheckbox')).map(cb => ({ value: cb.value, checked: cb.checked })),
            selectAllValue: document.getElementById('SelectAllButton').value,
            selectAllPressed: document.getElementById('SelectAllButton').getAttribute('aria-pressed'),
            groupDisabled: document.getElementById('GroupActionButton').disabled
        }));
        assert.deepEqual(afterSelectAll.selection, ['node/a', 'node/b'], 'native checkedNodeids stays authoritative');
        assert.deepEqual(afterSelectAll.checkboxes.map(cb => cb.checked), [true, true], 'hidden native checkboxes stay in sync');
        assert.equal(afterSelectAll.selectAllValue, 'Select None');
        assert.equal(afterSelectAll.selectAllPressed, 'true');
        assert.equal(afterSelectAll.groupDisabled, false);
        for (const card of afterSelectAll.cards) {
            assert.equal(card.selected, true, `${card.id} selected class`);
            assert.equal(card.attr, 'true', `${card.id} selected attribute`);
            assert.equal(card.pressed, null, `${card.id} has no invalid aria-pressed`);
            assert.equal(card.outlineStyle, 'solid', `${card.id} visible outline`);
            assert.equal(card.outlineWidth, '3px', `${card.id} visible outline width`);
            assert.equal(card.outlineColor, 'rgb(54, 87, 179)', `${card.id} visible outline color`);
        }

        // Unchecking one hidden native checkbox deselects only that card.
        await page.evaluate(() => {
            const cb = document.querySelector('input[value="devid_node/b"]');
            cb.click();
        });
        await page.waitForFunction(() => {
            const a = document.querySelector('[data-nt-card-id="node/a"]');
            const b = document.querySelector('[data-nt-card-id="node/b"]');
            return a && b && a.classList.contains('is-selected') && !b.classList.contains('is-selected');
        }, null, { timeout: 3000 });
        const afterUncheck = await page.evaluate(() => ({
            cards: Array.from(document.querySelectorAll('#ntDeviceCards .nt-device-card[data-nt-card-kind="device"]')).map(card => ({
                id: card.getAttribute('data-nt-card-id'),
                selected: card.classList.contains('is-selected'),
                attr: card.getAttribute('data-nt-selected'),
                pressed: card.getAttribute('aria-pressed'),
                outline: card.style.outline
            })),
            selection: Object.keys(window.checkedNodeids).sort(),
            selectAllPressed: document.getElementById('SelectAllButton').getAttribute('aria-pressed')
        }));
        assert.deepEqual(afterUncheck.selection, ['node/a']);
        assert.deepEqual(afterUncheck.cards, [
            { id: 'node/a', selected: true, attr: 'true', pressed: null, outline: '3px solid var(--connect-action, #3657b3)' },
            { id: 'node/b', selected: false, attr: null, pressed: null, outline: '' }
        ]);
        assert.equal(afterUncheck.selectAllPressed, 'true');

        // Selected card still opens device details; selection does not hijack card actions.
        await page.locator('[data-nt-card-id="node/a"] [data-nt-card-action="primary-details"]').click();
        assert.deepEqual(await page.evaluate(() => window.__details), ['node/a:10']);
        assert.deepEqual(await page.evaluate(() => Object.keys(window.checkedNodeids).sort()), ['node/a'], 'card click does not alter selection');

        // Card rebuild from node data preserves the selected state.
        await page.evaluate(() => { window.nodes['node/a'].name = 'Alpha Host Renamed'; });
        await page.waitForFunction(() => {
            const name = document.querySelector('[data-nt-card-id="node/a"] .nt-device-name');
            return name && name.textContent === 'Alpha Host Renamed';
        }, null, { timeout: 5000 });
        const afterRebuild = await page.evaluate(cardState);
        assert.equal(afterRebuild[0].selected, true, 'selection survives card rebuild');
        assert.equal(afterRebuild[1].selected, false);

        // Bulk deselection clears cards through noteBulkSelection.
        await page.evaluate(() => window.uncheckAllDevices());
        await page.waitForFunction(() => Array.from(document.querySelectorAll('#ntDeviceCards .nt-device-card[data-nt-card-kind="device"]')).every(card => !card.classList.contains('is-selected')), null, { timeout: 3000 });
        const afterBulkClear = await page.evaluate(() => ({
            selection: Object.keys(window.checkedNodeids),
            cards: Array.from(document.querySelectorAll('#ntDeviceCards .nt-device-card[data-nt-card-kind="device"]')).map(card => ({
                id: card.getAttribute('data-nt-card-id'),
                selected: card.classList.contains('is-selected'),
                attr: card.getAttribute('data-nt-selected'),
                pressed: card.getAttribute('aria-pressed')
            }))
        }));
        assert.deepEqual(afterBulkClear.selection, []);
        assert.deepEqual(afterBulkClear.cards, [
            { id: 'node/a', selected: false, attr: null, pressed: null },
            { id: 'node/b', selected: false, attr: null, pressed: null }
        ]);

        // Select All again selects and then toggles the full selection off via the native button.
        await page.locator('#SelectAllButton').click();
        await page.waitForFunction(() => document.getElementById('SelectAllButton').value === 'Select None' && Array.from(document.querySelectorAll('.nt-device-card[data-nt-card-kind="device"]')).every(card => card.classList.contains('is-selected')), null, { timeout: 3000 });
        await page.locator('#SelectAllButton').click();
        await page.waitForFunction(() => document.getElementById('SelectAllButton').value === 'Select All' && Array.from(document.querySelectorAll('.nt-device-card[data-nt-card-kind="device"]')).every(card => !card.classList.contains('is-selected')), null, { timeout: 3000 });
        assert.equal(await page.evaluate(() => document.getElementById('SelectAllButton').getAttribute('aria-pressed')), 'false');
        assert.deepEqual(errors, []);
        await page.close();
    } finally {
        await browser.close();
    }
});
