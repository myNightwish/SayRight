import '../learning.js';
import {talk,isTalk,preview,capture,additionInput} from './talk.mjs';
import {readTargets,assessment,importCards,targetIndex} from './targets.mjs';
const T=globalThis.SayTargets;
import {catalog,inventory,matching,pageOf,readInput,libraryId} from './catalog.mjs';
import '../queue-core.js';
import '../conversation-core.js';
import {createHash, randomUUID} from 'node:crypto';
import {z} from 'zod';
const C=globalThis.NuanceConversation, Q=globalThis.NuanceQueue;
const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const field=n=>z.string().trim().min(1).max(n).regex(/^[^<>\u0000-\u001f]+$/);
const score=z.enum(['independent','prompted','missed','untested']);
export const saveInput=z.object({
  session_id:z.string().uuid(),
  items:z.array(z.object({
    id:z.string().regex(/^[a-f0-9]{24}$/).describe('Exact ID from sayright_review'),
    listening:score, speaking:score, transfer:score,
    mode:z.enum(['scene_talk','free_talk','recall_talk']).optional(),
    meaning:z.enum(['clear','partial','missed','untested']).optional(),
    use:z.enum(['full','partial','none','untested']).optional(),
    intentRecognition:score.optional(),
    scene:field(90).describe('Short generic scene, without private details'),
    evidence:z.string().trim().max(220).regex(/^[^<>\u0000-\u001f]*$/).describe('Exact short learner quote if available, otherwise empty. No coach quotes.')
  }).strict()).max(3),
  additions:z.array(additionInput).max(3)
}).strict();
const DAY=86400000, PREFIX='@sayright/coach/v1/';
const clean=(s,n)=>String(s||'').replace(/<[^>]*>/g,' ').replace(/\s+/gu,' ').trim().slice(0,n);
function base(raw) {
  const data=raw===null?{}:JSON.parse(raw);
  return {corrections:{},drillState:{},tombstones:{},sceneSaves:{},sceneScripts:{},...data};
}
function progressFor(db,rows,now){
  const d=db.drillState, records=new Map(rows.map(r=>[r.id,[]]));
  const corrections=Object.fromEntries(Object.entries(db.corrections).filter(([,x])=>x?.origin!=='feedback-session'&&typeof x?.better==='string'));
  const web=C.progress(corrections,d,now), refs=new Map();
  for(const [k,x] of Object.entries(corrections)){
    const id=libraryId(k,x), events=records.get(id);
    refs.set(k,{id,reference:x.better});
    for(const e of web[k]?.records||[])events.push({kind:'dialogue',at:e.at,scene:clean(e.scene,90),support:e.support,outcome:e.outcome});
  }
  for(const [key,s] of Object.entries(d)){
    if(key.startsWith(PREFIX)&&s?.kind==='coach-session'&&Array.isArray(s.items)){
      for(const e of s.items)records.get(e.id)?.push({kind:'coach',at:s.savedAt,scene:clean(e.scene,90),
        listening:e.listening,speaking:e.speaking,transfer:e.transfer,due:e.due});
    }else if(s?.kind==='practice-attempt'||s?.kind==='practice-self-rating'){
      const ref=refs.get(s.itemKey);
      if(!ref||ref.reference!==s.reference)continue;
      const event=s.kind==='practice-attempt'?{kind:'sentence',at:s.at,correct:s.feedback?.correct,patternUsed:s.feedback?.patternUsed}:
        {kind:'rating',at:s.at,score:s.score};
      records.get(ref.id)?.push(event);
    }
  }
  for(const r of rows){
    const events=records.get(r.id).sort((a,b)=>b.at-a.at);
    const latest=events.find(e=>e.kind==='coach'||e.kind==='dialogue');
    r.last=latest||null;
    r.due=latest?.kind==='coach'?latest.due:latest?web[r.key].dueAt:r.coach?r.time+DAY:0;
    r.observations=events.length;
  }
  return records;
}
export function learningStore({redis,bucket,mergeStates,clock=Date.now}) {
  const cas="local v=redis.call('GET',KEYS[1]); if (v or '')~=ARGV[1] then return 0 end; redis.call('SET',KEYS[1],ARGV[2]); return 1";
  function inspect(db,now){
    // Mirror /sync deletion rules in memory. Never merge anything back on a read.
    const live=mergeStates(db,{});
    const queue=Q.snapshot(live.corrections,live.drillState);
    const collection=catalog(live,queue);
    const records=progressFor(live,collection.rows,now);
    return {...inventory(collection,now),records};

  }
  // One private owner-scoped import. No credentials or learning material in the repository.
  async function bootstrap(encoded){
    const marker=T.prefix+'initial/'+digest(encoded).slice(0,24);
    for(let i=0;i<4;i++){
      const raw=await redis(['GET',bucket]),db=base(raw);
      if(db.drillState[marker])return 'existing';
      const inv=inspect(db,clock());
      const changes=importCards(encoded,inv.rows,db.drillState);
      if(!Object.keys(changes).length)throw Error('no matching sources');
      changes[marker]={kind:'target-import',savedAt:clock()};
      const updated={...db,drillState:{...db.drillState,...changes}};
      console.log('Target import validated',Object.keys(changes).length-1,'cards, prior size in bytes',Buffer.byteLength(raw||''),'merged character count',JSON.stringify(updated).length);
      if(await redis(['EVAL',cas,1,bucket,raw||'',JSON.stringify(updated)])===1)
        return targetIndex(inv.rows,updated.drillState,clock()).counts;
    }
    throw Error('busy');
  }
  async function review(input={}) {
    const args=readInput.parse(input);
    const mode=args.mode||'review';
    const now=clock();
    const db=base(await redis(['GET',bucket])),inv=inspect(db,now);
    if(mode==='capture')return preview(inv,db.drillState,args);
    if(isTalk(mode))return talk(targetIndex(inv.rows,db.drillState,now),args,now);
    if(mode.startsWith('target'))return readTargets(inv,db.drillState,args,now);
    if(mode==='summary')return {counts:inv.counts};
    if(mode==='search'||mode==='list')return pageOf(inv,args);
    if(mode==='history'){
      const events=inv.records.get(args.id);
      if(!events)throw Error('invalid item');
      const {offset=0,limit=25}=args,end=offset+limit;
      const revision=digest([args.id,events]).slice(0,24);
      if(args.revision&&args.revision!==revision)return {restart:true,revision};
      return {id:args.id,revision,matched:events.length,offset,next_offset:end<events.length?end:null,items:events.slice(offset,end)};
    }
    const practiceItem=x=>({id:x.id,expression:x.expression,intent:clean(x.intent||x.scene,110),last:x.last});
    let items=inv.due.slice(0,3).map(practiceItem);
    if(mode==='practice'){
      const hits=matching(inv.rows,args).filter(x=>x.expression);
      const byId=new Map(hits.map(x=>[x.id,x]));
      const picks=args.ids?args.ids.map(id=>byId.get(id)):hits.filter(x=>x.group!=='archived');
      if(args.ids&&(picks.includes(undefined)||new Set(args.ids).size!==args.ids.length))throw Error('invalid selection');
      if(!args.ids)picks.sort((a,b)=>a.due-b.due||Number(b.window||false)-Number(a.window||false));
      items=picks.slice(0,3).map(practiceItem);
    }
    return {session_id:randomUUID(),counts:inv.counts,items};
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
      const inv=inspect(db,now);
      const valid=new Set(inv.rows.filter(x=>x.expression).map(x=>x.id));
      const index=targetIndex(inv.rows,db.drillState,now);
      const {corrections,changes:cards,captures}=capture(db,inv,index,additions,now);
      const added=Object.keys(corrections).length;
      const targetItems=items.filter(x=>index.items.some(t=>t.id===x.id));
      if(targetItems.length){
        if(targetItems.length!==items.length)throw Error('keep target sessions separate');
        const assessed=targetItems.map(x=>assessment(x,index,now));
        const receipt={session_id,recorded:assessed.length,added,captures,results:assessed.map(({id,due,transfer,use,meaning,mode})=>({id,due,transfer,use,meaning,mode}))};
        const updated={...db,corrections:{...db.corrections,...corrections},drillState:{...db.drillState,...cards,
          [k]:{kind:'target-receipt',savedAt:now,sig,receipt},
          [T.prefix+'event/'+session_id]:{kind:'target-event',savedAt:now,items:assessed}
        }};
        if(await redis(['EVAL',cas,1,bucket,raw||'',JSON.stringify(updated)])===1)return receipt;
        continue;
      }
      const records=items.map(x=>{
        if(!valid.has(x.id))throw Error('stale');
        const scores=[x.listening,x.speaking,x.transfer];
        if(scores.every(s=>s==='untested'))throw Error('untested');
        if ([x.speaking,x.transfer].includes('independent')&&!x.evidence)throw Error('missing evidence');
        const days=scores.some(s=>s==='missed'||s==='prompted')?1:
          x.transfer==='independent'?7:x.speaking==='independent'?3:1;
        return {...x,due:now+days*DAY};
      });
      const receipt={session_id,recorded:items.length,added,captures};
      const event={kind:'coach-session',savedAt:now,sig,items:records,receipt};
      const changes={corrections,drillState:{...cards,[k]:event}};
      const updated={...db,...mergeStates(db,changes)};
      if(await redis(['EVAL',cas,1,bucket,raw||'',JSON.stringify(updated)])===1)return receipt;
    }
    throw Error('busy');
  }
  return {review,save,bootstrap};
}
