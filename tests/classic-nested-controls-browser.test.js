'use strict';
// Classic runtime renderers, exercised in Chrome with navigation and device actions stubbed.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { chromium } = require('playwright');

function section(text, first, next) {
    const a = text.indexOf(`function ${first}(`), b = text.indexOf(`function ${next}(`, a);
    assert(a >= 0 && b > a, first);
    return text.slice(a, b);
}

(async () => {
    const browser = await chromium.launch({
        headless: true,
        executablePath: process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
    });
    try {
        for (const variant of ['default', 'default-min']) {
            const src = fs.readFileSync(`modules/meshcentral/views/${variant}.handlebars`, 'utf8');
            const a = src.lastIndexOf('<div', src.indexOf('id=uiMenuButton'));
            const b = src.lastIndexOf('<table', src.indexOf('id=MainMenuSpan'));
            assert(a >= 0 && b > a);
            const page = await browser.newPage();
            page.on('pageerror', e => console.error(e));
            await page.setContent(`<div>${src.slice(a, b)}</div><table><tbody id=users></tbody></table><table><tbody id=groups></tbody></table><table><tbody id=recordings></tbody></table>`);
            await page.addScriptTag({ content: `
                var calls=[], userinfo={_id:'user/self'}, serverinfo={}, features=0, features2=0, meshes={'mesh/domain/team':{}}, users={};
                function showUserInterfaceSelectMenu(){calls.push(['menu']);const x=document.getElementById('uiMenu');x.style.display=x.style.display==='none'?'block':'none'}
                function userInterfaceSelectMenu(i){calls.push(['view',i])}
                function toggleBootstrapUIMode(){} function showNotes(){} function toggleNightMode(){} function toggleFooterBarMode(){}
                function EscapeHtml(x){return String(x)} function encodeURIComponentEx(x){return encodeURIComponent(x)}
                function gotoUser(id){calls.push(['user',id])} function gotoUserGroup(id){calls.push(['group',id])}
                function gotoDevice(id){calls.push(['device',id])}
                function gotoMesh(id){calls.push(['mesh',id])}
                function showRecordingDialog(e,i){if(e.target.tagName==='IMG'||e.target.tagName==='A')return;calls.push(['recording',i])}
                function printTime(){return 'time'} function pad2(x){return String(x)} function format(x){return x}
                function printDateTime(){return 'date and time'}
                function p3updateInfo(){calls.push(['check'])} function p50updateInfo(){calls.push(['groupcheck'])}
                function userMouseHover(){} function userMouseHover2(){}
                ${section(src, 'addUserHtml', 'p3updateInfo')}
                ${section(src, 'addUserGroupHtml', 'p50updateInfo')}
                ${section(src, 'addRecordingHtml', 'showRecordingDialog')}
                document.getElementById('users').innerHTML=addUserHtml({_id:'user/domain/alice',name:'Alice',email:'alice@example.test'},null);
                document.getElementById('groups').innerHTML=addUserGroupHtml({_id:'ugrp/domain/team',name:'Team'});
                document.getElementById('recordings').innerHTML=addRecordingHtml(3,{present:1,filename:'recording.mcrec',protocol:2,startTime:0,meshid:'mesh/domain/team',meshname:'Team',nodeid:'node/domain/pc',name:'Computer'});
                document.querySelector('#users a[href^="mailto:"]').addEventListener('click',e=>e.preventDefault());
            ` });
            const trigger = page.getByRole('button', { name: 'User interface selection' });
            await trigger.focus();
            await page.keyboard.press('Space');
            assert.equal(await page.locator('#uiMenu').isVisible(), true);
            assert.equal(await page.evaluate(() => calls.length), 1);
            await page.locator('#uiViewButton1').focus();
            await page.keyboard.press('Enter');
            assert.deepEqual(await page.evaluate(() => calls), [['menu'], ['view', 1], ['menu']]);
            assert.equal(await page.locator('#uiMenu').isVisible(), false);
            await trigger.focus();
            await page.keyboard.press('Enter');
            await page.locator('#uiViewButton1').focus();
            await page.keyboard.press('Escape');
            assert.equal(await page.locator('#uiMenu').isVisible(), false);
            assert.equal(await page.evaluate(() => document.activeElement.id), 'uiMenuButton');
            for (const [control, expected] of [
                [page.getByRole('button', { name: 'Alice', exact: true }), ['user', 'user%2Fdomain%2Falice']],
                [page.getByRole('button', { name: 'Team', exact: true }), ['group', 'ugrp%2Fdomain%2Fteam']],
                [page.getByRole('button', { name: 'View recording details: Team - Computer - date and time - Recording recording.mcrec' }), ['recording', '3']]
            ]) {
                for (const key of ['Enter', 'Space']) {
                    await control.focus();
                    const before = await page.evaluate(() => calls.length);
                    await page.keyboard.press(key);
                    assert.equal(await page.evaluate(() => calls.length), before + 1, `${variant}: ${key}`);
                    assert.deepEqual(await page.evaluate(() => calls.at(-1)), expected);
                }
            }
            const mail = page.locator('#users a[href^="mailto:"]');
            assert.equal(await mail.count(), 1);
            assert.equal(await mail.evaluate(el => !!el.closest('[role=button]')), false);
            await mail.focus();
            const beforeMail = await page.evaluate(() => calls.length);
            await page.keyboard.press('Enter');
            assert.equal(await page.evaluate(() => calls.length), beforeMail, `${variant}: mail must not open user`);
            const checkbox = page.locator('.UserCheckbox');
            await checkbox.focus();
            await page.keyboard.press('Space');
            assert.equal(await checkbox.isChecked(), true);
            assert.deepEqual(await page.evaluate(() => calls.at(-1)), ['check']);
            await page.locator('#recordings').getByRole('link', { name: 'Computer' }).focus();
            const beforeLink = await page.evaluate(() => calls.length);
            await page.keyboard.press('Enter');
            assert.equal(await page.evaluate(() => calls.length), beforeLink + 1, `${variant}: recording link must not open details`);
            assert.deepEqual(await page.evaluate(() => calls.at(-1)), ['device', 'node/domain/pc']);
            assert.equal(await page.locator('[role=button] [role=button], [role=button] a[href]').count(), 0, `${variant}: nested interactive control`);
            await page.evaluate(() => {
                const modal = document.createElement('div');
                modal.id = 'testDialog';
                document.body.appendChild(modal);
            });
            await page.addScriptTag({ content: `
                var xxdialogMode=0, currentUserGroup={name:'Managed group',desc:'Description'};
                function addHtmlValue(label,html){return html}
                function setDialogMode(mode,title,buttons,handler,html){document.getElementById('testDialog').innerHTML=html}
                function Q(id){return document.getElementById(id)}
                function p51editgroupValidate(){}
                function p51editgroupEx(){}
                ${section(src, 'p51editgroup', 'p51editgroupEx')}
                p51editgroup(2,true);
            ` });
            assert.equal(await page.locator('#dp51name').isDisabled(), true, `${variant}: managed name`);
            assert.equal(await page.locator('#dp51desc').isDisabled(), false, `${variant}: managed description`);
            assert.equal(await page.evaluate(() => document.activeElement.id), 'dp51desc');
            await page.close();
        }
    } finally {
        await browser.close();
    }
})().catch(error => { console.error(error); process.exitCode = 1; });
