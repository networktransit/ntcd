'use strict';
// Run the real multiplexor with two viewers and a controllable access service.
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const source = fs.readFileSync('modules/meshcentral/meshdesktopmultiplex.js', 'utf8');
const decisions = new Map(), sessions = new Map();
let next = 0;
const accessApi = {
  checkAccess(path, ctx) { if (decisions.get(ctx.user._id) === 'error') throw Error('test failure'); return decisions.get(ctx.user._id); },
  registerSession(info) { const token = String(++next); sessions.set(token, info); return token; },
  unregisterSession(token) { sessions.delete(token); }
};
const context = { module: {exports:{}}, exports:{}, Buffer, console, Date, setTimeout, clearTimeout, setInterval, clearInterval,
  require(name) { if (name === './ntaccess.js') return accessApi; return require(name); } };
vm.createContext(context);
vm.runInContext(source + '\nthis.makeMultiplexor = CreateDesktopMultiplexor;', context);
const alice = {_id:'user//alice', name:'Alice', access: 9999999999};
const bob = {_id:'user//bob', name:'Bob', access: 9999999999};
const parent = { users: {[alice._id]:alice,[bob._id]:bob}, userGroups:{}, desktoprelays:{}, wsagents:{},
  trafficStats:{desktopMultiplex:{sessions:0}},
  db:{ Get(id, cb) { cb(null,[{_id:id,meshid:'mesh//test',name:'Test'}]); } },
  parent:{datapath:'/tmp',debug(){},DispatchEvent(){} } };
let mux;
context.makeMultiplexor(parent, {id:''}, 'node//test', 'relay', value => { mux = value; });
function viewer(user, node = 'node//test') {
  const peer = {user,nodeid:node,req:{query:{browser:'1'},clientIp:'127.0.0.1'},
    ws:{send(){},_socket:{bytesRead:0,bytesWritten:0}}, closed:0};
  peer.close = function () { if (peer.closed++) return; mux.removePeer(peer); accessApi.unregisterSession(peer.ntAccessSessionToken); };
  return peer;
}
decisions.set(alice._id,{allowed:false,gated:true});
const denied = viewer(alice); assert.equal(mux.addPeer(denied),false); assert.equal(denied.closed,1); assert.equal(mux.viewers.length,0);
decisions.set(alice._id,{allowed:true,gated:true,grant:{id:11}});
decisions.set(bob._id,{allowed:true,gated:true,grant:{id:12}});
const a = viewer(alice), b = viewer(bob); assert.equal(mux.addPeer(a),true); assert.equal(mux.addPeer(b),true); assert.equal(sessions.size,2);
const aliceSession = [...sessions.values()].find(s => s.grantId === 11); aliceSession.close();
assert.equal(a.closed,1); assert.equal(b.closed,0); assert.equal(mux.viewers.length,1); assert.equal(sessions.size,1);
const wrong = viewer(alice,'node//other'); assert.equal(mux.addPeer(wrong),false); assert.equal(wrong.closed,1);
decisions.set(alice._id,'error'); const errored = viewer(alice); assert.equal(mux.addPeer(errored),false); assert.equal(errored.closed,1);
console.log('Desktop multiplex JIT viewer lifecycle tests passed.');
