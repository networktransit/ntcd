'use strict';
const fs = require('node:fs'); const vm = require('node:vm'); const assert = require('node:assert/strict');
const userSrc = fs.readFileSync('modules/meshcentral/meshuser.js','utf8');
const first = userSrc.indexOf('                        // A target is mandatory:');
const last = userSrc.indexOf('                        // Check rights', first);
assert(first >= 0 && last > first);
let allow, gated, throws, called, replies;
function tunnel(value, multiplex=false) {
  called=0; replies=[];
  const context={url:new URL(value,'http://local'), command:{nodeid:'node//target',responseid:1}, user:{_id:'user//viewer'}, req:{}, ws:{send(x){replies.push(x);}}, parent:{userGroups:{},parent:{datapath:'/tmp',config:{settings:{desktopmultiplex:multiplex}}}},domain:{},console,require(n){assert.equal(n,'./ntaccess.js'); return {checkAccess(path,ctx){called++;assert.equal(ctx.targetRef,'node//target');if(throws) throw Error('fail');return {allowed:allow,gated};}}}};
  return vm.runInNewContext('(function(){do {'+userSrc.slice(first,last)+' return true;} while(false);return false;})()',context);
}
allow=false;gated=true;throws=false;assert.equal(tunnel('/relay?nodeid=node%2F%2Ftarget&p=2'),false);assert.equal(called,1);
allow=true;gated=false;assert.equal(tunnel('/relay?nodeid=node%2F%2Ftarget&p=2'),true);
assert.equal(tunnel('/relay?p=2'),false); assert.equal(called,0);
assert.equal(tunnel('/relay?nodeid=node%2F%2Fother&p=2'),false);assert.equal(called,0);
gated=true;assert.equal(tunnel('/relay?nodeid=node%2F%2Ftarget&p=2',true),false);
throws=true;assert.equal(tunnel('/relay?nodeid=node%2F%2Ftarget&p=2'),false);
const webSrc=fs.readFileSync('modules/meshcentral/webserver.js','utf8');
const bs=webSrc.indexOf('                    if (node.agent == null) return;',webSrc.indexOf('function handleUploadFileBatch'));
const be=webSrc.indexOf('                    var agentPath',bs);assert(bs>=0 && be>bs);
function batch(node, ok, fail=false) { const ctx={node,cmd:{user:{_id:'user//viewer'}},obj:{userGroups:{}},parent:{datapath:'/tmp'},req:{},console,require(){return {checkAccess(path,c){assert.equal(c.targetRef,node._id);if(fail)throw Error('fail');return {allowed:ok};}}}};return vm.runInNewContext('(function(){'+webSrc.slice(bs,be)+' return true;})()',ctx); }
const node={_id:'node//target',agent:{id:1}}; assert.equal(batch(node,true),true);assert.equal(batch(node,false),undefined);assert.equal(batch(node,true,true),undefined);assert.equal(batch({_id:'node//target'},true),undefined);
console.log('Agent JIT entry-point tests passed.');
