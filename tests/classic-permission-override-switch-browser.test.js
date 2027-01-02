'use strict';
// Actual classic permission renderers and edit handlers, with server writes captured locally.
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
            const page = await browser.newPage();
            await page.setContent('<div id=pluginPermBody></div>');
            await page.addScriptTag({ content: `
                var sent=[], permissionState={};
                var permissionListData={
                    users:[{_id:'user/alice',name:'Alice'},{_id:'user/bob',name:'Bob'},{_id:'user/charlie',name:'Charlie'}],
                    userGroups:[], meshes:[{_id:'mesh/a',name:'Mesh A'},{_id:'mesh/b',name:'Mesh B'}],
                    nodes:[{_id:'node/a',name:'Node A',meshname:'Mesh A'},{_id:'node/b',name:'Node B',meshname:'Mesh B'}]
                };
                var empty=()=>({users:[],userGroups:[],meshes:[],nodes:[]});
                var allow=id=>({allowed:{users:[id],userGroups:[],meshes:[],nodes:[]},denied:empty()});
                var deny=id=>({allowed:empty(),denied:{users:[id],userGroups:[],meshes:[],nodes:[]}});
                var currentPluginPermissions={plugin:'test',data:{
                    definitions:{read:{title:'Read'}},defaults:{read:'allowed'},
                    permissions:{read:{allowed:{users:['user/charlie']},denied:empty(),
                        meshOverrides:{'mesh/a':allow('user/alice'),'mesh/b':deny('user/bob')},
                        nodeOverrides:{'node/a':allow('user/alice'),'node/b':deny('user/bob')}}}
                }};
                var meshserver={send:x=>sent.push(JSON.parse(JSON.stringify(x)))};
                function closePluginPermModal(){}
                function EscapeHtml(x){return String(x).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;')}
                ${section(src, 'renderPermissionMatrixEx', 'permissionDefaultId')}
                ${section(src, 'permissionDefaultId', 'buildAutocompleteSection')}
                ${section(src, 'buildAutocompleteSection', 'buildMeshNodeSection')}
                ${section(src, 'buildMeshNodeSection', 'goPlugin')}
                renderPermissionMatrixEx();
                // Model independently held loaded data: edits must not rely on aliasing it.
                window.meshOverridesState=JSON.parse(JSON.stringify(window.meshOverridesState));
                window.nodeOverridesState=JSON.parse(JSON.stringify(window.nodeOverridesState));
            ` });
            const byId = id => page.locator(`[id="${id}"]`);
            async function choose(type, id) {
                await page.evaluate(type => switchPermTab(type === 'mesh' ? 'meshes' : 'nodes'), type);
                await byId(`perm_${type}Select`).selectOption(id);
            }
            async function remove(type, scope, access) {
                const container = byId(`perm_tags_${type}_${access}_read_${scope}`);
                await container.getByRole('button', { name: /Remove permission/ }).first().click();
            }
            async function add(type, scope, access, name) {
                const input = byId(`perm_input_${type}_${access}_read_${scope}`);
                await input.fill(name.slice(0, -1));
                await input.press(name.slice(-1));
                await byId(`perm_list_${type}_${access}_read_${scope}`).getByRole('button', { name: new RegExp(name) }).click();
            }
            await choose('mesh', 'mesh/a');
            await remove('mesh', 'mesh/a', 'allowed');
            await add('mesh', 'mesh/a', 'allowed', 'Bob');
            await choose('mesh', 'mesh/b');
            await remove('mesh', 'mesh/b', 'denied');
            await choose('mesh', 'mesh/a');
            assert.match(await byId('perm_tags_mesh_allowed_read_mesh/a').innerText(), /Bob/);
            assert.doesNotMatch(await byId('perm_tags_mesh_allowed_read_mesh/a').innerText(), /Alice/);
            await choose('mesh', 'mesh/b');
            assert.doesNotMatch(await byId('perm_tags_mesh_denied_read_mesh/b').innerText(), /Bob/);

            await choose('node', 'node/a');
            await remove('node', 'node/a', 'allowed');
            await add('node', 'node/a', 'denied', 'Charlie');
            await choose('node', 'node/b');
            await remove('node', 'node/b', 'denied');
            await choose('node', 'node/a');
            assert.doesNotMatch(await byId('perm_tags_node_allowed_read_node/a').innerText(), /Alice/);
            assert.match(await byId('perm_tags_node_denied_read_node/a').innerText(), /Charlie/);
            await choose('node', 'node/b');
            assert.doesNotMatch(await byId('perm_tags_node_denied_read_node/b').innerText(), /Bob/);
            await page.evaluate(() => {
                // A deliberately deleted entry and an explicitly empty entry must not revive loaded data.
                delete window.meshOverridesState.read['mesh/b'];
                window.nodeOverridesState.read['node/b']={};
            });
            await choose('mesh', 'mesh/b');
            assert.equal((await byId('perm_tags_mesh_denied_read_mesh/b').innerText()).trim(), '');
            await choose('node', 'node/b');
            assert.equal((await byId('perm_tags_node_denied_read_node/b').innerText()).trim(), '');
            await page.evaluate(() => savePluginPermissionsEx());
            const payload = await page.evaluate(() => sent[0]);
            assert.equal(payload.action, 'setpluginpermissions');
            assert.deepEqual(payload.data.defaults, { read:'allowed' });
            assert.deepEqual(payload.data.permissions.read.allowed.users, ['user/charlie']);
            assert.deepEqual(payload.data.permissions.read.meshOverrides['mesh/a'].allowed.users, ['user/bob']);
            assert.equal(Object.hasOwn(payload.data.permissions.read.meshOverrides, 'mesh/b'), false);
            assert.deepEqual(payload.data.permissions.read.nodeOverrides['node/a'].allowed.users, []);
            assert.deepEqual(payload.data.permissions.read.nodeOverrides['node/a'].denied.users, ['user/charlie']);
            assert.deepEqual(payload.data.permissions.read.nodeOverrides['node/b'], {});
            await page.close();
        }
    } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
