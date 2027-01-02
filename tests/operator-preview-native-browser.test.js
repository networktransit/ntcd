'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { chromium } = require('playwright');

const custom = fs.readFileSync('modules/meshcentral/public/scripts/custom.js', 'utf8');
const gate = custom.slice(custom.indexOf('    function installOperatorPreviewGate() {'), custom.indexOf('\n    function install() {', custom.indexOf('    function installOperatorPreviewGate() {')));
assert(gate.includes('window.connectMultiDesktop ='));
const checkStart = custom.indexOf('    function checkAccess(kind, ref, callback) {');
const accessCheck = custom.slice(checkStart, custom.indexOf('    function gateConnect(', checkStart));
assert(accessCheck.includes("api('GET'"));

function nativeLoop(file, minified) {
    const text = fs.readFileSync('modules/meshcentral/views/' + file, 'utf8');
    const timer = text.search(/connectMultiDesktop\(node,\s*1\)/);
    assert(timer >= 0);
    const start = text.lastIndexOf(minified ? 'for(var u in r){' : 'for (var i in kvmDivs) {', timer);
    const end = text.indexOf(minified ? 'for(var u in multiDesktop)' : 'for (var i in multiDesktop)', timer);
    assert(start >= 0 && end > timer);
    return text.slice(start, end);
}
function nativePreviewLifecycle(file) {
    const text = fs.readFileSync('modules/meshcentral/views/' + file, 'utf8');
    const modern = file.startsWith('default3');
    const prefix = modern ? 'autoPreview' : 'nativePreview';
    const initializers = ['Generation', 'IdentityRevision'].map(suffix => {
        const match = text.match(new RegExp('\\b' + prefix + suffix + '\\s*=\\s*0\\b'));
        assert(match, file + ' native ' + suffix + ' initialization');
        return 'var ' + match[0] + ';';
    });
    if (!modern) {
        const invalidator = text.match(/function invalidateNativePreviews\(\)\s*\{\s*nativePreviewGeneration\+\+;?\s*\}/);
        assert(invalidator, file + ' native preview invalidator');
        initializers.push(invalidator[0]);
    }
    return initializers.join('\n');
}
function nativeVisibility(file) {
    const text = fs.readFileSync('modules/meshcentral/views/' + file, 'utf8');
    const start = text.indexOf('function visibleKvmCanvas(');
    const end = text.indexOf('function connectAllKvmFunction(', start);
    assert(start >= 0 && end > start);
    return text.slice(start, end);
}
function nativeBulk(file) {
    const text = fs.readFileSync('modules/meshcentral/views/' + file, 'utf8');
    const start = text.indexOf('function autoConnectDesktops(');
    const end = text.indexOf('function onMultiDesktopStateChange(', start);
    assert(start >= 0 && end > start);
    return text.slice(start, end);
}
function nativeSelection(file) {
    const text = fs.readFileSync('modules/meshcentral/views/' + file, 'utf8');
    function part(startName, endName) {
        const start = text.indexOf('function ' + startName + '(');
        const end = text.indexOf('function ' + endName + '(', start);
        assert(start >= 0 && end > start, file + ' ' + startName);
        return text.slice(start, end);
    }
    const legacy = file === 'default.handlebars' || file === 'default-min.handlebars';
    return [
        part('selectallButtonFunction', 'groupActionFunction'),
        part('cmmeshaction', 'cmconnectfilesaction'),
        legacy ? part('observeBulkSelection', 'validBulkDeviceTargets') : part('noteBulkSelection', 'captureBulkContext'),
        legacy ? part('deselectBulkDeviceIds', 'uncheckAllDevices') : part('deselectBulkTargets', 'getRenderedCheckedDevices')
    ].join('\n');
}
function nativeConnect(file) {
    const text = fs.readFileSync('modules/meshcentral/views/' + file, 'utf8');
    const start = text.indexOf('function connectMultiDesktop(');
    const end = text.indexOf('function getMeshActions(', start);
    assert(start >= 0 && end > start);
    return text.slice(start, end);
}

(async () => {
    const browser = await chromium.launch({ ...(process.env.CHROME ? { executablePath: process.env.CHROME } : {}), headless: true });
    const failures = [];
    try {
        for (const [file, minified] of [['default.handlebars', false], ['default-min.handlebars', true], ['default3.handlebars', false], ['default3-min.handlebars', true]]) {
            const page = await browser.newPage();
            await page.setContent('<select id="viewselect"><option value="3">preview</option><option value="1">list</option></select><button id="SelectAllButton"></button><input type="checkbox" id="autoConnectDesktopCheckbox" checked><div><div name="xxdevice3" id="devnode/x/0"><input class="m DeviceCheckbox" value="devid_node/x/0" type="checkbox" onchange="p1devcheck(event)"><div id="xkvmid_0"></div></div><div name="xxdevice3" id="devnode/x/1"><input class="m DeviceCheckbox" value="devid_node/x/1" type="checkbox" onchange="p1devcheck(event)"><div id="xkvmid_1"></div></div></div>');
            await page.addScriptTag({ content: `
                var nodes=[{_id:'node/x/0',meshid:'m',name:'A',v:true,conn:1,agent:{id:1}},{_id:'node/x/1',meshid:'m',name:'B',v:true,conn:1,agent:{id:1}}];
                var multiDesktop={}, checkedNodeids={}, desktopNode=null, desktop=null, currentNode=null;
                ${nativePreviewLifecycle(file)}
                var bulkSelectionRevision=0,bulkSelectionSnapshot='[]',bulkSelectionVersion=0,bulkSelectionKey='[]',customui=null;
                var contextelement={attributes:{onclick:{value:'abcdefghijmxx'}}};
                var checks=[], connections=[], nativeInvocations=[], unrelated=0;
                var meshserver={}, serverPublicNamePort='', authCookie='', authRelayCookie='', domainUrl='';
                var xxcurrentView=0, attemptWebRTC=false, webrtcconfiguration={}, multidesktopsettings={};
                function onMultiDesktopStateChange(){} function mdeskAdjust(){}
                function CreateAgentRemoteDesktop(){return {}}
                function CreateAgentRedirect(){
                    return {m:{mouseCursorActive(){}}, Start(id){connections.push(id)}, Stop(){}};
                }
                function allNodes(){return nodes}
                function isAdminUser(){return false}
                function updateSelf(){} function updateSiteAdmin(){}
                function Q(id){return document.getElementById(id)}
                function QE(){} function QV(){} function getCheckedDevices(){return Object.keys(checkedNodeids)}
                function getNodeFromId(id){return nodes.find(n=>n._id===id)}
                function GetNodeRights(){return 0xffffffff}
                function toggleKvmDevice(){}
                ${nativeVisibility(file)}
                ${nativeBulk(file)}
                ${nativeSelection(file)}
                ${nativeConnect(file)}
                var nativeConnector=connectMultiDesktop;
                connectMultiDesktop=function(node,type){nativeInvocations.push(node._id);return nativeConnector.apply(this,arguments)};
                function api(method,path,body,cb){
                    var params=new URLSearchParams(path.slice(1));
                    if(method!=='GET'||params.get('check')!=='1'||params.get('kind')!=='node') throw Error('unexpected access request');
                    checks.push({id:params.get('ref'),cb});
                }
                ${accessCheck}
                window.ntAccessGate={checkAccess};
                function updateDevices(){
                    setTimeout(function(){unrelated++},100);
                    ${minified ? 'var r=nodes.map(n=>n._id), T={x:180,y:101}, E=T, i=3, o=3, t;' : 'var kvmDivs=nodes.map(n=>n._id), vsize={x:180,y:101}, view=3;'}
                    ${nativeLoop(file, minified)}
                    setTimeout(function(){unrelated++},100);
                }
                ${gate}
                installOperatorPreviewGate();
                Q('SelectAllButton').onclick=selectallButtonFunction;
            ` });
            await page.evaluate(() => updateDevices());
            await page.waitForFunction(() => checks.length === 2);
            assert.deepEqual(await page.evaluate(() => checks.map(x => x.id)), ['node/x/0', 'node/x/1'], file);
            await page.evaluate(() => {
                checks[0].cb(null,{allowed:true});
                Q('xkvmid_1').style.display = 'none';
                checks[1].cb(null,{allowed:true});
            });
            try {
                assert.deepEqual(await page.evaluate(() => connections), ['node/x/0'], file + ' approved visible target only');
                assert.deepEqual(await page.evaluate(() => nativeInvocations), ['node/x/0'], file + ' gate rejects hidden target before native connector');
            } catch (err) { failures.push(err); }
            assert.equal(await page.evaluate(() => unrelated), 2, file + ' unrelated timers run');
            await page.evaluate(() => {
                multiDesktop = {};
                Q('xkvmid_1').style.display = '';
                document.querySelectorAll('canvas').forEach(c => c.remove());
                updateDevices();
                Q('autoConnectDesktopCheckbox').checked = false;
                Q('autoConnectDesktopCheckbox').checked = true;
            });
            await page.waitForFunction(() => unrelated === 4);
            assert.equal(await page.evaluate(() => checks.length), 2, file + ' stale timers fail closed');
            await page.evaluate(() => {
                connections=[]; multiDesktop={};
                document.querySelectorAll('canvas').forEach(c => c.remove());
                updateDevices();
            });
            await page.waitForFunction(() => checks.length === 4 && unrelated === 6);
            assert.deepEqual(await page.evaluate(() => checks.slice(2).map(c=>c.id)), ['node/x/0','node/x/1'], file + ' fresh target-specific checks');
            await page.evaluate(async () => {
                await new Promise(resolve => setTimeout(() => { checks[3].cb(null,{allowed:false,gated:true}); resolve(); }, 0));
            });
            assert.deepEqual(await page.evaluate(() => connections), [], file + ' denied target and pending target do not connect');
            await page.evaluate(async () => {
                await new Promise(resolve => setTimeout(() => { checks[2].cb(null,{allowed:true}); resolve(); }, 0));
            });
            assert.deepEqual(await page.evaluate(() => connections), ['node/x/0'], file + ' out-of-order approval connects only its target');
            await page.evaluate(() => { checks[3].cb(null,{allowed:true}); checks[2].cb(null,{allowed:true}); });
            assert.deepEqual(await page.evaluate(() => connections), ['node/x/0'], file + ' duplicate callbacks cannot connect another target');
            await page.evaluate(() => {
                connections=[]; multiDesktop={};
                document.querySelectorAll('canvas').forEach(c => c.remove());
                updateDevices();
            });
            await page.waitForFunction(() => checks.length === 6 && unrelated === 8);
            await page.evaluate(async () => {
                await new Promise(resolve => setTimeout(() => { checks[5].cb(null,{allowed:true}); resolve(); }, 0));
            });
            assert.deepEqual(await page.evaluate(() => connections), ['node/x/1'], file + ' second target approval cannot authorize first');
            await page.evaluate(async () => {
                await new Promise(resolve => setTimeout(() => { checks[4].cb(null,{allowed:false}); resolve(); }, 0));
            });
            assert.deepEqual(await page.evaluate(() => connections), ['node/x/1'], file + ' later denial cannot connect');
            await page.evaluate(() => {
                connections=[]; multiDesktop={}; checkedNodeids={'node/x/0':true};
                document.querySelectorAll('canvas').forEach(c => c.remove());
                updateDevices();
            });
            await page.waitForFunction(() => unrelated === 10);
            assert.deepEqual(await page.evaluate(() => checks.slice(6).map(c=>c.id)), ['node/x/0'], file + ' automatic preview respects initial selection');
            await page.evaluate(() => {
                checkedNodeids={'node/x/1':true};
                checks[6].cb(null,{allowed:true});
            });
            assert.deepEqual(await page.evaluate(() => connections), [], file + ' visible target deselected during check cannot connect');
            await page.evaluate(() => {
                checkedNodeids={};
                document.querySelectorAll('canvas').forEach(c => c.remove());
                updateDevices();
            });
            await page.waitForFunction(() => checks.length === 9 && unrelated === 12);
            await page.evaluate(() => {
                checkedNodeids={'node/x/1':true};
                checks[7].cb(null,{allowed:true});
                checks[8].cb(null,{allowed:true});
            });
            assert.deepEqual(await page.evaluate(() => connections), [], file + ' changed selection invalidates pending checks');
            await page.evaluate(() => {
                connections=[]; multiDesktop={}; checkedNodeids={'node/x/0':true};
                document.querySelectorAll('canvas').forEach(c => c.remove());
                updateDevices();
            });
            await page.waitForFunction(() => checks.length === 10 && unrelated === 14);
            await page.evaluate(() => { checkedNodeids={}; checks[9].cb(null,{allowed:true}); });
            assert.deepEqual(await page.evaluate(() => connections), [], file + ' clearing a selected target invalidates its pending check');
            await page.evaluate(() => {
                checkedNodeids={'node/x/0':true};
                document.querySelectorAll('canvas').forEach(c => c.remove());
                updateDevices();
                checkedNodeids={'node/x/1':true};
            });
            await page.waitForFunction(() => unrelated === 16);
            assert.equal(await page.evaluate(() => checks.length), 10, file + ' timer retains its scheduling selection');
            for (const kind of ['device', 'select-all', 'group', 'custom-deselect']) {
                for (const stage of ['timer', 'approval']) {
                    const base = await page.evaluate(({kind}) => {
                        multiDesktop={}; connections=[]; checkedNodeids={};
                        document.querySelectorAll('canvas').forEach(c => c.remove());
                        document.querySelectorAll('.DeviceCheckbox').forEach(c => { c.checked=false; });
                        p1updateInfo();
                        const boxes=document.querySelectorAll('.DeviceCheckbox');
                        boxes[0].click();
                        if (kind === 'select-all' || kind === 'group') boxes[1].click();
                        return {checks:checks.length, unrelated};
                    }, {kind});
                    const roundTrip = async () => page.evaluate(({kind, legacy}) => {
                        const boxes=document.querySelectorAll('.DeviceCheckbox');
                        if (kind === 'device') { boxes[0].click(); boxes[0].click(); }
                        else if (kind === 'select-all') { Q('SelectAllButton').click(); Q('SelectAllButton').click(); }
                        else if (kind === 'group') { cmmeshaction(2); cmmeshaction(1); }
                        else {
                            if (legacy) deselectBulkDeviceIds(['node/x/0']);
                            else deselectBulkTargets(['node/x/0']);
                            boxes[0].click();
                        }
                    }, {kind, legacy:file === 'default.handlebars' || file === 'default-min.handlebars'});
                    await page.evaluate(() => updateDevices());
                    if (stage === 'timer') await roundTrip();
                    await page.waitForFunction(n => unrelated === n, base.unrelated + 2);
                    if (stage === 'timer') {
                        assert.equal(await page.evaluate(() => checks.length), base.checks, file + ' ' + kind + ' timer round trip');
                    } else {
                        const expected = kind === 'select-all' || kind === 'group' ? 2 : 1;
                        assert.equal(await page.evaluate(() => checks.length), base.checks + expected, file + ' ' + kind + ' pending checks');
                        await roundTrip();
                        await page.evaluate(n => checks.slice(n).forEach(c => c.cb(null,{allowed:true})), base.checks);
                        assert.deepEqual(await page.evaluate(() => connections), [], file + ' ' + kind + ' approval round trip');
                    }
                }
            }
            await page.evaluate(() => { visibleKvmCanvas=undefined; connectAllKvmFunction(); });
            assert.deepEqual(await page.evaluate(() => connections), [], file + ' unavailable native visibility blocks bulk before native call');
            assert.match(await page.locator('#nt-preview-bulk-notice').textContent(), /visibility cannot be verified/i, file + ' missing visibility is reported');
            await page.close();
        }
    } finally {
        await browser.close();
    }
    if (failures.length) throw new AggregateError(failures, failures.map(err => err.message).join('\n'));
})().catch(err => { console.error(err); process.exitCode = 1; });
