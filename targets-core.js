// Shared by the extension, web client and MCP. Ownership stays with the sync bucket.
(function (root) {
  const prefix = '@sayright/targets/v1/',
    idOK = (id) => typeof id === 'string' && /^[a-f0-9]{24}$/.test(id);
  const clean = (x) => (typeof x === 'string' ? x.trim().replace(/\s+/gu, ' ') : '');
  const norm = (x) => clean(x).normalize('NFKC').toLowerCase().replaceAll('’', "'");
  const intents = [
    '追问与确认',
    '回应与共鸣',
    '表达感受',
    '评价与表态',
    '描述状态与习惯',
    '讲述经历与变化',
    '解释与对比',
    '请求与求助',
    '建议与安排',
    '拒绝与设限',
    '支持与安慰',
    '幽默与调侃',
    '道歉与致谢',
  ];
  const uid = () => crypto.randomUUID().replaceAll('-', '').slice(0, 24);
  async function sourceId(k, x) {
    const data = new TextEncoder().encode(
      JSON.stringify([k, x.better, x.expressionChangedAt || 0, x.createdAt || 0]),
    );
    return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', data)).slice(0, 12), (v) =>
      v.toString(16).padStart(2, '0'),
    ).join('');
  }
  const localDay = (ms) => new Date(ms + 8 * 3600000).toISOString().slice(0, 10);
  function fits(text, pattern) {
    let s = norm(text),
      pos = 0;
    const bits = clean(pattern).split('…').map(norm).filter(Boolean);
    return (
      bits.length > 0 &&
      bits.every((bit) => {
        let i = s.indexOf(bit, pos);
        if (i < 0) return false;
        pos = i + bit.length;
        return true;
      })
    );
  }
  const cardKey = (id) => prefix + 'card/' + id;
  function valid(t, text) {
    return (
      t &&
      idOK(t.id) &&
      typeof t.pattern === 'string' &&
      t.pattern.length <= 1200 &&
      fits(text, t.pattern) &&
      typeof t.intent === 'string' &&
      t.intent.length <= 80 &&
      typeof t.purpose === 'string' &&
      t.purpose.length <= 180 &&
      ['Pattern', 'Chunk'].includes(t.type) &&
      Array.isArray(t.practice) &&
      t.practice.every(
        (p) =>
          p &&
          ['topic', 'prompt', 'example'].every((k) => typeof p[k] === 'string') &&
          (!p.line || typeof p.line === 'string'),
      )
    );
  }
  function cardFor(drill, source, text) {
    const c = drill[cardKey(source)];
    if (!c || !Array.isArray(c.targets) || !Array.isArray(c.sources) || !c.sources.includes(source))
      return null;
    return { ...c, targets: c.targets.filter((t) => valid(t, text)).map((t) => ({ ...t })) };
  }
  function cardChanges(card) {
    return Object.fromEntries(card.sources.filter(idOK).map((id) => [cardKey(id), card]));
  }
  function observations(drill) {
    const results = new Map();
    for (const [k, evt] of Object.entries(drill)) {
      if (!k.startsWith(prefix + 'event/') || evt?.kind !== 'target-event' || !Array.isArray(evt.items))
        continue;
      for (const item of evt.items) {
        if (!item || !idOK(item.id) || !Number.isFinite(item.at) || typeof item.scene !== 'string') continue;
        if (!results.has(item.id)) results.set(item.id, []);
        results.get(item.id).push(item);
      }
    }
    for (const items of results.values()) items.sort((a, b) => b.at - a.at);
    return results;
  }
  function assess(x, history, now) {
    const previous = history.filter(
      (e) => e.at < now && e.speaking !== 'untested' && e.use !== 'none' && e.use !== 'untested',
    );
    const delayed = previous.some((e) => localDay(e.at) < localDay(now) && norm(e.scene) !== norm(x.scene));
    const hit = x.use === 'full' && x.speaking === 'independent' && x.meaning === 'clear';
    // Do not count a second prompt today as evidence of delayed transfer.
    const fresh = !history.some((e) => localDay(e.at) === localDay(now) && e.speaking !== 'untested');
    const transfer = x.transfer === 'independent' && !(hit && delayed && fresh) ? 'untested' : x.transfer;
    const weak =
      [x.speaking, x.listening, transfer].some((v) => v === 'prompted' || v === 'missed') ||
      x.intentRecognition === 'missed' ||
      x.intentRecognition === 'prompted';
    const days = weak ? 1 : transfer === 'independent' ? 7 : hit ? 3 : 1;
    return { ...x, transfer, at: now, due: now + days * 86400000 };
  }
  function suggest(text, drill) {
    const pool = [
      ['Being able to … doesn’t necessarily mean you can …', '解释与对比', '一种能力不能保证另一种能力'],
      [
        'I got so caught up in … that …',
        '解释与对比',
        '太投入，以至于发生另一件事',
        [
          {
            topic: '通勤',
            line: 'Hey, how did you miss your stop?',
            prompt: '你刚才听播客听得太投入了。',
            example: 'I got so caught up in the podcast that I missed my stop.',
          },
          {
            topic: '下厨',
            line: 'Is that our toast burning?',
            prompt: '刚才忙着看消息，忘了烤面包。',
            example: 'I got so caught up in reading my messages that I forgot about the toast.',
          },
        ],
      ],
      [
        'lost track of time',
        '讲述经历与变化',
        '没留意时间流逝',
        [
          {
            topic: '约饭',
            line: 'We ordered already. Where were you?',
            prompt: '你跟邻居聊天忘了时间。',
            example: 'Sorry, I was talking to my neighbor and lost track of time.',
          },
          {
            topic: '休息',
            line: 'Are you still up? It’s two in the morning!',
            prompt: '你在画画，忘了时间。',
            example: 'I was drawing and lost track of time.',
          },
        ],
      ],
      ['I feel overwhelmed trying to …', '表达感受', '说努力做某事让自己吃不消'],
      ['keep up with …', '描述状态与习惯', '努力跟上'],
      ['… only to find …', '讲述经历与变化', '引出意料之外的结果'],
      ['… the moment …', '讲述经历与变化', '说明一发生就紧接着发生'],
      ['get around to …', '描述状态与习惯', '抽出时间去做'],
      ['… doesn’t necessarily mean …', '解释与对比', '限定推论'],
    ];
    for (const [k, c] of Object.entries(drill))
      if (k.startsWith(prefix + 'card/') && Array.isArray(c?.targets)) {
        for (const t of c.targets)
          if (t && clean(t.pattern).length >= 7) pool.push([t.pattern, t.intent, t.purpose, t.practice]);
      }
    const found = new Map();
    for (const [pattern, intent, purpose, practice = []] of pool) {
      if (
        typeof pattern !== 'string' ||
        !fits(text, pattern) ||
        (found.has(norm(pattern)) && (found.get(norm(pattern)).practice.length || !practice?.length))
      )
        continue;
      const t = {
        id: uid(),
        pattern,
        intent,
        purpose,
        type: pattern.includes('…') ? 'Pattern' : 'Chunk',
        practice,
      };
      if (valid(t, text)) found.set(norm(pattern), t);
    }
    return Array.from(found.values())
      .sort((a, b) => b.pattern.length - a.pattern.length)
      .slice(0, 6);
  }
  // Source revisions are part of the identity. Never attach old attempts to a rewritten sentence.
  async function locate(db, text) {
    const key = Object.keys(db.corrections).find((k) => {
      const x = db.corrections[k];
      return x?.origin !== 'feedback-session' && norm(x?.better) === norm(text);
    });
    if (!key) return null;
    const x = db.corrections[key],
      source = await sourceId(key, x);
    return { key, x, source, card: cardFor(db.drillState, source, x.better) };
  }
  async function change(db, action) {
    const { type, text } = action;
    const now = Date.now();
    if (
      typeof text !== 'string' ||
      !clean(text) ||
      text.length > 1200 ||
      Object.hasOwn(Object.prototype, norm(text))
    )
      throw Error('请选择有效英文原句');
    let found = await locate(db, text);
    const patch = { drillState: {} };
    if (!found) {
      if (type !== 'collect') throw Error('原句已更改，请刷新');
      const key = root.NuanceLearning.keyOf(text);
      if (Object.hasOwn(db.corrections, key) || db.tombstones?.[key])
        throw Error('该原句有旧版本或删除记录，请在原表达库核对');
      const x = root.NuanceLearning.create(
        { expression: text, cue: clean(action.cue) || '' },
        clean(action.title).slice(0, 160) || 'SayRight',
        now,
      );
      if (action.url) x.sourceUrl = root.NuanceCapture.cleanUrl(action.url);
      if (action.pdfSource && root.NuancePdfSource) root.NuancePdfSource.attach(x, action.pdfSource);
      found = { key, x, source: await sourceId(key, x) };
      patch.corrections = { [key]: x };
    }
    const { key, x, source, card } = found;
    if (action.source && action.source !== source) throw Error('原句版本有变化，请刷新');
    if (type === 'star') {
      patch.corrections = {
        [key]: { ...x, stars: action.on ? Math.max(1, x.stars || 0) : 0, starred: !!action.on, savedAt: now },
      };
    } else if (type === 'rate') {
      const target = card?.targets.find((t) => t.id === action.id && t.selected);
      if (!target) throw Error('该目标已调整，请刷新');
      const row = assess(
        { ...action.rating, id: target.id },
        observations(db.drillState).get(target.id) || [],
        now,
      );
      patch.drillState[prefix + 'event/' + uid()] = { kind: 'target-event', savedAt: now, items: [row] };
    } else if (type === 'edit' || type === 'collect' || type === 'queue') {
      if (action.only && card) return { source, patch };
      if ((action.version || 0) !== (card?.savedAt || 0)) throw Error('另一处已改动，刷新后再选');
      const targets = structuredClone(type === 'queue' ? card?.targets : action.targets);
      if (
        !Array.isArray(targets) ||
        targets.length > 60 ||
        new Set(targets.map((t) => t.id)).size !== targets.length
      )
        throw Error('目标列表无效');
      for (const t of targets) {
        if (!valid(t, x.better)) throw Error('请检查目标的固定部分是否来自原句');
        const prev = card?.targets.find((old) => old.id === t.id);
        if (prev && norm(prev.pattern) !== norm(t.pattern)) throw Error('新结构需要独立编号');
        t.selected = !!t.selected;
        t.queued = t.selected && (type === 'queue' && t.id === action.id ? !!action.on : !!prev?.queued);
        if (t.queued && !prev?.queued) t.queuedAt = now;
      }
      if (type === 'queue' && action.on) {
        if (!targets.some((t) => t.id === action.id && t.selected)) throw Error('请先选定目标');
        const queued = new Set(),
          live = new Set(await Promise.all(Object.entries(db.corrections).map(([k, v]) => sourceId(k, v))));
        for (const [k, c] of Object.entries(db.drillState))
          if (k.startsWith(prefix + 'card/') && live.has(k.slice(-24)))
            for (const t of c.targets || []) if (t.selected && t.queued) queued.add(t.id);
        if (queued.size >= 10 && !queued.has(action.id)) throw Error('本轮已有 10 项');
      }
      const record = {
        kind: 'target-card',
        sources: card?.sources || [source],
        number: card?.number || 0,
        topic: clean(action.topic || card?.topic || '自选原句').slice(0, 64),
        targets,
        savedAt: Math.max(now, (card?.savedAt || 0) + 1),
      };
      patch.drillState = cardChanges(record);
    } else throw Error('未知操作');
    return { source, patch };
  }
  root.SayTargets = {
    locate,
    change,
    prefix,
    uid,
    sourceId,
    idOK,
    clean,
    norm,
    localDay,
    intents,
    fits,
    cardKey,
    cardFor,
    cardChanges,
    valid,
    observations,
    assess,
    suggest,
  };
})(globalThis);
