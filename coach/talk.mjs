import '../targets-core.js';
import '../learning.js';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { libraryId, hashId } from './catalog.mjs';
const T = globalThis.SayTargets,
  L = globalThis.NuanceLearning;
const norm = T.norm;
const field = (n) =>
  z
    .string()
    .trim()
    .min(1)
    .max(n)
    .regex(/^[^<>\u0000-\u001f]+$/);
export const additionInput = z
  .object({
    expression: field(220),
    intent: field(110),
    purpose: field(180).optional(),
    topic: field(64).optional(),
    pattern: field(220).optional(),
    action: z.enum(['select', 'suggest', 'source']).optional(),
    source_id: z
      .string()
      .regex(/^[a-f0-9]{24}$/)
      .optional(),
  })
  .strict();
const modes = ['scene_talk', 'free_talk', 'recall_talk'];
const domains = ['居家与日常', '职场与协作', '旅行与出行', '学习与兴趣', '社交与接话', '饮食与聚会'];
const rank = (x) =>
  x.last &&
  (['speaking', 'listening', 'intentRecognition', 'transfer'].some((k) =>
    ['missed', 'prompted'].includes(x.last[k]),
  ) ||
    ['partial', 'none'].includes(x.last.use) ||
    ['partial', 'missed'].includes(x.last.meaning))
    ? 3
    : x.last && x.last.transfer !== 'independent'
      ? 2
      : !x.last
        ? 1
        : 0;
function plan(t, history, mode, scene) {
  const recent = history.slice(0, 3);
  const used = [...new Set(history.map((x) => x.scene))].slice(0, 5);
  const previous = history.find((e) => e.speaking !== 'untested' && ['full', 'partial'].includes(e.use));
  const avoid = [...new Set([t.topic, ...used, previous?.scene].filter(Boolean))];
  const fresh = domains.find((d) => !avoid.some((v) => norm(v).includes(norm(d)))) || '新的生活情境';
  const focus = !t.last
    ? 'first_use'
    : rank(t) === 3
      ? 'retry'
      : previous
        ? 'change_scene'
        : 'independent_use';
  return {
    ...t,
    recent,
    focus,
    avoid_scenes: avoid,
    practice_scene: scene || (mode === 'recall_talk' ? fresh : null),
  };
}
// Source topic is a hint, never a restriction on the conversation setting.
export function talk(index, args, now) {
  const { items, history, counts } = index;
  const { mode } = args;
  const scene = args.scene || args.topic || '';
  const intents = [...new Set([args.intent, ...(args.intents || [])].filter(Boolean).map(norm))];
  const relevance = (t) => intents.some((i) => [t.intent, t.purpose].some((x) => norm(x).includes(i)));
  const topicMatch = (t) =>
    scene && (norm(scene).includes(norm(t.topic)) || norm(t.topic).includes(norm(scene))) ? 1 : 0;
  const eligible = items.filter(
    (t) =>
      t.selected &&
      !t.archived &&
      (!args.id || args.id === t.id) &&
      (!args.number || args.number === t.number) &&
      (!args.source_id || args.source_id === t.source_id) &&
      (!args.query ||
        [t.intent, t.pattern, t.expression, t.purpose].some((x) => norm(x).includes(norm(args.query)))) &&
      (!intents.length || relevance(t)),
  );
  const due = eligible.filter((t) => t.dueAt <= now || args.include_later || args.id || args.number);
  const score = (t) =>
    mode === 'recall_talk'
      ? [rank(t), Number(t.queued)]
      : mode === 'scene_talk'
        ? [topicMatch(t), Number(t.queued), rank(t)]
        : [Number(t.queued), topicMatch(t), rank(t)];
  due.sort((a, b) => {
    const left = score(a),
      right = score(b);
    for (let i = 0; i < left.length; i++) if (left[i] !== right[i]) return right[i] - left[i];
    return a.dueAt - b.dueAt || a.id.localeCompare(b.id);
  });
  const selected = [],
    seen = new Set();
  for (const x of due) {
    if (seen.has(norm(x.pattern))) continue;
    seen.add(norm(x.pattern));
    selected.push(plan(x, history.get(x.id) || [], mode, scene));
    if (selected.length >= Math.min(args.limit || 1, mode === 'free_talk' ? 1 : 3)) break;
  }
  return {
    mode,
    session_id: randomUUID(),
    counts,
    scene: scene || null,
    strategy: { scene_talk: 'role_play', free_talk: 'follow_learner', recall_talk: 'delayed_recall' }[mode],
    reason: selected.length ? null : eligible.length ? 'not_due' : 'no_matching_target',
    next_due: eligible.length ? Math.min(...eligible.map((t) => t.dueAt)) : null,
    items: selected,
  };
}
export const isTalk = (mode) => modes.includes(mode);

// The original ChatGPT connector exposes only expression and intent for additions.
// A short, explicit prefix also allows selecting an existing candidate by source.
function decode(a) {
  if (!/^[+?~]\|/.test(a.intent)) return a;
  if (a.action || a.pattern || a.topic || a.purpose || a.source_id) throw Error('ambiguous capture');
  const [flag, intent, purpose, topic, pattern, source_id, ...extra] = a.intent.split('|');
  if (extra.length) throw Error('invalid capture');
  return additionInput.parse({
    expression: a.expression,
    intent,
    purpose: purpose || undefined,
    topic: topic || undefined,
    pattern: pattern || undefined,
    source_id: source_id || undefined,
    action: { '+': 'select', '?': 'suggest', '~': 'source' }[flag],
  });
}
function source(rows, a) {
  const hits = rows.filter((r) => r.source === 'library' && norm(r.expression) === norm(a.expression));
  const r = a.source_id ? hits.find((r) => r.id === a.source_id) : hits[0];
  if (a.source_id && !r) throw Error('stale source');
  if (!a.source_id && hits.length > 1) throw Error('specify source');
  return r;
}
// Match complete fixed words in order. In particular, "he" inside "the" is not a chunk.
function grounded(text, pattern) {
  let rest = norm(text);
  const parts = pattern.split('…').map(norm).filter(Boolean);
  if (!parts.some((s) => /[a-z]/i.test(s))) return false;
  for (const part of parts) {
    let at = -1;
    for (;;) {
      at = rest.indexOf(part, at + 1);
      if (at < 0) return false;
      if (/[a-z0-9]/.test(part[0]) && /[a-z0-9]/.test(rest[at - 1] || '')) continue;
      if (/[a-z0-9]/.test(part.at(-1)) && /[a-z0-9]/.test(rest[at + part.length] || '')) continue;
      break;
    }
    rest = rest.slice(at + part.length);
  }
  return T.fits(text, pattern);
}
function candidates(text, drill, pattern) {
  if (pattern || text.includes('…') || text.includes('...')) {
    const p = (pattern || text).replaceAll('...', '…');
    if (!grounded(text, p)) throw Error('target must match source');
    return [{ pattern: p, practice: [] }];
  }
  return T.suggest(text, drill).filter((t) => T.valid(t, text) && grounded(text, t.pattern));
}
export function preview(inv, drill, args) {
  const response = { mode: 'capture', session_id: randomUUID() };
  if (!args.expression) return response;
  const row = source(inv.rows, args),
    card = row && T.cardFor(drill, row.id, row.expression);
  const options = [...(card?.targets || []), ...candidates(args.expression, drill, args.pattern)];
  const unique = new Map();
  for (const t of options)
    if (!unique.has(norm(t.pattern)))
      unique.set(norm(t.pattern), {
        pattern: t.pattern,
        intent: t.intent,
        purpose: t.purpose,
        selected: !!t.selected,
      });
  return {
    ...response,
    source_id: row?.id || null,
    archived: row?.group === 'archived',
    candidates: [...unique.values()].slice(0, 12),
  };
}
export function capture(db, inv, index, additions, now) {
  const corrections = {},
    changes = {},
    captures = [],
    rows = [...inv.rows];
  const queue = new Set(index.items.filter((t) => t.queued).map((t) => t.id));
  const drill = { ...db.drillState };
  for (const raw of additions) {
    const a = decode(raw),
      key = L.keyOf(a.expression);
    let row = source(rows, a);
    if (!row) {
      if (
        Object.hasOwn(Object.prototype, key) ||
        Object.hasOwn(db.tombstones, key) ||
        Object.hasOwn(db.corrections, key)
      ) {
        captures.push({ status: 'skipped' });
        continue;
      }
      const x = L.create({ expression: a.expression, cue: a.purpose || a.intent }, 'SayRight English', now);
      corrections[key] = x;
      row = { source: 'library', group: 'inbox', id: libraryId(key, x), expression: x.better };
      rows.push(row);
    }
    const prior = T.cardFor(drill, row.id, row.expression);
    if (
      drill[T.cardKey(row.id)] &&
      (!prior || prior.targets.length !== drill[T.cardKey(row.id)].targets?.length)
    )
      throw Error('inconsistent source card');
    const result = { source_id: row.id, status: 'source', targets: [] };
    captures.push(result);
    if (a.action === 'source') continue;
    if (row.group === 'archived') {
      result.status = 'archived';
      continue;
    }
    const explicit = a.action === 'select' || (!a.action && /…|\.\.\./.test(a.expression));
    const opts = candidates(row.expression, drill, a.pattern);
    if (explicit && !a.pattern && !/…|\.\.\./.test(a.expression))
      throw Error('select an exact pattern or chunk');
    if (!opts.length) continue;
    const card = prior || {
      kind: 'target-card',
      number: 0,
      sources: [row.id],
      topic: a.topic || '日常对话',
      targets: [],
    };
    let changed = false;
    for (const opt of opts) {
      const pattern = opt.pattern;
      let t = card.targets.find((t) => norm(t.pattern) === norm(pattern));
      if (!t) {
        t = {
          id: hashId(['target', card.sources[0], pattern]),
          pattern,
          type: pattern.includes('…') ? 'Pattern' : 'Chunk',
          intent: opt.intent || a.intent.slice(0, 80),
          purpose: a.purpose || opt.purpose || a.intent,
          selected: false,
          queued: false,
          practice: opt.practice || [],
        };
        if (!T.valid(t, row.expression) || card.targets.length >= 60) throw Error('invalid capture');
        card.targets.push(t);
        changed = true;
      }
      if (explicit && !t.selected) {
        t.selected = true;
        if (queue.size < 10) {
          t.queued = true;
          t.queuedAt = now;
          queue.add(t.id);
        }
        changed = true;
      }
      result.targets.push({ id: t.id, pattern: t.pattern, selected: t.selected, queued: t.queued });
    }
    result.status = result.targets.some((t) => t.selected) ? 'selected' : 'candidate';
    if (changed) {
      card.savedAt = Math.max(now, (card.savedAt || 0) + 1);
      const patch = T.cardChanges(card);
      Object.assign(changes, patch);
      Object.assign(drill, patch);
    }
  }
  return { corrections, changes, captures };
}
