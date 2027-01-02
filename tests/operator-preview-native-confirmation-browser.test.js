'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { chromium } = require('playwright');

function nativeParts(file) {
    const source = fs.readFileSync('modules/meshcentral/views/' + file, 'utf8');
    const classic = !file.startsWith('default3');
    function between(start, end) {
        const a = source.indexOf(start), b = source.indexOf(end, a + 1);
        assert(a >= 0 && b > a, file + ': ' + start);
        return source.slice(a, b);
    }
    if (classic) return [
        between('function invalidateNativePreviews(', file === 'default-min.handlebars' ? 'function onDeviceViewChange(' : 'var serverPublicNamePort'),
        between('function autoConnectDesktops(', 'function onMultiDesktopStateChange('),
        between('function observeBulkSelection(', '// Validate the original targets'),
        between('function setDialogMode(', 'function center(')
    ].join('\n');
    return [
        between('function invalidateAutoPreviews()', 'function onDeviceViewChange('),
        between('function toggleKvmDevice(', 'function getUserShortStr('),
        between('function autoConnectDesktops(', 'function onMultiDesktopStateChange('),
        between('function noteBulkSelection(', 'function requestDeviceDetails('),
        between('function getCheckedDevices(', 'function getRenderedCheckedDevices(')
    ].join('\n');
}

(async () => {
    const browser = await chromium.launch({ ...(process.env.CHROME ? { executablePath: process.env.CHROME } : {}), headless: true });
    const failures = [];
    try {
        for (const file of ['default.handlebars', 'default-min.handlebars', 'default3.handlebars', 'default3-min.handlebars']) {
            const page = await browser.newPage();
            const classic = !file.startsWith('default3');
            try {
                await page.setContent('<input id="autoConnectDesktopCheckbox" type="checkbox"><input id="idx_dlgCancelButton"><div id="xxAddAgentModal"></div>' +
                    Array.from({ length: 10 }, (_, i) => '<canvas id="kvmid_' + i + '"></canvas>').join(''));
                await page.addScriptTag({ content: `
                    var nodes=Array.from({length:10},(_,i)=>({_id:'node/x/'+i,meshid:'m',v:true,conn:1,rights:8}));
                    var multiDesktop={},checkedNodeids={},xxdialogMode=0,autoPreviewGeneration=0;
                    var autoPreviewIdentityRevision=0,bulkSelectionVersion=0,bulkSelectionKey='',ntModalRevision=0;
                    var nativePreviewGeneration=0,nativePreviewIdentityRevision=0,bulkSelectionRevision=0,bulkSelectionSnapshot='[]';
                    var xxModal={_isShown:true},confirmation,connections=[],stopped=0;
                    var xxdialogFunc,xxdialogButtons,xxdialogTag;
                    function Q(id){return document.getElementById(id)}
                    function QS(){return {}} function QV(){} function QE(){} function QH(){}
                    function setSessionActivity(){} function MoreToggle(){} function bulkActionStatus(){}
                    function getNodeFromId(id){return nodes.find(n=>n._id===id)}
                    function GetNodeRights(n){return n.rights}
                    function setModalContent(){} function format(s,n){return s.replace('{0}',n)}
                    function bulkStatus(){}
                    // Capture the actual native confirmation callback at the modal boundary.
                    function showModal(id,button,cb){xxdialogMode=1; xxModal._isShown=true; confirmation=cb}
                    function connectMultiDesktop(n){connections.push(n._id);multiDesktop[n._id]={Stop(){stopped++}}}
                    ${nativeParts(file)}
                    var classic=${classic};
                    function generation(){return classic ? nativePreviewGeneration : autoPreviewGeneration}
                    function savedCallback(){return classic ? xxdialogFunc : confirmation}
                    function closeConfirmation(){
                        if (classic) { dialogclose(0); }
                        else { Q('xxAddAgentModal').dispatchEvent(new Event('hide.bs.modal')); xxdialogMode=0; xxModal._isShown=false; }
                    }
                    function confirmCurrent(){
                        if (classic) { dialogclose(1); }
                        else { confirmation(); xxdialogMode=0; xxModal._isShown=false; }
                    }
                ` });
                await page.evaluate(() => {
                    connectAllKvmFunction();
                    if (typeof savedCallback() !== 'function' || !xxdialogMode) throw Error('native confirmation not shown');
                    window.savedConfirmation = savedCallback();
                    // A modal hide closes the dialog, while an already queued callback can survive.
                    closeConfirmation();
                    multiDesktop.existing = { Stop() { stopped++; } };
                    window.beforeDisconnect = generation();
                    disconnectAllKvmFunction();
                    window.afterDisconnect = generation();
                    // Simulate a later shown modal so showBulkModal's own guard cannot mask the native generation check.
                    xxModal._isShown = true;
                    savedConfirmation();
                });
                assert.deepEqual(await page.evaluate(() => connections), [], file + ' stale disconnect confirmation');
                assert.deepEqual(await page.evaluate(() => [stopped, Object.keys(multiDesktop).length, afterDisconnect - beforeDisconnect]), [1, 0, 1], file + ' effective native disconnect');
                await page.evaluate(() => {
                    connectAllKvmFunction();
                    window.savedConfirmation = savedCallback();
                    window.beforePagehide = generation();
                    window.dispatchEvent(new Event('pagehide'));
                    window.afterPagehide = generation();
                    if (classic) { dialogclose(0); }
                    savedConfirmation();
                });
                assert.deepEqual(await page.evaluate(() => connections), [], file + ' stale pagehide confirmation');
                assert.equal(await page.evaluate(() => afterPagehide - beforePagehide), 1, file + ' native lifecycle invalidation');
                await page.evaluate(() => {
                    if (!classic) closeConfirmation();
                    window.dispatchEvent(new Event('pageshow'));
                    connectAllKvmFunction();
                    confirmCurrent();
                });
                assert.deepEqual(await page.evaluate(() => connections), Array.from({length:10}, (_, i) => 'node/x/' + i), file + ' fresh unchanged confirmation');
                await page.evaluate(() => {
                    disconnectAllKvmFunction();
                    connections = [];
                    connectAllKvmFunction();
                    nodes[1].rights = 0;
                    Q('kvmid_2').style.display = 'none';
                    confirmCurrent();
                });
                const changed = await page.evaluate(() => connections);
                assert.deepEqual(changed, classic ? [] : ['node/x/0','node/x/3','node/x/4','node/x/5','node/x/6','node/x/7','node/x/8','node/x/9'], file + ' changed targets fail closed or connect only valid candidates');
            } catch (err) { failures.push(new Error(file + ': ' + err.message)); }
            finally { await page.close(); }
        }
    } finally { await browser.close(); }
    if (failures.length) throw new AggregateError(failures, failures.map(err => err.message).join('\n'));
})().catch(err => { console.error(err); process.exitCode = 1; });
