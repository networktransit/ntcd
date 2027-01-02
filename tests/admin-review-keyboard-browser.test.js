'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {chromium} = require('playwright');
function section(s,a,b) { const i=s.indexOf('function '+a+'('), j=s.indexOf('function '+b+'(',i); assert(i>=0&&j>i, a); return s.slice(i,j); }
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
 try { for (const variant of ['default3','default3-min']) {
  const s=fs.readFileSync(`modules/meshcentral/views/${variant}.handlebars`,'utf8');
  const page=await browser.newPage();
  const anchors=[...s.matchAll(/<a\b[^>]*id=(?:"(LeftMenuMy(?:Devices|Account|Events|Files|Users|Server))"|(LeftMenuMy(?:Devices|Account|Events|Files|Users|Server)))[^>]*>[\s\S]*?<\/a>/g)].map(m=>m[0]);
  assert.equal(anchors.length,6,variant);
  await page.setContent('<style>.j2{width:20px;height:20px}</style>'+anchors.join('')+'<div id="notifiyBox"></div><div id="p20meshName"></div><div id="MeshSummary"></div><div id="p20info3"></div><div id="p20info"></div><div id="p20info2"></div>');
  await page.addScriptTag({content:`
    var nav=[]; function go(n,e){nav.push(n);if(e)e.preventDefault()}
    var notifications=[{id:7,nodeid:'node/d/a',text:'Attention',time:1}], selected=[];
    var meshes={'mesh/d/a':{name:'Group'}}; function getNodeFromId(){return {icon:2,meshid:'mesh/d/a',name:'Device'}}
    function getstore(){return 0} function format(x){return x} function printDateTime(){return 'date'}
    function EscapeHtml(x){return String(x).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/"/g,'&quot;')}
    function Q(id){return document.getElementById(id)} function QH(id,x){Q(id).innerHTML=x} function QV(){}
    function notificationSelected(id){selected.push(id)} function notificationDelete(){} function deleteAllNotifications(){}
    ${section(s,'drawNotifications','notificationSelected')} drawNotifications();
  `});
  for (const anchor of anchors.map(x=>x.match(/LeftMenuMy(?:Devices|Account|Events|Files|Users|Server)/)[0])) {
   for (const key of ['Enter','Space']) { const el=page.locator('#'+anchor); await el.focus(); const before=await page.evaluate(()=>nav.length); await page.keyboard.press(key); assert.equal(await page.evaluate(()=>nav.length),before+1,`${variant} ${anchor} ${key}`); }
  }
  const pointerIcon=page.locator('#notifyx7 > [aria-hidden=true]'); await pointerIcon.click();
  assert.deepEqual(await page.evaluate(()=>selected),[7],`${variant} notification icon pointer`);
  const notification=page.getByRole('button',{name:/Attention/});
  for (const key of ['Enter','Space']) { await notification.focus(); const before=await page.evaluate(()=>selected.length); await page.keyboard.press(key); assert.equal(await page.evaluate(()=>selected.length),before+1,`${variant} notification ${key}`); }
  await page.addScriptTag({content:`
   var currentMesh={_id:'mesh/d/a',name:'Group',mtype:3,links:{'user/d/me':{rights:1},'user/d/alice':{rights:1},'user/d/admin':{rights:4294967295}}};
   var userinfo={_id:'user/d/me',name:'Me',siteadmin:4096}, rights=0, args={hide:0},features=0,features2=0,serverinfo={},usergroups=null,users=null,deviceShares=null,deviceSharesNode='mesh/d/a',deviceSharesReq=null,nodes=[],xxcurrentView=0,urlargs={};
   var edits=[]; function GetMeshRights(){return rights} function addHtmlValue(a,b){return '<div>'+a+': '+b+'</div>'} function addLinkConditional(v,a,ok){return ok?'<span onclick="'+a+'">'+v+'</span>':v} function addLink(v){return v}
   function makeDeviceGroupRightsString(r){return r===4294967295?'Full Administrator':'Partial Rights'} function encodeURIComponentEx(x){return encodeURIComponent(x)} function deviceSort(){return 0} function p20viewuser(id){edits.push(id)}
   ${section(s,'p20updateMesh','meshDownloadDeviceList')}
  `});
  await page.evaluate(()=>{rights=0;p20updateMesh()});
  assert.equal(await page.locator('#p20info [onclick^="p20viewuser"]').count(),0,`${variant} no rights`);
  await page.evaluate(()=>{rights=2;p20updateMesh()});
  assert.equal(await page.locator('#p20info [onclick^="p20viewuser"]').count(),2,`${variant} cannot edit self`);
  // Full administrators remain non-removable by a delegated administrator.
  const rows=page.locator('#p20info tr');
  const admin=rows.filter({hasText:'admin'}); assert.equal(await admin.locator('a[title^="Remove"]').count(),0,`${variant} delegated cannot remove full admin`);
  const editable=page.locator('#p20info [onclick^="p20viewuser"]').first();
  for (const key of ['Enter','Space']) {await editable.focus(); const before=await page.evaluate(()=>edits.length); await page.keyboard.press(key); assert.equal(await page.evaluate(()=>edits.length),before+1,`${variant} edit rights ${key}`);}
  await page.evaluate(()=>{rights=4294967295;p20updateMesh()});
  assert.equal(await page.locator('#p20info tr').filter({hasText:'admin'}).locator('a[title^="Remove"]').count(),1,`${variant} full admin may remove`);
  await page.close();
 } } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
