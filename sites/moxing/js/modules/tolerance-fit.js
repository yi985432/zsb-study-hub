/*!
 * 极限与配合 · 公差带模拟器
 * 教材《机械工程基础》（第 5 版）第 4 章 §4-2、§4-3。
 * 偏差与公差单位 μm，公称尺寸与极限尺寸单位 mm。
 */
(function () {
  "use strict";
  const Lab = window.Lab;
  const { util, draw } = Lab;

  const FONT = '"Segoe UI", "Microsoft YaHei", "PingFang SC", sans-serif';
  const MONO = '"Cascadia Mono", "Consolas", "SFMono-Regular", monospace';

  /* 标准公差数值 IT（GB/T 1800.1，单位 μm）。30 属于 >18~30 尺寸段；40、50 属于 >30~50 尺寸段。 */
  const IT = {
    30: { 5: 9, 6: 13, 7: 21, 8: 33, 9: 52, 10: 84, 11: 130 },
    40: { 5: 11, 6: 16, 7: 25, 8: 39, 9: 62, 10: 100, 11: 160 },
    50: { 5: 11, 6: 16, 7: 25, 8: 39, 9: 62, 10: 100, 11: 160 },
  };
  /* 轴的基本偏差（单位 μm）：f、g 为上偏差 es；k、m、n、p、s 为下偏差 ei。 */
  const SHAFT_FUND = {
    30: { f: -20, g: -7, k: 2, m: 8, n: 15, p: 22, s: 35 },
    40: { f: -25, g: -9, k: 2, m: 9, n: 17, p: 26, s: 43 },
    50: { f: -25, g: -9, k: 2, m: 9, n: 17, p: 26, s: 43 },
  };
  /* 孔的基本偏差（单位 μm）：F、G 为下偏差 EI，数值等于同名轴基本偏差的绝对值。 */
  const HOLE_FUND = {
    30: { F: 20, G: 7 },
    40: { F: 25, G: 9 },
    50: { F: 25, G: 9 },
  };
  const SIZES = ["30", "40", "50"];
  const HOLE_CODES = ["H6", "H7", "H8", "H9", "H10", "H11", "G7", "F8"];
  const SHAFT_CODES = ["h5", "h6", "h7", "h8", "h9", "h10", "h11", "g6", "f7", "k6", "m6", "n6", "p6", "s6"];
  const PRESETS = [
    ["H7", "h6"],
    ["H7", "g6"],
    ["H7", "k6"],
    ["H7", "p6"],
    ["H7", "s6"],
    ["G7", "h6"],
    ["F8", "h7"],
  ];
  const DEV_LIMIT = 300;
  const R_LIST = [20, 30, 40, 50, 60, 80, 100, 120, 160, 200, 240, 300, 400, 500, 600];

  const HOLE_COLOR = "#ff8a5c";
  const SHAFT_COLOR = "#6bc7e8";
  const MINT = "#5dd6b0";
  const PINK = "#ff8a8a";
  const AMBER = "#f2b84b";
  const CREAM = "#f4ecd9";

  const FIT_META = {
    clearance: { name: "间隙配合", color: MINT, tone: "good" },
    transition: { name: "过渡配合", color: AMBER, tone: "warn" },
    interference: { name: "过盈配合", color: PINK, tone: "accent" },
  };

  function itValue(size, grade) {
    const row = IT[size];
    return row && row[grade] != null ? row[grade] : 0;
  }

  function calcHole(code, size) {
    const grade = Number(code.slice(1));
    const it = itValue(size, grade);
    const letter = code[0];
    if (letter === "H") return { upper: it, lower: 0 };
    const EI = HOLE_FUND[size][letter] || 0;
    return { upper: EI + it, lower: EI };
  }

  function calcShaft(code, size) {
    const grade = Number(code.slice(1));
    const it = itValue(size, grade);
    const letter = code[0];
    if (letter === "h") return { upper: 0, lower: -it };
    const fund = (SHAFT_FUND[size] && SHAFT_FUND[size][letter]) || 0;
    if (letter === "f" || letter === "g") return { upper: fund, lower: fund - it };
    return { upper: fund + it, lower: fund };
  }

  function niceStep(x) {
    const p = Math.pow(10, Math.floor(Math.log10(Math.max(1e-9, x))));
    const c = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10];
    const r = x / p;
    for (let i = 0; i < c.length; i++) if (r <= c[i] + 1e-9) return c[i] * p;
    return 10 * p;
  }

  function niceCeil(x, min) {
    const v = Math.max(min || 20, x);
    for (let i = 0; i < R_LIST.length; i++) if (R_LIST[i] >= v - 1e-9) return R_LIST[i];
    return R_LIST[R_LIST.length - 1];
  }

  const sd = (v) => util.signed(v, 0);
  const absVal = (v) => Math.round(Math.abs(v));
  const sizeMm = (size, dev) => util.fmt(size + dev / 1000, 3);

  const QUIZ_ITEMS = [
    { key: "hole", label: "孔的公差带", detail: "孔的公差带夹在 ES 与 EI 之间，图中用暖色表示。" },
    { key: "shaft", label: "轴的公差带", detail: "轴的公差带夹在 es 与 ei 之间，图中用冷色斜线表示。" },
    { key: "zero", label: "零线", detail: "零线代表公称尺寸；零线上方为正偏差，下方为负偏差。" },
    { key: "holeES", label: "孔的上极限偏差 ES", detail: "ES = Dmax − D，是孔公差带上边界对应的偏差。" },
    { key: "holeEI", label: "孔的下极限偏差 EI", detail: "EI = Dmin − D，是孔公差带下边界对应的偏差。" },
    { key: "shaftES", label: "轴的上极限偏差 es", detail: "es = dmax − d，是轴公差带上边界对应的偏差。" },
    { key: "shaftEI", label: "轴的下极限偏差 ei", detail: "ei = dmin − d，是轴公差带下边界对应的偏差。" },
    { key: "upperGap", label: "ES − ei：最大间隙或最小过盈", detail: "ES − ei = Dmax − dmin。间隙配合、过渡配合中结果为正，是最大间隙；过盈配合中为负或零，是最小过盈（取绝对值）。" },
    { key: "lowerGap", label: "EI − es：最小间隙或最大过盈", detail: "EI − es = Dmin − dmax。间隙配合中为正或零，是最小间隙；过盈配合、过渡配合中为负，是最大过盈（取绝对值）。" },
  ];

  function text(ctx, s, x, y, opts) {
    const o = opts || {};
    ctx.save();
    ctx.font = o.font || ("600 11px " + FONT);
    ctx.fillStyle = o.color || CREAM;
    ctx.textAlign = o.align || "left";
    ctx.textBaseline = o.baseline || "middle";
    if (o.alpha != null) ctx.globalAlpha = o.alpha;
    ctx.fillText(String(s), x, y);
    ctx.restore();
  }

  function chip(ctx, s, x, y, opts) {
    const o = opts || {};
    return draw.label(ctx, s, x, y, {
      color: o.color || CREAM,
      bg: o.bg || "rgba(9,22,18,0.82)",
      border: o.border || null,
      font: o.font || ("600 11px " + FONT),
      align: o.align || "center",
      padX: o.padX == null ? 6 : o.padX,
      padY: o.padY == null ? 3 : o.padY,
      radius: o.radius == null ? 6 : o.radius,
    });
  }

  function drawParts(ctx, x, y, parts, font) {
    ctx.save();
    ctx.font = font;
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    let cx = x;
    parts.forEach((part) => {
      ctx.fillStyle = part[1];
      ctx.fillText(part[0], cx, y);
      cx += ctx.measureText(part[0]).width;
    });
    ctx.restore();
  }

  function paintBand(ctx, b, isHole, alpha, glow, compact) {
    const w = Math.max(1, b.x1 - b.x0);
    const h = Math.max(1, b.yBot - b.yTop);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = isHole ? "rgba(255,122,69,0.22)" : "rgba(107,199,232,0.16)";
    ctx.fillRect(b.x0, b.yTop, w, h);
    if (!isHole) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(b.x0, b.yTop, w, h);
      ctx.clip();
      ctx.strokeStyle = "rgba(107,199,232,0.34)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      const step = compact ? 8 : 10;
      for (let x = b.x0 - h; x < b.x1 + h; x += step) {
        ctx.moveTo(x, b.yBot);
        ctx.lineTo(x + h, b.yTop);
      }
      ctx.stroke();
      ctx.restore();
    }
    if (glow) {
      ctx.shadowColor = isHole ? HOLE_COLOR : SHAFT_COLOR;
      ctx.shadowBlur = 22;
    }
    ctx.strokeStyle = isHole ? HOLE_COLOR : SHAFT_COLOR;
    ctx.lineWidth = glow ? 2.8 : 2.1;
    ctx.strokeRect(b.x0, b.yTop, w, h);
    ctx.restore();
  }

  function paintKnob(ctx, x, y, color, r) {
    draw.circle(ctx, x, y, r, { fill: "#0b1714", color: color, width: 2.2 });
    draw.circle(ctx, x, y, Math.max(1.3, r * 0.28), { fill: color, stroke: false });
  }

  function paintRail(ctx, x, y1, y2, color, alpha, glow, label, opts) {
    const top = Math.min(y1, y2);
    const bot = Math.max(y1, y2);
    const compact = opts.compact;
    ctx.save();
    ctx.globalAlpha = alpha;
    if (glow) {
      ctx.shadowColor = color;
      ctx.shadowBlur = 18;
    }
    if (bot - top >= 12) {
      draw.arrow(ctx, x, bot, x, top, { color: color, width: glow ? 2.6 : 1.8, head: glow ? 9 : 7 });
      draw.arrow(ctx, x, top, x, bot, { color: color, width: glow ? 2.6 : 1.8, head: glow ? 9 : 7 });
    } else {
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineWidth = glow ? 2.4 : 1.8;
      ctx.beginPath();
      ctx.moveTo(x - 6, top);
      ctx.lineTo(x + 6, top);
      ctx.moveTo(x - 6, bot);
      ctx.lineTo(x + 6, bot);
      ctx.moveTo(x, top);
      ctx.lineTo(x, bot);
      ctx.stroke();
    }
    ctx.restore();
    if (label) {
      const fsPx = compact ? 9 : 10.5;
      ctx.save();
      ctx.font = "600 " + fsPx + "px " + FONT;
      const half = ctx.measureText(label).width / 2 + 3;
      let cy = (top + bot) / 2;
      if (half * 2 < opts.chartBot - opts.chartTop) {
        cy = util.clamp(cy, opts.chartTop + half, opts.chartBot - half);
      }
      ctx.globalAlpha = alpha;
      ctx.translate(x + (compact ? 10 : 13), cy);
      ctx.rotate(-Math.PI / 2);
      ctx.fillStyle = color;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(label, 0, 0);
      ctx.restore();
    }
  }

  Lab.register({
    id: "tolerance-fit",
    chapter: 4,
    priority: 3,
    title: "极限与配合：公差带模拟器",
    subtitle: "拖动孔、轴公差带，实时读出极限偏差、极限尺寸、间隙或过盈与配合类型。",
    type: "参数交互",
    stars: 5,
    page: "教材第 102–113 页",
    tags: ["公差带", "极限偏差", "配合类型", "基孔制/基轴制", "配合公差"],
    render(mount, Lab) {
      let destroyed = false;

      const root = document.createElement("div");
      root.className = "workbench wb-tolerance";
      root.innerHTML = [
        '<section class="stage-panel">',
        '  <div class="stage-topbar">',
        '    <div class="stage-heading">',
        '      <div class="stage-title">公差带图 · 孔与轴的配合</div>',
        '      <div class="stage-subtitle">拖动色带的上下边或带身，改变极限偏差与公差带位置</div>',
        "    </div>",
        '    <div class="stage-tools" data-tools></div>',
        "  </div>",
        '  <div class="canvas-wrap" data-stage></div>',
        '  <div class="stage-caption"><strong>读图：</strong>沿零线方向长度可任取，垂直零线方向的宽度代表公差值。拖动圆形手柄可单独改变上、下极限偏差，拖动带身可整体平移公差带；偏差单位 μm，尺寸单位 mm。<div class="tf-legend" data-legend></div></div>',
        "</section>",
        '<aside class="control-panel">',
        '  <div class="panel-heading"><strong>控制台</strong><span>LIVE</span></div>',
        '  <div class="control-scroll">',
        '    <section class="control-section"><h4 class="control-heading">公称尺寸</h4><div data-size></div></section>',
        '    <section class="control-section">',
        '      <h4 class="control-heading">公差带代号</h4>',
        '      <div class="tf-presets" data-presets></div>',
        '      <div class="tf-selects">',
        '        <label class="tf-select-field"><span>孔公差带（暖色）</span><select class="tf-select" data-hole-code aria-label="孔公差带代号"></select></label>',
        '        <label class="tf-select-field"><span>轴公差带（冷色）</span><select class="tf-select" data-shaft-code aria-label="轴公差带代号"></select></label>',
        "      </div>",
        '      <p class="tf-drag-note">代号对应标准公差与基本偏差；拖动后若不在选项中，代号显示为“自定义”。</p>',
        "    </section>",
        '    <section class="control-section">',
        '      <h4 class="control-heading">配合判定</h4>',
        '      <div class="readout-grid" data-readouts></div>',
        '      <p class="tf-system-note" data-system-note hidden></p>',
        '      <div class="tf-formulas" data-formulas></div>',
        "    </section>",
        '    <section class="control-section">',
        '      <h4 class="control-heading">公差带明细</h4>',
        '      <div class="tf-band-card is-hole">',
        '        <div class="tf-band-card-head"><i></i><strong data-hole-name>孔 H7</strong><span data-hole-tag>基准孔</span></div>',
        '        <div class="tf-band-grid">',
        '          <div><span>上极限偏差 ES</span><b data-hole-es>—</b></div>',
        '          <div><span>下极限偏差 EI</span><b data-hole-ei>—</b></div>',
        '          <div><span>上极限尺寸 D<sub>max</sub></span><b data-hole-dmax>—</b></div>',
        '          <div><span>下极限尺寸 D<sub>min</sub></span><b data-hole-dmin>—</b></div>',
        '          <div><span>孔公差 T<sub>h</sub></span><b data-hole-th>—</b></div>',
        '          <div><span>基本偏差</span><b data-hole-fund>—</b></div>',
        "        </div>",
        "      </div>",
        '      <div class="tf-band-card is-shaft">',
        '        <div class="tf-band-card-head"><i></i><strong data-shaft-name>轴 k6</strong><span data-shaft-tag>—</span></div>',
        '        <div class="tf-band-grid">',
        '          <div><span>上极限偏差 es</span><b data-shaft-es>—</b></div>',
        '          <div><span>下极限偏差 ei</span><b data-shaft-ei>—</b></div>',
        '          <div><span>上极限尺寸 d<sub>max</sub></span><b data-shaft-dmax>—</b></div>',
        '          <div><span>下极限尺寸 d<sub>min</sub></span><b data-shaft-dmin>—</b></div>',
        '          <div><span>轴公差 T<sub>s</sub></span><b data-shaft-ts>—</b></div>',
        '          <div><span>基本偏差</span><b data-shaft-fund>—</b></div>',
        "        </div>",
        "      </div>",
        "    </section>",
        '    <section class="control-section"><div class="callout" data-tip></div></section>',
        "  </div>",
        "</aside>",
      ].join("\n");
      mount.appendChild(root);

      const stageEl = root.querySelector("[data-stage]");
      const toolsEl = root.querySelector("[data-tools]");
      const legendHost = root.querySelector("[data-legend]");
      const sizeHost = root.querySelector("[data-size]");
      const presetHost = root.querySelector("[data-presets]");
      const readoutHost = root.querySelector("[data-readouts]");
      const formulaHost = root.querySelector("[data-formulas]");
      const systemNote = root.querySelector("[data-system-note]");
      const tipHost = root.querySelector("[data-tip]");
      const holeSel = root.querySelector("[data-hole-code]");
      const shaftSel = root.querySelector("[data-shaft-code]");
      const holeCard = root.querySelector(".tf-band-card.is-hole");
      const shaftCard = root.querySelector(".tf-band-card.is-shaft");

      const q = (sel) => root.querySelector(sel);
      const state = {
        size: 40,
        holeCode: "H7",
        shaftCode: "k6",
        hole: calcHole("H7", 40),
        shaft: calcShaft("k6", 40),
      };

      let quiz = null;
      let quizKey = null;
      let drag = null;
      let layout = null;

      /* 读数 */
      const rType = Lab.ui.readout(readoutHost, { label: "配合类型", value: "—" });
      const rSystem = Lab.ui.readout(readoutHost, { label: "配合制", value: "—" });
      const rGapA = Lab.ui.readout(readoutHost, { label: "最大间隙 Xmax", value: "—", unit: "μm" });
      const rGapB = Lab.ui.readout(readoutHost, { label: "最小间隙 Xmin", value: "—", unit: "μm" });
      const rTf = Lab.ui.readout(readoutHost, { label: "配合公差 Tf", value: "—", unit: "μm" });

      Lab.ui.legend(legendHost, [
        { label: "孔公差带", color: HOLE_COLOR },
        { label: "轴公差带", color: SHAFT_COLOR },
        { label: "零线", color: AMBER },
      ], { inline: true });

      /* 自测 */
      quiz = Lab.ui.selfTest({
        toolbar: toolsEl,
        stage: stageEl,
        title: "隐藏标注 · 自测",
        prompt: "高亮的是哪一项？",
        items: QUIZ_ITEMS,
        onStart() {
          quizKey = null;
          root.classList.add("is-quizzing");
        },
        onHighlight(item) {
          quizKey = item.key;
          redrawAfterLayout();
        },
        onClear() {
          quizKey = null;
          if (destroyed) return;
          root.classList.remove("is-quizzing");
          redrawAfterLayout();
        },
      });

      /* 控件 */
      const sizeSeg = Lab.ui.segmented(sizeHost, {
        label: "基本尺寸（mm）",
        options: [["Ø30", "30"], ["Ø40", "40"], ["Ø50", "50"]],
        value: "40",
        onChange(v) {
          setSize(Number(v));
        },
      });

      const presetSeg = Lab.ui.segmented(presetHost, {
        label: "常用配合（点击即切换）",
        options: PRESETS.map((p) => [p[0] + "/" + p[1], p[0] + "|" + p[1]]),
        value: "H7|k6",
        onChange(v) {
          const parts = String(v).split("|");
          if (parts.length === 2) setFit(parts[0], parts[1]);
        },
      });

      function fillSelect(sel) {
        sel.innerHTML = "";
        const custom = document.createElement("option");
        custom.value = "";
        custom.textContent = "自定义（拖动调整）";
        custom.disabled = true;
        sel.appendChild(custom);
        const list = sel === holeSel ? HOLE_CODES : SHAFT_CODES;
        list.forEach((code) => {
          const o = document.createElement("option");
          o.value = code;
          o.textContent = code;
          sel.appendChild(o);
        });
      }
      fillSelect(holeSel);
      fillSelect(shaftSel);

      holeSel.addEventListener("change", () => {
        const code = holeSel.value;
        if (!code) return;
        state.holeCode = code;
        state.hole = calcHole(code, state.size);
        syncControls();
        update();
      });
      shaftSel.addEventListener("change", () => {
        const code = shaftSel.value;
        if (!code) return;
        state.shaftCode = code;
        state.shaft = calcShaft(code, state.size);
        syncControls();
        update();
      });

      function makeButton(label, onClick) {
        return Lab.ui.button(toolsEl, { label: label, className: "btn--ghost btn--sm", onClick: onClick });
      }
      makeButton("重置", function () {
        if (quiz && quiz.active) return;
        reset();
      });
      // 自测按钮由 selfTest 追加在 tools 中；把它移到“重置”之前，使工具区顺序为：自测、重置。
      if (quiz && quiz.button && quiz.button.parentNode === toolsEl) {
        toolsEl.insertBefore(quiz.button, toolsEl.firstChild);
      }

      function setFit(holeCode, shaftCode) {
        state.holeCode = holeCode;
        state.shaftCode = shaftCode;
        state.hole = calcHole(holeCode, state.size);
        state.shaft = calcShaft(shaftCode, state.size);
        syncControls();
        update();
      }

      function setSize(size) {
        state.size = size;
        if (state.holeCode) state.hole = calcHole(state.holeCode, size);
        if (state.shaftCode) state.shaft = calcShaft(state.shaftCode, size);
        matchCodes();
        syncControls();
        update();
      }

      function reset() {
        state.size = 40;
        state.holeCode = "H7";
        state.shaftCode = "k6";
        state.hole = calcHole("H7", 40);
        state.shaft = calcShaft("k6", 40);
        sizeSeg.set("40");
        syncControls();
        update();
      }

      function matchHole(band) {
        for (let i = 0; i < HOLE_CODES.length; i++) {
          const v = calcHole(HOLE_CODES[i], state.size);
          if (v.upper === band.upper && v.lower === band.lower) return HOLE_CODES[i];
        }
        return null;
      }
      function matchShaft(band) {
        for (let i = 0; i < SHAFT_CODES.length; i++) {
          const v = calcShaft(SHAFT_CODES[i], state.size);
          if (v.upper === band.upper && v.lower === band.lower) return SHAFT_CODES[i];
        }
        return null;
      }
      function matchCodes() {
        const hc = matchHole(state.hole);
        const sc = matchShaft(state.shaft);
        // 只在公差带确实符合某个标准代号时更新；标准代号在尺寸变化后仍保持原代号。
        if (hc) state.holeCode = hc;
        if (sc) state.shaftCode = sc;
      }

      function syncControls() {
        holeSel.value = state.holeCode || "";
        shaftSel.value = state.shaftCode || "";
        const key = state.holeCode && state.shaftCode ? state.holeCode + "|" + state.shaftCode : "";
        const hasPreset = PRESETS.some((p) => p[0] + "|" + p[1] === key);
        presetSeg.set(hasPreset ? key : "");
      }

      function analyze() {
        const ES = state.hole.upper;
        const EI = state.hole.lower;
        const es = state.shaft.upper;
        const ei = state.shaft.lower;
        const Th = ES - EI;
        const Ts = es - ei;
        const gapMax = ES - ei; // 代数最大间隙；<0 时为最小过盈
        const gapMin = EI - es; // 代数最小间隙；<0 时为最大过盈
        let type;
        if (gapMin >= 0) type = "clearance";
        else if (gapMax <= 0) type = "interference";
        else type = "transition";
        const Tf = Th + Ts; // 恒等于 gapMax - gapMin
        // 配合制：H/h 组合（如 H7/h6）同时具有基准孔（EI = 0）与基准轴（es = 0）特征，应同时说明两种理解。
        let system;
        let systemKind;
        if (EI === 0 && es === 0) {
          system = "基孔制/基轴制";
          systemKind = "both";
        } else if (EI === 0) {
          system = "基孔制";
          systemKind = "hole";
        } else if (es === 0) {
          system = "基轴制";
          systemKind = "shaft";
        } else {
          system = "混合";
          systemKind = "mixed";
        }
        return { ES: ES, EI: EI, es: es, ei: ei, Th: Th, Ts: Ts, gapMax: gapMax, gapMin: gapMin, type: type, Tf: Tf, system: system, systemKind: systemKind };
      }

      function fundInfo(band, upSym, lowSym) {
        if (band.lower >= 0) return lowSym + " " + sd(band.lower) + " μm";
        if (band.upper <= 0) return upSym + " " + sd(band.upper) + " μm";
        const closer = Math.abs(band.lower) <= Math.abs(band.upper) ? band.lower : band.upper;
        return "近零偏差 " + sd(closer) + " μm";
      }

      function par(v) {
        return v < 0 ? "(" + sd(v) + ")" : sd(v);
      }

      // 过盈值取绝对值后带负号书写；恰好为 0 时写作 0，避免出现“−0”。
      function negAbs(v) {
        return v === 0 ? "0" : "−" + absVal(v);
      }

      function updatePanel(a) {
        const meta = FIT_META[a.type];
        const holeName = state.holeCode || "自定义";
        const shaftName = state.shaftCode || "自定义";

        rType.set(meta.name, meta.tone);
        rSystem.set(a.system, a.systemKind === "mixed" ? "accent" : "blue");

        // 配合制说明：H7/h6 一类配合同时具有基准孔、基准轴特征
        if (systemNote) {
          if (a.systemKind === "both") {
            systemNote.hidden = false;
            systemNote.innerHTML = "<strong>配合制说明：</strong>当前孔、轴公差带同时具有基准孔（EI = 0）与基准轴（es = 0）特征，可按基孔制或基轴制理解。";
          } else {
            systemNote.hidden = true;
            systemNote.textContent = "";
          }
        }

        const setLabel = (r, label) => {
          const el = r.root.querySelector(".readout-label");
          if (el) el.textContent = label;
        };
        if (a.type === "clearance") {
          setLabel(rGapA, "最大间隙 Xmax");
          setLabel(rGapB, "最小间隙 Xmin");
          rGapA.set(String(a.gapMax));
          rGapB.set(String(a.gapMin));
        } else if (a.type === "interference") {
          setLabel(rGapA, "最大过盈 Ymax");
          setLabel(rGapB, "最小过盈 Ymin");
          rGapA.set(String(absVal(a.gapMin)));
          rGapB.set(String(absVal(a.gapMax)));
        } else {
          setLabel(rGapA, "最大间隙 Xmax");
          setLabel(rGapB, "最大过盈 Ymax");
          rGapA.set(String(a.gapMax));
          rGapB.set(String(absVal(a.gapMin)));
        }
        rTf.set(String(a.Tf));

        // 公差带卡片
        holeCard.querySelector("[data-hole-name]").textContent = "孔 " + holeName;
        holeCard.querySelector("[data-hole-tag]").textContent = a.EI === 0 ? "基准孔" : "";
        holeCard.querySelector("[data-hole-es]").textContent = sd(a.ES) + " μm";
        holeCard.querySelector("[data-hole-ei]").textContent = sd(a.EI) + " μm";
        holeCard.querySelector("[data-hole-dmax]").textContent = sizeMm(state.size, a.ES) + " mm";
        holeCard.querySelector("[data-hole-dmin]").textContent = sizeMm(state.size, a.EI) + " mm";
        holeCard.querySelector("[data-hole-th]").textContent = a.Th + " μm";
        holeCard.querySelector("[data-hole-fund]").textContent = fundInfo(state.hole, "ES", "EI");

        shaftCard.querySelector("[data-shaft-name]").textContent = "轴 " + shaftName;
        shaftCard.querySelector("[data-shaft-tag]").textContent = a.es === 0 ? "基准轴" : "";
        shaftCard.querySelector("[data-shaft-es]").textContent = sd(a.es) + " μm";
        shaftCard.querySelector("[data-shaft-ei]").textContent = sd(a.ei) + " μm";
        shaftCard.querySelector("[data-shaft-dmax]").textContent = sizeMm(state.size, a.es) + " mm";
        shaftCard.querySelector("[data-shaft-dmin]").textContent = sizeMm(state.size, a.ei) + " mm";
        shaftCard.querySelector("[data-shaft-ts]").textContent = a.Ts + " μm";
        shaftCard.querySelector("[data-shaft-fund]").textContent = fundInfo(state.shaft, "es", "ei");

        // 公式
        const rows = [];
        if (a.type === "clearance") {
          rows.push("X<sub>max</sub> = ES − ei = " + sd(a.ES) + " − " + par(a.ei) + " = <em>" + a.gapMax + " μm</em>");
          rows.push("X<sub>min</sub> = EI − es = " + sd(a.EI) + " − " + par(a.es) + " = <em>" + a.gapMin + " μm</em>");
        } else if (a.type === "interference") {
          rows.push("Y<sub>max</sub> = EI − es = " + sd(a.EI) + " − " + par(a.es) + " = <em>" + negAbs(a.gapMin) + " μm</em>");
          rows.push("Y<sub>min</sub> = ES − ei = " + sd(a.ES) + " − " + par(a.ei) + " = <em>" + negAbs(a.gapMax) + " μm</em>");
        } else {
          rows.push("X<sub>max</sub> = ES − ei = " + sd(a.ES) + " − " + par(a.ei) + " = <em>" + a.gapMax + " μm</em>");
          rows.push("Y<sub>max</sub> = EI − es = " + sd(a.EI) + " − " + par(a.es) + " = <em>" + negAbs(a.gapMin) + " μm</em>");
        }
        rows.push("T<sub>f</sub> = T<sub>h</sub> + T<sub>s</sub> = " + a.Th + " + " + a.Ts + " = <em>" + a.Tf + " μm</em>");
        formulaHost.innerHTML = rows.map((r) => '<div class="formula-row">' + r + "</div>").join("");

        // 观察提示
        let tip;
        if (a.type === "clearance") {
          tip = "<strong>观察：</strong>孔的公差带整体在轴的公差带之上，最小间隙为 " + a.gapMin + " μm" + (a.gapMin === 0 ? "（等于 0 仍属间隙配合）" : "") + "。";
        } else if (a.type === "interference") {
          tip = "<strong>观察：</strong>孔的公差带整体在轴的公差带之下，最小过盈为 " + absVal(a.gapMax) + " μm" + (a.gapMax === 0 ? "（等于 0 仍属过盈配合）" : "") + "。";
        } else {
          tip = "<strong>观察：</strong>两公差带相互交叠：可能出现间隙（最大 " + a.gapMax + " μm），也可能出现过盈（最大 " + absVal(a.gapMin) + " μm）。";
        }
        if (a.systemKind === "both") tip += " 孔的下极限偏差 EI = 0，为基准孔；轴的上极限偏差 es = 0，为基准轴。该配合兼有基准孔、基准轴特征，可按基孔制或基轴制理解。";
        else if (a.systemKind === "hole") tip += " 孔的下极限偏差 EI = 0，为基准孔，属基孔制。";
        else if (a.systemKind === "shaft") tip += " 轴的上极限偏差 es = 0，为基准轴，属基轴制。";
        else tip += " 孔、轴都不是基准件（EI ≠ 0 且 es ≠ 0），属混合配合。";
        tipHost.innerHTML = tip;
      }

      /* ───────────── 画布 ───────────── */
      const c = Lab.mountCanvas(stageEl, { label: "极限与配合公差带图，可拖动孔与轴公差带的上下边" });
      const canvas = c.canvas;
      canvas.style.touchAction = "none";

      function quizRegion() {
        if (destroyed) return { x: 0, y: 0, w: c.w, h: c.h };
        const cr = canvas.getBoundingClientRect();
        const pr = quiz.panel.getBoundingClientRect();
        const sx = c.w / Math.max(1, cr.width);
        const sy = c.h / Math.max(1, cr.height);
        if (window.innerWidth > 720) {
          const w = (pr.left - cr.left) * sx - 8;
          return { x: 0, y: 0, w: util.clamp(w, 200, c.w), h: c.h };
        }
        const top = (pr.bottom - cr.top) * sy + 8;
        return { x: 0, y: util.clamp(top, 0, c.h - 100), w: c.w, h: Math.max(100, c.h - Math.max(0, top)) };
      }

      function redrawAfterLayout() {
        if (destroyed) return;
        c.resize();
      }

      function paintScene() {
        if (destroyed) return;
        const ctx = c.ctx;
        c.begin();
        if (!c.w || !c.h) return;
        const qk = quizKey;
        const view = qk ? quizRegion() : { x: 0, y: 0, w: c.w, h: c.h };
        const vx = view.x, vy = view.y, vw = view.w, vh = view.h;
        if (vw < 80 || vh < 80) return;

        const compact = vw < 560 || vh < 380;
        const padX = compact ? 12 : 18;
        const left = vx + (compact ? 44 : 62);
        const right = vx + vw - padX;
        const topPad = qk ? (compact ? 16 : 22) : (compact ? 38 : 50);
        const chartTop = vy + topPad;
        const chartBot = vy + vh - (compact ? 14 : 22);
        const chartH = Math.max(40, chartBot - chartTop);
        const zeroY = chartTop + chartH / 2;
        const Wc = Math.max(80, right - left);

        const hl = state.hole;
        const sl = state.shaft;
        const maxAbs = Math.max(Math.abs(hl.upper), Math.abs(hl.lower), Math.abs(sl.upper), Math.abs(sl.lower));
        const R = drag ? drag.R : niceCeil(maxAbs * 1.35, 20);
        const scale = chartH / (2 * R);
        const yOf = function (dev) { return zeroY - dev * scale; };

        const holeX0 = left + Wc * 0.14;
        const holeX1 = left + Wc * 0.42;
        const shaftX0 = left + Wc * 0.26;
        const shaftX1 = left + Wc * 0.54;
        const railAX = left + Wc * 0.72;
        const railBX = left + Wc * 0.85;

        const geo = {
          hole: { x0: holeX0, x1: holeX1, yTop: yOf(hl.upper), yBot: yOf(hl.lower) },
          shaft: { x0: shaftX0, x1: shaftX1, yTop: yOf(sl.upper), yBot: yOf(sl.lower) },
        };
        geo.hole.handleX = holeX1 - 10;
        geo.shaft.handleX = shaftX1 - 10;
        layout = { view: view, zeroY: zeroY, scale: scale, R: R, compact: compact, chartTop: chartTop, chartBot: chartBot, hole: geo.hole, shaft: geo.shaft };

        /* 坐标轴与刻度 */
        ctx.save();
        ctx.strokeStyle = "rgba(244,236,217,0.26)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(left, chartTop);
        ctx.lineTo(left, chartBot);
        ctx.stroke();
        const step = niceStep(R / 2.5);
        ctx.strokeStyle = "rgba(244,236,217,0.3)";
        for (let d = Math.ceil(-R / step) * step; d <= R + 1e-6; d += step) {
          const y = yOf(d);
          ctx.beginPath();
          ctx.moveTo(left - 4, y);
          ctx.lineTo(left, y);
          ctx.stroke();
          text(ctx, sd(Math.round(d)), left - 8, y, {
            color: d === 0 ? AMBER : "rgba(244,236,217,0.5)",
            font: (compact ? 9 : 10) + "px " + MONO,
            align: "right",
          });
        }
        ctx.restore();
        if (!compact) {
          text(ctx, "偏差 / μm", left, chartTop - 12, { color: "rgba(244,236,217,0.42)", font: "9.5px " + FONT, align: "center" });
        }

        /* 投影细线 */
        if (!qk) {
          [hl.upper, hl.lower, sl.upper, sl.lower].forEach(function (d) {
            draw.dashed(ctx, left, yOf(d), railBX + 24, yOf(d), { color: "rgba(244,236,217,0.11)", width: 1, dash: [2, 5] });
          });
        }

        const holeAlpha = qk ? (qk === "hole" ? 1 : (qk === "holeES" || qk === "holeEI") ? 0.5 : 0.2) : 1;
        const shaftAlpha = qk ? (qk === "shaft" ? 1 : (qk === "shaftES" || qk === "shaftEI") ? 0.5 : 0.2) : 1;
        /* 零线 */
        ctx.save();
        if (qk === "zero") {
          ctx.shadowColor = AMBER;
          ctx.shadowBlur = 20;
        }
        ctx.globalAlpha = qk ? (qk === "zero" ? 1 : 0.4) : 1;
        ctx.strokeStyle = AMBER;
        ctx.lineWidth = qk === "zero" ? 3 : 1.5;
        ctx.beginPath();
        ctx.moveTo(left - 6, zeroY);
        ctx.lineTo(railBX + 24, zeroY);
        ctx.stroke();
        ctx.restore();
        if (!qk) {
          chip(ctx, "零线 Ø" + state.size, left + 8, zeroY - 11, {
            color: AMBER,
            bg: "rgba(9,22,18,0.72)",
            font: "600 " + (compact ? 9.5 : 10.5) + "px " + FONT,
            align: "left",
            padX: 5,
            padY: 2,
          });
        }

        /* 孔、轴公差带 */
        paintBand(ctx, geo.hole, true, holeAlpha, qk === "hole", compact);
        paintBand(ctx, geo.shaft, false, shaftAlpha, qk === "shaft", compact);

        /* 手柄 */
        if (!qk) {
          paintKnob(ctx, geo.hole.handleX, geo.hole.yTop, HOLE_COLOR, compact ? 5 : 6);
          paintKnob(ctx, geo.hole.handleX, geo.hole.yBot, HOLE_COLOR, compact ? 5 : 6);
          paintKnob(ctx, geo.shaft.handleX, geo.shaft.yTop, SHAFT_COLOR, compact ? 5 : 6);
          paintKnob(ctx, geo.shaft.handleX, geo.shaft.yBot, SHAFT_COLOR, compact ? 5 : 6);
        }

        /* 代号标签 */
        if (!qk) {
          chip(ctx, "孔 " + (state.holeCode || "自定义") + "  " + sd(hl.upper) + "/" + sd(hl.lower), holeX0 + 7, (geo.hole.yTop + geo.hole.yBot) / 2, {
            color: HOLE_COLOR,
            bg: "rgba(9,22,18,0.82)",
            border: "rgba(255,138,92,0.35)",
            font: "600 " + (compact ? 9.5 : 11.5) + "px " + FONT,
            align: "left",
            padX: compact ? 4 : 6,
            padY: 2,
          });
          chip(ctx, "轴 " + (state.shaftCode || "自定义") + "  " + sd(sl.upper) + "/" + sd(sl.lower), shaftX1 - 7, (geo.shaft.yTop + geo.shaft.yBot) / 2, {
            color: SHAFT_COLOR,
            bg: "rgba(9,22,18,0.82)",
            border: "rgba(107,199,232,0.35)",
            font: "600 " + (compact ? 9.5 : 11.5) + "px " + FONT,
            align: "right",
            padX: compact ? 4 : 6,
            padY: 2,
          });
          if (!compact) {
            const efs = "600 10.5px " + MONO;
            text(ctx, "ES " + sd(hl.upper), holeX0 - 7, util.clamp(geo.hole.yTop - 11, chartTop + 5, chartBot - 5), { color: HOLE_COLOR, font: efs, align: "right" });
            text(ctx, "EI " + sd(hl.lower), holeX0 - 7, util.clamp(geo.hole.yBot + 11, chartTop + 5, chartBot - 5), { color: HOLE_COLOR, font: efs, align: "right" });
            text(ctx, "es " + sd(sl.upper), shaftX1 + 7, util.clamp(geo.shaft.yTop - 11, chartTop + 5, chartBot - 5), { color: SHAFT_COLOR, font: efs, align: "left" });
            text(ctx, "ei " + sd(sl.lower), shaftX1 + 7, util.clamp(geo.shaft.yBot + 11, chartTop + 5, chartBot - 5), { color: SHAFT_COLOR, font: efs, align: "left" });
          }
        }

        /* 两条间隙 / 过盈标尺：A = ES − ei，B = EI − es；名称由配合类别决定，不按单项数值正负临时命名 */
        const fit = analyze();
        let topKind;
        let botKind;
        let topValue;
        let botValue;
        let topRawColor;
        let botRawColor;
        if (fit.type === "clearance") {
          // 间隙配合：上标尺 = 最大间隙 Xmax = ES − ei，下标尺 = 最小间隙 Xmin = EI − es
          topKind = "最大间隙";
          botKind = "最小间隙";
          topValue = fit.gapMax;
          botValue = fit.gapMin;
          topRawColor = MINT;
          botRawColor = MINT;
        } else if (fit.type === "interference") {
          // 过盈配合：上标尺 = 最小过盈 Ymin = |ES − ei|，下标尺 = 最大过盈 Ymax = |EI − es|
          topKind = "最小过盈";
          botKind = "最大过盈";
          topValue = Math.abs(fit.gapMax);
          botValue = Math.abs(fit.gapMin);
          topRawColor = PINK;
          botRawColor = PINK;
        } else {
          // 过渡配合：上标尺 = 最大间隙 Xmax，下标尺 = 最大过盈 Ymax
          topKind = "最大间隙";
          botKind = "最大过盈";
          topValue = fit.gapMax;
          botValue = Math.abs(fit.gapMin);
          topRawColor = MINT;
          botRawColor = PINK;
        }
        const topColor = qk ? "#f4ecd9" : topRawColor;
        const botColor = qk ? "#f4ecd9" : botRawColor;
        const railOpts = { compact: compact, chartTop: chartTop, chartBot: chartBot };
        paintRail(ctx, railAX, yOf(hl.upper), yOf(sl.lower), topColor, qk ? (qk === "upperGap" ? 1 : 0.2) : 1, qk === "upperGap", qk ? null : topKind + " " + topValue + " μm", railOpts);
        paintRail(ctx, railBX, yOf(hl.lower), yOf(sl.upper), botColor, qk ? (qk === "lowerGap" ? 1 : 0.2) : 1, qk === "lowerGap", qk ? null : botKind + " " + botValue + " μm", railOpts);

        /* 顶部：配合代号与配合类型 */
        if (!qk) {
          const ty = vy + (compact ? 16 : 20);
          const meta = FIT_META[fit.type];
          drawParts(ctx, vx + padX, ty, [
            ["Ø" + state.size + "  ", CREAM],
            [state.holeCode || "自定义", HOLE_COLOR],
            [" / ", "rgba(244,236,217,0.45)"],
            [state.shaftCode || "自定义", SHAFT_COLOR],
          ], "600 " + (compact ? 12.5 : 15) + "px " + FONT);
          chip(ctx, meta.name, right - 2, ty, {
            color: meta.color,
            bg: util.rgba(meta.color, 0.16),
            border: util.rgba(meta.color, 0.5),
            font: "600 " + (compact ? 10.5 : 12) + "px " + FONT,
            align: "right",
            padX: compact ? 7 : 9,
            padY: 3,
            radius: 7,
          });
        }

        /* 自测：极限偏差的亮边 + 问号 */
        if (qk === "holeES" || qk === "holeEI" || qk === "shaftES" || qk === "shaftEI") {
          const isHole = qk === "holeES" || qk === "holeEI";
          const b = isHole ? geo.hole : geo.shaft;
          const yEdge = qk === "holeES" || qk === "shaftES" ? b.yTop : b.yBot;
          ctx.save();
          ctx.shadowColor = "#fff3c4";
          ctx.shadowBlur = 16;
          ctx.strokeStyle = "#fff3c4";
          ctx.lineWidth = 3.2;
          ctx.lineCap = "round";
          ctx.beginPath();
          ctx.moveTo(b.x0, yEdge);
          ctx.lineTo(b.x1, yEdge);
          ctx.stroke();
          ctx.restore();
          chip(ctx, "?", isHole ? b.x0 - 17 : b.x1 + 17, yEdge, {
            color: "#fff3c4",
            bg: "rgba(9,22,18,0.9)",
            border: "rgba(255,243,196,0.6)",
            font: "700 " + (compact ? 12 : 14) + "px " + FONT,
            padX: 7,
            padY: 2,
          });
        }
      }

      function update() {
        if (destroyed) return;
        const a = analyze();
        updatePanel(a);
        paintScene();
      }

      /* ───────────── 拖动 ───────────── */
      function hitTest(pos) {
        if (!layout) return null;
        const hole = layout.hole;
        const shaft = layout.shaft;
        const bands = [{ name: "hole", b: hole }, { name: "shaft", b: shaft }];
        for (let i = 0; i < bands.length; i++) {
          const b = bands[i].b;
          if (Math.abs(pos.x - b.handleX) <= 14 && Math.abs(pos.y - b.yTop) <= 14) return { band: bands[i].name, mode: "top" };
          if (Math.abs(pos.x - b.handleX) <= 14 && Math.abs(pos.y - b.yBot) <= 14) return { band: bands[i].name, mode: "bottom" };
        }
        let edge = null;
        for (let i = 0; i < bands.length; i++) {
          const b = bands[i].b;
          if (pos.x >= b.x0 && pos.x <= b.x1) {
            const dt = Math.abs(pos.y - b.yTop);
            const db = Math.abs(pos.y - b.yBot);
            if (dt <= 6 && (!edge || dt < edge.d)) edge = { band: bands[i].name, mode: "top", d: dt };
            if (db <= 6 && (!edge || db < edge.d)) edge = { band: bands[i].name, mode: "bottom", d: db };
          }
        }
        if (edge) return { band: edge.band, mode: edge.mode };
        const inH = pos.x >= hole.x0 && pos.x <= hole.x1 && pos.y >= hole.yTop && pos.y <= hole.yBot;
        const inS = pos.x >= shaft.x0 && pos.x <= shaft.x1 && pos.y >= shaft.yTop && pos.y <= shaft.yBot;
        if (inH && inS) {
          if (pos.x < shaft.x0) return { band: "hole", mode: "move" };
          if (pos.x > hole.x1) return { band: "shaft", mode: "move" };
          const dmH = Math.abs(pos.y - (hole.yTop + hole.yBot) / 2);
          const dmS = Math.abs(pos.y - (shaft.yTop + shaft.yBot) / 2);
          return { band: dmH <= dmS ? "hole" : "shaft", mode: "move" };
        }
        if (inH) return { band: "hole", mode: "move" };
        if (inS) return { band: "shaft", mode: "move" };
        return null;
      }

      function onPointerDown(e) {
        if (destroyed || quizKey || (quiz && quiz.active)) return;
        const pos = c.getPos(e);
        const target = hitTest(pos);
        if (!target || !layout) return;
        e.preventDefault();
        const band = target.band === "hole" ? state.hole : state.shaft;
        drag = {
          band: target.band,
          mode: target.mode,
          pointerId: e.pointerId,
          startY: pos.y,
          R: layout.R,
          startUpper: band.upper,
          startLower: band.lower,
        };
        try {
          canvas.setPointerCapture(e.pointerId);
        } catch (err) {
          /* 某些浏览器在合成事件上不支持捕获，忽略即可 */
        }
        canvas.style.cursor = target.mode === "move" ? "grabbing" : "ns-resize";
      }

      function onPointerMove(e) {
        if (destroyed) return;
        const pos = c.getPos(e);
        if (!drag) {
          if (quizKey) {
            canvas.style.cursor = "default";
            return;
          }
          const t = hitTest(pos);
          canvas.style.cursor = t ? (t.mode === "move" ? "grab" : "ns-resize") : "default";
          return;
        }
        if (e.pointerId !== drag.pointerId || !layout) return;
        e.preventDefault();
        const band = drag.band === "hole" ? state.hole : state.shaft;
        const R = layout.R;
        const lim = Math.min(R, DEV_LIMIT);
        if (drag.mode === "move") {
          const delta = Math.round((drag.startY - pos.y) / layout.scale);
          const width = drag.startUpper - drag.startLower;
          let up = drag.startUpper + delta;
          let lo = drag.startLower + delta;
          if (up > lim) {
            up = lim;
            lo = up - width;
          }
          if (lo < -lim) {
            lo = -lim;
            up = lo + width;
          }
          band.upper = Math.round(up);
          band.lower = Math.round(lo);
        } else if (drag.mode === "top") {
          const dev = Math.round((layout.zeroY - pos.y) / layout.scale);
          band.upper = Math.round(util.clamp(dev, band.lower + 2, lim));
        } else {
          const dev = Math.round((layout.zeroY - pos.y) / layout.scale);
          band.lower = Math.round(util.clamp(dev, -lim, band.upper - 2));
        }
        // 若正好回到标准组合，恢复标准代号；否则保持“自定义”。
        const hc = matchHole(state.hole);
        const sc = matchShaft(state.shaft);
        state.holeCode = hc;
        state.shaftCode = sc;
        syncControls();
        update();
      }

      function endDrag(e) {
        if (!drag) return;
        if (e && e.pointerId != null && e.pointerId !== drag.pointerId) return;
        drag = null;
        try {
          if (e && e.pointerId != null) canvas.releasePointerCapture(e.pointerId);
        } catch (err) {
          /* 忽略 */
        }
        canvas.style.cursor = "default";
        update();
      }

      canvas.addEventListener("pointerdown", onPointerDown);
      canvas.addEventListener("pointermove", onPointerMove);
      canvas.addEventListener("pointerup", endDrag);
      canvas.addEventListener("pointercancel", endDrag);
      canvas.addEventListener("pointerleave", function () {
        if (!drag) canvas.style.cursor = "default";
      });
      canvas.addEventListener("dblclick", function () {
        if (!quizKey && !(quiz && quiz.active)) reset();
      });

      c.onResize = paintScene;

      /* 初始渲染 */
      syncControls();
      update();

      return {
        destroy() {
          if (destroyed) return;
          destroyed = true;
          try {
            if (quiz) quiz.close();
          } catch (err) {
            /* 忽略自测关闭异常 */
          }
          try {
            if (c) c.destroy();
          } catch (err) {
            /* 忽略画布销毁异常 */
          }
          if (root.parentNode) root.parentNode.removeChild(root);
        },
      };
    },
  });
})();
