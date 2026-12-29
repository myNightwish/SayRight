import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,createHash,randomUUID} from 'node:crypto';
import http from 'node:http';
import {once} from 'node:events';
import {gzipSync} from "node:zlib";
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StreamableHTTPClientTransport} from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import {createCoach} from '../server.mjs';
import {learningStore} from '../data.mjs';
const raw=readFileSync(new URL('../../tutor-server.mjs',import.meta.url),'utf8');
const mergeStates=runInNewContext(raw.slice(raw.indexOf('function mergeMap('),raw.indexOf('// 直接调用模型'))+'\nmergeStates',{NuanceLearning:globalThis.NuanceLearning});
function fixture(){
  const db={corrections:{a:{better:'Could we push it back?',studyState:'active',situation:'change a meeting'},
    b:{better:'personal note',studyState:'inbox'},c:{better:'archived content',studyState:'archived'}},
    drillState:{existing:{savedAt:1}},tombstones:{removed:2},sceneSaves:{saved:{savedAt:1}}};
  const m=new Map([['target',JSON.stringify(db)],['other','unrelated']]);
  const redis=async ([cmd,k,...args])=>{
    if(cmd==='GET')return m.get(k)??null;
    if(cmd==='GETDEL'){const s=m.get(k);m.delete(k);return s??null;}
    if(cmd==='SET'){if(m.has(k))return null;m.set(k,args[0]);return 'OK';}
    if(cmd==='DEL'){m.delete(k);m.delete(args[0]);return 1;}
    if(cmd==='EVAL'){const [,bucket,prior,value]=args;if((m.get(bucket)||'')!==prior)return 0;m.set(bucket,value);return 1;}
    throw Error('Unexpected command');
  };
  const secret=randomBytes(32).toString('hex'),pass=randomBytes(32).toString('hex');
  const env={COACH_ORIGIN:'https://example.org',COACH_CLIENT_SECRET:secret,COACH_APPROVAL_SECRET:pass,
    TUTOR_ACCESS_KEY:'example',UPSTASH_REDIS_REST_URL:'https://example.invalid',UPSTASH_REDIS_REST_TOKEN:'fake'};
  return {env,keys:new Set(['example']),bucketOf:()=>'target',redis,mergeStates,m,bucket:'target'};
}
function practice(r){
  return {session_id:r.session_id,items:[{id:r.items[0].id,scene:'flight',speaking:'independent',
    evidence:'Can we push it back?',transfer:'untested',listening:'untested'}],
    additions:[{expression:'I ended up staying in.',intent:'change of plan'}]};
}
test('local end to end: OAuth + MCP SDK + learning store',async t=>{
  const f=fixture(),app=createCoach(f);
  const srv=http.createServer(app).listen(0,'127.0.0.1');
  await once(srv,'listening'); t.after(()=>srv.close());
  const host='http://127.0.0.1:'+srv.address().port;
  const request=(p,body,headers={})=>fetch(host+p,{method:body?'POST':'GET',redirect:'manual',headers,body:body?new URLSearchParams(body):undefined});
  const denied=await request('/mcp');assert.equal(denied.status,401);
  assert.match(denied.headers.get('www-authenticate'),/oauth-protected-resource/);
  const meta=await (await request('/.well-known/oauth-authorization-server')).json();
  const md=await (await request('/.well-known/oauth-protected-resource/mcp')).json();
  assert.equal(md.authorization_servers[0],meta.issuer);assert.equal(md.resource,'https://example.org/mcp');
  const verifier=randomBytes(32).toString('base64url');
  const auth={response_type:'code',client_id:'sayright-chatgpt',code_challenge_method:'S256',
   code_challenge:createHash('sha256').update(verifier).digest('base64url'),state:'demo',
   redirect_uri:'https://chatgpt.com/connector_platform_oauth_redirect',scope:'practice',resource:md.resource};
  const failed=await request('/authorize?'+new URLSearchParams({...auth,scope:'unavailable'}));
  const errorUrl=new URL(failed.headers.get('location'));
  assert.equal(errorUrl.searchParams.get('iss'),meta.issuer);
  assert.ok(errorUrl.searchParams.has('error'));
  const login=await request('/authorize?'+new URLSearchParams(auth));
  assert.equal(login.status,200);
  assert.equal(login.headers.get('referrer-policy'),'strict-origin');
  const ticket=(await login.text()).match(/name="ticket" value="(\w+)"/)[1];
  const headers={cookie:login.headers.get('set-cookie').split(';')[0],origin:'https://example.org'};
  const form={ticket,pass:f.env.COACH_APPROVAL_SECRET};
  for(const [body,opts,message] of [
    [form,{...headers,origin:'null'},/页面来源/],
    [form,{...headers,origin:'https://other.invalid'},/页面来源/],
    [form,{origin:headers.origin},/会话/],
    [{...form,pass:f.env.COACH_CLIENT_SECRET},headers,/授权口令不匹配/]
  ]) {
    const denied=await request('/approve',body,opts);
    assert.equal(denied.status,403);
    const result=await denied.text();
    assert.match(result,message);
    assert.ok(!result.includes(body.pass)&&!result.includes(ticket));
  }
  const consent=await request('/approve',{ticket,pass:' '+form.pass+' '},headers);
  assert.equal(consent.status,303);
  assert.equal(consent.headers.get('referrer-policy'),'no-referrer');
  const replay=await request('/approve',form,headers);
  assert.equal(replay.status,403);
  assert.match(await replay.text(),/已使用/);
  const callback=new URL(consent.headers.get('location'));
  assert.equal(callback.searchParams.get('iss'),meta.issuer);
  const credentials={client_id:auth.client_id,client_secret:f.env.COACH_CLIENT_SECRET,resource:md.resource};
  const params={...credentials,grant_type:'authorization_code',code:callback.searchParams.get('code'),redirect_uri:auth.redirect_uri,code_verifier:verifier};
  const access=await request('/token',params);
  assert.equal(access.status,200);const tokens=await access.json();
  const grant={...credentials,grant_type:'refresh_token',refresh_token:tokens.refresh_token};
  const refreshed=await request('/token',grant);assert.equal(refreshed.status,200);
  const token=(await refreshed.json()).access_token;
  const client=new Client({name:'test',version:'1'});
  const transport=new StreamableHTTPClientTransport(new URL(host+'/mcp'),{requestInit:{headers:{Authorization:'Bearer '+token}}});
  await client.connect(transport);t.after(()=>client.close());
  const list=(await client.listTools()).tools;
  assert.deepEqual(list.map(x=>x.name),['sayright_review','sayright_summary','sayright_search','sayright_history','sayright_save']);
  const call=async(name,args={})=>{
    const r=await client.callTool({name,arguments:args});
    assert.ok(!r.isError, r.content[0].text);return JSON.parse(r.content[0].text);
  };
  const before=f.m.get('target'),r=await call('sayright_review');
  assert.equal(before,f.m.get('target'));assert.equal(r.items.length,1);
  assert.equal(r.items[0].expression,'Could we push it back?');
  assert.equal((await call('sayright_summary')).counts.library,3);
  assert.equal((await call("sayright_review",{mode:"target_summary"})).counts.targets,0);
  const page=await call('sayright_review',{mode:'list',limit:2});
  assert.equal(page.next_offset,2);
  assert.equal((await call('sayright_search',{group:'archived'})).matched,1);
  assert.equal((await call('sayright_history',{id:r.items[0].id})).matched,0);
  assert.equal(before,f.m.get('target'));
  const args=practice(r);
  assert.equal((await call('sayright_save',args)).added,1);
  assert.equal((await call('sayright_save',args)).replayed,true);
  assert.deepEqual((await call('sayright_review')).items,[]);
  const data=JSON.parse(f.m.get('target'));
  assert.equal(data.drillState.existing.savedAt,1);assert.equal(data.sceneSaves.saved.savedAt,1);
  assert.equal(data.corrections['i ended up staying in.'].studyState,'inbox');
  assert.equal(f.m.get('other'),'unrelated');
  const source='Could we push it back?';
  const peek=await call('sayright_review',{mode:'capture',expression:source,pattern:'Could we …'});
  assert.equal(peek.source_id,r.items[0].id);
  const saved=await call('sayright_save',{session_id:peek.session_id,items:[],additions:[
    {expression:source,intent:'+|请求与求助|委婉询问|职场与协作|Could we …|'+peek.source_id}]});
  assert.equal(saved.added,0);
  assert.equal(saved.captures[0].status,'selected');
  for(const mode of ['scene_talk','free_talk','recall_talk']){
    const talk=await call('sayright_review',{mode,scene:'改签',intents:['请求与求助']});
    assert.equal(talk.mode,mode);
    assert.equal(talk.items[0].id,saved.captures[0].targets[0].id);
    assert.equal(talk.items[0].practice_scene,'改签');
  }
  assert.equal((await request('/revoke',{...credentials,token})).status,200);
  assert.equal((await request('/mcp',null,{authorization:'Bearer '+token})).status,401);
});
test('revision conflict, retries, tombstones, review timing, missing evidence',async()=>{
  const f=fixture();let now=1000000000000,first=true;
  const s=learningStore({...f,clock:()=>now,redis:async cmd=>{
    if(first&&cmd[0]==='EVAL'){first=false;const db=JSON.parse(f.m.get('target'));db.corrections.parallel={better:'mobile',studyState:'inbox'};f.m.set('target',JSON.stringify(db));}
    return f.redis(cmd);
  }});
  const row=practice(await s.review());
  row.additions.push({expression:'removed',intent:'do not revive'});
  await assert.rejects(s.save({...row,items:[{...row.items[0],evidence:''}]}));
  await s.save(row);const db=JSON.parse(f.m.get('target'));assert.ok(db.corrections.parallel);assert.ok(!db.corrections.removed);
  await assert.rejects(s.save({...row,additions:[]}));
  now+=86400000;assert.equal((await s.review()).items[0].expression,row.additions[0].expression);
  now+=2*86400000;assert.equal((await s.review()).items.length,2);
  db.corrections.a.better='changed';f.m.set('target',JSON.stringify(db));
  await assert.rejects(s.save({...row,session_id:randomUUID()}));
});
test('refuse incorrect owner or missing approval secret',()=>{
 const c=fixture();assert.throws(()=>createCoach({...c,keys:new Set()}));delete c.env.COACH_APPROVAL_SECRET;assert.throws(()=>createCoach(c));
});
test('complete collection, page consistency, history, optional practice and no mutation',async()=>{
  const f=fixture(),db=JSON.parse(f.m.get('target'));
  db.corrections.removed={better:'Gone',savedAt:1};
  db.corrections.fb={origin:'feedback-session',better:'not a card'};
  db.corrections.blank={studyState:'inbox'};
  db.corrections.b.situation='Office meeting';
  db.corrections.b.note='private';
  db.corrections.b.sourceUrl='https://example.test/';
  for(let i=0;i<12;i++)db.corrections['q'+i]={better:'Test '+i,studyState:'active',createdAt:i+10};
  db.sceneSaves={alpha:{type:'word',intent:'coffee',better:'咖啡',scene:'café'},beta:{type:'phrase',better:' COFFEE '},removed:{better:'deleted'}};
  db.drillState.rate={kind:'practice-self-rating',score:4,at:23,itemKey:'b',reference:'personal note'};
  const before=JSON.stringify(db);f.m.set('target',before);
  const s=learningStore(f);
  const summary=await s.review({mode:'summary'});
  assert.deepEqual(Object.keys(summary),['counts']);
  const c=summary.counts;
  assert.equal(c.library,16);assert.equal(c.feedback,1);assert.equal(c.total,18);
  assert.equal(c.missing,1);assert.equal(c.distinct,16);assert.equal(c.duplicateCopies,1);
  assert.equal(c.window,10);assert.equal(c.reasons.waiting,3);assert.equal(c.reasons.overflow,7);
  assert.equal(Object.values(c.reasons).reduce((a,b)=>a+b),c.total);
  const r=await s.review();assert.equal(r.items.length,3);
  const first=await s.review({mode:'list',limit:6});
  const rest=await s.review({mode:'list',offset:first.next_offset,revision:first.revision});
  assert.equal(rest.next_offset,null);
  const rows=first.items.concat(rest.items);
  assert.equal(new Set(rows.map(x=>x.id)).size,c.total);
  assert.ok(!JSON.stringify(rows).match(/private|https:|deleted|Gone|Office|not a card/));
  const office=await s.review({mode:'search',query:'OFFICE',context:true});
  assert.equal(office.matched,1);assert.equal(office.items[0].observations,1);
  const coffee=await s.review({mode:'list',group:'word',query:'coffee'});
  assert.equal(coffee.items[0].expression,'coffee');
  const id=coffee.items[0].id;
  const custom=await s.review({mode:'practice',ids:[id]});
  assert.equal(custom.items[0].id,id);
  assert.equal((await s.review({mode:'practice',query:'archived'})).items.length,0);
  await assert.rejects(s.review({mode:'list',limit:51}));
  assert.equal(f.m.get('target'),before);
  await s.save({...practice(custom),additions:[]});
  assert.equal((await s.review({mode:'history',id})).items[0].speaking,'independent');
  assert.equal((await s.review({mode:'practice',ids:[id]})).items[0].last.speaking,'independent');
  assert.ok((await s.review({mode:'list',revision:first.revision})).restart);
  assert.equal((await s.review({mode:'summary'})).counts.total,18);
});

test('target import preserves original records, separates attempts and enforces delayed transfer',async()=>{
  const f=fixture();
  let now=Date.UTC(2026,0,2,4);
  const store=learningStore({...f,clock:()=>now});
  const db=()=>JSON.parse(f.m.get('target'));
  const initial=db();
  const base=(await store.review({mode:'list'})).items.find(x=>x.expression==='Could we push it back?');
  const entries=[[1,[base.id],'工作',[['Could we …','请求','提议',1],['push it back','安排','延期',0]]]];
  const seed=gzipSync(JSON.stringify({entries})).toString('base64');
  assert.deepEqual(await store.bootstrap(seed),{sources:1,targets:2,selected:1,queued:1,due:1});
  assert.equal(await store.bootstrap(seed),'existing');
  assert.deepEqual(db().corrections,initial.corrections);
  assert.deepEqual(db().sceneSaves,initial.sceneSaves);
  assert.deepEqual(db().tombstones,initial.tombstones);
  const list=await store.review({mode:'targets',number:1,status:'candidate'});
  assert.equal(list.matched,1);
  assert.equal(list.items[0].type,'Chunk');
  const review=await store.review({mode:'target_review',intent:'请求'});
  assert.equal(review.items.length,1);
  const {id,source_id}=review.items[0];
  assert.equal(source_id,base.id);
  assert.notEqual(id,source_id);
  const item={id,scene:'[clear/full/independent] 会议',listening:'untested',speaking:'independent',transfer:'independent',evidence:'Could we meet later?'};
  const save=(patch={},session_id=randomUUID())=>store.save({session_id,items:[{...item,...patch}],additions:[]});
  await assert.rejects(save({id:list.items[0].id}),/inactive target/);
  await assert.rejects(save({evidence:''}),/missing evidence/);
  const receipt=await save({},review.session_id);
  assert.equal(receipt.results[0].transfer,'untested');
  assert.equal((await save({},review.session_id)).replayed,true);
  await assert.rejects(save({scene:'conflict'},review.session_id),/conflict/);
  assert.equal((await store.review({mode:'target_review'})).items.length,0);
  now+=500;
  assert.equal((await save({scene:'[clear/full/independent] 公交'})).results[0].transfer,'untested');
  now+=86400000;
  const transfer=await save({scene:'聚餐',meaning:'clear',use:'full',intentRecognition:'independent'});
  assert.equal(transfer.results[0].transfer,'independent');
  const alternate=await save({scene:'[clear/none/independent] 购物',transfer:'untested',speaking:'untested',evidence:'Maybe tomorrow?'});
  assert.equal(alternate.results[0].use,'none');
  const history=await store.review({mode:'target_history',id});
  assert.equal(history.matched,4);
  assert.equal(history.items.at(-1).scene,'会议');
  assert.equal((await store.review({mode:'history',id:source_id})).matched,0);
  const updated=db();
  updated.corrections.a.better='A revised expression.';
  f.m.set('target',JSON.stringify(updated));
  await assert.rejects(save(),/stale/);
});

test('capture preserves existing source and separates suggestions, selection and receipts',async()=>{
 const f=fixture(),store=learningStore(f);
 const initial=f.m.get('target');
 const expression='Could we push it back?',pattern='push it back';
 const preview=await store.review({mode:'capture',expression,pattern});
 assert.equal(preview.candidates[0].pattern,pattern);
 assert.equal(f.m.get('target'),initial);
 const source_id=preview.source_id;
 const a={expression,pattern,source_id,intent:'建议与安排',purpose:'推迟日期',topic:'工作',action:'suggest'};
 const save=(addition,session_id=randomUUID())=>store.save({session_id,items:[],additions:[addition]});
 const suggested=await save(a,preview.session_id);
 assert.equal(suggested.added,0);
 assert.equal(suggested.captures[0].status,'candidate');
 assert.equal((await store.review({mode:'free_talk'})).items.length,0);
 const confirmed=await save({...a,action:'select'});
 assert.equal(confirmed.captures[0].targets[0].id,suggested.captures[0].targets[0].id);
 assert.equal(confirmed.captures[0].targets[0].queued,true);
 assert.equal((await save(a,preview.session_id)).replayed,true);
 await assert.rejects(save({...a,action:'select'},preview.session_id),/conflict/);
 const id=confirmed.captures[0].targets[0].id;
 assert.equal((await store.review({mode:'target_history',id})).matched,0);
 const db=JSON.parse(f.m.get('target'));
 assert.deepEqual(db.corrections,JSON.parse(initial).corrections);
 await assert.rejects(save({...a,pattern:'push it forward'}),/match source/);
 await assert.rejects(save({...a,pattern:'ush'}),/match source/);
 await assert.rejects(save({...a,source_id:'0'.repeat(24)}),/stale/);
 const pending=await save({expression:'I lost track of time.',intent:'?|原句'});
 assert.equal(pending.captures[0].status,'candidate');
 assert.equal((await save({expression:'New …',intent:'~|只收藏'})).captures[0].status,'source');
 assert.equal((await save({expression:'archived content',intent:'+|请求|举例|工作|content'})).captures[0].status,'archived');
 assert.equal((await store.review({mode:'target_summary'})).counts.selected,1);
});

test('three talk modes, weak-item priority, no accidental score during chat capture and delayed reuse',async()=>{
 const f=fixture(); let now=Date.UTC(2026,1,1,1);
 const store=learningStore({...f,clock:()=>now});
 const capture=(expression,intent,session_id=randomUUID())=>store.save({session_id,items:[],additions:[{expression,intent}]});
 const p=await capture('Could we …?','+|请求|委婉请求|工作');
 const first=p.captures[0].targets[0];
 assert.equal(first.queued,true);
 const session=await store.review({mode:'scene_talk',scene:'旅行',intents:['请求','解释']});
 assert.equal(session.items[0].practice_scene,'旅行');
 assert.equal(session.items[0].topic,'工作');
 const b=await capture('I was hoping …','+|表达愿望|表达期望|日常');
 const second=b.captures[0].targets[0];
 const free=await store.review({mode:'free_talk',limit:3});
 assert.equal(free.items.length,1);
 assert.equal((await store.review({mode:'scene_talk',intent:'拒绝'})).reason,'no_matching_target');
 const event={id:first.id,scene:'[clear/full/independent/scene_talk] 旅行',listening:'untested',speaking:'independent',transfer:'independent',evidence:'Could we catch a later flight?'};
 const save=(item,session_id=randomUUID(),additions=[])=>store.save({session_id,items:[item],additions});
 const result=await save(event,session.session_id);
 assert.equal(result.results[0].mode,'scene_talk');
 assert.equal(result.results[0].transfer,'untested');
 assert.equal((await store.review({mode:'recall_talk',intent:'请求'})).reason,'not_due');
 assert.equal((await store.review({mode:'recall_talk',intent:'请求',include_later:true})).items.length,1);
 const other=await save({...event,id:second.id,scene:'[partial/partial/prompted/free_talk] 工作',speaking:'prompted',transfer:'untested',evidence:'I was hoping'},randomUUID(),[{expression:'Let me …',intent:'?|用法'}]);
 assert.equal(other.added,1);
 assert.equal(other.recorded,1);
 assert.equal(other.captures[0].status,'candidate');
 assert.equal((await store.review({mode:'recall_talk'})).items.length,0);
 now+=4*86400000;
 const review=await store.review({mode:'recall_talk',limit:3});
 assert.deepEqual(review.items.map(t=>t.id),[second.id,first.id]);
 assert.equal(review.items[0].focus,'retry');
 assert.equal(review.items[1].focus,'change_scene');
 assert.ok(review.items[1].avoid_scenes.includes('旅行'));
 assert.notEqual(review.items[1].practice_scene,'旅行');
 const moved=await save({...event,scene:'[clear/full/independent/recall_talk] 聚会',evidence:'Could we split the bill?'},review.session_id);
 assert.equal(moved.results[0].transfer,'independent');
 assert.equal(moved.results[0].due,now+7*86400000);
 now+=86400000;
 const repeated=await save({...event,scene:'[clear/full/independent/recall_talk] 聚会'});
 assert.equal(repeated.results[0].transfer,'untested');
 const hist=await store.review({mode:'target_history',id:first.id});
 assert.equal(hist.items[0].mode,'recall_talk');
 assert.equal(hist.items[0].scene,'聚会');
});

test('duplicate capture does not create sessions with false attempts or displace a full queue',async()=>{
 const f=fixture(),store=learningStore(f);
 const add=(expression)=>store.save({session_id:randomUUID(),items:[],additions:[{expression,intent:'描述状态'}]});
 for(let i=0;i<11;i++)await add('Example '+i+' …');
 const receipt=await add('Example 10 …');
 assert.equal(receipt.added,0);
 assert.equal(receipt.captures[0].targets[0].queued,false);
 const stats=await store.review({mode:'target_summary'});
 assert.deepEqual(stats.counts,{sources:11,targets:11,selected:11,queued:10,due:11});
 assert.equal((await store.review({mode:'target_history',id:receipt.captures[0].targets[0].id})).matched,0);
});
