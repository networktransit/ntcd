'use strict';
// Real panel lifecycle and dialog code in a stubbed host; no server mutations.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { chromium } = require('playwright');
const src = fs.readFileSync('modules/meshcentral/public/scripts/custom.js', 'utf8');
const template = fs.readFileSync('modules/meshcentral/views/default3.handlebars', 'utf8');
const nativeTemplate = fs.readFileSync('modules/meshcentral/views/default.handlebars', 'utf8');
const between = (text, start, end) => {
    const a = text.indexOf(start), b = text.indexOf(end, a + start.length);
    assert(a >= 0 && b > a, start);
    return text.slice(a, b);
};
const visible = between(src, '    window.ntNavPanelVisible =', '    // Cooperative inert ownership');
const isolation = between(src, '    // Cooperative inert ownership', '    function syncActiveNavigation');
const labels = between(src, '    var navigationLabels =', '    window.ntNavPanelVisible =');
const navSync = between(src, '    function syncActiveNavigation(', '    function labelNativeNavigation(');
const showModal = between(template, '        function showModal(', '        function copyAgentIdValue(');
const nativeDialog = between(nativeTemplate, '        function setDialogMode(', '        function dialogclose(');
const drawerStart = src.indexOf('/* Responsive full-admin navigation:');
const drawer = between(src.slice(drawerStart), '(function () {', '\n}());') + '\n}());';
const ids = ['ntSessionPolicyPanel', 'ntLiveSessionsPanel', 'ntVaultPanel', 'ntAccessPanel', 'ntSettingsPanel'];
const navs = ['LeftMenuSessionPolicy', 'LeftMenuLiveSessions', 'LeftMenuVault', 'LeftMenuAccess', 'LeftMenuSettings'];
function sourceFunction(part, name) {
    const start = part.indexOf('    function ' + name + '(');
    const end = part.indexOf('\n    }', start);
    assert(start >= 0 && end > start, name);
    return part.slice(start, end + 6);
}
const sections = ids.map((id, i) => {
    const section = between(src, "    var PANEL_ID = '" + id + "';", '\n}());');
    const registration = section.match(/    window\.ntPanelIsolation\.register\(PANEL_ID[^\n]+/);
    assert(registration, id);
    return `(() => {
        var PANEL_ID=${JSON.stringify(id)}, NAV_ID=${JSON.stringify(navs[i])},
            state={open:false,selected:{},data:{},ticker:null,poll:null,busy:{}}, REFRESH_MS=10000;
        function requestGlobalPolicy(){} function loadPolicyGroups(){} function hookServerMessages(){}
        function renderPanel(){if(PANEL_ID==='ntSessionPolicyPanel') document.querySelector('#'+PANEL_ID+' [data-nt-policy-form]').innerHTML='<button>Policy action</button>';}
        function canDisconnect(){return true} function requestSessions(){} function tickDuration(){}
        function onPanelClick(){} function load(){if(window.throwOnLoad)throw Error('load injected')}
        function rotationsData(){return {}} function pollDiscovery(){} function isFullAdmin(){return true}
        function stopPendingTicker(){} function esc(x){return String(x)}
        function api(method,query,body,cb){cb(null,{})} function setNotice(){}
        ${sourceFunction(section, 'ensurePanel')}
        ${sourceFunction(section, 'showPanel')}
        ${sourceFunction(section, 'hidePanel')}
        ${sourceFunction(section, 'hookGo')}
        ${i === 3 ? sourceFunction(section, 'openPanelAction') : ''}
        ${registration[0]}
        hookGo();
        window.panels[${i}]={show:showPanel,hide:hidePanel,isOpen:()=>state.open${i === 3 ? ',openAction:openPanelAction' : ''}};
    })();`;
}).join('\n');
const panelGlobals = `
    window.ntHideSessionPolicy=()=>panels[0].hide(); window.ntHideLiveSessions=()=>panels[1].hide();
    window.ntAccessHidePanel=v=>panels[3].hide(v); window.ntSettingsHidePanel=v=>panels[4].hide(v);
`;
const navigation = `
    window.panels=[]; window.xxcurrentView=52;
    window.go=function(view){
        window.ntNavigationRevision=(window.ntNavigationRevision||0)+1; window.xxcurrentView=view;
        const id=({1:'LeftMenuMyDevices',2:'LeftMenuMyAccount',52:'LeftMenuRecordedEvents'})[view];
        ['LeftMenuMyDevices','LeftMenuMyAccount','LeftMenuRecordedEvents'].forEach(x=>{
            const n=document.getElementById(x); if(n)n.classList.toggle('lbbuttonsel',x===id);
        });
        window.ntSyncActiveNav();
    };
    ${labels} ${visible} ${isolation} ${navSync} ${sections} ${panelGlobals}
`;
const navHtml = navs.map(id => `<button id="${id}">${id}</button>`).join('') +
    '<button id="LeftMenuRecordedEvents">Audit</button><button id="LeftMenuMyDevices">Devices</button><button id="LeftMenuMyAccount">Account</button>';
(async () => {
    const browser = await chromium.launch({ headless: true, ...(process.env.CHROME ? { executablePath: process.env.CHROME } : {}) });
    try {
        for (const viewport of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
            const page = await browser.newPage({ viewport });
            await page.setContent(`<!doctype html><style>#xxAddAgentModal,#dialog{display:none} #xxAddAgentModal.show{display:block}</style>
                <header><button id="header">Header</button></header><nav id="page_leftbar">${navHtml}</nav>
                <main id="column_l"><button id="audit">Audit filter</button><button id="replay">Replay</button></main>
                <footer id="footer"><a id="terms" href="#">Terms</a></footer>
                <div id="xxAddAgentModal" class="modal" tabindex="-1" role="dialog"><div class="modal-dialog"><div class="modal-content">
                <button id="shared">Shared</button><button id="idx_dlgOkButton">OK</button><button id="idx_dlgCancelButton">Cancel</button><button id="idx_dlgDeleteButton">Delete</button>
                </div></div></div><div id="dialog" role="dialog"><button>Native dialog</button></div>`);
            await page.addScriptTag({ path: require.resolve('bootstrap/dist/js/bootstrap.bundle.min.js') });
            await page.addScriptTag({ content: `var xxModal=null,ntModalRevision=0,xxdialogMode=0;
                function Q(id){return document.getElementById(id)} function QE(id,v){Q(id).disabled=!v}
                function QV(id,v){Q(id).style.display=v?'':'none'} ${showModal} ${navigation}` });
            for (let i = 0; i < ids.length; i++) {
                await page.focus('#audit');
                await page.evaluate(i => { panels[i].show(); if (!document.querySelector('#column_l').inert) throw Error('not synchronous'); }, i);
                assert.equal(await page.evaluate(() => document.activeElement.id), ids[i]);
                for (const key of ['Tab', 'Shift+Tab']) {
                    const seen = [];
                    for (let j = 0; j < 16; j++) { await page.keyboard.press(key); seen.push(await page.evaluate(() => document.activeElement.id)); }
                    assert(!seen.some(id => ['audit', 'replay', 'terms'].includes(id)), `${ids[i]} ${key}: ${seen}`);
                    assert(seen.includes('LeftMenuMyDevices'));
                }
                await page.evaluate(i => panels[i].hide(false), i);
                assert.equal(await page.evaluate(() => document.querySelector('#column_l').inert), false);
            }
            // Every ordered switch, and an exception during every ordered switch.
            for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) if (i !== j) {
                await page.evaluate(([i, j]) => { panels[i].show(); panels[j].show(); }, [i, j]);
                assert.equal(await page.evaluate(() => document.activeElement.id), ids[j]);
                await page.evaluate(([i, j, ids]) => {
                    go(52); panels[i].show(); document.getElementById(ids[i]).focus();
                    const old = document.getElementById(ids[j]); if (old) old.remove();
                    const create = document.createElement;
                    document.createElement = function (tag) { if (tag === 'section') throw Error('injected'); return create.apply(this, arguments); };
                    try { panels[j].show(); throw Error('expected failure'); }
                    catch (e) { if (e.message !== 'injected') throw e; }
                    finally { document.createElement = create; }
                }, [i, j, ids]);
                assert.deepEqual(await page.evaluate(() => panels.map(p => p.isOpen())), [false, false, false, false, false]);
                assert.equal(await page.evaluate(() => document.activeElement.id), 'LeftMenuRecordedEvents');
                assert.equal(await page.evaluate(() => document.querySelector('#column_l').inert), false);
                assert.deepEqual(await page.evaluate(() => Array.from(document.querySelectorAll('#page_leftbar .nt-active')).map(x => x.id)), ['LeftMenuRecordedEvents']);
            }
            await page.evaluate(() => {
                const n = document.querySelector('#column_l'); n.inert = true; panels[0].show(); panels[0].hide();
                if (!n.inert) throw Error('lost pre-existing inert'); n.inert = false;
                window.otherOwner = {}; ntInertLocks.acquire(n, otherOwner); panels[0].show(); panels[0].hide();
                if (!n.inert) throw Error('lost registered owner'); ntInertLocks.release(n, otherOwner);
                if (n.inert) throw Error('leaked lock');
            });
            // Exercise the actual Access action dialog while navigating beneath it.
            for (const [view, expected] of [[52, 'LeftMenuRecordedEvents'], [1, 'LeftMenuMyDevices'], [2, 'LeftMenuMyAccount']]) {
                for (const intermediate of [false, true]) {
                    await page.evaluate(([view, intermediate]) => {
                        panels[3].show(); panels[3].openAction('deny', 18, document.querySelector('#ntAccessPanel [data-nt-access=refresh]'));
                        if (intermediate) panels[4].show(); go(view);
                    }, [view, intermediate]);
                    assert.equal(await page.getByRole('dialog', { name: 'Deny access request #18' }).count(), 1);
                    for (const key of ['Tab', 'Shift+Tab']) {
                        await page.keyboard.press(key);
                        assert(await page.evaluate(() => document.activeElement === document.body || !!document.activeElement.closest('#ntAccActionDialog')));
                    }
                    await page.locator('#ntAccActionCancel').click();
                    await page.waitForFunction(id => document.activeElement.id === id, expected);
                    assert.deepEqual(await page.evaluate(() => panels.map(p => p.isOpen())), [false, false, false, false, false]);
                }
            }
            await page.evaluate(() => {
                panels[3].show(); panels[3].openAction('deny', 20, document.querySelector('#ntAccessPanel [data-nt-access=refresh]')); go(1);
                document.querySelector('#ntAccActionDialog').addEventListener('close', () => document.querySelector('#header').focus());
            });
            await page.locator('#ntAccActionCancel').click();
            await page.waitForFunction(() => document.activeElement.id === 'header');
            await page.evaluate(() => new Promise(resolve => setTimeout(resolve, 30)));
            assert.equal(await page.evaluate(() => document.activeElement.id), 'header');
            // Shared Bootstrap modal keeps focus until its actual hidden event.
            await page.evaluate(() => { showModal('xxAddAgentModal', 'idx_dlgOkButton', null); });
            await page.waitForFunction(() => document.querySelector('#xxAddAgentModal').classList.contains('show'));
            await page.focus('#shared');
            await page.evaluate(() => panels[0].show());
            assert.equal(await page.evaluate(() => !!document.activeElement.closest('#xxAddAgentModal')), true);
            await page.evaluate(() => xxModal.hide());
            await page.waitForFunction(() => xxModal === null && document.activeElement.id === 'ntSessionPolicyPanel');
            await page.close();
        }
        // Legacy native dialog controller remains outside the inert workspace.
        const page = await browser.newPage();
        await page.setContent(`<nav id="page_leftbar"><button id="LeftMenuVault">Vault</button></nav><main id="column_l"><button id="audit">Audit</button></main><footer id="footer"></footer>
            <div id="uiMenu"></div><div id="dialog" style="display:none"><button id="nativeDialog">Dialog</button><span id="id_dialogtitle"></span><span id="id_dialogclose"></span>
            <span id="idx_dlgButtonBar"></span><span id="idx_dlgMoreButtons"></span><span id="id_dialogOptions"></span><span id="id_dialogMessage"></span>
            ${Array.from({length:23}, (_, i) => `<div id="dialog${i + 1}"></div>`).join('')}
            <button id="idx_dlgOkButton">OK</button><button id="idx_dlgCancelButton">Cancel</button><button id="idx_dlgDeleteButton">Delete</button></div>`);
        await page.addScriptTag({ content: `window.panels=[];window.go=function(){};
            function Q(id){return document.getElementById(id)} function QS(id){return Q(id).style}
            function QE(id,v){Q(id).disabled=!v} function QV(id,v){Q(id).style.display=v?'':'none'}
            function QH(id,v){Q(id).innerHTML=v} function setSessionActivity(){} function MoreToggle(){}
            ${nativeDialog} ${visible} ${isolation} ${sections} ${panelGlobals}` });
        await page.evaluate(() => { panels[2].show(); setDialogMode(1, 'Dialog', 3); document.querySelector('#nativeDialog').focus(); panels[4].show(); });
        assert.equal(await page.evaluate(() => document.activeElement.id), 'nativeDialog');
        for (const key of ['Tab', 'Shift+Tab']) { await page.keyboard.press(key); assert.notEqual(await page.evaluate(() => document.activeElement.id), 'audit'); }
        await page.close();
        // Mobile drawer close must not steal panel focus; closing returns to Menu.
        const mobile = await browser.newPage({ viewport: { width: 390, height: 844 } });
        await mobile.setContent(`<style>body.nt-admin-drawer-ready:not(.nt-admin-drawer-open) #page_leftbar{visibility:hidden}</style>
            <header id="masthead"></header><nav id="page_leftbar"><a href="#" id="LeftMenuVault">Vault</a>
            <a href="#" id="LeftMenuRecordedEvents">Audit</a><a href="#" id="LeftMenuMyDevices">Devices</a><a href="#" id="LeftMenuMyAccount">Account</a></nav>
            <main id="column_l"><button id="audit">Audit</button></main><footer id="footer"></footer>`);
        await mobile.addScriptTag({ content: `window.userinfo={siteadmin:4294967295};${navigation}
            document.querySelector('#LeftMenuVault').addEventListener('click',e=>{e.preventDefault();panels[2].show()}); ${drawer}` });
        await mobile.click('#ntAdminMenuButton'); await mobile.click('#LeftMenuVault');
        assert.equal(await mobile.evaluate(() => document.activeElement.id), 'ntVaultPanel');
        await mobile.focus('#ntVaultPanel button'); await mobile.evaluate(() => panels[2].hide(true));
        assert.equal(await mobile.evaluate(() => document.activeElement.id), 'ntAdminMenuButton');
        for (const [view, expected] of [[52, 'LeftMenuRecordedEvents'], [1, 'LeftMenuMyDevices'], [2, 'LeftMenuMyAccount']]) {
            for (const intermediate of [false, true]) {
                await mobile.evaluate(([view, intermediate]) => {
                    panels[3].show(); panels[3].openAction('deny', 45, document.querySelector('#ntAccessPanel [data-nt-access=refresh]'));
                    if (intermediate) panels[4].show(); go(view);
                }, [view, intermediate]);
                assert.equal(await mobile.evaluate(() => !!document.activeElement.closest('#ntAccActionDialog')), true);
                await mobile.locator('#ntAccActionCancel').click();
                await mobile.waitForFunction(() => document.activeElement.id === 'ntAdminMenuButton');
                assert.equal(await mobile.evaluate(() => document.querySelector('#column_l').inert), false);
                assert.deepEqual(await mobile.evaluate(() => panels.map(p => p.isOpen())), [false, false, false, false, false]);
                assert.deepEqual(await mobile.evaluate(() => Array.from(document.querySelectorAll('#page_leftbar .nt-active')).map(n => n.id)), [expected]);
            }
        }
        await mobile.close();
        console.log('Custom panel keyboard browser tests passed.');
    } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
