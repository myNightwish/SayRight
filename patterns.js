'use strict';
(() => {
  const icons = {
    bookmark: 'M5 4Q5 3 6 3H18Q19 3 19 4V21L12 16L5 21Z',
    lib: 'M4 4V20M8 4V20M12 6L17 20M17 4L22 18',
    speak: 'M3 9H7L12 5V19L7 15H3ZM16 8Q20 12 16 16M19 5Q25 12 19 19',
    practice: 'M21 11a9 9 0 1 1-4-6M8 12l3 3L21 4',
    edit: 'M16 4l4 4M4 16L17 3Q18 2 19 3L21 5Q22 6 21 7L8 20L3 21Z',
    play: 'M7 4L20 12L7 20Z',
    close: 'M6 6L18 18M18 6L6 18',
    check: 'M4 12L10 18L20 6',
    arrow: 'M4 12H20M13 5L20 12L13 19',
    paste: 'M9 5H5V21H19V5H15M9 3H15V7H9ZM9 12H15M9 16H14',
    back: 'M20 12H4M11 5L4 12L11 19',
    lock: 'M5 10H19V21H5ZM8 10V7A4 4 0 0 1 16 7V10',
    plus: 'M5 12H19M12 5V19',
    swap: 'M3 7H20L16 3M21 17H4L8 21',
    search: 'M16 16L21 21M18 10.5A7.5 7.5 0 1 1 3 10.5A7.5 7.5 0 1 1 18 10.5',
    info: 'M21 12a9 9 0 1 1-18 0a9 9 0 1 1 18 0M12 11V16M12 7.7V8',
    pointer: 'M4 3L10 20L13 13L20 10ZM14 14L21 21',
    book: 'M12 6Q7 3 2 5V19Q7 17 12 20Q17 17 22 19V5Q17 3 12 6V20',
    target: 'M20 10a8 8 0 1 1-6-6M16 12a4 4 0 1 1-4-4M12 12L21 3M16 8V4L20 1V5H23L20 8Z',
    head: 'M3 15V12a9 9 0 1 1 18 0V15M3 13H7V20H5Q3 20 3 18ZM21 13H17V20H19Q21 20 21 18Z',
    chat: 'M21 11a9 8 0 0 1-9 8Q9 19 7 18L3 21L4 15A9 8 0 1 1 21 11 M8 11h.1M12 11h.1M16 11h.1',
    chev: 'M9 5L16 12L9 19',
    clock: 'M21 12a9 9 0 1 1-18 0a9 9 0 1 1 18 0M12 7V12L15 14',
    refresh: 'M4 11a8 8 0 1 1 2 7M4 5V11H10',
  };
  const ic = (k, n = 17) =>
    k
      ? '<svg aria-hidden="true" width="' +
        n +
        '" height="' +
        n +
        '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="' +
        icons[k] +
        '"/></svg>'
      : '';
  const $ = (i) => document.getElementById(i),
    h = (s) =>
      String(s ?? '')
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&#39;'),
    norm = (s) => s.trim().replace(/\s+/g, ' ').replaceAll('’', "'").toLowerCase(),
    btn = (a, txt, cls = 'text', k = '', i = '', title = '') =>
      '<button type="button" class="' +
      cls +
      '" data-a="' +
      a +
      '" data-k="' +
      h(k) +
      '" ' +
      (title ? 'title="' + h(title) + '" aria-label="' + h(title) + '"' : '') +
      '>' +
      ic(i) +
      txt +
      '</button>',
    badge = (s, c = '') => '<span class="tag ' + c + '">' + h(s) + '</span>',
    logo = '<img src="icons/icon48.png" class="tiny" alt="">';
  let view = 'capture',
    draft,
    reader = 0,
    selection = '',
    saved = 0,
    mode = 'all',
    page = 0,
    query = '',
    intent = '',
    topic = '',
    session,
    origin = 'lib',
    editN = 0,
    editTarget,
    tipTimer,
    manual = '',
    speaking;
  const intents = SayTargets.intents;
  const rows = () => raw,
    get = (n) => raw.find((r) => r.number === +n),
    findTarget = (id) => get(id.split('.')[0])?.targets.find((t) => t.id === id),
    picked = (n) => state.selected[n] || [],
    chosen = (e) => e.targets.filter((t) => picked(e.number).includes(t.id)),
    kind = (t) => t.type || (/…|___/.test(t.pattern) ? 'Pattern' : 'Chunk'),
    tag = (t) =>
      badge(
        kind(t) + ' · ' + (kind(t) === 'Pattern' ? '句型' : '词块'),
        kind(t) === 'Pattern' ? '' : 'green',
      );
  const T = SayTargets,
    ext = !!globalThis.chrome?.storage?.local;
  let raw = [],
    state = {},
    drill = {};
  const viewLog = (row, t) => ({
    pattern: t.pattern,
    at: row.at,
    date: T.localDay(row.at),
    topic: row.scene,
    recognition: { independent: '独立识别', prompted: '提示后', missed: '待再试' }[row.intentRecognition],
    hear: { independent: '首遍听懂', prompted: '重听后懂', missed: '还没听懂' }[row.listening],
    meaning: { clear: '已达意', partial: '部分达意', missed: '还没说清' }[row.meaning],
    use:
      row.use === 'full'
        ? row.speaking === 'independent'
          ? '独立完整使用'
          : '提示后完整使用'
        : { partial: '部分使用', none: '未使用' }[row.use],
    transfer: { independent: '独立使用', prompted: '有提示', missed: '待再试' }[row.transfer],
  });
  async function readDB() {
    const fields = ['corrections', 'drillState', 'syncTombstones'];
    const obj = ext
      ? await chrome.storage.local.get(fields)
      : Object.fromEntries(fields.map((k) => [k, JSON.parse(localStorage.getItem(k) || '{}')]));
    return {
      corrections: obj.corrections || {},
      drillState: obj.drillState || {},
      tombstones: obj.syncTombstones || {},
    };
  }
  async function hydrate() {
    const db = await readDB();
    drill = db.drillState;
    const oldQueue = new Set(NuanceQueue.snapshot(db.corrections, drill).items.map((i) => i.key));
    const groups = new Map(),
      events = T.observations(drill);
    const entries = Object.entries(db.corrections).filter(
      ([, r]) => r?.origin !== 'feedback-session' && T.clean(r?.better),
    );
    const sources = await Promise.all(entries.map(([k, x]) => T.sourceId(k, x)));
    entries.forEach(([key, x], i) => {
      const source = sources[i],
        str = T.clean(x.better),
        normed = T.norm(str);
      let r = groups.get(normed);
      if (!r) {
        const card = T.cardFor(drill, source, str);
        r = {
          number:
            Number.isSafeInteger(card?.number) && card.number > 0 && card.number < 100000000
              ? card.number
              : 0,
          source,
          version: card?.savedAt || 0,
          topic: T.clean(card?.topic) || T.clean(x.scene) || '自选原句',
          expression: str,
          targets: card?.targets || [],
          originals: [],
          starred: !!(x.starred || x.stars > 0),
          updated: Math.max(x.createdAt || 0, card?.savedAt || 0),
        };
        groups.set(normed, r);
      }
      const status = NuanceLearning.stateOf(x);
      r.originals.push({
        in_window: oldQueue.has(key),
        status: status === 'active' ? '标记想练' : status === 'archived' ? '原库归档' : '暂存',
      });
    });
    const next = { selected: {}, queue: [], history: {}, stars: {}, recent: [] };
    const used = new Set([...groups.values()].map((r) => r.number).filter(Boolean));
    let cursor = Math.max(0, ...used);
    for (const r of groups.values()) {
      if (!r.number) r.number = ++cursor;
      let n = r.number;
      next.stars[n] = r.starred;
      next.selected[n] = [];
      for (const t of r.targets) {
        const id = t.id;
        t.id = n + '.' + id;
        if (t.selected) next.selected[n].push(t.id);
        if (t.selected && t.queued) next.queue.push(t.id);
        if (events.has(id)) next.history[t.id] = events.get(id).map((e) => viewLog(e, t));
      }
    }
    raw = [...groups.values()].sort((a, b) => b.updated - a.updated || a.number - b.number);
    state = next;
    state.queue.sort((a, b) => (findTarget(b)?.queuedAt || 0) - (findTarget(a)?.queuedAt || 0));
  }
  async function commit(action) {
    if (ext) {
      const result = await chrome.runtime.sendMessage({ type: 'nuance:target-change', action });
      if (!result?.ok) throw Error(result?.error || '请重新加载插件后重试');
    } else {
      const write = async () => {
        const db = await readDB(),
          { patch } = await T.change(db, action),
          fresh = await readDB();
        if (patch.corrections)
          localStorage.setItem('corrections', JSON.stringify({ ...fresh.corrections, ...patch.corrections }));
        localStorage.setItem('drillState', JSON.stringify({ ...fresh.drillState, ...patch.drillState }));
      };
      if (navigator.locks) await navigator.locks.request('sayright-targets', write);
      else await write();
    }
    await hydrate();
    $('local').textContent = '已存本机 · 同步中';
    NuanceSync.syncNow().then((ok) => {
      $('local').textContent = ok ? '已同步' : '仅本机 · 待同步';
    });
  }
  async function boot() {
    $('main').innerHTML = '<div class="sheet empty">正在读取表达库…</div>';
    const ok = await NuanceSync.syncNow();
    if (ok && ext && localStorage.getItem('tutorAccessKey'))
      await chrome.storage.local.set({ tutorAccessKey: localStorage.getItem('tutorAccessKey') });
    await hydrate();
    $('local').textContent = ok ? '已同步' : '仅本机 · 待同步';
    const id = location.hash.slice(1);
    let r = raw.find((v) => v.source === id);
    if (id === 'practice') {
      training();
      return;
    }
    if (id === 'talk') {
      library();
      $('quickChat').click();
      return;
    }
    library();
    if (r) detail(r.number);
  }
  function asTarget(t) {
    return { ...t, id: t.id.split('.').at(-1), type: kind(t), selected: draft.pick.includes(t.id) };
  }
  function nextNumber() {
    return Math.max(0, ...raw.map((r) => r.number)) + 1;
  }
  function fromText(s) {
    const text = T.clean(s),
      prev = rows().find((x) => T.norm(x.expression) === T.norm(text));
    if (prev) {
      setup(prev);
      return;
    }
    let n = nextNumber();
    setup({
      number: n,
      expression: text,
      topic: '自选原句',
      targets: T.suggest(text, drill).map((t) => ({ ...t, id: n + '.' + t.id })),
    });
  }
  async function saveDraft(only) {
    const n = draft.number,
      r = get(n);
    await commit({
      type: r ? 'edit' : 'collect',
      source: r?.source,
      version: r?.version || 0,
      text: draft.expression,
      targets: draft.targets.map(asTarget),
      topic: draft.topic,
      only,
    });
    const updated = raw.find((v) => T.norm(v.expression) === T.norm(draft.expression));
    if (!updated) throw Error('保存状态变化，请刷新');
    if (editN) {
      editN = 0;
      $('dialog').close();
      if (view === 'train') training();
      else library(true);
      detail(updated.number);
      return;
    }
    saved = updated.number;
    panel();
  }
  function capture() {
    view = 'capture';
    editN = 0;
    nav();
    $('main').innerHTML =
      intro(
        '收藏原句',
        '在任意网页划选英文，或直接在这里添加。',
        btn('paste', '粘贴原句', 'outline', '', 'paste'),
      ) + '<div class="sheet panel" id="panel" style="max-width:660px;margin:auto"></div>';
    panel();
  }
  function sortedRows() {
    return [...raw].sort(
      (a, b) =>
        Number(!!picked(b.number).length) - Number(!!picked(a.number).length) ||
        b.updated - a.updated ||
        a.number - b.number,
    );
  }
  function clip() {
    modal(
      '收藏原句',
      '<p class="hint spaced">匹配已有的句型和词块。也可以自己划选固定词，用 … 留出可替换的部分。</p><textarea rows="4" id="pasteText" maxlength="1200" placeholder="Paste an English sentence…"></textarea><p id="error" class="err"></p><div class="btnrow">' +
        btn('close', '取消', 'outline') +
        btn('accept', '选择想练的部分', 'primary', '', 'arrow') +
        '</div>',
    );
    $('pasteText').focus();
  }
  async function queue(id) {
    const r = get(+id.split('.')[0]);
    await commit({
      type: 'queue',
      text: r.expression,
      version: r.version,
      source: r.source,
      id: id.split('.')[1],
      on: !state.queue.includes(id),
    });
    if ($('dialog').open) detail(r.number);
    else if (view === 'train') training();
    else panel();
  }
  async function logResult(result) {
    const { target: t, ex, listening } = session,
      r = get(+t.id.split('.')[0]);
    const rating = {
      scene: listening ? '原句盲听' : ex.topic,
      listening:
        { 首遍听懂: 'independent', 重听后懂: 'prompted', 还没听懂: 'missed' }[result.hear] || 'untested',
      meaning: { 已达意: 'clear', 部分达意: 'partial', 还没说清: 'missed' }[result.meaning] || 'untested',
      speaking:
        { 独立完整使用: 'independent', 提示后完整使用: 'prompted', 部分使用: 'prompted' }[result.use] ||
        'untested',
      use:
        { 独立完整使用: 'full', 提示后完整使用: 'full', 部分使用: 'partial', 未使用: 'none' }[result.use] ||
        'untested',
      intentRecognition: result.recognition || 'untested',
      transfer: result.transfer === '独立使用' ? 'independent' : 'untested',
    };
    await commit({ type: 'rate', text: r.expression, source: r.source, id: t.id.split('.')[1], rating });
    const row = state.history[t.id][0];
    $('main').innerHTML =
      '<div class="sheet coach"><div class="saved"><span class="ok">' +
      ic('check', 32) +
      '</span><h2>本次练习已记录</h2><p class="hint">' +
      h(row.topic) +
      ' · 本机自评</p></div><div class="targetBox"><p class="eng" style="margin-bottom:8px">' +
      h(t.pattern) +
      '</p>' +
      stats(t) +
      '</div><p class="hint">上方显示各项最近一次自评，横线代表未测。' +
      (row.transfer ? '已记录这次跨天表现。' : '下次换个话题，再看看能不能自然想起。') +
      '</p><div class="divider"></div><div class="btnrow">' +
      btn('nav', '查看正在练', 'outline', 'train') +
      (listening
        ? btn('output', '试着说出来', 'primary')
        : t.practice.length > 1
          ? btn('another', '换个场景', 'primary', '', 'swap')
          : btn('library', '回表达库', 'primary')) +
      '</div></div>';
    window.scrollTo(0, 0);
  }
  function spans(s, p) {
    let i = 0,
      res = [];
    const lower = (x) => x.toLowerCase().replaceAll('’', "'");
    for (let b of p.split('…')) {
      b = b.trim();
      if (!b) continue;
      let j = lower(s).indexOf(lower(b), i);
      if (j < 0) return [];
      i = j + b.length;
      res.push([j, i]);
    }
    return res;
  }
  function paint(s, ts) {
    const marks = Array(s.length).fill(0);
    for (let t of ts)
      for (let [a, b] of spans(s, t.pattern))
        for (let i = a; i < b; i++) marks[i] |= kind(t) === 'Pattern' ? 1 : 2;
    let out = '';
    for (let i = 0, j = 0; i < s.length; i = j) {
      j = i + 1;
      while (j < s.length && marks[j] === marks[i]) j++;
      let str = h(s.slice(i, j));
      out += marks[i] ? '<mark class="' + ['', '', 'chunk', 'both'][marks[i]] + '">' + str + '</mark>' : str;
    }
    return out;
  }
  function notify(text, action = '', k = '', label = '') {
    clearTimeout(tipTimer);
    $('notice').innerHTML = h(text) + (action ? btn(action, label, '', k) : '');
    tipTimer = setTimeout(() => ($('notice').innerHTML = ''), 3500);
  }
  function modal(name, body) {
    let d = $('dialog');
    d.innerHTML =
      '<div class="dialogBody"><div class="between"><h2>' +
      name +
      '</h2>' +
      btn('close', '', 'ico', '', 'close', '关闭') +
      '</div>' +
      body +
      '</div>';
    if (!d.open) d.showModal();
  }
  function stop() {
    if (speaking) {
      speaking = null;
      speechSynthesis.cancel();
    }
  }
  function read(s) {
    if (!window.speechSynthesis) return notify('此浏览器不支持朗读，可改用情境练习。');
    stop();
    let v = speechSynthesis.getVoices().find((v) => v.localService && /^en[-_]US$/i.test(v.lang));
    if (!v) {
      if ($('dialog').open) {
        let hint = $('voiceAlert');
        if (!hint) {
          hint = document.createElement('p');
          hint.id = 'voiceAlert';
          hint.className = 'err';
          $('dialog').querySelector('.quote')?.after(hint);
        }
        hint.innerText = '当前浏览器未检测到本地美式英语语音。';
        return;
      }
      return notify('未检测到本机美式英语语音。可在系统中添加后再试。');
    }
    let a = (speaking = new SpeechSynthesisUtterance(s));
    a.voice = v;
    a.lang = 'en-US';
    a.rate = 0.92;
    a.onend = () => {
      if (session?.listening && speaking === a) {
        session.heard = true;
        session.plays++;
        if ($('reveal')) $('reveal').disabled = false;
      }
    };
    a.onerror = () => {
      if (speaking === a) notify('朗读未完成。可在浏览器检查本地语音。');
    };
    speechSynthesis.speak(a);
  }
  if (window.speechSynthesis) speechSynthesis.getVoices();
  function nav() {
    clearTimeout(tipTimer);
    $('notice').innerHTML = '';
    $('quickChat').hidden = view === 'play';
    $('quickChat').innerHTML = ic('chat', 16) + '聊一句';
    $('nav').innerHTML = [
      ['capture', '收藏原句', 'bookmark'],
      ['lib', '我的表达', 'lib'],
      ['train', '正在练', 'practice'],
    ]
      .map(([k, v, i]) => btn('nav', v, (view === 'play' ? 'train' : view) === k ? 'active' : '', k, i))
      .join('');
    $('help').innerHTML = ic('info', 19);
  }
  function intro(title, note, action = '') {
    return (
      '<div class="between intro"><div><h1>' + title + '</h1><p>' + note + '</p></div>' + action + '</div>'
    );
  }
  function setup(item, pre = false) {
    draft = structuredClone(item);
    if (!draft.targets.length)
      draft.targets = T.suggest(item.expression, drill).map((t) => ({ ...t, id: item.number + '.' + t.id }));
    draft.pick = picked(item.number).slice();
    if (!draft.pick.length && pre && draft.targets.length) draft.pick = [draft.targets[0].id];
    saved = 0;
  }
  function choices() {
    const ts = draft.targets,
      check = ts.filter((t) => draft.pick.includes(t.id));
    return (
      '<div class="between"><div class="row topline">' +
      logo +
      (editN ? '调整练习目标' : '收藏原句') +
      '</div>' +
      btn('listen', '', 'ico focusBtn', '', 'speak', '朗读原句') +
      '</div><div class="quote" id="quote" lang="en">' +
      paint(draft.expression, check) +
      '</div><div class="row" style="margin-bottom:14px"><label for="topicName">原话题</label><input id="topicName" maxlength="64" class="grow" value="' +
      h(draft.topic) +
      '"></div><div class="between"><h3>你想留下哪部分？</h3>' +
      btn('custom', '自己划选', 'text', '', 'plus') +
      '</div><div class="hint">可多选，每个目标单独练习。</div>' +
      ts
        .map(
          (t) =>
            '<div class="option ' +
            (kind(t) === 'Chunk' ? 'chunk ' : '') +
            (draft.pick.includes(t.id) ? 'on' : '') +
            '" data-opt="' +
            t.id +
            '"><input type="checkbox" aria-label="' +
            h(t.pattern) +
            '" ' +
            (draft.pick.includes(t.id) ? 'checked' : '') +
            '><div class="grow"><div class="row">' +
            tag(t) +
            '<small>' +
            h(t.intent) +
            '</small></div><div class="eng" lang="en">' +
            h(t.pattern) +
            '</div><div class="hint">' +
            h(t.purpose) +
            '</div></div>' +
            btn('custom', '', 'ico', t.id, 'edit', '修改结构或意图') +
            '</div>',
        )
        .join('') +
      (!ts.length
        ? '<div class="targetBox">没有匹配到已有结构。点「自己划选」，把想固定的词点亮。</div>'
        : '') +
      '<div class="divider"></div><div class="btnrow">' +
      (editN ? btn('close', '取消', 'plain') : btn('raw', '只存原句', 'outline')) +
      btn(
        'save',
        editN ? '保存调整' : check.length ? '收藏并选定 ' + check.length + ' 项' : '收藏原句',
        'primary',
        '',
        'check',
      ) +
      '</div><div class="subline">' +
      (get(draft.number)
        ? '原句已在表达库，保存后不会重复收藏。'
        : '收藏后可继续阅读，或立即换个场景试用。') +
      '</div>'
    );
  }
  function savedBox() {
    const r = get(saved),
      ts = chosen(r);
    return (
      '<div class="saved"><span class="ok">' +
      ic('check', 32) +
      '</span><h2>' +
      (ts.length ? '已收藏，选定 ' + ts.length + ' 个目标' : '已保留原句') +
      '</h2><p class="hint">' +
      (ts.length ? '每个目标单独记录。可先练一个，再换场景。' : '以后可以在「我的表达」里补选练习目标。') +
      '</p></div><div class="quote">' +
      paint(r.expression, ts) +
      '</div>' +
      ts
        .map(
          (t) =>
            '<div class="targetBox"><div class="row">' +
            tag(t) +
            '<span class="hint">' +
            h(t.purpose) +
            '</span></div><div class="eng" style="margin:8px 0">' +
            h(t.pattern) +
            '</div><div class="between">' +
            btn('queue', state.queue.includes(t.id) ? '移出正在练' : '加入正在练', 'text', t.id, 'plus') +
            btn('play', '现在试用', 'soft', t.id, 'play') +
            '</div></div>',
        )
        .join('') +
      '<div class="divider"></div><div class="btnrow">' +
      btn('again', '调整选择', 'outline') +
      btn('library', '查看我的表达', 'primary', '', 'arrow') +
      '</div>'
    );
  }
  function panel() {
    if (editN) {
      modal('我的表达 · 第 ' + editN + ' 条', choices());
      return;
    }
    $('panel').innerHTML = saved ? savedBox() : choices();
  }
  function options(list, v) {
    return list.map((s) => '<option ' + (s === v ? 'selected' : '') + '>' + h(s) + '</option>').join('');
  }
  let tokens = [],
    fixed = new Set(),
    ttype = '';
  function custom(id) {
    editTarget = draft.targets.find((t) => t.id === id);
    let t = editTarget;
    tokens = [...draft.expression.matchAll(/[^\s]+/gu)].map((m) => ({
      word: m[0],
      start: m.index,
      end: m.index + m[0].length,
    }));
    fixed = new Set();
    if (t)
      for (let [l, r] of spans(draft.expression, t.pattern))
        tokens.forEach((w, j) => {
          if (w.start < r && w.end > l) fixed.add(j);
        });
    modal(
      '自己划选',
      '<p class="hint" style="margin-top:8px">点亮要保留的词。中间没选的部分会变成 …，也可以直接编辑下方的结构。</p><div class="wordbox" id="words"></div><div class="between">' +
        btn('all', '全选') +
        btn('none', '清除选择') +
        '</div><label for="pattern">保留的结构或词块</label><input id="pattern" placeholder="例如　I got so caught up in … that …" value="' +
        h(t?.pattern || '') +
        '"><div class="row"><div class="grow"><label for="kind">类型</label><select id="kind">' +
        options(['Pattern', 'Chunk'], t ? kind(t) : 'Pattern') +
        '</select></div><div class="grow"><label for="purposeType">表达意图</label><select id="purposeType">' +
        options(intents, t?.intent || '描述状态与习惯') +
        '</select></div></div><label for="purpose">想在什么情况下用？</label><input id="purpose" maxlength="90" placeholder="用自己的话写一句简短提示" value="' +
        h(t?.purpose) +
        '"><p class="err" id="error"></p><div class="btnrow">' +
        btn('backSelect', '返回', 'outline') +
        btn('apply', t ? '保存并选中' : '添加并选中', 'primary') +
        '</div>',
    );
    words(false);
  }
  function words(sync = true) {
    $('words').innerHTML = tokens
      .map((w, j) => btn('word', h(w.word), fixed.has(j) ? 'fixed' : '', j))
      .join('');
    if (!sync) return;
    let p = [],
      last = -1;
    tokens.forEach((w, j) => {
      if (!fixed.has(j)) return;
      if (last >= 0 && j !== last + 1) p.push('…');
      p.push(w.word);
      last = j;
    });
    if (p.length && last < tokens.length - 1) p.push('…');
    $('pattern').value = p.join(' ');
    $('kind').value = p.includes('…') ? 'Pattern' : 'Chunk';
  }
  function apply() {
    const p = $('pattern').value.trim().replaceAll('...', '…'),
      purpose = $('purpose').value.trim(),
      intent = $('purposeType').value,
      type = $('kind').value;
    const invalid = (s) => ($('error').textContent = s);
    if (!spans(draft.expression, p).length) return invalid('固定部分需要按顺序出现在原句里。');
    if (purpose.length > 180) return invalid('提示请控制在 180 个字内');
    if (!purpose) return invalid('写一句你想表达的意思。');
    const old = editTarget;
    if (draft.targets.some((t) => t !== old && norm(t.pattern) === norm(p)))
      return invalid('这条目标已有了，直接勾选即可。');
    let same = old && norm(old.pattern) === norm(p),
      id = same ? old.id : draft.number + '.' + T.uid();
    const updated = { id, pattern: p, purpose, intent, type, practice: same ? old.practice : [] };
    if (old) {
      draft.targets[draft.targets.indexOf(old)] = updated;
      draft.pick = draft.pick.filter((i) => i !== old.id);
    } else draft.targets.push(updated);
    draft.pick.push(id);
    backSelect();
  }
  function backSelect() {
    $('dialog').close();
    panel();
  }
  function stats(t) {
    const log = state.history[t.id] || [];
    let values = [
      ['听辨', 'hear'],
      ['意图', 'recognition'],
      ['达意', 'meaning'],
      ['结构', 'use'],
      ['迁移', 'transfer'],
    ];
    return (
      '<div class="stats">' +
      values
        .map(([lab, k]) => {
          let v = log.find((v) => v[k] && v[k] !== '未测')?.[k];
          return (
            '<span class="' +
            (!v ? '' : /独立|听懂|达意|完整/.test(v) && !/部分|提示/.test(v) ? 'good' : 'retry') +
            '">' +
            lab +
            ' ' +
            h(v || '—') +
            '</span>'
          );
        })
        .join('') +
      '</div>'
    );
  }
  function card(r, t, queued = false, hits) {
    let ts = chosen(r),
      n = r.number,
      targets = t ? [t] : ts.length ? ts : r.targets,
      show =
        hits?.length && (query || intent || mode === 'practice')
          ? hits.find((x) => ts.includes(x)) || hits[0]
          : targets[0],
      star = state.stars[n] ?? !!r.originals?.some((x) => x.status === '标记想练'),
      active = !!t || ts.includes(show);
    return (
      '<section class="sheet card"><div class="between"><span class="label">#' +
      n +
      '　' +
      h(r.topic) +
      '</span><div class="row">' +
      (r.originals?.[0].status === '原库归档' ? badge('原归档', 'gray') : '') +
      (r.originals?.[0].in_window ? badge('原本轮', 'gray') : '') +
      btn('star', star ? '★' : '☆', 'ico ' + (star ? 'star' : ''), n, '', star ? '取消标星' : '标记想练') +
      '</div></div><div class="row subject">' +
      (show ? tag(show) : '') +
      '<small>' +
      (queued
        ? '练习中'
        : active
          ? '已选 ' + ts.length + ' 项'
          : r.targets.length
            ? r.targets.length + ' 项待选'
            : '只存原句') +
      '</small></div><div class="eng">' +
      h(show?.pattern || r.expression) +
      '</div><div class="hint">' +
      h(show?.purpose || '保留原句，稍后补选') +
      '</div>' +
      (show ? '<div class="miniEg">' + paint(r.expression, [show]) + '</div>' : '') +
      (show && active ? stats(show) : '') +
      (!queued && !t && ts.length > 1
        ? ts
            .filter((v) => v !== show)
            .map(
              (v) =>
                '<button class="text" data-a="detail" data-k="' +
                n +
                '" style="justify-content:flex-start;text-align:left;margin-bottom:8px;overflow-wrap:anywhere">+ ' +
                h(v.pattern) +
                '</button>',
            )
            .join('')
        : '') +
      '<div class="bottom between">' +
      (queued
        ? '<div class="row">' +
          btn('queue', '移回表达库', 'text', show.id) +
          btn('hear', '', 'ico', show.id, 'head', '盲听翻卡') +
          '</div>'
        : btn('detail', '原句与目标', 'text', n)) +
      (queued
        ? btn('play', '开始练习', 'primary', show.id, 'play')
        : active
          ? ts.length === 1 || t
            ? btn('play', '现在练', 'soft', show.id, 'play')
            : btn('detail', '选一项练', 'soft', n, 'play')
          : btn('edit', '选择目标', 'soft', n, 'plus')) +
      '</div></section>'
    );
  }
  function resetFilters() {
    query = intent = topic = '';
    page = 0;
    mode = 'all';
  }
  function library(keep = false) {
    view = 'lib';
    nav();
    if (!keep) resetFilters();
    let all = rows();
    $('main').innerHTML =
      intro(
        '我的表达',
        all.length +
          ' 条不同原句 · ' +
          Object.values(state.selected).flat().length +
          ' 个已选目标。原句、意图和练习记录可以一起查看。',
        btn('paste', '新增原句', 'outline', '', 'plus'),
      ) +
      '<div class="filters"><div class="search">' +
      ic('search') +
      '<input id="search" type="search" placeholder="搜索原句、结构、意图或编号" value="' +
      h(query) +
      '"></div><select id="intent" aria-label="按意图筛选"><option value="">全部表达意图</option>' +
      options([...new Set(all.flatMap((e) => e.targets.map((t) => t.intent)))], intent) +
      '</select><select id="topic" aria-label="按原话题筛选"><option value="">全部原话题</option>' +
      options([...new Set(all.map((r) => r.topic))], topic) +
      '</select>' +
      btn('resetFilters', '重置', 'plain') +
      '</div><div class="between spaced"><div class="tabs" id="tabs"></div><small id="found"></small></div><div id="grid" class="collection"></div><div id="pages"></div>';
    listings();
    $('search').oninput = (e) => {
      query = e.target.value;
      page = 0;
      listings();
    };
    $('intent').onchange = (e) => {
      intent = e.target.value;
      page = 0;
      listings();
    };
    $('topic').onchange = (e) => {
      topic = e.target.value;
      page = 0;
      listings();
    };
  }
  function listings() {
    $('tabs').innerHTML = Object.entries({
      all: '全部原句',
      selected: '已选目标',
      pending: '待选',
      star: '标记想练',
      window: '整句本轮',
      practice: '有情境示例',
    })
      .map(([k, v]) => btn('tab', v, mode === k ? 'active' : '', k))
      .join('');
    let q = norm(query),
      matched = [];
    for (let r of sortedRows()) {
      let n = r.number,
        ts = chosen(r),
        candidates = mode === 'selected' ? ts : r.targets;
      if (
        (topic && topic !== r.topic) ||
        (mode === 'pending' && ts.length) ||
        (mode === 'star' && !(state.stars[n] ?? r.originals?.some((x) => x.status === '标记想练'))) ||
        (mode === 'window' && !r.originals?.[0].in_window)
      )
        continue;
      let base = !q || String(n) === q.replace(/^#/, '') || norm(r.expression).includes(q);
      let hits = candidates.filter(
        (t) =>
          (!intent || t.intent === intent) &&
          (base || norm(t.intent + ' ' + t.pattern + ' ' + t.purpose).includes(q)) &&
          (mode !== 'practice' || t.practice.length),
      );
      if (!hits.length && (intent || !base || ['selected', 'practice'].includes(mode))) continue;
      if (mode === 'selected') hits.forEach((t) => matched.push([r, t]));
      else matched.push([r, null, hits]);
    }
    $('found').textContent = matched.length + (mode === 'selected' ? ' 个目标' : ' 条原句');
    let pages = Math.max(1, Math.ceil(matched.length / 12));
    page = Math.min(page, pages - 1);
    $('grid').innerHTML =
      matched
        .slice(page * 12, page * 12 + 12)
        .map(([r, t, hits]) => card(r, t, false, hits))
        .join('') || '<div class="sheet empty">没有匹配项。' + btn('resetFilters', '清除筛选') + '</div>';
    $('pages').innerHTML =
      pages > 1
        ? '<div class="pagination">' +
          (page ? btn('prev', '上一页', 'outline') : '') +
          '<span>' +
          (page + 1) +
          ' / ' +
          pages +
          '</span>' +
          (page + 1 < pages ? btn('next', '下一页', 'outline') : '') +
          '</div>'
        : '';
  }
  function detail(n) {
    const r = get(n),
      ts = chosen(r),
      list = [...ts, ...r.targets.filter((t) => !ts.includes(t))];
    modal(
      '第 ' + n + ' 条 · ' + h(r.topic),
      '<div class="quote">' +
        paint(r.expression, ts) +
        '</div><div class="between"><h3>我的目标 · ' +
        ts.length +
        '</h3>' +
        btn('edit', '调整选择', 'text', n, 'edit') +
        '</div>' +
        list
          .map((t) => {
            const picked = ts.includes(t),
              log = state.history[t.id] || [];
            return (
              '<div class="targetBox"><div class="row">' +
              tag(t) +
              '<small>' +
              h(t.intent) +
              ' · ' +
              (picked ? '已选' : '候选') +
              '</small></div><p class="eng" style="margin:8px 0 3px">' +
              h(t.pattern) +
              '</p><p class="hint">' +
              h(t.purpose) +
              '</p>' +
              (picked
                ? '<div style="margin:10px 0">' +
                  stats(t) +
                  '</div><div class="actions">' +
                  btn('queue', state.queue.includes(t.id) ? '移出正在练' : '加入正在练', 'text', t.id) +
                  btn('hear', '盲听', 'outline', t.id, 'head') +
                  btn('play', '情境练习', 'primary', t.id, 'play') +
                  '</div>'
                : btn('edit', '选为目标', 'text', n)) +
              (log.length
                ? '<details class="knotes"><summary>练习记录 · ' +
                  log.length +
                  ' 次</summary>' +
                  log
                    .map(
                      (l) =>
                        '<p>' +
                        h(l.date) +
                        '　' +
                        h(l.topic) +
                        '<br>' +
                        h(
                          [l.hear, l.meaning, l.use, l.transfer].filter((s) => s && s !== '未测').join(' · '),
                        ) +
                        '</p>',
                    )
                    .join('') +
                  '</details>'
                : '') +
              '</div>'
            );
          })
          .join('') +
        '<p class="hint">— 表示未测。星标仍跟随原句，练习记录跟随单个目标。</p>',
    );
  }
  function training() {
    view = 'train';
    nav();
    const list = state.queue.map(findTarget).filter(Boolean);
    $('main').innerHTML =
      intro(
        '正在练 · ' + list.length + ' / 10',
        '每次只练一个目标。先开口，再看参考表达。',
        btn('pickQueue', '挑选目标', 'outline', '', 'plus'),
      ) +
      '<div class="sheet topnote between"><div><h3>从一次真实的接话开始</h3><small>整句队列保留在原表达库。这里按你确认的目标单独排练。</small></div>' +
      (list.length
        ? '<div class="actions">' +
          btn('hear', '盲听翻卡', 'outline', list[0].id, 'head') +
          btn('play', '来一轮', 'primary', list[0].id, 'chat') +
          '</div>'
        : '') +
      '</div><div class="collection">' +
      (list.map((t) => card(get(t.id.split('.')[0]), t, true)).join('') ||
        '<div class="sheet empty">还没选目标。' + btn('pickQueue', '去表达库挑选') + '</div>') +
      '</div><div class="sheet topnote"><h3>最近的练习</h3><p class="hint">按你自己的判断记录。说清意思、用出目标和隔天迁移分别统计。</p><div id="recents"></div></div>';
    let history = Object.entries(state.history)
      .flatMap(([id, log]) => log.map((l) => ({ ...l, id })))
      .sort((a, b) => b.at - a.at);
    $('recents').innerHTML =
      history
        .slice(0, 10)
        .map(
          (l) =>
            '<div class="targetBox"><div class="between"><span class="label">' +
            h(l.date) +
            ' · ' +
            h(l.topic) +
            '</span><small>' +
            h(l.hear ? '听力识别' : '主动输出') +
            '</small></div><p><b>' +
            h(l.pattern) +
            '</b></p><p class="hint">' +
            h([l.hear, l.meaning, l.use, l.transfer].filter((s) => s && s !== '未测').join(' · ')) +
            '</p></div>',
        )
        .join('') || '<p class="muted" style="padding:16px 0">还没有记录，试完一轮再回来看看。</p>';
  }
  function launch(id, listening = false, index, back = false) {
    stop();
    if ($('dialog').open) $('dialog').close();
    if (!back) origin = view;
    const target = findTarget(id),
      r = get(id.split('.')[0]),
      all = target.practice,
      history = state.history[id] || [];
    if (index == null) index = history.filter((x) => !x.hear).length % Math.max(all.length, 1);
    let ex = all[index] || {
      topic: '自主情境',
      prompt: '你想「' + target.purpose + '」。想一件最近遇到的事，用英语说出来。',
      example: r.expression,
    };
    session = {
      target,
      r,
      index,
      ex,
      line: ex.line || '',
      listening,
      heard: false,
      hint: !!(back && session?.target?.id === id && (session.hint || session.heard || session.revealed)),
      answer: '',
      revealed: false,
      plays: 0,
    };
    view = 'play';
    nav();
    play();
  }
  function dateKey() {
    return new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Shanghai' });
  }
  function play() {
    const { target: t, r, index, ex, line, listening, answer, hint, revealed } = session,
      all = t.practice,
      n = all.length;
    const header =
      '<div class="between">' +
      btn('exit', '退出练习', 'plain', '', 'back') +
      '<span class="label">本机练习　·　' +
      (listening ? '盲听翻卡' : n ? '情境 ' + (index + 1) + ' / ' + n : '自由表达') +
      '</span></div><div class="divider"></div>';
    let body = '';
    if (listening) {
      body =
        '<div class="saved"><h2>先听，再翻卡</h2><p class="hint">听到后，想想对方在表达什么。</p>' +
        btn('sound', '', 'eyes primary', '', 'speak', '播放美式英语') +
        '<p class="hint">点击播放或重听 · 本机美式合成语音</p></div><div class="divider"></div>';
      if (!revealed)
        body +=
          '<div class="btnrow">' +
          btn('output', '改练输出', 'outline') +
          '<button id="reveal" class="primary" data-a="reveal" ' +
          (session.heard ? '' : 'disabled') +
          '>翻卡</button></div><p class="subline">播放完才可翻卡。若设备没有本地美式语音，可直接练输出。</p>';
      else
        body +=
          '<h3>' +
          h(t.purpose) +
          '</h3><div class="quote">' +
          paint(r.expression, [t]) +
          '</div><div class="actions">' +
          (session.plays > 1 ? ['重听后懂', '还没听懂'] : ['首遍听懂', '还没听懂'])
            .map((v, i) => btn('rateHear', v, i ? 'outline' : 'primary', v))
            .join('') +
          '</div>';
    } else {
      body +=
        '<div class="between"><div class="row">' +
        logo +
        '<strong>情境对话</strong></div>' +
        badge(ex.topic) +
        '</div><div class="speech"><p lang="' +
        (line ? 'en' : 'zh') +
        '">' +
        h(line || ex.prompt) +
        '</p>' +
        (line
          ? '<div style="margin-top:10px">' + btn('sayPrompt', '听对方说', 'text', '', 'speak') + '</div>'
          : '') +
        '</div>';
      if (!revealed)
        body +=
          '<div class="between"><b>轮到你了</b>' +
          (!hint ? btn('hint', '给我一点提示', 'text') : '') +
          '</div>' +
          (hint
            ? '<p class="tooltext hint">' +
              h(line ? ex.prompt : t.purpose) +
              '<br>试着从 ' +
              h(t.pattern.split(' ').slice(0, 2).join(' ')) +
              ' … 开始。</p>'
            : '') +
          '<textarea rows="3" id="response" placeholder="直接开口，或在这里写下你的回答…">' +
          h(answer) +
          '</textarea><div class="btnrow spaced">' +
          (n > 1 ? btn('another', '换个场景', 'outline', '', 'swap') : '') +
          btn('reveal', '说完了，看参考', 'primary', '', 'arrow') +
          '</div><p class="subline">对话为预设情境。不会录音，也不会上传或保存输入的回答。</p>';
      else {
        const prior = state.history[t.id] || [],
          delayed =
            prior.some(
              (l) =>
                l.use &&
                !l.hear &&
                l.date < dateKey() &&
                l.topic !== ex.topic &&
                l.use !== '未测' &&
                l.use !== '未使用',
            ) && n > 1;
        body +=
          (answer ? '<div class="sample"><small>我的回答</small><p>' + h(answer) + '</p></div>' : '') +
          '<div class="sample"><div class="between"><b>' +
          (n ? '一种参考说法' : '原收藏 · 供对照') +
          '</b>' +
          btn('sayRef', '', 'ico', '', 'speak', '朗读参考') +
          '</div><p style="font-size:18px;margin:6px 0">' +
          paint(ex.example, [t]) +
          '</p><div class="row">' +
          tag(t) +
          '<b style="overflow-wrap:anywhere">' +
          h(t.pattern) +
          '</b></div></div><h3>这次你做到了哪一步？</h3><p class="hint">换一种说法也能达意。用到词块但没说出完整句型，可选「部分使用」。</p><div class="scoreline"><label for="recognition">意识到使用机会</label><select id="recognition"><option value="untested">未测</option><option value="independent">自主识别</option><option value="prompted">提示后识别</option><option value="missed">没认出</option></select></div><div class="scoreline"><label for="meaning">意思说清了吗</label><select id="meaning">' +
          options(['未测', '已达意', '部分达意', '还没说清']) +
          '</select></div><div class="scoreline"><label for="use">目标结构</label><select id="use">' +
          options(['未测', ...(hint ? [] : ['独立完整使用']), '提示后完整使用', '部分使用', '未使用']) +
          '</select></div><p class="hint">' +
          (delayed
            ? '与之前的练习跨天且换了场景，可自评独立迁移。'
            : '同日换场景只算当场练习。隔天换情境后，再检验独立迁移。') +
          '</p><div class="btnrow spaced">' +
          btn('exit', '不记录', 'plain') +
          btn('rate', '记下这次练习', 'primary', '', 'check') +
          '</div>' +
          (n > 1 ? btn('another', '不记录，换个场景', 'text', '', 'swap') : '');
        session.delayed = delayed;
      }
    }
    $('main').innerHTML = '<div class="sheet coach">' + header + body + '</div>';
    if ($('response')) $('response').oninput = (e) => (session.answer = e.target.value);
  }
  function go(v) {
    stop();
    if ($('dialog').open) $('dialog').close();
    editN = 0;
    session = null;
    selection = '';
    if (v === 'capture') {
      if (view === 'play') library();
      clip();
      return;
    }
    if (v === 'lib') library();
    if (v === 'train') training();
    window.scrollTo(0, 0);
  }
  $('dialog').addEventListener('cancel', (e) => {
    if ($('words')) {
      e.preventDefault();
      backSelect();
    } else editN = 0;
  });
  $('directTalk').addEventListener('click', (ev) => {
    ev.preventDefault();
    $('quickChat').click();
  });
  document.addEventListener('click', async (ev) => {
    const b = ev.target.closest('[data-a]'),
      opt = ev.target.closest('[data-opt]');
    if (!b && opt) {
      let id = opt.dataset.opt;
      draft.pick = draft.pick.includes(id) ? draft.pick.filter((x) => x !== id) : [...draft.pick, id];
      opt.classList.toggle('on', draft.pick.includes(id));
      opt.querySelector('input').checked = draft.pick.includes(id);
      $('quote').innerHTML = paint(
        draft.expression,
        draft.targets.filter((t) => draft.pick.includes(t.id)),
      );
      if (!editN)
        document.querySelector('[data-a=save]').innerHTML =
          ic('check') + (draft.pick.length ? '收藏并选定 ' + draft.pick.length + ' 项' : '收藏原句');
      return;
    }
    if (!b) return;
    const { a, k } = b.dataset;
    if ($('topicName') && draft) draft.topic = $('topicName').value.trim() || '自选原句';
    try {
      switch (a) {
        case 'quickChat': {
          const opts = [...new Set([...state.queue, ...Object.values(state.selected).flat()])]
            .map(findTarget)
            .filter((t) => t && !get(t.id.split('.')[0]).originals.every((o) => o.status === '原库归档'));
          if (!opts.length) {
            notify('请先选择一个想练的目标。', 'examples', '', '去选择');
            break;
          }
          const pool = opts.flatMap((t) =>
            t.practice.length
              ? t.practice.map((ex, i) => ({ t, i, ex }))
              : [{ t, i: 0, ex: { topic: '自主情境' } }],
          );
          if (!pool.length) {
            launch(
              opts.sort(
                (a, b) => (state.history[a.id]?.[0]?.at || 0) - (state.history[b.id]?.[0]?.at || 0),
              )[0].id,
            );
            break;
          }
          const latest = ({ t, ex }) => state.history[t.id]?.find((l) => l.topic === ex.topic)?.at || 0;
          const best = pool.sort(
              (a, b) => latest(a) - latest(b) || Number(b.t.queued) - Number(a.t.queued),
            )[0],
            ties = pool.filter((x) => latest(x) === latest(best) && !!x.t.queued === !!best.t.queued),
            chosenEx = ties[Math.floor(Math.random() * ties.length)];
          launch(chosenEx.t.id, false, chosenEx.i);
          window.scrollTo(0, 0);
          break;
        }
        case 'examples':
          resetFilters();
          mode = raw.some((r) => r.targets.some((t) => t.practice.length)) ? 'practice' : 'all';
          library(true);
          break;
        case 'nav':
          go(k);
          break;
        case 'help':
          modal(
            '句型与词块',
            '<p class="spaced">按表达意图查找。每句可选多个目标。星标保留在原句，只有主动选定的目标才会给教练用于练习。</p><p class="hint">网页使用已有情境和自主造句，按你的自评记录。需要自然对话时，在 ChatGPT 里说“用 SayRight 聊一句”。新数据会沿用原访问口令同步。离线时先保存在本机。</p><div class="btnrow">' +
              btn('close', '知道了', 'primary') +
              '</div>',
          );
          break;
        case 'close':
          editN = 0;
          $('dialog').close();
          break;
        case 'paste':
          clip();
          break;
        case 'accept': {
          let s = $('pasteText').value.trim();
          if (s.length < 2) {
            $('error').textContent = '请粘贴至少两个字符。';
            break;
          }
          $('dialog').close();
          fromText(s);
          capture();
          window.scrollTo(0, 0);
          break;
        }
        case 'listen':
          read(draft.expression);
          break;
        case 'custom':
          custom(k);
          break;
        case 'word':
          if (fixed.has(+k)) fixed.delete(+k);
          else fixed.add(+k);
          words();
          break;
        case 'all':
          fixed = new Set(tokens.map((_, i) => i));
          words();
          break;
        case 'none':
          fixed.clear();
          words();
          break;
        case 'apply':
          apply();
          break;
        case 'backSelect':
          backSelect();
          break;
        case 'save':
        case 'raw':
          await saveDraft(a === 'raw');
          break;
        case 'again':
          setup(get(saved));
          panel();
          break;
        case 'library':
          go('lib');
          break;
        case 'edit':
          editN = +k;
          setup(get(k));
          panel();
          break;
        case 'detail':
          detail(+k);
          break;
        case 'resetFilters':
          library();
          break;
        case 'star':
          await commit({ type: 'star', source: get(k).source, text: get(k).expression, on: !state.stars[k] });
          view === 'train' ? training() : listings();
          break;
        case 'tab':
          mode = k;
          page = 0;
          listings();
          break;
        case 'prev':
        case 'next':
          page += a === 'next' ? 1 : -1;
          listings();
          window.scrollTo(0, 0);
          break;
        case 'pickQueue':
          resetFilters();
          mode = Object.values(state.selected).flat().length ? 'selected' : 'all';
          library(true);
          break;
        case 'queue':
          await queue(k);
          break;
        case 'hear':
        case 'play':
          launch(k, a === 'hear');
          window.scrollTo(0, 0);
          break;
        case 'exit':
          stop();
          if (origin === 'capture') {
            capture();
          } else if (origin === 'lib') library(true);
          else training();
          window.scrollTo(0, 0);
          break;
        case 'sound':
          read(session.r.expression);
          break;
        case 'sayPrompt':
          read(session.line);
          break;
        case 'sayRef':
          read(session.ex.example);
          break;
        case 'hint':
          session.hint = true;
          play();
          break;
        case 'output':
          launch(session.target.id, false, undefined, true);
          break;
        case 'another':
          launch(session.target.id, false, (session.index + 1) % session.target.practice.length, true);
          window.scrollTo(0, 0);
          break;
        case 'reveal':
          stop();
          session.revealed = true;
          play();
          break;
        case 'rateHear':
          await logResult({ hear: k });
          break;
        case 'rate': {
          let meaning = $('meaning').value,
            use = $('use').value;
          if (meaning === '未测' && use === '未测' && $('recognition').value === 'untested')
            return notify('请至少评一项，或选择不记录。');
          let transfer =
            session.delayed && use !== '未测' && meaning !== '未测'
              ? use === '独立完整使用' && meaning === '已达意'
                ? '独立使用'
                : '待再试'
              : null;
          await logResult({ meaning, use, transfer, recognition: $('recognition').value });
          break;
        }
      }
    } catch (error) {
      const el = $('dialog').open ? document.querySelector('.dialogBody') : null;
      if (el) {
        let err = document.createElement('p');
        err.className = 'err';
        err.textContent = error.message;
        el.append(err);
      } else notify(error.message);
    }
  });
  boot().catch(() => {
    $('main').innerHTML = '<p class="sheet empty">暂时无法读取。请检查浏览器存储和访问口令，再刷新页面。</p>';
  });
})();
