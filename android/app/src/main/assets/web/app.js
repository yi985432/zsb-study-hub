/* ═══════════════════════════════════════════════════════════════
   回炉 Huilu · 应用逻辑（v1.0.0）
   题库来自 bank.js；本地刷题：FSRS-6 排期、顺序/乱序、任务包、
   考前最小包 PDF、可选 AI 辅助。数据仅存本机。
   ═══════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  const STORE = window.HuiluStore;
  const ENGINE = window.HuiluEngine;
  const APP_VERSION = '1.0.0';
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  /* ───────────── 内置题库（bank.js；当前第一章 253 + 第二章 207 + 第三章 358 + 第四章 374 + 第五章 543 + 第六章 663 + 第七章 710 + 第八章 627 + 第九章 708 + 第十章 862 = 5305） ───────────── */
  const SUBJECTS = {
    mech: { name: '机械工程基础', short: '机械' },
    pol: { name: '政治', short: '政治' }
  };

  const TYPE_META = {
    fill: { label: '挖空', glyph: '挖', cls: 'g-fill', hint: '填出横线处的词' },
    choice: { label: '选择', glyph: '选', cls: 'g-choice', hint: '选出正确答案' },
    judge: { label: '判断', glyph: '判', cls: 'g-judge', hint: '判断正误' },
    short: { label: '简答默写', glyph: '答', cls: 'g-short', hint: '先默写，再自评' },
    image: { label: '图片遮挡', glyph: '图', cls: 'g-image', hint: '揭开遮挡再对照' },
    formula: { label: '公式与计算', glyph: '式', cls: 'g-formula', hint: '写公式、代入、带单位' }
  };

  const ROUND_META = {
    recognize: { num: 1, short: '识别', full: '第 1 轮 · 识别' },
    recall: { num: 2, short: '回忆', full: '第 2 轮 · 回忆' },
    apply: { num: 3, short: '应用', full: '第 3 轮 · 应用' }
  };

  const RATINGS = [
    { id: 'again', label: '重来', en: 'Again' },
    { id: 'hard', label: '困难', en: 'Hard' },
    { id: 'good', label: '记得', en: 'Good' },
    { id: 'easy', label: '轻松', en: 'Easy' }
  ];

  const WRONG_REASONS = ['概念不清', '记混', '看错题', '算错', '蒙的'];

  /* 当前题库：默认取 window.HuiluBank（内置 bank.js），可在运行时按科目替换为导入的 JSON 题库 */
  const BUILTIN_BANK = (window.HuiluBank && Array.isArray(window.HuiluBank.cards)) ? window.HuiluBank : { name: '内置题库', version: '', cards: [] };
  let BANK = BUILTIN_BANK;
  let DEMO_CARDS = BANK.cards;
  let CARD_MAP = new Map(DEMO_CARDS.map((c) => [c.id, c]));
  let _poolBankRef = DEMO_CARDS;
  let _poolBankLen = DEMO_CARDS.length;

  function ensureCardPoolFresh() {
    if (_poolBankRef !== DEMO_CARDS || _poolBankLen !== DEMO_CARDS.length) {
      CARD_MAP = new Map(DEMO_CARDS.map((c) => [c.id, c]));
      _poolBankRef = DEMO_CARDS;
      _poolBankLen = DEMO_CARDS.length;
    }
    return CARD_MAP;
  }

  /* ───────────── 分科题库切换（导入多个 JSON 题库，按科目选择；内置题库为默认） ───────────── */
  const BANK_CHUNK_SIZE = 120;
  const BANK_ROUND_BY_TYPE = { choice: 'recognize', judge: 'recognize', fill: 'recall', short: 'recall', image: 'apply', formula: 'apply' };
  const BANK_VALID_SUBJECTS = ['mech', 'pol'];

  // bankSource: { mech: 'builtin' | <导入题库 id>, pol: 'builtin' | <导入题库 id> }；builtin 为默认题库
  function normalizeBankSelection(src) {
    const s = (src && typeof src === 'object') ? src : {};
    const pick = (v) => (typeof v === 'string' && v && v !== 'custom') ? v : 'builtin';
    return { mech: pick(s.mech), pol: pick(s.pol) };
  }
  function customBankIndexKey(subject) { return `customBanks:v1:${subject}:index`; }
  function customBankChunkKey(subject, bankId, idx) { return `customBank:v1:${subject}:${bankId}:c${idx}`; }

  async function readCustomBankIndex(subject) {
    const raw = await STORE.get(customBankIndexKey(subject), null);
    if (!Array.isArray(raw)) return [];
    const out = [];
    const seen = new Set();
    raw.forEach((e) => {
      if (!e || typeof e !== 'object') return;
      const id = typeof e.id === 'string' ? e.id : '';
      const chunks = Number(e.chunks) || 0;
      if (!id || seen.has(id) || chunks < 1) return;
      seen.add(id);
      out.push(Object.assign({}, e, { id, subject, chunks, count: Number(e.count) || 0 }));
    });
    return out;
  }

  async function readCustomBankCards(subject, entry) {
    if (!entry || !entry.id) return null;
    const out = [];
    const chunks = Number(entry.chunks) || 0;
    for (let i = 0; i < chunks; i++) {
      const chunk = await STORE.get(customBankChunkKey(subject, entry.id, i), null);
      if (!Array.isArray(chunk)) return null;
      for (const c of chunk) {
        if (!c || typeof c !== 'object' || !c.id) return null;
        out.push(Object.assign({}, c, { subject }));
      }
    }
    if (!out.length) return null;
    if (entry.count && out.length !== Number(entry.count)) return null;
    return out;
  }

  // 保存为一份新的导入题库并加入该科目列表（不覆盖之前导入的题库，也不改内置题库）
  async function writeCustomBank(subject, metaInfo, cards) {
    const bankId = 'b' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    const chunkCount = Math.ceil(cards.length / BANK_CHUNK_SIZE);
    for (let i = 0; i < chunkCount; i++) {
      const ok = await STORE.set(customBankChunkKey(subject, bankId, i), cards.slice(i * BANK_CHUNK_SIZE, (i + 1) * BANK_CHUNK_SIZE));
      if (!ok) {
        for (let j = 0; j <= i; j++) await STORE.del(customBankChunkKey(subject, bankId, j));
        return { ok: false, error: '写入本机存储失败（可能是存储空间不足）。请清理空间后重试。' };
      }
    }
    const entry = {
      id: bankId,
      subject,
      name: metaInfo.name || '导入题库',
      version: metaInfo.version || '',
      description: metaInfo.description || '',
      fileName: metaInfo.fileName || '',
      count: cards.length,
      chunks: chunkCount,
      importedAt: Date.now()
    };
    const index = await readCustomBankIndex(subject);
    index.push(entry);
    const okIndex = await STORE.set(customBankIndexKey(subject), index);
    if (!okIndex) {
      for (let j = 0; j < chunkCount; j++) await STORE.del(customBankChunkKey(subject, bankId, j));
      return { ok: false, error: '写入题库列表失败，请重试。' };
    }
    return { ok: true, entry };
  }

  async function deleteCustomBank(subject, bankId) {
    const index = await readCustomBankIndex(subject);
    const entry = index.find((e) => e.id === bankId);
    if (entry) {
      const chunks = Number(entry.chunks) || 0;
      for (let i = 0; i < chunks; i++) await STORE.del(customBankChunkKey(subject, bankId, i));
    }
    const next = index.filter((e) => e.id !== bankId);
    await STORE.set(customBankIndexKey(subject), next);
    return next;
  }

  function makeSubBank(id, name, short, list) {
    const chapters = [];
    list.forEach((c) => {
      let ch = chapters.find((x) => x.name === c.chapter);
      if (!ch) { ch = { name: c.chapter, sections: [], count: 0 }; chapters.push(ch); }
      ch.count += 1;
      const sec = c.section || '未分小节';
      if (!ch.sections.includes(sec)) ch.sections.push(sec);
    });
    return {
      id, name, short, cards: list, chapters,
      stats: { cards: list.length, chapters: chapters.length, sections: chapters.reduce((n, ch) => n + ch.sections.length, 0) }
    };
  }

  function composeActiveBank(mechCards, polCards) {
    const banks = {
      mech: makeSubBank('mech', '机械工程基础', '机械', mechCards),
      pol: makeSubBank('pol', '政治', '政治', polCards)
    };
    const cards = mechCards.concat(polCards);
    const sel = normalizeBankSelection(settings.bankSource);
    const mm = sel.mech !== 'builtin' && state.activeBankMeta.mech ? state.activeBankMeta.mech : null;
    const pm = sel.pol !== 'builtin' && state.activeBankMeta.pol ? state.activeBankMeta.pol : null;
    const versions = [];
    [mm ? mm.version : BUILTIN_BANK.version, pm ? pm.version : BUILTIN_BANK.version].forEach((v) => { if (v && !versions.includes(v)) versions.push(v); });
    return {
      schema: 'huilu.bank.v1',
      name: '回炉 · 当前题库',
      version: versions.join(' / ') || 'custom',
      description: `机械 ${mechCards.length} 张（${mm ? '导入题库' : '内置'}） + 政治 ${polCards.length} 张（${pm ? '导入题库' : '内置'}），共 ${cards.length} 张。`,
      cards,
      banks,
      getBank(id) { return banks[id] || null; }
    };
  }

  function applyActiveBank(nextBank) {
    BANK = nextBank || BUILTIN_BANK;
    DEMO_CARDS = BANK.cards || [];
    _poolBankRef = null;
    _poolBankLen = -1;
    ensureCardPoolFresh();
    window.HuiluActiveBank = BANK;
  }

  async function initActiveBank() {
    const sel = normalizeBankSelection(settings.bankSource);
    let mechCards = BUILTIN_BANK.cards.filter((c) => c.subject === 'mech');
    let polCards = BUILTIN_BANK.cards.filter((c) => c.subject === 'pol');
    const indexAll = { mech: [], pol: [] };
    const activeMeta = { mech: null, pol: null };
    let fallback = false;
    for (const sub of BANK_VALID_SUBJECTS) {
      const index = await readCustomBankIndex(sub);
      indexAll[sub] = index;
      const pickId = sel[sub];
      if (pickId !== 'builtin') {
        const entry = index.find((e) => e.id === pickId);
        const loaded = entry ? await readCustomBankCards(sub, entry) : null;
        if (loaded && loaded.length) {
          if (sub === 'mech') mechCards = loaded; else polCards = loaded;
          activeMeta[sub] = entry;
        } else {
          sel[sub] = 'builtin';
          fallback = true;
        }
      }
    }
    settings.bankSource = sel;
    state.customBankIndex = indexAll;
    state.activeBankMeta = activeMeta;
    const anyCustom = sel.mech !== 'builtin' || sel.pol !== 'builtin';
    applyActiveBank(anyCustom ? composeActiveBank(mechCards, polCards) : BUILTIN_BANK);
    return fallback;
  }

  // 返回某科当前生效题库的信息（source: builtin/custom, id, name, version, count, fileName）
  function bankInfoFor(subject) {
    const sub = subject === 'pol' ? 'pol' : 'mech';
    const sel = normalizeBankSelection(settings.bankSource);
    const index = (state.customBankIndex && state.customBankIndex[sub]) || [];
    if (sel[sub] !== 'builtin') {
      const entry = index.find((e) => e.id === sel[sub]);
      if (entry && state.activeBankMeta && state.activeBankMeta[sub]) {
        return { source: 'custom', id: entry.id, name: entry.name || entry.fileName || '导入题库', version: entry.version || '', count: Number(entry.count) || 0, fileName: entry.fileName || '' };
      }
    }
    const cards = BUILTIN_BANK.cards.filter((c) => c.subject === sub);
    return { source: 'builtin', id: 'builtin', name: BUILTIN_BANK.name || '内置题库', version: BUILTIN_BANK.version || '', count: cards.length, fileName: '' };
  }

  // 校验并规范化导入的题库 JSON（单科）。返回 { ok:true, subject, cards, meta } 或 { ok:false, error }
  function prepareBankImport(subject, rawText, fileName) {
    if (subject !== 'mech' && subject !== 'pol') return { ok: false, error: '未知科目，无法导入。' };
    let parsed;
    try {
      parsed = JSON.parse(String(rawText == null ? '' : rawText).replace(/^\uFEFF/, ''));
    } catch (err) {
      return { ok: false, error: '不是合法的 JSON 文件：' + (err && err.message ? err.message : '解析失败') };
    }
    const isObj = parsed && typeof parsed === 'object' && !Array.isArray(parsed);
    const srcCards = Array.isArray(parsed) ? parsed : (isObj && Array.isArray(parsed.cards) ? parsed.cards : null);
    if (!srcCards) return { ok: false, error: 'JSON 顶层必须是 { "schema": "huilu.bank.v1", "cards": [ ... ] }，或直接是卡片数组。' };
    if (!srcCards.length) return { ok: false, error: '题库是空的：cards 数组里没有题目。' };
    if (srcCards.length > 50000) return { ok: false, error: '题目数量超过 50000 张上限。' };
    const subjName = SUBJECTS[subject].name;
    const otherSub = subject === 'mech' ? 'pol' : 'mech';
    const otherName = SUBJECTS[otherSub].name;
    const topSub = isObj ? parsed.subject : '';
    const present = new Set();
    srcCards.forEach((c) => { if (c && typeof c === 'object' && (c.subject === 'mech' || c.subject === 'pol')) present.add(c.subject); });
    if (present.size && Array.from(present).some((s) => s !== subject)) {
      if (!present.has(subject)) {
        return { ok: false, error: `这是一份「${SUBJECTS[Array.from(present)[0]].name}」题库；分科目切换需要到对应的「${SUBJECTS[Array.from(present)[0]].name}」那一行导入。` };
      }
      return { ok: false, error: '文件里同时包含机械和政治两科题目；分科目切换需要单科题库 JSON，请按科目拆成两份后分别导入。' };
    }
    if ((topSub === 'mech' || topSub === 'pol') && topSub !== subject) {
      return { ok: false, error: `该文件顶层 subject="${topSub}"，与当前要导入的「${subjName}」不一致。` };
    }

    const errs = [];
    const addErr = (msg) => { if (errs.length < 30) errs.push(msg); };
    const otherIds = new Set(bankCards(otherSub).map((c) => c.id));
    const seenIds = new Set();
    const clean = [];
    srcCards.forEach((raw, idx) => {
      const at = `第 ${idx + 1} 题${raw && raw.id ? '（' + String(raw.id).slice(0, 36) + '）' : ''}`;
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) { addErr(`${at}：不是卡片对象`); return; }
      const id = typeof raw.id === 'string' ? raw.id.trim() : '';
      if (!id) { addErr(`${at}：缺少 id`); return; }
      if (seenIds.has(id)) { addErr(`${at}：id 重复`); return; }
      if (otherIds.has(id)) { addErr(`${at}：id 与当前「${otherName}」题库中的题目冲突`); return; }
      const type = raw.type;
      if (!Object.prototype.hasOwnProperty.call(BANK_ROUND_BY_TYPE, type)) { addErr(`${at}：type 必须是 choice / judge / fill / short / image / formula`); return; }
      const stem = typeof raw.stem === 'string' ? raw.stem.trim() : '';
      if (!stem) { addErr(`${at}：缺少题干 stem`); return; }

      const card = Object.assign({}, raw);
      card.id = id;
      card.subject = subject;
      card.type = type;
      card.round = BANK_ROUND_BY_TYPE[type];
      card.stem = stem;
      card.chapter = (typeof raw.chapter === 'string' && raw.chapter.trim()) ? raw.chapter.trim() : `${subjName} · 导入题库`;
      card.section = (typeof raw.section === 'string' && raw.section.trim()) ? raw.section.trim() : '未分小节';
      card.point = (typeof raw.point === 'string' && raw.point.trim()) ? raw.point.trim() : '';
      card.title = (typeof raw.title === 'string' && raw.title.trim()) ? raw.title.trim() : (card.point || stem.slice(0, 24));
      if (!card.point) card.point = card.title;
      card.code = (typeof raw.code === 'string' && raw.code.trim()) ? raw.code.trim() : id;
      card.freq = ['高', '中', '低'].includes(raw.freq) ? raw.freq : '中';
      card.tags = Array.isArray(raw.tags) ? raw.tags.filter((t) => typeof t === 'string' && t.trim()).map((t) => t.trim()) : [];
      if (!card.tags.length) card.tags = ['考频 ' + card.freq];
      card.explanation = typeof raw.explanation === 'string' ? raw.explanation : '';
      card.mnemonic = typeof raw.mnemonic === 'string' ? raw.mnemonic : '';
      card.note = typeof raw.note === 'string' ? raw.note : '';

      if (type === 'choice') {
        const opts = Array.isArray(raw.options) ? raw.options : [];
        if (opts.length < 2 || opts.length > 6) { addErr(`${at}：choice.options 需要 2–6 个选项`); return; }
        const optIds = new Set();
        const optTexts = new Set();
        let optOk = true;
        const cleanOpts = [];
        opts.forEach((o, j) => {
          const oid = o && typeof o.id === 'string' ? o.id.trim() : '';
          const text = o && typeof o.text === 'string' ? o.text.trim() : '';
          if (!oid || !text) { addErr(`${at}：第 ${j + 1} 个选项缺少 id 或 text`); optOk = false; return; }
          if (optIds.has(oid)) { addErr(`${at}：选项 id 重复（${oid}）`); optOk = false; return; }
          if (optTexts.has(text)) { addErr(`${at}：选项文本重复`); optOk = false; return; }
          optIds.add(oid); optTexts.add(text);
          cleanOpts.push({ id: oid, text });
        });
        if (!optOk) return;
        const correct = Array.isArray(raw.correct) ? raw.correct.filter((x) => typeof x === 'string') : [];
        if (!correct.length) { addErr(`${at}：choice.correct 不能为空`); return; }
        if (new Set(correct).size !== correct.length) { addErr(`${at}：correct 里有重复选项`); return; }
        if (correct.some((x) => !optIds.has(x))) { addErr(`${at}：correct 含有不存在的选项 id`); return; }
        if (raw.multiple === true && correct.length < 2) { addErr(`${at}：多选题（multiple: true）至少需要 2 个正确项`); return; }
        const multiple = raw.multiple === true || correct.length > 1;
        if (!multiple && correct.length !== 1) { addErr(`${at}：单选题必须恰好 1 个正确项`); return; }
        card.options = cleanOpts;
        card.correct = correct;
        card.multiple = multiple;
      } else if (type === 'judge') {
        if (typeof raw.correct !== 'boolean') { addErr(`${at}：judge.correct 必须是 true 或 false`); return; }
        card.correct = raw.correct;
      } else if (type === 'fill') {
        const blanks = stem.split('____').length - 1;
        if (blanks !== 1) { addErr(`${at}：挖空题干必须恰好有 1 处 ____（当前 ${blanks} 处）`); return; }
        if (raw.answer === undefined || raw.answer === null || String(raw.answer).trim() === '') { addErr(`${at}：fill.answer 不能为空`); return; }
        card.answer = String(raw.answer);
        if (Array.isArray(raw.accept)) card.accept = raw.accept.map((x) => String(x)).filter((x) => x.trim());
      } else if (type === 'short') {
        const pts = Array.isArray(raw.referencePoints) ? raw.referencePoints.map((x) => (typeof x === 'string' ? x.trim() : '')).filter(Boolean) : [];
        if (!pts.length) { addErr(`${at}：short.referencePoints 至少需要 1 条得分点`); return; }
        card.referencePoints = pts;
        card.keywords = Array.isArray(raw.keywords) ? raw.keywords.map((x) => (typeof x === 'string' ? x.trim() : '')).filter(Boolean) : [];
        if (raw.outline !== undefined) {
          if (!Array.isArray(raw.outline) || raw.outline.length !== pts.length || raw.outline.some((x) => typeof x !== 'string' || !x.trim())) {
            addErr(`${at}：outline 必须是与 referencePoints 等长的非空字符串数组`); return;
          }
          card.outline = raw.outline.map((x) => x.trim());
        } else {
          delete card.outline;
        }
      } else if (type === 'image') {
        const masks = Array.isArray(raw.masks) ? raw.masks.filter((mm) => mm && typeof mm === 'object' && mm.label && mm.answer) : [];
        if (!masks.length) { addErr(`${at}：image.masks 至少需要 1 项，且每项 label / answer 非空`); return; }
        card.masks = masks;
        if (typeof raw.maskTitle !== 'string' || !raw.maskTitle.trim()) card.maskTitle = '遮挡模式';
      } else if (type === 'formula') {
        const steps = Array.isArray(raw.steps) ? raw.steps.filter((st) => st && st.label && st.expr) : [];
        if (steps.length < 1 || raw.answer === undefined || raw.answer === null || String(raw.answer).trim() === '') { addErr(`${at}：formula 需要 answer 和至少 1 条 steps`); return; }
        card.conditions = Array.isArray(raw.conditions) ? raw.conditions.filter((x) => typeof x === 'string' && x.trim()) : [];
        card.steps = steps;
        card.answer = String(raw.answer);
        if (card.randomizable) {
          const vs = Array.isArray(raw.variants) ? raw.variants : [];
          if (vs.length < 2) { addErr(`${at}：randomizable 公式卡至少需要 2 组 variants`); return; }
          card.variants = vs;
        }
      }
      seenIds.add(id);
      clean.push(card);
    });
    if (errs.length) {
      const totalTxt = errs.length >= 30 ? '（仅显示前 30 条）' : '';
      return { ok: false, error: `校验未通过${totalTxt}：\n` + errs.join('\n') };
    }
    const baseName = String(fileName || '').replace(/\.json$/i, '').trim();
    const name = (isObj && typeof parsed.name === 'string' && parsed.name.trim()) ? parsed.name.trim() : (baseName || '导入题库');
    const version = (isObj && typeof parsed.version === 'string') ? parsed.version.trim() : '';
    const description = (isObj && typeof parsed.description === 'string') ? parsed.description.trim() : '';
    return { ok: true, subject, cards: clean, meta: { name, version, description, fileName: String(fileName || '').trim() || (name + '.json') } };
  }

  function setBankNotice(payload) {
    try { sessionStorage.setItem('huilu:bankNotice', JSON.stringify(payload || {})); } catch (err) { /* ignore */ }
  }

  function showBankNotice() {
    let raw = null;
    try { raw = sessionStorage.getItem('huilu:bankNotice'); if (raw) sessionStorage.removeItem('huilu:bankNotice'); } catch (err) { raw = null; }
    if (!raw) return;
    let n = null;
    try { n = JSON.parse(raw); } catch (err) { n = null; }
    if (!n || typeof n !== 'object') return;
    const subName = n.subject === 'pol' ? '政治' : (n.subject === 'mech' ? '机械工程基础' : '');
    if (n.action === 'imported') toast(`已导入并切换到「${subName}」题库：${n.name || '导入题库'}（${n.count || 0} 张）`, 'i-check');
    else if (n.action === 'use') toast(`已切换到「${subName}」题库：${n.name || '导入题库'}`, 'i-check');
    else if (n.action === 'builtin') toast(`已切回「${subName}」默认内置题库`, 'i-rotate');
    else if (n.action === 'delete') toast(`已删除「${subName}」导入题库${n.name ? '：' + n.name : ''}`, 'i-trash');
    else if (n.action === 'reset') toast('已恢复默认设置：两科题库切回内置，学习记录保留', 'i-rotate');
  }

  function readFileText(file) {
    if (file && typeof file.text === 'function') return file.text();
    return new Promise((resolve, reject) => {
      try {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('读取文件失败'));
        reader.readAsText(file);
      } catch (err) { reject(err); }
    });
  }

  function openBankImportError(message) {
    const msg = String(message || '导入失败');
    const lines = msg.split('\n');
    const lead = lines.shift();
    openModal(`${modalHeader('BANK · 导入失败', '题库 JSON 未通过校验')}
      <p class="modal-lede">${esc(lead)}</p>
      ${lines.length ? `<pre class="bank-error-list">${esc(lines.join('\n'))}</pre>` : ''}
      <div class="modal-actions"><button class="btn btn-primary" type="button" data-close-modal>知道了</button></div>`, { label: '题库 JSON 校验失败' });
  }

  async function storeImportedBank(parsed) {
    const written = await writeCustomBank(parsed.subject, parsed.meta, parsed.cards);
    if (!written.ok) return written;
    const sel = normalizeBankSelection(settings.bankSource);
    sel[parsed.subject] = written.entry.id;
    settings.bankSource = sel;
    const okSet = await STORE.set('settings', settings);
    if (!okSet) return { ok: false, error: '题库已保存到本机，但保存当前选择失败；请到设置里重新选择题库。' };
    return { ok: true, entry: written.entry };
  }

  async function saveBankImport(parsed) {
    if (state.bankImportBusy) return { ok: false, error: '正在处理导入任务，请稍候。' };
    state.bankImportBusy = true;
    try {
      const res = await storeImportedBank(parsed);
      if (!res.ok) return res;
      setBankNotice({ action: 'imported', subject: parsed.subject, name: parsed.meta.name, count: parsed.cards.length });
      location.reload();
      return { ok: true };
    } finally {
      state.bankImportBusy = false;
    }
  }

  function openBankImportConfirm(parsed) {
    const sub = parsed.subject;
    const meta = parsed.meta;
    const existing = ((state.customBankIndex && state.customBankIndex[sub]) || []).length;
    openModal(`${modalHeader('BANK · 导入题库', `导入「${SUBJECTS[sub].name}」题库？`)}
      <p class="modal-lede">将保存为一份新的导入题库，并切换到它；<strong>内置题库仍保留为默认题库</strong>，之后可随时在下拉里选回。</p>
      <div class="bank-import-summary">
        <div><span>文件</span><strong>${esc(meta.fileName || meta.name)}</strong></div>
        <div><span>新题库</span><strong>${esc(meta.name)}${meta.version ? ' · v' + esc(meta.version) : ''} · ${parsed.cards.length} 张</strong></div>
        <div><span>已有导入</span><strong>${existing} 个（都会保留在列表中）</strong></div>
        <div><span>另一科目</span><strong>不受影响</strong></div>
      </div>
      <p class="bank-import-warn">导入后页面会刷新。学习记录、复习排期和另一科题库都不受影响；新题库中与旧题 <code>id</code> 相同的卡片沿用原进度，新题从零开始。内置题库不会被修改，可在设置里随时切回默认。</p>
      <div class="modal-actions">
        <button class="btn btn-text" type="button" data-close-modal>取消</button>
        <button class="btn btn-primary" type="button" id="confirmBankImportBtn">保存并切换</button>
      </div>`, { label: '导入题库确认' });
    const btn = $('#confirmBankImportBtn');
    if (!btn) return;
    btn.addEventListener('click', async () => {
      if (btn.disabled) return;
      btn.disabled = true;
      btn.textContent = '正在写入题库…';
      const res = await saveBankImport(parsed);
      if (!res.ok) openBankImportError(res.error || '导入失败');
    });
  }

  async function handleBankImportFile(subject, file) {
    if (state.bankImportBusy) { toast('正在处理导入任务，请稍候。', 'i-info'); return; }
    if (file && Number(file.size) > 40 * 1024 * 1024) { openBankImportError('文件超过 40MB，过大了；请确认选择的是单科题库 JSON。'); return; }
    let text;
    try {
      text = await readFileText(file);
    } catch (err) {
      openBankImportError('读取文件失败：' + (err && err.message ? err.message : '未知错误'));
      return;
    }
    const parsed = prepareBankImport(subject, text, file && file.name ? file.name : '');
    if (!parsed.ok) { openBankImportError(parsed.error); return; }
    openBankImportConfirm(parsed);
  }

  function switchBankSource(subject, value) {
    const sub = subject === 'pol' ? 'pol' : 'mech';
    const target = (typeof value === 'string' && value) ? value : 'builtin';
    const index = (state.customBankIndex && state.customBankIndex[sub]) || [];
    if (target !== 'builtin' && !index.some((e) => e.id === target)) {
      toast('找不到该导入题库，请重新导入或选择其他题库。', 'i-info');
      syncSettingsUI();
      return;
    }
    const sel = normalizeBankSelection(settings.bankSource);
    if (sel[sub] === target) return;
    sel[sub] = target;
    settings.bankSource = sel;
    STORE.set('settings', settings).then((ok) => {
      if (!ok) { toast('保存题库选择失败，请重试。', 'i-info'); syncSettingsUI(); return; }
      const entry = target === 'builtin' ? null : index.find((e) => e.id === target);
      setBankNotice({ action: target === 'builtin' ? 'builtin' : 'use', subject: sub, name: entry ? entry.name : '' });
      location.reload();
    });
  }

  function requestDeleteCustomBank(subject) {
    const sub = subject === 'pol' ? 'pol' : 'mech';
    const sel = normalizeBankSelection(settings.bankSource)[sub];
    const index = (state.customBankIndex && state.customBankIndex[sub]) || [];
    const entry = sel !== 'builtin' ? index.find((e) => e.id === sel) : null;
    if (!entry) return;
    openConfirm({
      kicker: 'BANK · 删除导入题库',
      title: `删除已导入的${SUBJECTS[sub].short}题库？`,
      copy: `将删除本机保存的「${entry.name || entry.fileName || '导入题库'}」（${entry.count || 0} 张），并自动切回内置题库（默认）。学习记录和其他题库都不受影响；删除后需要重新导入 JSON 才能再用。`,
      confirmText: '删除导入题库',
      danger: true,
      onConfirm: async () => {
        closeModal();
        if (state.bankImportBusy) return;
        state.bankImportBusy = true;
        try {
          const next = await deleteCustomBank(sub, entry.id);
          state.customBankIndex[sub] = next;
          const sel2 = normalizeBankSelection(settings.bankSource);
          sel2[sub] = 'builtin';
          settings.bankSource = sel2;
          await STORE.set('settings', settings);
          setBankNotice({ action: 'delete', subject: sub, name: entry.name || entry.fileName || '' });
          location.reload();
        } finally {
          state.bankImportBusy = false;
        }
      }
    });
  }

  function renderBankSwitchRows() {
    const host = $('#bankSwitchRows');
    if (!host) return;
    host.innerHTML = BANK_VALID_SUBJECTS.map((sub) => {
      const sel = normalizeBankSelection(settings.bankSource)[sub];
      const index = (state.customBankIndex && state.customBankIndex[sub]) || [];
      const validSel = (sel === 'builtin' || index.some((e) => e.id === sel)) ? sel : 'builtin';
      const info = bankInfoFor(sub);
      const builtinCount = BUILTIN_BANK.cards.filter((c) => c.subject === sub).length;
      const options = [`<option value="builtin"${validSel === 'builtin' ? ' selected' : ''}>内置题库（默认） · ${esc(BUILTIN_BANK.version || 'v1')} · ${builtinCount} 张</option>`]
        .concat(index.map((e) => `<option value="${esc(e.id)}"${validSel === e.id ? ' selected' : ''}>${esc(e.name || e.fileName || '导入题库')}${e.version ? ' · v' + esc(e.version) : ''} · ${Number(e.count) || 0} 张</option>`));
      return `<div class="bank-switch-row" data-bank-row="${sub}">
        <div class="bank-switch-info">
          <div class="bank-switch-title">
            <strong>${esc(SUBJECTS[sub].name)}</strong>
            <span class="bank-src-pill ${info.source === 'custom' ? 'is-custom' : 'is-builtin'}" data-bank-source="${sub}">${info.source === 'custom' ? '使用中：导入题库' : '使用中：内置题库（默认）'}</span>
          </div>
          <p class="bank-switch-detail" data-bank-detail="${sub}">当前：${esc(info.name || (info.source === 'custom' ? '导入题库' : '内置题库'))}${info.version ? ' · v' + esc(info.version) : ''} · ${info.count} 张${info.source === 'custom' && info.fileName ? ' · ' + esc(info.fileName) : ''}</p>
          <div class="bank-select-row">
            <label class="bank-select-label" for="bankSelect-${sub}">选择题库</label>
            <select id="bankSelect-${sub}" class="lib-select bank-select" data-bank-select="${sub}" aria-label="选择${esc(SUBJECTS[sub].name)}题库">${options.join('')}</select>
            <span class="bank-import-count" data-bank-count="${sub}">已导入 ${index.length} 个</span>
          </div>
        </div>
        <div class="bank-switch-actions">
          <button class="btn btn-outline btn-sm" type="button" data-bank-import="${sub}">导入 JSON</button>
          ${info.source === 'custom' ? `<button class="btn btn-text btn-sm danger-text" type="button" data-bank-delete="${sub}">删除此导入题库</button>` : ''}
        </div>
      </div>`;
    }).join('');
  }

  function activeBankSummaryLabel() {
    const m = bankInfoFor('mech').source;
    const p = bankInfoFor('pol').source;
    if (m === 'builtin' && p === 'builtin') return '内置题库';
    if (m === 'custom' && p === 'custom') return '导入题库';
    return '分科题库';
  }

  const PROMPT_META = [
    { key: 'shortJudge', tag: '01', label: '简答踩点判分', hint: '变量：{{question}} {{reference}} {{answer}}' },
    { key: 'socratic', tag: '02', label: '苏格拉底式追问', hint: '变量：{{question}} {{answer}} {{user_answer}} {{reason}}' },
    { key: 'variant', tag: '03', label: '错题变式改写', hint: '变量：{{question}} {{answer}} {{reason}}' },
    { key: 'qc', tag: '04', label: '卡片质检', hint: '变量：{{card_json}}' }
  ];

  const DEFAULT_PROMPTS = {
    shortJudge: '你是《机械工程基础》与政治考试的阅卷助手。请只做踩点判分参考：列出参考答案中的得分点，判断学生的默写命中了哪些、漏了哪些、哪些表述有偏差。不要替学生自评，不给最终掌握评分，只给踩点清单和一句改进建议。\n\n题目：{{question}}\n参考答案：{{reference}}\n学生作答：{{answer}}',
    socratic: '你在辅助我复盘错题。不要直接给答案。请根据题目、正确答案、我的作答和错因，用一个苏格拉底式追问引导我发现关键误区。每次只问一个问题，语气克制。\n\n题目：{{question}}\n正确答案：{{answer}}\n我的作答：{{user_answer}}\n错因：{{reason}}',
    variant: '请把我答错的题改写成一道同考点变式题。保留考点与难度，换情境或数值，不要考察原题未出现的新知识点。给出题目、答案和一句解析，并标注与原题的对应考点。\n\n原题：{{question}}\n原答案：{{answer}}\n错因：{{reason}}',
    qc: '请质检下面这张记忆卡：是否一卡一问、答案唯一、无歧义、无过时表述、公式单位与适用条件齐全。按「必须修改 / 建议修改 / 通过」输出，不要直接改写卡片。\n\n卡片：{{card_json}}'
  };

  const DEFAULT_SETTINGS = {
    version: 1,
    theme: 'light',
    density: 'rich',
    scope: 'mixed',
    demoMode: true,
    examDate: '2027-03-27',
    retention: 0.85,
    sprintMode: false,
    dailyNewCap: 20,
    dailyReviewCap: 80,
    defaultBudget: 20,
    roundDays: 30,
    dayBoundary: 4,
    warmup: true,
    interleave: true,
    reviewOnlyMix: true,
    shortDictation: true,
    optionShuffle: false,
    burnInShift: true,
    disabledTypes: [],
    lowFreqOn: true,
    freqModeBySubject: { mech: 'all', pol: 'all' },
    bankSource: { mech: 'builtin', pol: 'builtin' },
    aiEnabled: false,
    aiProfiles: [],
    activeProfileId: '',
    aiDailyLimit: 20,
    aiCache: true,
    aiJudgeShort: true,
    aiSocratic: true,
    prompts: Object.assign({}, DEFAULT_PROMPTS),
  };

  /* ───────────── 运行时状态 ───────────── */
  let settings = clone(DEFAULT_SETTINGS);
  const state = {
    page: 'today',
    session: null,
    stats: { dayKey: '', completedCards: 0, sessions: 0 },
    revlog: [],
    scheduler: {},
    progress: { seqCursor: 0, randomChapters: [], updatedAt: 0 },
    deviceId: '',
    aiCache: {},
    aiPanel: null,
    aiToolResult: null,
    aiRegenSeq: 0,
    aiToolSeq: 0,
    aiInFlight: 0,
    lastSaveOk: true,
    revlogCount: 0,
    deferredPrompt: null,
    modalOpen: false,
    lastFocused: null,
    cmdResults: [],
    cmdIndex: 0,
    promptSaveTimer: null,
    sessionSaveTimer: null,
    timerStarted: false,
    saveFlashTimer: null,
    library: { query: '', type: 'all', chapter: '', course: 'all', page: 1, selecting: false, selected: new Set() },
    prepChapter: '',
    browse: null,
    /* 分科题库切换：每科已导入题库列表（用于设置页选择）与当前生效的导入条目 */
    customBankIndex: { mech: [], pol: [] },
    activeBankMeta: { mech: null, pol: null },
    bankImportTarget: '',
    bankImportBusy: false
  };

  /* ───────────── 小工具 ───────────── */
  function clone(obj) { return JSON.parse(JSON.stringify(obj)); }
  function esc(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function clamp(n, min, max) { return Math.min(max, Math.max(min, n)); }
  function pad2(n) { return String(n).padStart(2, '0'); }
  function isPlainObject(v) { return v && typeof v === 'object' && !Array.isArray(v); }
  function deepMerge(base, extra) {
    const out = clone(base);
    if (!isPlainObject(extra)) return out;
    Object.keys(extra).forEach((key) => {
      if (isPlainObject(extra[key]) && isPlainObject(out[key])) out[key] = deepMerge(out[key], extra[key]);
      else if (extra[key] !== undefined) out[key] = clone(extra[key]);
      if (Array.isArray(extra[key])) out[key] = clone(extra[key]);
    });
    return out;
  }
  function getCard(id) { ensureCardPoolFresh(); return CARD_MAP.get(id) || null; }
  // A saved session may reference cards removed by a bank replacement (e.g. demo cards -> ch.1).
  // Drop stale items before rendering so an old breakpoint can never crash the practice page.
  function sanitizeSession(s) {
    if (!s || s.completed || !Array.isArray(s.items) || !s.items.length) return null;
    const pos0 = Math.min(Math.max(Number(s.pos) || 0, 0), s.items.length - 1);
    const items = [];
    let removedBefore = 0;
    s.items.forEach((it, idx) => {
      const card = it && getCard(it.cardId);
      if (card && cardAllowedInPractice(card)) items.push(it);
      else if (idx < pos0) removedBefore++;
    });
    if (!items.length) return null;
    const newPos = Math.min(Math.max(pos0 - removedBefore, 0), items.length - 1);
    if (items.length === s.items.length && newPos === pos0) return s;
    const next = Object.assign({}, s, { items, pos: newPos });
    // 顺序队列的 seqOrder 与新队列同步裁剪，避免游标沿用旧长表而跳过未答题
    if (Array.isArray(s.seqOrder) && s.seqOrder.length) {
      const keep = new Set(items.map((it) => it.cardId));
      next.seqOrder = s.seqOrder.filter((id) => keep.has(id));
    }
    const curBefore = s.items[pos0] && s.items[pos0].cardId;
    const curAfter = items[newPos] && items[newPos].cardId;
    // 每次过滤/清理导致「当前题换了」时重置交互：不把上一题的草稿、翻面或选择带到新题
    if (curBefore !== curAfter) resetCardInteraction(next);
    return next;
  }
  function formatClock(sec) {
    const s = Math.max(0, Math.floor(sec || 0));
    const m = Math.floor(s / 60);
    return pad2(m) + ':' + pad2(s % 60);
  }
  function formatDateTime(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '—';
    return `${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  }
  function todayKey(date = new Date()) {
    const boundary = Number(settings.dayBoundary) || 4;
    const d = new Date(date.getTime() - boundary * 3600 * 1000);
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  }
  function parseLocalDate(str) {
    if (!str || !/^\d{4}-\d{2}-\d{2}$/.test(str)) return null;
    const p = str.split('-').map(Number);
    const d = new Date(p[0], p[1] - 1, p[2]);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  function daysUntil(dateStr) {
    const target = parseLocalDate(dateStr);
    if (!target) return null;
    const now = new Date();
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    return Math.round((target.getTime() - start.getTime()) / 86400000);
  }
  function fmtCN(dateStr) {
    const d = parseLocalDate(dateStr);
    return d ? `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日` : '未设置';
  }
  function fmtDot(dateStr) {
    const d = parseLocalDate(dateStr);
    return d ? `${d.getFullYear()}.${pad2(d.getMonth() + 1)}.${pad2(d.getDate())}` : '未设置';
  }
  function shuffle(arr) {
    const list = arr.slice();
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  }
  function prefersDark() { return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches; }
  function effectiveTheme() { return settings.theme === 'system' ? (prefersDark() ? 'dark' : 'light') : (settings.theme === 'dark' ? 'dark' : 'light'); }
  function isStandalone() {
    return (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true;
  }

  /* ───────────── Toast ───────────── */
  function toast(message, iconName) {
    const host = $('#toastHost');
    if (!host) return;
    const el = document.createElement('div');
    el.className = 'toast';
    el.innerHTML = `${iconName ? `<svg class="icon"><use href="#${iconName}"/></svg>` : ''}<span>${esc(message)}</span>`;
    host.appendChild(el);
    while (host.children.length > 3) host.removeChild(host.firstElementChild);
    setTimeout(() => {
      el.classList.add('is-leaving');
      setTimeout(() => { if (el.parentNode) el.parentNode.removeChild(el); }, 240);
    }, 2600);
  }

  /* ───────────── 主题 ───────────── */
  function applyTheme() {
    const theme = effectiveTheme();
    document.documentElement.dataset.theme = theme;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme === 'dark' ? '#141815' : '#F1ECE2');
    const iconName = theme === 'dark' ? 'i-sun' : 'i-moon';
    const label = theme === 'dark' ? '切换到浅色' : '切换到深色';
    [$('#themeQuickBtn'), $('#mobileThemeBtn')].forEach((btn) => {
      if (btn) {
        btn.innerHTML = `<svg class="icon"><use href="#${iconName}"/></svg>`;
        btn.setAttribute('aria-label', label);
        btn.title = label;
      }
    });
    if (STORE.isAndroid && window.AndroidDB && typeof window.AndroidDB.setChrome === 'function') {
      try { window.AndroidDB.setChrome(theme === 'dark', theme === 'dark' ? '#141815' : '#F1ECE2'); } catch (err) { /* shell bridge optional */ }
    }
  }

  function setTheme(theme) {
    if (!['light', 'dark', 'system'].includes(theme)) return;
    settings.theme = theme;
    applyTheme();
    saveSettings();
  }

  function toggleTheme() {
    setTheme(effectiveTheme() === 'dark' ? 'light' : 'dark');
  }

  /* ───────────── 界面模式：丰富 / 简洁 ───────────── */
  function applyDensity() {
    const simple = settings.density === 'simple';
    const mode = simple ? 'simple' : 'rich';
    document.documentElement.dataset.density = mode;
    const icon = simple ? 'i-layout' : 'i-list';
    const tip = simple ? '当前：简洁模式 · 点击切到丰富模式' : '当前：丰富模式 · 点击切到简洁模式';
    [$('#densityQuickBtn'), $('#mobileDensityBtn')].forEach((btn) => {
      if (!btn) return;
      btn.innerHTML = `<svg class="icon"><use href="#${icon}"/></svg>`;
      btn.title = tip;
      btn.setAttribute('aria-label', tip);
    });
  }

  function setDensity(mode, announce = true) {
    const next = mode === 'simple' ? 'simple' : 'rich';
    if (settings.density === next) return;
    settings.density = next;
    applyDensity();
    saveSettings();
    if (announce) toast(next === 'simple' ? '已切换到简洁模式' : '已切换到丰富模式', next === 'simple' ? 'i-list' : 'i-layout');
  }

  /* ───────────── OLED 防烧屏微移 ───────────── */
  // 每隔 60 秒把页面内容（内容区 / 侧栏内容 / 移动端顶栏与底栏内容）整体平移 1–4px，
  // 只偏移到左上方（x ≤ 0，y ≤ 0），所以不会把布局撑出横向滚动条。
  const BURN_IN_INTERVAL_MS = 60000;
  const BURN_IN_OFFSETS = [[0, 0], [-2, -1], [-4, 0], [-3, -2], [-1, -3], [0, -1], [-2, -3], [-4, -2]];
  let burnInTimer = null;
  let burnInIndex = 0;

  function burnInEnabled() { return settings.burnInShift !== false; }

  function applyBurnInOffset() {
    const root = document.documentElement;
    const pos = burnInEnabled() ? BURN_IN_OFFSETS[burnInIndex % BURN_IN_OFFSETS.length] : [0, 0];
    root.style.setProperty('--burn-x', `${pos[0]}px`);
    root.style.setProperty('--burn-y', `${pos[1]}px`);
    root.dataset.burnin = burnInEnabled() ? String(burnInIndex % BURN_IN_OFFSETS.length) : 'off';
  }

  function stepBurnInShift(force = false) {
    if (!force && !burnInEnabled()) return false;
    burnInIndex = (burnInIndex + 1) % BURN_IN_OFFSETS.length;
    applyBurnInOffset();
    return true;
  }

  function refreshBurnInShift() {
    const on = burnInEnabled();
    if (!on) {
      if (burnInTimer) { clearInterval(burnInTimer); burnInTimer = null; }
      burnInIndex = 0;
      applyBurnInOffset();
      return;
    }
    if (!burnInTimer) {
      burnInTimer = setInterval(() => {
        if (document.hidden) return;
        stepBurnInShift();
      }, BURN_IN_INTERVAL_MS);
    }
    applyBurnInOffset();
  }

  /* ───────────── 设置持久化与同步 ───────────── */
  async function saveSettings(opts = {}) {
    const ok = await STORE.set('settings', settings);
    state.lastSaveOk = ok !== false;
    if (opts.sync !== false) syncAllUI();
    markSaved();
  }

  function markSaved() {
    const el = $('#saveIndicator');
    if (!el) return;
    clearTimeout(state.saveFlashTimer);
    const target = el.lastElementChild || el;
    if (state.lastSaveOk === false) {
      target.textContent = '保存失败 · 本机存储不可写';
      return;
    }
    const now = new Date();
    target.textContent = `已保存到本机 · ${pad2(now.getHours())}:${pad2(now.getMinutes())}`;
    state.saveFlashTimer = setTimeout(() => {
      if (el && el.lastElementChild) el.lastElementChild.textContent = '所有更改自动保存到本机';
    }, 2600);
  }

  function syncAllUI() {
    applyTheme();
    applyDensity();
    refreshBurnInShift();
    refreshDashboard();
    syncSettingsUI();
    refreshLibrary();
    refreshInsightsVisibility();
    refreshNavBadges();
    refreshNet();
    drawRadars();
    renderScopeBars();
  }

  function refreshNavBadges() {
    const paused = !!(state.session && state.session.paused && !state.session.completed);
    const nb = $('#navPracticeBadge');
    if (nb) nb.hidden = !paused;
    const dot = $('#tabPracticeDot');
    if (dot) dot.hidden = !paused;
    const lib = $('#navLibraryBadge');
    if (lib) lib.textContent = settings.demoMode ? `${activeCards().length} 题` : '0 题';
    const today = $('#navTodayBadge');
    if (today) today.textContent = `${settings.defaultBudget}′`;
  }

  function refreshNet() {
    const online = navigator.onLine;
    const pill = $('#netPill');
    const text = $('#netText');
    const mobile = $('#mobileNet');
    if (pill) pill.classList.toggle('is-offline', !online);
    if (text) text.textContent = online ? '在线' : '网络已断开';
    if (mobile) {
      mobile.classList.toggle('is-offline', !online);
      const span = mobile.querySelector('span:last-child');
      if (span) span.textContent = online ? '在线' : '断网';
    }
  }

  /* ───────────── 科目范围：机械 / 政治 独立题库 + 混合模式 ───────────── */
  const SCOPE_META = {
    mech: { label: '机械', full: '机械工程基础' },
    pol: { label: '政治', full: '政治' },
    mixed: { label: '混合', full: '混合刷题' }
  };
  function currentScope() { return ['mech', 'pol', 'mixed'].includes(settings.scope) ? settings.scope : 'mixed'; }
  function bankCards(scope) {
    ensureCardPoolFresh();
    if (scope === 'mech' || scope === 'pol') {
      return DEMO_CARDS.filter((c) => c.subject === scope);
    }
    return DEMO_CARDS.slice();
  }
  function scopeFull(scope = currentScope()) { return (SCOPE_META[scope] || SCOPE_META.mixed).full; }
  function renderScopeBars() {
    const scope = currentScope();
    const counts = { mech: bankCards('mech').length, pol: bankCards('pol').length, mixed: DEMO_CARDS.length };
    const interleave = settings.interleave !== false;
    const grouped = settings.reviewOnlyMix !== false;
    const mixedHint = grouped
      ? `新学按科目分组推进${interleave ? '，到期复习跨科目交错' : '，到期复习不交错'}；各学科新学阶段独立解锁、每日上限两科共用`
      : `新学两科${interleave ? '跨科交错' : '按原顺序不交错'}${interleave ? '，到期复习也跨科交错' : '，到期复习也不交错'}；各学科新学阶段独立解锁、每日上限两科共用`;
    const singleHint = `只刷${SCOPE_META[scope].full}；另一科题库与记录保留，每日新学 / 复习上限两科共用`;
    $$('[data-scope-mount]').forEach((host) => {
      host.innerHTML = `<div class="scope-bar" role="group" aria-label="题库范围">
          ${['mech', 'pol', 'mixed'].map((id) => `<button type="button" data-scope-set="${id}" class="${id === scope ? 'is-active' : ''}" aria-pressed="${id === scope ? 'true' : 'false'}">${SCOPE_META[id].full}<small>${counts[id]}</small></button>`).join('')}
        </div>
        <span class="scope-hint">${scope === 'mixed' ? mixedHint : singleHint}</span>`;
    });
  }
  function setScope(scope) {
    if (!SCOPE_META[scope] || scope === currentScope()) return;
    settings.scope = scope;
    saveSettings();
    state.library.query = '';
    state.library.type = 'all';
    state.library.chapter = '';
    state.library.course = 'all';
    state.library.page = 1;
    persistLibraryView();
    state.aiPanel = null;
    document.documentElement.dataset.scope = scope;
    syncAllUI();
    if (state.page === 'practice') renderPractice();
    toast(`已切换到「${scopeFull(scope)}」`, 'i-book');
  }

  /* ───────────── 今日仪表盘（FSRS 实时任务包） ───────────── */
  function activeCards() {
    return settings.demoMode ? bankCards(currentScope()) : [];
  }
  function avgMasteryNow(cards, now) {
    const list = cards || activeCards();
    if (!list.length) return 0;
    return list.reduce((sum, c) => sum + ENGINE.masteryScore(state.scheduler[c.id]), 0) / list.length;
  }
  function getPlan(minutes, now = new Date()) {
    const s = Object.assign({}, settings);
    if (minutes !== undefined && minutes !== null) s.defaultBudget = minutes;
    return ENGINE.computePlan({ cards: practiceCards(), scheduler: state.scheduler, revlog: state.revlog, settings: s, progress: state.progress, now });
  }
  function todayReviewEvents(now = new Date()) {
    const start = ENGINE.studyDayStart(now, settings.dayBoundary || 4).getTime();
    const end = now.getTime();
    return state.revlog.filter((e) => e && e.type === 'review' && e.ts >= start && e.ts <= end);
  }
  function normalizeProgress(p) {
    const out = Object.assign({ seqCursor: 0, seqCursors: {}, randomChapters: [], updatedAt: 0 }, p || {});
    if (!out.seqCursors || typeof out.seqCursors !== 'object') out.seqCursors = {};
    if (out.seqCursors.mixed === undefined) out.seqCursors.mixed = Number(out.seqCursor) || 0;
    return out;
  }
  function seqCursorFor(scope) {
    const p = state.progress || {};
    const cursors = p.seqCursors || {};
    if (cursors[scope] !== undefined && cursors[scope] !== null) return Number(cursors[scope]) || 0;
    return scope === 'mixed' ? (Number(p.seqCursor) || 0) : 0;
  }
  function setSeqCursor(scope, value) {
    const cursors = Object.assign({}, (state.progress && state.progress.seqCursors) || {});
    cursors[scope] = value;
    updateProgress({ seqCursors: cursors, seqCursor: cursors.mixed || 0 });
  }
  function updateProgress(patch) {
    const before = normalizeProgress(state.progress);
    state.progress = normalizeProgress(Object.assign({}, before, patch || {}, { updatedAt: Date.now() }));
    STORE.set('progress', state.progress);
  }
  function progressState(cards) {
    const list = cards || activeCards();
    const scope = currentScope();
    const cursor = list.length ? clamp(seqCursorFor(scope), 0, list.length - 1) : 0;
    const pool = ENGINE.randomPool(list, state.scheduler);
    return { seqCursor: cursor, seqTotal: list.length, poolChapters: pool.chapters, poolCards: pool.cards };
  }

  function refreshDashboard() {
    const now = new Date();
    const weekdays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
    const todayLabel = $('#todayDate');
    if (todayLabel) todayLabel.textContent = `${now.getMonth() + 1}月${now.getDate()}日 · ${weekdays[now.getDay()]}`;
    const todaySimple = $('#todayDateSimple');
    if (todaySimple) todaySimple.textContent = `${now.getFullYear()}年${now.getMonth() + 1}月${now.getDate()}日 · 星期${'日一二三四五六'[now.getDay()]}`;
    const stamp = $('#dayIndex');
    if (stamp) stamp.textContent = pad2(now.getDate());

    const days = ENGINE.daysUntil(settings.examDate, now);
    const leftText = days === null ? '未设置考试日' : (days > 0 ? `还有 ${days} 天` : (days === 0 ? '就是今天' : `已过 ${Math.abs(days)} 天`));
    const setText = (sel, value) => { const el = $(sel); if (el) el.textContent = value; };

    setText('#sideExamDays', days === null ? '--' : (days >= 0 ? String(days) : '0'));
    setText('#sideExamDate', days === null ? '未设置考试日' : fmtDot(settings.examDate));
    setText('#sideExamWeek', days === null ? '去设置里填' : (days === 0 ? '就是今天' : (days > 0 ? leftText : '已过期')));
    const bar = $('#sideExamProgress');
    if (bar) {
      const pct = days === null ? 0 : clamp(100 - Math.min(Math.max(days, 0), 180) / 180 * 100, 3, 100);
      bar.style.width = `${pct}%`;
    }

    const budget = clamp(Math.round(Number(settings.defaultBudget) || 20), 5, 1440);
    const plan = getPlan(budget, now);
    const retentionNow = plan.retention;
    setText('#sideExamMode', plan.sprint ? '冲刺 0.95' : `日常 ${retentionNow.toFixed(2)}`);
    setText('#roRetention', retentionNow.toFixed(2));
    setText('#roRetentionLabel', plan.sprint ? '考前冲刺' : '日常节奏');
    setText('#roNewCap', String(settings.dailyNewCap));
    setText('#roReviewCap', String(settings.dailyReviewCap));
    setText('#roExamDate', fmtDot(settings.examDate));
    setText('#roExamLeft', leftText);

    setText('#budgetDisplay', String(budget));
    const budgetInput = $('#budgetInput');
    if (budgetInput && document.activeElement !== budgetInput) budgetInput.value = String(budget);
    $$('#budgetPresets [data-budget]').forEach((btn) => btn.classList.toggle('is-active', Number(btn.dataset.budget) === budget));

    setText('#planReview', String(plan.counts.review));
    setText('#planNew', String(plan.counts.new));
    setText('#planReviewMin', `约 ${plan.estimated.reviewMin} 分钟`);
    setText('#planNewMin', `约 ${plan.estimated.newMin} 分钟`);
    setText('#planWarm', String(plan.counts.warmup));
    const stackR = $('#stackReview');
    const stackN = $('#stackNew');
    const rW = clamp(plan.estimated.reviewMin / plan.minutes * 100, 0, 100);
    if (stackR) stackR.style.width = `${rW}%`;
    if (stackN) stackN.style.width = `${clamp(plan.estimated.newMin / plan.minutes * 100, 0, 100 - rW)}%`;
    const note = $('#planNote');
    if (note) {
      const prefix = plan.sprint ? '冲刺排期（0.95）：' : '';
      const extra = plan.counts.warmup && plan.deck.length ? ` 开场先用 ${plan.counts.warmup} 张熟卡热身。` : '';
      note.textContent = `${prefix}${plan.note}${extra}`;
    }
    const warmCheck = $('#warmupCheck');
    if (warmCheck) warmCheck.checked = !!settings.warmup;
    setText('#todayDueNum', String(plan.counts.review));
    setText('#todayNewNum', String(plan.counts.new));
    setText('#todayDoneNum', String(todayReviewEvents(now).length));

    const startDaily = $('#startDailyBtn');
    if (startDaily) startDaily.querySelector('span').textContent = '开始今日任务';

    // 本地存储与题库状态
    const engineShort = STORE.engineLabel.split(' · ')[0];
    setText('#sideStorage', `本机存储 · ${engineShort}`);
    setText('#sideProfileSub', STORE.isAndroid ? 'Android · SQLite 本地存储' : `${engineShort} · 本机存储`);
    setText('#pulseEngine', STORE.isAndroid ? 'SQLite 本地库' : `${engineShort} 本地库`);
    const masteryPct = Math.round(avgMasteryNow(activeCards(), now) * 100);
    setText('#pulseMicro', `${settings.demoMode ? `${activeBankSummaryLabel()} · ${SCOPE_META[currentScope()].label}` : '题库为空'} · FSRS-6 实时计算 · 平均掌握度 ${masteryPct}% · 复习上限 ${plan.reviewCap} / 新学上限 ${plan.newCap}。`);

    // 内置题库 / 空白状态
    const demoOn = !!settings.demoMode;
    const cardsNow = activeCards();
    const allCards = demoOn ? DEMO_CARDS : [];
    const mechCards = allCards.filter((c) => c.subject === 'mech');
    const polCards = allCards.filter((c) => c.subject === 'pol');
    const mechChapters = new Set(mechCards.map((c) => c.chapter).filter(Boolean));
    const polChapters = new Set(polCards.map((c) => c.chapter));
    setText('#mechStatus', demoOn ? (mechCards.length ? '独立题库' : '待导入') : '空题库');
    setText('#polStatus', demoOn ? (polCards.length ? '独立题库' : '待导入') : '空题库');
    setText('#mechChapterCount', String(mechChapters.size));
    setText('#mechCardCount', String(mechCards.length));
    setText('#polCategoryCount', String(polChapters.size));
    setText('#polCardCount', String(polCards.length));
    let libSearchTimer = null;
    const libSearchEl = $('#libSearch');
    if (libSearchEl) libSearchEl.addEventListener('input', (e) => {
      state.library.query = e.target.value || '';
      clearTimeout(libSearchTimer);
      libSearchTimer = setTimeout(() => { state.library.page = 1; renderDemoList(); }, 110);
    });
    const libTypeEl = $('#libTypeFilter');
    if (libTypeEl) libTypeEl.addEventListener('change', (e) => {
      state.library.type = e.target.value || 'all';
      state.library.page = 1;
      renderDemoList();
    });
    const libCourseEl = $('#libCourseFilter');
    if (libCourseEl) libCourseEl.addEventListener('change', (e) => {
      state.library.course = e.target.value || 'all';
      state.library.page = 1;
      renderDemoList();
    });
    const libSelectModeBtn = $('#libSelectModeBtn');
    if (libSelectModeBtn) libSelectModeBtn.addEventListener('click', () => {
      state.library.selecting = !state.library.selecting;
      renderDemoList();
    });
    const libSelectFilteredBtn = $('#libSelectFilteredBtn');
    if (libSelectFilteredBtn) libSelectFilteredBtn.addEventListener('click', () => {
      const filtered = filteredLibraryCards();
      if (!filtered.length) return;
      const sel = selectedLibrarySet();
      filtered.forEach((c) => sel.add(c.id));
      saveLibrarySelection();
      renderDemoList();
      toast(`已选中当前筛选的 ${filtered.length} 题`, 'i-check');
    });
    const libClearSelectedBtn = $('#libClearSelectedBtn');
    if (libClearSelectedBtn) libClearSelectedBtn.addEventListener('click', () => {
      selectedLibrarySet().clear();
      saveLibrarySelection();
      renderDemoList();
      toast('已清空已选题目', 'i-trash');
    });
    const libExportSelectedBtn = $('#libExportSelectedBtn');
    if (libExportSelectedBtn) libExportSelectedBtn.addEventListener('click', () => { exportSelectedCardsJson(); });
    const libExportSelectedJsBtn = $('#libExportSelectedJsBtn');
    if (libExportSelectedJsBtn) libExportSelectedJsBtn.addEventListener('click', () => { exportSelectedCardsJs(); });
    const demoListEl = $('#demoList');
    if (demoListEl) demoListEl.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      if (e.target.closest('[data-lib-select]')) return;
      const row = e.target.closest('.demo-row[data-preview-card]');
      if (!row) return;
      e.preventDefault();
      openBrowse({ cardId: row.dataset.previewCard });
    });
    const demoPill = $('#demoPill');
    if (demoPill) {
      demoPill.classList.toggle('is-off', !demoOn);
      const t = $('#demoPillText');
      if (t) t.textContent = demoOn ? '内置题库 · 实时计算' : '题库已关闭';
    }
    const libDemo = $('#libDemoCount');
    if (libDemo) libDemo.textContent = String(cardsNow.length);
    $$('[data-type-count]').forEach((el) => {
      const n = cardsNow.filter((c) => c.type === el.dataset.typeCount).length;
      el.textContent = n ? `${n} 张` : '0 张';
    });
    setText('#demoDeckTitle', demoOn ? `${scopeFull()} · ${cardsNow.length} 张` : '内置题库已关闭');

    renderResumeCard();
    refreshNavBadges();
  }

  function renderResumeCard() {
    const host = $('#resumeCard');
    if (!host) return;
    const s = state.session;
    if (!s || s.completed || !settings.demoMode) {
      host.classList.remove('has-session');
      host.innerHTML = `
        <div class="resume-empty">
          <div class="resume-icon"><svg class="icon"><use href="#i-play"/></svg></div>
          <div>
            <p class="kicker">NO SESSION YET · 还没开刷</p>
            <h3><span class="rich-only">今天还没开始</span><span class="simple-only">暂无进行中的练习</span></h3>
            <p class="rich-only">先用 3 张熟卡热手，再清到期复习。断点会精确停在当前卡、翻面状态和输入草稿。</p>
          </div>
          <button class="round-arrow dark" type="button" data-start-daily aria-label="开始今日任务"><svg class="icon"><use href="#i-arrow-right"/></svg></button>
        </div>`;
      return;
    }
    const item = s.items[s.pos] || s.items[s.items.length - 1];
    const card = getCard(item.cardId);
    if (!card) return;
    const warm = !!item.warmup;
    const phase = warm ? '热身' : ROUND_META[card.round].full;
    let stateText = '未作答';
    if (s.view === 'revealed') stateText = '已翻面，待评分';
    else if (s.selected && s.selected.length) stateText = card.multiple ? `已选 ${s.selected.length} 项，未提交` : '已选答案，未提交';
    else if (s.draft && s.draft.trim()) stateText = '草稿已保存';
    host.classList.add('has-session');
    host.innerHTML = `
      <div class="resume-live">
        <div class="resume-live-top">
          <span class="pill pill-vermilion"><span class="pulse-dot"></span>${s.paused ? '上次停在这里' : '任务进行中'}</span>
          <span class="micro">${esc(STORE.engineLabel.split(' · ')[0])} 已保存</span>
        </div>
        <h3>${esc(phase)} <i>/</i> 第 ${s.pos + 1} 张，共 ${s.items.length} 张</h3>
        <p class="resume-title">${esc(card.title)}</p>
        <div class="resume-meta">
          <span>${TYPE_META[card.type].label}</span>
          <span>${SUBJECTS[card.subject].short}</span>
          <span>${esc(stateText)}</span>
          ${item.retry ? '<span>错题回炉</span>' : ''}
        </div>
        <div class="resume-actions">
          <button class="btn btn-primary btn-sm" type="button" data-resume-session>继续刷题 <svg class="icon"><use href="#i-arrow-right"/></svg></button>
          <button class="btn btn-text btn-sm" type="button" data-discard-session>丢弃</button>
        </div>
      </div>`;
  }

  /* ───────────── 设置表单 ───────────── */
  function activeProfile() {
    if (!Array.isArray(settings.aiProfiles) || !settings.aiProfiles.length) return null;
    return settings.aiProfiles.find((p) => p.id === settings.activeProfileId) || settings.aiProfiles[0] || null;
  }
  function aiReady() {
    const p = activeProfile();
    return !!(settings.aiEnabled && p && p.apiKey && p.baseUrl);
  }
  function toggleValue(key) {
    if (key === 'typeShort') return typeEnabled('short');
    if (key === 'lowFreqOn') return lowFreqOn('mech');
    if (key === 'lowFreqPol') return lowFreqOn('pol');
    return !!settings[key];
  }
  /* 简答默写开关：关闭后简答卡不再强制打字，先在纸上/心里作答再翻面 */
  function dictationOn() { return settings.shortDictation !== false; }
  /* 题型开关：被关闭的题型不参与任何刷题（题库浏览仍可查看） */
  function typeEnabled(type) {
    const off = Array.isArray(settings.disabledTypes) ? settings.disabledTypes : [];
    return !off.includes(type);
  }
  /* 考频筛选三档（按科目独立）：all（全部）/ noLow（排除低频，仅滤 freq === '低'）/ highOnly（只背高频，仅刷 freq === '高'）
     settings.freqModeBySubject = { mech, pol }；机械与政治各存各的档位，互不影响。
     兼容旧存档：若没有 freqModeBySubject，init() 会把旧全局 freqMode / lowFreqOn 继承给两科。 */
  const FREQ_MODES = ['all', 'noLow', 'highOnly'];
  function subjectOfCard(c) { return c && c.subject === 'pol' ? 'pol' : 'mech'; }
  function subjectLabel(sub) { return sub === 'pol' ? '政治' : '机械'; }
  function scopeSubjects(scope = currentScope()) { return scope === 'mixed' ? ['mech', 'pol'] : [scope === 'pol' ? 'pol' : 'mech']; }
  function validFreqMode(m) { return FREQ_MODES.includes(m) ? m : null; }
  function freqModeFor(sub) {
    const subj = sub === 'pol' ? 'pol' : 'mech';
    const bySub = settings.freqModeBySubject;
    const m = validFreqMode(bySub && bySub[subj]);
    if (m) return m;
    const legacy = validFreqMode(settings.freqMode);
    if (legacy) return legacy;
    return settings.lowFreqOn === false ? 'noLow' : 'all';
  }
  function lowFreqOn(sub) { return freqModeFor(sub || 'mech') === 'all'; }
  function isLowFreqCard(c) { return !!(c && c.freq === '低'); }
  function cardAllowedInPractice(c) {
    if (!c || !typeEnabled(c.type)) return false;
    const m = freqModeFor(subjectOfCard(c));
    if (m === 'noLow') return c.freq !== '低';
    if (m === 'highOnly') return c.freq === '高';
    return true;
  }
  function practiceGuardReason(c) {
    if (!c) return '卡片不存在';
    if (!typeEnabled(c.type)) return `「${TYPE_META[c.type] ? TYPE_META[c.type].label : c.type}」题型已关闭；先在设置 → 刷题偏好里开启，再刷这张卡。`;
    const sub = subjectOfCard(c);
    const m = freqModeFor(sub);
    const sn = subjectLabel(sub);
    if (m === 'noLow' && isLowFreqCard(c)) return `「${sn}」低频题已排除：这张卡考频标「低」，切回${sn}「全部」或开启${sn}低频题后即可刷。`;
    if (m === 'highOnly' && c.freq !== '高') return `「${sn}」只背高频已开启：这张卡考频非「高」，切回${sn}「全部」或「排除低频」后即可刷。`;
    return null;
  }
  function practiceCards(list) {
    return (list || activeCards()).filter(cardAllowedInPractice);
  }
  function pruneCurrentSessionForFilters() {
    if (state.session && !state.session.completed) {
      const wasPaused = !!state.session.paused;
      const clean = sanitizeSession(state.session);
      if (clean) {
        clean.paused = wasPaused; // 过滤只裁剪队列；暂停状态保持不变，继续时从新队列的当前卡开始
        state.session = clean;
        flushSession();
      } else { state.session = null; STORE.del('session'); }
    }
  }
  function toggleType(type) {
    const cur = Array.isArray(settings.disabledTypes) ? settings.disabledTypes.slice() : [];
    const off = !cur.includes(type);
    settings.disabledTypes = off ? cur.concat(type) : cur.filter((t) => t !== type);
    saveSettings();
    pruneCurrentSessionForFilters();
    if (state.page === 'practice') renderPractice();
    const label = TYPE_META[type] ? TYPE_META[type].label : type;
    toast(off ? `已关闭「${label}」题型：刷题时不再出现，题库里仍可浏览。` : `已重新开启「${label}」题型。`, 'i-info');
  }
  function setFreqModeFor(sub, mode) {
    const subj = sub === 'pol' ? 'pol' : 'mech';
    if (!validFreqMode(mode)) return;
    const prev = freqModeFor(subj);
    settings.freqModeBySubject = {
      mech: freqModeFor('mech'),
      pol: freqModeFor('pol'),
      [subj]: mode
    };
    saveSettings();
    if (prev !== mode) {
      pruneCurrentSessionForFilters();
      if (state.page === 'practice') renderPractice();
      const sn = subjectLabel(subj);
      const other = subjectLabel(subj === 'mech' ? 'pol' : 'mech');
      const allOfSub = DEMO_CARDS.filter((c) => subjectOfCard(c) === subj);
      const lowN = allOfSub.filter(isLowFreqCard).length;
      const midN = allOfSub.filter((c) => c.freq === '中').length;
      const canN = allOfSub.filter(cardAllowedInPractice).length;
      const msg = mode === 'all'
        ? `已切到「${sn} · 全部」：该科可刷 ${canN} 张（含低频 ${lowN} 张），不影响${other}。`
        : mode === 'noLow'
          ? `已切到「${sn} · 排除低频」：滤掉${sn}低频 ${lowN} 张，该科可刷 ${canN} 张，不影响${other}，题库仍可浏览。`
          : `已切到「${sn} · 只背高频」：只刷${sn}考频「高」的 ${canN} 张（中频 ${midN}、低频 ${lowN} 张暂不刷），不影响${other}，题库仍可浏览。`;
      toast(msg, 'i-info');
    } else {
      syncSettingsUI();
    }
  }
  function setFreqMode(mode) { setFreqModeFor('mech', mode); }
  function setLowFreqOn(on, sub) { setFreqModeFor(sub || 'mech', on ? 'all' : 'noLow'); }
  function setIfNotActive(el, value) {
    if (el && document.activeElement !== el) el.value = value == null ? '' : String(value);
  }
  /* 「X 天过完一轮」预设：按当前范围未学新卡数倒推每日新学/复习上限/预算（为阶段切换与缓冲预留 3 天） */
  function roundPresetPlan() {
    const days = clamp(Math.round(Number(settings.roundDays) || 30), 3, 180);
    const cards = settings.demoMode ? activeCards() : [];
    const unseen = cards.filter((c) => !(state.scheduler[c.id] && state.scheduler[c.id].lastReviewAt)).length;
    const effDays = Math.max(1, days - 3);
    const rawNewCap = unseen > 0 ? Math.max(1, Math.ceil(unseen / effDays)) : 0;
    const newCap = Math.min(1000, rawNewCap);
    const reviewCap = Math.min(3000, Math.max(1000, newCap * 3));
    const budget = clamp(Math.ceil((newCap * 2.8 + 60) / 10) * 10, 20, 1440);
    const minDays = unseen > 0 ? Math.ceil(unseen / 1000) + 3 : 0;
    return { days, total: cards.length, unseen, rawNewCap, newCap, reviewCap, budget, minDays };
  }
  function maskKey(key) {
    if (!key) return '未填 Key';
    return key.length > 8 ? `Key · ••••${key.slice(-4)}` : 'Key · ••••';
  }

  function syncSettingsUI() {
    if (!settings) return;
    setIfNotActive($('#setExamDate'), settings.examDate || '');
    setIfNotActive($('#setBudget'), settings.defaultBudget);
    setIfNotActive($('#setNewCap'), settings.dailyNewCap);
    setIfNotActive($('#setReviewCap'), settings.dailyReviewCap);
    setIfNotActive($('#setRoundDays'), settings.roundDays || 30);
    {
      const rpHint = $('#roundPresetHint');
      if (rpHint) {
        const p = roundPresetPlan();
        if (!settings.demoMode || !p.total) rpHint.textContent = '题库开关已关闭：开启题库后可在这里按目标天数倒推每日额度。';
        else if (!p.unseen) rpHint.textContent = `当前范围（${scopeFull()}）${p.total} 张已全部学过一轮，不需要再排新学。`;
        else if (p.rawNewCap > 1000) rpHint.textContent = `当前范围（${scopeFull()}）还剩 ${p.unseen} 张未学：${p.days} 天太短了——每日新学上限 1000 张，算上 3 天阶段切换/缓冲至少要约 ${p.minDays} 天。把目标天数调到 ${p.minDays} 天以上再重排。`;
        else rpHint.textContent = `当前范围（${scopeFull()}）还剩 ${p.unseen} 张未学：按 ${p.days} 天过完一轮，建议每日新学 ${p.newCap} 张、复习上限 ${p.reviewCap} 张、预算 ${p.budget} 分钟（已预留 3 天用于阶段切换与缓冲）。`;
      }
    }
    setIfNotActive($('#setAiLimit'), settings.aiDailyLimit);
    [['mech', '[data-toggle="lowFreqOn"]'], ['pol', '[data-toggle="lowFreqPol"]']].forEach(([sub, sel]) => {
      const lfSw = $(sel);
      if (!lfSw || !lfSw.parentElement) return;
      const lEl = lfSw.parentElement.querySelector('strong');
      const sEl = lfSw.parentElement.querySelector('span');
      const sn = subjectLabel(sub);
      const other = subjectLabel(sub === 'mech' ? 'pol' : 'mech');
      const pool = DEMO_CARDS.filter((c) => subjectOfCard(c) === sub);
      const midN = pool.filter((c) => c.freq === '中').length;
      const lowN = pool.filter(isLowFreqCard).length;
      const highN = pool.filter((c) => c.freq === '高').length;
      if (lEl) lEl.textContent = `${sn} · 刷低频题（${sn}低频 ${lowN} 张）`;
      if (sEl) sEl.textContent = `${sn}题库共 ${pool.length} 张：高 ${highN}、中 ${midN}、低 ${lowN}。只作用于${sn}（不影响${other}）：关闭即「排除低频」，${sn}今日任务 / 顺序 / 乱序 / 多选专项 / 断点续刷只刷高 + 中频题；题库浏览仍显示全部题目。准备页还可切「只背高频」。`;
    });
    const demoSw = $('[data-toggle="demoMode"]');
    if (demoSw) {
      const labelEl = demoSw.parentElement && demoSw.parentElement.querySelector('strong');
      const spanEl = demoSw.parentElement && demoSw.parentElement.querySelector('span');
      if (labelEl) labelEl.textContent = `启用题库（两科共 ${DEMO_CARDS.length} 题）`;
      if (spanEl) spanEl.textContent = '关闭后今日任务与题库列表暂时显示为空；两科题库与学习记录都不删除，当前未完成的刷题保留为暂停断点';
    }

    $$('[data-retention]').forEach((btn) => {
      const on = Math.abs(Number(btn.dataset.retention) - Number(settings.retention)) < 0.001;
      btn.classList.toggle('is-active', on);
      btn.setAttribute('aria-checked', on ? 'true' : 'false');
    });
    $$('[data-toggle]').forEach((btn) => {
      const on = toggleValue(btn.dataset.toggle);
      btn.classList.toggle('is-on', on);
      btn.setAttribute('aria-checked', on ? 'true' : 'false');
    });
    $$('[data-theme-choice]').forEach((btn) => {
      const on = btn.dataset.themeChoice === settings.theme;
      btn.classList.toggle('is-active', on);
      btn.setAttribute('aria-checked', on ? 'true' : 'false');
    });
    $$('[data-density-choice]').forEach((btn) => {
      const on = btn.dataset.densityChoice === (settings.density === 'simple' ? 'simple' : 'rich');
      btn.classList.toggle('is-active', on);
      btn.setAttribute('aria-checked', on ? 'true' : 'false');
    });

    const aiPill = $('#aiStatusPill');
    const p = activeProfile();
    let aiText; let aiCls = 'pill';
    if (!settings.aiEnabled) { aiText = '总开关关闭 · 本地兜底'; aiCls += ' is-warn'; }
    else if (!p) { aiText = '未配置 · 本地兜底'; aiCls += ' is-warn'; }
    else if (!p.apiKey) { aiText = '缺少 Key · 本地兜底'; aiCls += ' is-warn'; }
    else { aiText = '已配置 · 自评优先'; aiCls += ' is-ok'; }
    if (aiPill) { aiPill.className = aiCls; aiPill.textContent = aiText; }
    const aiIdx = $('#aiIndexBadge');
    if (aiIdx) aiIdx.textContent = settings.aiEnabled ? '开' : '关';

    renderProfiles();
    renderBankSwitchRows();
    syncInstallUI();
  }

  function renderProfiles() {
    const host = $('#aiProfiles');
    if (!host) return;
    const list = Array.isArray(settings.aiProfiles) ? settings.aiProfiles : [];
    if (!list.length) {
      host.innerHTML = '<div class="profile-empty">还没有配置档。点“新增配置档”，填入任一 OpenAI 兼容接口即可。<br>Key 只保存在本机。</div>';
      return;
    }
    host.innerHTML = list.map((p) => {
      const active = p.id === settings.activeProfileId;
      return `<div class="profile-card ${active ? 'is-active' : ''}" role="button" tabindex="0" data-profile-select="${esc(p.id)}" aria-label="选择配置档 ${esc(p.name)}">
        <span class="radio-dot" aria-hidden="true"></span>
        <div class="profile-main">
          <strong>${esc(p.name || '未命名配置')} ${active ? '<em>当前配置</em>' : ''}</strong>
          <span class="profile-url">${esc(p.baseUrl || '未填 Base URL')} · ${esc(p.model || '未填模型')}</span>
        </div>
        <span class="profile-key">${esc(maskKey(p.apiKey))}</span>
        <div class="profile-actions">
          <button type="button" data-profile-edit="${esc(p.id)}">编辑</button>
          ${list.length > 1 ? `<button type="button" data-profile-delete="${esc(p.id)}">删除</button>` : ''}
        </div>
      </div>`;
    }).join('');
  }

  function renderPrompts() {
    const host = $('#promptList');
    if (!host) return;
    host.innerHTML = PROMPT_META.map((p, i) => `
      <details class="prompt-item" ${i === 0 ? 'open' : ''}>
        <summary><span class="prompt-tag">${p.tag}</span>${esc(p.label)}</summary>
        <div class="prompt-body">
          <textarea data-prompt-key="${p.key}" spellcheck="false" aria-label="${esc(p.label)}提示词">${esc(settings.prompts[p.key] || DEFAULT_PROMPTS[p.key] || '')}</textarea>
          <p class="prompt-hint">${esc(p.hint)} · 变量在真实调用时替换；保存到本机。</p>
        </div>
      </details>`).join('');
  }

  function syncInstallUI() {
    const btn = $('#installBtn');
    const title = $('#installTitle');
    const copy = $('#installCopy');
    if (!btn || !title || !copy) return;
    if (STORE.isAndroid) {
      title.textContent = 'Android 本地容器';
      copy.textContent = '当前由 Android WebView + SQLite 运行，界面与网页版共用同一套代码。';
      btn.textContent = 'Android 版';
      btn.disabled = true;
      return;
    }
    if (isStandalone()) {
      title.textContent = '已安装到主屏';
      copy.textContent = '当前正以独立窗口方式运行；数据保存在本机浏览器。';
      btn.textContent = '已安装';
      btn.disabled = true;
      return;
    }
    if (state.deferredPrompt) {
      title.textContent = '安装到主屏';
      copy.textContent = '可添加到主屏，独立窗口打开；数据保存在本机。';
      btn.textContent = '立即安装';
      btn.disabled = false;
      return;
    }
    title.textContent = '安装到主屏';
    copy.textContent = '在浏览器菜单里选择“安装应用 / 添加到主屏幕”即可创建桌面入口。';
    btn.textContent = '查看安装方法';
    btn.disabled = false;
  }

  /* ───────────── 雷达 / 周报 / 洞察（真实计算） ───────────── */
  /* 雷达标签折行：≤7 字保持一行；超长章名优先在「与 / 和 / 及 / 、」等连接处折成两行，避免文字溢出 380 宽的 viewBox */
  function wrapRadarLabel(name, maxChars = 7) {
    const s = String(name || '').trim();
    if (s.length <= maxChars) return [s];
    if (s.length > maxChars * 2) {
      const chunks = [];
      for (let i = 0; i < s.length; i += maxChars) chunks.push(s.slice(i, i + maxChars));
      return chunks;
    }
    let best = null;
    for (let i = 1; i < s.length; i++) {
      const ch = s[i];
      const punct = '、，, '.includes(ch);
      const connector = '与和及'.includes(ch);
      if (!punct && !connector) continue;
      const left = punct ? s.slice(0, i + 1) : s.slice(0, i);
      const right = punct ? s.slice(i + 1) : s.slice(i);
      if (!left || !right || left.length > maxChars || right.length > maxChars) continue;
      const score = Math.abs(left.length - right.length) + (punct ? 0.5 : 0);
      if (!best || score < best.score) best = { score, lines: [left, right] };
    }
    if (best) return best.lines;
    const mid = Math.ceil(s.length / 2);
    return [s.slice(0, mid), s.slice(mid)];
  }

  function drawRadar(svg, compact, radar) {
    if (!svg) return;
    const labels = (radar && radar.labels) || [];
    const mastery = (radar && radar.mastery) || labels.map(() => 0);
    const coverage = (radar && radar.coverage) || labels.map(() => 0);
    const cx = compact ? 110 : 190;
    const cy = compact ? 101 : 148;
    const R = compact ? 67 : 88;
    const n = labels.length;
    const pointFor = (value, i, radius) => {
      const angle = -Math.PI / 2 + i * 2 * Math.PI / n;
      const r = radius * clamp(Number(value) || 0, 0, 100) / 100;
      return [cx + r * Math.cos(angle), cy + r * Math.sin(angle)];
    };
    const polygon = (values, radius) => values.map((v, i) => pointFor(v, i, radius).map((x) => x.toFixed(1)).join(',')).join(' ');
    let html = '';
    [25, 50, 75, 100].forEach((level) => {
      html += `<polygon class="radar-grid" points="${polygon(new Array(n).fill(level), R)}"/>`;
    });
    for (let i = 0; i < n; i++) {
      const p = pointFor(100, i, R);
      html += `<line class="radar-axis" x1="${cx}" y1="${cy}" x2="${p[0].toFixed(1)}" y2="${p[1].toFixed(1)}"/>`;
    }
    html += `<polygon class="radar-coverage" points="${polygon(coverage, R)}"/>`;
    html += `<polygon class="radar-mastery" points="${polygon(mastery, R)}"/>`;
    mastery.forEach((v, i) => {
      const p = pointFor(v, i, R);
      html += `<circle class="radar-dot" cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="${compact ? 2.2 : 3}"/>`;
    });
    if (!compact) {
      // 标签全部画在 0 0 380 300 的 viewBox 内：章名（最多两行）+ 百分比单独一行，
      // 左右锚定后再按最长行宽收进边界，避免 overflow:visible 时文字顶出雷达卡片。
      const VIEW_W = 380;
      const VIEW_H = 300;
      const FONT_MAX_CHARS = 7;
      const LABEL_FONT = 11.5;
      const LINE_H = 12.5;
      const LABEL_R = R + 24;
      labels.forEach((label, i) => {
        const angle = -Math.PI / 2 + i * 2 * Math.PI / n;
        const cosA = Math.cos(angle);
        const sinA = Math.sin(angle);
        const anchor = Math.abs(cosA) < 0.2 ? 'middle' : (cosA > 0 ? 'start' : 'end');
        const nameLines = wrapRadarLabel(label, FONT_MAX_CHARS);
        const lines = nameLines.concat([`${Math.round(mastery[i])}%`]);
        const blockH = lines.length * LINE_H;
        const lx = cx + LABEL_R * cosA;
        const ly = cy + LABEL_R * sinA;
        let firstY;
        if (Math.abs(cosA) < 0.2) {
          firstY = sinA < 0 ? ly - 4 - (lines.length - 1) * LINE_H : ly + 11;
        } else {
          firstY = ly - blockH / 2 + 9;
        }
        // 垂直方向也收进 viewBox，防止超长章名在顶部/底部被裁切
        firstY = clamp(firstY, 11, VIEW_H - 3 - (lines.length - 1) * LINE_H);
        const maxChars = Math.max(...nameLines.map((t) => t.length), 3);
        const maxW = maxChars * LABEL_FONT;
        let x = lx;
        if (anchor === 'start') x = Math.min(x, VIEW_W - 2 - maxW);
        else if (anchor === 'end') x = Math.max(x, 2 + maxW);
        lines.forEach((text, k) => {
          const isPct = k === lines.length - 1;
          html += `<text class="${isPct ? 'radar-pct' : 'radar-label'}" data-label="${i}" x="${x.toFixed(1)}" y="${(firstY + k * LINE_H).toFixed(1)}" text-anchor="${anchor}">${esc(text)}</text>`;
        });
      });
    }
    svg.innerHTML = html;
  }

  function currentReport(now = new Date(), cardsOverride) {
    return ENGINE.buildReport({ cards: cardsOverride || activeCards(), scheduler: state.scheduler, revlog: state.revlog, settings, progress: state.progress, now });
  }

  function drawRadars() {
    const report = currentReport();
    drawRadar($('#mechRadar'), false, report.radar);
    const full = currentReport(new Date(), settings.demoMode ? DEMO_CARDS : []);
    drawRadar($('#mechMiniRadar'), true, full.radar);
  }

  function refreshLibrary() {
    const cards = activeCards();
    $$('[data-type-count]').forEach((el) => {
      const n = cards.filter((c) => c.type === el.dataset.typeCount).length;
      el.textContent = n ? `${n} 张` : '0 张';
    });
    const deckTitle = $('#demoDeckTitle');
    if (deckTitle) deckTitle.textContent = settings.demoMode ? `${scopeFull()} · ${cards.length} 张` : '题库开关已关闭';
    const chapters = new Set(cards.map((c) => c.chapter).filter(Boolean));
    const sections = new Set(cards.map((c) => c.section).filter(Boolean));
    const putTxt = (sel, v) => { const el = $(sel); if (el) el.textContent = v; };
    putTxt('#libDemoCount', String(cards.length));
    putTxt('#libMechCount', String(settings.demoMode ? bankCards('mech').length : 0));
    putTxt('#libTypeKinds', String(new Set(cards.map((c) => c.type)).size));
    putTxt('#libCurScopeHint', settings.demoMode ? scopeFull() : '题库开关已关闭');
    putTxt('#libChapterStat', settings.demoMode ? `${chapters.size} / ${sections.size}` : '0 / 0');
    renderDemoList();
    const pending = $('#libPendingCount');
    if (pending) pending.textContent = '0';
  }

  /* ───────────── 洞察页（全部由 revlog + FSRS 实时计算） ───────────── */
  function weeklyChartSvg(series, opts = {}) {
    const gid = opts.gradId || 'weeklyFill';
    const n = Math.max(1, series.length);
    const xs = series.map((_, i) => 42 + i * (516 / Math.max(1, n - 1)));
    const yFor = (m) => 160 - clamp(m, 0, 1) * 120;
    const pts = series.map((d, i) => [xs[i], yFor(d.mastery)]);
    const line = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ');
    const area = `${line} L${xs[n - 1].toFixed(1)},160 L42,160 Z`;
    const last = pts[n - 1] || [558, 160];
    const flagX = clamp(last[0] - 29, 34, 551);
    const flagY = clamp(last[1] - 32, 14, 148);
    const lastPct = series.length ? Math.round(series[n - 1].mastery * 100) : 0;
    const grid = [0, 25, 50, 75, 100].map((v) => {
      const y = yFor(v / 100).toFixed(1);
      return `<line x1="34" y1="${y}" x2="580" y2="${y}"/>`;
    }).join('');
    const axis = [0, 25, 50, 75, 100].map((v) => {
      const y = yFor(v / 100).toFixed(1);
      return `<text x="24" y="${(Number(y) + 3.5).toFixed(1)}" text-anchor="end">${v}</text>`;
    }).join('');
    const xsText = series.map((d, i) => `<text x="${xs[i].toFixed(1)}" y="182" text-anchor="middle">${esc(d.label)}</text>`).join('');
    const dots = pts.map((p, i) => `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="${i === n - 1 ? 5.5 : 4}"/>`).join('');
    return `<svg class="line-chart" viewBox="0 0 600 190" role="img" aria-label="最近 7 天掌握度变化折线图">
      <defs><linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="chart-area-top"/><stop offset="1" class="chart-area-bottom"/></linearGradient></defs>
      <g class="chart-grid">${grid}</g>
      <g class="chart-axis">${axis}</g>
      <line x1="34" y1="100" x2="580" y2="100" class="chart-target"/><text x="578" y="94" text-anchor="end" class="chart-target-label">阶段目标 50%</text>
      <path d="${area}" fill="url(#${gid})"/>
      <path d="${line}" class="chart-line"/>
      <g class="chart-dots">${dots}</g>
      <g class="chart-x">${xsText}</g>
      <g class="chart-flag"><rect x="${flagX.toFixed(1)}" y="${flagY.toFixed(1)}" width="58" height="26" rx="13"/><text x="${(flagX + 29).toFixed(1)}" y="${(flagY + 17).toFixed(1)}" text-anchor="middle">${lastPct}%</text></g>
    </svg>`;
  }

  function renderInsights() {
    const report = currentReport();
    const host = $('#insightBody');
    if (!host) return;
    const cur = Math.round(report.currentMastery * 100);
    const past = Math.round(report.pastMastery * 100);
    const delta = Math.round(report.masteryDelta * 100);
    const deltaCls = delta > 0 ? 'up' : (delta < 0 ? 'down' : 'flat');
    const deltaTxt = `${delta > 0 ? '+' : ''}${delta}%`;
    const hole = report.biggestHole;
    const holeTitle = hole ? `${(hole.chapter || '').split(' · ').pop() || '当前卡'}：${hole.point}` : '还没有明显的漏洞';
    const holeCopy = hole
      ? `近 7 天 Again ${hole.agains} 次、错题 ${hole.wrongs} 次，当前掌握度 ${Math.round(hole.mastery * 100)}%（${hole.stateLabel}）。`
      : '先完成今天的新学或复习，系统会从 Again 最多、掌握度最低的卡片里找出最大漏洞。';
    const holeMasteryPct = hole ? Math.round(hole.mastery * 100) : 0;
    const accuracyPct = Math.round((report.accuracy || 0) * 100);
    const politics = report.politics;
    const minpack = report.minimalPack;
    const series = report.weeklySeries;
    const trendText = report.weekEvents
      ? (delta > 0 ? '掌握度在往上走，但还没到安全线' : (delta < 0 ? '掌握度回落了，先补最大漏洞' : '掌握度暂时持平，继续按计划走'))
      : '等第一轮作答后，周报才开始有曲线';
    const radarMechCards = report.radar.cardCounts.reduce((a, b) => a + b, 0);
    const radarNote = radarMechCards
      ? (report.radar.coverage.some((v, i) => v > report.radar.mastery[i] + 15)
        ? '覆盖率跑在掌握度前面：优先补「传动」与尚未摸过的章节。'
        : '覆盖率与掌握度一起看：有卡但没掌握的章节，才是下一步要补的。')
      : '机械还没有考点数据；开始刷题后，这张图会按章节实时更新。';
    const miniTitles = (report.minimalPack.sections || []).map((sec) => `${sec.title} ${sec.cards.length} 张`).join(' · ');

    host.innerHTML = `
      <div class="insight-top">
        <section class="card weekly-card">
          <header class="card-head">
            <div><p class="kicker">WEEKLY · 本周周报</p><h2><span class="rich-only">${esc(trendText)}</span><span class="simple-only">本周掌握度</span></h2></div>
            <span class="delta ${deltaCls}"><svg class="icon"><use href="#i-arrow-up-right"/></svg>${deltaTxt}</span>
          </header>
          <div class="weekly-chart-wrap">${weeklyChartSvg(series)}</div>
          ${(() => {
            const subs = report.bySubject || {};
            const keys = ['mech', 'pol'].filter((k) => subs[k] && subs[k].cardCount);
            if (keys.length < 2) return '';
            const metaMap = { mech: { name: '机械工程基础曲线', colorCls: 'sub-mech' }, pol: { name: '政治复习曲线', colorCls: 'sub-pol' } };
            return `<div class="subject-curves" aria-label="各学科独立复习曲线">${keys.map((k) => {
              const b = subs[k]; const pct = Math.round(b.currentMastery * 100); const d = Math.round(b.delta * 100);
              return `<div class="subject-curve ${metaMap[k].colorCls}"><div class="subject-curve-head"><strong>${metaMap[k].name}</strong><span>${pct}% <small>${d >= 0 ? '+' : ''}${d}%</small></span></div>${weeklyChartSvg(b.series || series, { gradId: 'weeklyFill_' + k })}<p class="subject-curve-foot">本周作答 ${b.weekEvents} 次 · Again ${b.weekAgain} 次 · 已学 ${b.seenCards}/${b.cardCount} 张</p></div>`;
            }).join('')}</div>`;
          })()}
          <div class="weekly-figures">
            <div><span>本周掌握度</span><strong>${cur}%</strong><small>上周 ${past}%</small></div>
            <div><span>有效作答</span><strong>${report.weekEvents}</strong><small>本周 · 新学 ${report.weekNew} 张</small></div>
            <div><span>正确率</span><strong>${accuracyPct}%</strong><small>目标保持率 ${Math.round(report.retention * 100)}%</small></div>
            <div><span>最大漏洞</span><strong class="text-warn is-text" title="${hole ? esc(hole.shortPoint) : ''}">${hole ? esc(hole.shortPoint) : '暂无'}</strong><small>${hole ? `Again ${hole.agains} 次 / 错题 ${hole.wrongs} 次` : '还没有足够记录'}</small></div>
          </div>
        </section>
        <section class="card radar-card">
          <header class="card-head"><div><p class="kicker">MECHANICS · 章节雷达</p><h2>掌握度 × 考点覆盖率</h2></div></header>
          <div class="radar-wrap"><svg id="mechRadar" class="radar-svg" viewBox="0 0 380 300" role="img" aria-label="机械工程基础六个章节的掌握度与考点覆盖率雷达图"></svg></div>
          <div class="radar-legend"><span><i class="lg-dot steel"></i>章节掌握度</span><span><i class="lg-dash"></i>考点覆盖率</span></div>
          <p class="radar-note">${esc(radarNote)}</p>
        </section>
      </div>
      <div class="insight-grid">
        <section class="card vuln-card">
          <p class="kicker">BIGGEST HOLE · 最大漏洞</p>
          <div class="vuln-title-row"><h2>${esc(holeTitle)}</h2><span class="mastery-chip">掌握 ${holeMasteryPct}%</span></div>
          <div class="meter"><i style="width:${holeMasteryPct}%"></i></div>
          <div class="compare-row">
            <div class="compare-item"><span class="compare-tag">近期表现</span><strong>Again ${hole ? hole.agains : 0} 次 · 错题 ${hole ? hole.wrongs : 0} 次</strong><small>${esc(holeCopy)}</small></div>
            <div class="compare-item"><span class="compare-tag hot">下一步</span><strong>${hole ? '先能复述，再谈熟练' : '先完成今日任务'}</strong><small>${esc(hole ? `先做对比卡，再用简答把「${hole.shortPoint}」写出来；隔天按 FSRS 到期再复习。` : '有了作答记录后，这里会自动给出漏洞与练法。')}</small></div>
          </div>
          <p class="advice-note"><svg class="icon"><use href="#i-spark"/></svg><span><strong>下周建议：</strong>${esc(report.suggestions[0] ? report.suggestions[0].desc : '按计划完成每日任务即可。')}</span></p>
        </section>
        <section class="card politics-card">
          <p class="kicker">POLITICS · 多选与帽子题</p>
          <h2>失分拆开看，才知道补哪</h2>
          <div class="politics-stats">
            <div><strong>${politics.omissions}</strong><span>漏选</span><small>正确答案没选全</small></div>
            <div><strong>${politics.wrongPicks}</strong><span>错选</span><small>选了错误选项</small></div>
            <div><strong>${politics.expired}</strong><span>时政过期</span><small>需要复核</small></div>
          </div>
          <div class="hat-compare">
            <div><span>根本政治制度</span><strong>人民代表大会制度</strong></div>
            <div><span>基本政治制度</span><strong>政协 · 民族区域自治 · 基层群众自治</strong></div>
          </div>
          <div class="tag-row"><span class="tag tag-pol">帽子题易混对比卡</span><span class="tag tag-pol">漏选 / 错选分开记</span><span class="tag tag-pol">时政时效标记</span></div>
        </section>
        <section class="card minpack-card">
          <p class="kicker">LAST 24 HOURS · 考前最小包</p>
          <h2>只带最值钱的东西上考场</h2>
          <ul class="minpack-list">
            ${(minpack.sections || []).map((sec, i) => `<li><span>0${i + 1}</span><div><strong>${esc(sec.title)}</strong><small>${sec.cards.length} 张 · ${esc(sec.cards[0] ? sec.cards[0].title : '')}</small></div><em>${Math.max(1, Math.round(sec.cards.length * 0.8))}′</em></li>`).join('') || '<li><span>—</span><div><strong>暂无卡片</strong><small>开启题库并作答后生成</small></div><em>—</em></li>'}
          </ul>
          <button class="btn btn-primary btn-block" type="button" id="exportMinpackBtn"><svg class="icon"><use href="#i-download"/></svg>导出 PDF 打印</button>
          <p class="micro center">共 ${minpack.cardCount} 张 · 约 ${minpack.estimatedMinutes} 分钟；${minpack.cardCount ? '按到期、公式、帽子对比与低掌握度实时生成。' : '题库为空时无法生成。'}</p>
        </section>
      </div>
      <section class="card next-week-card">
        <div class="next-week-head"><p class="kicker">NEXT WEEK · 下周建议</p><h2>三件事，按顺序做</h2><p>${esc(report.weekEvents ? `本周作答 ${report.weekEvents} 次，活跃 ${report.activeDays} 天；别贪多，完成这三件。` : '还没开始作答；先把第一轮跑起来，建议会自动变成针对性的。')}</p></div>
        <ol class="advice-list">
          ${report.suggestions.slice(0, 3).map((sg, i) => `<li><span>0${i + 1}</span><div><strong>${esc(sg.title)}</strong><p>${esc(sg.desc)}</p></div><em>${esc(sg.est)}</em></li>`).join('')}
        </ol>
      </section>`;
    drawRadar($('#mechRadar'), false, report.radar);
    const btn = $('#exportMinpackBtn');
    if (btn) btn.addEventListener('click', () => exportMinimalPackPdf());
  }

  function refreshInsightsVisibility() {
    const demoOn = !!settings.demoMode;
    const hasCards = activeCards().length > 0;
    const on = demoOn && hasCards;
    const body = $('#insightBody');
    const empty = $('#insightEmpty');
    const badge = $('#insightDemoBadge');
    if (body) body.hidden = !on;
    if (empty) {
      empty.hidden = on;
      if (!on) {
        const h = empty.querySelector('h2');
        const copy = empty.querySelector('p');
        const btn = empty.querySelector('button');
        if (!demoOn) {
          if (h) h.textContent = '题库开关已关闭';
          if (copy) copy.textContent = '周报、章节雷达和考前最小包按题库与作答记录自动生成。当前题库开关已关闭（题目与学习记录均保留）。';
          if (btn) { btn.hidden = false; btn.textContent = '去开启题库'; }
        } else {
          if (h) h.textContent = '该范围暂无题目';
          if (copy) copy.textContent = `「${scopeFull()}」题库暂无题目，周报与雷达暂时无法生成。可在顶部切回有题的范围。`;
          if (btn) btn.hidden = true;
        }
      }
    }
    if (badge) { badge.hidden = !on; badge.textContent = `内置题库 · ${SCOPE_META[currentScope()].label}`; }
    if (on) renderInsights();
  }

  const LIB_PAGE_SIZE = 50;
  const LIB_VIEW_TYPES = ['all', 'multi', 'choice', 'judge', 'fill', 'short', 'image', 'formula'];
  let lastLibViewSnapshot = '';

  function libraryViewSnapshot() {
    return {
      query: String(state.library.query || ''),
      type: LIB_VIEW_TYPES.includes(state.library.type) ? state.library.type : 'all',
      chapter: String(state.library.chapter || ''),
      course: String(state.library.course || 'all'),
      page: Math.max(1, Math.round(Number(state.library.page) || 1))
    };
  }

  // 题库浏览状态（搜索词 / 题型 / 章节 / 课程 / 页码）持久化到本机存储，重开页面或 App 后恢复
  function persistLibraryView() {
    const snap = libraryViewSnapshot();
    const key = JSON.stringify(snap);
    if (key === lastLibViewSnapshot) return;
    lastLibViewSnapshot = key;
    STORE.set('libView', Object.assign({}, snap, { updatedAt: Date.now() }));
  }

  function restoreLibraryView(saved) {
    if (!saved || typeof saved !== 'object') { lastLibViewSnapshot = ''; return; }
    state.library.query = typeof saved.query === 'string' ? saved.query : '';
    state.library.type = LIB_VIEW_TYPES.includes(saved.type) ? saved.type : 'all';
    state.library.chapter = typeof saved.chapter === 'string' ? saved.chapter : '';
    state.library.course = typeof saved.course === 'string' && saved.course ? saved.course : 'all';
    state.library.page = Math.max(1, Math.round(Number(saved.page) || 1));
    lastLibViewSnapshot = JSON.stringify(libraryViewSnapshot());
  }

  function filteredLibraryCards() {
    const cards = activeCards();
    const q = String(state.library.query || '').trim().toLowerCase();
    const type = state.library.type || 'all';
    const chapter = state.library.chapter || '';
    const course = state.library.course || 'all';
    return cards.filter((c) => {
      if (course !== 'all' && ENGINE.cardCourse(c) !== course) return false;
      if (chapter && (c.chapter || '') !== chapter) return false;
      if (type === 'multi') { if (!(c.type === 'choice' && c.multiple)) return false; }
      else if (type === 'choice') { if (!(c.type === 'choice' && !c.multiple)) return false; }
      else if (type !== 'all' && c.type !== type) return false;
      if (q) {
        const hay = [c.title, c.stem, c.point, c.code, c.chapter, c.section, c.answer, (c.tags || []).join(' '), (c.options || []).map((o) => o.text).join(' ')].join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  /* ───────────── 题库选题与导出 JSON ───────────── */
  function selectedLibrarySet() {
    if (!(state.library.selected instanceof Set)) state.library.selected = new Set();
    return state.library.selected;
  }
  function selectedLibraryCards() {
    const sel = selectedLibrarySet();
    if (!sel.size) return [];
    return BANK.cards.filter((c) => sel.has(c.id));
  }
  function updateLibrarySelectBar(filteredCards, visible = true) {
    const bar = $('#libSelectBar');
    if (bar) bar.hidden = !visible;
    if (!visible) return;
    const selecting = !!state.library.selecting;
    const sel = selectedLibrarySet();
    const list = $('#demoList');
    const btn = $('#libSelectModeBtn'), label = $('#libSelectModeLabel'), hint = $('#libSelectHint'), actions = $('#libSelectActions');
    const countEl = $('#libSelectedCount'), filteredBtn = $('#libSelectFilteredBtn'), clearBtn = $('#libClearSelectedBtn'), exportBtn = $('#libExportSelectedBtn'), exportJsBtn = $('#libExportSelectedJsBtn');
    if (btn) { btn.classList.toggle('is-active', selecting); btn.setAttribute('aria-pressed', selecting ? 'true' : 'false'); }
    if (label) label.textContent = selecting ? '退出选题' : '选题导出';
    if (hint) hint.hidden = selecting;
    if (actions) actions.hidden = !selecting;
    if (list) list.classList.toggle('is-selecting', selecting);
    if (countEl) countEl.textContent = `已选 ${sel.size} 题`;
    const filtered = Array.isArray(filteredCards) ? filteredCards : [];
    if (filteredBtn) {
      const allFiltered = filtered.length > 0 && filtered.every((c) => sel.has(c.id));
      filteredBtn.disabled = !filtered.length || allFiltered;
      filteredBtn.textContent = !filtered.length ? '全选当前筛选（0）' : allFiltered ? `当前筛选已全选（${filtered.length}）` : `全选当前筛选（${filtered.length}）`;
    }
    if (clearBtn) clearBtn.disabled = sel.size === 0;
    if (exportBtn) exportBtn.disabled = sel.size === 0;
    if (exportJsBtn) exportJsBtn.disabled = sel.size === 0;
  }
  function toggleLibrarySelected(id) {
    const sel = selectedLibrarySet();
    if (sel.has(id)) sel.delete(id); else sel.add(id);
    saveLibrarySelection();
  }
  let libSelSaveWarned = false;
  function saveLibrarySelection() {
    const ids = Array.from(selectedLibrarySet());
    STORE.set('libSelected', { ids, updatedAt: Date.now() }).then((ok) => {
      if (ok === false) {
        if (!libSelSaveWarned) { libSelSaveWarned = true; toast('已选题目状态保存失败：本机存储不可写', 'i-info'); }
      } else { libSelSaveWarned = false; }
    }).catch(() => {});
  }
  let libExportLockUntil = 0;
  function beginLibExport() {
    const now = Date.now();
    if (now < libExportLockUntil) return false;
    libExportLockUntil = now + 700;
    return true;
  }
  async function exportSelectedCardsJson() {
    const cards = selectedLibraryCards();
    if (!cards.length) { toast('还没有选中的题目：先点「选题导出」再勾选题目。', 'i-info'); return; }
    if (!beginLibExport()) return; // 防连点/双击：700ms 内重复点击只导出一次，避免同时生成多个文件
    const subjects = new Set(cards.map((c) => c.subject));
    const now = new Date();
    const p2 = (n) => String(n).padStart(2, '0');
    const stamp = `${now.getFullYear()}${p2(now.getMonth() + 1)}${p2(now.getDate())}-${p2(now.getHours())}${p2(now.getMinutes())}${p2(now.getSeconds())}`;
    const payload = {
      schema: 'huilu.bank.v1',
      name: '回炉 · 已选题目',
      subject: subjects.size === 1 ? Array.from(subjects)[0] : 'mixed',
      version: BANK.version || '',
      description: `从回炉内置题库导出的已选题目，共 ${cards.length} 张，按原题库顺序并保留原始字段（可直接合并回 bank.js）。`,
      exportedAt: now.toISOString(),
      count: cards.length,
      cards
    };
    const filename = `回炉-已选题目-${cards.length}题-${stamp}.json`;
    await downloadFile(filename, 'application/json', JSON.stringify(payload, null, 2));
  }
  /* 导出为单个 JS 大文件：与 huilu-pwa/bank.js 完全同构（window.HuiluBank + module.exports），可直接当 bank.js 使用 */
  function buildSelectedBankJs(cards, now) {
    const cnt = { 高: 0, 中: 0, 低: 0 };
    let mechN = 0, polN = 0;
    cards.forEach((c) => {
      cnt[c.freq] = (cnt[c.freq] || 0) + 1;
      if (c.subject === 'mech') mechN += 1; else if (c.subject === 'pol') polN += 1;
    });
    const version = BANK.version || '';
    const lines = cards.map((c) => '    ' + JSON.stringify(c)).join(',\n');
    return [
      '/* ═══════════════════════════════════════════════════════════════',
      '   回炉 Huilu · 导出题库（已选题目）',
      `   从内置题库导出 ${cards.length} 张已选题目（机械 ${mechN} 张 / 政治 ${polN} 张）；考频 高 ${cnt.高} / 中 ${cnt.中} / 低 ${cnt.低}。`,
      `   按原题库顺序保留完整原始字段；导出时间 ${now.toISOString()}；来源题库版本 ${version}。`,
      '   格式与 huilu-pwa/bank.js 相同（huilu.bank.v1，window.HuiluBank / module.exports），可直接作为 bank.js 使用，或用 require() 读取。',
      '   ═══════════════════════════════════════════════════════════════ */',
      '(function (root) {',
      "  'use strict';",
      '',
      '  const cards = [',
      lines,
      '  ];',
      '',
      '  /* 两个科目各自成库：独立的卡片集合、章节/小节结构，互不混用。 */',
      '  function makeBank(id, name, short, list) {',
      '    const chapters = [];',
      '    list.forEach((c) => {',
      '      let ch = chapters.find((x) => x.name === c.chapter);',
      '      if (!ch) { ch = { name: c.chapter, sections: [], count: 0 }; chapters.push(ch); }',
      '      ch.count += 1;',
      "      const sec = c.section || '未分小节';",
      '      if (!ch.sections.includes(sec)) ch.sections.push(sec);',
      '    });',
      '    return {',
      '      id, name, short, cards: list, chapters,',
      '      stats: { cards: list.length, chapters: chapters.length, sections: chapters.reduce((n, ch) => n + ch.sections.length, 0) }',
      '    };',
      '  }',
      "  const mechCards = cards.filter((c) => c.subject === 'mech');",
      "  const polCards = cards.filter((c) => c.subject === 'pol');",
      '  const banks = {',
      "    mech: makeBank('mech', '机械工程基础', '机械', mechCards),",
      "    pol: makeBank('pol', '政治', '政治', polCards)",
      '  };',
      '  const bank = {',
      "    schema: 'huilu.bank.v1',",
      "    name: '回炉 · 已选题目',",
      `    version: ${JSON.stringify(version)},`,
      `    description: ${JSON.stringify(`从回炉内置题库导出的已选题目，共 ${cards.length} 张，按原题库顺序并保留原始字段。`)},`,
      '    cards,',
      '    banks,',
      '    getBank(id) { return banks[id] || null; }',
      '  };',
      '',
      '  root.HuiluBank = bank;',
      "  if (typeof module !== 'undefined' && module.exports) module.exports = bank;",
      "})(typeof window !== 'undefined' ? window : globalThis);",
      ''
    ].join('\n');
  }
  async function exportSelectedCardsJs() {
    const cards = selectedLibraryCards();
    if (!cards.length) { toast('还没有选中的题目：先点「选题导出」再勾选题目。', 'i-info'); return; }
    if (!beginLibExport()) return; // 防连点/双击
    const now = new Date();
    const p2 = (n) => String(n).padStart(2, '0');
    const stamp = `${now.getFullYear()}${p2(now.getMonth() + 1)}${p2(now.getDate())}-${p2(now.getHours())}${p2(now.getMinutes())}${p2(now.getSeconds())}`;
    const text = buildSelectedBankJs(cards, now);
    const filename = `回炉-已选题目-${cards.length}题-${stamp}.js`;
    await downloadFile(filename, 'application/javascript', text);
  }

  function renderBankEntries(cards) {
    const host = $('#bankEntries');
    if (!host) return;
    const metaEl = $('#libPortalMeta');
    if (!settings.demoMode) {
      if (metaEl) metaEl.textContent = '0 题 · 题库开关已关闭';
      host.innerHTML = '<p class="portal-empty">题库开关已关闭，暂无可浏览题目；可在「设置 → 题库与本地数据」重新开启。</p>';
      return;
    }
    if (!cards.length) {
      state.library.chapter = '';
      if (metaEl) metaEl.textContent = `0 题 · ${SCOPE_META[currentScope()].label}暂无题目`;
      host.innerHTML = `<p class="portal-empty">「${esc(scopeFull())}」题库暂无题目；可在顶部切回机械工程基础或混合刷题。</p>`;
      return;
    }
    const groups = new Map();
    cards.forEach((c) => {
      const key = c.chapter || '未分章节';
      if (!groups.has(key)) groups.set(key, { chapter: key, count: 0, sections: new Set(), learned: 0 });
      const g = groups.get(key);
      g.count += 1;
      if (c.section) g.sections.add(c.section);
      const st = state.scheduler[c.id];
      if (st && st.lastReviewAt) g.learned += 1;
    });
    const secTotal = new Set(cards.map((c) => c.section).filter(Boolean)).size;
    if (metaEl) metaEl.textContent = `${cards.length} 题 · ${groups.size} 章 / 模块 · ${secTotal} 个小节`;
    if (state.library.chapter && !groups.has(state.library.chapter)) state.library.chapter = '';
    const active = state.library.chapter;
    host.innerHTML = [
      `<button class="chapter-entry entry-all ${active ? '' : 'is-active'}" type="button" data-lib-chapter="" aria-pressed="${!active}">
        <span class="ce-name">全部章节</span><small>${cards.length} 题 · ${groups.size} 章 / 模块</small></button>`,
      ...Array.from(groups.values()).map((g) => {
        const on = active === g.chapter;
        const short = g.chapter.split(' · ').slice(1).join(' · ') || g.chapter;
        const subjectShort = /^政治/.test(g.chapter) ? '政治' : '机械';
        return `<button class="chapter-entry ${on ? 'is-active' : ''}" type="button" data-lib-chapter="${esc(g.chapter)}" aria-pressed="${on}">
          <span class="ce-name">${esc(short)}</span><small>${subjectShort} · ${g.count} 题 · ${g.sections.size} 小节${g.learned ? ` · 已学 ${g.learned}` : ''}</small></button>`;
      })
    ].join('');
  }

  function renderDemoList() {
    const list = $('#demoList');
    const empty = $('#demoEmpty');
    if (!list || !empty) return;
    const allCards = activeCards();
    renderBankEntries(allCards);
    const toolbar = $('.lib-toolbar');
    const searchEl = $('#libSearch');
    const typeEl = $('#libTypeFilter');
    const resultEl = $('#libResultCount');
    const pager = $('#libPager');
    if (toolbar) toolbar.classList.toggle('is-disabled', !settings.demoMode || !allCards.length);
    if (searchEl && document.activeElement !== searchEl) searchEl.value = state.library.query || '';
    if (typeEl && document.activeElement !== typeEl) typeEl.value = state.library.type || 'all';
    const courseEl = $('#libCourseFilter');
    if (courseEl) {
      const coursesInScope = Array.from(new Set(allCards.map((c) => ENGINE.cardCourse(c)).filter((c) => c !== 'mech-basic' && c !== 'pol' && c !== 'other')));
      if (!coursesInScope.length) {
        courseEl.hidden = true;
        if (state.library.course && state.library.course !== 'all') state.library.course = 'all';
      } else {
        courseEl.hidden = false;
        const labelOf = { mao: '毛概', xi: '习概', 'mech-basic': '机械工程基础', pol: '政治（未分课程）' };
        const curCourse = state.library.course || 'all';
        const opts = [`<option value="all">全部课程</option>`].concat(coursesInScope.sort().map((k) => `<option value="${esc(k)}" ${curCourse === k ? 'selected' : ''}>${esc(labelOf[k] || k)}</option>`));
        if (courseEl.innerHTML !== opts.join('')) courseEl.innerHTML = opts.join('');
        if (document.activeElement !== courseEl) courseEl.value = curCourse;
      }
    }
    if (!settings.demoMode) {
      updateLibrarySelectBar(null, false);
      list.innerHTML = '';
      list.hidden = true;
      empty.hidden = false;
      if (pager) { pager.hidden = true; pager.innerHTML = ''; }
      if (resultEl) resultEl.textContent = '题库已关闭';
      const summary = empty.querySelector('strong');
      const copy = empty.querySelector('p');
      const btn = empty.querySelector('button');
      if (summary) summary.textContent = '题库开关已关闭';
      if (copy) copy.textContent = '可在设置「题库与本地数据」重新开启题库。';
      if (btn) btn.textContent = '恢复题库';
      return;
    }
    if (!allCards.length) {
      updateLibrarySelectBar([], true);
      list.hidden = false;
      empty.hidden = true;
      if (pager) { pager.hidden = true; pager.innerHTML = ''; }
      if (resultEl) resultEl.textContent = '0 题';
      const mechNow = bankCards('mech');
      const polNow = bankCards('pol');
      const mechChNow = new Set(mechNow.map((c) => c.chapter)).size;
      const polChNow = new Set(polNow.map((c) => c.chapter)).size;
      list.innerHTML = `<div class="lib-noresult"><strong>「${esc(scopeFull())}」暂无题目</strong><p>当前机械题库 ${mechNow.length} 张（${mechChNow} 个教材章）；政治题库 ${polNow.length} 张（${polChNow} 个教材章）。可在顶部切换科目范围查看现有题目。</p></div>`;
      return;
    }
    list.hidden = false;
    empty.hidden = true;
    const filtered = filteredLibraryCards();
    updateLibrarySelectBar(filtered, true);
    const pages = Math.max(1, Math.ceil(filtered.length / LIB_PAGE_SIZE));
    const page = clamp(Number(state.library.page) || 1, 1, pages);
    state.library.page = page;
    persistLibraryView();
    const startIdx = (page - 1) * LIB_PAGE_SIZE;
    const rows = filtered.slice(startIdx, startIdx + LIB_PAGE_SIZE);
    const filtering = !!(String(state.library.query || '').trim() || (state.library.type && state.library.type !== 'all') || state.library.chapter || (state.library.course && state.library.course !== 'all'));
    if (resultEl) {
      if (!filtered.length) resultEl.textContent = `0 / ${allCards.length} 题`;
      else if (filtering || pages > 1) resultEl.textContent = `显示 ${startIdx + 1}–${startIdx + rows.length} · 共 ${filtered.length} 题`;
      else resultEl.textContent = `共 ${allCards.length} 题 · 每页 ${LIB_PAGE_SIZE}`;
    }
    if (pager) {
      if (pages <= 1) { pager.hidden = true; pager.innerHTML = ''; }
      else {
        pager.hidden = false;
        pager.innerHTML = `<button type="button" data-lib-page="prev" ${page <= 1 ? 'disabled' : ''} aria-label="上一页">上一页</button>
          <span>第 ${page} / ${pages} 页 · 共 ${filtered.length} 题</span>
          <button type="button" data-lib-page="next" ${page >= pages ? 'disabled' : ''} aria-label="下一页">下一页</button>`;
      }
    }
    if (!rows.length) {
      list.innerHTML = `<div class="lib-noresult"><strong>没有匹配的题目</strong><p>换个关键词、题型或章节再试，或点上方「全部章节」重置。</p></div>`;
      return;
    }
    const selSet = selectedLibrarySet();
    list.innerHTML = rows.map((card) => {
      const meta = TYPE_META[card.type];
      const subjTag = card.subject === 'pol' ? 'tag-pol' : 'tag-steel';
      const rowTags = (card.tags || []).filter((t) => !(card.multiple && t === '多选题'));
      const isSel = selSet.has(card.id);
      return `<div class="demo-row${isSel ? ' is-selected' : ''}" role="button" tabindex="0" data-preview-card="${card.id}">
        <button class="row-check${isSel ? ' is-checked' : ''}" type="button" role="checkbox" aria-checked="${isSel ? 'true' : 'false'}" aria-label="${isSel ? '取消选择' : '选择'}此题" data-lib-select="${card.id}"><span class="row-check-box" aria-hidden="true"></span></button>
        <span class="type-glyph ${meta.cls}">${card.multiple ? '多' : meta.glyph}</span>
        <span class="demo-row-main">
          <strong>${esc(card.title)}</strong>
          <small>${card.multiple ? '多选' : meta.label} · ${SUBJECTS[card.subject].short} · ${esc(card.chapter)} · ${ROUND_META[card.round].full}</small>
        </span>
        <span class="demo-tags">
          ${rowTags.includes('教材拓展') ? '<span class="tag tag-ext">教材拓展</span>' : ''}
          <span class="tag tag-plain">${esc(rowTags[0] || '')}</span>
          <span class="tag ${subjTag}">${esc(rowTags[1] || '')}</span>
        </span>
        <svg class="icon" aria-hidden="true"><use href="#i-arrow-right"/></svg>
      </div>`;
    }).join('');
  }

  /* ───────────── 浏览题库模式：只读，不写会话 / FSRS / revlog ───────────── */
  function openBrowse(opts = {}) {
    const cards = opts.subject ? bankCards(opts.subject) : filteredLibraryCards();
    const ids = cards.map((c) => c.id);
    if (!ids.length) { toast('当前范围没有可浏览的题目。', 'i-info'); return; }
    if (opts.subject) {
      state.library.query = '';
      state.library.type = 'all';
      state.library.chapter = '';
      state.library.course = 'all';
      state.library.page = 1;
      persistLibraryView();
    }
    const index = opts.cardId ? Math.max(0, ids.indexOf(opts.cardId)) : 0;
    state.browse = { ids, index, showAnswer: true, revealedMasks: [], optionOrders: {}, cardVariants: {} };
    if (state.page !== 'library') navigate('library');
    renderBrowse();
    scrollPracticeTop();
  }

  function closeBrowse() {
    state.browse = null;
    const stage = $('#browseStage');
    if (stage) stage.innerHTML = '';
    renderBrowse();
    renderDemoList();
  }

  function renderBrowse() {
    const page = $('#page-library');
    const view = $('#libBrowseView');
    if (!page || !view) return;
    const b = state.browse;
    const active = !!(b && b.ids.length);
    page.classList.toggle('is-browsing', active);
    view.hidden = !active;
    if (!active) return;
    const idx = clamp(Number(b.index) || 0, 0, b.ids.length - 1);
    b.index = idx;
    const card = getCard(b.ids[idx]);
    if (!card) { closeBrowse(); return; }
    const resolved = resolveCard(card, b);
    const meta = TYPE_META[resolved.type];
    const round = ROUND_META[resolved.round];
    const st = state.scheduler[card.id];
    const inSel = selectedLibrarySet().has(card.id);
    const selCount = selectedLibrarySet().size;
    const pseudo = {
      selected: [], draft: '', revealedMasks: b.revealedMasks || [],
      optionOrders: b.optionOrders, cardVariants: b.cardVariants,
      view: b.showAnswer ? 'revealed' : 'front'
    };
    let body = '';
    if (resolved.type === 'choice' || resolved.type === 'judge' || resolved.type === 'image') {
      body = renderFrontBody(resolved, pseudo, pseudo.view)
        .replace(/点下方按钮对照解析并自评。|先自己回忆，再逐块揭开；全部揭开后进入自评。/g, '浏览模式：逐块点击即可收起或展开遮挡。');
    } else if (!b.showAnswer) {
      body = '<div class="browse-answer-hint">点击「显示答案」查看参考答案与解析</div>';
    }
    const answer = b.showAnswer ? answerPanelHTML(resolved, pseudo, true) : '';
    const stage = $('#browseStage');
    if (stage) {
      stage.innerHTML = `<article class="flashcard subject-${resolved.subject} is-revealed">
        <div class="card-head">
          <div class="card-tags">
            <span class="card-type"><span class="type-glyph ${meta.cls}">${resolved.multiple ? '多' : meta.glyph}</span>${resolved.multiple ? '多选' : meta.label}</span>
            ${(resolved.tags || []).includes('教材拓展') ? '<span class="tag tag-ext">教材拓展</span>' : ''}
            ${(resolved.tags || []).filter((t) => !(resolved.multiple && t === '多选题')).slice(0, 2).map((t, i) => `<span class="tag ${i === 0 && resolved.subject === 'pol' ? 'tag-pol' : (resolved.subject === 'mech' ? 'tag-steel' : 'tag-plain')}">${esc(t)}</span>`).join('')}
          </div>
          <span class="card-subject ${resolved.subject === 'pol' ? 'is-pol' : ''}"><i></i>${SUBJECTS[resolved.subject].short} · ${esc((resolved.chapter || '').split(' · ').pop())}</span>
        </div>
        <div class="browse-card-meta">
          <span>${esc(resolved.chapter || '')}</span>
          <span>${esc(resolved.section || '')}</span>
          <span>${esc(resolved.code || '')}</span>
          <span>考频 ${esc(resolved.freq || '—')}</span>
          <span>${round.full}</span>
          <span>${st && st.lastReviewAt ? `已学 · ${st.reps || 0} 次` : '未学'}</span>
        </div>
        <div class="card-question">${resolved.stem || resolved.title}</div>
        ${body}
        ${answer}
        <div class="browse-card-actions">
          <button class="btn btn-sm ${inSel ? 'btn-select-on' : 'btn-outline'}" type="button" data-action="browse-select-card" aria-pressed="${inSel ? 'true' : 'false'}">${inSel ? '✓ 已选（点击取消）' : '＋ 选中此题'}</button>
          <button class="btn btn-sm btn-outline" type="button" data-action="browse-practice-single">只练这一张</button>
          <button class="btn btn-sm btn-primary" type="button" data-action="browse-practice-card">从这张起刷当前列表（${b.ids.length} 题）</button>
        </div>
      </article>`;
    }
    const countEl = $('#browseCount');
    if (countEl) countEl.textContent = `${idx + 1} / ${b.ids.length}`;
    const bSel = $('#browseSelected');
    if (bSel) { bSel.hidden = selCount === 0; bSel.textContent = `已选 ${selCount} 题`; }
    const toggle = $('#browseToggleAnswer');
    if (toggle) toggle.textContent = b.showAnswer ? '隐藏答案' : '显示答案';
    const bar = $('#browseProgress i');
    if (bar) bar.style.width = `${Math.round((idx + 1) / b.ids.length * 100)}%`;
    const prev = $('[data-action="browse-prev"]');
    const next = $('[data-action="browse-next"]');
    if (prev) prev.disabled = idx <= 0;
    if (next) next.disabled = idx >= b.ids.length - 1;
  }

  /* ───────────── 会话持久化 ───────────── */
  function stripSession(s) {
    const copy = clone(Object.assign({}, s, { history: [] }));
    delete copy.history;
    return copy;
  }

  async function flushSession() {
    clearTimeout(state.sessionSaveTimer);
    const s = state.session;
    if (!s || s.completed) {
      const okDel = await STORE.del('session');
      state.lastSaveOk = okDel !== false;
      if (!state.lastSaveOk) markSaved();
      return state.lastSaveOk;
    }
    s.updatedAt = Date.now();
    const ok = await STORE.set('session', stripSession(s));
    state.lastSaveOk = ok !== false;
    if (!state.lastSaveOk) markSaved();
    return state.lastSaveOk;
  }

  function scheduleSaveSession(delay = 250) {
    clearTimeout(state.sessionSaveTimer);
    state.sessionSaveTimer = setTimeout(() => { flushSession(); }, delay);
  }

  function startTimer() {
    if (state.timerStarted) return;
    state.timerStarted = true;
    setInterval(() => {
      const s = state.session;
      if (s && !s.paused && !s.completed && state.page === 'practice') {
        s.elapsed = (s.elapsed || 0) + 1;
        const el = $('#practiceClockVal');
        if (el) el.textContent = formatClock(s.elapsed);
        if (s.elapsed % 10 === 0) flushSession();
      }
    }, 1000);
  }

  function newEventId() {
    return `${state.deviceId || 'dev'}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  }

  /** Append an event to the in-memory log immediately and persist it asynchronously. */
  function recordRevlog(event) {
    const full = Object.assign({ eventId: newEventId(), deviceId: state.deviceId, ts: Date.now(), app: 'huilu', version: APP_VERSION }, event);
    state.revlog.push(full);
    state.revlogCount = state.revlog.length;
    STORE.appendRevlog(full).then((id) => {
      if (!id) { state.lastSaveOk = false; markSaved(); }
    }).catch((err) => {
      state.lastSaveOk = false;
      markSaved();
      console.warn('[Huilu] append revlog failed', err);
    });
    return full;
  }

  /* ───────────── 刷题：模式 / 开始 / 恢复 / 退出 ───────────── */
  const SOURCE_LABEL = { daily: '今日任务', review: '只清到期复习', sequential: '顺序刷题', random: '乱序抽题', multi: '多选专项', chapter: '按章刷题', preview: '单卡练习', browseFilter: '题库列表练习' };

  function buildSessionItems(deck, opts) {
    return deck.map((c) => ({ cardId: c.id, retry: false, warmup: !!(opts && opts.warmup) }));
  }

  function askReplaceSession(cur, opts) {
    const at = Math.min((Number(cur.pos) || 0) + 1, cur.items.length);
    openConfirm({
      kicker: 'REPLACE · 替换未完成练习',
      title: '已有未完成的练习，要替换吗？',
      copy: `当前「${SOURCE_LABEL[cur.source || 'daily'] || '刷题'}」还停在第 ${at} / ${cur.items.length} 张，草稿与断点都在。确认会丢弃这个断点并开始新的；已写入的评分与排期不受影响。点取消会保留原断点与草稿。`,
      confirmText: '丢弃旧断点并开始',
      danger: true,
      onConfirm: async () => {
        closeModal();
        state.session = null;
        state.aiPanel = null;
        await STORE.del('session');
        startSession(Object.assign({}, opts, { _replaceConfirmed: true }));
      }
    });
  }

  function startSession(opts = {}) {
    if (!settings.demoMode) {
      toast('题库开关已关闭：可在设置「题库与本地数据」开启。', 'i-info');
      navigate('library');
      return;
    }
    const cur = state.session;
    const want = opts.source || 'daily';
    const hasUnfinished = !!(cur && !cur.completed && Array.isArray(cur.items) && cur.items.length);
    if (hasUnfinished && !opts._replaceConfirmed) {
      // 同一来源再次点「开始」= 继续当前会话，不能把进度重置回第 1 张
      const sameKind = (cur.source || 'daily') === want && !opts.cardIds && !opts.subject && !opts.startCardId && (want !== 'chapter' || cur.chapter === (opts.chapter || ''));
      if (sameKind) { resumeSession(); return; }
      // 不同来源或显式新队列：替换前必须确认，取消保留原断点与草稿（F3）
      askReplaceSession(cur, opts);
      return;
    }
    const scope = opts.scope || currentScope();
    if (opts.startCardId) {
      const target = getCard(opts.startCardId);
      if (target) {
        const why = practiceGuardReason(target);
        if (why) { toast(why, 'i-info'); return; }
      }
    }
    const allInScope = opts.subject ? bankCards(opts.subject) : activeCards();
    const cards = practiceCards(allInScope);
    if (!cards.length) {
      toast(allInScope.length ? '当前范围内的题型都被关闭了；去设置 → 刷题偏好里打开。' : '没有可用的卡片。', 'i-info');
      return;
    }
    startTimer();
    const source = opts.source || 'daily';
    let items = [];
    let seqOrder = [];
    let randomChapters = [];

    if (source === 'daily' || source === 'review') {
      const plan = getPlan(null, new Date());
      const warm = plan.warmupCards.map((c) => ({ cardId: c.id, retry: false, warmup: true }));
      const reviewItems = plan.reviewCards.map((c) => ({ cardId: c.id, retry: false, warmup: false }));
      const newItems = source === 'daily' ? plan.newCards.map((c) => ({ cardId: c.id, retry: false, warmup: false })) : [];
      // 没有到期复习、也没有新学任务时不能只靠热身卡凑一局（尤其「只清到期复习」0 到期应直接提示）
      if (!reviewItems.length && !newItems.length) {
        toast(source === 'review' ? '现在没有到期复习。' : '今天没有到期复习，也没有可学的新卡；可以切到顺序 / 乱序再刷。', 'i-info');
        return;
      }
      items = warm.concat(reviewItems, newItems);
    } else if (source === 'sequential') {
      // 顺序游标按题库范围分别保存：mech / pol / mixed 互不影响。
      let order = cards.slice();
      if (scope === 'mixed' && settings.interleave) order = ENGINE.interleaveBySubject(order);
      const start = clamp(seqCursorFor(scope), 0, order.length - 1);
      const deck = order.slice(start).concat(order.slice(0, start));
      items = buildSessionItems(deck);
      seqOrder = order.map((c) => c.id);
    } else if (source === 'random') {
      // 乱序池只从当前题库范围的已学章节抽取；混合模式再按科目交错。
      const pool = ENGINE.randomPool(cards, state.scheduler).cards;
      if (!pool.length) {
        toast(scope === 'mixed' ? '还没有已学章节：先用今日任务或顺序刷题学过一轮，乱序抽题池才会开放。' : `「${scopeFull(scope)}」还没有已学章节：先学过一轮，抽题池才开放。`, 'i-info');
        return;
      }
      let deck = shuffle(pool);
      if (scope === 'mixed' && settings.interleave) deck = ENGINE.interleaveBySubject(deck);
      randomChapters = Array.from(new Set(deck.map((c) => ENGINE.chapterKey(c))));
      items = buildSessionItems(deck);
      updateProgress({ randomChapters });
    } else if (source === 'multi') {
      // 多选专项：只抽当前范围内的多选题（multiple: true），漏选 / 错选照常分开记录。
      let deck = cards.filter((c) => c.type === 'choice' && c.multiple);
      if (!deck.length) { toast('当前范围没有多选题。', 'i-info'); return; }
      if (scope === 'mixed' && settings.interleave) deck = ENGINE.interleaveBySubject(deck);
      items = buildSessionItems(deck);
    } else if (source === 'chapter') {
      // 按章刷题：选一章，从本章第 1 题起按当前题库顺序（教材顺序）刷；遵守题型 / 考频开关，不改顺序游标。
      const chap = opts.chapter || state.prepChapter || '';
      const deck = chap ? cards.filter((c) => c.chapter === chap) : [];
      if (!deck.length) { toast('这一章在当前范围 / 考频 / 题型设置下没有可刷的题。', 'i-info'); return; }
      items = buildSessionItems(deck);
    } else if (Array.isArray(opts.cardIds) && opts.cardIds.length) {
      // 显式给定卡片队列（浏览页「只练这一张」或「按当前筛选列表刷」）
      const byId = new Map(cards.map((c) => [c.id, c]));
      const deck = opts.cardIds.map((id) => byId.get(id)).filter(Boolean);
      if (!deck.length) { toast('没有可练习的卡片（题型或考频筛选可能已过滤）。', 'i-info'); return; }
      items = buildSessionItems(deck);
    } else {
      // preview / single card / subject preview from library & dashboard
      let deck = cards.slice();
      if (opts.startCardId) {
        const first = deck.find((c) => c.id === opts.startCardId);
        if (first) deck = [first].concat(deck.filter((c) => c.id !== first.id));
      }
      if (opts.subject) {
        const subj = deck.filter((c) => c.subject === opts.subject);
        const rest = deck.filter((c) => c.subject !== opts.subject);
        if (subj.length) deck = subj.concat(rest);
      }
      items = buildSessionItems(deck);
    }
    if (!items.length) { toast('没有可用卡片。', 'i-info'); return; }
    state.aiPanel = null;
    state.session = {
      id: 's-' + Date.now().toString(36),
      createdAt: Date.now(),
      updatedAt: Date.now(),
      elapsed: 0,
      source,
      scope,
      warmupLeft: items.filter((it) => it.warmup).length,
      warmupTotal: items.filter((it) => it.warmup).length,
      items,
      seqOrder,
      randomChapters,
      chapter: source === 'chapter' ? (opts.chapter || '') : '',
      pos: 0,
      view: 'front',
      draft: '',
      selected: [],
      optionOrders: {},
      guessed: false,
      wrongReasons: [],
      revealedMasks: [],
      results: [],
      history: [],
      paused: false,
      completed: false
    };
    flushSession();
    navigate('practice');
  }

  function resumeSession() {
    const s = state.session;
    if (!s || s.completed) { startSession({ source: 'daily' }); return; }
    if (!settings.demoMode) { toast('题库开关已关闭，先在设置中开启题库再继续这个断点。', 'i-info'); return; }
    s.paused = false;
    if (!Array.isArray(s.history)) s.history = [];
    state.aiPanel = null;
    startTimer();
    navigate('practice');
    toast('已回到上次停下的地方', 'i-play');
  }

  async function pauseAndExit(showToast = true) {
    const s = state.session;
    let saved = true;
    if (s && !s.completed) {
      s.paused = true;
      saved = await flushSession();
    }
    state.aiPanel = null;
    navigate('today');
    refreshDashboard();
    if (showToast) {
      if (s && !s.completed) {
        toast(saved ? '断点已保存到本机，可随时回来继续' : '保存失败：本机存储不可写，断点与草稿没有写进去（本次评分记录同样可能未保存）', saved ? 'i-pause' : 'i-info');
      } else {
        toast('已返回今日', 'i-pause');
      }
    }
  }

  function askDiscardSession() {
    if (!state.session) return;
    openConfirm({
      kicker: 'DISCARD · 丢弃断点',
      title: '丢弃这次刷题断点？',
      copy: '当前卡、翻面状态和输入草稿会被清除；已写入的 revlog 与排期不会回滚。',
      confirmText: '丢弃断点',
      danger: true,
      onConfirm: async () => {
        state.session = null;
        state.aiPanel = null;
        await STORE.del('session');
        closeModal();
        refreshDashboard();
        renderPractice();
        toast('断点已丢弃', 'i-trash');
      }
    });
  }

  /* ───────────── 刷题：渲染 ───────────── */
  function currentCard() {
    const s = state.session;
    if (!s || s.completed) return null;
    const item = s.items[s.pos];
    return item ? getCard(item.cardId) : null;
  }

  function isObjective(card) { return card.type === 'choice' || card.type === 'judge'; }

  function computeCorrect(card, s) {
    if (card.type === 'choice') {
      const correct = card.correct || [];
      const selected = s.selected || [];
      return selected.length === correct.length && correct.every((id) => selected.includes(id));
    }
    if (card.type === 'judge') {
      const sel = (s.selected || [])[0];
      if (!sel) return false;
      return (sel === 'T') === !!card.correct;
    }
    return null;
  }

  function optionShuffleOn() { return settings.optionShuffle === true; }
  function ensureOptionOrder(s, card) {
    const ids = card.options ? card.options.map((o) => o.id) : ['T', 'F'];
    if (!optionShuffleOn()) return ids;
    if (!s.optionOrders) s.optionOrders = {};
    if (!s.optionOrders[card.id]) s.optionOrders[card.id] = shuffle(ids);
    return s.optionOrders[card.id];
  }
  function clearOptionOrderCache() {
    if (state.session) state.session.optionOrders = {};
    if (state.browse) state.browse.optionOrders = {};
  }

  function recommendedRating(card, s) {
    if (isObjective(card)) return computeCorrect(card, s) ? 'good' : 'again';
    if (card.type === 'short') {
      const missN = (s.missedPoints || []).length;
      if (missN >= 2) return 'again';
      if (missN === 1 || clamp(Number(s.shortLevel) || 0, 0, 2) === 1) return 'hard';
    }
    return 'good';
  }

  /* 简答骨架：优先用 card.outline，旧卡无 outline 时自动从得分点提取短骨架（不改题库也能用） */
  function getShortOutlines(card) {
    const pts = (card && card.referencePoints) || [];
    if (card && Array.isArray(card.outline) && card.outline.length === pts.length && card.outline.every((x) => typeof x === 'string' && x.trim())) {
      return card.outline.map((x) => x.trim());
    }
    return pts.map((p) => {
      const t = String(p || '').replace(/^\s*(?:[①-⑳]|[0-9]+[\.、)]|[（(][0-9一二三四五六七八九十]+[)）])\s*/, '').trim();
      const colon = t.split(/[：:]/)[0];
      if (colon.length >= 2 && colon.length <= 16 && t.length > colon.length) return colon + '：…';
      const seg = t.split(/[，；。,;]/)[0].trim();
      if (seg.length >= 2 && seg.length <= 16) return seg;
      return t.length > 14 ? t.slice(0, 13) + '…' : t;
    });
  }

  function shortPointsBlockHTML(card, s, browse) {
    const pts = card.referencePoints || [];
    const label = !browse && dictationOn() ? '得分点 · 对照你自己的默写' : '得分点';
    if (browse) {
      return `<p class="answer-label">${label}</p><ol class="reference-list">${pts.map((p) => `<li>${esc(p)}</li>`).join('')}</ol>`;
    }
    const lvl = clamp(Number(s.shortLevel) || 0, 0, 2);
    const outlines = getShortOutlines(card);
    const curMiss = Array.isArray(s.missedPoints) ? s.missedPoints : [];
    const prevInfo = (state.progress && state.progress.missedByCard && state.progress.missedByCard[card.id]) || null;
    const prevMiss = prevInfo && Array.isArray(prevInfo.idx) ? prevInfo.idx : [];
    const bar = `<div class="hint-level-bar" role="group" aria-label="简答提示层级">
      ${[[0, '① 骨架提示'], [1, '② 关键词提示'], [2, '③ 完整得分点']].map(([lv, txt]) => `<button type="button" class="hint-level-btn ${lvl === lv ? 'is-active' : ''}" data-action="short-hint-level" data-level="${lv}" aria-pressed="${lvl === lv}">${txt}</button>`).join('')}
    </div>`;
    const prevNote = prevMiss.length
      ? `<p class="prev-miss-note">上次你标了漏点：第 ${prevMiss.map((i) => i + 1).join('、')} 点；这次重点核对一下。</p>` : '';
    if (lvl < 2) {
      const kwSet = (card.keywords || []).slice(0, 10);
      const body = `<ol class="outline-list">${outlines.map((o, i) => {
        const kws = kwSet.filter((k) => String(pts[i] || '').includes(k));
        return `<li><span class="outline-num">${i + 1}</span><div class="outline-main"><strong>${esc(o)}</strong>${lvl >= 1 && kws.length ? `<small class="outline-kw">关键词：${esc(kws.join(' / '))}</small>` : ''}</div></li>`;
      }).join('')}</ol>`;
      const extraKw = lvl >= 1 && kwSet.length
        ? `<div class="kw-chip-row"><span class="micro">本题关键词：</span>${kwSet.map((k) => `<span class="kw-chip">${esc(k)}</span>`).join('')}</div>` : '';
      const desc = lvl === 0
        ? `先看骨架自己背一遍（共 ${pts.length} 个要点），卡住再要提示。`
        : '已给关键词提示——能看着关键词把每点说完整，再展开核对。';
      return `<p class="answer-label">${label}</p>${bar}${prevNote}<p class="hint-level-desc">${esc(desc)}</p>${body}${extraKw}
        <div class="hint-next-row"><button class="btn btn-outline btn-sm" type="button" data-action="short-hint-level" data-level="${lvl + 1}">${lvl === 0 ? '卡住就给关键词 →' : '展开完整得分点核对 →'}</button><span class="micro">未展开完整答案时自评，记忆更真实</span></div>`;
    }
    return `<p class="answer-label">${label}</p>${bar}${prevNote}<p class="hint-level-desc">对照你的回答；哪一点漏了就点右边的「没背出」，复习和最小包会帮你盯着它。</p>
      <ol class="reference-list missed-check-list">${pts.map((p, i) => {
        const missed = curMiss.includes(i);
        const wasMiss = prevMiss.includes(i);
        return `<li class="${missed ? 'is-missed' : ''} ${wasMiss ? 'was-missed' : ''}"><div class="pt-main">${esc(p)}${wasMiss && !missed ? '<span class="prev-miss-badge">上次漏</span>' : ''}</div><button class="miss-toggle ${missed ? 'is-active' : ''}" type="button" data-action="toggle-miss-point" data-index="${i}" aria-pressed="${missed}">${missed ? '✓ 没背出' : '没背出'}</button></li>`;
      }).join('')}</ol>`;
  }

  function lowFreqBarHTML(allScopeCards) {
    const poolAll = allScopeCards || activeCards();
    return scopeSubjects().map((subj) => {
      const sn = subjectLabel(subj);
      const other = subjectLabel(subj === 'mech' ? 'pol' : 'mech');
      const pool = poolAll.filter((c) => subjectOfCard(c) === subj);
      const allN = pool.length;
      const lowN = pool.filter(isLowFreqCard).length;
      const midN = pool.filter((c) => c.freq === '中').length;
      const highN = pool.filter((c) => c.freq === '高').length;
      const canBrush = pool.filter(cardAllowedInPractice).length;
      const m = freqModeFor(subj);
      const modeTitle = m === 'all' ? '全部题' : m === 'noLow' ? '排除低频（刷高 + 中频）' : '只背高频';
      const modeDesc = allN === 0
        ? `${sn}题库暂无题目（0 张）；可先设好档位，题库更新后按此档位生效。`
        : (m === 'all'
          ? `含${sn}低频题 ${lowN} 张；想减负可切「排除低频」。`
          : m === 'noLow'
            ? `已滤掉${sn}低频 ${lowN} 张（中频 ${midN} 张保留）。`
            : `仅刷${sn}「高」考频，中频 ${midN} 与低频 ${lowN} 张暂不刷。`);
      return `<div class="freq-filter-bar ${m === 'all' ? 'is-on' : (m === 'noLow' ? 'is-off' : 'is-high-only')}" data-freq-subject="${subj}" data-freq-mode="${m}">
      <div class="freq-filter-copy"><strong>${sn} · 考频筛选 · ${modeTitle}（可刷 ${canBrush} / ${allN} 张）</strong><span>高 ${highN} · 中 ${midN} · 低 ${lowN}。${modeDesc}只作用于${sn}（不影响${other}）；题库浏览不受限制。</span></div>
      <div class="freq-mode-group" role="group" aria-label="${sn}考频筛选档位">
        <button class="freq-mode-btn ${m === 'all' ? 'is-active' : ''}" type="button" data-action="set-freq-mode" data-subject="${subj}" data-mode="all" aria-pressed="${m === 'all'}">全部 ${allN}</button>
        <button class="freq-mode-btn ${m === 'noLow' ? 'is-active' : ''}" type="button" data-action="set-freq-mode" data-subject="${subj}" data-mode="noLow" aria-pressed="${m === 'noLow'}">排除低频 ${allN - lowN}</button>
        <button class="freq-mode-btn ${m === 'highOnly' ? 'is-active' : ''}" type="button" data-action="set-freq-mode" data-subject="${subj}" data-mode="highOnly" aria-pressed="${m === 'highOnly'}">只背高频 ${highN}</button>
      </div>
    </div>`;
    }).join('');
  }

  function chapterShortName(name) {
    return String(name || '').replace(/^机械工程基础 · /, '').replace(/^政治 · /, '');
  }
  function chapterPracticeHTML(allCardsInScope, practiceList) {
    if (!allCardsInScope.length) return '';
    const scope = currentScope();
    const map = new Map();
    allCardsInScope.forEach((c) => {
      if (!map.has(c.chapter)) map.set(c.chapter, { chapter: c.chapter, subject: c.subject, total: 0, eligible: 0 });
      map.get(c.chapter).total += 1;
    });
    practiceList.forEach((c) => { const o = map.get(c.chapter); if (o) o.eligible += 1; });
    const chapters = Array.from(map.values());
    let pick = state.prepChapter;
    if (!pick || !map.has(pick)) pick = (chapters.find((x) => x.eligible > 0) || chapters[0] || {}).chapter || '';
    state.prepChapter = pick;
    const picked = map.get(pick) || { eligible: 0, total: 0 };
    const options = chapters.map((x) => {
      const subjPrefix = scope === 'mixed' ? `${SUBJECTS[x.subject] ? SUBJECTS[x.subject].short : ''} · ` : '';
      return `<option value="${esc(x.chapter)}" ${x.chapter === pick ? 'selected' : ''}>${esc(subjPrefix + chapterShortName(x.chapter))}（${x.eligible} 题可刷）</option>`;
    }).join('');
    return `<div class="chapter-practice" id="chapterPractice">
      <div class="chapter-practice-copy">
        <strong>按章刷题</strong>
        <span>选一章，从本章第 1 题起按教材顺序刷；只含当前范围、考频与题型开关允许的题，不改变顺序游标，评分照常记录 FSRS。</span>
      </div>
      <div class="chapter-practice-row">
        <select id="chapterPick" class="lib-select" aria-label="选择要按章刷题的章节">${options}</select>
        <span class="chapter-pick-count" id="chapterPickCount">本章可刷 ${picked.eligible} / ${picked.total} 张</span>
        <button class="btn btn-primary" type="button" id="startChapterBtn" data-action="start-chapter-prep" ${picked.eligible ? '' : 'disabled'}>从本章开始刷</button>
      </div>
    </div>`;
  }

  function resetCardInteraction(s) {
    s.view = 'front';
    s.draft = '';
    s.selected = [];
    s.guessed = false;
    s.wrongReasons = [];
    s.revealedMasks = [];
    s.shortLevel = 0;
    s.sawFullPoints = false;
    s.missedPoints = [];
    state.aiPanel = null;
  }

  function practiceHomeHTML(pausedSession) {
    if (pausedSession) {
      const s = pausedSession;
      const item = s.items[s.pos] || s.items[0];
      const card = item ? getCard(item.cardId) : null;
      if (!item || !card) return '';
      const warm = !!item.warmup;
      const phase = warm ? '热身' : ROUND_META[card.round].full;
      let stateText = '未作答';
      if (s.view === 'revealed') stateText = '已翻面，待评分';
      else if (s.draft && s.draft.trim()) stateText = '输入草稿已保存';
      else if (s.selected && s.selected.length) stateText = '已选答案，未提交';
      return `<div class="prep-shell">
        <div class="prep-top">
          <span class="prep-brand"><span class="brand-mark">回<i></i></span><strong>回炉</strong><small>专注模式</small></span>
          <button class="btn btn-sm btn-text" type="button" data-nav="today">返回今日</button>
        </div>
        <div class="prep-card">
          <p class="kicker">PAUSED · 有个断点等你回来</p>
          <h2><span class="rich-only">上次停在「${esc(card.title)}」。</span><span class="simple-only">上次未完成</span></h2>
          <p class="prep-lede">${esc(SOURCE_LABEL[s.source] || '刷题')}${s.source === 'chapter' && s.chapter ? '（' + esc(chapterShortName(s.chapter)) + '）' : ''} · ${esc(phase)} · 第 ${s.pos + 1} / ${s.items.length} 张 · ${esc(stateText)}。当前卡、翻面状态和输入草稿都已保存在本机；重开页面也能继续。</p>
          <div class="prep-stats">
            <div><strong>${formatClock(s.elapsed)}</strong><span>已用时间</span></div>
            <div><strong>${s.results.length}</strong><span>已作答</span></div>
            <div><strong>${s.items.length - s.pos}</strong><span>剩余卡片</span></div>
            <div><strong>${s.results.filter((r) => r.retry).length}</strong><span>已回炉</span></div>
          </div>
          ${lowFreqBarHTML(activeCards())}
          <div class="prep-actions">
            <button class="btn btn-primary btn-lg" type="button" data-action="resume-session">继续刷题 <svg class="icon"><use href="#i-arrow-right"/></svg></button>
            <button class="btn btn-text danger-text" type="button" data-action="discard-session">丢弃断点</button>
          </div>
        </div>
      </div>`;
    }
    if (!settings.demoMode) {
      return `<div class="prep-shell">
        <div class="prep-top">
          <span class="prep-brand"><span class="brand-mark">回<i></i></span><strong>回炉</strong><small>专注模式</small></span>
          <button class="btn btn-sm btn-text" type="button" data-nav="today">返回今日</button>
        </div>
        <div class="prep-card prep-empty">
          <span class="round-icon ink"><svg class="icon"><use href="#i-book"/></svg></span>
          <p class="kicker">EMPTY DECK · 题库为空</p>
          <h2><span class="rich-only">还没有可以开刷的题。</span><span class="simple-only">题库为空</span></h2>
          <p class="rich-only">排期、学情统计与 AI 辅助都已就绪；当前题库开关已关闭，可重新开启。</p>
          <div class="prep-actions" style="justify-content:center">
            <button class="btn btn-primary" type="button" data-action="prep-go-library">去题库看看</button>
            <button class="btn btn-outline" type="button" data-nav="settings" data-anchor="settings-data">开启题库</button>
          </div>
        </div>
      </div>`;
    }
    const allCardsInScope = activeCards();
    const cards = practiceCards(allCardsInScope);
    if (!cards.length) {
      if (allCardsInScope.length) {
        const freqOffLabels = [];
        scopeSubjects().forEach((sub) => {
          const fm = freqModeFor(sub);
          if (fm === 'noLow') freqOffLabels.push(`${subjectLabel(sub)}低频（考频「低」）题`);
          else if (fm === 'highOnly') freqOffLabels.push(`${subjectLabel(sub)}非「高」考频题`);
        });
        const offList = ((settings.disabledTypes || []).map((t) => (TYPE_META[t] ? TYPE_META[t].label : t)).concat(freqOffLabels)).join('、');
        return `<div class="prep-shell">
          <div class="prep-top">
            <span class="prep-brand"><span class="brand-mark">回<i></i></span><strong>回炉</strong><small>专注模式</small></span>
            <button class="btn btn-sm btn-text" type="button" data-nav="today">返回今日</button>
          </div>
          <div class="prep-card prep-empty">
            <div class="scope-host scope-host-prep" data-scope-mount></div>
            <span class="round-icon ink"><svg class="icon"><use href="#i-book"/></svg></span>
            <p class="kicker">TYPES OFF · 题型已关闭</p>
            <h2><span class="rich-only">可刷的题型都被关掉了。</span><span class="simple-only">题型已关闭</span></h2>
            <p class="rich-only">当前范围有 ${allCardsInScope.length} 张卡，但「${esc(offList)}」已关闭或未开启，所以没有可刷的卡。题库里仍可浏览。</p>
            <div class="prep-actions" style="justify-content:center">
              <button class="btn btn-primary" type="button" data-nav="settings" data-anchor="settings-practice">去设置打开题型</button>
              <button class="btn btn-outline" type="button" data-action="prep-go-library">去题库看看</button>
            </div>
          </div>
        </div>`;
      }
      return `<div class="prep-shell">
        <div class="prep-top">
          <span class="prep-brand"><span class="brand-mark">回<i></i></span><strong>回炉</strong><small>专注模式</small></span>
          <button class="btn btn-sm btn-text" type="button" data-nav="today">返回今日</button>
        </div>
        <div class="prep-card prep-empty">
          <div class="scope-host scope-host-prep" data-scope-mount></div>
          <span class="round-icon ink"><svg class="icon"><use href="#i-book"/></svg></span>
          <p class="kicker">EMPTY DECK · 该范围暂无题目</p>
          <h2><span class="rich-only">「${esc(scopeFull())}」还没有题目。</span><span class="simple-only">该范围暂无题目</span></h2>
          <p class="rich-only">当前内置机械 ${bankCards('mech').length} 张（${new Set(bankCards('mech').map((c) => c.chapter)).size} 个教材章）；政治 ${bankCards('pol').length} 张（${new Set(bankCards('pol').map((c) => c.chapter)).size} 个教材章）。可在上方切换科目范围，或去题库查看现有题目。</p>
          <div class="prep-actions" style="justify-content:center">
            <button class="btn btn-primary" type="button" data-scope-set="mech">切到机械工程基础</button>
            <button class="btn btn-outline" type="button" data-action="prep-go-library">去题库看看</button>
          </div>
        </div>
      </div>`;
    }
    const plan = getPlan(null, new Date());
    const ps = progressState(cards);
    const pool = ENGINE.randomPool(cards, state.scheduler);
    const masteryPct = Math.round(avgMasteryNow(cards) * 100);
    const stBySub = plan.stageBySubject || {};
    const subName = (k) => (k === 'mech' ? '机械' : k === 'pol' ? '政治' : k);
    const subKeys = Object.keys(stBySub);
    const stageText = subKeys.length > 1
      ? `各学科新学进度独立：${subKeys.map((k) => `${subName(k)}${stBySub[k] ? ENGINE.STAGE_LABEL[stBySub[k]] : '已学完'}`).join(' · ')}`
      : (plan.counts.stageUnlocked ? `当前新学：${ENGINE.STAGE_LABEL[plan.counts.stageUnlocked]}` : '三阶段新卡都已学过');
    const dailyDisabled = plan.deck.length === 0;
    const multiCards = cards.filter((c) => c.type === 'choice' && c.multiple);
    return `<div class="prep-shell">
      <div class="prep-top">
        <span class="prep-brand"><span class="brand-mark">回<i></i></span><strong>回炉</strong><small>专注模式</small></span>
        <button class="btn btn-sm btn-text" type="button" data-nav="today">返回今日</button>
      </div>
      <div class="prep-card">
        <div class="scope-host scope-host-prep" data-scope-mount></div>
        <p class="kicker">READY · 开刷之前</p>
        <h2><span class="rich-only">书合上，开始炼。</span><span class="simple-only">开始练习</span></h2>
        <p class="prep-lede">排期与刷题进度分开管：FSRS 决定什么时候该复习，顺序 / 乱序只决定今天先刷哪一张。当前范围：${scopeFull()}（可刷 ${cards.length} 张）；机械与政治各自成库，可随时切换或混合刷题。</p>
        ${lowFreqBarHTML(allCardsInScope)}
        <div class="prep-stats">
          <div><strong>${masteryPct}%</strong><span>平均掌握度 · FSRS</span></div>
          <div><strong>第 ${ps.seqCursor + 1} / ${ps.seqTotal} 张</strong><span>顺序游标 · 刷题进度</span></div>
          <div><strong>${pool.chapters.length} 章 / ${pool.cards.length} 张</strong><span>乱序抽题池 · 已学章节</span></div>
          <div><strong>${plan.counts.dueTotal} 张</strong><span>当前到期复习</span></div>
        </div>
        <div class="mode-grid">
          <button class="mode-card is-primary" type="button" data-action="start-daily-prep" ${dailyDisabled ? 'disabled' : ''}>
            <span class="mode-tag">FSRS-6 · 今日任务</span>
            <strong>按排期开始</strong>
            <small class="mode-data">复习 ${plan.counts.review} + 新学 ${plan.counts.new} + 热身 ${plan.counts.warmup} · 约 ${plan.estimated.totalMin} 分钟${dailyDisabled ? ' · 今天已清空或到上限' : ''}</small>
          </button>
          <button class="mode-card" type="button" data-action="start-sequential-prep">
            <span class="mode-tag">游标 · 顺序</span>
            <strong>顺序刷题</strong>
            <small>从第 ${ps.seqCursor + 1} 张开始，评完自动后移；不受 FSRS 到期限制</small>
          </button>
          <button class="mode-card" type="button" data-action="start-random-prep" ${pool.cards.length ? '' : 'disabled'}>
            <span class="mode-tag">已学章节 · 乱序</span>
            <strong>乱序抽题</strong>
            <small>${pool.cards.length ? `只从 ${pool.chapters.length} 个已学章节 / ${pool.cards.length} 张里抽，记录抽题池范围` : '还没有已学章节：先学过一轮，抽题池才开放'}</small>
          </button>
          <button class="mode-card" type="button" data-action="start-multi-prep" ${multiCards.length ? '' : 'disabled'}>
            <span class="mode-tag">题型 · 多选题</span>
            <strong>多选专项</strong>
            <small class="mode-data">${multiCards.length} 张多选 · 漏选 / 错选分开记</small>
          </button>
        </div>
        ${chapterPracticeHTML(allCardsInScope, cards)}
        <ul class="prep-notes">
          <li><svg class="icon"><use href="#i-check"/></svg><span>${esc(stageText)}；各学科按「选择/判断 → 挖空/简答 → 公式/应用」独立解锁，互不连坐。</span></li>
          <li><svg class="icon"><use href="#i-check"/></svg><span>每日新学 ${settings.dailyNewCap} 张、复习 ${settings.dailyReviewCap} 张（两科合计）；有积压时自动压新学，先清旧账。</span></li>
          <li><svg class="icon"><use href="#i-check"/></svg><span>每题评分都按 FSRS 更新稳定度与下次到期；断点精确到当前卡、翻面状态和输入草稿。</span></li>
          ${scopeSubjects().map((sub) => {
            const fm = freqModeFor(sub); const sn = subjectLabel(sub);
            if (fm === 'noLow') return `<li><svg class="icon"><use href="#i-info"/></svg><span>${sn}已排除低频题：考频标「低」的${sn}题不参与刷题，高、中频正常刷（题库仍可浏览）；另一科按自己的档位。</span></li>`;
            if (fm === 'highOnly') return `<li><svg class="icon"><use href="#i-info"/></svg><span>${sn}只背高频已开启：仅刷${sn}「高」考频题，中、低频题不参与刷题（题库仍可浏览）；另一科按自己的档位。</span></li>`;
            return '';
          }).join('')}
          ${(settings.disabledTypes || []).length ? `<li><svg class="icon"><use href="#i-info"/></svg><span>已关闭题型：${esc((settings.disabledTypes || []).map((t) => (TYPE_META[t] ? TYPE_META[t].label : t)).join('、'))}（不参与任何刷题，题库仍可浏览）。</span></li>` : ''}
        </ul>
        <div class="prep-actions prep-link-row">
          <button class="btn btn-text" type="button" data-action="prep-go-library">先看题库</button>
        </div>
      </div>
    </div>`;
  }

  function optionButtonHTML({ id, label, text, selected, state, disabled, mark }) {
    let cls = 'option';
    let markHtml = '';
    if (state === 'correct') { cls += ' is-correct is-locked'; markHtml = '<svg class="icon option-mark"><use href="#i-check"/></svg>'; }
    else if (state === 'wrong') { cls += ' is-wrong is-locked'; markHtml = '<svg class="icon option-mark"><use href="#i-x"/></svg>'; }
    else if (state === 'dim') { cls += ' is-dim is-locked'; }
    else if (selected) { cls += ' is-selected'; }
    return `<button type="button" class="${cls}" data-action="select-option" data-value="${id}" ${disabled ? 'disabled' : ''} aria-pressed="${selected ? 'true' : 'false'}">
      <span class="option-key">${esc(label)}</span><span class="option-text">${esc(text)}</span>${markHtml}
    </button>`;
  }

  function renderFrontBody(card, s, view) {
    const locked = view !== 'front';
    if (card.type === 'choice') {
      const order = ensureOptionOrder(s, card);
      const correct = card.correct || [];
      return `<div class="option-list" role="group" aria-label="选项">
        ${order.map((id, idx) => {
          const opt = card.options.find((o) => o.id === id) || { text: '' };
          let state = 'idle';
          if (locked) state = correct.includes(id) ? 'correct' : (s.selected.includes(id) ? 'wrong' : 'dim');
          return optionButtonHTML({ id, label: String.fromCharCode(65 + idx), text: opt.text, selected: s.selected.includes(id), state, disabled: locked });
        }).join('')}
      </div>`;
    }
    if (card.type === 'judge') {
      const options = [{ id: 'T', text: '正确' }, { id: 'F', text: '错误' }];
      const correctId = card.correct ? 'T' : 'F';
      return `<div class="option-list is-judge" role="group" aria-label="判断正误">
        ${options.map((opt) => {
          let state = 'idle';
          if (locked) state = opt.id === correctId ? 'correct' : (s.selected.includes(opt.id) ? 'wrong' : 'dim');
          return optionButtonHTML({ id: opt.id, label: opt.id === 'T' ? '对' : '错', text: opt.text, selected: s.selected.includes(opt.id), state, disabled: locked });
        }).join('')}
      </div>`;
    }
    if (card.type === 'fill') {
      return `<input class="answer-input single" type="text" data-draft value="${esc(s.draft)}" placeholder="填出横线处的词…" autocomplete="off" autocapitalize="off" spellcheck="false" ${locked ? 'disabled' : ''} aria-label="填空作答">
        <div class="input-hint"><span>${locked ? '参考答案在下方。' : '先自己想；空着翻面也算一次不会。'}</span><span>回车翻面</span></div>`;
    }
    if (card.type === 'short') {
      if (!dictationOn()) {
        return `<div class="dictation-off">
            <p><strong>默写已关闭</strong><span>${locked ? '本题没有输入框；直接对照下方得分点自评。' : '先在纸上或心里把要点过一遍，再翻面对照得分点。'}</span></p>
            ${locked ? '' : '<button class="btn btn-sm btn-outline" type="button" data-action="toggle-dictation">打开默写输入框</button>'}
          </div>
          <div class="input-hint"><span>${locked ? '对照得分点，诚实自评。' : '不写也能翻面；自评照旧，AI 踩点判分此时停用。'}</span><span>简答默写 · 关</span></div>`;
      }
      return `<textarea class="answer-input long" data-draft rows="5" placeholder="合上书，先默写；写不清的地方才是得分点。" ${locked ? 'disabled' : ''} aria-label="简答默写">${esc(s.draft)}</textarea>
        ${locked ? '' : '<div class="dictation-bar"><button class="btn btn-sm btn-text" type="button" data-action="toggle-dictation">关闭默写输入框</button></div>'}
        <div class="input-hint"><span>${locked ? '对照得分点，诚实自评；AI 只做参考。' : '先默写再翻面；AI 判分默认关闭，自评说了算。'}</span><span>Ctrl / ⌘ + Enter 翻面</span></div>`;
    }
    if (card.type === 'formula') {
      return `<div class="formula-conditions">
          ${(card.conditions || []).map((c) => `<span class="cond-chip">${esc(c)}</span>`).join('')}
          ${card.randomizable ? `<span class="cond-chip random">数值随机化 · ${card.variants && card.variants.length > 1 ? `本次抽到第 ${(card.variantIndex || 0) + 1}/${card.variants.length} 组` : '已开启'}</span>` : ''}
        </div>
        <textarea class="answer-input long" data-draft rows="4" placeholder="写出公式、代入过程和结果，别忘了单位…" ${locked ? 'disabled' : ''} aria-label="公式与计算步骤">${esc(s.draft)}</textarea>
        <div class="input-hint"><span>${locked ? '对照步骤与最终结果，按真实感觉自评。' : '先写公式与适用条件，再代入数值；单位要跟着走。'}</span><span>Ctrl / ⌘ + Enter 翻面</span></div>`;
    }
    if (card.type === 'image') {
      const revealed = card.masks.map((m, i) => locked || (s.revealedMasks || []).includes(i));
      const openCount = revealed.filter(Boolean).length;
      return `<div class="image-mask-card">
        <div class="mask-card-head"><span>${esc(card.maskTitle || '遮挡模式')}</span><span>${openCount} / ${card.masks.length} 已揭开</span></div>
        ${card.masks.map((m, i) => `
          <div class="mask-row">
            <div class="mask-label">${esc(m.label)}<small>${esc(m.hint || '')}</small></div>
            <div class="mask-slot">
              ${revealed[i]
                ? `<div class="mask-answer"><svg class="icon"><use href="#i-check"/></svg><span>${esc(m.answer)}</span></div>`
                : `<button class="mask-cover" type="button" data-action="toggle-mask" data-index="${i}"><svg class="icon"><use href="#i-eye-off"/></svg><span>点击揭开遮挡</span></button>`}
            </div>
          </div>`).join('')}
      </div>
      <div class="input-hint"><span>${openCount === card.masks.length ? '都揭开了，点下方按钮对照解析并自评。' : '先自己回忆，再逐块揭开；全部揭开后进入自评。'}</span><span>图片遮挡</span></div>`;
    }
    return '';
  }

  function aiToolsHTML(card, s, objective, correct) {
    const tools = [];
    if (card.type === 'short') {
      if (dictationOn()) {
        tools.push({ action: 'ai-judge', label: '生成踩点参考', primary: true });
        tools.push({ action: 'ai-variant', label: '变式改写' });
      } else {
        tools.push({ action: 'ai-variant', label: '变式改写', primary: true });
      }
    } else if (objective && !correct) {
      tools.push({ action: 'ai-socratic', label: '追问一句', primary: true });
      tools.push({ action: 'ai-variant', label: '变式改写' });
    } else if (card.type === 'fill' || card.type === 'formula') {
      tools.push({ action: 'ai-variant', label: '变式改写', primary: true });
    }
    if (!tools.length) return '';
    const ready = aiReady();
    const profile = activeProfile();
    const title = ready ? 'AI 辅助（可选）' : 'AI 未开启 · 本地兜底可用';
    const desc = ready
      ? `${esc(profile.name)} · 自评仍由你决定；AI 只给参考。`
      : (card.type === 'short' ? '未配置时简答用本地关键词对照；配置后才真正请求 API。' : '未配置时追问用本地提示；变式改写需要先配置 AI。');
    const p = state.aiPanel && state.aiPanel.cardId === card.id ? state.aiPanel : null;
    const regenBtn = p && p.retryAction && !p.loading
      ? `<button class="btn btn-sm btn-text ai-regen-btn" type="button" data-action="ai-regenerate"><svg class="icon"><use href="#i-rotate"/></svg>重新生成</button>`
      : '';
    const panel = p ? `<div class="ai-result ${p.loading ? 'is-loading' : ''}">
        <div class="ai-result-head"><strong>${esc(p.title)}${p.cached ? ' · 命中缓存' : ''}</strong>${regenBtn}</div>
        <div class="ai-result-body">${p.loading ? '正在请求 AI…' : esc(p.text || '')}</div>
        ${p.note ? `<small>${esc(p.note)}</small>` : ''}
      </div>` : '';
    return `<div class="ai-assist ai-assist-stack">
      <div class="ai-assist-main">
        <span class="round-icon ${ready ? 'steel' : 'ink'}"><svg class="icon"><use href="#i-spark"/></svg></span>
        <div><strong>${title}</strong><p>${desc}</p></div>
        <div class="ai-actions">${tools.map((t) => `<button class="btn btn-sm ${t.primary ? 'btn-outline' : 'btn-text'}" type="button" data-action="${t.action}">${t.label}</button>`).join('')}</div>
      </div>${panel}
    </div>`;
  }

  function answerPanelHTML(card, s, browse = false) {
    const objective = isObjective(card);
    const correct = objective ? !!computeCorrect(card, s) : null;
    let ratingHtml = '';
    if (!browse) {
      const guess = !!s.guessed;
      const shown = guess ? ['hard', 'again'] : RATINGS.map((r) => r.id);
      const rec = guess ? '' : recommendedRating(card, s);
      const copyText = guess
        ? '已标记“猜的” · 只保留 Hard / Again'
        : (objective
          ? (correct ? '答对了，也按真实感觉评分。' : '答错了，建议「重来」；也可以按真实感觉调整。')
          : (card.type === 'short'
          ? ((s.missedPoints && s.missedPoints.length)
            ? `已标 ${s.missedPoints.length} 个漏点（第 ${(s.missedPoints || []).slice().sort((a, b) => a - b).map((i) => i + 1).join('、')} 点），按掌握情况诚实评分。`
            : (clamp(Number(s.shortLevel) || 0, 0, 2) < 2 ? '还在分级提示阶段：可按当前回忆情况自评，也可展开完整得分点核对。' : '对照完参考答案与漏点标记，诚实自评。'))
          : '对照完参考答案，诚实自评——别让 AI 或面子替你打分。'));
      ratingHtml = `<div class="rating-area">
        <div class="rating-head">
          <span class="rating-copy">${copyText}</span>
          <button class="guess-btn ${guess ? 'is-active' : ''}" type="button" data-action="toggle-guessed" aria-pressed="${guess ? 'true' : 'false'}"><svg class="icon"><use href="#i-eye-off"/></svg>${guess ? '取消“猜的”' : '猜的'}</button>
        </div>
        <div class="rating-buttons ${guess ? 'is-restricted' : ''}">
          ${shown.map((id) => {
            const r = RATINGS.find((x) => x.id === id);
            const isRec = rec === id;
            return `<button class="rate-btn ${isRec ? 'is-recommended' : ''}" type="button" data-action="rate" data-rating="${id}"><strong>${r.label}</strong><small>${r.en}${isRec ? ' · 推荐' : ''}</small></button>`;
          }).join('')}
        </div>
        <p class="rating-note ${guess ? 'is-visible' : ''}">“猜的”只缩小评分范围，不替你判定对错；蒙对的题也建议选 Hard。</p>
      </div>`;
    }
    let html = '<div class="answer-panel">';

    if (objective) {
      if (!browse) {
        if (correct) {
          html += `<div class="result-banner is-correct"><svg class="icon"><use href="#i-check"/></svg><div>答对了。<small>仍可按真实感觉调整评分；“猜的”只保留 Hard / Again。</small></div></div>`;
        } else {
          html += `<div class="result-banner is-wrong"><svg class="icon"><use href="#i-x"/></svg><div>答错了，本题会在本次刷题末尾再回炉一次。<small>先看解析，选个错因（可选），再按真实感觉评分。</small></div></div>`;
        }
      }
      let answerText = '';
      if (card.type === 'choice') {
        answerText = (card.correct || []).map((id) => {
          const o = card.options.find((x) => x.id === id);
          return o ? `${id}. ${o.text}` : id;
        }).join('； ');
      } else {
        answerText = card.correct ? '正确' : '错误';
      }
      html += `<div class="answer-block"><p class="answer-label">正确答案</p><p class="answer-main">${esc(answerText)}</p></div>`;
      html += ratingHtml;
      if (card.explanation) {
        html += `<div class="answer-block"><p class="answer-label">解析</p><p class="answer-text">${card.explanation}</p></div>`;
      }
    } else {
      if (!browse) html += `<div class="result-banner is-neutral"><svg class="icon"><use href="#i-info"/></svg><div>参考答案在下面。<small>${card.type === 'short' ? (dictationOn() ? '先按骨架自己背一遍，卡住再要关键词或展开要点；最终按真实背诵情况自评。' : '默写开关已关闭：直接对照得分点，诚实自评。') : card.type === 'formula' ? '对照公式、适用条件与单位；算错或蒙的，别给自己放水。' : '关键词对了就算过；若是蒙的，记得点右侧“猜的”。'}</small></div></div>`;
      if (card.type === 'fill') {
        html += `<div class="answer-block"><p class="answer-label">参考答案</p><p class="answer-main">${esc(card.answer)}</p>${Array.isArray(card.accept) && card.accept.length ? `<p class="answer-accept">也可答：${esc(card.accept.map((x) => String(x)).filter(Boolean).join(' / '))}</p>` : ''}</div>`;
        html += ratingHtml;
        if (card.explanation) html += `<div class="answer-block"><p class="answer-label">解析</p><p class="answer-text">${card.explanation}</p></div>`;
      } else if (card.type === 'short') {
        html += `<div class="answer-block">${shortPointsBlockHTML(card, s, browse)}</div>`;
        html += ratingHtml;
        if (card.explanation) html += `<div class="answer-block"><p class="answer-label">说明</p><p class="answer-text">${esc(card.explanation)}</p></div>`;
      } else if (card.type === 'formula') {
        html += `<div class="answer-block"><p class="answer-label">参考步骤</p><div class="formula-steps">${(card.steps || []).map((st, i) => `<div class="formula-step"><span>${pad2(i + 1)}</span><div><strong>${esc(st.label)}</strong><br>${esc(st.expr)}</div></div>`).join('')}</div></div>`;
        html += `<div class="answer-block"><p class="answer-label">最终结果</p><p class="answer-main">${esc(card.answer)}</p></div>`;
        html += ratingHtml;
        if (card.explanation) html += `<div class="answer-block"><p class="answer-label">解析</p><p class="answer-text">${esc(card.explanation)}</p></div>`;
      } else if (card.type === 'image') {
        if (card.explanation) html += `<div class="answer-block"><p class="answer-label">对比结论</p><p class="answer-text">${esc(card.explanation)}</p></div>`;
        html += ratingHtml;
      }
    }

    if (card.mnemonic || card.note) {
      html += `<div class="side-note-grid">
        ${card.mnemonic ? `<div class="note-box"><span><svg class="icon"><use href="#i-flame"/></svg>个人口诀</span><p>${esc(card.mnemonic)}</p></div>` : ''}
        ${card.note ? `<div class="note-box private"><span><svg class="icon"><use href="#i-key"/></svg>私货笔记</span><p>${esc(card.note)}</p></div>` : ''}
      </div>`;
    }

    if (browse) {
      html += '</div>';
      return html;
    }

    const showReasons = objective ? !correct : true;
    if (showReasons) {
      html += `<div class="wrong-reasons">
        <div class="reason-head"><strong>${objective ? '错在哪？选一个错因（可选）' : '这题错在哪？错因标签（可选）'}</strong><span>${(s.wrongReasons || []).length ? `已选 ${s.wrongReasons.length} 个` : '不强制'}</span></div>
        <div class="reason-chips">
          ${WRONG_REASONS.map((r) => `<button class="reason-chip ${(s.wrongReasons || []).includes(r) ? 'is-active' : ''}" type="button" data-action="select-reason" data-reason="${r}" aria-pressed="${(s.wrongReasons || []).includes(r) ? 'true' : 'false'}">${r}</button>`).join('')}
        </div>
      </div>`;
    }

    html += aiToolsHTML(card, s, objective, correct);
    html += '</div>';
    return html;
  }

  function resolveCard(card, s) {
    if (!card || !Array.isArray(card.variants) || !card.variants.length || !s) return card;
    if (!s.cardVariants) s.cardVariants = {};
    if (s.cardVariants[card.id] === undefined) s.cardVariants[card.id] = Math.floor(Math.random() * card.variants.length);
    const idx = clamp(Number(s.cardVariants[card.id]) || 0, 0, card.variants.length - 1);
    return Object.assign({}, card, card.variants[idx], { variants: card.variants, variantIndex: idx });
  }

  function renderCardView(s) {
    const item = s.items[s.pos];
    const baseCard = getCard(item.cardId);
    if (!baseCard) return '';
    const card = resolveCard(baseCard, s);
    const meta = TYPE_META[baseCard.type];
    const round = ROUND_META[card.round];
    const view = s.view || 'front';
    const total = s.items.length;
    const pct = Math.round(s.pos / total * 100);
    const warmItems = s.items.filter((it) => it.warmup);
    const isWarm = !!item.warmup;
    const warmPos = isWarm ? warmItems.indexOf(item) + 1 : 0;
    const warmTotal = warmItems.length || 1;
    const revealed = view !== 'front';
    const questionHtml = card.stem || card.title;

    let frontActions = '';
    if (!revealed) {
      if (card.type === 'choice' || card.type === 'judge') {
        frontActions = `<div class="front-actions">
          <button class="btn btn-primary" type="button" data-action="submit-answer">提交答案 <svg class="icon"><use href="#i-arrow-right"/></svg></button>
          <span class="hint">${card.multiple ? '多选题 · 选完再提交' : '选一个，再提交'}</span>
        </div>`;
      } else if (card.type === 'image') {
        frontActions = `<div class="front-actions">
          <button class="btn btn-primary" type="button" data-action="reveal"><svg class="icon"><use href="#i-eye"/></svg>全部揭开并对照</button>
          <span class="hint">也可以逐块点击揭开</span>
        </div>`;
      } else {
        frontActions = `<div class="front-actions">
          <button class="btn btn-primary" type="button" data-action="reveal"><svg class="icon"><use href="#i-eye"/></svg>翻面看答案</button>
          <span class="hint">${card.type === 'short' ? 'Ctrl / ⌘ + Enter 翻面' : card.type === 'fill' ? '回车翻面' : 'Ctrl / ⌘ + Enter 翻面'}</span>
        </div>`;
      }
    }

    return `<div class="practice-shell">
      <div class="practice-top">
        <span class="prep-brand"><span class="brand-mark">回<i></i></span><strong>回炉</strong><small>专注模式</small></span>
        <div class="practice-top-actions">
          <button class="tool-btn" type="button" data-action="undo" ${(s.history && s.history.length) ? '' : 'disabled'} title="撤销上一步（误触、选错评分）"><svg class="icon"><use href="#i-undo"/></svg><span>撤销</span></button>
          <button class="tool-btn" type="button" data-action="pause-exit" title="保存并退出"><svg class="icon"><use href="#i-pause"/></svg><span>保存退出</span></button>
          <span class="practice-clock" title="本次已用时间"><svg class="icon"><use href="#i-clock"/></svg><span id="practiceClockVal">${formatClock(s.elapsed)}</span></span>
        </div>
      </div>
      <div class="practice-progress" aria-hidden="true"><i style="width:${pct}%"></i></div>
      <div class="practice-meta">
        <div class="meta-left">
          ${isWarm ? `<span class="pill pill-ochre">热身 · ${warmPos}/${warmTotal}</span>` : ''}
          <span class="pill pill-steel">${round.full}</span>
          ${item.retry ? '<span class="pill pill-vermilion">错题回炉</span>' : ''}
          <span class="queue-count">${s.pos + 1} / ${total}</span>
        </div>
        <span class="practice-deck-note">${esc(SOURCE_LABEL[s.source] || '内置题库')} · ${settings.demoMode ? '内置题库' : '题库'}</span>
      </div>
      <article class="flashcard subject-${card.subject} ${revealed ? 'is-revealed' : ''}">
        <div class="card-head">
          <div class="card-tags">
            <span class="card-type"><span class="type-glyph ${meta.cls}">${card.multiple ? '多' : meta.glyph}</span>${card.multiple ? '多选' : meta.label}</span>
            ${(card.tags || []).includes('教材拓展') ? '<span class="tag tag-ext">教材拓展</span>' : ''}
            ${(card.tags || []).filter((t) => !(card.multiple && t === '多选题')).slice(0, 2).map((t, i) => `<span class="tag ${i === 0 && card.subject === 'pol' ? 'tag-pol' : (card.subject === 'mech' ? 'tag-steel' : 'tag-plain')}">${esc(t)}</span>`).join('')}
          </div>
          <span class="card-subject ${card.subject === 'pol' ? 'is-pol' : ''}"><i></i>${SUBJECTS[card.subject].short} · ${esc(card.chapter.split(' · ').pop())}</span>
        </div>
        <div class="card-question">${questionHtml}</div>
        ${renderFrontBody(card, s, view)}
        ${frontActions}
        ${revealed ? answerPanelHTML(card, s) : ''}
      </article>
    </div>`;
  }

  function renderFinishView(s) {
    const total = s.results.length;
    const remembered = s.results.filter((r) => r.correct !== false).length;
    const guessedCount = s.results.filter((r) => r.guessed).length;
    const retries = s.results.filter((r) => r.retry).length;
    const canUndo = s.history && s.history.length > 0;
    return `<div class="practice-shell">
      <div class="prep-top">
        <span class="prep-brand"><span class="brand-mark">回<i></i></span><strong>回炉</strong><small>本轮结束</small></span>
        <div class="practice-top-actions">
          ${canUndo ? '<button class="tool-btn" type="button" data-action="undo"><svg class="icon"><use href="#i-undo"/></svg><span>撤销最后一步</span></button>' : ''}
          <button class="btn btn-sm btn-text" type="button" data-action="finish-home">回到今日</button>
        </div>
      </div>
      <div class="finish-card">
        <div class="finish-seal"><svg class="icon"><use href="#i-check"/></svg></div>
        <p class="kicker">ROUND COMPLETE · 本轮结束</p>
        <h2><span class="rich-only">这一轮，炼完了。</span><span class="simple-only">本轮完成</span></h2>
        <p class="rich-only">${retries ? `错题已在末尾回炉 ${retries} 次。` : '没有触发错题回炉。'} 断点已清除，评分与错因已写入本机 revlog，回今日即可看到新的记录。</p>
        <div class="finish-stats">
          <div><strong>${formatClock(s.elapsed)}</strong><span>本次用时</span></div>
          <div><strong>${remembered} / ${total}</strong><span>记住 / 总作答</span></div>
          <div><strong>${guessedCount}</strong><span>标记“猜的”</span></div>
        </div>
        <div class="finish-actions">
          <button class="btn btn-primary" type="button" data-action="finish-home">回到今日</button>
          <button class="btn btn-outline" type="button" data-action="finish-again"><svg class="icon"><use href="#i-rotate"/></svg>再来一轮</button>
        </div>
      </div>
    </div>`;
  }

  function renderPractice() {
    const stage = $('#practiceStage');
    if (!stage) return;
    if (state.session && !state.session.completed) {
      const clean = sanitizeSession(state.session);
      if (!clean) {
        state.session = null;
        STORE.del('session');
      } else if (clean !== state.session) {
        state.session = clean;
        flushSession();
      }
    }
    const s = state.session;
    if (!s) {
      stage.innerHTML = practiceHomeHTML(null);
    } else if (s.completed) {
      stage.innerHTML = renderFinishView(s);
    } else if (s.paused) {
      stage.innerHTML = practiceHomeHTML(s);
    } else {
      stage.innerHTML = renderCardView(s);
    }
    refreshNavBadges();
    renderScopeBars();
  }

  /* ───────────── 刷题：交互动作 ───────────── */
  function scrollPracticeTop() {
    try { window.scrollTo({ top: 0, behavior: 'instant' }); } catch (err) { window.scrollTo(0, 0); }
  }

  function revealCurrent() {
    const s = state.session;
    const card = currentCard();
    if (!s || !card || s.view !== 'front' || s.paused) return;
    if (card.type === 'image') {
      s.revealedMasks = card.masks.map((_, i) => i);
    } else if ((card.type === 'fill' || card.type === 'short' || card.type === 'formula') && !(s.draft || '').trim() && !(card.type === 'short' && !dictationOn())) {
      toast('空着翻面＝不会，翻面后按真实感觉评分', 'i-info');
    }
    s.view = 'revealed';
    flushSession();
    renderPractice();
  }

  function submitObjective() {
    const s = state.session;
    const card = currentCard();
    if (!s || !card || s.view !== 'front' || s.paused) return;
    if (!s.selected || !s.selected.length) {
      toast(card.multiple ? '至少选一项再提交' : '先选一个答案再提交', 'i-info');
      return;
    }
    s.view = 'revealed';
    flushSession();
    renderPractice();
  }

  function gradeCurrent(rating) {
    const s = state.session;
    const card = currentCard();
    const item = s && s.items[s.pos];
    if (!s || !card || !item || s.completed || s.paused || s.view !== 'revealed') return;
    if (!RATINGS.some((r) => r.id === rating)) return;
    if (s.guessed && !['hard', 'again'].includes(rating)) return;

    const now = Date.now();
    const objective = isObjective(card);
    const correct = objective ? !!computeCorrect(card, s) : rating !== 'again';
    const guessed = !!s.guessed;
    const reasons = (s.wrongReasons || []).slice();
    const prevState = state.scheduler[card.id] || null;
    const isNewCard = !prevState || !prevState.lastReviewAt;
    const nextState = ENGINE.review(prevState, rating, {
      now, retention: ENGINE.effectiveRetention(settings, new Date(now)), examDate: settings.examDate
    });

    // Undo snapshot: session + scheduler + progress + revlog length. Restoring all keeps FSRS and progress consistent.
    if (!Array.isArray(s.history)) s.history = [];
    if (s.history.length >= 16) s.history.shift();
    s.history.push({
      session: stripSession(s), stats: clone(state.stats),
      scheduler: clone(state.scheduler), progress: clone(state.progress),
      revlogLen: state.revlog.length
    });

    state.scheduler[card.id] = nextState;
    STORE.set('scheduler', state.scheduler);

    const missedIdx = card.type === 'short'
      ? Array.from(new Set(s.missedPoints || [])).map(Number).filter((n) => Number.isInteger(n) && n >= 0).sort((a, b) => a - b)
      : [];
    if (card.type === 'short') {
      if (!state.progress.missedByCard || typeof state.progress.missedByCard !== 'object') state.progress.missedByCard = {};
      if (missedIdx.length) state.progress.missedByCard[card.id] = { idx: missedIdx, ts: now };
      else delete state.progress.missedByCard[card.id];
      STORE.set('progress', state.progress);
    }

    s.results.push({
      cardId: card.id, rating, correct, guessed, reasons,
      retry: !!item.retry, warmup: !!item.warmup, objective, at: now, missedPoints: missedIdx,
      stage: card.round, subject: card.subject, type: card.type
    });
    const wrong = !correct;
    if (wrong && !item.retry) s.items.push({ cardId: card.id, retry: true, warmup: false });

    // Multi-select bookkeeping: omissions and wrong picks are tracked separately.
    let omissions = 0;
    let wrongPicks = 0;
    if (card.type === 'choice') {
      const corr = card.correct || [];
      const sel = s.selected || [];
      omissions = corr.filter((id) => !sel.includes(id)).length;
      wrongPicks = sel.filter((id) => !corr.includes(id)).length;
    } else if (card.type === 'judge' && !correct) {
      wrongPicks = 1;
    }

    state.stats.dayKey = todayKey();
    state.stats.completedCards = (state.stats.completedCards || 0) + 1;
    STORE.set('stats', state.stats);

    const reviewEv = recordRevlog({
      type: 'review', ts: now, cardId: card.id, rating, correct, guessed,
      wrongReasons: reasons, source: s.source, sessionId: s.id,
      stage: card.round, cardType: card.type, subject: card.subject,
      retry: !!item.retry, warmup: !!item.warmup, newCard: isNewCard,
      omissions, wrongPicks, missedPoints: missedIdx,
      fsrs: {
        stability: nextState.stability, difficulty: nextState.difficulty, dueAt: nextState.dueAt,
        lastReviewAt: nextState.lastReviewAt, reps: nextState.reps, lapses: nextState.lapses,
        state: nextState.state, lastRating: nextState.lastRating, intervalDays: nextState.intervalDays,
        elapsedDays: nextState.elapsedDays, retention: nextState.retention, examCapped: nextState.examCapped
      },
      cardStateAfter: nextState
    });
    // 记录本次评分产生的事件 ID，撤销时只精准删除这些事件（绝不动更早的历史事件或中途产生的 AI 日志）
    const histTop = s.history[s.history.length - 1];
    if (histTop && reviewEv) histTop.reviewEventIds = [reviewEv.eventId];

    // Sequential-mode cursor is independent from FSRS scheduling.
    if (s.source === 'sequential' && Array.isArray(s.seqOrder) && s.seqOrder.length) {
      const idx = s.seqOrder.indexOf(card.id);
      if (idx >= 0) setSeqCursor(s.scope || 'mixed', (idx + 1) % s.seqOrder.length);
    }

    s.pos += 1;
    resetCardInteraction(s);
    if (s.pos >= s.items.length) {
      s.completed = true;
      s.paused = false;
      state.stats.sessions = (state.stats.sessions || 0) + 1;
      STORE.set('stats', state.stats);
      STORE.del('session');
      renderPractice();
      refreshDashboard();
      refreshInsightsVisibility();
      scrollPracticeTop();
      toast('这一轮刷完了，周报与排期已更新', 'i-check');
      return;
    }
    flushSession();
    renderPractice();
    refreshDashboard();
    scrollPracticeTop();
  }

  async function undoLast() {
    const s = state.session;
    if (!s || !Array.isArray(s.history) || !s.history.length) {
      toast('没有可以撤销的步骤（撤销只在当前页面未刷新前有效）', 'i-info');
      return;
    }
    const snap = s.history.pop();
    const rawRestored = Object.assign({}, snap.session, { history: s.history, paused: false });
    // 快照队列也要按当前题型/考频筛选重新裁剪：目标卡被过滤时换到可用卡并清掉旧交互，绝不把草稿/翻面套到另一题
    const restored = sanitizeSession(rawRestored) || rawRestored;
    state.session = restored;
    state.aiPanel = null;
    if (snap.stats) {
      state.stats = snap.stats;
      STORE.set('stats', state.stats);
    }
    if (snap.scheduler) {
      state.scheduler = snap.scheduler;
      STORE.set('scheduler', state.scheduler);
    }
    if (snap.progress) {
      state.progress = snap.progress;
      STORE.set('progress', state.progress);
    }
    if (Array.isArray(snap.reviewEventIds) && snap.reviewEventIds.length) {
      await STORE.deleteRevlogByEventIds(snap.reviewEventIds);
      const drop = new Set(snap.reviewEventIds.map(String));
      state.revlog = state.revlog.filter((e) => !(e && drop.has(String(e.eventId))));
      state.revlogCount = state.revlog.length;
    } else if (typeof snap.revlogLen === 'number' && state.revlog.length > snap.revlogLen) {
      // 兼容无 reviewEventIds 的旧会话快照：只弹末尾新增项，不整表重写
      const n = Math.min(snap.revlogLen, state.revlog.length);
      const removed = state.revlog.splice(n);
      const ids = removed.map((e) => e && e.eventId).filter(Boolean);
      if (ids.length) await STORE.deleteRevlogByEventIds(ids);
      state.revlogCount = state.revlog.length;
    }
    await flushSession();
    renderPractice();
    refreshDashboard();
    refreshInsightsVisibility();
    if (state.page !== 'practice') navigate('practice');
    toast('已撤销上一步（评分、排期与 revlog 一起回滚）', 'i-undo');
  }

  function handlePracticeAction(action, el) {
    const s = state.session;
    switch (action) {
      case 'prep-exit':
        navigate('today');
        break;
      case 'prep-go-library':
        navigate('library');
        break;
      case 'start-daily-prep':
        startSession({ source: 'daily' });
        break;
      case 'start-sequential-prep':
        startSession({ source: 'sequential' });
        break;
      case 'start-random-prep':
        startSession({ source: 'random' });
        break;
      case 'start-multi-prep':
        startSession({ source: 'multi' });
        break;
      case 'start-chapter-prep':
        startSession({ source: 'chapter', chapter: state.prepChapter || '' });
        break;
      case 'start-from-prep':
        startSession({ source: 'daily' });
        break;
      case 'resume-session':
        resumeSession();
        break;
      case 'discard-session':
        askDiscardSession();
        break;
      case 'pause-exit':
        pauseAndExit(true);
        break;
      case 'undo':
        undoLast();
        break;
      case 'select-option': {
        const card = currentCard();
        if (!s || !card || s.paused || s.view !== 'front') return;
        const value = el.dataset.value;
        if (card.multiple) {
          s.selected = s.selected.includes(value) ? s.selected.filter((v) => v !== value) : s.selected.concat(value);
        } else {
          s.selected = [value];
        }
        scheduleSaveSession(150);
        renderPractice();
        break;
      }
      case 'toggle-mask': {
        const card = currentCard();
        if (!s || !card || s.view !== 'front' || s.paused) return;
        const idx = Number(el.dataset.index);
        if (!Array.isArray(s.revealedMasks)) s.revealedMasks = [];
        s.revealedMasks = s.revealedMasks.includes(idx) ? s.revealedMasks.filter((i) => i !== idx) : s.revealedMasks.concat(idx);
        scheduleSaveSession(150);
        renderPractice();
        break;
      }
      case 'short-hint-level': {
        if (!s || s.view !== 'revealed' || s.paused) return;
        const lv = clamp(Number(el.dataset.level) || 0, 0, 2);
        s.shortLevel = lv;
        if (lv === 2) s.sawFullPoints = true;
        scheduleSaveSession(120);
        renderPractice();
        break;
      }
      case 'toggle-miss-point': {
        if (!s || s.view !== 'revealed' || s.paused) return;
        const card = currentCard();
        const idx = Number(el.dataset.index);
        if (!card || card.type !== 'short' || !Number.isInteger(idx)) return;
        if (clamp(Number(s.shortLevel) || 0, 0, 2) < 2) s.shortLevel = 2;
        if (!Array.isArray(s.missedPoints)) s.missedPoints = [];
        s.missedPoints = s.missedPoints.includes(idx) ? s.missedPoints.filter((i) => i !== idx) : s.missedPoints.concat(idx).sort((a, b) => a - b);
        scheduleSaveSession(120);
        renderPractice();
        break;
      }
      case 'toggle-lowfreq':
        setLowFreqOn(!lowFreqOn('mech'), 'mech');
        break;
      case 'set-freq-mode':
        setFreqModeFor(el.dataset.subject || 'mech', el.dataset.mode);
        break;
      case 'toggle-dictation':
        settings.shortDictation = !dictationOn();
        saveSettings();
        toast(settings.shortDictation ? '简答默写已开启：先打字，再翻面。' : '简答默写已关闭：先在纸上或心里作答，再翻面。', 'i-info');
        if (state.page === 'practice') renderPractice();
        break;
      case 'submit-answer':
        submitObjective();
        break;
      case 'reveal':
        revealCurrent();
        break;
      case 'toggle-guessed':
        if (!s || s.view !== 'revealed' || s.paused) return;
        s.guessed = !s.guessed;
        scheduleSaveSession(150);
        renderPractice();
        break;
      case 'select-reason': {
        if (!s || s.view !== 'revealed' || s.paused) return;
        const reason = el.dataset.reason;
        if (!WRONG_REASONS.includes(reason)) return;
        if (!Array.isArray(s.wrongReasons)) s.wrongReasons = [];
        s.wrongReasons = s.wrongReasons.includes(reason) ? s.wrongReasons.filter((r) => r !== reason) : s.wrongReasons.concat(reason);
        scheduleSaveSession(150);
        renderPractice();
        break;
      }
      case 'rate':
        gradeCurrent(el.dataset.rating);
        break;
      case 'ai-judge':
      case 'ai-socratic':
      case 'ai-variant':
        handleAiAction(action);
        break;
      case 'ai-regenerate': {
        const p = state.aiPanel;
        if (!s || !p || p.loading || !p.retryAction) break;
        handleAiAction(p.retryAction, { regenerate: true });
        break;
      }
      case 'finish-home':
        state.session = null;
        state.aiPanel = null;
        STORE.del('session');
        navigate('today');
        refreshDashboard();
        refreshInsightsVisibility();
        break;
      case 'finish-again': {
        const prev = state.session;
        if (!prev) break;
        const src = prev.source || 'daily';
        // 「只练这一张 / 从筛选列表刷」再来一轮应重练同一批题，而不是退化成整个题库或今日任务
        const ids = [];
        (prev.items || []).forEach((it) => { if (it && it.cardId && !ids.includes(it.cardId)) ids.push(it.cardId); });
        state.session = null;
        if ((src === 'preview' || src === 'browseFilter') && ids.length) {
          startSession({ source: src, cardIds: ids });
        } else if (src === 'chapter') {
          startSession({ source: 'chapter', chapter: prev.chapter || state.prepChapter || '' });
        } else {
          startSession({ source: src === 'preview' ? 'daily' : src });
        }
        break;
      }
      default:
        break;
    }
  }

  /* ───────────── 导航 / 页面切换 ───────────── */
  const PAGE_NAMES = { today: '今日', practice: '刷题', library: '题库', insights: '洞察', settings: '设置' };

  function navigate(page, opts = {}) {
    if (!PAGE_NAMES[page]) page = 'today';
    if (state.modalOpen) closeModal();
    if (page !== 'library' && state.browse) closeBrowse();
    state.page = page;
    document.body.dataset.page = page;
    document.body.classList.toggle('in-practice', page === 'practice');
    $$('.page').forEach((sec) => sec.classList.toggle('is-active', sec.dataset.page === page));
    $$('.nav-item[data-nav], .tab[data-nav]').forEach((btn) => {
      const on = btn.dataset.nav === page;
      btn.classList.toggle('is-active', on);
      if (on) btn.setAttribute('aria-current', 'page'); else btn.removeAttribute('aria-current');
    });
    const crumb = $('#crumb');
    if (crumb) crumb.textContent = PAGE_NAMES[page];
    if (page === 'practice') renderPractice();
    if (page === 'today') refreshDashboard();
    if (page === 'insights') refreshInsightsVisibility();
    if (page === 'today') drawRadars();
    if (opts.anchor) {
      requestAnimationFrame(() => {
        setTimeout(() => {
          const target = document.getElementById(opts.anchor);
          if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 50);
      });
      setTimeout(() => scrollPracticeTop(), 0);
    } else {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
    if (page === 'settings' && opts.anchor) {
      $$('.settings-index [data-scroll]').forEach((b) => b.classList.toggle('is-active', b.dataset.scroll === opts.anchor));
    }
  }

  /* ───────────── 弹层 ───────────── */
  function openModal(html, opts = {}) {
    const root = $('#modalRoot');
    if (!root) return;
    if (!state.modalOpen) state.lastFocused = document.activeElement;
    root.innerHTML = `<div class="modal-backdrop" data-modal-backdrop><div class="modal ${opts.cls || ''}" role="dialog" aria-modal="true" aria-label="${esc(opts.label || '对话框')}">${html}</div></div>`;
    document.body.classList.add('no-scroll');
    state.modalOpen = true;
    const focusSel = opts.focus || 'input:not([type="hidden"]), textarea, button, [tabindex]';
    setTimeout(() => {
      const target = root.querySelector(focusSel) || root.querySelector('.modal');
      if (target) {
        if (!target.hasAttribute('tabindex') && !/^(INPUT|TEXTAREA|BUTTON|SELECT)$/.test(target.tagName)) target.setAttribute('tabindex', '-1');
        target.focus({ preventScroll: true });
      }
    }, 30);
  }

  function closeModal() {
    const root = $('#modalRoot');
    if (!root || !state.modalOpen) return;
    root.innerHTML = '';
    document.body.classList.remove('no-scroll');
    state.modalOpen = false;
    if (state.lastFocused && typeof state.lastFocused.focus === 'function') {
      try { state.lastFocused.focus({ preventScroll: true }); } catch (err) { /* noop */ }
    }
    state.lastFocused = null;
  }

  function modalHeader(kicker, title) {
    return `<div class="modal-head"><div><p class="kicker">${esc(kicker)}</p><h2>${esc(title)}</h2></div><button class="modal-close" type="button" data-close-modal aria-label="关闭"><svg class="icon"><use href="#i-x"/></svg></button></div>`;
  }

  function openConfirm(cfg) {
    // requireType（如「清空」）：必须逐字输入指定词后确认按钮才可点，避免误触不可恢复的删除操作
    const gate = cfg.requireType
      ? `<div class="confirm-type-box"><label for="confirmTypeInput">为防止误操作，请在下方输入 <b>${esc(cfg.requireType)}</b> 后才能确认</label><input id="confirmTypeInput" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="输入「${esc(cfg.requireType)}」" aria-label="输入 ${esc(cfg.requireType)} 以确认"></div>`
      : '';
    openModal(`${modalHeader(cfg.kicker || 'CONFIRM · 确认', cfg.title || '确认操作')}
      <p class="modal-lede">${esc(cfg.copy || '')}</p>
      ${gate}
      <div class="modal-actions">
        <button class="btn btn-text" type="button" data-close-modal>取消</button>
        <button class="btn ${cfg.danger ? 'btn-danger' : 'btn-primary'}" type="button" id="confirmModalBtn"${cfg.requireType ? ' disabled' : ''}>${esc(cfg.confirmText || '确认')}</button>
      </div>`, { label: cfg.title || '确认操作' });
    const btn = $('#confirmModalBtn');
    if (!btn) return;
    if (cfg.requireType) {
      const input = $('#confirmTypeInput');
      const sync = () => { btn.disabled = !input || input.value.trim() !== cfg.requireType; };
      if (input) {
        input.addEventListener('input', sync);
        input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !btn.disabled) btn.click(); });
      }
      sync();
    }
    btn.addEventListener('click', () => {
      if (btn.disabled) return;
      if (typeof cfg.onConfirm === 'function') cfg.onConfirm();
    });
  }

  function openDemoInfoModal() {
    const total = DEMO_CARDS.length;
    const mech = DEMO_CARDS.filter((c) => c.subject === 'mech').length;
    const pol = DEMO_CARDS.filter((c) => c.subject === 'pol').length;
    const chapters = new Set(DEMO_CARDS.map((c) => c.chapter)).size;
    openModal(`${modalHeader('BANK · 题库说明', '题库与排期引擎说明')}
      <p class="modal-lede">内置题库共 ${total} 张（机械 ${mech} 张、政治 ${pol} 张、${chapters} 个章节/模块），按「科目 · 教材章名 → 小节」组织。</p>
      <div class="scope-cols">
        <div class="scope-col"><strong>题目来源</strong><p>默认来自内置题库文件 <code>bank.js</code>（机械第一至十章 + 政治，当前共 ${DEMO_CARDS.length} 张）；也可在设置 →「题库与本地数据」→「分科题库切换」按科目导入 JSON 替换该科题库，随时切回内置。</p></div>
        <div class="scope-col"><strong>本地排期</strong><p>FSRS-6 排期、三阶段新学（各学科独立解锁）、顺序/乱序、任务包、学情洞察与 AI 辅助全部由这 ${total} 张卡驱动，学习记录只保存在本机。</p></div>
      </div>
      <p class="form-note">「设置 → 题库与本地数据」里的题库开关只控制是否加载题目；关闭前会弹确认框，且保留暂停断点与学习记录。</p>
      <div class="modal-actions">
        <button class="btn btn-text" type="button" id="demoModalSettings">去题库设置</button>
        <button class="btn btn-primary" type="button" data-close-modal>继续</button>
      </div>`, { label: '题库说明' });
    const btn = $('#demoModalSettings');
    if (btn) btn.addEventListener('click', () => { closeModal(); navigate('settings', { anchor: 'settings-data' }); });
  }

  function openAboutModal() {
    openModal(`${modalHeader('ABOUT · 关于回炉', '一个只给自己用的记忆工作台')}
      <p class="modal-lede">回炉把《机械工程基础》与《政治》两科的刷题、排期、复盘放进同一个本地工具。没有账号、没有后端、没有社交，数据只存在这台设备上。</p>
      <div class="scope-cols">
        <div class="scope-col"><strong>已接入</strong>
          <div class="scope-pills">
            <span class="scope-pill do">网页端 · IndexedDB</span><span class="scope-pill do">Android + SQLite</span><span class="scope-pill do">FSRS-6 排期</span><span class="scope-pill do">三阶段新学</span><span class="scope-pill do">顺序游标 / 乱序池</span><span class="scope-pill do">今日任务包 / 积压均衡</span><span class="scope-pill do">学情洞察 / 雷达</span><span class="scope-pill do">最小包 PDF</span><span class="scope-pill do">AI 四件事</span><span class="scope-pill do">内置题库（${DEMO_CARDS.length} 张）</span>
          </div>
        </div>
        <div class="scope-col"><strong>题库来源</strong><p class="form-note" style="margin-top:6px">题目来自内置 <code>bank.js</code> 或按科目导入的 JSON 题库（机械第一至十章 + 政治，当前共 ${DEMO_CARDS.length} 张），按「科目 · 教材章名」动态分组。</p></div>
      </div>
      <p class="form-note">版本 ${APP_VERSION} · 本地优先 · 数据不出设备。AI 只有你填了配置并开启才工作；AI 结果仅供参考，自评说了算。</p>
      <div class="modal-actions"><button class="btn btn-primary" type="button" data-close-modal>知道了</button></div>`, { label: '关于回炉' });
  }

  function openInstallHelp() {
    openModal(`${modalHeader('INSTALL · 安装到主屏', '把回炉装到主屏')}
      <p class="modal-lede">安装后可以从主屏快捷打开，像独立窗口一样使用。数据仍只存在这台设备里。</p>
      <div class="scope-cols">
        <div class="scope-col"><strong>Android · Chrome / Edge</strong><p>右上角菜单 <b>⋮</b> → <b>安装应用</b> 或 <b>添加到主屏幕</b> → 确认。</p></div>
        <div class="scope-col"><strong>iPhone · Safari</strong><p>底部分享按钮 <b>↑</b> → <b>添加到主屏幕</b> → 添加。</p></div>
        <div class="scope-col"><strong>Windows · Chrome / Edge</strong><p>地址栏右侧的安装图标，或菜单 → <b>应用</b> → <b>将此站点作为应用安装</b>。</p></div>
        <div class="scope-col"><strong>联网访问说明</strong><p>离线缓存已关闭：每次打开需联网加载页面与题库；本机刷题记录仍保存在当前浏览器里。</p></div>
      </div>
      <div class="modal-actions"><button class="btn btn-primary" type="button" data-close-modal>知道了</button></div>`, { label: '安装方法' });
  }

  function openProfileModal(profileId) {
    const editing = profileId ? settings.aiProfiles.find((p) => p.id === profileId) : null;
    openModal(`${modalHeader('AI PROFILE · 配置档', editing ? '编辑 OpenAI 兼容接口' : '新增 OpenAI 兼容接口')}
      <p class="modal-lede">配置只存在本机；保存后可立即在刷题、AI 工具里真实调用。Key 只保存在本机。</p>
      <form id="profileForm" novalidate>
        <input type="hidden" name="profileId" value="${editing ? esc(editing.id) : ''}">
        <div class="form-grid">
          <label class="field"><span>配置名称</span><input name="name" type="text" maxlength="40" placeholder="例如：DeepSeek 主力" value="${esc(editing ? editing.name : '')}" autocomplete="off"></label>
          <label class="field"><span>模型</span><input name="model" type="text" maxlength="80" placeholder="例如：deepseek-chat" value="${esc(editing ? editing.model : '')}" autocomplete="off" spellcheck="false"></label>
          <label class="field wide"><span>Base URL</span><input name="baseUrl" type="url" placeholder="https://api.deepseek.com/v1" value="${esc(editing ? editing.baseUrl : '')}" autocomplete="off" spellcheck="false"></label>
          <label class="field wide"><span>API Key</span><input name="apiKey" type="password" autocomplete="new-password" placeholder="${editing && editing.apiKey ? '已保存；留空表示不修改' : 'sk-...'}"></label>
        </div>
        <p class="form-note">兼容任意 OpenAI Chat Completions 风格的接口（DeepSeek、通义、Kimi、自建网关等）。Key 只存在本机 IndexedDB / SQLite，仅发送给你填写的 Base URL；请求失败或超额时自动退化本地关键词兜底。</p>
        <div class="modal-actions">
          <button class="btn btn-text" type="button" data-close-modal>取消</button>
          <button class="btn btn-primary" type="submit">保存配置档</button>
        </div>
      </form>`, { label: editing ? '编辑配置档' : '新增配置档', focus: 'input[name="name"]' });
  }

  function saveProfileFromForm(form) {
    const fd = new FormData(form);
    const id = String(fd.get('profileId') || '');
    const name = String(fd.get('name') || '').trim();
    const baseUrl = String(fd.get('baseUrl') || '').trim();
    const model = String(fd.get('model') || '').trim();
    const apiKey = String(fd.get('apiKey') || '').trim();
    if (!name) { toast('先给这个配置档起个名字', 'i-info'); form.elements.name.focus(); return; }
    if (!/^https?:\/\//i.test(baseUrl)) { toast('Base URL 需要以 http:// 或 https:// 开头', 'i-info'); form.elements.baseUrl.focus(); return; }
    if (id) {
      const p = settings.aiProfiles.find((x) => x.id === id);
      if (!p) return;
      p.name = name; p.baseUrl = baseUrl; p.model = model;
      if (apiKey) p.apiKey = apiKey;
      if (!settings.activeProfileId) settings.activeProfileId = p.id;
    } else {
      const p = { id: 'p-' + Date.now().toString(36), name, baseUrl, model, apiKey };
      settings.aiProfiles.push(p);
      if (!settings.activeProfileId) settings.activeProfileId = p.id;
    }
    saveSettings();
    closeModal();
    toast('配置档已保存到本机', 'i-check');
  }

  function askDeleteProfile(id) {
    const p = settings.aiProfiles.find((x) => x.id === id);
    if (!p) return;
    openConfirm({
      kicker: 'DELETE · 删除配置档',
      title: `删除「${p.name}」？`,
      copy: '配置档与其中的 API Key 会从本机删除；学习记录与刷题进度不受影响。',
      confirmText: '删除配置档',
      danger: true,
      onConfirm: () => {
        settings.aiProfiles = settings.aiProfiles.filter((x) => x.id !== id);
        if (settings.activeProfileId === id) settings.activeProfileId = settings.aiProfiles[0] ? settings.aiProfiles[0].id : '';
        saveSettings();
        closeModal();
        toast('配置档已删除', 'i-trash');
      }
    });
  }

  /* ───────────── 文件保存（最小包 PDF 用） ───────────── */
  async function downloadFile(filename, mime, content) {
    if (STORE.isAndroid && window.AndroidDB && typeof window.AndroidDB.saveFile === 'function') {
      try {
        const raw = window.AndroidDB.saveFile(filename, mime, content);
        const res = JSON.parse(raw || '{}');
        if (res.ok) { toast(`已保存到 ${res.location || '下载目录'}`, 'i-check'); return true; }
        toast('保存失败：' + (res.error || '未知错误'), 'i-info');
        return false;
      } catch (err) {
        toast('保存失败：' + (err && err.message ? err.message : '未知错误'), 'i-info');
        return false;
      }
    }
    try {
      const blob = new Blob([content], { type: `${mime};charset=utf-8` });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = filename; a.rel = 'noopener';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 3500);
      toast(`已导出 ${filename}`, 'i-download');
      return true;
    } catch (err) {
      toast('导出失败：' + (err && err.message ? err.message : '未知错误'), 'i-info');
      return false;
    }
  }

  /* ───────────── 通用 HTTP（AI 请求用，带超时与异步原生桥） ───────────── */
  function bytesToBase64(bytes) {
    let bin = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    return btoa(bin);
  }

  const httpPending = new Map();
  let httpSeq = 0;
  window.__huiluHttpDone = function (reqId, rawResult) {
    const entry = httpPending.get(String(reqId));
    if (!entry) return;
    httpPending.delete(String(reqId));
    clearTimeout(entry.timer);
    try {
      const res = typeof rawResult === 'string' ? JSON.parse(rawResult) : (rawResult || {});
      entry.resolve({ ok: !!res.ok, status: Number(res.status) || 0, body: res.body || '', error: res.error || '' });
    } catch (err) {
      entry.resolve({ ok: false, status: 0, body: '', error: '原生网络返回格式异常' });
    }
  };

  function friendlyHttpError(err, url, timeoutMs) {
    const raw = (err && err.message) ? err.message : String(err || '');
    const sec = Math.round((timeoutMs || 30000) / 1000);
    if (err && (err.name === 'AbortError' || err.name === 'TimeoutError')) return `请求超时（${sec} 秒无响应），请检查网络或确认服务器在线`;
    if (/timed?out|sockettimeout|请求超时/i.test(raw)) return `请求超时（${sec} 秒无响应），请检查网络或确认服务器在线`;
    const fetchFail = (err && err instanceof TypeError) || /failed to fetch|networkerror|load failed|network request failed|econnrefused|enotfound|failed to connect|unable to resolve host|network is unreachable/i.test(raw);
    if (fetchFail) {
      if (location.protocol === 'https:' && /^http:\/\//i.test(String(url || ''))) {
        return '浏览器拦截了 HTTP 明文请求（HTTPS 页面不能直连 http:// 接口）：请改用 HTTPS 的 AI 接口地址，或在安卓 App 内访问局域网 HTTP 服务';
      }
      return '无法连接服务器或跨域被拦截（CORS）：请检查接口地址是否正确、服务是否在线；网页端需接口允许跨域（CORS），安卓 App 走原生网络不受跨域限制';
    }
    return raw || '网络请求失败';
  }

  async function httpRequest(method, url, headers, body, opts = {}) {
    const m = String(method || 'GET').toUpperCase();
    const timeoutMs = Math.max(3000, Number(opts.timeoutMs) || 30000);
    if (STORE.isAndroid && window.AndroidDB && typeof window.AndroidDB.httpRequestAsync === 'function') {
      return new Promise((resolve) => {
        const reqId = 'h' + (++httpSeq) + '-' + Date.now().toString(36);
        const timer = setTimeout(() => {
          httpPending.delete(reqId);
          resolve({ ok: false, status: 0, body: '', error: `请求超时（${Math.round(timeoutMs / 1000)} 秒无响应），请检查网络或确认服务器在线` });
        }, timeoutMs + 3000);
        httpPending.set(reqId, { resolve, timer });
        try {
          window.AndroidDB.httpRequestAsync(reqId, m, String(url), JSON.stringify(headers || {}), body == null ? '' : String(body), timeoutMs);
        } catch (err) {
          clearTimeout(timer);
          httpPending.delete(reqId);
          resolve({ ok: false, status: 0, body: '', error: friendlyHttpError(err, url, timeoutMs) });
        }
      });
    }
    if (STORE.isAndroid && window.AndroidDB && typeof window.AndroidDB.httpRequest === 'function') {
      try {
        const raw = window.AndroidDB.httpRequest(String(method || 'GET'), String(url), JSON.stringify(headers || {}), body == null ? '' : String(body));
        const res = JSON.parse(raw || '{}');
        return { ok: !!res.ok, status: Number(res.status) || 0, body: res.body || '', error: res.error || '' };
      } catch (err) {
        return { ok: false, status: 0, body: '', error: friendlyHttpError(err, url, timeoutMs) };
      }
    }
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const resp = await fetch(url, { method: m, headers: headers || {}, body: (body == null || m === 'GET' || m === 'HEAD') ? undefined : body, cache: 'no-store', signal: ctrl.signal });
      const text = await resp.text();
      return { ok: resp.ok, status: resp.status, body: text, error: resp.ok ? '' : `HTTP ${resp.status}` };
    } catch (err) {
      return { ok: false, status: 0, body: '', error: friendlyHttpError(err, url, timeoutMs) };
    } finally {
      clearTimeout(timer);
    }
  }

  /* ───────────── AI（OpenAI 兼容，可选，失败退化本地） ───────────── */
  function chatCompletionsUrl(base) {
    const b = String(base || '').trim().replace(/\/+$/, '');
    return /\/chat\/completions$/i.test(b) ? b : b + '/chat/completions';
  }
  function aiUsageToday() {
    const start = ENGINE.studyDayStart(new Date(), settings.dayBoundary || 4).getTime();
    const done = state.revlog.filter((e) => e && e.type === 'ai' && e.cached !== true && e.ts >= start).length;
    // 已发出但尚未返回的请求也占额度：快速连点不能绕开单日上限
    return done + (state.aiInFlight || 0);
  }
  function fillPromptTemplate(tpl, vars) {
    return String(tpl || '').replace(/\{\{\s*(\w+)\s*\}\}/g, (m, k) => (Object.prototype.hasOwnProperty.call(vars, k) ? String(vars[k] == null ? '' : vars[k]) : m));
  }
  function aiHash(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return (h >>> 0).toString(36);
  }

  async function callAi(kind, variables, opts = {}) {
    const profile = activeProfile();
    if (!aiReady() || !profile) { const e = new Error('AI 未启用或缺少 API Key'); e.code = 'not_configured'; throw e; }
    const tpl = (settings.prompts && settings.prompts[kind]) || DEFAULT_PROMPTS[kind] || '';
    const basePrompt = fillPromptTemplate(tpl, variables || {});
    const baseKey = aiHash([kind, profile.id, profile.baseUrl, profile.model, basePrompt].join('\n'));
    // 重新生成：给模型换角度提示 + 独立缓存键（不读旧缓存），成功后同时覆盖基础键，之后普通点击也拿到新版
    const regen = !!opts.regenerate;
    const regenSeq = regen ? Math.max(1, Math.round(Number(opts.regenSeq) || 1)) : 0;
    const userPrompt = regen
      ? `${basePrompt}\n\n（重新生成第 ${regenSeq} 次：上一次的回答不够理想。请换一个不同的分析角度或提问方式重新作答，不要复述上一版。）`
      : basePrompt;
    const cacheKey = regen ? aiHash([baseKey, 'regen', regenSeq].join('\n')) : baseKey;
    if (!regen && settings.aiCache && state.aiCache && state.aiCache[cacheKey]) {
      return { text: state.aiCache[cacheKey].text, cached: true, kind };
    }
    const limit = Math.max(0, Number(settings.aiDailyLimit) || 0);
    const used = aiUsageToday();
    if (used >= limit) { const e = new Error(`今日 AI 调用已达上限（${limit} 次）`); e.code = 'limit'; throw e; }
    const body = JSON.stringify({
      model: profile.model || undefined,
      messages: [
        { role: 'system', content: '你是「回炉」学习工具里的 AI 助手。只输出被要求的内容，简洁、严谨，不虚构；不要替学生做最终自评。' },
        { role: 'user', content: userPrompt }
      ],
      temperature: regen ? 0.6 : 0.2,
      stream: false
    });
    let ok = false; let status = 0; let text = ''; let errMsg = '';
    // 发出请求即占用单日额度（成功后记录 revlog 事件时正式计入），避免并发连点突破限额
    state.aiInFlight = (state.aiInFlight || 0) + 1;
    try {
      try {
        const res = await httpRequest('POST', chatCompletionsUrl(profile.baseUrl), { 'Content-Type': 'application/json', Authorization: 'Bearer ' + profile.apiKey }, body, { timeoutMs: 60000 });
        status = res.status;
        if (!res.ok) throw new Error(res.error || `HTTP ${res.status}`);
        let data;
        try { data = JSON.parse(res.body); } catch (e) { throw new Error('接口返回的不是 JSON'); }
        const content = data && data.choices && data.choices[0] && ((data.choices[0].message && data.choices[0].message.content) || data.choices[0].text);
        if (!content) throw new Error((data && data.error && data.error.message) || '接口没有返回内容');
        text = String(content).trim();
        ok = true;
      } catch (err) {
        errMsg = err && err.message ? err.message : String(err);
      }
    } finally {
      state.aiInFlight = Math.max(0, (state.aiInFlight || 0) - 1);
    }
    recordRevlog({ type: 'ai', ts: Date.now(), kind, profileId: profile.id, cardId: opts.cardId || null, cached: false, ok, status });
    if (!ok) { const e = new Error(errMsg || 'AI 调用失败'); e.code = 'network'; throw e; }
    if (settings.aiCache) {
      const entry = { text, ts: Date.now(), kind };
      state.aiCache[baseKey] = entry;
      if (cacheKey !== baseKey) state.aiCache[cacheKey] = entry;
      const keys = Object.keys(state.aiCache);
      if (keys.length > 80) { keys.sort((a, b) => state.aiCache[a].ts - state.aiCache[b].ts); keys.slice(0, keys.length - 80).forEach((k) => delete state.aiCache[k]); }
      await STORE.set('aiCache', state.aiCache);
    }
    return { text, cached: false, kind };
  }

  function localKeywordCheck(card, draft) {
    const keywords = (card && Array.isArray(card.keywords) && card.keywords.length) ? card.keywords : [];
    if (!keywords.length) {
      const pts = (card && card.referencePoints) || [];
      return `本地对照（未调用 AI）\n参考得分点共 ${pts.length} 条；本地不做语义判分，请逐条对照你的默写后自评。\n提示：先看关键词有没有写出来，再看每一点是否成句。`;
    }
    const norm = (s) => String(s == null ? '' : s).toLowerCase().replace(/[\s，。；、,.;:：“”"'（）()？！?！—\-]/g, '');
    const d = norm(draft);
    const hits = []; const misses = [];
    keywords.forEach((k) => {
      const nk = norm(k);
      if (!nk) return;
      let hit = d.includes(nk);
      if (!hit && nk.length >= 4) {
        const core = nk.replace(/[的了和是及与]/g, '');
        if (core.length >= 2 && d.includes(core)) hit = true;
      }
      (hit ? hits : misses).push(k);
    });
    return `本地关键词对照（未调用 AI）\n命中 ${hits.length}/${keywords.length}：${hits.join('、') || '无'}\n遗漏：${misses.join('、') || '无'}\n提示：命中关键词≠拿到满分，回到得分点看表述是否完整；最终自评仍由你决定。`;
  }
  function localSocratic(card) {
    return `先别急着看答案，试着回答这两个问题：\n① 题干的关键词是哪几个？它问的是「${card.point || '哪个概念'}」吗？\n② 你刚才选错的那个选项，它实际上对应哪个概念？\n把答案写下来，再点开解析对照。`;
  }
  function objectiveAnswerText(card, s) {
    if (card.type === 'choice') return (card.correct || []).map((id) => { const o = (card.options || []).find((x) => x.id === id); return o ? `${id}. ${o.text}` : id; }).join('；');
    if (card.type === 'judge') return card.correct ? '正确' : '错误';
    return ENGINE.cardAnswerText(card);
  }
  function selectedAnswerText(card, s) {
    const sel = s.selected || [];
    if (!sel.length) return '未作答';
    if (card.type === 'choice') return sel.map((id) => { const o = (card.options || []).find((x) => x.id === id); return o ? `${id}. ${o.text}` : id; }).join('；');
    if (card.type === 'judge') return sel[0] === 'T' ? '正确' : '错误';
    return sel.join('、');
  }

  function setAiPanel(panel) {
    state.aiPanel = panel;
    if (state.page === 'practice') renderPractice();
    setTimeout(() => {
      const el = document.querySelector('.ai-result');
      if (el && typeof el.scrollIntoView === 'function') { try { el.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (e) { /* noop */ } }
    }, 60);
  }

  async function handleAiAction(action, opts = {}) {
    // 已有 AI 请求在途时忽略重复点击（配合 aiInFlight 限额，防连点超发）
    if (state.aiPanel && state.aiPanel.loading) return;
    const s = state.session;
    const baseCard = currentCard();
    if (!s || !baseCard) return;
    const card = resolveCard(baseCard, s);
    const regen = !!opts.regenerate;
    const regenSeq = regen ? (state.aiRegenSeq = (state.aiRegenSeq || 0) + 1) : 0;
    const callOpts = { cardId: card.id, regenerate: regen, regenSeq };
    if (action === 'ai-judge') {
      if (!dictationOn()) { toast('默写开关已关闭，没有作答可对照；先打开默写再判分。', 'i-info'); return; }
      const draft = s.draft || '';
      const fallback = localKeywordCheck(baseCard, draft);
      if (!settings.aiJudgeShort) { setAiPanel({ cardId: card.id, title: '本地关键词对照（AI 判分开关关闭）', text: fallback, note: '本次未调用 AI；自评不受影响。' }); return; }
      if (!aiReady()) { setAiPanel({ cardId: card.id, title: '本地关键词对照 · 未调用 AI', text: fallback, note: '配置并启用 AI 后，才会请求踩点判分参考。' }); return; }
      if (!draft.trim()) { toast('先写点东西再让 AI 对照；空着交白卷只能自评。', 'i-info'); return; }
      setAiPanel({ cardId: card.id, retryAction: 'ai-judge', loading: true, title: regen ? 'AI 踩点判分参考 · 重新生成中' : 'AI 踩点判分参考 · 请求中' });
      try {
        const res = await callAi('shortJudge', { question: ENGINE.cardQuestionText(baseCard), reference: (card.referencePoints || []).join('\n'), answer: draft }, callOpts);
        setAiPanel({ cardId: card.id, retryAction: 'ai-judge', title: 'AI 踩点判分参考', text: res.text, cached: res.cached, note: '只作踩点参考，不替代你的自评；最终评分仍由你选。' });
      } catch (err) {
        setAiPanel({ cardId: card.id, retryAction: 'ai-judge', title: 'AI 调用失败 · 已退化为本地关键词对照', text: fallback, note: `${err.message}。自评不受影响。` });
      }
      return;
    }
    if (action === 'ai-socratic') {
      const reason = (s.wrongReasons || []).join('、') || '未选择（可选错因后再试）';
      const fallback = localSocratic(baseCard);
      if (!aiReady() || !settings.aiSocratic) {
        setAiPanel({ cardId: card.id, title: '本地苏格拉底式追问 · 未调用 AI', text: fallback, note: !aiReady() ? '启用 AI 后由模型生成追问；当前为本地提示。' : '设置里关闭了 AI 苏格拉底追问。' });
        return;
      }
      setAiPanel({ cardId: card.id, retryAction: 'ai-socratic', loading: true, title: regen ? 'AI 苏格拉底式追问 · 重新生成中' : 'AI 苏格拉底式追问 · 请求中' });
      try {
        const res = await callAi('socratic', { question: card.stem || card.title, answer: objectiveAnswerText(baseCard, s), user_answer: selectedAnswerText(baseCard, s), reason }, callOpts);
        setAiPanel({ cardId: card.id, retryAction: 'ai-socratic', title: 'AI 苏格拉底式追问', text: res.text, cached: res.cached, note: '一次只问一个问题；先自己回答，再看解析。' });
      } catch (err) {
        setAiPanel({ cardId: card.id, retryAction: 'ai-socratic', title: 'AI 追问失败 · 已退化为本地提示', text: fallback, note: `${err.message}。` });
      }
      return;
    }
    if (action === 'ai-variant') {
      if (!aiReady()) {
        setAiPanel({ cardId: card.id, title: '变式改写需要先开启 AI', text: '当前未配置 API。\n在「设置 → AI 助手」启用并填好 OpenAI 兼容接口后，这里会按原题同考点改写一道变式，并给出答案与解析。\n自评与刷题不依赖 AI，可继续正常进行。', note: '本次未调用 AI，也不会写入题库。' });
        return;
      }
      const reason = (s.wrongReasons || []).join('、') || (isObjective(baseCard) ? (computeCorrect(baseCard, s) ? '答对但想巩固' : '答错') : '自评待巩固');
      setAiPanel({ cardId: card.id, retryAction: 'ai-variant', loading: true, title: regen ? 'AI 变式改写 · 重新生成中' : 'AI 变式改写 · 请求中' });
      try {
        const res = await callAi('variant', { question: ENGINE.cardQuestionText(baseCard), answer: ENGINE.cardAnswerText(baseCard), reason }, callOpts);
        setAiPanel({ cardId: card.id, retryAction: 'ai-variant', title: 'AI 变式改写（同考点）', text: res.text, cached: res.cached, note: '变式只作练习补充，不会写入题库，也不计入 FSRS。' });
      } catch (err) {
        setAiPanel({ cardId: card.id, retryAction: 'ai-variant', title: 'AI 变式改写失败', text: `调用失败：${err.message}\n这道题仍可按原计划自评；稍后可重试，或在设置里检查接口配置。`, note: '本次失败仍计入单日调用额度。' });
      }
    }
  }

  /* ───────────── AI 工具：卡片质检 ───────────── */
  function aiToolModalHTML() {
    const cards = activeCards();
    const body = cards.length
      ? `<label class="field"><span>选择要质检的卡片</span><select name="cardId">${cards.map((c) => `<option value="${esc(c.id)}">${esc(TYPE_META[c.type].label)} · ${esc(c.title)}</option>`).join('')}</select></label>
          <p class="form-note">AI 只输出「必须修改 / 建议修改 / 通过」，不会改写卡片或替你做自评。</p>`
      : `<label class="field"><span>卡片 JSON</span><textarea name="cardJson" rows="7" placeholder="粘贴一张卡的 JSON。"></textarea></label>`;
    const res = state.aiToolResult && state.aiToolResult.tool === 'qc' ? state.aiToolResult : null;
    const resultHtml = res ? aiToolResultHtml(res) : '';
    return `${modalHeader('AI · 可选工具', '卡片质检')}
      <p class="modal-lede">检查一卡一问、答案唯一、无歧义、过时表述、公式单位与适用条件。</p>
      <form id="aiToolForm">
        <input type="hidden" name="tool" value="qc">
        <div class="form-grid">${body}</div>
        <div class="modal-actions">
          <span class="left-note" id="aiToolUsage">今日已调用 ${aiUsageToday()} / ${settings.aiDailyLimit} 次${aiReady() ? '' : ' · 尚未配置 AI'}</span>
          <button class="btn btn-text" type="button" data-close-modal>关闭</button>
          <button class="btn btn-primary" type="submit">开始质检</button>
        </div>
      </form>
      <div id="aiToolResult">${resultHtml}</div>`;
  }

  function openAiToolModal() {
    state.aiToolResult = null;
    openModal(aiToolModalHTML(), { label: '卡片质检', cls: 'modal-wide', focus: '#aiToolForm select' });
  }

  function aiToolResultHtml(res) {
    const regenBtn = res.tool === 'qc' && res.vars && !res.loading
      ? `<button class="btn btn-sm btn-text ai-regen-btn" type="button" data-action="ai-tool-regenerate"><svg class="icon"><use href="#i-rotate"/></svg>重新生成</button>`
      : '';
    return `<div class="ai-result ${res.loading ? 'is-loading' : ''}"><div class="ai-result-head"><strong>${esc(res.title)}${res.cached ? ' · 命中缓存' : ''}</strong>${regenBtn}</div><div class="ai-result-body">${res.loading ? '正在请求 AI…' : esc(res.text || '')}</div>${res.note ? `<small>${esc(res.note)}</small>` : ''}</div>`;
  }

  function renderAiToolResult(res) {
    const submit = document.querySelector('#aiToolForm button[type="submit"]');
    if (submit) submit.disabled = !!(res && res.loading);
    const host = $('#aiToolResult');
    if (!host) return;
    if (!res) { host.innerHTML = ''; return; }
    host.innerHTML = aiToolResultHtml(res);
    const usage = $('#aiToolUsage');
    // 渲染 loading 时请求还没进入 callAi 的 inFlight 计数，这里补 +1，让界面显示已占用的额度
    const usedNow = aiUsageToday() + (res.loading ? 1 : 0);
    if (usage) usage.textContent = `今日已调用 ${usedNow} / ${settings.aiDailyLimit} 次${aiReady() ? '' : ' · 尚未配置 AI'}`;
  }

  async function regenerateAiTool() {
    const cur = state.aiToolResult;
    if (!cur || cur.loading || cur.tool !== 'qc' || !cur.vars) return;
    const seq = state.aiToolSeq = (state.aiToolSeq || 0) + 1;
    state.aiToolResult = { tool: 'qc', loading: true, title: 'AI 卡片质检结果 · 重新生成中', vars: cur.vars };
    renderAiToolResult(state.aiToolResult);
    try {
      const res = await callAi('qc', cur.vars, { regenerate: true, regenSeq: seq });
      state.aiToolResult = { tool: 'qc', title: 'AI 卡片质检结果', text: res.text, cached: res.cached, note: '只读质检，不改写原卡；这是重新生成的版本。', vars: cur.vars };
    } catch (err) {
      const limitHit = err && err.code === 'limit';
      state.aiToolResult = { tool: 'qc', title: 'AI 卡片质检结果 · 调用失败', text: `调用失败：${err.message}\n${limitHit ? '本次被单日上限拦截，没有发出请求。可在「设置 → AI 助手」调高单日调用上限，或明天再试（凌晨 4 点刷新）。' : '请检查 Base URL / 模型 / Key 与网络；未配置或失败不会影响本地刷题。'}`, note: limitHit ? '被上限拦截：未发出请求，不计入额度。' : '本次失败仍计入单日调用额度。', vars: cur.vars };
    }
    renderAiToolResult(state.aiToolResult);
  }

  async function runAiToolForm(form) {
    if (state.aiToolResult && state.aiToolResult.loading) return;
    const fd = new FormData(form);
    const tool = 'qc';
    if (!aiReady()) {
      state.aiToolResult = { tool, title: '需要先配置 AI', text: '当前未启用或缺少 API Key。\n请到「设置 → AI 助手」启用总开关并新增配置档（Base URL / 模型 / Key）。\n配置完成后再回来，这里会真实调用你填写的 OpenAI 兼容接口。', note: '本次未调用 AI，也不会改写卡片。' };
      renderAiToolResult(state.aiToolResult);
      return;
    }
    let vars = {}; const title = 'AI 卡片质检结果';
    let card = null;
    const cardId = String(fd.get('cardId') || '');
    if (cardId) card = getCard(cardId);
    else {
      try { card = JSON.parse(String(fd.get('cardJson') || '')); } catch (e) { toast('卡片 JSON 解析失败。', 'i-info'); return; }
    }
    if (!card) { toast('没有可质检的卡片。', 'i-info'); return; }
    vars = { card_json: JSON.stringify(card, null, 2) };
    state.aiToolResult = { tool, loading: true, title: `${title} · 请求中`, vars };
    renderAiToolResult(state.aiToolResult);
    try {
      const res = await callAi('qc', vars, {});
      state.aiToolResult = { tool, title, text: res.text, cached: res.cached, note: '只读质检，不改写原卡。', vars };
    } catch (err) {
      const limitHit = err && err.code === 'limit';
      state.aiToolResult = { tool, title: `${title} · 调用失败`, text: `调用失败：${err.message}\n${limitHit ? '本次被单日上限拦截，没有发出请求。可在「设置 → AI 助手」调高单日调用上限，或明天再试（凌晨 4 点刷新）。' : '请检查 Base URL / 模型 / Key 与网络；未配置或失败不会影响本地刷题。'}`, note: limitHit ? '被上限拦截：未发出请求，不计入额度。' : '本次失败仍计入单日调用额度。', vars };
    }
    renderAiToolResult(state.aiToolResult);
  }

  /* ───────────── 考前最小包 PDF 导出 ───────────── */
  function loadScriptOnce(src, check) {
    if (check()) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src; s.async = true;
      s.onload = () => resolve();
      s.onerror = () => reject(new Error(`加载失败：${src}`));
      document.head.appendChild(s);
    });
  }
  async function ensurePdfLibs() {
    await loadScriptOnce('./vendor/html2canvas.min.js', () => typeof window.html2canvas === 'function');
    await loadScriptOnce('./vendor/jspdf.umd.min.js', () => !!(window.jspdf && window.jspdf.jsPDF));
  }
  async function downloadBytes(filename, mime, bytes) {
    if (STORE.isAndroid && window.AndroidDB && typeof window.AndroidDB.saveBytes === 'function') {
      try {
        const raw = window.AndroidDB.saveBytes(filename, mime, bytesToBase64(bytes));
        const res = JSON.parse(raw || '{}');
        if (res.ok) { toast(`已保存到 ${res.location || '下载/Huilu'}`, 'i-download'); return true; }
        toast('保存失败：' + (res.error || '未知错误'), 'i-info');
        return false;
      } catch (err) { toast('保存失败：' + (err.message || err), 'i-info'); return false; }
    }
    try {
      const blob = new Blob([bytes], { type: mime });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = filename; a.rel = 'noopener';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      toast(`已导出 ${filename}`, 'i-download');
      return true;
    } catch (err) { toast('导出失败：' + (err.message || err), 'i-info'); return false; }
  }

  const PDF_AVAILABLE_HEIGHT = 980;
  function pdfBlock(html) { return `<div class="pdf-block">${html}</div>`; }
  function pdfHeader(kicker, title, subtitle, meta) {
    return `<div class="pdf-head"><div class="pdf-brandline"><span class="pdf-logo">回</span><span class="pdf-brandname">回炉 Huilu</span><span class="pdf-brandtag">${esc(kicker)}</span></div><h1 class="pdf-h1">${esc(title)}</h1>${subtitle ? `<p class="pdf-sub">${esc(subtitle)}</p>` : ''}<div class="pdf-meta">${esc(meta)}</div></div>`;
  }
  function buildMinPackPdfBlocks(report) {
    const pack = report.minimalPack;
    const left = ENGINE.daysUntil(settings.examDate, new Date());
    const blocks = [];
    const examTxt = settings.examDate ? `${settings.examDate}${left !== null && left >= 0 ? `（还有 ${left} 天）` : ''}` : '未设置考试日';
    blocks.push(pdfHeader('考前 24 小时 · 最小复习包', '进考场前，只看这些', '按到期与回炉、公式条件、帽子对比、低掌握度实时挑选；可打印或存为 PDF。', `目标考试日 ${examTxt} · 共 ${pack.cardCount} 张 · 预计 ${pack.estimatedMinutes} 分钟 · 生成于 ${new Date(pack.generatedAt).toLocaleString('zh-CN')}`));
    blocks.push(pdfBlock('<p class="pdf-callout">用法：先看题干，在心里或纸上写出答案，再对照下方「答案」；错过的题在旁边打勾，进考场前只看打勾项。不要在这里学新知识。</p>'));
    let n = 0;
    pack.sections.forEach((sec) => {
      blocks.push(pdfBlock(`<h2 class="pdf-h2">${esc(sec.title)} <span class="pdf-count">${sec.cards.length} 张</span></h2><p class="pdf-note">${esc(sec.hint)}</p>`));
      sec.cards.forEach((card) => {
        n += 1;
        const meta = TYPE_META[card.type] ? TYPE_META[card.type].label : card.type;
        const tag = card.tags && card.tags[0] ? ` · ${card.tags[0]}` : '';
        blocks.push(pdfBlock(`<div class="pdf-card">
          <div class="pdf-cardhead"><span class="pdf-num">${pad2(n)}</span><span class="pdf-tag">${esc(meta)} · ${esc(SUBJECTS[card.subject] ? SUBJECTS[card.subject].short : card.subject)}${esc(tag)}</span><span class="pdf-chapter">${esc(card.chapter || '')}</span></div>
          <h3>${esc(ENGINE.cardQuestionText(card)).replace(/\n/g, '<br>')}</h3>
          <div class="pdf-answer"><b>答案 / 得分点</b>${esc(ENGINE.cardAnswerText(card)).replace(/\n/g, '<br>')}</div>
          ${card.type === 'short' && state.progress.missedByCard && state.progress.missedByCard[card.id] && (state.progress.missedByCard[card.id].idx || []).length
            ? `<p class="pdf-missed"><b>你常漏的要点</b> ${(state.progress.missedByCard[card.id].idx || []).slice(0, 4).map((i) => `${Number(i) + 1}. ${esc(String((card.referencePoints || [])[i] || '')).slice(0, 40)}`).join('；')}</p>` : ''}
          ${card.mnemonic ? `<p class="pdf-mnemonic"><b>口诀</b> ${esc(card.mnemonic)}</p>` : ''}
          ${card.note ? `<p class="pdf-mynote"><b>私货</b> ${esc(card.note)}</p>` : ''}
        </div>`));
      });
    });
    if (!pack.cardCount) blocks.push(pdfBlock('<p class="pdf-p">当前没有可放入最小包的卡片（题库为空）。开启题库后再生成。</p>'));
    return blocks;
  }

  async function renderPdfFromBlocks(blocks, filename, docLabel) {
    await ensurePdfLibs();
    const host = document.createElement('div');
    host.className = 'pdf-host';
    host.id = 'pdfHost';
    document.body.appendChild(host);
    try {
      // 1) measure every block in a 690px-wide container
      const measure = document.createElement('div');
      measure.className = 'pdf-measure';
      measure.innerHTML = blocks.map((html) => `<div class="pdf-measure-item">${html}</div>`).join('');
      host.appendChild(measure);
      const items = Array.from(measure.children);
      const heights = items.map((el) => Math.ceil(el.getBoundingClientRect().height) + 12);
      measure.remove();
      const pages = [];
      let cur = []; let used = 0;
      heights.forEach((h, idx) => {
        if (cur.length && used + h > PDF_AVAILABLE_HEIGHT) { pages.push(cur); cur = []; used = 0; }
        cur.push(idx); used += h;
      });
      if (cur.length) pages.push(cur);

      // 2) build fixed A4 pages and render each to canvas
      const canvases = [];
      for (let p = 0; p < pages.length; p++) {
        const page = document.createElement('div');
        page.className = 'pdf-page';
        page.innerHTML = `<div class="pdf-content">${pages[p].map((i) => `<div class="pdf-block">${blocks[i]}</div>`).join('')}</div><div class="pdf-foot"><span>回炉 Huilu · ${esc(docLabel)}</span><span>第 ${p + 1} / ${pages.length} 页</span></div>`;
        host.appendChild(page);
        canvases.push(await window.html2canvas(page, { scale: 1.7, backgroundColor: '#ffffff', logging: false, useCORS: false, width: 794, height: 1123 }));
      }
      // 3) assemble PDF
      const { jsPDF } = window.jspdf;
      const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait', compress: true });
      canvases.forEach((canvas, idx) => {
        if (idx > 0) pdf.addPage();
        pdf.addImage(canvas.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, 210, 297, undefined, 'FAST');
      });
      const bytes = new Uint8Array(pdf.output('arraybuffer'));
      host.remove();
      return await downloadBytes(filename, 'application/pdf', bytes);
    } catch (err) {
      if (host.parentNode) host.parentNode.removeChild(host);
      toast('PDF 生成失败：' + (err.message || err), 'i-info');
      return false;
    }
  }

  async function exportMinimalPackPdf() {
    const report = currentReport();
    if (!report.minimalPack.cardCount) { toast('当前没有可放入最小包的卡片。', 'i-info'); return; }
    toast('正在排版考前最小包…', 'i-download');
    await renderPdfFromBlocks(buildMinPackPdfBlocks(report), `huilu-minpack-${report.dayKey}.pdf`, '考前 24h 最小复习包');
  }

  /* ───────────── 命令面板 ───────────── */
  function commandList() {
    const list = [
      { group: '开始', icon: 'i-play', label: settings.demoMode ? '开始今日任务' : '查看题库', hint: 'Enter', run: () => { if (settings.demoMode) startSession({ source: 'daily' }); else navigate('library'); } }
    ];
    if (state.session && !state.session.completed) {
      list.push({ group: '开始', icon: 'i-undo', label: state.session.paused ? '继续上次断点' : '继续当前练习', hint: '续刷', run: () => resumeSession() });
    }
    list.push(
      { group: '导航', icon: 'i-sun', label: '打开今日', hint: '今日', run: () => navigate('today') },
      { group: '导航', icon: 'i-book', label: '打开题库', hint: '题库', run: () => navigate('library') },
      { group: '导航', icon: 'i-chart', label: '打开学情洞察', hint: '洞察', run: () => navigate('insights') },
      { group: '设置', icon: 'i-spark', label: '配置 AI 助手', hint: 'AI', run: () => navigate('settings', { anchor: 'settings-ai' }) },
      { group: '设置', icon: 'i-moon', label: '切换深浅色', hint: '外观', run: () => toggleTheme() },
      { group: '设置', icon: settings.density === 'simple' ? 'i-layout' : 'i-list', label: settings.density === 'simple' ? '切换到丰富模式' : '切换到简洁模式', hint: '界面', run: () => setDensity(settings.density === 'simple' ? 'rich' : 'simple', true) },
      { group: '工具', icon: 'i-download', label: '导出考前最小包 PDF', hint: 'PDF', run: () => exportMinimalPackPdf() },
      { group: '工具', icon: 'i-spark', label: 'AI 卡片质检', hint: 'AI', run: () => openAiToolModal() },
      { group: '工具', icon: 'i-info', label: '关于与接入范围', hint: '关于', run: () => openAboutModal() }
    );
    return list;
  }

  function renderCommandResults(query) {
    const host = $('#cmdList');
    if (!host) return;
    const q = (query || '').trim().toLowerCase();
    const all = commandList();
    state.cmdResults = q ? all.filter((c) => (c.label + ' ' + c.group).toLowerCase().includes(q)) : all;
    state.cmdIndex = clamp(state.cmdIndex, 0, Math.max(0, state.cmdResults.length - 1));
    if (!state.cmdResults.length) {
      host.innerHTML = '<div class="cmd-empty">没有找到匹配的命令。换个词试试，比如“刷题”或“AI”。</div>';
      return;
    }
    let html = '';
    let lastGroup = '';
    state.cmdResults.forEach((c, idx) => {
      if (c.group !== lastGroup) {
        html += `<div class="cmd-group">${esc(c.group)}</div>`;
        lastGroup = c.group;
      }
      html += `<button class="cmd-item ${idx === state.cmdIndex ? 'is-selected' : ''}" type="button" data-cmd-index="${idx}">
        <svg class="icon"><use href="#${c.icon}"/></svg><span>${esc(c.label)}</span><kbd>${esc(c.hint || '')}</kbd>
      </button>`;
    });
    host.innerHTML = html;
  }

  function runCommandAt(index) {
    const cmd = state.cmdResults[index];
    if (!cmd) return;
    closeModal();
    setTimeout(() => { try { cmd.run(); } catch (err) { console.warn(err); } }, 0);
  }

  function openCommandPalette() {
    openModal(`<div class="cmd-search"><svg class="icon"><use href="#i-search"/></svg><input id="cmdInput" type="text" placeholder="搜索命令：开始刷题、AI、设置…" autocomplete="off" spellcheck="false" aria-label="搜索命令"><kbd>Esc</kbd></div><div class="cmd-list" id="cmdList"></div>`, { cls: 'modal-cmd', label: '快速开始', focus: '#cmdInput' });
    state.cmdIndex = 0;
    renderCommandResults('');
    const input = $('#cmdInput');
    if (input) {
      input.addEventListener('input', () => { state.cmdIndex = 0; renderCommandResults(input.value); });
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') { e.preventDefault(); closeModal(); }
        else if (e.key === 'ArrowDown') { e.preventDefault(); state.cmdIndex = Math.min(state.cmdResults.length - 1, state.cmdIndex + 1); renderCommandResults(input.value); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); state.cmdIndex = Math.max(0, state.cmdIndex - 1); renderCommandResults(input.value); }
        else if (e.key === 'Enter') { e.preventDefault(); runCommandAt(state.cmdIndex); }
      });
    }
  }

  /* ───────────── 预算 / 开关 / 字段事件 ───────────── */
  function setBudget(value) {
    const v = clamp(Math.round(Number(value) || 20), 5, 1440);
    settings.defaultBudget = v;
    const input = $('#budgetInput');
    if (input) input.value = String(v);
    saveSettings();
  }

  function applyDemoMode(on) {
    settings.demoMode = !!on;
    if (!settings.demoMode && state.session && !state.session.completed) {
      // 关闭题库开关时保留断点为暂停状态，不再清空数据库断点；重新开启后可继续
      state.session.paused = true;
      flushSession();
      if (state.page === 'practice') navigate('today');
    }
    saveSettings();
    if (state.page === 'insights' || state.page === 'today') drawRadars();
    if (state.page === 'practice') renderPractice();
  }

  function requestDemoMode(on) {
    if (on) {
      applyDemoMode(true);
      toast('题库已开启', 'i-check');
      return;
    }
    const hasActive = !!(state.session && !state.session.completed);
    openConfirm({
      kicker: 'BANK · 关闭题库开关',
      title: '暂时关闭题库？',
      copy: hasActive
        ? '关闭后今日任务与题库列表会暂时显示为空；题库文件、学习记录都会保留。当前未完成的刷题会保存为「暂停断点」，重新开启题库后可继续刷。'
        : '关闭后今日任务与题库列表会暂时显示为空；题库与学习记录都会保留，随时可重新开启。',
      confirmText: '关闭题库开关',
      onConfirm: () => { closeModal(); applyDemoMode(false); }
    });
  }

  function applyRoundPreset() {
    const p = roundPresetPlan();
    if (!settings.demoMode || !p.total) { toast('题库开关已关闭：先开启题库再排一轮计划。', 'i-info'); return; }
    if (!p.unseen) { toast(`当前范围（${scopeFull()}）的 ${p.total} 张已经全部学过一轮了。`, 'i-info'); return; }
    if (p.rawNewCap > 1000) { toast(`${p.days} 天过完还剩 ${p.unseen} 张：每日新学需 ${p.rawNewCap} 张，超过上限 1000；至少要约 ${p.minDays} 天。`, 'i-info'); return; }
    settings.dailyNewCap = p.newCap;
    settings.dailyReviewCap = p.reviewCap;
    settings.defaultBudget = p.budget;
    saveSettings();
    toast(`已按 ${p.days} 天一轮重排：每日新学 ${p.newCap} 张 · 复习上限 ${p.reviewCap} 张 · 预算 ${p.budget} 分钟（还剩 ${p.unseen} 张未学，预留 3 天阶段/缓冲；按当前引擎预计 ${p.days - 2}～${p.days} 个学习日过完）。`, 'i-check');
  }

  async function resetSettingsToDefault() {
    const keepDemo = settings.demoMode;
    const prevSel = normalizeBankSelection(settings.bankSource);
    const wasCustomBank = prevSel.mech !== 'builtin' || prevSel.pol !== 'builtin';
    settings = clone(DEFAULT_SETTINGS);
    settings.demoMode = keepDemo;
    // 只恢复设置；学习记录、排期、统计、当前断点（暂停中的会话）与 revlog 全部保留
    await STORE.set('settings', settings);
    state.aiPanel = null;
    applyTheme();
    renderPrompts();
    syncAllUI();
    if (state.page === 'practice') renderPractice();
    if (wasCustomBank) {
      setBankNotice({ action: 'reset' });
      location.reload();
      return;
    }
    toast('已恢复默认设置（学习记录、排期与当前断点都保留）', 'i-rotate');
  }

  async function clearAllData() {
    closeModal();
    await STORE.clearAll();
    try {
      Object.keys(localStorage).filter((k) => k.indexOf('huilu:') === 0).forEach((k) => localStorage.removeItem(k));
    } catch (err) { /* ignore */ }
    state.session = null;
    state.stats = { dayKey: '', completedCards: 0, sessions: 0 };
    settings = clone(DEFAULT_SETTINGS);
    location.reload();
  }

  function bindEvents() {
    /* 全局点击：导航与数据入口 */
    document.addEventListener('click', (e) => {
      const closeEl = e.target.closest('[data-close-modal]');
      if (closeEl) { closeModal(); return; }
      if (e.target.matches && e.target.matches('[data-modal-backdrop]')) { closeModal(); return; }
      const aiToolRegen = e.target.closest('[data-action="ai-tool-regenerate"]');
      if (aiToolRegen) { regenerateAiTool(); return; }

      const cmdItem = e.target.closest('[data-cmd-index]');
      if (cmdItem) { runCommandAt(Number(cmdItem.dataset.cmdIndex)); return; }

      const navBtn = e.target.closest('[data-nav]');
      if (navBtn) {
        e.preventDefault();
        navigate(navBtn.dataset.nav, { anchor: navBtn.dataset.anchor || undefined });
        return;
      }
      const scrollBtn = e.target.closest('[data-scroll]');
      if (scrollBtn) {
        const id = scrollBtn.dataset.scroll;
        $$('.settings-index [data-scroll]').forEach((b) => b.classList.toggle('is-active', b === scrollBtn));
        const target = document.getElementById(id);
        if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }
      if (e.target.closest('[data-resume-session]')) { resumeSession(); return; }
      if (e.target.closest('[data-discard-session]')) { askDiscardSession(); return; }
      if (e.target.closest('[data-start-daily]')) { startSession({ source: 'daily' }); return; }

      const scopeBtn = e.target.closest('[data-scope-set]');
      if (scopeBtn) { setScope(scopeBtn.dataset.scopeSet); return; }

      const libChapterBtn = e.target.closest('[data-lib-chapter]');
      if (libChapterBtn) {
        const next = libChapterBtn.dataset.libChapter || '';
        state.library.chapter = next === state.library.chapter ? '' : next;
        state.library.page = 1;
        renderDemoList();
        return;
      }
      const libPageBtn = e.target.closest('[data-lib-page]');
      if (libPageBtn) {
        const pages = Math.max(1, Math.ceil(filteredLibraryCards().length / LIB_PAGE_SIZE));
        const delta = libPageBtn.dataset.libPage === 'prev' ? -1 : 1;
        state.library.page = clamp((Number(state.library.page) || 1) + delta, 1, pages);
        renderDemoList();
        if (state.page === 'library') {
          const browser = $('#libBrowser');
          if (browser && browser.getBoundingClientRect().top < 0) browser.scrollIntoView({ block: 'start' });
        }
        return;
      }

      const libSelectBtn = e.target.closest('[data-lib-select]');
      if (libSelectBtn) {
        e.preventDefault();
        toggleLibrarySelected(libSelectBtn.dataset.libSelect);
        renderDemoList();
        return;
      }
      const previewCard = e.target.closest('[data-preview-card]');
      if (previewCard) {
        openBrowse({ cardId: previewCard.dataset.previewCard });
        return;
      }
      const previewSubj = e.target.closest('[data-preview-subject]');
      if (previewSubj) {
        openBrowse({ subject: previewSubj.dataset.previewSubject });
        return;
      }
      const budgetBtn = e.target.closest('[data-budget]');
      if (budgetBtn) { setBudget(Number(budgetBtn.dataset.budget)); return; }

      const retentionBtn = e.target.closest('[data-retention]');
      if (retentionBtn) {
        settings.retention = Number(retentionBtn.dataset.retention) === 0.95 ? 0.95 : 0.85;
        if (settings.retention === 0.95) { /* 冲刺保持率不等于强制开启冲刺排期，两者可独立 */ }
        saveSettings();
        return;
      }
      const themeBtn = e.target.closest('[data-theme-choice]');
      if (themeBtn) { setTheme(themeBtn.dataset.themeChoice); return; }
      const densityBtn = e.target.closest('[data-density-choice]');
      if (densityBtn) { setDensity(densityBtn.dataset.densityChoice, true); return; }

      const bankImportBtn = e.target.closest('[data-bank-import]');
      if (bankImportBtn) {
        if (state.bankImportBusy) { toast('正在处理导入任务，请稍候。', 'i-info'); return; }
        const sub = bankImportBtn.dataset.bankImport === 'pol' ? 'pol' : 'mech';
        const input = $('#bankImportFile');
        if (!input) return;
        state.bankImportTarget = sub;
        input.value = '';
        input.click();
        return;
      }
      const bankDeleteBtn = e.target.closest('[data-bank-delete]');
      if (bankDeleteBtn) { requestDeleteCustomBank(bankDeleteBtn.dataset.bankDelete); return; }

      const toggleBtn = e.target.closest('[data-toggle]');
      if (toggleBtn) {
        const key = toggleBtn.dataset.toggle;
        if (key === 'demoMode') { requestDemoMode(!settings.demoMode); return; }
        else if (key === 'typeShort') { toggleType('short'); return; }
        else if (key === 'lowFreqOn') { setLowFreqOn(!lowFreqOn('mech'), 'mech'); return; }
        else if (key === 'lowFreqPol') { setLowFreqOn(!lowFreqOn('pol'), 'pol'); return; }
        else {
          settings[key] = !settings[key];
          if (key === 'optionShuffle') clearOptionOrderCache();
          if (key === 'aiEnabled' && settings[key] && !aiReady()) {
            saveSettings();
            toast('AI 已启用，但还没有完整 API 配置，当前仍按本地关键词兜底。', 'i-info');
            return;
          }
        }
        saveSettings();
        return;
      }

      const profileCard = e.target.closest('[data-profile-select]');
      if (profileCard && !e.target.closest('button')) {
        settings.activeProfileId = profileCard.dataset.profileSelect;
        saveSettings();
        const p = activeProfile();
        toast(`已切换到「${p ? p.name : '配置'}」`, 'i-check');
        return;
      }
      const editProfile = e.target.closest('[data-profile-edit]');
      if (editProfile) { e.stopPropagation(); openProfileModal(editProfile.dataset.profileEdit); return; }
      const delProfile = e.target.closest('[data-profile-delete]');
      if (delProfile) { e.stopPropagation(); askDeleteProfile(delProfile.dataset.profileDelete); return; }
    });

    /* 键盘：命令面板 / Esc / 配置档卡片 Enter */
    document.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (state.modalOpen) closeModal();
        openCommandPalette();
        return;
      }
      if (e.key === 'Escape' && state.modalOpen) {
        e.preventDefault();
        closeModal();
        return;
      }
      if (state.modalOpen) {
        const backdrop = $('[data-modal-backdrop]');
        const modal = backdrop ? backdrop.querySelector('.modal') : null;
        if (e.key === 'Tab' && modal) {
          const focusables = $$('button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex="0"]', modal).filter((el) => el.offsetParent !== null);
          if (focusables.length) {
            const first = focusables[0];
            const last = focusables[focusables.length - 1];
            if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
            else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
          }
        }
        return;
      }
      const profileCard = e.target.closest && e.target.closest('[data-profile-select]');
      if (profileCard && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        settings.activeProfileId = profileCard.dataset.profileSelect;
        saveSettings();
      }
    });

    document.addEventListener('submit', (e) => {
      if (e.target && e.target.id === 'profileForm') {
        e.preventDefault();
        saveProfileFromForm(e.target);
      } else if (e.target && e.target.id === 'aiToolForm') {
        e.preventDefault();
        runAiToolForm(e.target);
      } else if (e.target && e.target.id === 'manualCardForm') {
        e.preventDefault();
        handleManualSave(false);
      }
    });

    /* 今日预算 */
    const budgetInput = $('#budgetInput');
    if (budgetInput) budgetInput.addEventListener('change', () => setBudget(budgetInput.value));
    const warmCheck = $('#warmupCheck');
    if (warmCheck) warmCheck.addEventListener('change', () => { settings.warmup = warmCheck.checked; saveSettings(); });

    /* 今日按钮 */
    const startDaily = $('#startDailyBtn');
    if (startDaily) startDaily.addEventListener('click', () => {
      if (!settings.demoMode) { toast('题库开关已关闭，可在设置「题库与本地数据」开启。', 'i-info'); navigate('library'); return; }
      startSession({ source: 'daily' });
    });
    const startReview = $('#startReviewOnlyBtn');
    if (startReview) startReview.addEventListener('click', () => startSession({ source: 'review' }));
    const demoPill = $('#demoPill');
    if (demoPill) demoPill.addEventListener('click', openDemoInfoModal);

    /* 顶栏 */
    const cmdTrigger = $('#cmdTrigger');
    if (cmdTrigger) cmdTrigger.addEventListener('click', openCommandPalette);
    [$('#themeQuickBtn'), $('#mobileThemeBtn')].forEach((btn) => { if (btn) btn.addEventListener('click', toggleTheme); });
    [$('#densityQuickBtn'), $('#mobileDensityBtn')].forEach((btn) => {
      if (btn) btn.addEventListener('click', () => setDensity(settings.density === 'simple' ? 'rich' : 'simple', true));
    });

    /* 题库 */
    const demoPractice = $('#demoPracticeBtn');
    if (demoPractice) demoPractice.addEventListener('click', () => startSession({ source: 'daily' }));
    const clearDemo = $('#clearDemoBtn');
    if (clearDemo) clearDemo.addEventListener('click', () => requestDemoMode(false));
    const restoreInline = $('#restoreDemoInline');
    if (restoreInline) restoreInline.addEventListener('click', () => { applyDemoMode(true); toast('题库已恢复', 'i-check'); });

    /* 洞察 PDF */
    const minpackBtn = $('#exportMinpackBtn');
    if (minpackBtn) minpackBtn.addEventListener('click', () => exportMinimalPackPdf());

    /* 设置：学习节奏字段 */
    const bindField = (sel, apply) => {
      const el = $(sel);
      if (!el) return;
      el.addEventListener('change', () => { apply(el.value); });
    };
    bindField('#setExamDate', (v) => { settings.examDate = v || ''; saveSettings(); });
    bindField('#setBudget', (v) => { settings.defaultBudget = clamp(Math.round(Number(v) || 20), 5, 1440); saveSettings(); });
    bindField('#setNewCap', (v) => { settings.dailyNewCap = clamp(Math.round(Number(v) || 0), 0, 1000); saveSettings(); });
    bindField('#setReviewCap', (v) => { settings.dailyReviewCap = clamp(Math.round(Number(v) || 0), 0, 3000); saveSettings(); });
    bindField('#setRoundDays', (v) => { settings.roundDays = clamp(Math.round(Number(v) || 30), 3, 180); saveSettings(); });
    const applyRoundBtn = $('#applyRoundPresetBtn');
    if (applyRoundBtn) applyRoundBtn.addEventListener('click', applyRoundPreset);
    bindField('#setAiLimit', (v) => { settings.aiDailyLimit = clamp(Math.round(Number(v) || 0), 0, 500); saveSettings(); });

    /* 设置：AI 配置档 */
    const addProfile = $('#addProfileBtn');
    if (addProfile) addProfile.addEventListener('click', () => openProfileModal(null));
    const promptList = $('#promptList');
    if (promptList) {
      promptList.addEventListener('input', (e) => {
        const ta = e.target.closest('textarea[data-prompt-key]');
        if (!ta) return;
        const key = ta.dataset.promptKey;
        if (!DEFAULT_PROMPTS[key]) return;
        settings.prompts[key] = ta.value;
        clearTimeout(state.promptSaveTimer);
        state.promptSaveTimer = setTimeout(async () => {
          await STORE.set('settings', settings);
          markSaved();
        }, 350);
      });
    }

    const openQcToolBtn = $('#openQcToolBtn');
    if (openQcToolBtn) openQcToolBtn.addEventListener('click', () => openAiToolModal());
    /* 设置：分科题库切换 */
    const bankImportInput = $('#bankImportFile');
    if (bankImportInput) {
      bankImportInput.addEventListener('change', async () => {
        const file = bankImportInput.files && bankImportInput.files[0];
        const subject = state.bankImportTarget;
        bankImportInput.value = '';
        if (!file || !subject) return;
        await handleBankImportFile(subject, file);
      });
    }
    const bankSwitchPanel = $('#bankSwitchPanel');
    if (bankSwitchPanel) {
      bankSwitchPanel.addEventListener('change', (e) => {
        const selEl = e.target && e.target.closest ? e.target.closest('[data-bank-select]') : null;
        if (!selEl) return;
        switchBankSource(selEl.dataset.bankSelect, selEl.value);
      });
    }

    /* 设置：本地数据与重置 */
    const resetBtn = $('#resetSettingsBtn');
    if (resetBtn) resetBtn.addEventListener('click', () => {
      openConfirm({
        kicker: 'RESET · 恢复默认', title: '恢复默认设置？',
        copy: '考试日期、预算、保持率、AI 配置档和提示词会回到默认值；学习记录、FSRS 排期、统计与当前刷题断点都会保留，题库开关保留。',
        confirmText: '恢复默认', onConfirm: () => { closeModal(); resetSettingsToDefault(); }
      });
    });
    const clearBtn = $('#clearAllBtn');
    if (clearBtn) clearBtn.addEventListener('click', () => {
      openConfirm({
        kicker: 'DANGER · 清空全部数据', title: '清空全部本地数据？',
        copy: '设置、提示词、AI 配置档、题库开关、刷题断点和全部 revlog 作答记录都会被删除，且无法恢复（没有云端备份）。',
        confirmText: '我明白，全部清空', danger: true, requireType: '清空', onConfirm: clearAllData
      });
    });

    /* 设置：安装与关于 */
    const installBtn = $('#installBtn');
    if (installBtn) installBtn.addEventListener('click', async () => {
      if (STORE.isAndroid || isStandalone()) return;
      if (state.deferredPrompt) {
        const promptEvent = state.deferredPrompt;
        state.deferredPrompt = null;
        try {
          promptEvent.prompt();
          const choice = await promptEvent.userChoice;
          if (choice && choice.outcome === 'accepted') toast('已安装到主屏', 'i-install');
          else toast('已取消安装，可随时再装', 'i-info');
        } catch (err) { openInstallHelp(); }
        syncInstallUI();
      } else {
        openInstallHelp();
      }
    });
    const aboutBtn = $('#aboutBtn');
    if (aboutBtn) aboutBtn.addEventListener('click', openAboutModal);

    /* 刷题页交互 */
    const practicePage = $('#page-practice');
    if (practicePage) {
      practicePage.addEventListener('click', (e) => {
        const actionEl = e.target.closest('[data-action]');
        if (!actionEl) return;
        handlePracticeAction(actionEl.dataset.action, actionEl);
      });
      practicePage.addEventListener('input', (e) => {
        const el = e.target.closest('[data-draft]');
        if (!el || !state.session || state.session.view !== 'front' || state.session.paused) return;
        state.session.draft = el.value;
        scheduleSaveSession(280);
      });
      practicePage.addEventListener('change', (e) => {
        const pick = e.target.closest('#chapterPick');
        if (!pick) return;
        state.prepChapter = pick.value || '';
        renderPractice();
      });
      practicePage.addEventListener('keydown', (e) => {
        if (!state.session || state.session.paused || state.session.completed) return;
        if (!e.target.closest('[data-draft]')) return;
        const isTextarea = e.target.tagName === 'TEXTAREA';
        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); revealCurrent(); }
        else if (!isTextarea && e.key === 'Enter') { e.preventDefault(); revealCurrent(); }
      });
    }

    /* 浏览题库模式交互（只读，不进入刷题会话） */
    const browseView = $('#libBrowseView');
    if (browseView) {
      browseView.addEventListener('click', (e) => {
        const actionEl = e.target.closest('[data-action]');
        if (!actionEl || !state.browse) return;
        const b = state.browse;
        switch (actionEl.dataset.action) {
          case 'browse-exit': closeBrowse(); break;
          case 'browse-prev':
            if (b.index > 0) { b.index -= 1; b.revealedMasks = []; renderBrowse(); }
            break;
          case 'browse-next':
            if (b.index < b.ids.length - 1) { b.index += 1; b.revealedMasks = []; renderBrowse(); }
            break;
          case 'browse-toggle-answer':
            b.showAnswer = !b.showAnswer; renderBrowse(); break;
          case 'browse-select-card': {
            const cardId = b.ids[b.index];
            if (cardId) {
              toggleLibrarySelected(cardId);
              renderDemoList();
              renderBrowse();
            }
            break;
          }
          case 'toggle-mask': {
            const idx = Number(actionEl.dataset.index);
            if (!Array.isArray(b.revealedMasks)) b.revealedMasks = [];
            b.revealedMasks = b.revealedMasks.includes(idx) ? b.revealedMasks.filter((i) => i !== idx) : b.revealedMasks.concat(idx);
            renderBrowse();
            break;
          }
          case 'browse-practice-single': {
            const cardId = b.ids[b.index];
            if (getCard(cardId) && !cardAllowedInPractice(getCard(cardId))) {
              toast(practiceGuardReason(getCard(cardId)) || '该卡当前不可刷', 'i-info');
              break;
            }
            closeBrowse();
            startSession({ source: 'preview', cardIds: [cardId], startCardId: cardId });
            break;
          }
          case 'browse-practice-card': {
            const cardId = b.ids[b.index];
            if (getCard(cardId) && !cardAllowedInPractice(getCard(cardId))) {
              toast(practiceGuardReason(getCard(cardId)) || '该卡当前不可刷', 'i-info');
              break;
            }
            const queue = b.ids.slice(b.index).concat(b.ids.slice(0, b.index));
            closeBrowse();
            if (queue.length === 1) startSession({ source: 'preview', cardIds: queue, startCardId: cardId });
            else startSession({ source: 'browseFilter', cardIds: queue, startCardId: cardId });
            break;
          }
        }
      });
    }

    /* 网络状态、可见性存档、系统主题、PWA 安装 */
    window.addEventListener('online', refreshNet);
    window.addEventListener('offline', refreshNet);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden' && state.session && !state.session.completed && !state.session.paused) flushSession();
    });
    window.addEventListener('pagehide', () => {
      if (state.session && !state.session.completed && !state.session.paused) flushSession();
    });
    if (window.matchMedia) {
      try {
        const mq = window.matchMedia('(prefers-color-scheme: dark)');
        const handler = () => { if (settings.theme === 'system') { applyTheme(); syncSettingsUI(); } };
        if (mq.addEventListener) mq.addEventListener('change', handler); else if (mq.addListener) mq.addListener(handler);
      } catch (err) { /* noop */ }
    }
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      state.deferredPrompt = e;
      syncInstallUI();
    });
    window.addEventListener('appinstalled', () => {
      state.deferredPrompt = null;
      syncInstallUI();
      toast('回炉已安装到主屏', 'i-install');
    });
  }

  /* ───────────── 历史离线缓存清理（离线可用已移除） / Android 返回键 ───────────── */
  function initServiceWorker() {
    if (STORE.isAndroid) return;
    if ('serviceWorker' in navigator && navigator.serviceWorker.getRegistrations) {
      navigator.serviceWorker.getRegistrations()
        .then((regs) => Promise.all(regs.map((r) => r.unregister())))
        .catch(() => {});
    }
    if (window.caches && caches.keys) {
      caches.keys()
        .then((keys) => Promise.all(keys.map((k) => caches.delete(k))))
        .catch(() => {});
    }
  }

  window.huiluBack = function () {
    if (state.modalOpen) { closeModal(); return true; }
    if (state.page === 'practice') {
      const s = state.session;
      if (s && !s.completed && !s.paused) pauseAndExit(false);
      else navigate('today');
      return true;
    }
    if (state.page !== 'today') { navigate('today'); return true; }
    return false;
  };

  /* ───────────── 初始化 ───────────── */
  async function init() {
    let loaded;
    try { loaded = await STORE.init(); } catch (err) { loaded = 'localstorage'; }
    const saved = await STORE.get('settings', null);
    settings = deepMerge(DEFAULT_SETTINGS, saved || {});
    if (!settings.prompts) settings.prompts = Object.assign({}, DEFAULT_PROMPTS);
    PROMPT_META.forEach((p) => { if (!settings.prompts[p.key]) settings.prompts[p.key] = DEFAULT_PROMPTS[p.key]; });
    if (!Array.isArray(settings.aiProfiles)) settings.aiProfiles = [];
    if (!settings.aiProfiles.some((p) => p.id === settings.activeProfileId)) settings.activeProfileId = settings.aiProfiles[0] ? settings.aiProfiles[0].id : '';
    if (settings.density !== 'simple') settings.density = 'rich';
    if (!['mech', 'pol', 'mixed'].includes(settings.scope)) settings.scope = 'mixed';
    // 考频筛选按科独立：旧存档只有全局 freqMode / lowFreqOn 时，继承给机械与政治两科
    if (saved && saved.freqModeBySubject == null) {
      const legacyMode = validFreqMode(saved.freqMode) || (saved.lowFreqOn === false ? 'noLow' : 'all');
      settings.freqModeBySubject = { mech: legacyMode, pol: legacyMode };
    } else {
      settings.freqModeBySubject = {
        mech: validFreqMode(settings.freqModeBySubject && settings.freqModeBySubject.mech) || 'all',
        pol: validFreqMode(settings.freqModeBySubject && settings.freqModeBySubject.pol) || 'all'
      };
    }
    settings.dayBoundary = 4;
    settings.version = 2;
    settings.bankSource = normalizeBankSelection(settings.bankSource);
    // 加载分科题库：哪一科选了导入题库，就从本机分块存储拼回该科卡片；缺失/损坏自动回退默认内置题库
    const bankFallback = await initActiveBank();

    // Local device id (never merged): tags every new revlog event for multi-device dedupe.
    const savedDevice = await STORE.get('device', null);
    if (savedDevice && savedDevice.id) state.deviceId = savedDevice.id;
    else {
      state.deviceId = 'dev-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
      await STORE.set('device', { id: state.deviceId, createdAt: Date.now() });
    }

    ensureCardPoolFresh();
    // 全量读取 revlog（不再只读 5000 条，避免撤销/备份/合并丢失 5000 条之前的老记录）
    state.revlog = await STORE.getRevlog(0);
    state.revlogCount = state.revlog.length;
    state.scheduler = (await STORE.get('scheduler', null)) || {};
    if (!Object.keys(state.scheduler).length && state.revlog.some((e) => e.type === 'review' && e.cardStateAfter)) {
      state.scheduler = ENGINE.rebuildScheduler(state.revlog, {});
    }
    state.progress = normalizeProgress(await STORE.get('progress', null));
    state.aiCache = (await STORE.get('aiCache', null)) || {};
    // 题库已选题目：持久化恢复（过滤题库中已不存在的旧 ID），刷新 / 关掉 App 重开后继续有效
    const savedLibSel = await STORE.get('libSelected', null);
    const rawSelIds = (savedLibSel && Array.isArray(savedLibSel.ids)) ? savedLibSel.ids : [];
    if (rawSelIds.length) {
      const bankIds = new Set(BANK.cards.map((c) => c.id));
      const seenSel = new Set();
      const keptSel = [];
      rawSelIds.forEach((id) => { if (typeof id === 'string' && bankIds.has(id) && !seenSel.has(id)) { seenSel.add(id); keptSel.push(id); } });
      state.library.selected = new Set(keptSel);
      if (keptSel.length !== rawSelIds.length) STORE.set('libSelected', { ids: keptSel, updatedAt: Date.now() });
    } else {
      state.library.selected = new Set();
    }

    // 题库浏览状态：搜索词 / 题型 / 章节 / 课程 / 页码（重开页面或 App 后恢复）
    const savedLibView = await STORE.get('libView', null);
    restoreLibraryView(savedLibView);

    const rawSession = await STORE.get('session', null);
    const savedSession = sanitizeSession(rawSession);
    if (savedSession) {
      savedSession.paused = true;
      savedSession.history = [];
      if (!savedSession.source) savedSession.source = 'daily';
      if (!SCOPE_META[savedSession.scope]) savedSession.scope = 'mixed';
      if (!Array.isArray(savedSession.seqOrder)) savedSession.seqOrder = [];
      if (!Array.isArray(savedSession.randomChapters)) savedSession.randomChapters = [];
      if (savedSession.items.every((it) => it.warmup === undefined) && savedSession.warmupLeft > 0) {
        savedSession.items.forEach((it, idx) => { it.warmup = idx < savedSession.warmupLeft && savedSession.source === 'daily'; });
      }
      state.session = savedSession;
      if (savedSession !== rawSession) await flushSession();
    } else {
      state.session = null;
      if (rawSession) await STORE.del('session');
    }
    const savedStats = await STORE.get('stats', null);
    state.stats = (savedStats && savedStats.dayKey === todayKey()) ? savedStats : { dayKey: todayKey(), completedCards: 0, sessions: 0 };

    applyTheme();
    applyDensity();
    document.documentElement.dataset.scope = currentScope();
    renderPrompts();
    bindEvents();
    syncAllUI();
    renderPractice();
    initServiceWorker();
    refreshNet();
    await STORE.set('settings', settings);
    document.documentElement.dataset.ready = (loaded || STORE.engine);
    showBankNotice();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  // 仅用于自动化验收：手动推进防烧屏位移 / 读取当前状态
  window.__huiluBurnIn = {
    step: () => stepBurnInShift(),
    state: () => ({
      enabled: burnInEnabled(),
      intervalMs: BURN_IN_INTERVAL_MS,
      running: !!burnInTimer,
      index: burnInIndex % BURN_IN_OFFSETS.length,
      offset: burnInEnabled() ? BURN_IN_OFFSETS[burnInIndex % BURN_IN_OFFSETS.length].slice() : [0, 0],
      count: BURN_IN_OFFSETS.length
    })
  };
  // 仅用于自动化验收：校验/写入导入题库（不触发页面刷新），以及读取当前题库选择状态
  window.__huiluBankSwitch = {
    parse: (subject, text, fileName) => {
      const p = prepareBankImport(subject, text, fileName);
      return p.ok ? { ok: true, subject: p.subject, count: p.cards.length, meta: p.meta, sample: p.cards[0] ? p.cards[0].id : '' } : p;
    },
    saveOnly: async (subject, text, fileName) => {
      const p = prepareBankImport(subject, text, fileName);
      if (!p.ok) return p;
      const res = await storeImportedBank(p);
      return res.ok ? { ok: true, id: res.entry.id, count: res.entry.count, name: res.entry.name } : res;
    },
    info: () => ({
      active: { mech: bankInfoFor('mech'), pol: bankInfoFor('pol') },
      custom: {
        mech: (state.customBankIndex.mech || []).map((e) => ({ id: e.id, name: e.name, version: e.version || '', count: e.count, fileName: e.fileName || '' })),
        pol: (state.customBankIndex.pol || []).map((e) => ({ id: e.id, name: e.name, version: e.version || '', count: e.count, fileName: e.fileName || '' }))
      },
      selection: normalizeBankSelection(settings.bankSource),
      total: BANK.cards.length,
      cards: DEMO_CARDS.length,
      version: BANK.version
    })
  };
})();
