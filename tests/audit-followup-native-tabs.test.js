'use strict';
// Real Chrome tests for native topbar submenu tab semantics and summary tab state.
// Uses generated template markup and the real template go()/custom.js sections.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const root = path.join(__dirname, '..');
const customJs = fs.readFileSync(path.join(root, 'modules/meshcentral/public/scripts/custom.js'), 'utf8');
const chrome = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

const variants = [
    { name: 'default3', file: path.join(root, 'modules/meshcentral/views/default3.handlebars') },
    { name: 'default3-min', file: path.join(root, 'modules/meshcentral/views/default3-min.handlebars') }
];

const panels = {
    3: 'EventsLive', 4: 'UsersGeneral', 10: 'MainDev', 11: 'MainDevDesktop',
    12: 'MainDevTerminal', 13: 'MainDevFiles', 14: 'MainDevAmt', 15: 'MainDevConsole',
    16: 'MainDevEvents', 17: 'MainDevInfo', 18: 'MainDevApps', 19: 'MainDevPlugins',
    20: 'MeshGeneral', 21: 'MeshSummary', 30: 'UserGeneral', 31: 'UserEvents',
    6: 'ServerGeneral', 40: 'ServerStats', 41: 'ServerTrace', 42: 'ServerPlugins',
    50: 'UsersGroups', 52: 'UsersRecordings', 60: 'EventsReport', 115: 'ServerConsole'
};
const tabIds = Object.values(panels);
const tablistIds = ['EventsSubMenu', 'MainSubMenu', 'MeshSubMenu', 'ServerSubMenu', 'UserSubMenu', 'UsersSubMenu'];

function extractTopbar(source) {
    const start = source.indexOf('<div id=topbar');
    assert(start >= 0, 'topbar markup exists');
    const rest = source.slice(start);
    const end = rest.search(/<div id="?column_l\b/);
    assert(end > 0, 'column_l follows topbar');
    return rest.slice(0, end);
}

function extractGo(source) {
    const start = source.indexOf('function go(');
    assert(start >= 0, 'go function exists');
    const end = source.indexOf('function updatePluginList(', start);
    assert(end > start, 'go function end');
    return source.slice(start, end)
        .replace(/\{\{\{domainurl\}\}\}/g, '/')
        .replace(/\{\{\{currentNode\}\}\}/g, '')
        .replace(/\{\{currentNode\}\}/g, '')
        .replace(/\{\{\{extitle\}\}\}/g, 'Test');
}

function fixtureScript(goCode) {
    return `
        var features = 0x08000000, features2 = 0, features3 = 0, xxdialogMode = 0, xxcurrentView = -1;
        var ntNavigationRevision = 0, autoPreviewGeneration = 0;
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
        function setModalContent() {}
        function showModal() {}
        function setSessionActivity() {}
        function Q(id) { return document.getElementById(id); }
        function QV(id, v) { var el = document.getElementById(id); if (el) el.style.display = v ? '' : 'none'; }
        function QC(id) { var el = document.getElementById(id); return { add: function (c) { if (el) el.classList.add(c); }, remove: function (c) { if (el) el.classList.remove(c); } }; }
        function QS(id) { return document.getElementById(id).style; }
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
        ${goCode}
        window.__fixture = {
            go: function (view) { go(view); },
            state: function () {
                var tabs = Array.from(document.querySelectorAll('#topbar td[role="tab"]'));
                return {
                    roles: tabs.map(function (t) { return t.getAttribute('role'); }),
                    selected: tabs.filter(function (t) { return t.getAttribute('aria-selected') === 'true'; }).map(function (t) { return t.id; }),
                    visibleSelected: tabs.filter(function (t) { return t.getAttribute('aria-selected') === 'true' && t.getClientRects().length > 0; }).map(function (t) { return t.id; }),
                    active: tabs.filter(function (t) { return t.classList.contains('style3sel'); }).map(function (t) { return t.id; }),
                    mismatched: tabs.filter(function (t) { return (t.getAttribute('aria-selected') === 'true') !== t.classList.contains('style3sel'); }).map(function (t) { return t.id; }),
                    aria: Object.fromEntries(tabs.map(function (t) { return [t.id, t.getAttribute('aria-selected')]; }))
                };
            }
        };
    `;
}

test('native topbar submenu tabs expose tab roles and go() keeps aria-selected in sync', async () => {
    const browser = await chromium.launch(fs.existsSync(chrome) ? { executablePath: chrome, headless: true } : { headless: true });
    try {
        for (const variant of variants) {
            const source = fs.readFileSync(variant.file, 'utf8');
            const topbar = extractTopbar(source);
            const goCode = extractGo(source);
            const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
            const errors = [];
            page.on('pageerror', error => errors.push(error.message));
            try {
                await page.setContent(`<!doctype html><html lang="en"><body>${topbar}<div id="column_l"></div></body></html>`);
                await page.addScriptTag({ content: fixtureScript(goCode) });

                const initial = await page.evaluate(() => window.__fixture.state());
                assert.equal(initial.roles.length, tabIds.length, `${variant.name} 24 native submenu tabs`);
                assert.deepEqual(initial.roles, tabIds.map(() => 'tab'), `${variant.name} all submenu tabs have role=tab`);
                assert.deepEqual(initial.selected, [], `${variant.name} no initial aria-selected=true`);
                assert.deepEqual(initial.active, [], `${variant.name} no initial style3sel`);
                for (const id of tabIds) assert.equal(initial.aria[id], 'false', `${variant.name} #${id} initial aria-selected=false`);
                const containers = await page.evaluate(() => Array.from(document.querySelectorAll('#topbar table[role="tablist"]')).map(t => t.id).sort());
                assert.deepEqual(containers, tablistIds, `${variant.name} submenu containers are tablists`);

                // Every native submenu tab updates aria-selected with go().
                for (const [view, id] of Object.entries(panels)) {
                    await page.evaluate(v => window.__fixture.go(v), Number(view));
                    const state = await page.evaluate(() => window.__fixture.state());
                    assert.deepEqual(state.selected, [id], `${variant.name} view ${view} aria-selected`);
                    assert.deepEqual(state.visibleSelected, [id], `${variant.name} view ${view} selected tab is visible`);
                    assert.deepEqual(state.active, [id], `${variant.name} view ${view} style3sel`);
                    assert.deepEqual(state.mismatched, [], `${variant.name} view ${view} aria matches style3sel`);
                }
                for (const view of [1, 2, 5]) {
                    await page.evaluate(v => window.__fixture.go(v), view);
                    const state = await page.evaluate(() => window.__fixture.state());
                    assert.deepEqual(state.selected, [], `${variant.name} view ${view} clears selection`);
                    assert.deepEqual(state.active, [], `${variant.name} view ${view} clears active class`);
                }

                // Click My Server then General/Stats/Console/Trace.
                await page.locator('#MainMenuMyServer').click();
                assert.equal(await page.getByRole('tablist').count(), 1, `${variant.name} visible server tablist`);
                assert.equal(await page.getByRole('tab').count(), 5, `${variant.name} visible server tabs`);
                let state = await page.evaluate(() => window.__fixture.state());
                assert.deepEqual(state.selected, ['ServerGeneral'], `${variant.name} click My Server selects General`);
                assert.deepEqual(state.active, ['ServerGeneral'], `${variant.name} click My Server active class`);
                for (const id of ['ServerStats', 'ServerConsole', 'ServerTrace', 'ServerGeneral']) {
                    await page.locator('#' + id).click();
                    state = await page.evaluate(() => window.__fixture.state());
                    assert.deepEqual(state.selected, [id], `${variant.name} click ${id} aria-selected`);
                    assert.deepEqual(state.visibleSelected, [id], `${variant.name} click ${id} visible`);
                    assert.deepEqual(state.active, [id], `${variant.name} click ${id} style3sel`);
                    assert.deepEqual(state.mismatched, [], `${variant.name} click ${id} in sync`);
                }

                // Click Events then Reports/Events; the Events submenu is visible in both views.
                await page.locator('#MainMenuMyEvents').click();
                assert.equal(await page.getByRole('tablist').count(), 1, `${variant.name} visible events tablist`);
                assert.equal(await page.getByRole('tab').count(), 2, `${variant.name} visible events tabs`);
                state = await page.evaluate(() => window.__fixture.state());
                assert.deepEqual(state.selected, ['EventsLive'], `${variant.name} click Events selects Events`);
                for (const id of ['EventsReport', 'EventsLive']) {
                    await page.locator('#' + id).click();
                    state = await page.evaluate(() => window.__fixture.state());
                    assert.deepEqual(state.selected, [id], `${variant.name} click ${id} aria-selected`);
                    assert.deepEqual(state.visibleSelected, [id], `${variant.name} click ${id} visible`);
                    assert.deepEqual(state.active, [id], `${variant.name} click ${id} style3sel`);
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

test('custom.js summary tabs keep role=tab and aria-selected aligned with style3sel', async () => {
    const summaryStart = customJs.indexOf('/* ============================================================\n   NTCD Summary view:');
    const summaryEnd = customJs.indexOf('/* Hide top navigation tabs/', summaryStart);
    assert(summaryStart >= 0 && summaryEnd > summaryStart, 'summary section exists');
    const summaryCode = customJs.slice(summaryStart, summaryEnd);
    const browser = await chromium.launch(fs.existsSync(chrome) ? { executablePath: chrome, headless: true } : { headless: true });
    try {
        for (const variant of variants) {
            const source = fs.readFileSync(variant.file, 'utf8');
            const topbar = extractTopbar(source);
            const goCode = extractGo(source);
            const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
            const errors = [];
            page.on('pageerror', error => errors.push(error.message));
            try {
                await page.setContent(`<!doctype html><html lang="en"><body>${topbar}<div id="column_l"></div><div id="p4"></div><div id="p60"></div><a id="LeftMenuMyEvents"></a><a id="MainMenuMyEvents"></a></body></html>`);
                await page.addScriptTag({ content: fixtureScript(goCode) });
                await page.addScriptTag({ content: summaryCode });
                await page.waitForFunction(() => !!document.getElementById('EventsSummary'), null, { timeout: 5000 });

                const summaryState = () => page.evaluate(() => {
                    const ids = ['EventsSummary', 'EventsLive', 'EventsReport'];
                    return {
                        roles: Object.fromEntries(ids.map(id => [id, document.getElementById(id).getAttribute('role')])),
                        aria: Object.fromEntries(ids.map(id => [id, document.getElementById(id).getAttribute('aria-selected')])),
                        active: ids.filter(id => document.getElementById(id).classList.contains('style3sel')),
                        selected: Array.from(document.querySelectorAll('#EventsSubMenu [aria-selected="true"]')).map(el => el.id),
                        visibleSelected: Array.from(document.querySelectorAll('#EventsSubMenu [aria-selected="true"]')).filter(el => el.getClientRects().length > 0).map(el => el.id),
                        mismatched: ids.filter(id => {
                            const el = document.getElementById(id);
                            return (el.getAttribute('aria-selected') === 'true') !== el.classList.contains('style3sel');
                        }),
                        tabCount: document.querySelectorAll('[role="tab"]').length,
                        submenuParent: document.getElementById('EventsSubMenuSpan').parentNode.id,
                        submenuDisplay: document.getElementById('EventsSubMenuSpan').style.display
                    };
                });

                let state = await summaryState();
                assert.deepEqual(state.roles, { EventsSummary: 'tab', EventsLive: 'tab', EventsReport: 'tab' }, `${variant.name} summary tabs have role=tab`);
                assert.deepEqual(state.aria, { EventsSummary: 'false', EventsLive: 'false', EventsReport: 'false' }, `${variant.name} summary tabs initially unselected`);
                assert.deepEqual(state.active, [], `${variant.name} summary tabs initially inactive`);
                assert.equal(state.tabCount, tabIds.length + 1, `${variant.name} summary tab added to native tabs`);
                assert.equal(state.submenuParent, 'column_l', `${variant.name} summary tabs live in column_l`);

                await page.evaluate(() => go(1));
                state = await summaryState();
                assert.deepEqual(state.selected, [], `${variant.name} view 1 clears summary tabs`);

                // Enter the Events submenu, then click Summary/Events/Report.
                await page.evaluate(() => go(3));
                assert.equal(await page.getByRole('tablist').count(), 1, `${variant.name} Chrome exposes events tablist`);
                assert.equal(await page.getByRole('tab').count(), 3, `${variant.name} Chrome exposes summary, events and report tabs`);
                assert.equal(await page.getByRole('tab', { name: 'Summary' }).count(), 1, `${variant.name} Chrome exposes named Summary tab`);
                state = await summaryState();
                assert.deepEqual(state.selected, ['EventsLive'], `${variant.name} view 3 selects Events`);
                assert.deepEqual(state.active, ['EventsLive'], `${variant.name} view 3 style3sel Events`);

                await page.locator('#EventsSummary').click();
                state = await summaryState();
                assert.deepEqual(state.selected, ['EventsSummary'], `${variant.name} click Summary aria-selected`);
                assert.deepEqual(state.visibleSelected, ['EventsSummary'], `${variant.name} click Summary visible`);
                assert.deepEqual(state.active, ['EventsSummary'], `${variant.name} click Summary style3sel`);
                assert.deepEqual(state.mismatched, [], `${variant.name} click Summary in sync`);
                assert.notEqual(state.submenuDisplay, 'none', `${variant.name} Summary keeps Events submenu visible`);

                await page.locator('#EventsLive').click();
                state = await summaryState();
                assert.deepEqual(state.selected, ['EventsLive'], `${variant.name} click Events aria-selected`);
                assert.deepEqual(state.visibleSelected, ['EventsLive'], `${variant.name} click Events visible`);
                assert.deepEqual(state.active, ['EventsLive'], `${variant.name} click Events style3sel`);

                await page.locator('#EventsReport').click();
                state = await summaryState();
                assert.deepEqual(state.selected, ['EventsReport'], `${variant.name} click Report aria-selected`);
                assert.deepEqual(state.visibleSelected, ['EventsReport'], `${variant.name} click Report visible`);
                assert.deepEqual(state.active, ['EventsReport'], `${variant.name} click Report style3sel`);
                assert.deepEqual(state.mismatched, [], `${variant.name} click Report in sync`);

                await page.evaluate(() => go(1));
                state = await summaryState();
                assert.deepEqual(state.selected, [], `${variant.name} leaving Events clears aria-selected`);
                assert.deepEqual(state.active, [], `${variant.name} leaving Events clears style3sel`);
                assert.equal(state.submenuDisplay, 'none', `${variant.name} leaving Events hides submenu`);
                assert.deepEqual(errors, [], `${variant.name} summary fixture has no page errors`);
            } finally {
                await page.close();
            }
        }
    } finally {
        await browser.close();
    }
});
