'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { chromium } = require('playwright');
(async () => {
    const browser = await chromium.launch({headless:true, executablePath:process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
    try {
        for (const variant of ['default3','default3-min']) {
            const source = fs.readFileSync(`modules/meshcentral/views/${variant}.handlebars`, 'utf8');
            const icon = source.match(/<div id=(?:"notificationCount"|notificationCount)[\s\S]*?<\/div>/);
            assert(icon, variant);
            const start = source.indexOf('function clickNotificationIcon(');
            const end = source.indexOf('function setupGeneralServerStats(', start);
            assert(start >= 0 && end > start, variant);
            const page = await browser.newPage();
            await page.setContent(`<a href="#" id="LeftMenuMyDevices">Devices</a><div id="notifiyBox" style="display:none"></div>${icon[0]}`);
            await page.addScriptTag({content:`
                var notifications=[], sends=[]; var meshserver={send:function(m){sends.push(m)}};
                function Q(id){return document.getElementById(id)} function QS(id){return Q(id).style}
                function QV(id,v){var el=Q(id); if(el) el.style.display=v?'':'none'} function QH(id,x){Q(id).innerHTML=x}
                function getstore(){return 0} function format(s){return s} function printDateTime(){return 'date'}
                function EscapeHtml(s){return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/"/g,'&quot;')}
                ${source.slice(start,end)}
            `});
            for (const key of ['Enter','Space']) {
                await page.evaluate(() => addNotification({id:42,text:'One'}));
                const opener = page.getByRole('button',{name:'Notifications'});
                assert.equal(await opener.getAttribute('aria-expanded'),'true',`${variant} add opens box`);
                const clear = page.getByRole('button',{name:'Clear this notification'});
                const sendsBefore = await page.evaluate(()=>sends.length);
                await clear.focus(); await page.keyboard.press(key);
                assert.equal(await page.evaluate(()=>notifications.length),0);
                assert.equal(await page.evaluate(()=>sends.length), sendsBefore + 1);
                assert.equal(await page.locator('#notificationCount').getAttribute('aria-expanded'),'false',`${variant} cleared state`);
                assert.equal(await page.locator('#notifiyBox').isVisible(),false);
                assert.equal(await page.locator('#notificationCount').isVisible(),false);
                assert.equal(await page.evaluate(()=>document.activeElement.id),'LeftMenuMyDevices',`${variant} focus after clear`);
                await page.evaluate(()=>addNotification({id:43,text:'Again'}));
                assert.equal(await opener.getAttribute('aria-expanded'),'true',`${variant} reappearance reflects open box`);
                assert.equal(await page.locator('#notifiyBox').isVisible(),true);
                assert.equal(await page.evaluate(()=>document.activeElement.id),'LeftMenuMyDevices',`${variant} add does not steal focus`);
                await opener.focus(); await page.keyboard.press(key);
                assert.equal(await opener.getAttribute('aria-expanded'),'false');
                await page.keyboard.press(key);
                assert.equal(await opener.getAttribute('aria-expanded'),'true');
                await page.getByRole('button',{name:'Clear this notification'}).click();
            }
            // The separate clear-all path also hides the box and must reset its state and focus.
            await page.evaluate(()=>{addNotification({id:51,text:'First'});addNotification({id:52,text:'Second'});});
            await page.getByRole('button',{name:'Clear all'}).focus(); await page.keyboard.press('Enter');
            assert.equal(await page.locator('#notificationCount').getAttribute('aria-expanded'),'false');
            assert.equal(await page.evaluate(()=>document.activeElement.id),'LeftMenuMyDevices');
            assert.equal(await page.evaluate(()=>notifications.length),0);
            await page.evaluate(()=>addNotification({id:61,text:'Remote removal'}));
            await page.getByRole('button',{name:'Notifications'}).focus();
            await page.evaluate(()=>notificationDelete(61));
            assert.equal(await page.locator('#notificationCount').getAttribute('aria-expanded'),'false');
            assert.equal(await page.evaluate(()=>document.activeElement.id),'LeftMenuMyDevices',`${variant} focus after remote removal`);

            // Redrawing on arrival preserves the exact row and action, not merely the list.
            await page.evaluate(()=>{addNotification({id:71,text:'Oldest'});addNotification({id:72,text:'Middle'});addNotification({id:73,text:'Newest'});});
            await page.locator('#notifyx72 [data-notification-action="select"]').focus();
            await page.evaluate(()=>addNotification({id:74,text:'Arrived'}));
            assert.equal(await page.evaluate(()=>document.activeElement.closest('.notification').id),'notifyx72',`${variant} redraw row`);
            assert.equal(await page.evaluate(()=>document.activeElement.dataset.notificationAction),'select',`${variant} redraw action`);
            await page.evaluate(()=>notificationDelete(72));
            assert.equal(await page.evaluate(()=>document.activeElement.closest('.notification').id),'notifyx71',`${variant} removal chooses next`);
            assert.equal(await page.evaluate(()=>document.activeElement.dataset.notificationAction),'select');
            await page.evaluate(()=>notificationDelete(71));
            assert.equal(await page.evaluate(()=>document.activeElement.closest('.notification').id),'notifyx73',`${variant} last row chooses previous`);
            // An unrelated focus must never be stolen by a remote removal or redraw.
            await page.locator('#LeftMenuMyDevices').focus();
            await page.evaluate(()=>{notificationDelete(73);addNotification({id:75,text:'Another'});});
            assert.equal(await page.evaluate(()=>document.activeElement.id),'LeftMenuMyDevices',`${variant} unrelated focus`);
            await page.getByRole('button',{name:'Clear all'}).focus();
            await page.evaluate(()=>addNotification({id:77,text:'Redraw clear all'}));
            assert.equal(await page.evaluate(()=>document.activeElement.id),'notifyRemoveAll',`${variant} preserve clear all focus`);
            await page.evaluate(()=>{notificationDelete(77);notificationDelete(74);});
            assert.equal(await page.evaluate(()=>document.activeElement.closest('.notification').id),'notifyx75',`${variant} hidden clear all transfers to remaining item`);
            // Expiry uses the real timer and notificationDelete path.
            await page.evaluate(()=>addNotification({id:76,text:'Expires',maxtime:0.3}));
            await page.locator('#notifyx76 [data-notification-action="clear"]').focus();
            await page.waitForFunction(()=>!document.getElementById('notifyx76'),null,{timeout:5000});
            assert.equal(await page.evaluate(()=>document.activeElement.closest('.notification').id),'notifyx75',`${variant} expiry focus`);

            // Devices can be hidden by layout; use another visible, enabled sidebar or main control.
            await page.evaluate(()=>{
                Q('LeftMenuMyDevices').style.display='none';
                document.body.insertAdjacentHTML('beforeend','<div id="page_leftbar"><a href="#" id="hiddenChoice" style="display:none">Hidden</a><a href="#" id="accountChoice">Account</a></div><div id="column_l"><button disabled>Disabled</button><button id="mainChoice">Main action</button></div>');
                deleteAllNotifications(); addNotification({id:81,text:'Final'});
            });
            await page.locator('#notifyx81 [data-notification-action="clear"]').focus();
            await page.keyboard.press('Enter');
            assert.equal(await page.evaluate(()=>document.activeElement.id),'accountChoice',`${variant} visible sidebar fallback`);
            await page.evaluate(()=>{Q('page_leftbar').style.display='none';addNotification({id:82,text:'Final again'});});
            await page.locator('#notifyx82 [data-notification-action="clear"]').focus();
            await page.keyboard.press('Space');
            assert.equal(await page.evaluate(()=>document.activeElement.id),'mainChoice',`${variant} visible main fallback`);
            await page.close();
        }
    } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1});
