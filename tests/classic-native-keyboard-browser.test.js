'use strict';
// Runs actual classic template markup/renderers in Chrome; all remote actions are stubs.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { chromium } = require('playwright');

function functionSection(source, name, next) {
    const start = source.indexOf(`function ${name}(`);
    const end = source.indexOf(`function ${next}(`, start);
    assert(start >= 0 && end > start, name);
    return source.slice(start, end);
}

(async () => {
    const browser = await chromium.launch({
        headless: true,
        executablePath: process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
    });
    try {
        for (const variant of ['default', 'default-min']) {
            const source = fs.readFileSync(`modules/meshcentral/views/${variant}.handlebars`, 'utf8');
            const page = await browser.newPage();
            page.on('pageerror', error => console.error('page error:', error));
            const start = source.indexOf('id=p11 ');
            const end = source.indexOf('id=p13 ', start);
            assert(start >= 0 && end > start);
            await page.setContent('<div ' + source.slice(start, end));
            await page.evaluate(() => { document.querySelector('#p11').style.display = ''; document.querySelector('#p12').style.display = ''; });
            await page.addScriptTag({ content: `
                window.calls = [];
                function showDesktopSettings(){calls.push('settings')}
                function termToggleCr(){calls.push('terminal')}
                function connectDesktop(){calls.push('connect')}
                function deskToggleFull(e){calls.push(e.shiftKey ? 'shift-full' : 'full')}
            ` });
            for (const [id, expected] of [['deskActionsSettings', 'settings'], ['id_tcrbutton', 'terminal']]) {
                const el = page.locator(`#${id}`);
                await el.evaluate(n => { for (let p = n; p; p = p.parentElement) p.style.display = ''; });
                for (const key of ['Enter', 'Space']) {
                    await el.focus();
                    const count = await page.evaluate(() => calls.length);
                    await page.keyboard.press(key);
                    assert.equal(await page.evaluate(() => calls.length), count + 1, `${variant}: ${id} ${key}`);
                    assert.equal(await page.evaluate(() => calls.at(-1)), expected);
                }
            }
            assert.equal(await page.locator('#connectbutton1').isDisabled(), true);
            await page.locator('#connectbutton1').focus();
            assert.notEqual(await page.evaluate(() => document.activeElement.id), 'connectbutton1');
            const full = page.locator('#devListToolbarViewIcons .viewSelector').first();
            await full.focus();
            await page.keyboard.press('Shift+Enter');
            assert.equal(await page.evaluate(() => calls.at(-1)), 'shift-full');

            const menuTags = [...source.matchAll(/<div\b(?=[^>]*class=(?:"cmtext"|cmtext(?=[\s>])))(?=[^>]*onclick=(?:"?cmdeskaction\(1,event\)))[^>]*>[\s\S]*?<\/div>/g)];
            assert(menuTags.length, `${variant}: context menu markup`);
            await page.setContent(`<button id=opener cmenu=deskConnectButton>Options</button>
                <div id=deskConnectContextMenu class=contextMenu style="display:none">${menuTags[0][0]}</div>
                <div id=deskPreConfigShortcutContextMenu2></div><div id=notifiyBox></div>`);
            await page.addScriptTag({ content: `
                var contextelement=null, xxdialogMode=0, currentNode={agent:{}}, calls=[];
                function hideContextMenu(){document.querySelectorAll('.contextMenu').forEach(x=>x.style.display='none');contextelement=null}
                function showContextMenuDiv(el){el.style.display='block'}
                function haltEvent(e){e.preventDefault();return false}
                function cmdeskaction(action,e){calls.push(['menu',action,e.shiftKey])}
                ${functionSection(source, 'handleContextMenu', 'showContextMenuDiv')}
                document.body.addEventListener('contextmenu',handleContextMenu);
            ` });
            await page.locator('#opener').focus();
            await page.locator('#opener').evaluate(el => el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 0, detail: 0 })));
            assert.equal(await page.locator('#deskConnectContextMenu').isVisible(), true, variant + ' menu open');
            assert.equal(await page.evaluate(() => document.activeElement.textContent.trim()), 'Ask Consent + Bar');
            await page.keyboard.press('Shift+Enter');
            assert.deepEqual(await page.evaluate(() => calls.at(-1)), ['menu', 1, true]);
            await page.keyboard.press('Escape');
            assert.equal(await page.evaluate(() => document.activeElement.id), 'opener');
            assert.equal(await page.locator('#deskConnectContextMenu').isVisible(), false);

            await page.addScriptTag({ content: `
                var deskKeyboardStrings=[{n:'Example shortcut',v:'test'}];
                function EscapeHtml(x){return x}
                function QH(id,x){document.getElementById(id).innerHTML=x}
                function cmdeskpreconfigtypeaction(i){calls.push(['shortcut',i])}
                ${functionSection(source, 'updateDesktopStrings', 'deskSendKeys')}
                updateDesktopStrings();
            ` });
            const shortcut = page.getByRole('button', { name: 'Example shortcut' });
            await shortcut.focus();
            await page.keyboard.press('Space');
            assert.deepEqual(await page.evaluate(() => calls.at(-1)), ['shortcut', 1000]);

            await page.addScriptTag({ content: `
                var notifications=[{id:4,text:'Example notification',time:0},{id:5,text:'Second',time:0}];
                function getstore(){return 0}
                function format(x){return x}
                function printDateTime(){return 'date'}
                function notificationSelected(i){calls.push(['notification',i])}
                function notificationDelete(i){calls.push(['delete',i])}
                function deleteAllNotifications(){calls.push(['clear'])}
                ${functionSection(source, 'drawNotifications', 'notificationSelected')}
                drawNotifications();
            ` });
            for (const [name, expected] of [['Example notification', ['notification', 4]], ['Clear notification', ['delete', 4]], ['Clear all', ['clear']]]) {
                const el = page.getByRole('button', { name, exact: true }).first();
                await el.focus();
                const before = await page.evaluate(() => calls.length);
                await page.keyboard.press('Space');
                assert.equal(await page.evaluate(() => calls.length), before + 1);
                assert.deepEqual(await page.evaluate(() => calls.at(-1)), expected);
            }
            await page.close();
        }
    } finally {
        await browser.close();
    }
})().catch(error => { console.error(error); process.exitCode = 1; });
