import '../targets-core.js';
import { gunzipSync } from 'node:zlib';
import { randomUUID } from 'node:crypto';
import { hashId } from './catalog.mjs';
const T = globalThis.SayTargets;
export function importCards(payload, rows, drill) {
  let entries;
  try {
    ({entries}=JSON.parse(gunzipSync(Buffer.from(payload,'base64'),{maxOutputLength:3000000})));
    if(!Array.isArray(entries))throw Error();
  } catch {throw Error('invalid seed');}
  const live = new Map(rows.map((r) => [r.id, r.expression]));
  const changes = {};
  for (const [number, ids, topic, items] of entries) {
    const sources = ids.filter((id) => live.has(id));
    if (!sources.length || sources.some((id) => drill[T.cardKey(id)])) continue;
    const targets = items.map(([pattern, intent, purpose, selected, practice]) => {
      const target = {
        id: hashId(['target', ids[0], pattern]),
        type: pattern.includes('…') || pattern.includes('___') ? 'Pattern' : 'Chunk',
        pattern,
        intent,
        purpose,
        selected: !!selected,
        queued: !!selected,
        practice: practice || [],
      };
      if (!T.valid(target, live.get(sources[0]))) throw Error('unmatched target');
      return target;
    });
    Object.assign(
      changes,
      T.cardChanges({ kind: 'target-card', sources, number, topic, targets, savedAt: 1 }),
    );
  }
  return changes;
}
export function targetIndex(rows, drill, now) {
  const seen = new Set(),
    cards = new Set(),
    items = [],
    history = T.observations(drill);
  for (const r of [...rows].sort((a, b) => Number(a.group === 'archived') - Number(b.group === 'archived'))) {
    const card = T.cardFor(drill, r.id, r.expression);
    if (!card) continue;
    cards.add(card.sources[0]);
    for (const t of card.targets) {
      if (seen.has(t.id)) continue;
      seen.add(t.id);
      const last = history.get(t.id)?.[0] || null,
        selected = t.selected === true,
        queued = selected && t.queued === true;
      const archived = r.group === 'archived';
      items.push({
        id: t.id,
        source_id: r.id,
        number: card.number,
        topic: card.topic,
        pattern: t.pattern,
        intent: t.intent,
        purpose: t.purpose,
        type: t.type,
        selected,
        queued,
        archived,
        observations: history.get(t.id)?.length || 0,
        last,
        dueAt: last?.due || 0,
        expression: r.expression,
      });
    }
  }
  const eligible = items.filter((x) => x.selected && !x.archived);
  return {
    items,
    history,
    counts: {
      sources: cards.size,
      targets: items.length,
      selected: items.filter((x) => x.selected).length,
      queued: eligible.filter((x) => x.queued).length,
      due: eligible.filter((x) => x.dueAt <= now).length,
    },
  };
}
export function readTargets(inv, drill, args, now) {
  const { items, counts, history } = targetIndex(inv.rows, drill, now);
  if (args.mode === 'target_summary') return { counts };
  const filter = (v) => T.norm(v);
  const q = filter(args.query),
    intent = filter(args.intent),
    topic = filter(args.topic);
  let hits = items.filter(
    (x) =>
      (!args.id || args.id === x.id) &&
      (!args.number || x.number === args.number) &&
      (!args.source_id || x.source_id === args.source_id) &&
      (!intent || [x.intent, x.purpose].some((y) => filter(y).includes(intent))) &&
      (!topic || filter(x.topic).includes(topic)) &&
      (!q || [x.pattern, x.purpose, x.intent, x.expression].some((y) => filter(y).includes(q))) &&
      (!args.status ||
        {
          selected: x.selected,
          candidate: !x.selected,
          queued: x.queued,
          due: x.selected && !x.archived && x.dueAt <= now,
        }[args.status]),
  );
  if (args.mode === 'target_review') {
    hits = hits
      .filter(
        (x) => x.selected && !x.archived && (args.id || args.number || args.include_later || x.dueAt <= now),
      )
      .sort((a, b) => Number(b.queued) - Number(a.queued) || a.dueAt - b.dueAt || a.id.localeCompare(b.id));
    const picks = hits.slice(0, Math.min(args.limit || 1, 3));
    return {
      session_id: randomUUID(),
      mode: 'target_review',
      counts,
      items: picks.map((x) => ({ ...x, recent: (history.get(x.id) || []).slice(0, 3) })),
    };
  }
  if (args.mode === 'target_history') {
    if (!args.id || !hits.length) throw Error('unknown target');
    hits = history.get(args.id) || [];
  } else if (!args.context) hits = hits.map(({ expression, ...r }) => r);
  const { offset = 0, limit = 20 } = args,
    rev = hashId(hits);
  if (args.revision && args.revision !== rev) return { restart: true, revision: rev };
  return {
    counts,
    revision: rev,
    offset,
    matched: hits.length,
    next_offset: offset + limit < hits.length ? offset + limit : null,
    items: hits.slice(offset, offset + limit),
  };
}
// The original two-tool connector can also carry the optional dimensions as a short scene prefix.
export function assessment(x, index, now) {
  const t = index.items.find((t) => t.id === x.id && t.selected && !t.archived);
  if (!t) throw Error('inactive target');
  const match = x.scene.match(
    /^\[(clear|partial|missed|untested)\/(full|partial|none|untested)\/(independent|prompted|missed|untested)(?:\/(scene_talk|free_talk|recall_talk))?\]\s*(.+)$/,
  );
  const scene = (match?.[5] || x.scene).trim();
  const mode=x.mode??match?.[4];
  const meaning = x.meaning ?? match?.[1] ?? 'untested',
    use = x.use ?? match?.[2] ?? 'untested',
    intentRecognition = x.intentRecognition ?? match?.[3] ?? 'untested';
  if (
    !scene ||
    [x.listening, x.speaking, x.transfer, meaning, use, intentRecognition].every((v) => v === 'untested')
  )
    throw Error('no observation');
  if (x.speaking === 'independent' && use !== 'full') throw Error('independence requires complete target');
  if ((use === 'full' || x.transfer === 'independent') && !x.evidence) throw Error('missing evidence');
  if (use === 'full' && x.speaking === 'untested') throw Error('missing support level');
  if (x.transfer === 'independent' && (x.speaking !== 'independent' || meaning !== 'clear'))
    throw Error('not independent');
  const history=index.history.get(x.id)||[];
  const lastUse=history.find(v=>v.speaking!=='untested' && ['partial','full'].includes(v.use));
  const trainedToday=history.some(v=>T.localDay(v.at)===T.localDay(now)&&
    (v.speaking!=='untested'||v.listening!=='untested'||v.use==='none'));
  const repeated=lastUse && T.norm(lastUse.scene)===T.norm(scene);
  const transfer=x.transfer==='independent'&&(trainedToday||repeated||['prompted','missed'].includes(intentRecognition))
    ?'untested':x.transfer;
  return T.assess({ ...x,mode,scene,meaning,use,intentRecognition,transfer },history,now);
}
