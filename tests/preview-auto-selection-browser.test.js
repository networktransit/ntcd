'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { chromium } = require('playwright');

const custom = fs.readFileSync('modules/meshcentral/public/scripts/custom.js', 'utf8');
const gateStart = custom.indexOf('    function installOperatorPreviewGate() {');
const gate = custom.slice(gateStart, custom.indexOf('\n    function install() {', gateStart));

function nativeFunction(source, name, next) {
    const start = source.indexOf('function ' + name + '(');
    const end = source.indexOf('function ' + next + '(', start + 1);
    assert(start >= 0 && end > start, `native ${name} missing`);
    return source.slice(start, end);
}

function standaloneFunction(source, name) {
    const start = source.indexOf('function ' + name + '(');
    assert(start >= 0, `native ${name} missing`);
    const open = source.indexOf('{', start);
    let depth = 0;
    for (let i = open; i < source.length; i++) {
        if (source[i] === '{') depth++;
        if (source[i] === '}' && --depth === 0) return source.slice(start, i + 1);
    }
    throw new Error(`native ${name} unterminated`);
}

for (const variant of ['default', 'default-min', 'default3', 'default3-min']) {
    for (const scenario of ['admin-before-timer', 'operator-before-timer', 'operator-access-pending', 'admin-unchanged', 'operator-unchanged', 'admin-other-cleared', 'admin-selected-unchanged', 'operator-selected-unchanged', 'admin-other-unchanged', 'admin-empty-roundtrip', 'admin-selected-roundtrip', 'admin-disconnect-all', 'admin-auto-roundtrip', 'admin-view-roundtrip', 'admin-role-roundtrip', 'admin-identity-roundtrip', 'admin-same-userinfo', 'admin-same-accountchange']) {
        test(`${variant}: automatic preview ${scenario}`, async () => {
            const source = fs.readFileSync(`modules/meshcentral/views/${variant}.handlebars`, 'utf8');
            const classic = !variant.startsWith('default3');
            let line;
            if (classic && variant.endsWith('-min')) {
                const match = source.match(/function\(scheduledId,selection[^)]*\)\{setTimeout\(function\(\)\{.*?getNodeFromId\(scheduledId\).*?\},100\)\}\(U,JSON\.stringify\(Object\.keys\(checkedNodeids\)\.sort\(\)\)(?:,bulkSelectionRevision)?(?:,nativePreviewGeneration)?(?:,nativePreviewIdentityRevision)?\)/);
                line = match && '(' + match[0].replace(/\(U,JSON\.stringify/, '(id,JSON.stringify') + ');';
            } else if (classic) {
                line = source.split('\n').find(s => s.includes('function (scheduledId, selection') && s.includes('setTimeout(function ()'));
            } else if (variant.endsWith('-min')) {
                const match = source.match(/function\(node(?:,selection(?:,revision)?)?\)\{(?:var generation=autoPreviewGeneration(?:,identityRevision=autoPreviewIdentityRevision)?;)?setTimeout\(function\(\)\{.*?Q\("autoConnectDesktopCheckbox"\).*?\},100\)\}\(F(?:,JSON\.stringify\(Object\.keys\(checkedNodeids\)\.sort\(\)\))?(?:,\(noteBulkSelection\(\),bulkSelectionVersion\))?\)/);
                line = match && '(' + match[0].replace(/\(F(?=,|\))/, '(node') + ');';
            } else {
                line = source.split('\n').find(s => s.includes('setTimeout(function () { var rights = GetNodeRights(node)'));
            }
            assert(line, 'native automatic preview timer missing');
            const eligibleStart = source.indexOf('function eligibleVisibleKvm(');
            const eligibleEnd = source.indexOf('function visibleKvmCandidates(', eligibleStart);
            if (classic) assert(eligibleStart >= 0 && eligibleEnd > eligibleStart, 'native eligibility check missing');
            const selectionHandlers = nativeFunction(source, 'p1devcheck', 'groupActionFunction');
            const nativeDisconnect = nativeFunction(source, 'disconnectAllKvmFunction', 'onMultiDesktopStateChange');
            const nativeAuto = nativeFunction(source, 'autoConnectDesktops', 'visibleKvmCanvas');
            const nativeView = nativeFunction(source, 'onDeviceViewChange', 'onDeviceViewSettings');
            const nativeMessage = nativeFunction(source, 'onMessage', 'gotoStartViewPage');
            const identityHelper = standaloneFunction(source, classic ? 'updateNativePreviewUserInfo' : 'noteAutoPreviewUserinfo');
            const invalidator = classic ? source.match(/function invalidateNativePreviews\(\)\s*\{\s*nativePreviewGeneration\+\+;?\s*\}/) : null;
            if (classic) assert(invalidator, 'native preview invalidator missing');
            const selectionObserver = classic
                ? nativeFunction(source, 'observeBulkSelection', 'validBulkDeviceTargets')
                : nativeFunction(source, 'noteBulkSelection', 'requestDeviceDetails');
            const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
            const browser = await chromium.launch({headless:true, ...(process.env.CHROME ? {executablePath:process.env.CHROME} : fs.existsSync(chrome) ? {executablePath:chrome} : {})});
            try {
                const page = await browser.newPage();
                await page.clock.pauseAt(new Date('2025-01-01T00:00:00Z'));
                await page.setContent('<div id="p1"></div><select id="viewselect" onchange="onDeviceViewChange()"><option value="1">list</option><option value="3" selected>preview</option></select><select id="sizeselect"><option>1</option></select><div id="devViewButton1"></div><div id="devViewButton2"></div><div id="devViewButton3"></div><div id="devViewButton4"></div><div id="devViewButton5"></div><input id="autoConnectDesktopCheckbox" type="checkbox" checked onclick="autoConnectDesktops(event)"><input id="SelectAllButton"><input id="selection" type="checkbox" value="check/node/x/0" onchange="p1devcheck(event)"><div id="xxAddAgentModal"></div>');
                await page.addScriptTag({content: `
                    var nodes=[{_id:'node/x/0',meshid:'m',name:'zero',v:true,conn:1,rights:8}];
                    var multiDesktop={},checkedNodeids={},xxdialogMode=0,ntModalRevision=0,ntNavigationRevision=0;
                    var bulkSelectionVersion=0,bulkSelectionKey='',xxModal={_isShown:true};
                    var bulkSelectionRevision=0,bulkSelectionSnapshot='[]',bulkOperationRevision=0,customui=null;
                    var nativePreviewGeneration=0,autoPreviewGeneration=0,nativePreviewIdentityRevision=0,autoPreviewIdentityRevision=0;
                    var userinfo={_id:'user/1',siteadmin:${scenario.startsWith('admin') ? '4294967295' : '0'}}, checks=[],connections=[];
                    var currentNode=null,currentUser=null,users=null,meshserver={send(){}},devicePagingState=null;
                    function allNodes(){return nodes} function isAdminUser(){return userinfo.siteadmin===4294967295}
                    function updateSelf(){} function updateSiteAdmin(){} function updateUserDropdown(){}
                    function Q(id){return document.getElementById(id)}
                    function QE(){} function QV(){}
                    function putstore(){} function mainUpdate(){}
                    function getNodeFromId(id){return nodes.find(n=>n._id===id)}
                    function GetNodeRights(n){return n.rights}
                    function visibleKvmCanvas(id){return !!Q('kvmid_'+id.split('/')[2])}
                    ${selectionHandlers}
                    ${selectionObserver}
                    function getCheckedDevices(){return Object.keys(checkedNodeids)}
                    function connectMultiDesktop(n){connections.push(n._id)}
                    ${invalidator ? invalidator[0] : ''}
                    ${identityHelper}
                    ${nativeMessage}
                    function connectAllKvmFunction(){} ${scenario === 'admin-disconnect-all' ? nativeDisconnect : 'function disconnectAllKvmFunction(){}'} ${nativeAuto} ${nativeView}
                    function updateDevices(){
                        var node=nodes[0], id=node._id, canvas=document.createElement('canvas');
                        canvas.id='kvmid_0'; if (!Q('kvmid_0')) Q('p1').appendChild(canvas);
                        ${line}
                    }
                    ${classic ? source.slice(eligibleStart, eligibleEnd) : ''}
                    window.ntAccessGate={checkAccess(kind,id,cb){checks.push({id,cb})},gateConnect(){}};
                    ${gate}
                    installOperatorPreviewGate();
                `});
                await page.evaluate(scenario => {
                    if (scenario === 'admin-other-cleared' || scenario === 'admin-other-unchanged') checkedNodeids = {'node/x/other':true};
                    if (scenario.endsWith('selected-unchanged') || scenario === 'admin-selected-roundtrip') {
                        Q('selection').click();
                    }
                    updateDevices();
                }, scenario);
                if (['admin-role-roundtrip', 'admin-identity-roundtrip', 'admin-same-userinfo', 'admin-same-accountchange'].includes(scenario)) {
                    await page.clock.fastForward(40);
                    await page.evaluate(scenario => {
                        const user = (id, siteadmin) => ({_id:id, siteadmin});
                        const message = info => onMessage(null, {action:'userinfo', userinfo:info});
                        if (scenario === 'admin-role-roundtrip') {
                            onMessage(null, {action:'event', event:{action:'accountchange', nolog:true, account:user('user/1', 0)}});
                            onMessage(null, {action:'event', event:{action:'accountchange', nolog:true, account:user('user/1', 4294967295)}});
                        } else if (scenario === 'admin-identity-roundtrip') {
                            message(user('user/2', 4294967295));
                            message(user('user/1', 4294967295));
                        } else if (scenario === 'admin-same-userinfo') {
                            message(user('user/1', 4294967295));
                        } else {
                            onMessage(null, {action:'event', event:{action:'accountchange', nolog:true, account:user('user/1', 4294967295)}});
                        }
                    }, scenario);
                    await page.clock.fastForward(60);
                    const unchanged = scenario.startsWith('admin-same-');
                    assert.deepEqual(await page.evaluate(() => connections), unchanged ? ['node/x/0'] : [], 'only unchanged identity and role retain the scheduled timer');
                    if (!unchanged) {
                        await page.evaluate(() => updateDevices());
                        await page.clock.fastForward(99);
                        assert.deepEqual(await page.evaluate(() => connections), [], 'fresh timer must not fire early');
                        await page.clock.fastForward(1);
                        assert.deepEqual(await page.evaluate(() => connections), ['node/x/0'], 'fresh timer after identity or role change connects');
                    }
                    return;
                }
                if (['admin-disconnect-all', 'admin-auto-roundtrip', 'admin-view-roundtrip'].includes(scenario)) {
                    await page.clock.fastForward(40);
                    const generation = await page.evaluate(classic => classic ? nativePreviewGeneration : autoPreviewGeneration, classic);
                    await page.evaluate(scenario => {
                        if (scenario === 'admin-disconnect-all') disconnectAllKvmFunction();
                        else if (scenario === 'admin-auto-roundtrip') { Q('autoConnectDesktopCheckbox').click(); Q('autoConnectDesktopCheckbox').click(); }
                        else { Q('viewselect').value = '1'; Q('viewselect').onchange(); Q('viewselect').value = '3'; Q('viewselect').onchange(); }
                    }, scenario);
                    assert(await page.evaluate(classic => classic ? nativePreviewGeneration : autoPreviewGeneration, classic) > generation, 'native lifecycle handler must advance its preview generation');
                    await page.clock.fastForward(60);
                    assert.deepEqual(await page.evaluate(() => connections), [], `${scenario} must cancel the scheduled automatic preview`);
                    await page.evaluate(() => updateDevices());
                    await page.clock.fastForward(99);
                    assert.deepEqual(await page.evaluate(() => connections), [], 'fresh timer must not fire early');
                    await page.clock.fastForward(1);
                    assert.deepEqual(await page.evaluate(() => connections), ['node/x/0'], 'a fresh automatic preview should connect');
                    return;
                }
                if (scenario === 'operator-access-pending' || scenario.endsWith('unchanged') && scenario.startsWith('operator')) {
                    await page.clock.fastForward(100);
                    assert.equal(await page.evaluate(() => checks.length), 1, 'access check should be pending');
                }
                if (scenario.endsWith('roundtrip')) {
                    await page.clock.fastForward(40);
                    await page.evaluate(() => {
                        Q('selection').click();
                        Q('selection').click();
                    });
                    assert.deepEqual(await page.evaluate(() => Object.keys(checkedNodeids)), scenario === 'admin-selected-roundtrip' ? ['node/x/0'] : []);
                    await page.clock.fastForward(59);
                    assert.deepEqual(await page.evaluate(() => connections), [], 'timer must not fire early');
                } else if (scenario === 'admin-other-cleared') await page.evaluate(() => { checkedNodeids = {}; });
                else if (!scenario.endsWith('unchanged')) await page.evaluate(() => { checkedNodeids = {'node/x/other':true}; });
                if (scenario === 'operator-access-pending' || scenario.endsWith('unchanged') && scenario.startsWith('operator')) await page.evaluate(() => checks[0].cb(null,{allowed:true}));
                else await page.clock.fastForward(scenario.endsWith('roundtrip') ? 1 : 100);
                assert.deepEqual(await page.evaluate(() => connections), scenario.endsWith('unchanged') && scenario !== 'admin-other-unchanged' ? ['node/x/0'] : [], 'only unchanged eligible selections may start preview');
            } finally { await browser.close(); }
        });
    }
}
