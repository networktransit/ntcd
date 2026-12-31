'use strict';
// Exercises the server's actual relay pairing guard with fake sockets and JIT decisions.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const src = fs.readFileSync('modules/meshcentral/meshrelay.js', 'utf8');
const start = src.indexOf('                    const peerQuery =');
const end = src.indexOf('                    // Connect to peer', start);
assert(start >= 0 && end > start);
let decision, failure, registrations, closes, closeCallback, observed;
function run(overrides = {}) {
  registrations = 0; closes = 0; closeCallback = null; observed = null;
  const user = {_id:'user//viewer',name:'Viewer'};
  const peer = {req:{query:{p:'2',nodeid:'node//target'}}, user:null, ruserid:user._id, ws:{close(){closes++;}}, close(){closes++;}};
  const obj = {user, ruserid:null, ws:{close(){closes++;}}, close(){closes++;}};
  const req = {query:{p:'2'},clientIp:'127.0.0.1'};
  Object.assign(req.query, overrides.query || {}); Object.assign(peer.req.query, overrides.peerQuery || {});
  const relayinfo = {peer1:peer};
  const ntAccess = {checkAccess(path, ctx){observed=ctx; if (failure) throw new Error('unavailable'); return decision;}, registerSession(s){registrations++;closeCallback=s.close;return 'token';}};
  const context={req,obj,relayinfo,parent:{users:{[user._id]:user},userGroups:{},parent:{datapath:'/tmp/test'}},require(name){assert.equal(name,'./ntaccess.js');return ntAccess;},console};
  const result=vm.runInNewContext('(function(){'+src.slice(start,end)+' return "joined";})()', context);
  return {result, relayinfo};
}
decision={allowed:false}; failure=false; assert.equal(run().result,null); assert.equal(closes,2);
decision={allowed:true,gated:false}; assert.equal(run().result,'joined'); assert.equal(registrations,0); assert.equal(observed.targetRef,'node//target');
decision={allowed:true,gated:true,grant:{id:42}}; const good=run(); assert.equal(good.result,'joined'); assert.equal(good.relayinfo.ntAccessSessionToken,'token'); closeCallback(); assert.equal(closes,2);
decision={allowed:true,gated:true}; assert.equal(run().result,null); assert.equal(closes,2);
failure=true; assert.equal(run().result,null); failure=false;
decision={allowed:true}; assert.equal(run({peerQuery:{nodeid:undefined}}).result,null);
assert.equal(run({query:{nodeid:'node//other'}}).result,null);
console.log('Agent relay JIT pairing tests passed.');
