'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { chromium } = require('playwright');
const custom = fs.readFileSync('modules/meshcentral/public/scripts/custom.js', 'utf8');
const gateStart = custom.indexOf('    function installOperatorPreviewGate() {');
const gate = custom.slice(gateStart, custom.indexOf('\n    function install() {', gateStart));

function nativeParts(file) {
    const source = fs.readFileSync('modules/meshcentral/views/' + file, 'utf8');
    function between(a, b) {
        const start = source.indexOf('function ' + a + '(');
        const end = source.indexOf('function ' + b + '(', start + 1);
        assert(start >= 0 && end > start, file + ' ' + a);
        return source.slice(start, end);
    }
    return [
        (source.match(/function noteAutoPreviewUserinfo\(next\)\s*\{[^}]*\}/) || [])[0] || (() => { throw new Error(file + ' noteAutoPreviewUserinfo'); })(),
        between('toggleKvmDevice', 'getUserShortStr'),
        between('autoConnectDesktops', 'onMultiDesktopStateChange'),
        between('noteBulkSelection', 'requestDeviceDetails'),
        between('getCheckedDevices', 'getRenderedCheckedDevices'),
        between('onMessage', 'gotoStartViewPage')
    ].join('\n');
}

(async () => {
    const browser = await chromium.launch({ ...(process.env.CHROME ? { executablePath: process.env.CHROME } : {}), headless: true });
    const failures = [];
    try {
        for (const file of ['default3.handlebars', 'default3-min.handlebars']) {
            const page = await browser.newPage();
            await page.setContent('<div id="p1"></div><select id="viewselect"><option value="3">preview</option><option value="1">list</option></select><input id="autoConnectDesktopCheckbox" type="checkbox"><div id="xxAddAgentModal"></div>' + Array.from({length: 10}, (_, i) => '<canvas id="kvmid_' + i + '"></canvas>').join(''));
            await page.addScriptTag({content: `
                var nodes=Array.from({length:10},(_,i)=>({_id:'node/x/'+i,meshid:'m',name:''+i,v:true,conn:1,rights:8}));
                var multiDesktop={},checkedNodeids={},xxdialogMode=0,ntModalRevision=0,ntNavigationRevision=0;
                var bulkSelectionVersion=0,bulkSelectionKey='',autoPreviewGeneration=0,autoPreviewIdentityRevision=0,xxModal={_isShown:true},userinfo={_id:'user/1',siteadmin:0},checks=[],interactive=0,connections=[],confirmation;
                var currentNode=null,currentUser=null,users=null,meshserver={send(){}},devicePagingState=null,deviceUpdates=0;
                function allNodes(){return nodes} function isAdminUser(){return userinfo.siteadmin===4294967295}
                function updateSelf(){} function updateSiteAdmin(){} function updateUserDropdown(){}
                // Rendering is outside this gate fixture; keep the existing
                // canvases in place while allowing callers to request a refresh.
                function updateDevices(){deviceUpdates++}
                function Q(id){return document.getElementById(id)}
                function getNodeFromId(id){return nodes.find(n=>n._id===id)}
                function GetNodeRights(n){return n.rights}
                function setModalContent(){} function format(s,n){return s.replace('{0}',n)}
                function showModal(id,button,cb){confirmation=cb}
                function connectMultiDesktop(n){connections.push(n._id);multiDesktop[n._id]={Stop(){}}}
                window.ntAccessGate={checkAccess(kind,id,cb){checks.push({id,cb})},gateConnect(){interactive++}};
                ${nativeParts(file)}
                ${gate}
                installOperatorPreviewGate();
            `});
            assert.deepEqual(await page.evaluate(() => [typeof visibleKvmCanvas, typeof updateDevices]), ['function', 'function'], file + ' native visibility and refresh dependencies');
            await page.evaluate(() => { connectAllKvmFunction(); confirmation(); });
            assert.equal(await page.evaluate(() => checks.length), 10, file + ' confirmed batch');
            assert.equal(await page.evaluate(() => interactive), 0, file + ' no interactive prompts');
            await page.evaluate(() => {
                checks[0].cb(null,{allowed:true});
                checks[1].cb(null,{gated:true});
                checks[2].cb('offline');
            });
            assert.deepEqual(await page.evaluate(() => connections), ['node/x/0']);
            assert.match(await page.locator('#nt-preview-bulk-notice').textContent(), /2 previews skipped/);
            await page.evaluate(() => { disconnectAllKvmFunction(); checks.slice(3).forEach(x => x.cb(null,{allowed:true})); });
            assert.deepEqual(await page.evaluate(() => connections), ['node/x/0'], file + ' disconnect invalidates pending');
            await page.evaluate(() => { connectAllKvmFunction(); confirmation(); nodes[0].rights=0; checks[10].cb(null,{allowed:true}); });
            assert.deepEqual(await page.evaluate(() => connections), ['node/x/0'], file + ' revoked rights');
            await page.evaluate(() => { ntNavigationRevision++; checks[11].cb(null,{allowed:true}); onMessage(null,{action:'userinfo',userinfo:{_id:'user/1',siteadmin:4294967295}}); checks[12].cb(null,{allowed:true}); });
            assert.deepEqual(await page.evaluate(() => connections), ['node/x/0'], file + ' stale navigation and role');
            await page.evaluate(() => {
                onMessage(null,{action:'userinfo',userinfo:{_id:'user/1',siteadmin:0}}); nodes[0].rights=8;
                connectAllKvmFunction();
                var oldConfirmation=confirmation;
                disconnectAllKvmFunction();
                oldConfirmation();
            });
            assert.equal(await page.evaluate(() => checks.length), 20, file + ' disconnect cancels confirmation');
            await page.evaluate(() => {
                checkedNodeids={'node/x/0':true,'node/x/1':true};
                connectAllKvmFunction();
                delete checkedNodeids['node/x/0'];
                checks[20].cb(null,{allowed:true});
                checks[21].cb(null,{allowed:true});
            });
            assert.deepEqual(await page.evaluate(() => connections), ['node/x/0'], file + ' selection change invalidates batch');
            await page.evaluate(() => {
                checkedNodeids={'node/x/2':true};
                connectAllKvmFunction();
                window.dispatchEvent(new Event('pagehide'));
                checks[22].cb(null,{allowed:true});
            });
            assert.deepEqual(await page.evaluate(() => connections), ['node/x/0'], file + ' logout/pagehide invalidates pending');
            await page.evaluate(() => {
                window.dispatchEvent(new Event('pageshow'));
                connectAllKvmFunction();
                checks[22].cb(null,{allowed:true});
            });
            assert.deepEqual(await page.evaluate(() => connections), ['node/x/0'], file + ' old pagehide token remains invalid');
            await page.evaluate(() => checks[23].cb(null,{allowed:true}));
            assert.deepEqual(await page.evaluate(() => connections), ['node/x/0','node/x/2'], file + ' pageshow permits fresh work, not old work');
            await page.evaluate(() => {
                checkedNodeids={'node/x/3':true};
                connectAllKvmFunction();
                window.dispatchEvent(new Event('beforeunload', {cancelable:true}));
                connectAllKvmFunction();
                checks[24].cb(null,{allowed:true});
            });
            assert.deepEqual(await page.evaluate(() => connections), ['node/x/0','node/x/2'], file + ' old unload token remains invalid');
            await page.evaluate(() => checks[25].cb(null,{allowed:true}));
            assert.deepEqual(await page.evaluate(() => connections), ['node/x/0','node/x/2','node/x/3'], file + ' cancelled unload permits fresh work, not old work');
            await page.evaluate(() => {
                checkedNodeids={'node/x/4':true};
                connectAllKvmFunction();
                onMessage(null,{action:'userinfo',userinfo:{_id:'user/1',siteadmin:4294967295}});
                checks[26].cb(null,{allowed:true});
            });
            assert.deepEqual(await page.evaluate(() => connections), ['node/x/0','node/x/2','node/x/3'], file + ' role change alone invalidates');
            await page.evaluate(() => {
                onMessage(null,{action:'userinfo',userinfo:{_id:'user/1',siteadmin:0}});
                checkedNodeids={'node/x/5':true};
                connectAllKvmFunction();
                onMessage(null,{action:'event',event:{action:'accountchange',nolog:true,account:{_id:'user/1',siteadmin:4294967295}}});
                onMessage(null,{action:'event',event:{action:'accountchange',nolog:true,account:{_id:'user/1',siteadmin:0}}});
                checks[27].cb(null,{allowed:true});
            });
            const afterRoleRoundTrip = await page.evaluate(() => connections.slice());
            try {
                assert.deepEqual(afterRoleRoundTrip, ['node/x/0','node/x/2','node/x/3'], file + ' role changed and restored invalidates');
                await page.evaluate(() => { connectAllKvmFunction(); checks[28].cb(null,{allowed:true}); });
                assert.deepEqual(await page.evaluate(() => connections), ['node/x/0','node/x/2','node/x/3','node/x/5'], file + ' new work after role changes');
                await page.evaluate(() => {
                    onMessage(null,{action:'event',event:{action:'accountchange',nolog:true,account:{_id:'user/1',siteadmin:0}}});
                    checkedNodeids={'node/x/6':true};
                    connectAllKvmFunction();
                    checks[29].cb(null,{allowed:true});
                });
                assert.deepEqual(await page.evaluate(() => connections), ['node/x/0','node/x/2','node/x/3','node/x/5','node/x/6'], file + ' same-role native update permits fresh work');
                await page.evaluate(() => {
                    checkedNodeids={'node/x/7':true};
                    connectAllKvmFunction();
                    updateSelf=function(){};
                    checks[30].cb(null,{allowed:true});
                    connectAllKvmFunction();
                });
                assert.equal(await page.evaluate(() => checks.length), 31, file + ' replaced observer fails closed');
                assert.deepEqual(await page.evaluate(() => connections), ['node/x/0','node/x/2','node/x/3','node/x/5','node/x/6'], file + ' replaced observer rejects pending approval');
            } catch (err) { failures.push(err); }
            await page.evaluate(() => { visibleKvmCanvas=undefined; connectAllKvmFunction(); });
            assert.match(await page.locator('#nt-preview-bulk-notice').textContent(), /visibility cannot be verified/i, file + ' missing visibility reports and fails closed');
            await page.close();
        }
    } finally { await browser.close(); }
    if (failures.length) throw new AggregateError(failures, failures.map(err => err.message).join('\n'));
})().catch(err => { console.error(err); process.exitCode = 1; });
