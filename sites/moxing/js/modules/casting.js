/*!
 * 铸造凝固、补缩与缺陷
 * 砂型铸造剖面：薄壁 + 厚壁凸台（热节）+ 冒口 + 冷铁。
 * 切换“无冒口 / 加冒口 / 冒口+冷铁”，观察顺序凝固、补缩与缩孔、缩松的形成。
 */
(function () {
  "use strict";

  const util = Lab.util;
  const draw = Lab.draw;

  const SCHEMES = {
    none: { name: "无冒口", hasRiser: false, hasChill: false },
    riser: { name: "加冒口", hasRiser: true, hasChill: false },
    chill: { name: "加冒口+冷铁", hasRiser: true, hasChill: true },
  };

  const LIQUID = "#ffb347";
  const SOLID_HOT = "#f09a6e";
  const SOLID_COOL = "#9fb4ac";
  const FONT = '600 10.5px "Segoe UI", "Microsoft YaHei", "PingFang SC", sans-serif';
  const FONT_B = '700 11px "Segoe UI", "Microsoft YaHei", "PingFang SC", sans-serif';
  const FONT_S = '600 10px "Segoe UI", "Microsoft YaHei", "PingFang SC", sans-serif';

  function clamp(v, a, b) {
    return Math.max(a, Math.min(b, v));
  }

  function strokeLine(ctx, pts, color, width, alpha, dash) {
    if (!pts || !pts.length) return;
    ctx.save();
    ctx.globalAlpha = alpha == null ? 1 : alpha;
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    if (dash) ctx.setLineDash(dash);
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.stroke();
    ctx.restore();
  }

  function arrowHead(ctx, x, y, ang, size, color, alpha) {
    ctx.save();
    ctx.globalAlpha = alpha == null ? 1 : alpha;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(ang) * size * 0.7, y + Math.sin(ang) * size * 0.7);
    ctx.lineTo(x - Math.cos(ang - 0.5) * size, y - Math.sin(ang - 0.5) * size);
    ctx.lineTo(x - Math.cos(ang + 0.5) * size, y - Math.sin(ang + 0.5) * size);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  /** 场景布局（设计坐标）。宽屏为 880×560 横向剖面，窄屏为 360×470 竖向剖面。 */
  function makeScene(w, h, bMM) {
    const narrow = w < 600;
    const DW = narrow ? 360 : 880;
    const DH = narrow ? 470 : 560;
    const s = Math.min(w / DW, h / DH);
    const ox = (w - DW * s) / 2;
    const oy = (h - DH * s) / 2;
    const cy = narrow ? 246 : 292;
    const plateHalf = narrow ? 11 : 18;
    const bossHalf = narrow ? 0.77 * bMM : 1.5 * bMM;
    const bossW = narrow ? 90 : 160;
    const bossX = narrow ? 182 : 490;
    const bossCX = bossX + bossW / 2;
    const riserW = narrow ? 58 : 92;
    const riserH = narrow ? 74 : 112;
    const riserX = bossCX - riserW / 2;
    const riserTop = cy - bossHalf - riserH;
    const chillW = narrow ? 74 : 140;
    const chillH = narrow ? 22 : 34;
    const chill = { x: bossCX - chillW / 2, y: cy + bossHalf, w: chillW, h: chillH };
    const G = {
      narrow,
      DW,
      DH,
      s,
      ox,
      oy,
      cy,
      sand: narrow ? { x: 16, y: 30, w: 328, h: 402 } : { x: 48, y: 36, w: 784, h: 456 },
      plate: { x: narrow ? 50 : 140, x2: narrow ? 322 : 780, half: plateHalf },
      boss: { x: bossX, y: cy - bossHalf, w: bossW, h: bossHalf * 2, half: bossHalf, cx: bossCX },
      riser: { x: riserX, y: riserTop, w: riserW, h: riserH, cx: bossCX },
      chill,
      cup: narrow ? { x: 26, y: 58, w: 26, h: 20 } : { x: 72, y: 68, w: 46, h: 26 },
      sprue: narrow ? { x: 34, y: 78, w: 10 } : { x: 88, y: 94, w: 14 },
      ingate: narrow ? { x: 44, x2: 50, half: 5 } : { x: 102, x2: 140, half: 8 },
      bar: { x: narrow ? 24 : 64, y: DH - (narrow ? 24 : 32), w: narrow ? 312 : 752, h: narrow ? 4.5 : 5.5 },
    };
    // 标注锚点（设计坐标）
    G.labels = narrow
      ? {
          sand: [32, 50, "left"],
          pour: [58, 68, "left"],
          thin: [112, 212, "center"],
          hot: [309, 196, "center"],
          chill: [bossCX, chill.y + chill.h + 16, "center"],
          riserNote: [riserX - 8, riserTop + riserH * 0.5, "right"],
          verdict: [300, 332, "center"],
          cavity: [bossCX, cy - bossHalf - 12, "center"],
          progressTime: [24, DH - 38, "left"],
        }
      : {
          sand: [70, 58, "left"],
          pour: [128, 82, "left"],
          thin: [300, 254, "center"],
          hot: [726, 226, "center"],
          chill: [bossCX, chill.y + chill.h + 19, "center"],
          riserNote: [riserX - 12, riserTop + riserH * 0.5, "right"],
          verdict: [724, 392, "center"],
          cavity: [bossCX, cy - bossHalf - 16, "center"],
          progressTime: [64, DH - 42, "left"],
        };
    return G;
  }

  /* 砂型颗粒（一次生成，归一化坐标） */
  const STIPPLE = (function () {
    const pts = [];
    let seed = 20240;
    const rnd = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let i = 0; i < 300; i++) {
      pts.push({ u: rnd(), v: rnd(), r: 0.6 + rnd() * 1.3, warm: rnd() > 0.45 });
    }
    return pts;
  })();

  /* 缩松颗粒（归一化到厚壁凸台椭圆内，按方案固定） */
  function makeSpots(count) {
    const spots = [];
    let seed = 7771;
    const rnd = () => {
      seed = (seed * 1103515245 + 12345) >>> 0;
      return seed / 4294967296;
    };
    for (let i = 0; i < count; i++) {
      const ang = rnd() * Math.PI * 2;
      const rad = 0.38 + rnd() * 0.52;
      spots.push({ u: Math.cos(ang) * rad, v: Math.sin(ang) * rad * 0.72, r: 0.42 + rnd() * 0.42 });
    }
    return spots;
  }
  const SPOTS_NONE = makeSpots(13);
  const SPOTS_RISER = makeSpots(4);

  function scheduleOf(bMM, scheme) {
    const br = bMM / 30;
    const plateEnd = 2.0 + 0.3 * br;
    const bossEnd = scheme === "chill" ? 2.2 + 1.7 * br * br : 2.4 + 2.6 * br * br;
    const riserEnd = 8.0 + 0.4 * br;
    const cycleEnd = (scheme === "none" ? bossEnd : riserEnd) + 3.0;
    return { plateEnd, bossEnd, riserEnd, cycleEnd };
  }

  /* 金属区域：外壳 + 糊状区 + 液相芯。topFrac + bottomFrac = 2 使液相芯在 q=1 时消失。 */
  function drawMetalRegion(ctx, r, radius, q, topFrac, bottomFrac, solidColor) {
    const qq = clamp(q, 0, 1);
    ctx.save();
    draw.roundRect(ctx, r.x, r.y, r.w, r.h, radius);
    ctx.fillStyle = solidColor;
    ctx.fill();
    ctx.restore();
    if (qq < 0.995) {
      const sideInset = qq * (Math.min(r.w, r.h) / 2) * 0.92;
      const topInset = qq * (r.h / 2) * topFrac;
      const bottomInset = qq * (r.h / 2) * bottomFrac;
      const cw = r.w - 2 * sideInset;
      const ch = r.h - topInset - bottomInset;
      if (cw > 0.8 && ch > 0.8) {
        const x = r.x + sideInset;
        const y = r.y + topInset;
        const rad = Math.max(0.6, Math.min(radius, Math.min(cw, ch) / 2));
        // 糊状过渡带
        ctx.save();
        draw.roundRect(ctx, x - 2.8, y - 2.8, cw + 5.6, ch + 5.6, rad + 2.6);
        ctx.fillStyle = "rgba(255,138,92,0.48)";
        ctx.fill();
        // 液相芯
        draw.roundRect(ctx, x, y, cw, ch, rad);
        const grad = ctx.createLinearGradient(0, y, 0, y + ch);
        grad.addColorStop(0, "#ffe08a");
        grad.addColorStop(0.45, LIQUID);
        grad.addColorStop(1, "#ff8a4c");
        ctx.fillStyle = grad;
        ctx.fill();
        ctx.restore();
      }
    }
    // 轮廓
    ctx.save();
    draw.roundRect(ctx, r.x, r.y, r.w, r.h, radius);
    ctx.strokeStyle = "rgba(244,236,217,0.34)";
    ctx.lineWidth = 1.25;
    ctx.stroke();
    ctx.restore();
  }

  /* ── 主模型注册 ── */
  Lab.register({
    id: "casting",
    chapter: 9,
    priority: 19,
    title: "铸造凝固、补缩与缺陷",
    subtitle: "切换“无冒口 / 加冒口 / 冒口+冷铁”，观察薄壁、厚壁热节与冒口的凝固先后，看缩孔、缩松在哪里形成或被补缩消除。",
    type: "过程动画",
    stars: 5,
    page: "教材第 297–298、301–302 页",
    tags: ["顺序凝固", "冒口补缩", "冷铁", "热节", "缩孔与缩松"],

    render(mount, Lab) {
      let alive = true;
      let raf = 0;
      let lastTs = 0;
      let t = 0; // 凝固模拟时间 s
      let ambient = 0;
      let scheme = "riser";
      let bMM = 30;
      let lastLabelKey = "";

      mount.innerHTML = `
        <div class="workbench wb-casting">
          <section class="stage-panel">
            <div class="stage-topbar">
              <div class="stage-heading">
                <div class="stage-title">砂型铸造 · 凝固剖面</div>
                <div class="stage-subtitle">切换冒口与冷铁，看凝固壳如何推进、缩孔在哪里出现</div>
              </div>
              <div class="stage-tools" data-tools></div>
            </div>
            <div class="canvas-wrap is-tall" data-stage>
              <span class="stage-tag"><i></i>实时凝固</span>
            </div>
            <div class="stage-caption" data-caption></div>
          </section>
          <aside class="control-panel">
            <div class="panel-heading"><strong>控制台</strong><span>CASTING</span></div>
            <div class="control-scroll">
              <section class="control-section">
                <h4 class="control-heading">工艺方案</h4>
                <div data-scheme></div>
                <p class="panel-note" style="margin-top:9px">冒口放在铸件最高、最厚处，保持液态到热节凝固完毕；冷铁紧贴厚壁，加快局部冷却。</p>
              </section>
              <section class="control-section">
                <h4 class="control-heading">铸件结构参数</h4>
                <div data-boss></div>
                <p class="panel-note" style="margin-top:8px">薄壁 t = 12 mm；厚壁凸台越厚，热节越大、凝固越慢。</p>
              </section>
              <section class="control-section">
                <h4 class="control-heading">实时读数</h4>
                <div class="readout-grid" data-readouts></div>
                <div class="legend is-inline" data-legend></div>
              </section>
              <section class="control-section">
                <div class="callout"><strong>观察：</strong>顺序凝固 = 远离冒口处先凝固、靠近冒口处后凝固，最后才是冒口本身。无冒口时，热节被已凝固的薄壁包围、没有补缩来源，中心就形成缩孔和缩松。</div>
                <div class="callout is-teal"><strong>想一想：</strong>冒口把缩孔“搬”到了自己内部，清理时切除即可；冷铁加快厚壁底部冷却，使凝固前沿自下而上向冒口推进、温度梯度指向冒口；冒口里的金属液则向下补缩热节，两者方向相反。本动画的缺陷、温度与“缩孔更小”均为定性示意设定。</div>
              </section>
            </div>
          </aside>
          <section class="cast-notes" aria-label="铸件结构工艺性">
            <div class="cast-notes-head">
              <h3>铸件结构工艺性 · 小对比</h3>
              <p>壁厚差别越大，厚壁处的热节越明显；让壁厚尽量均匀有利于减少局部热节（但不能保证分散缩松一定减少），或把厚壁安排在最后凝固并由冒口补缩。</p>
            </div>
            <div class="cast-note-grid">
              <div class="cast-note-card is-warn">
                <svg viewBox="0 0 220 86" role="img" aria-label="壁厚不均的铸件：厚壁凸台处形成热节">
                  <defs>
                    <linearGradient id="castSandA" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0" stop-color="#5a4a2e" />
                      <stop offset="1" stop-color="#3c301d" />
                    </linearGradient>
                  </defs>
                  <rect x="6" y="6" width="208" height="74" rx="8" fill="url(#castSandA)" stroke="rgba(214,180,120,0.35)" />
                  <rect x="24" y="36" width="172" height="14" rx="4" fill="#c98d63" />
                  <rect x="88" y="20" width="56" height="46" rx="7" fill="#e09a6c" />
                  <circle cx="116" cy="43" r="12" fill="#ffb347" opacity="0.95" />
                  <circle cx="116" cy="43" r="5.5" fill="#ff7a45" />
                  <text x="116" y="74" text-anchor="middle" font-size="9.5" fill="#ffd7a8" font-family="Microsoft YaHei, sans-serif">厚壁 = 热节，最后凝固</text>
                  <text x="52" y="31" text-anchor="middle" font-size="9" fill="#d8c7a8" font-family="Microsoft YaHei, sans-serif">薄壁</text>
                  <path d="M170 26 L148 36" stroke="#ffb18e" stroke-width="1.2" fill="none" />
                  <text x="184" y="25" text-anchor="middle" font-size="9" fill="#ffb18e" font-family="Microsoft YaHei, sans-serif">缩孔风险</text>
                </svg>
                <div>
                  <strong>壁厚不均</strong>
                  <p>无冒口等补缩措施时，薄壁先凝固，厚壁热节最后凝固却得不到补缩 → 缩孔、缩松。可减小壁厚差，或设冒口、冷铁调整凝固顺序。</p>
                </div>
              </div>
              <div class="cast-note-card is-good">
                <svg viewBox="0 0 220 86" role="img" aria-label="壁厚均匀的铸件：各处冷却更接近、局部热节较小">
                  <defs>
                    <linearGradient id="castSandB" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0" stop-color="#5a4a2e" />
                      <stop offset="1" stop-color="#3c301d" />
                    </linearGradient>
                  </defs>
                  <rect x="6" y="6" width="208" height="74" rx="8" fill="url(#castSandB)" stroke="rgba(214,180,120,0.35)" />
                  <rect x="24" y="32" width="172" height="20" rx="5" fill="#b8c7c0" />
                  <path d="M24 42 H196" stroke="#7bd88f" stroke-width="2" stroke-dasharray="5 4" opacity="0.9" />
                  <text x="110" y="28" text-anchor="middle" font-size="9" fill="#a9bbb4" font-family="Microsoft YaHei, sans-serif">壁厚均匀 → 各处冷却接近</text>
                  <text x="110" y="70" text-anchor="middle" font-size="9.5" fill="#9fe6c8" font-family="Microsoft YaHei, sans-serif">冷却接近，局部热节倾向小</text>
                </svg>
                <div>
                  <strong>壁厚均匀</strong>
                  <p>各处壁厚接近、冷却速度接近，有利于减少局部热节、使凝固更趋同时；但分散缩松是否减少还取决于合金凝固特性、补缩与浇注条件，不能仅凭壁厚均匀保证。</p>
                </div>
              </div>
            </div>
          </section>
        </div>`;

      const toolsEl = mount.querySelector("[data-tools]");
      const stageEl = mount.querySelector("[data-stage]");
      const captionEl = mount.querySelector("[data-caption]");
      const schemeWrap = mount.querySelector("[data-scheme]");
      const bossWrap = mount.querySelector("[data-boss]");
      const readoutWrap = mount.querySelector("[data-readouts]");
      const legendWrap = mount.querySelector("[data-legend]");

      const playback = Lab.ui.playback(toolsEl, {
        playing: true,
        speed: 1,
        speeds: [0.25, 0.5, 1, 2],
      });
      const replayBtn = Lab.ui.button(toolsEl, {
        label: "重播",
        className: "btn--ghost btn--sm",
        title: "从头播放凝固过程",
        onClick() {
          t = 0;
          renderAll();
        },
      });
      replayBtn.classList.add("cast-replay");

      const schemeSeg = Lab.ui.segmented(schemeWrap, {
        options: [
          ["无冒口", "none"],
          ["加冒口", "riser"],
          ["冒口+冷铁", "chill"],
        ],
        value: scheme,
        onChange(v) {
          scheme = v;
          t = 0;
          renderAll();
        },
      });

      const bossSlider = Lab.ui.slider(bossWrap, {
        label: "厚壁热节厚度 b",
        min: 20,
        max: 38,
        step: 1,
        value: bMM,
        unit: "mm",
        decimals: 0,
        onInput(v) {
          bMM = v;
          t = 0;
          renderAll();
        },
      });

      const ro = {
        time: Lab.ui.readout(readoutWrap, { label: "模拟时间（相对）", unit: "s" }),
        temp: Lab.ui.readout(readoutWrap, { label: "热节温度", unit: "℃" }),
        shell: Lab.ui.readout(readoutWrap, { label: "热节凝固壳推进", unit: "%" }),
        riser: Lab.ui.readout(readoutWrap, { label: "冒口状态" }),
        zone: Lab.ui.readout(readoutWrap, { label: "当前凝固区" }),
        quality: Lab.ui.readout(readoutWrap, { label: "铸件质量判定" }),
      };

      Lab.ui.legend(
        legendWrap,
        [
          { label: "液相", color: "#ffb347" },
          { label: "固相", color: "#a9bbb4" },
          { label: "缩孔 / 缩松", color: "#0c1713" },
          { label: "冷铁", color: "#6bc7e8" },
        ],
        { inline: true },
      );

      const c = Lab.mountCanvas(stageEl, {
        label: "砂型铸造凝固剖面：砂型、薄壁、厚壁热节、冒口、冷铁与浇口；动画显示凝固壳推进和缩孔、缩松的形成或被补缩。",
      });

      function state() {
        const sched = scheduleOf(bMM, scheme);
        const sc = SCHEMES[scheme];
        const tt = Math.min(t, sched.cycleEnd);
        const qPlate = clamp(tt / sched.plateEnd, 0, 1);
        const qBoss = clamp(tt / sched.bossEnd, 0, 1);
        const qRiser = clamp(tt / sched.riserEnd, 0, 1);
        return { sched, sc, tt, qPlate, qBoss, qRiser };
      }

      const lastSet = {};
      function setReadout(key, handle, value, tone) {
        const sig = String(value) + "|" + (tone || "");
        if (lastSet[key] === sig) return;
        lastSet[key] = sig;
        handle.set(value, tone);
      }

      function updateReadouts(st) {
        const { sched, sc, tt, qBoss } = st;
        const q = Math.pow(qBoss, 0.62);
        let temp;
        if (tt <= sched.bossEnd) temp = 1520 - (1520 - 600) * q;
        else temp = 600 - 150 * clamp((tt - sched.bossEnd) / 3.2, 0, 1);
        setReadout("time", ro.time, tt.toFixed(1));
        setReadout("temp", ro.temp, String(Math.round(temp)), tt > sched.bossEnd ? "blue" : "accent");
        setReadout("shell", ro.shell, String(Math.round(q * 100)), q > 0.98 ? "good" : undefined);

        let riserTxt = "无冒口";
        let riserTone = "red";
        if (sc.hasRiser) {
          if (tt < 0.8) {
            riserTxt = "保持液态";
            riserTone = "accent";
          } else if (tt < sched.riserEnd) {
            riserTxt = "补缩中";
            riserTone = "good";
          } else {
            riserTxt = "已凝固";
            riserTone = "blue";
          }
        }
        setReadout("riser", ro.riser, riserTxt, riserTone);

        let zone = "凝固完成";
        if (tt < sched.plateEnd) zone = "薄壁先凝固";
        else if (tt < sched.bossEnd) zone = "厚壁热节";
        else if (sc.hasRiser && tt < sched.riserEnd) zone = "冒口最后凝固";
        setReadout("zone", ro.zone, zone, "accent");

        let quality;
        let tone;
        if (scheme === "none") {
          if (tt < sched.bossEnd * 0.52) {
            quality = "凝固中…";
            tone = undefined;
          } else if (tt < sched.bossEnd) {
            quality = "缩孔正在形成";
            tone = "warn";
          } else {
            quality = "缩孔 + 缩松";
            tone = "red";
          }
        } else if (tt < sched.riserEnd) {
          quality = "凝固中…";
          tone = undefined;
        } else if (scheme === "riser") {
          quality = "少量缩松";
          tone = "warn";
        } else {
          quality = "铸件致密";
          tone = "good";
        }
        setReadout("quality", ro.quality, quality, tone);
      }

      function narration(st) {
        const { sched, sc, tt, qBoss } = st;
        if (tt < sched.plateEnd * 0.45) return "金属液充满型腔并开始冷却，与砂型接触的型壁处最先形成凝固壳。薄壁处散热快，凝固壳从两侧向中心推进。";
        if (tt < sched.plateEnd) return "薄壁最薄、冷却最快，率先凝固；厚壁凸台蓄热量大，此时仍以液相为主——那里就是热节。";
        if (scheme === "none") {
          if (tt < sched.bossEnd * 0.52) return "薄壁已凝固，厚壁热节被包围，没有补缩来源；热节外层继续向内凝固，中心液相孤立收缩。";
          if (tt < sched.bossEnd) return "热节中心最后凝固：液相不断减少、体积收缩，中心逐渐出现缩孔，周围伴随细小缩松。";
          return "热节中心最后凝固，形成集中缩孔和缩松——铸件质量差。应在最高、最厚的热节处设置冒口。";
        }
        if (scheme === "riser") {
          if (tt < sched.bossEnd) return "冒口位于最高、最厚的热节上方并保持液态，经补缩通道向热节补充金属液；薄壁仍先凝固，热节内不出现缩孔。";
          if (tt < sched.riserEnd) return "热节已基本凝固，冒口仍在补缩并最后凝固——最后凝固的区域从热节转移到了冒口。";
          return "凝固结束：缩孔转移到了冒口内，清理时切除冒口即可；热节中心仍有少量分散缩松（本动画设定）。";
        }
        if (tt < sched.bossEnd * 0.72) return "冷铁吸热快，紧贴冷铁的厚壁底部先形成较厚的凝固壳，凝固前沿自下而上向冒口推进；温度梯度由底部指向冒口。";
        if (tt < sched.riserEnd) return "凝固前沿继续由下向上推进（薄壁 → 厚壁底部 → 厚壁顶部 → 冒口）；与此同时，冒口中的金属液向下流动补缩热节——补缩方向向下、凝固前沿向上，最后才是冒口凝固。";
        return "凝固结束：本动画设定下顺序凝固更彻底、铸件致密；冒口内缩孔比单用冒口时更小——该“更小”是本动画的示意设定，实际取决于冷铁与冒口设计。";
      }

      function tag(ctx, text, x, y, opts) {
        opts = opts || {};
        ctx.save();
        ctx.globalAlpha = opts.alpha == null ? 1 : opts.alpha;
        draw.label(ctx, text, x, y, {
          color: opts.color || "rgba(244,236,217,0.88)",
          bg: opts.bg === null ? null : opts.bg || "rgba(7,17,13,0.76)",
          border: opts.border || null,
          font: opts.font || FONT_S,
          align: opts.align || "center",
          padX: opts.padX == null ? 5 : opts.padX,
          padY: opts.padY == null ? 2.5 : opts.padY,
        });
        ctx.restore();
      }

      /*  ── 场景绘制（设计坐标，使用 transform） ── */
      function drawScene(ctx, G, st) {
        const { sched, sc, tt, qPlate, qBoss, qRiser } = st;
        const cy = G.cy;
        const sand = G.sand;
        const boss = G.boss;
        const riser = G.riser;
        const plateHalf = G.plate.half;

        // 砂型
        ctx.save();
        draw.roundRect(ctx, sand.x, sand.y, sand.w, sand.h, 16);
        const sg = ctx.createLinearGradient(0, sand.y, 0, sand.y + sand.h);
        sg.addColorStop(0, "rgba(96,79,50,0.96)");
        sg.addColorStop(0.55, "rgba(78,63,39,0.96)");
        sg.addColorStop(1, "rgba(56,45,28,0.96)");
        ctx.fillStyle = sg;
        ctx.fill();
        ctx.strokeStyle = "rgba(214,180,120,0.42)";
        ctx.lineWidth = 1.8;
        ctx.stroke();
        ctx.restore();
        // 型砂颗粒
        STIPPLE.forEach((p) => {
          const px = sand.x + 8 + p.u * (sand.w - 16);
          const py = sand.y + 8 + p.v * (sand.h - 16);
          ctx.fillStyle = p.warm ? "rgba(226,202,148,0.2)" : "rgba(28,21,11,0.32)";
          ctx.beginPath();
          ctx.arc(px, py, p.r, 0, Math.PI * 2);
          ctx.fill();
        });
        // 上下型分界线（通过分型面的轻微虚线）
        strokeLine(ctx, [[sand.x + 10, cy + boss.half + 46], [sand.x + sand.w - 10, cy + boss.half + 46]], "rgba(244,236,217,0.14)", 1, 0.9, [3, 6]);

        // 无冒口方案：虚线示意应设冒口的位置
        if (!sc.hasRiser) {
          ctx.save();
          draw.roundRect(ctx, riser.x, riser.y, riser.w, riser.h, 12);
          ctx.fillStyle = "rgba(244,236,217,0.035)";
          ctx.fill();
          ctx.setLineDash([6, 5]);
          ctx.strokeStyle = "rgba(244,236,217,0.34)";
          ctx.lineWidth = 1.4;
          ctx.stroke();
          ctx.restore();
        }

        // 浇注系统（先画，铸件覆盖其与型腔连接处）
        const metal = tt < 1.2 ? "#ffb347" : util.mix("#d99b78", "#9fb4ac", clamp((tt - 1.2) / 2.5, 0, 1));
        ctx.save();
        ctx.fillStyle = metal;
        ctx.strokeStyle = "rgba(244,236,217,0.32)";
        ctx.lineWidth = 1.1;
        // 浇口杯（漏斗形）
        ctx.beginPath();
        ctx.moveTo(G.cup.x, G.cup.y);
        ctx.lineTo(G.cup.x + G.cup.w, G.cup.y);
        ctx.lineTo(G.cup.x + G.cup.w - 5, G.cup.y + G.cup.h);
        ctx.lineTo(G.cup.x + 5, G.cup.y + G.cup.h);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        // 直浇道
        ctx.fillRect(G.sprue.x, G.sprue.y, G.sprue.w, cy + 8 - G.sprue.y);
        ctx.strokeRect(G.sprue.x, G.sprue.y, G.sprue.w, cy + 8 - G.sprue.y);
        // 内浇道
        ctx.fillRect(G.ingate.x, cy - G.ingate.half, G.ingate.x2 - G.ingate.x + 2, G.ingate.half * 2);
        ctx.strokeRect(G.ingate.x, cy - G.ingate.half, G.ingate.x2 - G.ingate.x + 2, G.ingate.half * 2);
        ctx.restore();

        // 铸件各区域的固相颜色（带余热）
        const coolPlate = clamp((tt - sched.plateEnd) / 4.0, 0, 1);
        const coolBoss = clamp((tt - sched.bossEnd) / 4.5, 0, 1);
        const coolRiser = clamp((tt - sched.riserEnd) / 4.5, 0, 1);
        const plateColor = util.mix(SOLID_COOL, SOLID_HOT, 0.55 * (1 - coolPlate));
        const bossColor = util.mix(SOLID_COOL, SOLID_HOT, 0.55 * (1 - coolBoss));
        const riserColor = util.mix(SOLID_COOL, SOLID_HOT, 0.55 * (1 - coolRiser));

        // 薄壁
        drawMetalRegion(
          ctx,
          { x: G.plate.x, y: cy - plateHalf, w: G.plate.x2 - G.plate.x, h: plateHalf * 2 },
          5,
          qPlate,
          1,
          1,
          plateColor,
        );

        // 厚壁凸台（热节）
        const bossTopFrac = sc.hasRiser ? (scheme === "chill" ? 0.4 : 0.65) : 1;
        const bossBottomFrac = 2 - bossTopFrac;
        drawMetalRegion(ctx, boss, 8, qBoss, bossTopFrac, bossBottomFrac, bossColor);

        // 液相芯内的对流高光（仅厚壁热节，且仍有液相时）
        const qB = Math.pow(qBoss, 0.62);
        if (qB < 0.9) {
          const coreTop = boss.y + qB * (boss.h / 2) * bossTopFrac + 6;
          const coreBot = boss.y + boss.h - qB * (boss.h / 2) * bossBottomFrac - 6;
          if (coreBot > coreTop + 4) {
            for (let i = 0; i < 3; i++) {
              const yy = coreTop + ((i + 0.5) / 3) * (coreBot - coreTop) + Math.sin(ambient * 1.6 + i * 2.1) * 3.5;
              ctx.save();
              ctx.globalAlpha = 0.32 * (1 - qB);
              ctx.fillStyle = "#fff3c4";
              ctx.beginPath();
              ctx.ellipse(boss.cx + (i - 1) * boss.w * 0.16, yy, boss.w * 0.12, 2.4, 0, 0, Math.PI * 2);
              ctx.fill();
              ctx.restore();
            }
          }
        }

        // 冒口
        if (sc.hasRiser) {
          drawMetalRegion(ctx, riser, 10, qRiser, 2, 0, riserColor);
        }

        // 冷铁
        if (sc.hasChill) {
          const ch = G.chill;
          ctx.save();
          draw.roundRect(ctx, ch.x, ch.y, ch.w, ch.h, 5);
          const cg = ctx.createLinearGradient(0, ch.y, 0, ch.y + ch.h);
          cg.addColorStop(0, "#8fb7c6");
          cg.addColorStop(0.45, "#5e7a85");
          cg.addColorStop(1, "#3c5159");
          ctx.fillStyle = cg;
          ctx.fill();
          ctx.strokeStyle = "rgba(191,232,245,0.9)";
          ctx.lineWidth = 1.6;
          ctx.stroke();
          // 斜线填充
          ctx.save();
          draw.roundRect(ctx, ch.x, ch.y, ch.w, ch.h, 5);
          ctx.clip();
          ctx.strokeStyle = "rgba(12,30,36,0.45)";
          ctx.lineWidth = 1.4;
          for (let x = ch.x - ch.h; x < ch.x + ch.w + ch.h; x += 9) {
            ctx.beginPath();
            ctx.moveTo(x, ch.y + ch.h);
            ctx.lineTo(x + ch.h, ch.y);
            ctx.stroke();
          }
          ctx.restore();
          // 吸热箭头（向下）
          const n = G.narrow ? 3 : 5;
          for (let i = 0; i < n; i++) {
            const ax = ch.x + ((i + 0.5) / n) * ch.w;
            const phase = (ambient * 1.8 + i * 0.35) % 1;
            const ay = ch.y + 4 + phase * (ch.h - 12);
            arrowHead(ctx, ax, ay + 4, Math.PI / 2, 4.2, "#e6f8ff", 0.6);
            strokeLine(ctx, [[ax, Math.max(ch.y + 3, ay - 4)], [ax, ay]], "#e6f8ff", 1.3, 0.55);
          }
          ctx.restore();
        }

        // 冒口补缩箭头（B、C 方案）
        if (sc.hasRiser) {
          const feedStart = 0.55;
          const feedEnd = sched.riserEnd * 0.97;
          if (tt > feedStart && tt < feedEnd) {
            const a = clamp(Math.min((tt - feedStart) * 1.6, (feedEnd - tt) * 1.5), 0, 0.92);
            const top = riser.y + riser.h * 0.52;
            const bottom = cy + boss.half * 0.18;
            const cols = G.narrow ? [-9, 9] : [-15, 0, 15];
            ctx.save();
            cols.forEach((dx, i) => {
              const x = riser.cx + dx;
              ctx.strokeStyle = "rgba(255,236,190," + a * 0.9 + ")";
              ctx.lineWidth = 2.2;
              ctx.lineCap = "round";
              ctx.setLineDash([4, 6]);
              ctx.lineDashOffset = -(ambient * 26 + i * 4);
              ctx.beginPath();
              ctx.moveTo(x, top);
              ctx.lineTo(x, bottom - 4);
              ctx.stroke();
              ctx.setLineDash([]);
              arrowHead(ctx, x, bottom, Math.PI / 2, 5, "rgba(255,236,190," + a + ")", 1);
            });
            ctx.restore();
          }
        }

        // 冒口内的缩孔（B、C）
        if (sc.hasRiser) {
          const grow = clamp((tt - sched.riserEnd * 0.58) / (sched.riserEnd * 0.42), 0, 1);
          if (grow > 0.02) {
            const depth = riser.h * (scheme === "chill" ? 0.36 : 0.5) * grow;
            const topW = riser.w * (scheme === "chill" ? 0.34 : 0.46);
            const y0 = riser.y + 5;
            ctx.save();
            ctx.beginPath();
            ctx.moveTo(riser.cx - topW / 2, y0);
            ctx.quadraticCurveTo(riser.cx - topW * 0.46, y0 + depth * 0.5, riser.cx - topW * 0.06, y0 + depth);
            ctx.quadraticCurveTo(riser.cx, y0 + depth + 3.5, riser.cx + topW * 0.06, y0 + depth);
            ctx.quadraticCurveTo(riser.cx + topW * 0.46, y0 + depth * 0.5, riser.cx + topW / 2, y0);
            ctx.closePath();
            const pg = ctx.createLinearGradient(0, y0, 0, y0 + depth);
            pg.addColorStop(0, "#050d0b");
            pg.addColorStop(0.7, "#0d1b16");
            pg.addColorStop(1, "#3a2218");
            ctx.fillStyle = pg;
            ctx.fill();
            ctx.strokeStyle = "rgba(255,150,105,0.45)";
            ctx.lineWidth = 1.2;
            ctx.stroke();
            ctx.restore();
          }
        }

        // 缩松颗粒
        const spots =
          scheme === "none"
            ? SPOTS_NONE
            : scheme === "riser"
              ? SPOTS_RISER
              : [];
        let spotStart = scheme === "none" ? sched.bossEnd * 0.68 : scheme === "riser" ? sched.bossEnd * 0.86 : 1e9;
        if (spots.length && tt > spotStart) {
          const pg = clamp((tt - spotStart) / (sched.bossEnd * 0.22), 0, 1);
          spots.forEach((sp, i) => {
            if (i / spots.length > pg) return;
            const sx = boss.cx + sp.u * boss.w * 0.3;
            const sy = cy + sp.v * boss.half * 0.55;
            const rr = (G.narrow ? 1.5 : 2.1) * sp.r + 0.6;
            ctx.save();
            ctx.fillStyle = "#09130f";
            ctx.beginPath();
            ctx.ellipse(sx, sy, rr, rr * 0.82, sp.u * 2, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = "rgba(255,150,112,0.42)";
            ctx.lineWidth = 0.7;
            ctx.stroke();
            ctx.restore();
          });
        }

        // 热节中心的集中缩孔（无冒口）
        if (scheme === "none") {
          const grow = clamp((tt - sched.bossEnd * 0.52) / (sched.bossEnd * 0.48), 0, 1);
          if (grow > 0.02) {
            const rx = Math.min(boss.w * 0.3, 15 + 0.32 * bMM) * (0.25 + 0.75 * grow);
            const ry = Math.min(boss.half * 0.72, 20 + 0.34 * bMM) * (0.25 + 0.75 * grow);
            ctx.save();
            ctx.beginPath();
            const cx0 = boss.cx;
            const cy0 = cy + boss.half * 0.08;
            for (let i = 0; i <= 18; i++) {
              const a = (i / 18) * Math.PI * 2;
              const wob = 1 + 0.13 * Math.sin(a * 3 + 0.7) + 0.07 * Math.sin(a * 5 + ambient * 0.6);
              const x = cx0 + Math.cos(a) * rx * wob;
              const y = cy0 + Math.sin(a) * ry * wob;
              if (i === 0) ctx.moveTo(x, y);
              else ctx.lineTo(x, y);
            }
            ctx.closePath();
            const g = ctx.createRadialGradient(cx0, cy0, 1, cx0, cy0, Math.max(rx, ry));
            g.addColorStop(0, "#040a08");
            g.addColorStop(0.75, "#0c1813");
            g.addColorStop(1, "#3a1e15");
            ctx.fillStyle = g;
            ctx.fill();
            ctx.strokeStyle = "rgba(255,150,105,0.5)";
            ctx.lineWidth = 1.4;
            ctx.stroke();
            ctx.restore();
          }
        }

        // 进度条
        const bar = G.bar;
        const frac = clamp(tt / sched.cycleEnd, 0, 1);
        ctx.save();
        draw.roundRect(ctx, bar.x, bar.y, bar.w, bar.h, bar.h / 2);
        ctx.fillStyle = "rgba(244,236,217,0.11)";
        ctx.fill();
        if (frac > 0.002) {
          draw.roundRect(ctx, bar.x, bar.y, Math.max(bar.h, bar.w * frac), bar.h, bar.h / 2);
          const bg = ctx.createLinearGradient(bar.x, 0, bar.x + bar.w, 0);
          bg.addColorStop(0, "#ffb347");
          bg.addColorStop(0.6, "#ff7a45");
          bg.addColorStop(1, "#ffd166");
          ctx.fillStyle = bg;
          ctx.fill();
        }
        // 阶段刻度
        [sched.plateEnd, sched.bossEnd, sched.riserEnd].forEach((te) => {
          if (te >= sched.cycleEnd) return;
          const x = bar.x + (te / sched.cycleEnd) * bar.w;
          ctx.strokeStyle = "rgba(9,20,16,0.85)";
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(x, bar.y - 1);
          ctx.lineTo(x, bar.y + bar.h + 1);
          ctx.stroke();
        });
        // 已完成刻度提示
        ctx.restore();
      }

      function drawAnnots(ctx, G, st) {
        const { sc, sched, tt } = st;
        const P = (x, y) => [G.ox + x * G.s, G.oy + y * G.s];
        const leader = (x1, y1, x2, y2) => {
          const a = P(x1, y1);
          const b = P(x2, y2);
          strokeLine(ctx, [a, b], "rgba(244,236,217,0.32)", 1, 0.9);
        };
        const cy = G.cy;
        const boss = G.boss;
        const riser = G.riser;
        const L = G.labels;

        let p = P(L.sand[0], L.sand[1]);
        tag(ctx, "砂型（剖面）", p[0], p[1], { align: "left", color: "rgba(236,214,170,0.82)", bg: null, border: null, font: FONT_S });
        p = P(L.pour[0], L.pour[1]);
        tag(ctx, "浇注系统", p[0], p[1], { align: "left", color: "rgba(236,214,170,0.72)", bg: null, border: null, font: FONT_S });

        // 薄壁
        p = P(L.thin[0], L.thin[1]);
        tag(ctx, "薄壁 t = 12 mm", p[0], p[1], { color: "#dfe8e4", font: FONT_S });
        leader(L.thin[0], L.thin[1] + 10, L.thin[0], cy - G.plate.half - 2);

        // 热节
        p = P(L.hot[0], L.hot[1]);
        tag(ctx, G.narrow ? "热节" : "厚壁热节", p[0], p[1], { color: "#ffd08f", font: FONT_S });
        leader(L.hot[0] - (G.narrow ? 12 : 26), L.hot[1] + 6, boss.x + boss.w - (G.narrow ? 4 : 8), cy - boss.half * 0.42);

        // 冒口 / 无冒口提示
        if (sc.hasRiser) {
          p = P(riser.cx, riser.y - (G.narrow ? 11 : 14));
          tag(ctx, "冒口", p[0], p[1], { color: "#ffd08f", font: FONT_B });
        } else {
          p = P(riser.cx, riser.y - (G.narrow ? 11 : 14));
          tag(ctx, "此方案无冒口", p[0], p[1], { color: "rgba(244,236,217,0.55)", font: FONT_S });
        }

        // 冷铁
        if (sc.hasChill) {
          p = P(L.chill[0], L.chill[1]);
          tag(ctx, G.narrow ? "冷铁（加快冷却）" : "冷铁 · 加快局部冷却", p[0], p[1], { color: "#bfe8f5", font: FONT_S });
        }

        // 冒口补缩 / 冒口内缩孔 说明
        if (sc.hasRiser) {
          const feedEnd = sched.riserEnd * 0.97;
          const pipeGrow = clamp((tt - sched.riserEnd * 0.58) / (sched.riserEnd * 0.42), 0, 1);
          const rp = P(L.riserNote[0], L.riserNote[1]);
          if (tt > 0.55 && tt < feedEnd && pipeGrow < 0.25) {
            tag(ctx, "冒口补缩中", rp[0], rp[1], { align: L.riserNote[2], color: "#ffd08f", font: FONT_S });
          } else if (pipeGrow >= 0.25) {
            tag(ctx, "缩孔在冒口内", rp[0], rp[1], { align: L.riserNote[2], color: "#ffb18e", font: FONT_S });
          }
        }

        // 热节内的缩孔标注（无冒口）
        if (scheme === "none") {
          const grow = clamp((tt - sched.bossEnd * 0.52) / (sched.bossEnd * 0.48), 0, 1);
          if (grow > 0.15) {
            const cp = P(L.cavity[0], L.cavity[1]);
            tag(ctx, "缩孔", cp[0], cp[1], { color: "#ffb18e", font: FONT_B, alpha: clamp(grow * 1.4, 0, 1) });
            leader(L.cavity[0], L.cavity[1] + 8, boss.cx + boss.w * 0.06, cy - boss.half * 0.2);
          }
        }

        // 质量判定标注
        let vText = "";
        let vColor = "#ffb18e";
        let vAlpha = 0;
        if (scheme === "none") {
          if (tt > sched.bossEnd * 0.68) {
            vText = "缩松";
            vColor = "#ffb18e";
            vAlpha = 1;
          }
        } else if (t > (scheme === "riser" ? sched.bossEnd * 0.86 : 1e9)) {
          vText = "少量缩松";
          vColor = "#ffd08f";
          vAlpha = 1;
        } else if (scheme === "chill" && tt > sched.riserEnd * 0.9) {
          vText = "铸件致密";
          vColor = "#9fe6c8";
          vAlpha = 1;
        }
        if (vText) {
          const vp = P(L.verdict[0], L.verdict[1]);
          tag(ctx, vText, vp[0], vp[1], { color: vColor, font: FONT, alpha: vAlpha });
          if (!G.narrow) {
            leader(L.verdict[0] - (scheme === "none" ? 26 : 22), L.verdict[1] - 4, boss.cx + boss.w * 0.3, cy + Math.min(14, boss.half * 0.36));
          }
        }

        // 时间 / 进度文字
        const tp = P(L.progressTime[0], L.progressTime[1]);
        tag(ctx, "模拟时间 t = " + st.tt.toFixed(1) + " s", tp[0], tp[1], {
          align: "left",
          color: "rgba(244,236,217,0.62)",
          bg: null,
          border: null,
          font: FONT_S,
        });
        // 阶段文字（右下）
        let stageTxt = "薄壁先凝固";
        if (tt >= sched.plateEnd && tt < sched.bossEnd) stageTxt = "厚壁热节凝固";
        else if (tt >= sched.bossEnd && sc.hasRiser && tt < sched.riserEnd) stageTxt = "冒口最后凝固";
        else if (tt >= (sc.hasRiser ? sched.riserEnd : sched.bossEnd)) stageTxt = "凝固完成";
        const sp = P(G.bar.x + G.bar.w, G.bar.y - 10);
        tag(ctx, stageTxt, sp[0], sp[1], { align: "right", color: "rgba(244,236,217,0.55)", bg: null, border: null, font: FONT_S });
      }

      function renderAll() {
        if (!alive) return;
        const w = c.w;
        const h = c.h;
        if (!w || !h) return;
        const ctx = c.ctx;
        const st = state();
        const G = makeScene(w, h, bMM);
        c.begin();
        ctx.save();
        ctx.translate(G.ox, G.oy);
        ctx.scale(G.s, G.s);
        drawScene(ctx, G, st);
        ctx.restore();
        drawAnnots(ctx, G, st);
        updateReadouts(st);
        const key = scheme + "|" + bMM + "|" + Math.round(st.tt * 10);
        if (key !== lastLabelKey) {
          lastLabelKey = key;
          captionEl.innerHTML = "<strong>当前状态：</strong>" + narration(st);
        }
      }

      function frame(ts) {
        if (!alive) return;
        raf = requestAnimationFrame(frame);
        if (!lastTs) lastTs = ts;
        let dt = (ts - lastTs) / 1000;
        lastTs = ts;
        if (dt > 0.06) dt = 0.06;
        if (dt < 0) dt = 0;
        if (playback.state.playing) {
          const sdt = dt * playback.state.speed;
          ambient += sdt;
          t += sdt;
          const sched = scheduleOf(bMM, scheme);
          if (t >= sched.cycleEnd) t = 0;
          renderAll();
        }
      }
      raf = requestAnimationFrame(frame);

      c.onResize = () => {
        if (alive) renderAll();
      };
      renderAll();

      return {
        destroy() {
          alive = false;
          cancelAnimationFrame(raf);
          try {
            c.destroy();
          } catch (e) {
            /* 忽略清理异常 */
          }
        },
      };
    },
  });
})();
