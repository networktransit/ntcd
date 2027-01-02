'use strict';
// Actual generated mesh controls and save code; all backend sends are captured locally.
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
                var sent=[],permissionState={};
                var permissionListData={
                    users:[{_id:'user/existing',name:'Existing User'},{_id:'user/new-a',name:'UserAlpha'},{_id:'user/new-d',name:'UserDelta'}],
                    userGroups:[{_id:'ugrp/existing',name:'Existing Group'},{_id:'ugrp/new-a',name:'GroupAlpha'},{_id:'ugrp/new-d',name:'GroupDelta'}],
                    meshes:[{_id:'mesh/a',name:'Mesh A'},{_id:'mesh/b',name:'Mesh B'}],nodes:[]
                };
                var empty=()=>({users:[],userGroups:[],meshes:[],nodes:[]});
                var definitions={ag:{title:'Allow groups'},dg:{title:'Deny groups'},au:{title:'Allow users'},du:{title:'Deny users'},
                    am:{title:'Allow meshes'},dm:{title:'Deny meshes'},an:{title:'Allow nodes'},dn:{title:'Deny nodes'}};
                var permissions={
                    ag:{allowed:empty(),denied:empty(),meshOverrides:{'mesh/a':{allowed:{users:['user/existing'],nodes:['node/keep']},denied:empty()}}},
                    dg:{allowed:empty(),denied:empty(),meshOverrides:{'mesh/a':{allowed:empty(),denied:{users:['user/existing'],userGroups:null,meshes:['mesh/keep']}}}},
                    au:{allowed:empty(),denied:empty(),meshOverrides:{'mesh/a':{allowed:{userGroups:['ugrp/existing'],nodes:['node/keep']},denied:empty()}}},
                    du:{allowed:empty(),denied:empty(),meshOverrides:{'mesh/a':{allowed:empty(),denied:{userGroups:['ugrp/existing'],meshes:['mesh/keep']}}}},
                    am:{allowed:empty(),denied:empty(),meshOverrides:{'mesh/a':{allowed:{users:['user/existing']},denied:empty()}}},
                    dm:{allowed:empty(),denied:empty(),meshOverrides:{'mesh/a':{allowed:empty(),denied:{users:['user/existing']}}}},
                    an:{allowed:empty(),denied:empty(),meshOverrides:{'mesh/a':{allowed:{users:['user/existing']},denied:empty()}}},
                    dn:{allowed:empty(),denied:empty(),meshOverrides:{'mesh/a':{allowed:empty(),denied:{users:['user/existing']}}}}
                };
                var currentPluginPermissions={plugin:'test',data:{definitions,permissions,defaults:{}}};
                var meshserver={send:x=>sent.push(JSON.parse(JSON.stringify(x)))};
                function closePluginPermModal(){}
                function EscapeHtml(x){return String(x).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;')}
                ${section(src, 'renderPermissionMatrixEx', 'permissionDefaultId')}
                ${section(src, 'permissionDefaultId', 'buildAutocompleteSection')}
                ${section(src, 'buildAutocompleteSection', 'buildMeshNodeSection')}
                ${section(src, 'buildMeshNodeSection', 'goPlugin')}
                renderPermissionMatrixEx();
                switchPermTab('meshes');
            ` });
            const byId = id => page.locator(`[id="${id}"]`);
            await byId('perm_meshSelect').selectOption('mesh/a');
            const cases = [
                ['ag','allowed','GroupAlpha','Allow groups'],
                ['dg','denied','GroupDelta','Deny groups'],
                ['au','allowed','UserAlpha','Allow users'],
                ['du','denied','UserDelta','Deny users']
            ];
            for (const [key, access, name, title] of cases) {
                const toggle = page.getByRole('button', { name:`Toggle ${title} permissions` }).last();
                if (await toggle.getAttribute('aria-expanded') === 'false') await toggle.click();
                const input = byId(`perm_input_mesh_${access}_${key}_mesh/a`);
                await input.fill(name.slice(0, -1));
                await input.press(name.slice(-1));
                await byId(`perm_list_mesh_${access}_${key}_mesh/a`).getByRole('button', { name:new RegExp(name) }).click();
            }
            // Mesh/node entities are not offered by the current mesh search UI, but the
            // shared handler supports them. Exercise those remaining array branches directly.
            await page.evaluate(() => {
                addPermEntity('mesh/extra-a','am','mesh','allowed','mesh','mesh/a','Mesh extra A','M');
                addPermEntity('mesh/extra-d','dm','mesh','denied','mesh','mesh/a','Mesh extra D','M');
                addPermEntity('node/extra-a','an','mesh','allowed','node','mesh/a','Node extra A','N');
                addPermEntity('node/extra-d','dn','mesh','denied','node','mesh/a','Node extra D','N');
            });
            await byId('perm_meshSelect').selectOption('mesh/b');
            await byId('perm_meshSelect').selectOption('mesh/a');
            for (const [key, access, name] of cases) {
                assert.match(await byId(`perm_tags_mesh_${access}_${key}_mesh/a`).textContent(), new RegExp(name), `${variant}: ${key}`);
            }
            await page.evaluate(() => savePluginPermissionsEx());
            const payload = await page.evaluate(() => sent[0]);
            assert.equal(payload.action, 'setpluginpermissions');
            const overrides = Object.fromEntries(Object.entries(payload.data.permissions).map(([k,v])=>[k,v.meshOverrides['mesh/a']]));
            assert.deepEqual(overrides.ag.allowed, {users:['user/existing'],nodes:['node/keep'],userGroups:['ugrp/new-a']});
            assert.deepEqual(overrides.dg.denied, {users:['user/existing'],userGroups:['ugrp/new-d'],meshes:['mesh/keep']});
            assert.deepEqual(overrides.au.allowed, {userGroups:['ugrp/existing'],nodes:['node/keep'],users:['user/new-a']});
            assert.deepEqual(overrides.du.denied, {userGroups:['ugrp/existing'],meshes:['mesh/keep'],users:['user/new-d']});
            assert.deepEqual(overrides.am.allowed, {users:['user/existing'],meshes:['mesh/extra-a']});
            assert.deepEqual(overrides.dm.denied, {users:['user/existing'],meshes:['mesh/extra-d']});
            assert.deepEqual(overrides.an.allowed, {users:['user/existing'],nodes:['node/extra-a']});
            assert.deepEqual(overrides.dn.denied, {users:['user/existing'],nodes:['node/extra-d']});
            assert.deepEqual(payload.data.defaults, {ag:'inherited',dg:'inherited',au:'inherited',du:'inherited',
                am:'inherited',dm:'inherited',an:'inherited',dn:'inherited'});
            await page.close();
        }
    } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
