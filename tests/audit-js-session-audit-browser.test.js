'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const js = fs.readFileSync(path.join(__dirname, '../modules/meshcentral/public/scripts/custom.js'), 'utf8');
const chrome = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

const markup = `<!doctype html><html lang="en"><head><base href="http://fixture.invalid/"></head><body>
    <div id="masthead"><div class="masthead-left"></div><div class="masthead-right"></div></div>
    <div id="container">
        <div id="page_leftbar"><nav class="nav flex-column">
            <a class="nav-link" id="LeftMenuMyDevices"><i class="fa-solid fa-computer me-2"></i></a>
            <a class="nav-link" id="LeftMenuMyEvents"><i class="fa-solid fa-calendar-alt me-2"></i></a>
        </nav></div>
        <div id="column_l">
            <div id="p52" style="display:block">
                <div id="p52title"><div class="fs-4">My User Recordings</div></div>
                <div id="p52recordings"><table><tbody>
                    <tr class="userTableHeader"><td colspan="4">12/30/2026</td></tr>
                    <tr>
                        <td><a href="player.htm?stream=bad.mcrec">Play</a> <a onclick="gotoDevice('node//bad','bad')">Bad Terminal</a> <a onclick="gotoUser('user//admin','admin')">admin</a> Terminal Session</td>
                        <td>10:10</td><td></td><td>2 KB</td>
                    </tr>
                    <tr>
                        <td><a href="player.htm?stream=good.mcrec">Play</a> <a onclick="gotoDevice('node//good','good')">Good Terminal</a> <a onclick="gotoUser('user//admin','admin')">admin</a> Terminal Session</td>
                        <td>10:05</td><td>00:05:00</td><td>4 KB</td>
                    </tr>
                </tbody></table></div>
            </div>
        </div>
    </div>
</body></html>`;

test('Session Audit waits for web data, filters with a no-results state, and keeps unavailable recordings honest', async () => {
    const browser = await chromium.launch(fs.existsSync(chrome) ? { executablePath: chrome, headless: true } : { headless: true });
    try {
        const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        let releaseWebApps;
        let webAppsReady = false;
        const webAppsGate = new Promise(resolve => { releaseWebApps = () => { webAppsReady = true; resolve(); }; });

        await page.route('http://fixture.invalid/**', async route => {
            const url = new URL(route.request().url());
            const pathname = url.pathname;
            if (pathname === '/') return route.fulfill({ status: 200, contentType: 'text/html', body: markup });
            if (pathname.endsWith('/ntwebapps.ashx')) {
                if (!webAppsReady) await webAppsGate;
                return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ apps: [] }) });
            }
            if (pathname.endsWith('/ntgroups.ashx')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ groups: [] }) });
            if (pathname.endsWith('/ntaudit.ashx')) {
                const file = url.searchParams.get('file');
                if (file === 'good.mcrec') {
                    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
                        metadata: { protocol: 11, username: 'admin', devicename: 'Good Terminal' },
                        events: [{ offset: 0, kind: 'output', text: '\u001b[31mhello\u001b[0m world' }]
                    }) });
                }
                return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ recordings: [] }) });
            }
            return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
        });
        await page.goto('http://fixture.invalid/', { waitUntil: 'domcontentloaded' });
        await page.evaluate(() => {
            window.userinfo = { siteadmin: 0xFFFFFFFF, _id: 'user//admin', name: 'admin' };
            window.features = 0x08000000;
            window.xxcurrentView = 52;
            window.meshserver = { send() {}, onMessage() {} };
        });
        await page.addScriptTag({ content: js });
        await page.waitForFunction(() => document.querySelectorAll('#ntSessionAuditWorkspace [data-audit-entry]').length === 2, null, { timeout: 5000 });

        // The count must not show a partial number before web sessions load.
        assert.equal(await page.locator('[data-audit-count]').textContent(), 'Loading sessions…');
        releaseWebApps();
        await page.waitForFunction(() => {
            const count = document.querySelector('[data-audit-count]');
            return count && count.textContent.trim() === '2 sessions';
        }, null, { timeout: 5000 });

        // Search filtering updates the count and shows a visible no-results state.
        await page.locator('[data-audit-search]').fill('no-such-session');
        await page.waitForFunction(() => {
            const empty = document.querySelector('[data-audit-no-results]');
            return empty && empty.style.display !== 'none' && document.querySelector('[data-audit-count]').textContent.trim() === '0 of 2 sessions';
        }, null, { timeout: 3000 });
        assert.equal(await page.locator('[data-audit-no-results]').isVisible(), true);
        assert.match(await page.locator('[data-audit-no-results]').textContent(), /No sessions match your search/);
        await page.locator('[data-audit-search]').fill('');
        await page.waitForFunction(() => {
            const empty = document.querySelector('[data-audit-no-results]');
            return empty && empty.style.display === 'none' && document.querySelector('[data-audit-count]').textContent.trim() === '2 sessions';
        }, null, { timeout: 3000 });

        // Unavailable recording: honest label, no replay controls.
        const unavailableDetail = await page.evaluate(() => {
            const detail = document.querySelector('.nt-audit-detail');
            return {
                kicker: detail.querySelector('.nt-audit-kicker') ? detail.querySelector('.nt-audit-kicker').textContent : '',
                sshReplay: detail.querySelectorAll('.nt-ssh-replay').length,
                playButtons: detail.querySelectorAll('[data-ssh-replay-play]').length,
                replayText: detail.querySelector('[data-audit-panel="replay"]') ? detail.querySelector('[data-audit-panel="replay"]').textContent : '',
                metadata: detail.querySelector('.nt-audit-metadata') ? detail.querySelector('.nt-audit-metadata').textContent : '',
                text: detail.textContent
            };
        });
        assert.equal(unavailableDetail.kicker, 'Recording unavailable');
        assert.equal(unavailableDetail.text.includes('Completed session'), false);
        assert.equal(unavailableDetail.sshReplay, 0, 'no live replay controls for an unavailable recording');
        assert.equal(unavailableDetail.playButtons, 0);
        assert.match(unavailableDetail.replayText, /Replay unavailable/);
        assert.match(unavailableDetail.metadata, /StatusUnavailable/);
        assert.equal(unavailableDetail.metadata.includes('Available after the recording loads'), false);

        // Available SSH recording: tabs, replay hint direction/visibility, ANSI-free transcript and loaded metadata fallback.
        await page.locator('[data-audit-recording="good.mcrec"]').click();
        await page.waitForFunction(() => {
            const pre = document.querySelector('#ntAuditPanel-transcript pre');
            return pre && pre.textContent.includes('hello world');
        }, null, { timeout: 5000 });
        const tabs = await page.evaluate(() => {
            const list = document.querySelector('.nt-audit-tabs');
            const tabs = Array.from(document.querySelectorAll('.nt-audit-tabs [role="tab"]'));
            const hint = document.querySelector('[data-audit-replay-hint]');
            return {
                listRole: list ? list.getAttribute('role') : null,
                tabs: tabs.map(tab => ({
                    selected: tab.getAttribute('aria-selected'),
                    controls: tab.getAttribute('aria-controls'),
                    active: tab.classList.contains('is-active')
                })),
                panels: Array.from(document.querySelectorAll('[data-audit-panel]')).map(panel => ({
                    id: panel.id, role: panel.getAttribute('role'), labelledby: panel.getAttribute('aria-labelledby')
                })),
                hint: hint ? hint.textContent : null,
                hintVisible: !!(hint && hint.offsetWidth > 0 && hint.offsetHeight > 0)
            };
        });
        assert.equal(tabs.listRole, 'tablist');
        assert.equal(tabs.tabs.length, 4);
        assert.deepEqual(tabs.tabs.map(tab => tab.selected), ['true', 'false', 'false', 'false']);
        assert.deepEqual(tabs.tabs.map(tab => tab.controls), ['ntAuditPanel-replay', 'ntAuditPanel-metadata', 'ntAuditPanel-transcript', 'ntAuditPanel-activity']);
        for (const panel of tabs.panels) {
            assert.equal(panel.role, 'tabpanel');
            assert.match(panel.labelledby, /^ntAuditTab-/);
        }
        assert.equal(tabs.hint, 'SSH replay is shown below');
        assert.equal(tabs.hintVisible, true);

        const evidence = await page.evaluate(() => {
            const detail = document.querySelector('.nt-audit-detail');
            return {
                sshReplay: detail.querySelectorAll('.nt-ssh-replay').length,
                transcript: detail.querySelector('#ntAuditPanel-transcript pre').textContent,
                metadata: detail.querySelector('.nt-audit-metadata').textContent,
                detailText: detail.textContent
            };
        });
        assert.equal(evidence.sshReplay, 1);
        assert.equal(evidence.transcript.includes('[31m'), false, 'ANSI color codes are stripped from the transcript');
        assert.equal(evidence.transcript.includes('\u001b'), false);
        assert.match(evidence.transcript, /hello world/);
        assert.match(evidence.metadata, /Not available/);
        assert.equal(evidence.metadata.includes('Available after the recording loads'), false, 'loaded metadata no longer says it is still loading');
        assert.equal(evidence.detailText.includes('[31m'), false);

        // The SSH hint is only shown on the Replay tab.
        await page.locator('[data-audit-tab="metadata"]').click();
        await page.waitForFunction(() => {
            const tab = document.querySelector('[data-audit-tab="metadata"]');
            const hint = document.querySelector('[data-audit-replay-hint]');
            return tab.getAttribute('aria-selected') === 'true' && hint && hint.hidden === true;
        });
        assert.equal(await page.locator('[data-audit-replay-hint]').isVisible(), false);
        assert.equal(await page.locator('[data-audit-tab="metadata"]').getAttribute('aria-selected'), 'true');
        assert.equal(await page.locator('[data-audit-tab="replay"]').getAttribute('aria-selected'), 'false');
        await page.locator('[data-audit-tab="replay"]').click();
        await page.waitForFunction(() => document.querySelector('[data-audit-replay-hint]').hidden === false);
        assert.equal(await page.locator('[data-audit-replay-hint]').isVisible(), true);
        assert.deepEqual(errors, []);
        await page.close();
    } finally {
        await browser.close();
    }
});
