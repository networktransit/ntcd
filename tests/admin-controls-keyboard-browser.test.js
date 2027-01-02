'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { chromium } = require('playwright');
function section(s, a, b) { const i = s.indexOf('function ' + a + '('), j = s.indexOf('function ' + b + '(', i); assert(i >= 0 && j > i, a); return s.slice(i, j); }
(async () => {
    const browser = await chromium.launch({headless:true, executablePath:process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
    try {
        for (const variant of ['default3', 'default3-min']) {
            const s = fs.readFileSync(`modules/meshcentral/views/${variant}.handlebars`, 'utf8');
            const page = await browser.newPage();
            await page.setContent('<div id="editor"></div><div id="p2meshes"></div><div id="p2noMeshFound"></div><div id="notifiyBox"></div>');
            await page.addScriptTag({content:`
                var permissionListData={users:[{_id:'user/d/alice',name:'Alice'}],userGroups:[],meshes:[],nodes:[]};
                var permissionState={read:{allowed:{users:[],userGroups:[],meshes:[],nodes:[]},denied:{users:[],userGroups:[],meshes:[],nodes:[]}}};
                function Q(id){return document.getElementById(id)}
                function QH(id,x){Q(id).innerHTML=x} function QV(id,v){Q(id).style.display=v?'':'none'}
                function EscapeHtml(x){return String(x).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/"/g,'&quot;')}
                ${section(s,'buildPermissionSection','buildMeshNodeSection')}
                Q('editor').innerHTML=buildPermissionSection({read:{title:'Read'}}, {}, {}, 'global', null, null);
            `});
            const collapse = page.getByRole('button',{name:'Read'});
            assert.equal(await collapse.getAttribute('aria-expanded'),'true',variant);
            for (const key of ['Enter','Space']) {
                await collapse.focus(); const before = await collapse.getAttribute('aria-expanded'); await page.keyboard.press(key);
                assert.equal(await collapse.getAttribute('aria-expanded'), before === 'true' ? 'false':'true', `${variant} collapse ${key}`);
            }
            const select=page.getByRole('combobox',{name:'Default access for Read'});
            await select.focus(); await page.keyboard.press('ArrowDown');
            assert.equal(await collapse.getAttribute('aria-expanded'),'true',`${variant} select must not toggle`);
            const search=page.getByRole('textbox',{name:'Search users, groups, devices'}).first();
            for (const key of ['Enter','Space']) {
                await search.fill('Ali'); await search.press('i'); await search.press('Backspace');
                assert.equal(await search.getAttribute('aria-expanded'),'true');
                const option=page.getByRole('button',{name:/Alice user/}).first();
                await option.focus(); await page.keyboard.press(key);
                assert.equal(await page.evaluate(()=>permissionState.read.allowed.users.length),1, `${variant} add ${key}`);
                assert.equal(await search.getAttribute('aria-expanded'),'false'); assert(await search.evaluate(e=>document.activeElement===e));
                const remove=page.getByRole('button',{name:'Remove Alice'}); await remove.focus(); await page.keyboard.press(key);
                assert.equal(await page.evaluate(()=>permissionState.read.allowed.users.length),0,`${variant} remove ${key}`);
                assert(await search.evaluate(e=>document.activeElement===e));
            }
            await page.addScriptTag({content:`var meshes={'mesh/d/a':{_id:'mesh/d/a',name:'Ops'}}; var meshcount=0; var calls=0;
                function nameSort(){return 0} function GetMeshRights(){return 0} function gotoMesh(){calls++}
                ${section(s,'updateMeshes','updateLoginTokens')} updateMeshes();`});
            const group=page.getByRole('button',{name:/Ops/});
            for (const key of ['Enter','Space']) { await group.focus(); const before=await page.evaluate(()=>calls); await page.keyboard.press(key); assert.equal(await page.evaluate(()=>calls),before+1,`${variant} group ${key}`); }
            await page.addScriptTag({content:`var notifications=[{id:1,text:'First',time:1},{id:2,text:'Second',time:2}]; var selected=0,deleted=0;
                function getstore(){return 0} function format(s){return s} function printDateTime(){return 'date'}
                function notificationSelected(){selected++} function notificationDelete(){deleted++} function deleteAllNotifications(){deleted++}
                ${section(s,'drawNotifications','notificationSelected')} drawNotifications();`});
            for (const key of ['Enter','Space']) {
                const item=page.getByRole('button',{name:'First'}); await item.focus(); const before=await page.evaluate(()=>selected); await page.keyboard.press(key); assert.equal(await page.evaluate(()=>selected),before+1);
                const clear=page.getByRole('button',{name:'Clear this notification'}).first(); await clear.focus(); const old=await page.evaluate(()=>deleted); await page.keyboard.press(key); assert.equal(await page.evaluate(()=>deleted),old+1);
            }
            const iconMarkup=s.match(/<div id=(?:"notificationCount"|notificationCount)[\s\S]*?<\/div>/);
            assert(iconMarkup, variant);
            await page.evaluate(markup => { document.body.insertAdjacentHTML('beforeend', markup); Q('notificationCount').style.display=''; Q('notifiyBox').style.display='none'; },iconMarkup[0]);
            await page.addScriptTag({content:`function QS(id){return Q(id).style} ${section(s,'clickNotificationIcon','setNotificationCount')}`});
            const icon=page.getByRole('button',{name:'Notifications'});
            for (const key of ['Enter','Space']) {
                await icon.focus(); const before=await icon.getAttribute('aria-expanded'); await page.keyboard.press(key);
                assert.equal(await icon.getAttribute('aria-expanded'),before === 'true' ? 'false' : 'true',`${variant} notifications ${key}`);
            }
            await page.evaluate(() => { for (const id of ['MainMenuMyFiles','p5rightOfButtons','p5files','p5currentpath','p5FolderUp','p5PublicShare']) { const el=document.createElement('div'); el.id=id; document.body.appendChild(el); } });
            await page.addScriptTag({content:`
                var features=0,filetree={f:{}},filetreelocation=[],filetreelinkpath='',userinfo={_id:'user/d/me'},urlargs={},downloads=0;
                function p5sort_files(){return [{n:'report.txt',nx:'report.txt',t:3,s:1}]}
                function p5getQuotabar(){return ''} function getFileSizeStr(){return '1 byte'} function p5setActions(){}
                function encodeURIComponentEx(s){return encodeURIComponent(s)} function QE(){} function downloadFile(){downloads++}
                ${section(s,'updateFiles','getNiceSize')}
                updateFiles();
            `});
            const file = page.getByRole('button',{name:'report.txt'});
            for (const key of ['Enter','Space']) { await file.focus(); const before=await page.evaluate(()=>downloads); await page.keyboard.press(key); assert.equal(await page.evaluate(()=>downloads),before+1,`${variant} file ${key}`); }
            await page.evaluate(() => { Q('p5files').innerHTML=''; features=8; updateFiles(); });
            assert.equal(await page.getByRole('button',{name:'report.txt'}).count(),0,`${variant} disabled files feature`);
            // Parse the actual authorization renderer too, including the independently minified form.
            await page.addScriptTag({content: section(s,'p20updateMesh','meshDownloadDeviceList')});
            assert.equal(await page.evaluate(() => typeof p20updateMesh), 'function');
            await page.close();
        }
    } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1});
