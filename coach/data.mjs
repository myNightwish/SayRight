import '../learning.js';
import '../queue-core.js';
import '../conversation-core.js';
import {createHash, randomUUID} from 'node:crypto';
import {z} from 'zod';
const L=globalThis.NuanceLearning, C=globalThis.NuanceConversation, Q=globalThis.NuanceQueue;
const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const field=n=>z.string().trim().min(1).max(n).regex(/^[^<>\u0000-\u001f]+$/);
const score=z.enum(['independent','prompted','missed','untested']);
export const saveInput=z.object({
  session_id:z.string().uuid(),
  items:z.array(z.object({
    id:z.string().regex(/^[a-f0-9]{24}$/).describe('Exact ID from sayright_review'),
    listening:score, speaking:score, transfer:score,
    scene:field(90).describe('Short generic scene, without private details'),
    evidence:z.string().trim().max(220).regex(/^[^<>\u0000-\u001f]*$/).describe('Exact short learner quote if available, otherwise empty. No coach quotes.')
  }).strict()).max(3),
  additions:z.array(z.object({expression:field(220),intent:field(110)}).strict()).max(3)
}).strict();
const DAY=86400000, PREFIX='@sayright/coach/v1/';
const clean=(s,n)=>String(s||'').replace(/<[^>]*>/g,' ').replace(/\s+/gu,' ').trim().slice(0,n);
function base(raw) {
  const data=raw===null?{}:JSON.parse(raw);
  return {corrections:{},drillState:{},tombstones:{},sceneSaves:{},sceneScripts:{},...data};
}
function candidates(db, now) {
  const {corrections:map,drillState:d}=db;
  const window=Q.snapshot(map,d);
  const active=new Set(window.items.map(x=>x.key));
  const choices=Object.entries(map).filter(([k,x])=>x&&typeof x.better==='string'&&x.better.trim()&&
    (active.has(k)||(x.sourceLabel==='SayRight English'&&L.stateOf(x)!=='archived')));
  const stats=C.progress(Object.fromEntries(choices),d,now);
  const latest=new Map();
  for (const [k,session] of Object.entries(d)) {
    if (!k.startsWith(PREFIX)||session?.kind!=='coach-session') continue;
    for (const item of session.items) {
      if ((latest.get(item.id)?.at||0)<session.savedAt) latest.set(item.id,{...item,at:session.savedAt});
    }
  }
  return choices.map(([key,x])=>{
    const id=digest([key,x.better,x.expressionChangedAt||0,x.createdAt||0]).slice(0,24);
    const old=stats[key]?.last;
    const last=latest.get(id);
    const useCoach=last && last.at>=(old?.at||0);
    const at=useCoach?last.at:(old?.at||0);
    return {id,expression:clean(x.better,320),intent:clean(x.personalContext||x.situation||x.intent,110),
      due:useCoach?last.due:(old?stats[key].dueAt:(x.sourceLabel==='SayRight English'?x.createdAt+DAY:0)),
      last:useCoach?{at,scene:last.scene,listening:last.listening,speaking:last.speaking,transfer:last.transfer}:
        old?{at,scene:clean(old.scene,90),support:old.support,outcome:old.outcome}:null};
  });
}
export function learningStore({redis,bucket,mergeStates,clock=Date.now}) {
  const cas="local v=redis.call('GET',KEYS[1]); if (v or '')~=ARGV[1] then return 0 end; redis.call('SET',KEYS[1],ARGV[2]); return 1";
  async function review() {
    const now=clock();
    const db=base(await redis(['GET',bucket]));
    const due=candidates(db,now).filter(x=>x.due<=now).sort((a,b)=>a.due-b.due);
    return {session_id:randomUUID(),items:due.slice(0,3).map(({due,...item})=>item)};
  }
  async function save(input) {
    const data=saveInput.parse(input), {items,additions,session_id}=data;
    if(!items.length&&!additions.length)throw Error('empty');
    if(new Set(items.map(x=>x.id)).size!==items.length)throw Error('duplicate item');
    const k=PREFIX+session_id, sig=digest(data);
    for(let attempt=0;attempt<4;attempt++){
      const raw=await redis(['GET',bucket]), db=base(raw), now=clock();
      const prior=db.drillState[k];
      if(prior){
        if(prior.sig!==sig)throw Error('conflict');
        return {...prior.receipt,replayed:true};
      }
      const valid=new Set(candidates(db,now).map(x=>x.id));
      const records=items.map(x=>{
        if(!valid.has(x.id))throw Error('stale');
        const scores=[x.listening,x.speaking,x.transfer];
        if(scores.every(s=>s==='untested'))throw Error('untested');
        if ([x.speaking,x.transfer].includes('independent')&&!x.evidence)throw Error('missing evidence');
        const days=scores.some(s=>s==='missed'||s==='prompted')?1:
          x.transfer==='independent'?7:x.speaking==='independent'?3:1;
        return {...x,due:now+days*DAY};
      });
      const corrections={};
      for(const a of additions){
        const key=L.keyOf(a.expression);
        if(Object.hasOwn(Object.prototype,key)||Object.hasOwn(db.tombstones,key)||
           Object.hasOwn(db.corrections,key)||Object.hasOwn(corrections,key)) continue;
        corrections[key]=L.create({expression:a.expression,cue:a.intent},'SayRight English',now);
      }
      const receipt={session_id,recorded:items.length,added:Object.keys(corrections).length};
      const event={kind:'coach-session',savedAt:now,sig,items:records,receipt};
      const changes={corrections,drillState:{[k]:event}};
      const updated={...db,...mergeStates(db,changes)};
      if(await redis(['EVAL',cas,1,bucket,raw||'',JSON.stringify(updated)])===1)return receipt;
    }
    throw Error('busy');
  }
  return {review,save};
}
