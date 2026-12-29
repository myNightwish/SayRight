import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import crypto from 'node:crypto';
const source=fs.readFileSync('tutor-server.mjs','utf8');
function setup(fetcher) {
 const context={crypto,fetch:fetcher,UPSTASH_URL:'https://redis.test',UPSTASH_TOKEN:'test',SYNC_PERSISTENT:true,AbortSignal,memStore:new Map(),EMPTY_STATE:()=>({corrections:{},sceneSaves:{},sceneScripts:{},drillState:{},tombstones:{}})};
 vm.createContext(context);
 vm.runInContext(source.slice(source.indexOf('async function redisCommand'),source.indexOf('// 直接调用模型')),context);
 return context;
}
test('CAS conflict reloads latest state and preserves both devices',async()=>{
 let raw=null,first=true;
 const s=setup(async(_url,opts)=>{
  const cmd=JSON.parse(opts.body);let result;
  if(cmd[0]==='GET') result=raw;
  else if(first){first=false;raw=JSON.stringify({corrections:{other:{savedAt:1}},tombstones:{}});result=0;}
  else {assert.equal(cmd[4],raw);raw=cmd[5];result=1;}
  return {ok:true,json:async()=>({result})};
 });
 const state=await s.mergeStoredState('bucket',{corrections:{mine:{savedAt:2}}});
 assert.ok(state.corrections.mine);assert.ok(state.corrections.other);
});
test('Redis errors propagate instead of returning false success',async()=>{
 const s=setup(async()=>({ok:false,status:503}));
 await assert.rejects(s.mergeStoredState('bucket',{}),/503/);
});
test('newer deletion survives merging an old local collection',()=>{
 const s=setup();const state=s.mergeStates({corrections:{},tombstones:{old:20}},{corrections:{old:{savedAt:10},fresh:{savedAt:30}}});
 assert.equal(state.corrections.old,undefined);assert.ok(state.corrections.fresh);
});
test('cleared scripts do not revive from old devices; new scripts remain',()=>{
 const s=setup();const state=s.mergeStates({tombstones:{__sceneScriptsClearedBefore:20}}, {sceneScripts:{old:{savedAt:10},fresh:{savedAt:30}}});
 assert.equal(state.sceneScripts.old,undefined);assert.ok(state.sceneScripts.fresh);
});

test('large sync uses a revision checksum and retries after a concurrent change', async()=>{
 const key='nuance:sync:test';
 let data=JSON.stringify({corrections:{large:{better:'场景'.repeat(300000),savedAt:1}}}),writes=0;
 const s=setup(async(_url, opts)=>{
   const cmd=JSON.parse(opts.body);
   assert.ok(Buffer.byteLength(opts.body)<2000000);
   let result;
   if(cmd[0]==='GET')result=data;
   else {
     assert.match(cmd[1],/redis.sha1hex/);
     if(!writes++) data=JSON.stringify({...JSON.parse(data),drillState:{remote:{savedAt:2}}});
     if (cmd[4]!==crypto.createHash('sha1').update(data).digest('hex'))result=0;
     else {data=cmd[5];result=1;}
   }
   return {ok:true,json:async()=>({result})};
 });
 const state=await s.mergeStoredState(key,{drillState:{local:{savedAt:1}}});
 assert.ok(state.drillState.remote&&state.drillState.local);
 await s.mergeStoredState(key,{});
 assert.equal(writes,2);
});
test('compatibility writer checks the exact snapshot with expiry on providers without checksums',async()=>{
 const raw='a'.repeat(530000);
 let snapshot=null;
 const s=setup(async(_url,opts)=>{
   const cmd=JSON.parse(opts.body);
   let result;
   if(cmd[0]==='SET'){
     assert.equal(cmd[2],raw); assert.deepEqual(cmd.slice(3),['EX',90,'NX']);
     snapshot=cmd[1];result='OK';
   }else if(cmd[2]===1)result=-1;
   else {
     assert.equal(cmd[2],2);assert.equal(cmd[4],snapshot);assert.equal(cmd[5],'next');
     assert.match(cmd[1],/DEL/);result=1;
   }
   return {ok:true,json:async()=>({result})};
 });
 assert.equal(await s.compareLargeBucket('nuance:sync:foo',raw,'next'),1);
 assert.ok(snapshot);
});
