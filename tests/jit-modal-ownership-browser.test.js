'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { chromium } = require('playwright');
const js = fs.readFileSync('modules/meshcentral/public/scripts/custom.js', 'utf8');
const template = fs.readFileSync('modules/meshcentral/views/default3.handlebars', 'utf8');
const slice = (s, a, b) => s.slice(s.indexOf(a), s.indexOf(b, s.indexOf(a)));
const helpers = slice(js, '    function ntWebDialogSnapshot()', '    function webAppsUrl()');
let jit = slice(js, '(function () {\n    \'use strict\';\n    var PANEL_ID = \'ntAccessPanel\'', '/* ============================================================\n   Mandatory MFA gate');
// Expose entry points only: callbacks and ownership checks remain production code.
const end = jit.lastIndexOf('}());');
assert(end > 0);
jit = jit.slice(0, end) + 'window.testJit = { openRequestModal, openPolicyEditor, openOverrideChooser, removePolicy, openPanelAction, state, ensurePanel };' + jit.slice(end);
const setContent = slice(template, 'function setModalContent(', 'function showModal(');
const show = slice(template, 'function showModal(', 'function copyAgentIdValue(');
const dialogMode = slice(template, 'function setDialogMode(', 'function dialogclose(');
(async () => {
    const browser = await chromium.launch({ ...(process.env.CHROME ? { executablePath: process.env.CHROME } : {}), headless: true });
    try {
        const page = await browser.newPage();
        await page.setContent(`<div id="uiMenu"></div><div id="dialog"></div><div id="id_dialogclose"></div><div id="idx_dlgButtonBar"></div><div id="idx_dlgMoreButtons"></div><div id="id_dialogOptions"></div><div id="id_dialogMessage"></div>
        <div id="xxAddAgentModal" class="modal" tabindex="-1"><div class="modal-dialog" id="xxAddAgentModalConf"><h5 id="xxAddAgentTitle"></h5>${Array.from({length:23}, (_, i) => `<div id="dialog${i + 1}"></div>`).join('')}<button id="idx_dlgOkButton">OK</button><button id="idx_dlgCancelButton">Cancel</button><button id="idx_dlgDeleteButton">Delete</button></div></div>`);
        await page.addScriptTag({ path: require.resolve('bootstrap/dist/js/bootstrap.bundle.min.js') });
        await page.addScriptTag({ content: `
        var xxModal, xxdialogMode=0, ntModalRevision=0, ntNavigationRevision=0, userinfo={siteadmin:4294967295}, queue=[], alerts=[], allowed=0;
        function Q(id){return document.getElementById(id)} function QH(id,h){Q(id).innerHTML=h} function QE(id,v){Q(id).disabled=!v} function QV(id,v){Q(id).style.display=v?'':'none'}
        function setSessionActivity(){} function MoreToggle(){}
        window.ntPanelIsolation={register(){},canRestore(){return true},dialogClosed(){}};
        window.confirm=()=>true; window.alert=x=>alerts.push(x);
        window.XMLHttpRequest=function(){this.open=(method,url)=>{this.method=method;this.url=url};this.setRequestHeader=()=>{};this.send=body=>{this.body=body;queue.push(this)}};
        function finish(action, data, status=200){var i=queue.findIndex(x=>x.body && JSON.parse(x.body).action===action); if(i<0) throw Error('missing '+action); var x=queue.splice(i,1)[0];x.status=status;x.responseText=JSON.stringify(data);x.onload()}
        ${setContent} ${dialogMode} ${show} ${helpers} ${jit}
        function newer(){setModalContent('xxAddAgent','New owner','<input id="newOwner" value="safe">');showModal('xxAddAgentModal','idx_dlgOkButton',null)}
        function req(pending){testJit.openRequestModal({target:{kind:'node',ref:'n',name:'Node'},policy:{breakGlass:true},pending:pending?{id:8}:null},()=>allowed++,false)}
        ` });
        const close = async () => { await page.evaluate(() => { if (xxModal) xxModal.hide(); }); await page.waitForFunction(() => !xxModal); };
        const newer = async () => { await close(); await page.evaluate(() => newer()); };
        const safe = async () => assert.equal(await page.locator('#newOwner').inputValue(), 'safe');
        await page.evaluate(() => req(true));
        await page.click('#ntAccCancelPending');
        await newer();
        await page.evaluate(() => finish('cancel', {}));
        await safe();
        await close();
        for (const action of ['request', 'break-glass']) {
            await page.evaluate(() => req(false));
            await page.fill('#ntAccReqReason', 'emergency reason');
            if (action === 'request') await page.click('#idx_dlgOkButton');
            else await page.click('#ntAccBreakGlass');
            await newer();
            await page.evaluate(a => finish(a, {autoApproved:true,grant:{id:1,expiresAt:Date.now()+60000}}), action);
            await safe();
            assert.equal(await page.evaluate(() => allowed), 0);
            await close();
        }
        await page.evaluate(() => { testJit.state.data={policies:{global:{enabled:true}},directory:{nodes:[{id:'n',name:'Node'}],apps:[]}}; testJit.openPolicyEditor('global',''); });
        await page.click('#idx_dlgOkButton');
        await newer();
        await page.evaluate(() => finish('set-policy', {}));
        await safe();
        await close();
        await page.evaluate(() => testJit.openPolicyEditor('global',''));
        await page.click('#ntAccPolDelete');
        await newer();
        await page.evaluate(() => finish('delete-policy', {}));
        await safe();
        await close();
        // Stale results still report through the panel but never raise blocking alerts.
        await page.evaluate(() => req(false));
        await page.fill('#ntAccReqReason', 'valid reason');
        await page.click('#idx_dlgOkButton');
        await newer();
        const alertCount = await page.evaluate(() => alerts.length);
        await page.evaluate(() => finish('request', {request:{id:88}}));
        await safe();
        assert.equal(await page.evaluate(() => alerts.length), alertCount);
        assert.match(await page.evaluate(() => testJit.state.notice), /#88 submitted/);
        await close();
        await page.evaluate(() => req(false));
        await page.fill('#ntAccReqReason', 'valid reason');
        await page.click('#idx_dlgOkButton');
        const navigationAlerts = await page.evaluate(() => { ntNavigationRevision++; return alerts.length; });
        await page.evaluate(() => finish('request', {request:{id:89}}));
        assert.equal(await page.evaluate(() => alerts.length), navigationAlerts);
        assert.match(await page.evaluate(() => testJit.state.notice), /#89 submitted/);
        await close();
        for (const stale of ['modal', 'navigation']) {
            await page.evaluate(() => testJit.openPolicyEditor('global',''));
            await page.click('#ntAccPolDelete');
            if (stale === 'modal') await newer();
            else await page.evaluate(() => { ntNavigationRevision++; });
            const before = await page.evaluate(() => alerts.length);
            await page.evaluate(() => finish('delete-policy', {error:'late delete error'}, 500));
            assert.equal(await page.evaluate(() => alerts.length), before);
            assert.match(await page.evaluate(() => testJit.state.notice), /late delete error/);
            if (stale === 'modal') await safe();
            await close();
        }
        // Failure stays on its originating dialog and does not write into a reopened one.
        await page.evaluate(() => req(false));
        await page.fill('#ntAccReqReason', 'valid reason');
        await page.click('#idx_dlgOkButton');
        await page.evaluate(() => finish('request', {error:'denied'}, 403));
        assert.match(await page.locator('#ntAccReqStatus').textContent(), /denied/);
        await page.click('#idx_dlgOkButton');
        await newer();
        await page.evaluate(() => finish('request', {error:'late failure'}, 403));
        await safe();
        await close();
        // Current owners retain failure feedback and can retry each mutation successfully.
        await page.evaluate(() => req(true));
        await page.click('#ntAccCancelPending');
        await page.evaluate(() => finish('cancel', {error:'cancel failed'}, 500));
        assert.match(await page.locator('#ntAccReqStatus').textContent(), /cancel failed/);
        await page.click('#ntAccCancelPending');
        await page.evaluate(() => finish('cancel', {}));
        await page.waitForFunction(() => !xxModal);
        assert.match(await page.evaluate(() => testJit.state.notice), /cancelled/);

        await page.evaluate(() => req(false));
        await page.fill('#ntAccReqReason', 'emergency reason');
        await page.click('#ntAccBreakGlass');
        await page.evaluate(() => finish('break-glass', {error:'unavailable'}, 500));
        assert.match(await page.locator('#ntAccReqStatus').textContent(), /unavailable/);
        await page.click('#ntAccBreakGlass');
        await page.evaluate(() => finish('break-glass', {grant:{id:9,expiresAt:Date.now()+60000}}));
        await page.waitForFunction(() => !xxModal);
        assert.equal(await page.evaluate(() => allowed), 1);
        assert.match(await page.evaluate(() => testJit.state.notice), /Break-glass grant #9/);

        await page.evaluate(() => req(false));
        await page.fill('#ntAccReqReason', 'valid reason');
        await page.click('#idx_dlgOkButton');
        await page.evaluate(() => finish('request', {request:{id:17}}));
        await page.waitForFunction(() => !xxModal);
        assert.match(await page.evaluate(() => alerts.at(-1)), /#17 submitted/);
        assert.match(await page.evaluate(() => testJit.state.notice), /awaiting administrator approval/);

        await page.evaluate(() => req(false));
        await page.fill('#ntAccReqReason', 'valid reason');
        await page.click('#idx_dlgOkButton');
        await page.evaluate(() => finish('request', {autoApproved:true,grant:{id:10,expiresAt:Date.now()+60000}}));
        await page.waitForFunction(() => !xxModal);
        assert.equal(await page.evaluate(() => allowed), 2);
        assert.match(await page.evaluate(() => testJit.state.notice), /auto-approved/);

        await page.evaluate(() => testJit.openPolicyEditor('global',''));
        await page.click('#idx_dlgOkButton');
        await page.evaluate(() => finish('set-policy', {error:'save failed'}, 500));
        assert.match(await page.locator('#ntAccPolStatus').textContent(), /save failed/);
        await page.click('#idx_dlgOkButton');
        await page.evaluate(() => finish('set-policy', {}));
        await page.waitForFunction(() => !xxModal);
        assert.match(await page.evaluate(() => testJit.state.notice), /policy saved/);

        await page.evaluate(() => testJit.openPolicyEditor('global',''));
        await page.click('#ntAccPolDelete');
        await page.evaluate(() => finish('delete-policy', {error:'delete failed'}, 500));
        assert.match(await page.evaluate(() => alerts.at(-1)), /delete failed/);
        assert.equal(await page.locator('#ntAccPolDelete').count(), 1);
        await page.click('#ntAccPolDelete');
        await page.evaluate(() => finish('delete-policy', {}));
        await page.waitForFunction(() => !xxModal);
        assert.match(await page.evaluate(() => testJit.state.notice), /policy removed/);

        for (const action of ['cancel', 'break-glass', 'set-policy']) {
            if (action === 'set-policy') {
                await page.evaluate(() => testJit.openPolicyEditor('global',''));
                await page.click('#idx_dlgOkButton');
            } else {
                await page.evaluate(a => req(a === 'cancel'), action);
                if (action === 'cancel') await page.click('#ntAccCancelPending');
                else { await page.fill('#ntAccReqReason', 'emergency reason'); await page.click('#ntAccBreakGlass'); }
            }
            await newer();
            const before = await page.evaluate(() => alerts.length);
            await page.evaluate(a => finish(a, {error:'late failure'}, 500), action);
            await safe();
            assert.equal(await page.evaluate(() => alerts.length), before);
            await close();
        }
        // Chooser's post-hide continuation cannot replace a dialog opened in the delay.
        await page.evaluate(() => testJit.openOverrideChooser());
        await page.click('#idx_dlgOkButton');
        await page.waitForFunction(() => !xxModal);
        await page.evaluate(() => newer());
        await page.waitForTimeout(100);
        await safe();
        await close();
        await page.evaluate(() => testJit.openOverrideChooser());
        await page.click('#idx_dlgOkButton');
        await page.waitForSelector('#ntAccPolEnabled');
        await close();
        await page.evaluate(() => { ntAccessGate.gateConnect('node','n','Node',()=>allowed++); ntNavigationRevision++; var x=queue.find(x=>x.url.includes('?check=')); x.status=200;x.responseText=JSON.stringify({allowed:true});x.onload(); });
        assert.equal(await page.evaluate(() => allowed), 2);
        // Deletion started by a panel button has no shared-dialog owner.
        await page.evaluate(() => {
            const panel = testJit.ensurePanel();
            const button = document.createElement('button');
            button.dataset.ntAccess = 'delete-policy'; button.dataset.scope = 'global'; button.dataset.name = 'Global';
            panel.appendChild(button); button.click();
            newer();
        });
        const panelAlerts = await page.evaluate(() => alerts.length);
        await page.evaluate(() => finish('delete-policy', {error:'panel delete error'}, 500));
        await safe();
        assert.equal(await page.evaluate(() => alerts.length), panelAlerts);
        assert.match(await page.evaluate(() => testJit.state.notice), /panel delete error/);
        await close();
        await page.evaluate(() => { testJit.ensurePanel(); testJit.openPanelAction('approve','42'); });
        await page.click('#ntAccActionSubmit');
        await page.evaluate(() => finish('approve', {error:'try again'}, 500));
        assert.match(await page.locator('#ntAccActionStatus').textContent(), /try again/);
        await page.click('#ntAccActionSubmit');
        await page.evaluate(() => finish('approve', {status:'pending'}));
        assert.match(await page.evaluate(() => testJit.state.notice), /awaiting a second administrator/);
        console.log('JIT modal ownership browser tests passed');
    } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
