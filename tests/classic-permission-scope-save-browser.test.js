'use strict';
// Actual classic render/save code, with the server send stubbed. No permissions are changed.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { chromium } = require('playwright');
function section(src, start, end) {
    const a = src.indexOf(`function ${start}(`), b = src.indexOf(`function ${end}(`, a);
    assert(a >= 0 && b > a, start);
    return src.slice(a, b);
}

(async () => {
    const browser = await chromium.launch({
        headless: true,
        executablePath: process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
    });
    try {
        for (const variant of ['default', 'default-min']) {
            const src = fs.readFileSync(`modules/meshcentral/views/${variant}.handlebars`, 'utf8');
            const page = await browser.newPage({ locale: 'en-US', timezoneId: 'UTC' });
            await page.setContent('<div id=pluginPermBody></div><table><tbody id=recordings></tbody></table>');
            await page.addScriptTag({ content: `
                var args={locale:'en-US'}, sent=[], permissionState={}, meshes={}, users={};
                var permissionListData={meshes:[{_id:'mesh/a',name:'Group A'}],nodes:[{_id:'node/a',name:'Node A',meshname:'Group A'}]};
                var empty={users:[],userGroups:[],meshes:[],nodes:[]};
                var currentPluginPermissions={plugin:'sample',data:{definitions:{read:{title:'Read'},write:{title:'Write'}},
                    defaults:{read:'allowed',write:'denied'},permissions:{
                        read:{allowed:{users:['user/alice']},denied:{userGroups:['ugrp/blocked']},
                            meshOverrides:{'mesh/a':{allowed:{users:['user/mesh']},denied:empty}},
                            nodeOverrides:{'node/a':{allowed:empty,denied:{users:['user/node']}}}},
                        write:{allowed:empty,denied:empty,meshOverrides:{},nodeOverrides:{}}
                    }}};
                var meshserver={send:x=>sent.push(JSON.parse(JSON.stringify(x)))};
                function closePluginPermModal(){}
                function EscapeHtml(x){return String(x).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;')}
                function buildAutocompleteSection(){return ''}
                function encodeURIComponentEx(x){return encodeURIComponent(x)}
                function userMouseHover2(){} function pad2(x){return String(x)} function format(x){return x}
                function showRecordingDialog(){} 
                ${section(src, 'renderPermissionMatrixEx', 'switchPermTab')}
                ${section(src, 'permissionDefaultId', 'buildAutocompleteSection')}
                ${section(src, 'buildMeshNodeSection', 'goPlugin')}
                ${section(src, 'printTime', 'printTimer')}
                ${section(src, 'addRecordingHtml', 'showRecordingDialog')}
                renderPermissionMatrixEx();
                renderMeshNodePerms('mesh','mesh/a');
                renderMeshNodePerms('node','node/a');
                document.getElementById('recordings').innerHTML=
                    addRecordingHtml(1,{name:'Same',filename:'first" <one>',startTime:Date.UTC(2025,0,1,12)})+
                    addRecordingHtml(2,{name:'Same',filename:'second & two',startTime:Date.UTC(2025,0,2,12)})+
                    addRecordingHtml(3,{name:'Same',filename:'third',startTime:Date.UTC(2025,0,2,12)});
            ` });
            const ids = await page.evaluate(() => ['global', 'mesh', 'node'].map((scope, i) => permissionDefaultId(scope, [null,'mesh/a','node/a'][i], 'read')));
            assert.equal(new Set(ids).size, 3, variant);
            for (const id of ids) assert.equal(await page.locator('[id]').evaluateAll((els, id) => els.filter(e => e.id === id).length, id), 1);
            const globalRead = page.locator(`select[data-perm-default-key="read"]:not([disabled])`);
            const scoped = page.locator(`select[data-perm-default-key="read"][disabled]`);
            assert.equal(await globalRead.count(), 1);
            assert.equal(await scoped.count(), 2);
            await globalRead.selectOption('denied');
            assert.deepEqual(await scoped.evaluateAll(els => els.map(e => e.value)), ['denied', 'denied']);
            // Save while each scope is visible. Entity-level allow/deny lists remain scope-specific.
            for (const scope of ['global','meshes','nodes']) {
                await page.evaluate(scope => {
                    ['global','meshes','nodes'].forEach(x => { document.getElementById('panel-'+x).style.display = x === scope ? 'block' : 'none'; });
                    savePluginPermissionsEx();
                }, scope);
            }
            const sent = await page.evaluate(() => sent);
            assert.equal(sent.length, 3);
            for (const msg of sent) {
                assert.equal(msg.action, 'setpluginpermissions');
                assert.deepEqual(msg.data.defaults, { read:'denied', write:'denied' });
                assert.deepEqual(msg.data.permissions.read.allowed.users, ['user/alice']);
                assert.deepEqual(msg.data.permissions.read.denied.userGroups, ['ugrp/blocked']);
                assert.deepEqual(msg.data.permissions.read.meshOverrides['mesh/a'].allowed.users, ['user/mesh']);
                assert.deepEqual(msg.data.permissions.read.nodeOverrides['node/a'].denied.users, ['user/node']);
            }
            const names = await page.locator('#recordings [role=button]').evaluateAll(els => els.map(e => e.getAttribute('aria-label')));
            assert.equal(names.length, 3);
            assert.equal(new Set(names).size, 3);
            assert(names[0].includes('1/1/2025') && names[1].includes('1/2/2025'), `${variant}: full dates`);
            assert(names[0].includes('first" <one>') && names[1].includes('second & two'));
            assert.equal(await page.locator('#recordings one').count(), 0);
            const times = await page.evaluate(() => [printTime(new Date(Date.UTC(2025,0,1,12))),printTime(new Date(Date.UTC(2025,0,2,12)))]);
            assert.equal(times[0], times[1], 'real printTime is time-only');
            await page.close();
        }
    } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
