'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const chrome = process.env.NTCD_CHROME ||
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const source = fs.readFileSync(path.join(__dirname, '../modules/meshcentral/public/scripts/custom.js'), 'utf8');
const start = source.indexOf('/* A device-scoped operator lands');
const end = source.indexOf('/* Responsive full-admin navigation:', start);
assert(start >= 0 && end > start);
const roleScript = source.slice(start, end);

test('auditor landing retries transient cancellations without overriding navigation', async () => {
    const browser = await chromium.launch(fs.existsSync(chrome) ? { executablePath: chrome } : {});
    try {
        for (const scenario of ['feature', 'replacement', 'navigation', 'late-navigation',
            'operator', 'leave-and-return', 'valid']) {
            const page = await browser.newPage();
            try {
                await page.setContent('<body><div id="page_leftbar"><nav><a id="LeftMenuMyEvents"></a><a id="LeftMenuMyDevices"></a></nav></div></body>');
                await page.evaluate(() => {
                    window.pendingLandingTimers = [];
                    window.ticks = [];
                    window.setTimeout = (fn, ms) => { if (ms === 900) window.pendingLandingTimers.push(fn); };
                    window.setInterval = fn => window.ticks.push(fn);
                    window.calls = [];
                    window.go = value => { window.calls.push(value); };
                    window.features = 0x08000000;
                    window.ntNavigationRevision = 4;
                    window.userinfo = { siteadmin: 2560 };
                    window.xxcurrentView = 1;
                });
                await page.addScriptTag({ content: roleScript });
                const result = await page.evaluate(scenario => {
                    const tick = () => window.ticks[0]();
                    const fire = () => window.pendingLandingTimers.shift()();
                    tick(); tick();
                    const firstCount = window.pendingLandingTimers.length;
                    if (scenario === 'feature') window.features = 0;
                    if (scenario === 'replacement') window.userinfo = { siteadmin: 2560 };
                    if (scenario === 'navigation') window.ntNavigationRevision++;
                    if (scenario === 'operator') window.userinfo.siteadmin = 0;
                    if (scenario === 'leave-and-return') {
                        window.userinfo.siteadmin = 0; tick();
                        window.userinfo.siteadmin = 2560; tick();
                    }
                    if (scenario === 'late-navigation') window.features = 0;
                    fire();
                    const afterFirst = window.calls.slice();
                    if (scenario === 'feature' || scenario === 'late-navigation') window.features = 0x08000000;
                    if (scenario === 'late-navigation') window.ntNavigationRevision++;
                    tick(); tick();
                    const retryCount = window.pendingLandingTimers.length;
                    if (window.pendingLandingTimers.length) fire();
                    tick();
                    return { firstCount, afterFirst, retryCount, calls: window.calls, left: window.pendingLandingTimers.length };
                }, scenario);
                assert.equal(result.firstCount, 1, scenario + ' schedules only one timer');
                if (scenario === 'valid') {
                    assert.deepEqual(result.calls, [52]);
                    assert.equal(result.left, 0);
                } else if (scenario === 'feature' || scenario === 'replacement' || scenario === 'leave-and-return') {
                    assert.deepEqual(result.afterFirst, []);
                    assert.equal(result.retryCount, 1, scenario + ' retries');
                    assert.deepEqual(result.calls, [52]);
                    assert.equal(result.left, 0);
                } else {
                    assert.deepEqual(result.calls, [], scenario + ' must not redirect');
                    assert.equal(result.retryCount, 0, scenario + ' must not retry');
                }
            } finally { await page.close(); }
        }
    } finally { await browser.close(); }
});
