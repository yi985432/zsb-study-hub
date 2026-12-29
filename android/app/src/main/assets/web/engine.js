/*
 * 回炉 Huilu · 学习引擎（纯逻辑，无 DOM、无网络）
 * - FSRS-6 排期（21 参数默认权重，w20 可训练衰减，目标保持率驱动间隔，考试日冲刺封顶）
 * - 新学三阶段门控（识别 → 回忆 → 应用）
 * - 今日任务包：到期复习优先、预算约束、每日上限、积压负载均衡
 * - 周报 / 章节雷达 / 考前 24h 最小包 / revlog 多端合并
 * 浏览器挂在 window.HuiluEngine；Node 里可直接 require 做单元测试。
 */
(function (root) {
  'use strict';

  const DAY_MS = 86400000;
  const MIN_MS = 60000;
  // FSRS-6：21 个默认权重（fsrs-rs FSRS6_DEFAULT_PARAMETERS）
  const FSRS_W = [0.212, 1.2931, 2.3065, 8.2956, 6.4133, 0.8334, 3.0194, 0.001, 1.8722, 0.1666, 0.796, 1.4835, 0.0614, 0.2629, 1.6483, 0.6014, 1.8729, 0.5425, 0.0912, 0.0658, 0.1542];
  // w20 为可训练衰减：d = w20，遗忘曲线 R(t,S) = (1 + F·t/S)^(-d)，F = 0.9^(-1/d) - 1
  const FSRS_DECAY = -FSRS_W[20];
  const FSRS_FACTOR = Math.pow(0.9, 1 / FSRS_DECAY) - 1;
  const S_MIN = 0.0001;
  const S_MAX = 36500;
  const D_MIN = 1;
  const D_MAX = 10;
  const RATING_VALUE = { again: 1, hard: 2, good: 3, easy: 4 };
  const RATING_LABEL = { 1: '重来', 2: '困难', 3: '记得', 4: '轻松' };
  const STAGE_BY_ROUND = { recognize: 1, recall: 2, apply: 3 };
  const STAGE_LABEL = { 1: '第 1 轮 · 识别', 2: '第 2 轮 · 回忆', 3: '第 3 轮 · 应用' };
  const RELEARN_MINUTES = 10;

  function clamp(n, min, max) { return Math.min(max, Math.max(min, n)); }
  function pad2(n) { return String(n).padStart(2, '0'); }
  function round(n, digits = 4) { const p = Math.pow(10, digits); return Math.round(n * p) / p; }
  function isValidDate(d) { return d instanceof Date && !Number.isNaN(d.getTime()); }
  function toDate(value) { return value instanceof Date ? value : new Date(value); }

  /* ───────────── 学习日（凌晨 4 点切换） ───────────── */
  function studyDayStart(now, boundary = 4) {
    const ts = toDate(now).getTime();
    const shifted = new Date(ts - boundary * 3600000);
    return new Date(shifted.getFullYear(), shifted.getMonth(), shifted.getDate(), boundary, 0, 0, 0);
  }
  function studyDayKey(now, boundary = 4) {
    const shifted = new Date(toDate(now).getTime() - boundary * 3600000);
    return `${shifted.getFullYear()}-${pad2(shifted.getMonth() + 1)}-${pad2(shifted.getDate())}`;
  }
  function parseLocalDate(str) {
    if (!str || !/^\d{4}-\d{2}-\d{2}$/.test(str)) return null;
    const p = str.split('-').map(Number);
    const d = new Date(p[0], p[1] - 1, p[2]);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  function daysUntil(dateStr, now) {
    const target = parseLocalDate(dateStr);
    if (!target) return null;
    const t = toDate(now);
    const start = new Date(t.getFullYear(), t.getMonth(), t.getDate());
    return Math.round((target.getTime() - start.getTime()) / DAY_MS);
  }

  /* ───────────── 目标保持率与冲刺 ───────────── */
  function isSprintActive(settings, now) {
    const s = settings || {};
    if (s.sprintMode || Number(s.retention) >= 0.95) return true;
    const left = daysUntil(s.examDate, now);
    return left !== null && left >= 0 && left <= 30;
  }
  function effectiveRetention(settings, now) {
    const s = settings || {};
    return isSprintActive(s, now) ? 0.95 : clamp(Number(s.retention) || 0.85, 0.7, 0.99);
  }

  /* ───────────── FSRS-6 ───────────── */
  function initStability(g) { return clamp(FSRS_W[g - 1], S_MIN, S_MAX); }
  function initDifficulty(g) { return clamp(FSRS_W[4] - Math.exp(FSRS_W[5] * (g - 1)) + 1, D_MIN, D_MAX); }
  function linearDamping(deltaD, oldD) { return (10 - oldD) * deltaD / 9; }
  function meanReversion(init, current) { return FSRS_W[7] * init + (1 - FSRS_W[7]) * current; }
  function nextDifficulty(d, g) {
    const delta = -FSRS_W[6] * (g - 3);
    const nd = d + linearDamping(delta, d);
    return clamp(meanReversion(initDifficulty(4), nd), D_MIN, D_MAX);
  }
  function retrievability(elapsedDays, stability) {
    if (!stability || stability <= 0) return 0;
    // FSRS-6 按整天计算（与 fsrs-rs / ts-fsrs 一致：elapsedDays 四舍五入）
    const t = Math.max(0, Math.round(Number(elapsedDays) || 0));
    const s = Math.max(S_MIN, stability);
    return Math.pow(1 + FSRS_FACTOR * t / s, FSRS_DECAY);
  }
  function stabilityToInterval(stability, retention) {
    const s = Math.max(S_MIN, stability);
    const r = clamp(Number(retention) || 0.9, 0.0001, 0.9999);
    return clamp((s / FSRS_FACTOR) * (Math.pow(r, 1 / FSRS_DECAY) - 1), 0, S_MAX);
  }
  /* 同日（elapsedDays = 0）稳定性：sinc = S^(-w19) · exp(w17(G-3+w18))；G≥2 时乘以下限 1，不会降低 */
  function shortTermStability(s, g) {
    const sinc = Math.exp(FSRS_W[17] * (g - 3 + FSRS_W[18])) * Math.pow(s, -FSRS_W[19]);
    const m = g >= 2 ? Math.max(sinc, 1) : sinc;
    return clamp(s * m, S_MIN, S_MAX);
  }
  function recallStability(d, s, r, g) {
    const hardPenalty = g === 2 ? FSRS_W[15] : 1;
    const easyBonus = g === 4 ? FSRS_W[16] : 1;
    const next = s * (1 + Math.exp(FSRS_W[8]) * (11 - d) * Math.pow(s, -FSRS_W[9]) * (Math.exp((1 - r) * FSRS_W[10]) - 1) * hardPenalty * easyBonus);
    return clamp(next, S_MIN, S_MAX);
  }
  function forgetStability(d, s, r) {
    // FSRS-6：遗忘后稳定性上限为 S / exp(w17·w18)（启用短期记忆时）
    const cap = s / Math.exp(FSRS_W[17] * FSRS_W[18]);
    const next = FSRS_W[11] * Math.pow(d, -FSRS_W[12]) * (Math.pow(s + 1, FSRS_W[13]) - 1) * Math.exp((1 - r) * FSRS_W[14]);
    return clamp(Math.min(next, cap), S_MIN, S_MAX);
  }

  /**
   * Compute the next FSRS state for a card.
   * prevState: undefined for a new card, else {stability, difficulty, dueAt, lastReviewAt, reps, lapses, state, lastRating}
   * rating: 'again' | 'hard' | 'good' | 'easy'
   * opts: { retention, examDate, now, maxIntervalDays }
   */
  function review(prevState, rating, opts) {
    const o = opts || {};
    const now = toDate(o.now || new Date()).getTime();
    const g = RATING_VALUE[rating];
    if (!g) throw new Error('Unknown rating: ' + rating);
    const retention = clamp(Number(o.retention) || 0.9, 0.7, 0.99);
    const maxInterval = Math.max(1, Number(o.maxIntervalDays) || 365);
    const prev = prevState && prevState.lastReviewAt ? prevState : null;

    let stability;
    let difficulty;
    let reps;
    let lapses;
    let state;
    let elapsedDays = 0;
    let r = 1;

    if (!prev) {
      stability = initStability(g);
      difficulty = initDifficulty(g);
      reps = 0;
      lapses = 0;
      state = 'new';
    } else {
      // FSRS-6：经过天数先四舍五入为整天；elapsed = 0 走同日短期公式
      elapsedDays = Math.max(0, Math.round((now - prev.lastReviewAt) / DAY_MS));
      r = retrievability(elapsedDays, prev.stability);
      difficulty = nextDifficulty(prev.difficulty, g);
      if (elapsedDays === 0) stability = shortTermStability(prev.stability, g);
      else if (g === 1) stability = forgetStability(prev.difficulty, prev.stability, r);
      else stability = recallStability(prev.difficulty, prev.stability, r, g);
      reps = prev.reps || 0;
      lapses = prev.lapses || 0;
      state = prev.state || 'review';
    }
    stability = clamp(stability, S_MIN, S_MAX);

    let intervalDays;
    let dueAt;
    let examCapped = false;

    if (g === 1) {
      intervalDays = RELEARN_MINUTES / 1440;
      dueAt = now + RELEARN_MINUTES * MIN_MS;
      if (!prev) state = 'learning';
      else if (state === 'review') { lapses += 1; state = 'relearning'; }
      else state = 'learning';
    } else {
      let days = stabilityToInterval(stability, retention);
      // First exposure to Hard/Good/Easy: keep the classic FSRS initial spread.
      days = Math.max(0.5, days);
      let rounded = Math.round(days);
      if (prev && (prev.state === 'learning' || prev.state === 'relearning')) {
        rounded = Math.max(1, Math.round(days));
      }
      // Never schedule beyond the exam date when one is set（考试当天 left=0 也受约束：至少压到系统最短的 1 天）
      const left = daysUntil(o.examDate, now);
      if (left !== null && left >= 0) {
        const cap = Math.max(1, left);
        if (rounded > cap) {
          rounded = cap;
          examCapped = true;
        }
      }
      rounded = clamp(rounded, 1, maxInterval);
      intervalDays = rounded;
      dueAt = now + rounded * DAY_MS;
      state = 'review';
    }
    reps += 1;

    return {
      stability: round(stability, 5),
      difficulty: round(difficulty, 5),
      dueAt,
      lastReviewAt: now,
      reps,
      lapses,
      state,
      lastRating: g,
      lastRatingKey: rating,
      intervalDays: round(intervalDays, 4),
      elapsedDays: round(elapsedDays, 4),
      retention,
      examCapped
    };
  }

  function masteryScore(state) {
    if (!state || !state.lastReviewAt || !state.reps) return 0;
    const s = Math.max(0.05, state.stability || 0.05);
    if (state.state === 'learning') return clamp(0.1 + 0.15 * Math.min(1, s), 0, 1);
    if (state.state === 'relearning') return clamp(0.12 + 0.18 * Math.min(1, s), 0, 1);
    return clamp(0.35 + 0.65 * Math.min(1, Math.log1p(s) / Math.log1p(30)), 0, 1);
  }
  function stateLabel(state) {
    if (!state || !state.lastReviewAt) return '新卡';
    if (state.state === 'learning') return '学习中';
    if (state.state === 'relearning') return '重学中';
    if (state.state === 'review') return (state.stability || 0) >= 21 ? '已掌握' : '复习中';
    return '新卡';
  }
  function isDue(state, now) {
    const t = toDate(now || new Date()).getTime();
    return !!(state && state.lastReviewAt && state.state !== 'new' && state.dueAt <= t);
  }

  /* ───────────── 牌组 / 章节 / 阶段 ───────────── */
  function cardStage(card) {
    if (card && card.stage && [1, 2, 3].includes(Number(card.stage))) return Number(card.stage);
    if (card && STAGE_BY_ROUND[card.round]) return STAGE_BY_ROUND[card.round];
    if (card && ['choice', 'judge'].includes(card.type)) return 1;
    if (card && ['fill', 'short'].includes(card.type)) return 2;
    return 3;
  }
  function chapterKey(card) { return card.chapter || (card.subject === 'pol' ? '政治' : '机械工程基础'); }
  function learnedChapters(cards, scheduler) {
    const set = new Set();
    (cards || []).forEach((c) => { const st = scheduler && scheduler[c.id]; if (st && st.lastReviewAt) set.add(chapterKey(c)); });
    return set;
  }
  function randomPool(cards, scheduler) {
    const learned = learnedChapters(cards, scheduler);
    return { chapters: Array.from(learned), cards: (cards || []).filter((c) => learned.has(chapterKey(c))) };
  }
  function unlockedStage(cards, scheduler) {
    for (let stage = 1; stage <= 3; stage++) {
      const pending = (cards || []).some((c) => cardStage(c) === stage && !(scheduler && scheduler[c.id] && scheduler[c.id].lastReviewAt));
      if (pending) return stage;
    }
    return null;
  }

  /* 课程标识：区分同一学科下的具体课程（如机械 mech-basic、毛概 mao、习概 xi），不改变教材章名 */
  function cardCourse(card) {
    if (card && card.course) return String(card.course);
    if (card && card.subject === 'mech') return 'mech-basic';
    if (card && card.subject === 'pol') {
      const ch = String(card.chapter || '');
      if (/毛概|毛泽东思想和中国特色社会主义理论体系/.test(ch)) return 'mao';
      if (/习概|习近平新时代中国特色社会主义思想/.test(ch)) return 'xi';
      return 'pol';
    }
    return 'other';
  }

  /* 按学科（mech / pol 等）各自独立解锁新学轮次，避免“政治第1轮没学完卡住机械第2轮” */
  function unlockedStageBySubject(cards, scheduler) {
    const bySub = {};
    (cards || []).forEach((c) => {
      const sub = c.subject || 'mech';
      if (!bySub[sub]) bySub[sub] = [];
      bySub[sub].push(c);
    });
    const out = {};
    Object.keys(bySub).forEach((sub) => { out[sub] = unlockedStage(bySub[sub], scheduler); });
    return out;
  }

  /* 按科目分块（保持各科目内部顺序，块顺序按首次出现顺序），用于“新学按科目分组、复习混合” */
  function groupBySubject(cards) {
    const buckets = new Map();
    (cards || []).forEach((c) => {
      const sub = c.subject || 'mech';
      if (!buckets.has(sub)) buckets.set(sub, []);
      buckets.get(sub).push(c);
    });
    const out = [];
    buckets.forEach((list) => list.forEach((c) => out.push(c)));
    return out;
  }

  function interleaveBySubject(cards) {
    const pools = { pol: [], mech: [], other: [] };
    (cards || []).forEach((c) => { (pools[c.subject] || pools.other).push(c); });
    const out = [];
    let last = null;
    while (pools.pol.length || pools.mech.length || pools.other.length) {
      const avail = ['pol', 'mech', 'other'].filter((k) => pools[k].length && k !== last);
      const list = avail.length ? avail : ['pol', 'mech', 'other'].filter((k) => pools[k].length);
      // Start with the subject that currently has more remaining cards; then alternate.
      list.sort((a, b) => pools[b].length - pools[a].length);
      const pick = list[0];
      out.push(pools[pick].shift());
      last = pick;
    }
    return out;
  }

  /* ───────────── 今日任务包 ───────────── */
  function computePlan(args) {
    const a = args || {};
    const cards = a.cards || [];
    const scheduler = a.scheduler || {};
    const revlog = a.revlog || [];
    const settings = a.settings || {};
    const now = toDate(a.now || new Date());
    const ts = now.getTime();
    const boundary = Number(settings.dayBoundary) || 4;
    const dayStart = studyDayStart(now, boundary).getTime();
    const retention = effectiveRetention(settings, now);
    const sprint = isSprintActive(settings, now);

    const todayEvents = revlog.filter((e) => e && e.type === 'review' && e.ts >= dayStart && e.ts <= ts);
    const newDone = todayEvents.filter((e) => e.newCard).length;
    const reviewDone = todayEvents.filter((e) => !e.newCard).length;

    const newCap = Math.max(0, Number(settings.dailyNewCap) || 0);
    const reviewCap = Math.max(0, Number(settings.dailyReviewCap) || 0);
    const minutes = clamp(Math.round(Number(settings.defaultBudget) || 20), 5, 1440);

    const dueAll = cards.filter((c) => isDue(scheduler[c.id], ts)).sort((x, y) => {
      const sx = scheduler[x.id]; const sy = scheduler[y.id];
      return (sx.dueAt - sy.dueAt) || (sx.stability - sy.stability);
    });
    const reviewQuota = Math.max(0, reviewCap - reviewDone);
    const reviewCards = dueAll.slice(0, reviewQuota);
    const backlog = Math.max(0, dueAll.length - reviewCards.length);

    let newQuota = Math.max(0, newCap - newDone);
    if (backlog > 0) {
      // 积压负载均衡：有积压时先让路给复习，避免“新学越学越欠”。
      newQuota = backlog >= Math.max(1, reviewCap) ? 0 : Math.floor(newQuota * 0.5);
    }

    const stageBySubject = unlockedStageBySubject(cards, scheduler);
    const eligibleNew = cards.filter((c) => {
      const st = stageBySubject[c.subject || 'mech'];
      return st !== null && st !== undefined && cardStage(c) === st && !(scheduler[c.id] && scheduler[c.id].lastReviewAt);
    });
    const subStages = Object.values(stageBySubject).filter((v) => v !== null && v !== undefined);
    const stage = subStages.length ? Math.min.apply(null, subStages) : null;
    const reviewMinutes = reviewCards.length * 1.05;
    const remainingForNew = Math.max(0, minutes - reviewMinutes);

    // 新学数量受三重约束：剩余时间、每日新学配额、各学科当前轮次可用新卡。
    // 新学名额按科目公平分配：先按科目交错挑选本次要学的新卡（避免题库里排前面的科目独吞配额），
    // 再按设置决定呈现顺序：reviewOnlyMix 开启时按科目分块，否则保持交错/原顺序。
    const reviewOnlyMix = settings.reviewOnlyMix === true;
    const interleave = settings.interleave !== false;
    const timeForNew = Math.min(eligibleNew.length, Math.floor(remainingForNew / 1.7 + 1e-9));
    const newCount = Math.max(0, Math.min(timeForNew, newQuota));
    const newSubjects = new Set(eligibleNew.map((c) => c.subject || 'mech'));
    let chosenNewRaw;
    if (newCount <= 0) {
      chosenNewRaw = [];
    } else if (newSubjects.size > 1) {
      const picked = interleaveBySubject(eligibleNew).slice(0, newCount);
      if (reviewOnlyMix || interleave) chosenNewRaw = picked;
      else {
        const pickedSet = new Set(picked.map((c) => c.id));
        chosenNewRaw = eligibleNew.filter((c) => pickedSet.has(c.id));
      }
    } else {
      chosenNewRaw = eligibleNew.slice(0, newCount);
    }
    const orderedReview = interleave ? interleaveBySubject(reviewCards) : reviewCards.slice();
    // 复习交错（混合复习）；新学在 reviewOnlyMix 下按科目分块呈现，否则保持已选顺序（交错或原顺序）
    const orderedNew = reviewOnlyMix ? groupBySubject(chosenNewRaw) : chosenNewRaw.slice();

    // 热身：最熟的已学卡片（按稳定度从高到低），只从主任务之外的卡里选；不足 3 张就少出，绝不重复主任务卡
    const mainIds = new Set(orderedReview.concat(orderedNew).map((c) => c.id));
    const familiar = cards.filter((c) => scheduler[c.id] && scheduler[c.id].lastReviewAt)
      .sort((x, y) => (scheduler[y.id].stability - scheduler[x.id].stability) || (scheduler[y.id].lastReviewAt - scheduler[x.id].lastReviewAt));
    const warmupTarget = settings.warmup ? 3 : 0;
    const warmupCards = [];
    familiar.forEach((c) => {
      if (warmupCards.length < warmupTarget && !mainIds.has(c.id) && !warmupCards.some((x) => x.id === c.id)) warmupCards.push(c);
    });
    if (interleave && warmupCards.length > 1) {
      // 热身保持“最熟优先”的轻微顺序，但避免同科扎堆。
      const mixed = interleaveBySubject(warmupCards);
      warmupCards.length = 0; mixed.forEach((c) => warmupCards.push(c));
    }

    const estimatedReviewMin = Math.round(reviewCards.length * 1.05);
    const estimatedNewMin = Math.round(chosenNewRaw.length * 1.7);
    const estimatedWarmMin = warmupCards.length ? Math.max(1, Math.round(warmupCards.length * 0.7)) : 0;
    const estimatedMinutes = estimatedReviewMin + estimatedNewMin + estimatedWarmMin;

    // 若时间已不够新学，但当前阶段仍有可用新卡，提示可以怎么调整。
    let note = '';
    if (!cards.length) {
      note = '题库还是空的（当前范围无题目）。开启题库开关或切换上方科目范围后，这里会按到期复习与新学配额自动拼好。';
    } else if (backlog > 0) {
      note = `今天先清 ${reviewCards.length} 张到期复习（上限 ${reviewCap}/天），还有 ${backlog} 张积压，预计 ${Math.ceil(backlog / Math.max(1, reviewCap))} 天消化；新学已自动${newQuota === 0 ? '暂停' : '减半'}。`;
    } else if (reviewCards.length && chosenNewRaw.length) {
      note = `先清 ${reviewCards.length} 张到期复习，再用约 ${Math.max(0, minutes - estimatedReviewMin)} 分钟新学 ${chosenNewRaw.length} 张（${STAGE_LABEL[stage]}）。`;
    } else if (reviewCards.length) {
      let tail = newQuota === 0 ? '今天的新学额度已用完，或当前没有可学新卡' : (estimatedReviewMin >= minutes ? '预算已被到期复习占满，新学留到明天' : '当前轮次暂时没有新卡');
      note = `先清 ${reviewCards.length} 张到期复习；${tail}。`;
    } else if (chosenNewRaw.length) {
      const multiStageHint = reviewOnlyMix && Object.keys(stageBySubject).length > 1
        ? `各学科按各自进度新学（${Object.entries(stageBySubject).map(([k, v]) => `${k === 'mech' ? '机械' : k === 'pol' ? '政治' : k}${v ? STAGE_LABEL[v] : '已学完'}`).join('、')}）`
        : `当前进入${STAGE_LABEL[stage]}`;
      note = `没有到期复习。${multiStageHint}：按约 ${minutes} 分钟预算新学 ${chosenNewRaw.length} 张。`;
    } else {
      const stagePending = eligibleNew.length > 0;
      const capHit = newDone >= newCap || newQuota === 0;
      const noTime = remainingForNew < 0.9 * 1.7;
      note = stagePending
        ? (capHit ? '今天的新学额度已到上限；到期复习也清空了，可以去顺序或乱序刷题。' : (noTime ? '预算只够热身或复习，新学留到下一次。' : '当前没有能在预算内开始的新卡。'))
        : '今天的到期复习已清空，三阶段新卡也都学过了；可以切到顺序 / 乱序再刷，或歇一会儿。';
    }

    const deck = warmupCards.concat(orderedReview, orderedNew);
    return {
      dayKey: studyDayKey(now, boundary), retention, sprint, minutes, newCap, reviewCap,
      dueAll, reviewCards: orderedReview, newCards: orderedNew, warmupCards, deck,
      stageBySubject,
      counts: {
        dueTotal: dueAll.length, review: orderedReview.length, new: orderedNew.length, warmup: warmupCards.length,
        newDone, reviewDone, backlog, newQuota, newAvailable: eligibleNew.length, stageUnlocked: stage, stageBySubject,
        newRemaining: Math.max(0, eligibleNew.length - chosenNewRaw.length),
        reviewRemaining: dueAll.length - orderedReview.length
      },
      estimated: { reviewMin: estimatedReviewMin, newMin: estimatedNewMin, warmMin: estimatedWarmMin, totalMin: estimatedMinutes },
      note
    };
  }

  /* ───────────── revlog 合并 / 恢复 ───────────── */
  function eventKey(e) {
    if (!e) return '';
    if (e.eventId) return 'id:' + e.eventId;
    return ['legacy', e.ts || 0, e.type || '', e.cardId || e.kind || '', e.rating || '', e.attemptSeq || ''].join('|');
  }
  function sortEvents(events) {
    return events.slice().sort((a, b) => (a.ts || 0) - (b.ts || 0) || String(eventKey(a)).localeCompare(String(eventKey(b))));
  }
  function mergeRevlogEvents(localEvents, remoteEvents) {
    const map = new Map();
    let localCount = 0; let remoteCount = 0;
    (localEvents || []).forEach((e) => { if (!e) return; localCount++; const k = eventKey(e); if (!map.has(k)) map.set(k, e); });
    (remoteEvents || []).forEach((e) => { if (!e) return; remoteCount++; const k = eventKey(e); if (!map.has(k)) map.set(k, e); });
    const merged = sortEvents(Array.from(map.values()));
    return { events: merged, localCount, remoteCount, mergedCount: merged.length };
  }
  function rebuildScheduler(revlog, baseScheduler) {
    const scheduler = Object.assign({}, baseScheduler || {});
    sortEvents(revlog || []).forEach((e) => {
      if (e && e.type === 'review' && e.cardId && e.cardStateAfter) scheduler[e.cardId] = e.cardStateAfter;
    });
    return scheduler;
  }
  function stampOf(obj, fallbackKey) {
    if (!obj) return 0;
    return Number(obj[fallbackKey || 'updatedAt'] || obj.updatedAt || obj.pausedAt || obj.createdAt || 0);
  }
  function mergeBackups(local, remote) {
    const l = local || {}; const r = remote || {};
    const rl = mergeRevlogEvents(l.revlog || [], r.revlog || []);
    const base = {};
    Object.keys(r.scheduler || {}).forEach((id) => { base[id] = r.scheduler[id]; });
    Object.keys(l.scheduler || {}).forEach((id) => {
      const ls = l.scheduler[id]; const rs = base[id];
      if (!rs || (ls.lastReviewAt || 0) >= (rs.lastReviewAt || 0)) base[id] = ls;
    });
    const scheduler = rebuildScheduler(rl.events, base);
    const localSession = l.session && !l.session.completed ? l.session : null;
    const remoteSession = r.session && !r.session.completed ? r.session : null;
    let session = localSession;
    let sessionSource = localSession ? 'local' : 'none';
    if (remoteSession && (!localSession || stampOf(remoteSession, 'updatedAt') > stampOf(localSession, 'updatedAt'))) {
      session = Object.assign({}, remoteSession, { paused: true, history: [] });
      sessionSource = 'remote';
    }
    let progress = l.progress || null;
    let progressSource = progress ? 'local' : 'none';
    if (r.progress && (!progress || stampOf(r.progress) > stampOf(progress))) { progress = r.progress; progressSource = 'remote'; }
    return {
      revlog: rl.events, scheduler, session, sessionSource, progress, progressSource,
      counts: { localEvents: rl.localCount, remoteEvents: rl.remoteCount, mergedEvents: rl.mergedCount, addedEvents: rl.mergedCount - rl.localCount }
    };
  }

  /* ───────────── 报告 / 雷达 / 最小包 ───────────── */
  function statesAt(revlog, cutoffTs) {
    const out = {};
    sortEvents((revlog || []).filter((e) => e && e.type === 'review' && e.ts <= cutoffTs)).forEach((e) => {
      if (e.cardId && e.cardStateAfter) out[e.cardId] = e.cardStateAfter;
    });
    return out;
  }
  function avgMastery(cards, states) {
    if (!cards || !cards.length) return 0;
    let sum = 0;
    cards.forEach((c) => { sum += masteryScore(states && states[c.id]); });
    return sum / cards.length;
  }
  /* 章节完全跟随教材章名：不预设固定章节，也不按关键词猜测归类。
     雷达轴 = 当前题库里机械题出现过的 chapter（去重、保持首次出现顺序）。 */
  function chapterLabel(chapter) {
    const full = String(chapter || '').trim();
    const short = full.includes(' · ') ? full.slice(full.lastIndexOf(' · ') + 3).trim() : full;
    const bare = short.replace(/^第[一二三四五六七八九十百\d]+章\s*/, '').trim();
    return bare || short || full;
  }
  function radarChapters(cards) {
    const out = []; const seen = new Set();
    (cards || []).forEach((c) => {
      if (!c || c.subject !== 'mech') return;
      const key = c.chapter || '未分章';
      if (seen.has(key)) return;
      seen.add(key); out.push({ key, label: chapterLabel(key) });
    });
    return out;
  }
  function recentHole(cards, scheduler, revlog, weekStart, nowTs) {
    let best = null;
    (cards || []).forEach((card) => {
      const st = scheduler[card.id];
      const evs = (revlog || []).filter((e) => e && e.type === 'review' && e.cardId === card.id && e.ts >= weekStart && e.ts <= nowTs);
      if (!st || !st.lastReviewAt) return;
      const agains = evs.filter((e) => e.rating === 'again').length;
      const wrongs = evs.filter((e) => e.correct === false).length;
      const ms = masteryScore(st);
      const score = agains * 2.2 + wrongs * 1.8 + (1 - ms) * 3 + (isDue(st, nowTs) ? 1.2 : 0) + (st.state === 'relearning' ? 1.5 : 0);
      if (!best || score > best.score) {
        best = { card, score, agains, wrongs, mastery: ms, state: st, events: evs.length };
      }
    });
    if (!best) return null;
    const point = best.card.point || best.card.title || '薄弱点';
    return {
      cardId: best.card.id, chapter: best.card.chapter || '', point, title: best.card.title || '',
      label: `${(best.card.chapter || '').split(' · ').pop()} · ${point}`,
      shortPoint: point, score: round(best.score, 2), agains: best.agains, wrongs: best.wrongs,
      mastery: best.mastery, stateLabel: stateLabel(best.state), events: best.events
    };
  }
  function buildMinimalPack(args) {
    const a = args || {};
    const cards = a.cards || [];
    const scheduler = a.scheduler || {};
    const revlog = a.revlog || [];
    const now = toDate(a.now || new Date());
    const ts = now.getTime();
    const cap = Math.max(1, Number(a.cap) || 24);
    const chosen = new Set();
    const sections = [];
    const addSection = (title, hint, list) => {
      const picked = [];
      list.forEach((c) => { if (picked.length + chosen.size >= cap || chosen.has(c.id)) return; chosen.add(c.id); picked.push(c); });
      if (picked.length) sections.push({ title, hint, cards: picked });
    };
    const lastWeek = ts - 7 * DAY_MS;
    const recentAgain = new Set(revlog.filter((e) => e && e.type === 'review' && e.ts >= lastWeek && e.rating === 'again').map((e) => e.cardId));
    const dueSoon = cards.filter((c) => {
      const st = scheduler[c.id];
      return (st && st.lastReviewAt && st.dueAt <= ts + DAY_MS) || recentAgain.has(c.id);
    }).sort((x, y) => ((scheduler[x.id]?.dueAt || 0) - (scheduler[y.id]?.dueAt || 0)));
    addSection('到期与回炉优先', '今天到期或近 7 天答错过；进考场前先扫一遍。', dueSoon);

    const formulas = cards.filter((c) => c.type === 'formula' && !chosen.has(c.id));
    addSection('公式与适用条件', '公式、单位、适用条件一起看；进考场先默写一遍。', formulas);

    const hats = cards.filter((c) => c.subject === 'pol' && !chosen.has(c.id) && (c.type === 'image' || /帽子|对比|易混/.test((c.tags || []).join(' ')) || /制度/.test((c.point || '') + (c.chapter || ''))));
    addSection('帽子题与易混对比', '只记对比关系，不展开长篇。', hats);

    const rest = cards.filter((c) => !chosen.has(c.id)).sort((x, y) => masteryScore(scheduler[x.id]) - masteryScore(scheduler[y.id]));
    addSection('其余必看', '按掌握度从低到高排，能复述就过。', rest);

    const count = sections.reduce((n, s) => n + s.cards.length, 0);
    return {
      generatedAt: now.getTime(), sections, cardCount: count,
      estimatedMinutes: Math.max(count ? Math.round(count * 0.8) : 0, 0)
    };
  }

  function buildReport(args) {
    const a = args || {};
    const cards = a.cards || [];
    const scheduler = a.scheduler || {};
    const revlog = a.revlog || [];
    const settings = a.settings || {};
    const progress = a.progress || {};
    const now = toDate(a.now || new Date());
    const ts = now.getTime();
    const boundary = Number(settings.dayBoundary) || 4;
    const todayStart = studyDayStart(now, boundary);
    const weekStartTs = todayStart.getTime() - 6 * DAY_MS;

    const reviewEvents = (revlog || []).filter((e) => e && e.type === 'review');
    const weekEvents = reviewEvents.filter((e) => e.ts >= weekStartTs && e.ts <= ts);
    const weekNew = weekEvents.filter((e) => e.newCard).length;
    const weekCorrect = weekEvents.filter((e) => e.correct !== false).length;
    const weekAgain = weekEvents.filter((e) => e.rating === 'again').length;
    const activeDays = new Set(weekEvents.map((e) => studyDayKey(e.ts, boundary))).size;

    const currentMastery = avgMastery(cards, scheduler);
    const pastStates = statesAt(reviewEvents, ts - 7 * DAY_MS);
    const pastMastery = avgMastery(cards, pastStates);
    const masteryDelta = currentMastery - pastMastery;

    const weeklySeries = [];
    const weeklyBySubject = {};
    const subjectsInScope = Array.from(new Set(cards.map((c) => c.subject || 'mech')));
    subjectsInScope.forEach((sub) => { weeklyBySubject[sub] = []; });
    const subCardsMap = {};
    subjectsInScope.forEach((sub) => { subCardsMap[sub] = cards.filter((c) => (c.subject || 'mech') === sub); });
    const weekdays = ['日', '一', '二', '三', '四', '五', '六'];
    for (let i = 6; i >= 0; i--) {
      const dayStart = new Date(todayStart.getTime() - i * DAY_MS);
      const dayEnd = Math.min(ts, dayStart.getTime() + DAY_MS - 1);
      // Historical mastery: latest state per card as of that day's end.
      const historical = statesAt(reviewEvents, dayEnd);
      cards.forEach((c) => { if (!historical[c.id] && scheduler[c.id] && (scheduler[c.id].lastReviewAt || 0) <= dayEnd) historical[c.id] = scheduler[c.id]; });
      const meta = {
        key: studyDayKey(dayEnd, boundary), label: weekdays[dayStart.getDay()],
        dateLabel: `${dayStart.getMonth() + 1}/${dayStart.getDate()}`
      };
      weeklySeries.push(Object.assign({}, meta, { mastery: avgMastery(cards, historical) }));
      subjectsInScope.forEach((sub) => {
        weeklyBySubject[sub].push(Object.assign({}, meta, { mastery: avgMastery(subCardsMap[sub], historical) }));
      });
    }

    // 各学科独立统计（卡片池、当前掌握度、本周作答/Again/掌握度增量分开算，不混平均掩盖单科塌方）
    const bySubject = {};
    subjectsInScope.forEach((sub) => {
      const list = subCardsMap[sub];
      const subEvs = weekEvents.filter((e) => (e.subject || 'mech') === sub);
      const curM = avgMastery(list, scheduler);
      const pastM = avgMastery(list, pastStates);
      const masteredN = list.filter((c) => (scheduler[c.id] && scheduler[c.id].stability >= 21 && scheduler[c.id].state === 'review')).length;
      const seenN = list.filter((c) => scheduler[c.id] && scheduler[c.id].lastReviewAt).length;
      bySubject[sub] = {
        cardCount: list.length, currentMastery: curM, pastMastery: pastM, delta: curM - pastM,
        weekEvents: subEvs.length, weekNew: subEvs.filter((e) => e.newCard).length,
        weekAgain: subEvs.filter((e) => e.rating === 'again').length,
        seenCards: seenN, masteredCards: masteredN, series: weeklyBySubject[sub]
      };
    });

    const hole = recentHole(cards, scheduler, reviewEvents, weekStartTs, ts);

    // 机械章节雷达：章节轴 = 题库中实际出现的教材章名（动态）；不足时不作图
    const axes = radarChapters(cards);
    const radar = { keys: axes.map((a) => a.key), labels: axes.map((a) => a.label), mastery: [], coverage: [], cardCounts: [], reviewedCounts: [] };
    axes.forEach(({ key }) => {
      const chCards = cards.filter((c) => c.subject === 'mech' && (c.chapter || '未分章') === key);
      const reviewed = chCards.filter((c) => scheduler[c.id] && scheduler[c.id].lastReviewAt);
      radar.mastery.push(chCards.length ? Math.round(avgMastery(chCards, scheduler) * 100) : 0);
      radar.coverage.push(chCards.length ? Math.round(reviewed.length / chCards.length * 100) : 0);
      radar.cardCounts.push(chCards.length); radar.reviewedCounts.push(reviewed.length);
    });

    // 政治：多选分开记漏选 / 错选；时政过期
    let omissions = 0; let wrongPicks = 0;
    weekEvents.forEach((e) => {
      if (e.subject !== 'pol') return;
      omissions += Number(e.omissions) || 0;
      wrongPicks += Number(e.wrongPicks) || 0;
    });
    const expiredCards = cards.filter((c) => c.subject === 'pol' && c.expiresAt && new Date(c.expiresAt).getTime() < ts);

    const plan = computePlan({ cards, scheduler, revlog, settings, progress, now });
    const minimalPack = buildMinimalPack({ cards, scheduler, revlog, now, cap: 24 });

    // 下周建议：按真实数据给出 3 条
    const suggestions = [];
    if (!cards.length) {
      suggestions.push({ title: '开启题库开关', desc: '当前题库开关已关闭或题库为空。到「设置 → 题库与本地数据」重新开启后，学情与每日任务会自动恢复。', est: '1 分钟' });
      suggestions.push({ title: '切换题库范围', desc: '在顶部切换机械工程基础或混合刷题，检查对应题库是否有可学题目。', est: '随时' });
      suggestions.push({ title: '先做单科集中练习', desc: '开启题库后先按单科顺序刷一轮，熟悉题型与排期节奏，再做混合复习。', est: '约 10 分钟' });
    } else {
      if (plan.counts.backlog > 0) {
        suggestions.push({ title: `先清 ${plan.counts.backlog} 张积压复习`, desc: `每天先用到期复习填满上限（${plan.reviewCap} 张/天），约 ${Math.ceil(plan.counts.backlog / Math.max(1, plan.reviewCap))} 天消化；期间新学已自动减半或暂停。`, est: '优先' });
      } else if (hole) {
        suggestions.push({ title: `把「${hole.shortPoint}」补到能复述`, desc: `先做 2 张对比卡，再用 1 道简答默写出区别；隔天再复习一次。当前掌握度 ${Math.round(hole.mastery * 100)}%，近 7 天错 ${hole.wrongs} 次、Again ${hole.agains} 次。`, est: '约 15 分钟' });
      } else {
        suggestions.push({ title: '先完成今天的任务包', desc: '做完今日复习与新学，周报和雷达会开始按真实记录计算。', est: '约 20 分钟' });
      }
      if (plan.counts.stageUnlocked) {
        suggestions.push({ title: `新学推进到${STAGE_LABEL[plan.counts.stageUnlocked]}`, desc: `当前还有 ${plan.counts.newAvailable} 张待学新卡；各学科按各自进度独立解锁下一轮（识别 → 回忆 → 应用）。`, est: '按预算' });
      } else {
        suggestions.push({ title: '做一次机械 + 政治混合小测', desc: '用乱序抽题（只从已学章节抽）检验切换成本；别只刷单科找手感。', est: '约 15 分钟' });
      }
      if (omissions + wrongPicks > 0) {
        suggestions.push({ title: '政治选择题只练错因', desc: `近 7 天漏选 ${omissions} 个、错选 ${wrongPicks} 个。每天 5 道，选完强制写出每个漏选项为什么也对。`, est: '约 10 分钟 / 天' });
      } else if (expiredCards.length) {
        suggestions.push({ title: `复核 ${expiredCards.length} 张过期时政卡`, desc: '时政有时效，过期卡片不要继续死背；更新表述或标记为过期后再复习。', est: '约 5 分钟' });
      } else if ((bySubject.pol && bySubject.pol.cardCount) && (bySubject.mech && bySubject.mech.cardCount)) {
        suggestions.push({ title: '新学分开、复习混合最稳', desc: '新学按科目分开建立结构，复习开启混合打乱学科提示，更接近考场只给题干的状态。', est: '建议' });
      } else {
        suggestions.push({ title: '保持节奏，别加量', desc: '到期守住率与掌握度都在线时，最有效的动作是按计划完成，而不是临时加新学。', est: '保持' });
      }
    }

    return {
      generatedAt: ts, dayKey: studyDayKey(now, boundary), retention: plan.retention, sprint: plan.sprint,
      cardCount: cards.length,
      currentMastery, pastMastery, masteryDelta,
      weekEvents: weekEvents.length, weekNew, weekCorrect, weekAgain, activeDays,
      accuracy: weekEvents.length ? weekCorrect / weekEvents.length : 0,
      weeklySeries, weeklyBySubject, bySubject,
      biggestHole: hole,
      radar,
      politics: { omissions, wrongPicks, expired: expiredCards.length, expiredCards: expiredCards.map((c) => c.title) },
      plan, minimalPack, suggestions,
      counts: {
        states: Object.keys(scheduler).filter((id) => cards.some((c) => c.id === id)).length,
        mastered: cards.filter((c) => (scheduler[c.id]?.stability || 0) >= 21 && scheduler[c.id]?.state === 'review').length
      }
    };
  }

  /* ───────────── 卡片纯文本（CSV / APKG / PDF 用） ───────────── */
  function stripHtml(s) {
    return String(s == null ? '' : s)
      .replace(/<br\s*\/?>/gi, '\n').replace(/<sub>/gi, '').replace(/<\/sub>/gi, '')
      .replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
  }
  function plainBlank(s) { return stripHtml(s).replace(/_{2,}/g, '____'); }
  function cardQuestionText(card) {
    if (!card) return '';
    if (card.type === 'choice') {
      const opts = (card.options || []).map((o, i) => `${o.id || String.fromCharCode(65 + i)}. ${o.text}`).join('\n');
      return `${plainBlank(card.stem)}\n${opts}`;
    }
    if (card.type === 'judge') return `判断：${plainBlank(card.stem)}`;
    return plainBlank(card.stem || card.title);
  }
  function cardAnswerText(card) {
    if (!card) return '';
    if (card.type === 'choice') {
      const ans = (card.correct || []).map((id) => { const o = (card.options || []).find((x) => x.id === id); return o ? `${id}. ${o.text}` : id; }).join('；');
      return `${ans}${card.explanation ? '\n解析：' + stripHtml(card.explanation) : ''}`;
    }
    if (card.type === 'judge') return `${card.correct ? '正确' : '错误'}${card.explanation ? '\n解析：' + stripHtml(card.explanation) : ''}`;
    if (card.type === 'fill') return `${card.answer || ''}${card.explanation ? '\n解析：' + stripHtml(card.explanation) : ''}`;
    if (card.type === 'short') return (card.referencePoints || []).map((p, i) => `${i + 1}. ${stripHtml(p)}`).join('\n');
    if (card.type === 'formula') {
      const steps = (card.steps || []).map((s, i) => `${i + 1}. ${s.label}：${s.expr}`).join('\n');
      return `${card.answer || ''}\n${steps}${card.explanation ? '\n解析：' + stripHtml(card.explanation) : ''}`;
    }
    if (card.type === 'image') return (card.masks || []).map((m) => `${m.label} → ${m.answer}`).join('\n');
    return '';
  }
  function cardExtraText(card) {
    if (!card) return '';
    const parts = [];
    if (card.mnemonic) parts.push(`口诀：${stripHtml(card.mnemonic)}`);
    if (card.note) parts.push(`私货笔记：${stripHtml(card.note)}`);
    return parts.join('\n');
  }
  function cardTags(card) {
    const out = [];
    if (card.tags) out.push.apply(out, card.tags);
    if (card.point) out.push('知识点:' + card.point);
    return out;
  }

  function csvEscape(value) {
    const s = String(value == null ? '' : value);
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function exportCardsCsv(cards, scheduler) {
    const header = ['id', '科目', '章节', '小节', '知识点', '考点编号', '考频', '题型', '轮次', '标签', '题干', '答案', '口诀与笔记', '掌握状态', '掌握度', '稳定度S', '难度D', '到期时间', '复习次数', '遗忘次数'];
    const lines = [header.map(csvEscape).join(',')];
    (cards || []).forEach((card) => {
      const st = (scheduler && scheduler[card.id]) || null;
      const row = [
        card.id || '', card.subject === 'mech' ? '机械工程基础' : (card.subject === 'pol' ? '政治' : (card.subject || '')),
        card.chapter || '', card.section || '', card.point || '', card.code || '', card.freq || '', card.type || '', cardStage(card), (card.tags || []).join(' '),
        cardQuestionText(card), cardAnswerText(card), cardExtraText(card),
        stateLabel(st), st ? Math.round(masteryScore(st) * 100) + '%' : '0%',
        st ? st.stability : '', st ? st.difficulty : '',
        st && st.dueAt ? new Date(st.dueAt).toISOString() : '', st ? st.reps : 0, st ? st.lapses : 0
      ];
      lines.push(row.map(csvEscape).join(','));
    });
    return '\uFEFF' + lines.join('\r\n');
  }

  root.HuiluEngine = {
    DAY_MS, MIN_MS, FSRS_W, RATING_VALUE, RATING_LABEL, STAGE_LABEL, chapterLabel, radarChapters,
    clamp, round, studyDayStart, studyDayKey, parseLocalDate, daysUntil,
    isSprintActive, effectiveRetention,
    retrievability, stabilityToInterval, initStability, initDifficulty, review,
    masteryScore, stateLabel, isDue,
    cardStage, chapterKey, learnedChapters, randomPool, unlockedStage, unlockedStageBySubject, groupBySubject, cardCourse, interleaveBySubject,
    computePlan,
    eventKey, sortEvents, mergeRevlogEvents, rebuildScheduler, mergeBackups, statesAt,
    buildMinimalPack, buildReport,
    stripHtml, cardQuestionText, cardAnswerText, cardExtraText, cardTags, exportCardsCsv
  };
})(typeof window !== 'undefined' ? window : globalThis);

if (typeof module !== 'undefined' && module.exports) module.exports = (typeof window !== 'undefined' ? window : globalThis).HuiluEngine;
