'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const src = fs.readFileSync(path.join(__dirname, '../modules/meshcentral/public/scripts/custom.js'), 'utf8');
const chrome = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

function sourceFunction(part, name) {
    const start = part.indexOf('    function ' + name + '(');
    const end = part.indexOf('\n    }', start);
    assert(start >= 0 && end > start, name);
    return part.slice(start, end + 6);
}

const panels = [
    { id: 'ntSessionPolicyPanel', stubs: `
        var state = { open: false, selected: {} };
        function ensurePanel() { return document.getElementById(PANEL_ID); }
        function requestGlobalPolicy() {}
        function loadPolicyGroups() {}
        function hookServerMessages() {}
        function renderPanel() {}
    ` },
    { id: 'ntLiveSessionsPanel', stubs: `
        var REFRESH_MS = 3000;
        var state = { open: false, sessions: [], history: [], ticker: null, poll: null };
        function ensurePanel() { return document.getElementById(PANEL_ID); }
        function hookServerMessages() {}
        function requestSessions() {}
        function tickDuration() {}
        function renderPanel() {}
    ` },
    { id: 'ntVaultPanel', stubs: `
        var state = { open: false, data: null };
        function ensurePanel() { return document.getElementById(PANEL_ID); }
        function load() {}
        function rotationsData() { return {}; }
        function pollDiscovery() {}
    ` },
    { id: 'ntAccessPanel', stubs: `
        var state = { open: false, data: null, poll: null };
        function ensurePanel() { return document.getElementById(PANEL_ID); }
        function load() {}
    ` },
    { id: 'ntSettingsPanel', stubs: `
        var state = { open: false, data: null };
        function ensurePanel() { return document.getElementById(PANEL_ID); }
        function isFullAdmin() { return true; }
        function load() {}
    ` }
];

const panelScript = panels.map(panel => {
    const start = src.indexOf("    var PANEL_ID = '" + panel.id + "';");
    const end = src.indexOf('\n}());', start);
    assert(start >= 0 && end > start, panel.id);
    const section = src.slice(start, end);
    return `(function () {
        var PANEL_ID = ${JSON.stringify(panel.id)}, NAV_ID = '';
        ${panel.stubs}
        ${sourceFunction(section, 'showPanel')}
        window.panelShow[${JSON.stringify(panel.id)}] = showPanel;
    }());`;
}).join('\n');

const markup = `<style>body { margin: 0; }</style><div id="page_leftbar" style="width:220px;height:600px"></div>` +
    panels.map(panel => `<section id="${panel.id}"></section>`).join('');

test('all five admin panels start at the rail edge on desktop and at zero when the rail is hidden or the viewport is mobile', async () => {
    const browser = await chromium.launch(fs.existsSync(chrome) ? { executablePath: chrome, headless: true } : { headless: true });
    try {
        const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
        await page.setContent(markup);
        await page.evaluate(() => {
            window.panelShow = {};
            window.ntPanelIsolation = { begin() {}, shown() {}, finish() {}, abort() {} };
        });
        await page.addScriptTag({ content: panelScript });
        const showAll = async () => {
            const result = {};
            for (const panel of panels) {
                await page.evaluate(id => { window.panelShow[id](); }, panel.id);
                result[panel.id] = await page.evaluate(id => {
                    const el = document.getElementById(id);
                    return { left: el.style.left, display: el.style.display };
                }, panel.id);
            }
            return result;
        };
        const assertLeft = (result, expected, label) => {
            for (const panel of panels) {
                assert.equal(result[panel.id].left, expected, `${panel.id} ${label}`);
                assert.notEqual(result[panel.id].display, 'none', `${panel.id} is shown`);
            }
        };

        assertLeft(await showAll(), '220px', 'desktop rail visible');

        await page.evaluate(() => { document.getElementById('page_leftbar').style.display = 'none'; });
        assertLeft(await showAll(), '0px', 'desktop rail display none');

        await page.evaluate(() => {
            const rail = document.getElementById('page_leftbar');
            rail.style.display = '';
            rail.style.visibility = 'hidden';
        });
        assertLeft(await showAll(), '0px', 'desktop rail visibility hidden');

        await page.setViewportSize({ width: 390, height: 844 });
        await page.evaluate(() => {
            const rail = document.getElementById('page_leftbar');
            rail.style.visibility = 'visible';
            rail.style.width = '72px';
        });
        assertLeft(await showAll(), '0px', 'mobile 390px with rail present');

        await page.setViewportSize({ width: 1280, height: 900 });
        await page.evaluate(() => { document.getElementById('page_leftbar').style.width = '72px'; });
        assertLeft(await showAll(), '72px', 'desktop narrow rail keeps its real edge');
        await page.close();
    } finally {
        await browser.close();
    }
});
