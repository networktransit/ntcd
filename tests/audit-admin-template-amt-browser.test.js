'use strict';
// Real Chrome tests for lazy-loading the Intel AMT Commander iframe in both
// default3 templates. No MeshCentral server or live device is contacted.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { chromium } = require('playwright');

const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const variants = [
    { name: 'default3', file: 'modules/meshcentral/views/default3.handlebars' },
    { name: 'default3-min', file: 'modules/meshcentral/views/default3-min.handlebars' }
];

function between(source, startText, endText) {
    const start = source.indexOf(startText);
    assert(start >= 0, `Missing ${startText}`);
    const end = source.indexOf(endText, start + startText.length);
    assert(end > start, `Missing ${endText}`);
    return source.slice(start, end);
}

(async () => {
    const browser = await chromium.launch({ headless: true, executablePath: CHROME });
    try {
        for (const variant of variants) {
            const source = fs.readFileSync(variant.file, 'utf8');
            const label = variant.name;

            const iframeMatch = source.match(/<iframe\b[^>]*\bid=(?:"p14iframe"|p14iframe)(?=[\s>])[^>]*>/);
            assert(iframeMatch, `${label} p14iframe markup`);
            const iframeMarkup = iframeMatch[0];
            assert.ok(!/commander\.ashx/i.test(iframeMarkup), `${label} p14iframe has no eager commander src`);
            const initialSrc = iframeMarkup.match(/\bsrc=(?:"([^"]*)"|([^\s>]+))/);
            assert(initialSrc, `${label} p14iframe initial src attribute`);
            const srcValue = initialSrc[1] !== undefined ? initialSrc[1] : initialSrc[2];
            assert.ok(srcValue === '' || srcValue === 'about:blank', `${label} p14iframe starts empty/about:blank (got ${srcValue})`);

            const amtCode = between(source, 'var p14CommanderLoaded', 'function updateDeviceTimeline(')
                .replace(/\{\{\{domainurl\}\}\}/g, '/');
            assert.match(amtCode, /function loadAmtCommander\(/, `${label} loadAmtCommander defined`);
            assert.match(amtCode, /function setupAmtCommanderFrame\(/, `${label} setupAmtCommanderFrame defined`);
            assert.match(amtCode, /commander\.ashx/, `${label} commander URL retained`);
            const goCode = between(source, 'function go(', 'function updatePluginList(')
                .replace(/\{\{\{currentNode\}\}\}/g, '')
                .replace(/\{\{currentNode\}\}/g, '')
                .replace(/\{\{\{domainurl\}\}\}/g, '/')
                .replace(/\{\{\{extitle\}\}\}/g, 'Test');
            assert.match(source, /if \(x == 14\) \{ loadAmtCommander\(\); \}|14==e&&loadAmtCommander\(\)/, `${label} go(14) loads commander`);
            assert.ok(!/Q\('p14iframe'\)\.contentWindow\.(getCurrentMeshNode|setConnectionState|setFrameHeight|setAuthCallback)\(/.test(source), `${label} gotoDevice no longer blindly accesses commander contentWindow`);
            assert.match(source, /setupAmtCommanderFrame\(\)/, `${label} gotoDevice uses guarded setup`);

            const page = await browser.newPage();
            const pageErrors = [];
            const requestUrls = [];
            const commanderRequests = [];
            page.on('pageerror', error => pageErrors.push(error.message));
            page.on('request', request => requestUrls.push(request.url()));
            try {
                const html = `<!doctype html><html><head><title>AMT</title></head><body>
                    ${iframeMarkup}</iframe>
                    <script>
                        var features = 0, features2 = 0, features3 = 0, xxdialogMode = 0, xxcurrentView = -1;
                        var ntNavigationRevision = 0, autoPreviewGeneration = 0;
                        var fullscreen = false, webPageStackMenu = false, webPageFullScreen = true;
                        var currentNode = null, currentMesh = null, currentUser = null, currentUserGroup = null;
                        var meshes = {}, desktop = null, goBackStack = [], args = { hide: 0 }, urlargs = {};
                        var serverTimelineStats = {}, installedAppsData = { desktop: [], store: [] };
                        var pluginHandler = null, xtermfit = null, Notification = null;
                        window.__editCalls = 0;
                        function count2factoraAuths() { return 0; }
                        function setModalContent() {}
                        function showModal() {}
                        function setSessionActivity() {}
                        function Q(id) { return document.getElementById(id); }
                        function QV(id, v) { var el = document.getElementById(id); if (el) el.style.display = v ? '' : 'none'; }
                        function QC(id) { return { add: function () {}, remove: function () {} }; }
                        function QS(id) { return {}; }
                        function QH(id, v) {}
                        function deskToggleFull() {}
                        function deskRecordSession() {}
                        function mainUpdate() {}
                        function refreshServerTimelineStats() {}
                        function refreshPluginLatest() {}
                        function p21updateMesh() {}
                        function refreshRecodings() {}
                        function updateRecordings() {}
                        function loadInstalledApps() {}
                        function getNodeFromId(id) { return currentNode && currentNode._id === id ? currentNode : null; }
                        function editDeviceAmtSettings() { window.__editCalls++; }
                        ${amtCode}
                        ${goCode}
                        window.__ready = true;
                    </script></body></html>`;

                await page.route('https://ntcd.test/**', async route => {
                    const url = route.request().url();
                    if (url.endsWith('/commander.ashx')) {
                        commanderRequests.push(url);
                        await route.fulfill({
                            status: 200,
                            contentType: 'text/html',
                            body: `<!doctype html><script>
                                window.getCurrentMeshNode = function () { return { _id: 'node/old' }; };
                                window.disconnect = function () { window.__disconnected = (window.__disconnected || 0) + 1; };
                                window.setConnectionState = function (v) { window.__state = v; };
                                window.setFrameHeight = function (v) { window.__height = v; };
                                window.setAuthCallback = function (cb) { window.__auth = typeof cb; };
                                window.connectButtonfunctionEx = function () { window.__connectCalls = (window.__connectCalls || 0) + 1; };
                            </script>`
                        });
                        return;
                    }
                    await route.fulfill({ status: 200, contentType: 'text/html', body: html });
                });

                await page.goto('https://ntcd.test/');
                await page.waitForFunction(() => window.__ready === true);
                await page.waitForTimeout(300);
                assert.equal(commanderRequests.length, 0, `${label} no initial /commander.ashx request`);
                assert.equal(requestUrls.filter(url => url.includes('commander.ashx')).length, 0, `${label} no initial commander request URL`);
                assert.equal(await page.locator('#p14iframe').getAttribute('src'), 'about:blank', `${label} iframe remains about:blank before view 14`);

                // Guarded code must not throw before the commander has loaded.
                const guarded = await page.evaluate(() => {
                    currentNode = { _id: 'node/1', conn: 6, intelamt: { user: 'admin' } };
                    const setupResult = setupAmtCommanderFrame();
                    updateAmtCredentialsEx();
                    updateAmtCredentials(false);
                    updateAmtCredentials(true);
                    return { setupResult, editCalls: window.__editCalls };
                });
                assert.equal(guarded.setupResult, false, `${label} setup no-ops before load`);
                assert.equal(guarded.editCalls, 1, `${label} credential dialog path still works before load`);
                assert.equal(commanderRequests.length, 0, `${label} guard does not trigger commander load`);

                // Going to view 14 sets the src on demand and wires the commander.
                await page.evaluate(() => {
                    currentNode = { _id: 'node/1', conn: 6, intelamt: { user: 'admin' } };
                    go(14);
                });
                await page.waitForFunction(() => {
                    const frame = document.getElementById('p14iframe');
                    return frame && frame.contentWindow && frame.contentWindow.__auth === 'function';
                });
                assert.equal(commanderRequests.length, 1, `${label} view 14 requests commander once`);
                assert.equal(await page.locator('#p14iframe').getAttribute('src'), '/commander.ashx', `${label} view 14 sets src`);
                const commanderState = await page.evaluate(() => {
                    const win = document.getElementById('p14iframe').contentWindow;
                    return {
                        state: win.__state,
                        height: win.__height,
                        auth: win.__auth,
                        disconnected: win.__disconnected
                    };
                });
                assert.deepEqual(commanderState, { state: true, height: '650px', auth: 'function', disconnected: 1 }, `${label} commander initialized from guarded setup`);

                // Wired commander callbacks still work after load.
                assert.equal(await page.evaluate(() => {
                    updateAmtCredentialsEx();
                    updateAmtCredentials(false);
                    return document.getElementById('p14iframe').contentWindow.__connectCalls;
                }), 2, `${label} credential callbacks guarded and functional after load`);

                // Leaving and returning to view 14 does not reload the iframe.
                await page.evaluate(() => { go(10); go(14); });
                await page.waitForTimeout(300);
                assert.equal(commanderRequests.length, 1, `${label} commander not reloaded on repeat view 14`);
                assert.equal(await page.locator('#p14iframe').getAttribute('src'), '/commander.ashx', `${label} src remains loaded`);
                assert.deepEqual(pageErrors, [], `${label} no page errors`);
                console.log(`audit template AMT checks passed: ${label}`);
            } finally {
                await page.close();
            }
        }
    } finally {
        await browser.close();
    }
})().catch(error => { console.error(error); process.exitCode = 1; });
