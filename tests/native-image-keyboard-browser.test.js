'use strict';
// Isolated template markup and stubbed actions: never contact or control a device.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { chromium } = require('playwright');

(async () => {
    const browser = await chromium.launch({
        headless: true,
        executablePath: process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
    });
    try {
        for (const variant of ['default', 'default-min', 'default3', 'default3-min']) {
            const source = fs.readFileSync(`modules/meshcentral/views/${variant}.handlebars`, 'utf8');
            const is3 = variant.startsWith('default3');
            const ids = ['SearchInputClearButton', 'KvmSearchInputClearButton', 'DeskRunButton', 'DeskChatButton',
                'DeskNotifyButton', 'DeskLockButton', 'DeskOpenWebButton', 'DeskBackgroundButton', 'DeskSaveImageButton',
                'DeskRecordButton', 'DeskClipboardInButton', 'DeskClipboardOutButton', 'DeskRefreshButton',
                'DeskInputLockedButton', 'DeskInputUnLockedButton', 'DeskGuestShareButton'];
            const parts = ids.map(id => {
                const match = source.match(new RegExp(`<span\\b[^>]*\\bid=(?:"${id}"|${id}(?=[\\s/>]))[^>]*>[\\s\\S]*?<\\/${'span'}>`));
                assert(match, `${variant}: ${id}`);
                return match[0] + (is3 && id.includes('SearchInput') ? '</span>' : '');
            });
            const page = await browser.newPage();
            await page.setContent(parts.join(''));
            await page.evaluate(() => {
                window.calls = 0;
                ['clearDeviceSearch', 'runDeviceCmd', 'deviceChat', 'deviceToastFunction', 'deviceLockFunction',
                    'deviceUrlFunction', 'deviceToggleBackground', 'deskSaveImage', 'deskRecordSession',
                    'deskClipboardInFunction', 'deskClipboardOutFunction', 'deskRefreshFunction',
                    'deskInputLockFunction', 'showShareDevice'].forEach(name => { window[name] = () => { window.calls++; }; });
                document.querySelectorAll('[style*="display:none"]').forEach(el => { el.style.display = ''; });
            });
            const cdp = await page.context().newCDPSession(page);
            const ax = await cdp.send('Accessibility.getFullAXTree');
            assert(ax.nodes.some(n => n.role?.value === 'button' && n.name?.value === 'Run a script on this computer'), variant);
            for (const id of ids) {
                const selector = `#${id} ${id.includes('SearchInput') ? '[role=button]' : (is3 ? 'i' : 'img')}`;
                const target = is3 && !id.includes('SearchInput') ? `#${id}` : selector;
                const control = page.locator(target);
                assert.equal(await control.getAttribute('tabindex'), '0', `${variant} ${id}`);
                assert(await control.getAttribute('aria-label'), `${variant} ${id}`);
                for (const key of ['Enter', 'Space']) {
                    await control.focus();
                    const before = await page.evaluate(() => window.calls);
                    await page.keyboard.press(key);
                    assert.equal(await page.evaluate(() => window.calls), before + 1, `${variant} ${id} ${key}`);
                }
            }
            if (is3) {
                // Font Awesome may replace the child icon with an SVG, which has no HTMLElement.click().
                await page.locator('#DeskRunButton').evaluate(el => {
                    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
                    svg.addEventListener('click', () => { window.calls++; });
                    el.replaceChildren(svg);
                });
                const before = await page.evaluate(() => window.calls);
                await page.locator('#DeskRunButton').focus();
                await page.keyboard.press('Enter');
                assert.equal(await page.evaluate(() => window.calls), before + 1, `${variant}: SVG toolbar icon`);
            }
            await page.locator('#DeskRunButton').evaluate(el => { el.style.display = 'none'; });
            assert.equal(await page.locator('#DeskRunButton [tabindex], #DeskRunButton[tabindex]').first().isVisible(), false);
            // Execute the actual runtime renderer from each template, with all actions stubbed.
            const start = source.indexOf('function deskUpdateStringsList(');
            const end = source.indexOf('function deskCustomizeStringDown(', start);
            assert(start >= 0 && end > start, `${variant}: generated strings renderer`);
            await page.setContent('<div id="d2strings"></div>');
            await page.addScriptTag({ content: `
                var deskKeyboardStrings = [{n:'First',v:'one'}, {n:'Second',v:'two'}], calls = 0;
                function EscapeHtml(x){return x}
                function QH(id,html){document.getElementById(id).innerHTML=html}
                function deskCustomizeStringDown(){calls++}
                function deskCustomizeStringUp(){calls++}
                function removeDeskCustomizeString(){calls++}
                ${source.slice(start, end)}
                deskUpdateStringsList();
            ` });
            for (const name of ['Move keyboard string down', 'Move keyboard string up', 'Remove keyboard string']) {
                const control = page.getByRole('button', { name, exact: true }).first();
                assert.equal(await control.count(), 1, `${variant}: ${name}`);
                for (const key of ['Enter', 'Space']) {
                    await control.focus();
                    const before = await page.evaluate(() => calls);
                    await page.keyboard.press(key);
                    assert.equal(await page.evaluate(() => calls), before + 1, `${variant}: ${name} ${key}`);
                }
            }
            const first = page.getByRole('button', { name: 'Move keyboard string down' });
            await first.focus();
            const beforeRepeat = await page.evaluate(() => calls);
            await page.keyboard.down('Enter');
            await page.keyboard.down('Enter');
            await page.keyboard.up('Enter');
            assert.equal(await page.evaluate(() => calls), beforeRepeat + 1, `${variant}: held key`);
            await first.evaluate(el => {
                const parent = el.parentElement;
                parent.addEventListener('keydown', () => { window.parentKeys = (window.parentKeys || 0) + 1; });
            });
            await page.keyboard.press('Space');
            assert.equal(await page.evaluate(() => window.parentKeys || 0), 0, `${variant}: nested key propagation`);
            await page.close();
        }
    } finally {
        await browser.close();
    }
})().catch(error => { console.error(error); process.exitCode = 1; });
