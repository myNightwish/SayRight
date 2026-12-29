import {createHash} from 'node:crypto';
import {z} from 'zod';

// Same categories as collection.js. Limit data sent to the client, not the search corpus.
const group=z.enum(['all','library','inbox','active','archived','window','scenes','word','phrase']);
export const filters={
  query:z.string().trim().max(180).optional().describe('Case-insensitive substring in expression, intent or situation'),
  group:group.optional().describe('active includes candidates, window is the pinned subset'),
  offset:z.number().int().min(0).optional(),
  limit:z.number().int().min(1).max(50).optional(),
  context:z.boolean().optional().describe('Request short intent/scene only if needed'),
  revision:z.string().regex(/^[a-f0-9]{24}$/).optional().describe('Use the first page revision on following pages')
};
export const readInput=z.object({
  mode:z.enum(['review','summary','list','search','practice','history','targets','target_review','target_summary','target_history','scene_talk','free_talk','recall_talk','capture']).optional(),
  ...filters,
  scene:z.string().trim().min(1).max(100).optional().describe('Requested conversation setting, not a source topic filter.'),
  intents:z.array(z.string().trim().min(1).max(80)).max(6).optional().describe('Alternative suitable communicative intentions for talk modes'),
  expression:z.string().trim().min(1).max(220).optional().describe('Exact source for a read-only capture preview'),
  pattern:z.string().trim().min(1).max(220).optional().describe('Optional grounded Pattern or Chunk for capture preview'),
  intent:z.string().trim().max(100).optional(),
  topic:z.string().trim().max(80).optional().describe('Original topic only. Do not filter when changing contexts.'),
  number:z.number().int().positive().optional(),
  source_id:z.string().regex(/^[a-f0-9]{24}$/).optional(),
  status:z.enum(['selected','candidate','queued','due']).optional(),
  include_later:z.boolean().optional().describe('For requested extra practice, include targets not due yet.'),
  id:z.string().regex(/^[a-f0-9]{24}$/).optional().describe("Required for history"),
  ids:z.array(z.string().regex(/^[a-f0-9]{24}$/)).min(1).max(3).optional().describe('Only for practice. IDs selected from search.')
}).strict();
export const hashId=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0,24);
export const libraryId=(k,x)=>hashId([k,x.better,x.expressionChangedAt||0,x.createdAt||0]);
const text=s=>typeof s==='string'?s.trim().replace(/\s+/gu,' '):'';
const norm=s=>text(s).normalize('NFKC').toLowerCase();
const asTime=x=>Number.isFinite(x)?x:0;
const cue=x=>text(x.personalContext)||text(x.situation)||text(x.intent);
export function catalog(db,queue) {
  const rows=[], pinned=new Set(queue.items.map(x=>x.key));
  const counts={library:0,inbox:0,active:0,archived:0,window:0,feedback:0,scenes:0,word:0,phrase:0};
  for(const [k,value] of Object.entries(db.corrections)){
    const x=value||{};
    if(x.origin==='feedback-session'){counts.feedback++;continue;}
    const state=globalThis.NuanceLearning.stateOf(x);
    counts.library++;counts[state]++;
    if(pinned.has(k))counts.window++;
    rows.push({key:k,coach:x.sourceLabel==='SayRight English',id:libraryId(k,x),group:state,window:pinned.has(k),expression:text(x.better),
      intent:cue(x),scene:text(x.scene),starred:Boolean(x.starred||x.stars>0),time:asTime(x.createdAt||x.savedAt),source:'library'});
  }
  for(const [k,value] of Object.entries(db.sceneSaves)){
    const x=value||{}, word=x.type==='word',group=word?'word':'phrase';
    counts.scenes++;counts[group]++;
    // The scene page pronounces intent for word cards, better for sentences.
    const expression=text(word?x.intent:x.better);
    rows.push({id:hashId(['scene',k,expression,x.savedAt||0]),source:'scenes',group,expression,
      intent:text(word?x.better:x.intent),scene:text(x.scene),time:asTime(x.savedAt)});
  }
  rows.forEach((r,i)=>{r.order=i;});
  rows.sort((a,b)=>b.time-a.time||a.id.localeCompare(b.id));
  const texts=rows.map(x=>norm(x.expression)).filter(Boolean);
  counts.total=rows.length;counts.missing=counts.total-texts.length;
  counts.distinct=new Set(texts).size;counts.duplicateCopies=texts.length-counts.distinct;
  return {rows,counts};
}
export function inventory({rows,counts},now) {
  const eligible=rows.filter(x=>x.expression&&x.source==='library'&&x.group!=='archived'&&(x.window||x.coach));
  // Preserve the original queue order for ties, independent of list sorting.
  const due=eligible.filter(x=>x.due<=now).sort((a,b)=>a.due-b.due||a.order-b.order);
  const selected=new Set(due.slice(0,3).map(x=>x.id));
  const reasons={};
  for(const row of rows){
    row.review=!row.expression?'missing':row.source==='scenes'?'scene':row.group==='archived'?'archived':
      !row.window&&!row.coach?(row.group==='active'?'waiting':'inbox'):row.due>now?'later':selected.has(row.id)?'selected':'overflow';
    reasons[row.review]=(reasons[row.review]||0)+1;
  }
  return {rows,counts:{...counts,eligible:eligible.length,due:due.length,reasons},due};
}
export function matching(rows,{query='',group='all'}){
  const key=norm(query);
  return rows.filter(r=>(group==='all'||r.source===group||r.group===group||(group==='window'&&r.window))&&
    (!key||[r.expression,r.scene,r.intent].some(v=>norm(v).includes(key))));
}
export function pageOf(inv,args){
  const {offset=0,limit=25,context=false}=args;
  const rows=matching(inv.rows,args);
  const revision=hashId([rows,context]);
  if(args.revision&&args.revision!==revision)return {restart:true,revision};
  const items=rows.slice(offset,offset+limit).map(r=>{
    const item={id:r.id,expression:r.expression,source:r.source,group:r.group,review:r.review};
    const {intent,scene}=r;
    if(context){Object.assign(item,{intent,scene,starred:r.starred,savedAt:r.time||null,window:r.window,observations:r.observations,last:r.last,dueAt:r.due||null});}
    return item;
  });
  const end=offset+items.length;
  return {counts:inv.counts,revision,matched:rows.length,offset,next_offset:end<rows.length?end:null,items};
}
