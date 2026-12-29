/*!
 * 渐开线与齿轮啮合 · 交互模型
 * 视图一：发生线沿基圆纯滚动，K 点轨迹生成渐开线（rb、rK、αK、ρK 实时显示）。
 * 视图二：一对标准直齿圆柱齿轮按 i = z2/z1 啮合，自动生成渐开线齿廓，
 *         显示分度圆/基圆/齿顶圆/齿根圆/节圆、啮合线、节点、实际啮合线、接触点与重合度。
 * 全部公式：d = mz，db = d cos α，a = m(z1+z2)/2，i = z2/z1，
 *           ε = [√(ra1²−rb1²) + √(ra2²−rb2²) − a′ sin α′] / (π m cos α)。
 * 判据与边界：理论连续传动条件 ε ≥ 1（等号允许），考虑制造/安装误差时要求 ε > 1；
 *           ε 的可达上限随 α 与齿数变化（标准中心距时 ε_max 见参数区提示，z→∞ 的渐近上限为
 *           4/(π sin2α)，α=20°、h_a*=1 时才约为 1.982）。
 *           中心距可分性（i 不变）只在两轮仍保持正确啮合时成立：a′ 增大到啮合线长度降为 0
 *           （a′ ≥ a_zero = √(A²+(rb1+rb2)²)）或两齿顶圆分离（a′ > ra1+ra2）后，从动轮不再由主动轮
 *           强行同步，而是停转并给出“已脱开”提示；相位偏置只对齐工作侧齿面，不能消除侧隙或阻止脱开。
 */
(function () {
  "use strict";

  const util = Lab.util;
  const draw = Lab.draw;
  const ui = Lab.ui;
  const P = Lab.palette;

  const HA = 1.0; // 齿顶高系数 h_a*
  const C_STAR = 0.25; // 顶隙系数 c*
  const T_MAX = 1.7; // 渐开线展开参数上限（rad）
  const FORM_RATE = 0.5; // 展开动画角速度（rad/s，1×）
  const MESH_RATE = 0.72; // 齿轮动画角速度（rad/s，1×）
  const INIT_THETA = 0.16; // 啮合视图初始转角
  const A_MAX_RATIO = 1.12; // 中心距可增大的最大比例
  const EPS_TOL = 1e-6; // 判定 ε = 1 的数值容差
  const FONT = '"Microsoft YaHei", "PingFang SC", "Segoe UI", sans-serif';

  const C = {
    addendum: P.orange,
    reference: P.cyan,
    pitch: P.amber,
    base: P.purple,
    root: P.muted,
    action: P.pink,
    doubleZone: P.orange,
    singleZone: P.mint,
    contact: P.yellow,
    highlight: "#ffe27a",
    gear1: "#7ea6ff",
    gear2: "#5dd6b0",
  };

  const QUIZ_ITEMS = [
    {
      key: "base",
      label: "基圆",
      detail:
        "以齿轮中心为圆心、半径 r_b = r cos α 的圆。渐开线从基圆上开始展开，基圆以内没有渐开线；它也是啮合线的切圆。",
    },
    {
      key: "reference",
      label: "分度圆",
      detail:
        "直径 d = mz 的圆。标准齿轮在分度圆上齿厚等于齿槽宽，压力角等于标准压力角 α。对单个齿轮而言只有分度圆，没有节圆。",
    },
    {
      key: "pitch",
      label: "节圆",
      detail:
        "一对齿轮啮合时，过节点 P 且以两轮中心为圆心的两个相切圆。标准中心距时节圆与分度圆重合；中心距增大后节圆变大，但传动比不变。",
    },
    {
      key: "addendum",
      label: "齿顶圆",
      detail:
        "各齿顶所在的圆，直径 d_a = d + 2h_a = m(z + 2h_a*)。实际啮合线 B₁B₂ 就是由两轮齿顶圆截啮合线得到的。",
    },
    {
      key: "dedendum",
      label: "齿根圆",
      detail:
        "各齿槽底部所在的圆，直径 d_f = d − 2(h_a* + c*)m。标准中心距时，一轮齿顶圆与另一轮齿根圆之间留有顶隙 c = c* m。",
    },
    {
      key: "action",
      label: "啮合线 N₁N₂",
      detail:
        "两基圆的内公切线 N₁N₂。渐开线齿廓无论在哪一点接触，过接触点的公法线都同时与两基圆相切，所以所有接触点都在这条直线上；它也是齿廓间正压力的方向线。",
    },
    {
      key: "actual",
      label: "实际啮合线 B₁B₂",
      detail:
        "啮合线 N₁N₂ 被两轮齿顶圆截出的线段：B₂ 为起始啮合点，B₁ 为终止啮合点。长度 g_α = √(r_a1²−r_b1²) + √(r_a2²−r_b2²) − a′ sin α′，与基节 p_b = πm cos α 之比就是重合度 ε。若齿数过少产生齿廓干涉，实际接触段还会被基圆切点 N₁、N₂ 截短。",
    },
    {
      key: "pitchPoint",
      label: "节点 P",
      detail:
        "啮合线 N₁N₂ 与两轮连心线 O₁O₂ 的交点。渐开线齿廓啮合时 P 是定点，两轮节圆在 P 点做纯滚动（v_P 相等），因此传动比恒定。",
    },
    {
      key: "pressureAngle",
      label: "工作压力角 α′",
      detail:
        "啮合线 N₁N₂ 与过节点 P 的两节圆公切线所夹的锐角。cos α′ = a cos α / a′；标准中心距时 α′ = α，增大中心距后 α′ 增大，只要两轮仍保持正确啮合（有齿廓接触），传动比 i = z₂/z₁ 就保持不变（中心距可分性）。中心距过大而脱开时，从动轮失去驱动，可分性不再适用。",
    },
  ];

  const invFn = (a) => Math.tan(a) - a;
  const acosSafe = (v) => Math.acos(util.clamp(v, -1, 1));

  /**
   * 生成单位齿轮的完整齿廓（齿 0 的中心线沿 +x 轴，坐标单位 mm，y 向上）。
   * 齿厚随半径增大而减薄：齿侧极角 φ(ρ) = π/(2z) + inv(α) − inv(α_ρ)，
   * 右侧（上侧）齿廓为 ψ + φ，左侧为 ψ − φ；
   * 齿廓从 max(rb, rf) 画到 ra，齿根用径向线 + 齿根圆弧连接。
   */
  function buildOutline(z, rb, ra, rf, alpha) {
    const invA = invFn(alpha);
    const half = Math.PI / (2 * z);
    const rStart = Math.max(rb, rf);
    const beta = half + invA - invFn(acosSafe(rb / rStart));
    const phiTip = Math.max(0, half + invA - invFn(acosSafe(rb / ra)));
    const FN = 9;
    const pts = [];
    for (let k = 0; k < z; k++) {
      const psi = (2 * Math.PI * k) / z;
      // 左侧齿廓：半径由 rStart 增至 ra，极角 psi − φ(ρ)
      for (let i = 0; i <= FN; i++) {
        const rr = rStart + ((ra - rStart) * i) / FN;
        const phi = half + invA - invFn(acosSafe(rb / rr));
        const a = psi - phi;
        pts.push([rr * Math.cos(a), rr * Math.sin(a)]);
      }
      // 齿顶圆弧
      for (let i = 1; i < 4; i++) {
        const a = psi - phiTip + (2 * phiTip * i) / 4;
        pts.push([ra * Math.cos(a), ra * Math.sin(a)]);
      }
      // 右侧齿廓：半径由 ra 减至 rStart，极角 psi + φ(ρ)
      for (let i = 0; i <= FN; i++) {
        const rr = ra - ((ra - rStart) * i) / FN;
        const phi = half + invA - invFn(acosSafe(rb / rr));
        const a = psi + phi;
        pts.push([rr * Math.cos(a), rr * Math.sin(a)]);
      }
      // 径向落到齿根圆，再沿齿根圆弧到下一齿
      pts.push([rf * Math.cos(psi + beta), rf * Math.sin(psi + beta)]);
      const a0 = psi + beta;
      const a1 = psi + (2 * Math.PI) / z - beta;
      for (let i = 1; i <= 4; i++) {
        const a = a0 + ((a1 - a0) * i) / 4;
        pts.push([rf * Math.cos(a), rf * Math.sin(a)]);
      }
    }
    return pts;
  }

  Lab.register({
    id: "involute-gear",
    chapter: 6,
    priority: 5,
    title: "渐开线与齿轮啮合",
    subtitle: "从基圆展开出渐开线，再看一对标准直齿圆柱齿轮怎样按固定传动比啮合、连续传动。",
    type: "参数交互",
    stars: 5,
    page: "教材第 172–184 页",
    tags: ["渐开线", "基圆", "啮合线", "重合度", "节圆"],

    render(mount) {
      /* ── 状态 ── */
      let mode = "form";
      let rbForm = 45;
      let formT = 0.55;
      let formHold = 0;
      let m = 4;
      let z1 = 20;
      let z2 = 30;
      let alphaDeg = 20;
      let alpha = util.rad(alphaDeg);
      let aPrime = null;
      let theta = INIT_THETA;
      let theta2Now = 0; // 从动轮的实际转角（脱开后停转，不再由 θ 强行同步）
      let showLabels = true;
      let quizKey = null;
      let savedAPrime = null;
      let destroyed = false;
      let raf = 0;
      let last = performance.now();
      let gearBase = null;
      let op = null;

      /* ── 页面骨架 ── */
      mount.innerHTML = `
        <div class="workbench wb-involute">
          <section class="stage-panel">
            <div class="stage-topbar">
              <div class="stage-heading">
                <div class="stage-title" data-title>渐开线 · 从基圆展开</div>
                <div class="stage-subtitle" data-subtitle>拖动滑块改基圆半径，观察发生线纯滚动与 K 点轨迹</div>
              </div>
              <div class="stage-tools" data-tools></div>
            </div>
            <div class="canvas-wrap is-tall" data-stage>
              <span class="stage-tag"><i></i><b data-tag>渐开线形成</b></span>
            </div>
            <div class="stage-caption" data-caption></div>
          </section>
          <aside class="control-panel">
            <div class="panel-heading"><strong>控制台</strong><span>INVOLUTE</span></div>
            <div class="control-scroll">
              <section class="control-section">
                <h4 class="control-heading">视图</h4>
                <div data-mode></div>
                <p class="panel-note inv-mode-note" data-mode-note></p>
              </section>
              <section class="control-section" data-form-section>
                <h4 class="control-heading">基圆</h4>
                <div data-form-controls></div>
                <p class="panel-note">基圆半径 r_b 越大，渐开线越平直；r_b 趋于无穷大时渐开线成为直线（齿条齿廓）。</p>
              </section>
              <section class="control-section" data-mesh-section>
                <h4 class="control-heading">齿轮参数</h4>
                <div data-gear-controls></div>
                <p class="panel-note inv-undercut" data-undercut hidden></p>
                <p class="panel-note inv-eps-note" data-eps-note></p>
                <p class="panel-note inv-sep-note" data-sep-note></p>
              </section>
              <section class="control-section">
                <h4 class="control-heading">图例</h4>
                <div data-legend></div>
              </section>
              <section class="control-section">
                <h4 class="control-heading">实时读数</h4>
                <div class="readout-grid" data-readouts-form></div>
                <div class="readout-grid" data-readouts-mesh></div>
              </section>
              <section class="control-section">
                <div class="callout" data-callout1></div>
                <div class="callout is-teal" data-callout2></div>
              </section>
            </div>
          </aside>
        </div>`;

      const stageEl = mount.querySelector("[data-stage]");
      const toolsEl = mount.querySelector("[data-tools]");
      const titleEl = mount.querySelector("[data-title]");
      const subtitleEl = mount.querySelector("[data-subtitle]");
      const tagEl = mount.querySelector("[data-tag]");
      const captionEl = mount.querySelector("[data-caption]");
      const callout1 = mount.querySelector("[data-callout1]");
      const callout2 = mount.querySelector("[data-callout2]");
      const formSection = mount.querySelector("[data-form-section]");
      const meshSection = mount.querySelector("[data-mesh-section]");
      const formControls = mount.querySelector("[data-form-controls]");
      const gearControls = mount.querySelector("[data-gear-controls]");
      const readFormHost = mount.querySelector("[data-readouts-form]");
      const readMeshHost = mount.querySelector("[data-readouts-mesh]");
      const legendHost = mount.querySelector("[data-legend]");
      const undercutEl = mount.querySelector("[data-undercut]");
      const epsNoteEl = mount.querySelector("[data-eps-note]");
      const sepNoteEl = mount.querySelector("[data-sep-note]");
      const modeNote = mount.querySelector("[data-mode-note]");
      const c = Lab.mountCanvas(stageEl, { label: "渐开线与齿轮啮合画布" });
      const ctx = c.ctx;

      /* ── 小工具 ── */
      function font(size, weight) {
        return `${weight || 600} ${size}px ${FONT}`;
      }

      function tag(text, x, y, color, extra) {
        return draw.label(
          ctx,
          text,
          x,
          y,
          Object.assign(
            {
              color,
              bg: "rgba(8,20,16,0.86)",
              border: util.rgba(color, 0.22),
              font: font(11, 600),
              padX: 5,
              padY: 2,
            },
            extra || {},
          ),
        );
      }

      function strokeMathArc(cx, cy, r, a0, a1, color, width) {
        ctx.save();
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.arc(cx, cy, r, -a0, -a1, a1 > a0);
        ctx.stroke();
        ctx.restore();
      }

      function rotationArc(cx, cy, r, a0, a1, color, width) {
        const ccw = a1 < a0;
        ctx.save();
        ctx.strokeStyle = color;
        ctx.fillStyle = color;
        ctx.lineWidth = width;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.arc(cx, cy, r, a0, a1, ccw);
        ctx.stroke();
        const t = ccw ? a1 - Math.PI / 2 : a1 + Math.PI / 2;
        const ex = cx + r * Math.cos(a1);
        const ey = cy + r * Math.sin(a1);
        const h = Math.max(5, width * 3.2);
        const bx = ex - Math.cos(t) * h * 0.25;
        const by = ey - Math.sin(t) * h * 0.25;
        ctx.beginPath();
        ctx.moveTo(ex + Math.cos(t) * h * 0.75, ey + Math.sin(t) * h * 0.75);
        ctx.lineTo(bx - Math.sin(t) * h * 0.5, by + Math.cos(t) * h * 0.5);
        ctx.lineTo(bx + Math.sin(t) * h * 0.5, by - Math.cos(t) * h * 0.5);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      function dot(x, y, r, color, glow) {
        ctx.save();
        if (glow) {
          ctx.shadowColor = glow;
          ctx.shadowBlur = 14;
        }
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fillStyle = color;
        ctx.fill();
        ctx.restore();
      }

      function contactColor(n) {
        if (n <= 1) return C.singleZone;
        if (n === 2) return C.doubleZone;
        if (n === 3) return P.pink;
        return P.red;
      }

      /* ── 控件 ── */
      const modeSeg = ui.segmented(mount.querySelector("[data-mode]"), {
        label: "选择视图",
        options: [
          ["渐开线形成", "form"],
          ["齿轮啮合", "mesh"],
        ],
        value: mode,
        onChange(v) {
          setMode(v, true);
        },
      });

      const rbSlider = ui.slider(formControls, {
        label: "基圆半径 r_b",
        min: 25,
        max: 65,
        step: 1,
        value: rbForm,
        unit: "mm",
        decimals: 0,
        onInput(v) {
          rbForm = v;
          updateReadouts();
          drawAll();
        },
      });
      void rbSlider;

      const mSlider = ui.slider(gearControls, {
        label: "模数 m",
        min: 2,
        max: 6,
        step: 0.5,
        value: m,
        unit: "mm",
        decimals: 1,
        onInput(v) {
          m = v;
          onGearParamChange();
        },
      });
      const z1Slider = ui.slider(gearControls, {
        label: "主动轮齿数 z₁",
        min: 10,
        max: 40,
        step: 1,
        value: z1,
        unit: "",
        decimals: 0,
        onInput(v) {
          z1 = Math.round(v);
          theta = util.mod(theta, (2 * Math.PI) / z1);
          onGearParamChange();
        },
      });
      const z2Slider = ui.slider(gearControls, {
        label: "从动轮齿数 z₂",
        min: 10,
        max: 40,
        step: 1,
        value: z2,
        unit: "",
        decimals: 0,
        onInput(v) {
          z2 = Math.round(v);
          onGearParamChange();
        },
      });
      const alphaSeg = ui.segmented(gearControls, {
        label: "分度圆压力角 α",
        options: [
          ["20°", "20"],
          ["14.5°", "14.5"],
          ["22.5°", "22.5"],
        ],
        value: String(alphaDeg),
        onChange(v) {
          alphaDeg = Number(v);
          alpha = util.rad(alphaDeg);
          onGearParamChange();
        },
      });

      // 先算出初始几何，才能给中心距滑块设定范围
      gearBase = null;
      buildBase();
      const aSlider = ui.slider(gearControls, {
        label: "实际中心距 a′（标准 a = " + util.fmt(op.aStd, 2) + " mm）",
        min: op.aStd,
        max: op.aStd * A_MAX_RATIO,
        step: 0.25,
        value: aPrime,
        unit: "mm",
        decimals: 2,
        onInput(v) {
          setAPrime(v);
        },
      });
      void alphaSeg;

      /* ── 读数 ── */
      const rf = {};
      rf.rb = ui.readout(readFormHost, { label: "基圆半径 r_b", unit: "mm" });
      rf.rk = ui.readout(readFormHost, { label: "K 点向径 r_K", unit: "mm" });
      rf.ak = ui.readout(readFormHost, { label: "压力角 α_K", unit: "°" });
      rf.rho = ui.readout(readFormHost, { label: "曲率半径 ρ_K = BK", unit: "mm" });
      rf.theta = ui.readout(readFormHost, { label: "展角 θ_K", unit: "°" });

      const rm = {};
      rm.d = ui.readout(readMeshHost, { label: "分度圆 d₁ / d₂", unit: "mm" });
      rm.db = ui.readout(readMeshHost, { label: "基圆 d_b1 / d_b2", unit: "mm" });
      rm.a = ui.readout(readMeshHost, { label: "标准中心距 a", unit: "mm" });
      rm.ap = ui.readout(readMeshHost, { label: "实际中心距 a′", unit: "mm" });
      rm.dp = ui.readout(readMeshHost, { label: "节圆 d₁′ / d₂′", unit: "mm" });
      rm.alpha = ui.readout(readMeshHost, { label: "工作压力角 α′", unit: "°" });
      rm.i = ui.readout(readMeshHost, { label: "啮合时传动比 |i₁₂|" });
      rm.eps = ui.readout(readMeshHost, { label: "重合度 ε" });
      rm.contact = ui.readout(readMeshHost, { label: "同时啮合齿对数" });
      rm.state = ui.readout(readMeshHost, { label: "啮合状态" });

      /* ── 图例 ── */
      const legendFormItems = [
        { label: "基圆（半径 r_b）", color: C.base },
        { label: "发生线（沿基圆纯滚动）", color: C.reference },
        { label: "渐开线（K 点轨迹）", color: C.addendum },
        { label: "向径 r_K · 曲率半径 BK", color: C.pitch },
        { label: "K 点速度方向 v_K（与 OK 垂直）", color: "#d9d2c2" },
      ];
      const legendMeshItems = [
        { label: "齿顶圆", color: C.addendum },
        { label: "分度圆（青色实线）", color: C.reference },
        { label: "节圆（金色虚线；标准中心距时与分度圆重合）", color: C.pitch, dash: true },
        { label: "基圆（紫色虚线）", color: C.base, dash: true },
        { label: "齿根圆", color: C.root },
        { label: "啮合线 N₁N₂（两基圆内公切线）", color: C.action },
        { label: "实际啮合线 B₁B₂：绿 = 1 对、橙 = 2 对、粉 = 3 对齿同时啮合", color: C.singleZone },
        { label: "接触点（沿啮合线移动）", color: C.contact },
      ];
      function makeLegend(items) {
        const el = ui.legend(null, items, { inline: false });
        el.querySelectorAll(".legend-item").forEach((row, i) => {
          const sw = row.querySelector("i");
          if (sw && items[i] && items[i].dash) sw.style.borderTopColor = items[i].color;
        });
        return el;
      }
      const legendForm = makeLegend(legendFormItems);
      const legendMesh = makeLegend(legendMeshItems);
      legendHost.append(legendForm, legendMesh);

      /* ── 播放与工具栏 ── */
      const playback = ui.playback(toolsEl, { playing: true, speed: 1 });
      const labelToggle = ui.toggle(toolsEl, {
        value: true,
        label: "显示标注",
        onChange(on) {
          showLabels = on;
          drawAll();
        },
      });
      void labelToggle;
      ui.button(toolsEl, {
        label: "重置",
        className: "btn--ghost btn--sm",
        title: "重置动画相位与中心距（保留齿轮参数）",
        onClick() {
          resetCurrent();
        },
      });

      /* ── 隐藏标注 · 自测 ── */
      const quiz = ui.selfTest({
        toolbar: toolsEl,
        stage: stageEl,
        title: "隐藏标注 · 自测",
        prompt: "高亮的是哪一项？",
        items: QUIZ_ITEMS,
        onStart() {
          savedAPrime = aPrime;
          if (mode !== "mesh") setMode("mesh", false);
          syncLegend();
        },
        onHighlight(item) {
          quizKey = item.key;
          if (item.key === "pitch" || item.key === "reference" || item.key === "pressureAngle") {
            ensureQuizCenter();
          }
          syncLegend();
          drawAll();
        },
        onClear() {
          quizKey = null;
          if (savedAPrime != null) {
            aPrime = util.clamp(savedAPrime, op.aStd, op.aStd * A_MAX_RATIO);
            savedAPrime = null;
            solveOp();
            aSlider.set(aPrime, false);
            updateReadouts();
          }
          syncLegend();
          drawAll();
        },
      });

      /* ── 几何求解 ── */
      function buildBase() {
        const r1 = (m * z1) / 2;
        const r2 = (m * z2) / 2;
        const rb1 = r1 * Math.cos(alpha);
        const rb2 = r2 * Math.cos(alpha);
        const ra1 = r1 + HA * m;
        const ra2 = r2 + HA * m;
        const rf1 = r1 - (HA + C_STAR) * m;
        const rf2 = r2 - (HA + C_STAR) * m;
        const pb = Math.PI * m * Math.cos(alpha);
        // 实际啮合线在标准中心距下的长度：Apath = √(ra1²−rb1²) + √(ra2²−rb2²)
        const Apath = Math.sqrt(Math.max(0, ra1 * ra1 - rb1 * rb1)) + Math.sqrt(Math.max(0, ra2 * ra2 - rb2 * rb2));
        const aStd = (m * (z1 + z2)) / 2;
        // 脱离阈值：
        //   aSep  = ra1 + ra2 —— 两齿顶圆外切，再增大中心距两齿顶圆完全分离；
        //   aZero = √(Apath² + (rb1+rb2)²) —— 实际啮合线长度恰好降为 0，a′ ≥ aZero 时无渐开线接触。
        //   一般 aZero ≤ aSep（z1 = z2 时二者相等）；任一个条件成立，从动轮都不再被驱动。
        const aSep = ra1 + ra2;
        const aZero = Math.sqrt(Apath * Apath + (rb1 + rb2) * (rb1 + rb2));
        // 与 solveOp 的啮合线两端采用相同的基圆切点限幅。
        const normalSpan = aStd * Math.sin(alpha);
        const epsStd = (Math.min(normalSpan, Math.sqrt(ra1*ra1-rb1*rb1)) +
          Math.min(normalSpan, Math.sqrt(ra2*ra2-rb2*rb2)) - normalSpan) / pb;
        gearBase = {
          z1,
          z2,
          r1,
          r2,
          rb1,
          rb2,
          ra1,
          ra2,
          rf1,
          rf2,
          d1: m * z1,
          d2: m * z2,
          db1: 2 * rb1,
          db2: 2 * rb2,
          aStd,
          pb,
          Apath,
          aSep,
          aZero,
          epsStd,
          outline1: buildOutline(z1, rb1, ra1, rf1, alpha),
          outline2: buildOutline(z2, rb2, ra2, rf2, alpha),
        };
        if (aPrime == null || !Number.isFinite(aPrime)) aPrime = gearBase.aStd;
        aPrime = util.clamp(aPrime, gearBase.aStd, gearBase.aStd * A_MAX_RATIO);
        solveOp();
      }

      /** 只与中心距有关的啮合几何 */
      function solveOp() {
        const g = gearBase;
        const cosP = (g.rb1 + g.rb2) / aPrime;
        const alphaP = acosSafe(cosP);
        const rho1 = (aPrime * z1) / (z1 + z2);
        const rho2 = (aPrime * z2) / (z1 + z2);
        const sinP = Math.sin(alphaP);
        const sB2 = rho2 * sinP - Math.sqrt(Math.max(0, g.ra2 * g.ra2 - g.rb2 * g.rb2));
        const sB1 = -rho1 * sinP + Math.sqrt(Math.max(0, g.ra1 * g.ra1 - g.rb1 * g.rb1));
        const sN1 = -rho1 * sinP;
        const sN2 = rho2 * sinP;
        // 渐开线只存在于基圆以外：实际可接触段还要被两基圆切点 N1、N2 截短（齿廓干涉）
        const sStart = Math.max(sB2, sN1);
        const sEnd = Math.min(sB1, sN2);
        const clipped = sStart > sB2 + 1e-9 || sEnd < sB1 - 1e-9;
        const pb = g.pb;
        // 脱开判定：啮合线长度降为 0（a′ ≥ aZero）或两齿顶圆已分离（a′ > aSep）
        const disengaged = aPrime >= g.aZero - 1e-9 || aPrime > g.aSep + 1e-9;
        const gAlpha = Math.max(0, sEnd - sStart);
        const invDelta = invFn(alphaP) - invFn(alpha);
        op = {
          aStd: g.aStd,
          aSep: g.aSep,
          aZero: g.aZero,
          epsStd: g.epsStd,
          disengaged,
          alphaP,
          rho1,
          rho2,
          sB2,
          sB1,
          sN1,
          sN2,
          sStart,
          sEnd,
          clipped,
          pb,
          gAlpha,
          eps: disengaged || gAlpha <= 0 ? 0 : gAlpha / pb,
          invDelta,
          // 中心距改变后，为让工作侧（主动轮上侧、从动轮上侧）齿廓在节点附近保持接触，
          // 从动轮需附加一个微小转角。它只对齐工作侧齿面，并不能消除中心距增大产生的齿侧间隙，
          // 也不能阻止 a′ 过大时两轮脱开（脱开后从动轮停转，不再使用该相位）。
          centerPhase: (1 + z1 / z2) * invDelta,
        };
        // 只有仍处于啮合（未脱开）时才把从动轮转角与主动轮同步；脱开后保持 theta2Now 不变（从动轮停转）。
        if (!op.disengaged) theta2Now = -(z1 / z2) * theta + op.centerPhase;
      }

      function onGearParamChange() {
        aPrime = null; // 齿轮参数变化后回到标准中心距
        buildBase();
        aSlider.setRange(op.aStd, op.aStd * A_MAX_RATIO);
        aSlider.set(aPrime, false);
        const lab = aSlider.root.querySelector(".range-label");
        if (lab) { lab.textContent = "实际中心距 a′（标准 a = " + util.fmt(op.aStd, 2) + " mm）"; aSlider.input.setAttribute("aria-label", lab.textContent); }
        if (quizKey === "pitch" || quizKey === "reference" || quizKey === "pressureAngle") ensureQuizCenter();
        updateUndercut();
        updateReadouts();
        drawAll();
      }

      function setAPrime(v) {
        if (!gearBase) return;
        aPrime = util.clamp(v, gearBase.aStd, gearBase.aStd * A_MAX_RATIO);
        solveOp();
        updateUndercut();
        updateReadouts();
        drawAll();
      }

      /** 自测时让节圆与分度圆分开，避免“重合”造成答案歧义 */
      function ensureQuizCenter() {
        // 临时中心距必须仍处在啮合区内：取“标准中心距 → 无接触阈值 aZero”之间的一段，
        // 避免像旧版那样固定乘 1.06 而在 z1=z2=40、α=20° 等情形把两轮直接拉脱开。
        const margin = Math.max(0, op.aZero - op.aStd);
        if (margin <= 1e-6) return;
        const targetOffset = Math.min(0.06 * op.aStd, 0.55 * margin);
        // 当前 a′ 与标准中心距过于接近时，节圆与分度圆几乎重合，自测同样会歧义，也一并挪到安全位置
        const need =
          op.disengaged || aPrime >= op.aZero - 1e-9 || aPrime - op.aStd < 0.6 * targetOffset;
        if (!need) return;
        // 与中心距滑块步长 0.25 mm 对齐，避免滑块显示值与内部 a′ 不一致
        const step = 0.25;
        let target = op.aStd + targetOffset;
        target = op.aStd + Math.round((target - op.aStd) / step) * step;
        if (target >= op.aZero - 1e-9) target = op.aZero - step;
        if (target <= op.aStd + 1e-9) return;
        aPrime = target;
        solveOp();
        aSlider.set(aPrime, false);
        updateReadouts();
      }

      function resetCurrent() {
        if (quiz.active) quiz.close();
        if (mode === "form") {
          formT = 0;
          formHold = 0;
        } else {
          theta = INIT_THETA;
          aPrime = gearBase.aStd;
          solveOp();
          aSlider.set(aPrime, false);
        }
        updateReadouts();
        drawAll();
      }

      /* ── 模式与文案 ── */
      const CAPTION_FORM =
        '<strong>看什么：</strong>发生线沿基圆纯滚动，滚过的弧长 <code>AB</code> 等于线段 <code>BK = ρ_K</code>；K 点的轨迹就是渐开线。离开基圆越远，向径 r_K 越大，压力角也越大：<code>cos α_K = r_b / r_K</code>。';
      const CAPTION_MESH =
        '<strong>公式：</strong><code>d = mz</code>，<code>d_b = d cos α</code>，<code>a = m(z₁+z₂)/2</code>，<code>i = z₂/z₁</code>，<code>ε = B₁B₂ / p_b</code>。实际啮合线按同时啮合的齿对数着色：绿 = 1 对、橙 = 2 对、粉 = 3 对；亮点是此刻的接触点。理论连续传动条件 <code>ε ≥ 1</code>（等号允许）；考虑制造与安装误差时要求 <code>ε &gt; 1</code>。';
      const CALLOUT_FORM_1 =
        '<strong>基本关系：</strong>BK = 弧 AB = r_b·t，r_K = r_b√(1+t²)，α_K = arctan t，ρ_K = BK = r_b·t。压力角是 K 点法线（发生线）与 K 点速度方向之间的锐角。';
      const CALLOUT_FORM_2 =
        '<strong>观察：</strong>基圆以内没有渐开线；发生线始终与基圆相切，所以渐开线上任一点的法线必与基圆相切，切点 B 就是该点的曲率中心。改变 r_b 可看到：基圆越大，渐开线越平直。';
      const CALLOUT_MESH_1 =
        '<strong>尺寸关系：</strong>d = mz，d_b = d cos α，d_a = d + 2h_a* m，d_f = d − 2(h_a* + c*)m，a = m(z₁+z₂)/2。中心距变为 a′ 时：cos α′ = a cos α / a′，节圆半径 r₁′ = a′z₁/(z₁+z₂)。';
      const CALLOUT_MESH_2 =
        '<strong>观察：</strong>只要两轮仍保持正确啮合（有齿廓接触、重合度足够），增大中心距 a′ 会使节圆变大、工作压力角 α′ 增大、ε 减小，而 i = z₂/z₁ 不变——这就是中心距可分性。a′ 增大产生的齿侧间隙不会被相位调整消除；当啮合线长度降为 0 或两齿顶圆分离时，从动轮失去驱动、停止转动（界面会提示“已脱开”），可分性不再适用。ε 的可达上限取决于 α 与齿数（见参数区提示），不要把它当成所有压力角通用的 1.982。';

      function syncLegend() {
        legendForm.hidden = mode !== "form" || !!quizKey;
        legendMesh.hidden = mode !== "mesh" || !!quizKey;
      }

      function syncModeUI() {
        formSection.hidden = mode !== "form";
        meshSection.hidden = mode !== "mesh";
        readFormHost.hidden = mode !== "form";
        readMeshHost.hidden = mode !== "mesh";
        titleEl.textContent = mode === "form" ? "渐开线 · 从基圆展开" : "齿轮啮合 · 标准直齿圆柱齿轮";
        subtitleEl.textContent =
          mode === "form"
            ? "拖动滑块改基圆半径，观察发生线纯滚动与 K 点轨迹"
            : "观察接触点沿啮合线移动。无接触时不传力。";
        tagEl.textContent = mode === "form" ? "渐开线形成" : "渐开线直齿圆柱齿轮 · 实时啮合";
        captionEl.innerHTML = mode === "form" ? CAPTION_FORM : CAPTION_MESH;
        callout1.innerHTML = mode === "form" ? CALLOUT_FORM_1 : CALLOUT_MESH_1;
        callout2.innerHTML = mode === "form" ? CALLOUT_FORM_2 : CALLOUT_MESH_2;
        modeNote.textContent =
          mode === "form"
            ? "发生线沿基圆做纯滚动，直线上一点 K 的轨迹就是该基圆的渐开线。"
            : "两轮模数、压力角分别相等，才能正确啮合；本题两轮共用 m 与 α。中心距可分性只在仍保持正确啮合时成立，脱开后从动轮停转、不再按 i 同步。自测时会临时增大中心距以分开重合的圆（结束后恢复），仅用于辨认标注。";
        syncLegend();
      }

      function setMode(next, interactive) {
        if (next !== "form" && next !== "mesh") return;
        if (interactive && quiz.active) quiz.close();
        mode = next;
        modeSeg.set(next, false);
        syncModeUI();
        updateReadouts();
        drawAll();
      }

      /* ── 读数与提示 ── */
      function updateUndercut() {
        if (!undercutEl) return;
        const zmin = Math.max(0, Math.round((2 * HA) / Math.pow(Math.sin(alpha), 2)));
        const bad = [];
        if (z1 < zmin) bad.push("z₁ = " + z1);
        if (z2 < zmin) bad.push("z₂ = " + z2);
        if (!bad.length) {
          undercutEl.hidden = true;
          undercutEl.textContent = "";
          return;
        }
        undercutEl.hidden = false;
        undercutEl.textContent =
          "根切提示：" + bad.join("、") + " < z_min = " + zmin + "（α = " + alphaDeg + "°，h_a* = 1）。用展成法加工时齿根渐开线会被切去一部分；本图仍按理论渐开线绘制。";
      }

      function updateReadouts() {
        // 渐开线形成
        const t = formT;
        const rK = rbForm * Math.sqrt(1 + t * t);
        const alphaK = Math.atan(t);
        rf.rb.set(util.fmt(rbForm, 0));
        rf.rk.set(util.fmt(rK, 1));
        rf.ak.set(util.fmt(util.deg(alphaK), 1));
        rf.rho.set(util.fmt(rbForm * t, 1));
        rf.theta.set(util.fmt(util.deg(t - alphaK), 1));

        // 齿轮啮合
        if (!gearBase || !op) return;
        rm.d.set(util.fmt(gearBase.d1, 1) + " / " + util.fmt(gearBase.d2, 1));
        rm.db.set(util.fmt(gearBase.db1, 1) + " / " + util.fmt(gearBase.db2, 1));
        rm.a.set(util.fmt(op.aStd, 2));
        rm.ap.set(util.fmt(aPrime, 2), aPrime > op.aStd + 1e-9 ? "accent" : undefined);
        rm.dp.set(op.disengaged ? "—" : util.fmt(2 * op.rho1, 1) + " / " + util.fmt(2 * op.rho2, 1));
        rm.alpha.set(op.disengaged ? "—" : util.fmt(util.deg(op.alphaP), 2), op.alphaP > alpha + 1e-6 ? "accent" : undefined);
        const eps = op.eps;
        let epsTone = "red";
        if (!op.disengaged) {
          if (eps > 1 + EPS_TOL) epsTone = eps >= 1.2 ? "good" : "warn";
          else if (eps >= 1 - EPS_TOL) epsTone = "warn";
        }
        if (op.disengaged) {
          rm.eps.set("0", "red");
          rm.state.set("脱开 · 从动轮停转", "red");
        } else if (eps > 1 + EPS_TOL) {
          rm.eps.set(fmtEps(eps), epsTone);
          rm.state.set("连续（ε>1）", eps >= 1.2 ? "good" : "warn");
        } else if (eps >= 1 - EPS_TOL) {
          rm.eps.set(fmtEps(eps), "warn");
          rm.state.set("临界 ε=1", "warn");
        } else {
          rm.eps.set(fmtEps(eps), "red");
          rm.state.set("不连续（ε<1）", "red");
        }
        updateContactReadouts();
        updateNotes();
        }

        function updateContactReadouts() {
          const n = getActiveContacts().length;
          rm.contact.set(n + " 对", n >= 2 ? "accent" : undefined);
          rm.i.set(n ? util.fmt(z2 / z1, 2) : "—");
          if (mode === "mesh") {
            tagEl.textContent = op.disengaged ? "已脱开 · 从动轮停转" :
              op.eps < 1 - EPS_TOL ? (n ? "间断啮合 · 齿面接触" : "无接触 · 仅示意惯性续转") :
                "渐开线直齿圆柱齿轮 · 实时啮合";
          }
      }

      /** ε 的显示：接近 1 时多留一位小数，便于看清临界状态 */
      function fmtEps(v) {
        return Math.abs(v - 1) < 0.005 ? v.toFixed(4) : v.toFixed(3);
      }

      /** 参数区里的两条动态提示：重合度上限、脱离阈值与侧隙说明 */
      function updateNotes() {
        if (!gearBase || !op) return;
        const epsAsym = 4 / (Math.PI * Math.sin(2 * alpha));
        if (epsNoteEl) {
          epsNoteEl.textContent =
            "当前标准中心距下的理论重合度 ε = " +
            util.fmt(gearBase.epsStd, 3) +
            "（已按基圆切点限幅，未模拟根切后的齿形）。当两轮齿数均趋于无穷时，渐近值为 4/(π sin 2α) = " +
            util.fmt(epsAsym, 3) +
            "（α = 20°、h_a* = 1 时教材取约 1.982，只是特例，不是所有压力角的统一上限）。";
        }
        if (sepNoteEl) {
          sepNoteEl.textContent =
            "脱离阈值：两齿顶圆半径之和 r_a1 + r_a2 = " +
            util.fmt(op.aSep, 2) +
            " mm；啮合线长度降为 0 的 a′ = " +
            util.fmt(op.aZero, 2) +
            " mm（两轮齿数相同时两值相等）。0 < ε < 1 时存在没有齿面接触的空档。空档内假定从动轮空载、无阻力，靠惯性续转，不传递转矩。完全脱开时为便于观察，模型停止从动轮。" +
            "相位偏置只让工作侧齿面接触，不能阻止脱开。";
        }
      }

      function getActiveContacts() {
        if (!op || !gearBase || op.disengaged) return [];
        const step = (2 * Math.PI) / z1;
        // 齿 k 的上侧齿廓与啮合线的交点参数：s_k = rb1·(θ + 2πk/z1 − inv α′ + inv α)
        const base = theta - op.invDelta;
        const kA = (op.sStart / gearBase.rb1 - base) / step;
        const kB = (op.sEnd / gearBase.rb1 - base) / step;
        const list = [];
        const from = Math.ceil(kA - 1e-9);
        const to = Math.floor(kB + 1e-9);
        for (let k = from; k <= to && list.length < 8; k++) {
          const s = gearBase.rb1 * (base + step * k);
          if (s >= op.sStart - 1e-7 && s <= op.sEnd + 1e-7) list.push(s);
        }
        list.sort((a, b) => a - b);
        return list;
      }

      /* ── 渐开线形成视图 ── */
      function viewForm() {
        const Rmax = rbForm * Math.sqrt(1 + T_MAX * T_MAX) * 1.08;
        const padX = 26;
        const topPad = 26;
        const bottomPad = 58;
        const availW = c.w - padX * 2;
        const availH = c.h - topPad - bottomPad;
        const s = Math.max(0.01, Math.min(availW, availH) / (2 * Rmax));
        return { s, cx: c.w / 2, cy: topPad + availH / 2 };
      }

      function drawForm() {
        const rb = rbForm;
        const t = formT;
        const v = viewForm();
        const x = v.cx;
        const y = v.cy;
        const sp = (mx, my) => [x + mx * v.s, y - my * v.s];
        const R = rb * v.s;
        const showText = showLabels && !quizKey;
        const O = [x, y];

        // 基圆
        draw.circle(ctx, x, y, R, { color: C.base, width: 1.6, fill: util.rgba(C.base, 0.05) });

        // 完整渐开线（淡虚线预显）
        const ghost = [];
        for (let i = 0; i <= 64; i++) {
          const u = (T_MAX * i) / 64;
          ghost.push(sp(rb * (Math.cos(u) + u * Math.sin(u)), rb * (Math.sin(u) - u * Math.cos(u))));
        }
        draw.polyline(ctx, ghost, { color: C.addendum, width: 1.2, alpha: 0.24, dash: [4, 5] });

        // 已经展开的渐开线
        if (t > 1e-4) {
          const N = Math.max(2, Math.ceil(t * 48));
          const trace = [];
          for (let i = 0; i <= N; i++) {
            const u = (t * i) / N;
            trace.push(sp(rb * (Math.cos(u) + u * Math.sin(u)), rb * (Math.sin(u) - u * Math.cos(u))));
          }
          draw.polyline(ctx, trace, { color: C.addendum, width: 2.8 });
        }

        // 发生线：切点 B，方向 u=(sin t, −cos t)，K = B + rb·t·u
        const B = [rb * Math.cos(t), rb * Math.sin(t)];
        const ux = Math.sin(t);
        const uy = -Math.cos(t);
        const K = [B[0] + rb * t * ux, B[1] + rb * t * uy];
        const L0 = [B[0] - 0.34 * rb * ux, B[1] - 0.34 * rb * uy];
        const L1 = [K[0] + 0.2 * rb * ux, K[1] + 0.2 * rb * uy];
        const Bs = sp(B[0], B[1]);
        const Ks = sp(K[0], K[1]);
        const L0s = sp(L0[0], L0[1]);
        const L1s = sp(L1[0], L1[1]);
        const As = sp(rb, 0);

        // 发生线的延长部分（细线）
        draw.polyline(ctx, [L0s, L1s], { color: util.rgba(C.reference, 0.45), width: 1.3 });
        // 滚过的圆弧 AB（与 BK 等长）
        if (t > 1e-4) strokeMathArc(ctx, x, y, R, 0, t, C.reference, 3.4);
        // 线段 BK
        if (t > 1e-4) {
          draw.arrow(ctx, Bs[0], Bs[1], Ks[0], Ks[1], { color: C.reference, width: 2.6, head: 9 });
        }

        // O→B、O→K
        draw.dashed(ctx, O[0], O[1], Bs[0], Bs[1], { color: util.rgba(C.base, 0.8), width: 1.2, dash: [5, 5] });
        draw.dashed(ctx, O[0], O[1], Ks[0], Ks[1], { color: "rgba(244,236,217,0.5)", width: 1.2, dash: [5, 5] });

        // OB ⟂ BK 的直角标记
        const angO_K = Math.atan2(K[1], K[0]);
        const angV = angO_K + Math.PI / 2; // K 点速度方向（逆时针切向）
        const angN = t + Math.PI / 2; // K→B 法线方向
        if (t > 1e-4) {
          const sz = 0.055 * rb;
          const p1 = [B[0] - Math.cos(t) * sz, B[1] - Math.sin(t) * sz];
          const p2 = [p1[0] + ux * sz, p1[1] + uy * sz];
          const p3 = [B[0] + ux * sz, B[1] + uy * sz];
          draw.polyline(ctx, [sp(p1[0], p1[1]), sp(p2[0], p2[1]), sp(p3[0], p3[1])], {
            color: util.rgba(C.reference, 0.75),
            width: 1.2,
          });
        }

        // K 点速度方向（与 OK 垂直，是 K 点所在圆周的切线方向）
        const vLen = 0.42 * rb;
        const V = [K[0] + vLen * Math.cos(angV), K[1] + vLen * Math.sin(angV)];
        const Vs = sp(V[0], V[1]);
        if (t > 1e-4) {
          draw.arrow(ctx, Ks[0], Ks[1], Vs[0], Vs[1], {
            color: "rgba(255,245,220,0.88)",
            width: 1.9,
            head: 7,
            dash: [5, 4],
          });
          // 压力角 αK：法线（K→B）与速度方向之间的锐角
          strokeMathArc(ctx, Ks[0], Ks[1], 0.21 * R, angV, angN, C.pitch, 2.1);
        }

        // 关键点
        dot(O[0], O[1], 3.2, P.cream, null);
        dot(As[0], As[1], 3.2, C.reference, null);
        dot(Bs[0], Bs[1], 4.2, C.base, null);
        ctx.save();
        ctx.shadowColor = "rgba(255,209,102,0.95)";
        ctx.shadowBlur = 16;
        ctx.beginPath();
        ctx.arc(Ks[0], Ks[1], 6, 0, Math.PI * 2);
        ctx.fillStyle = C.contact;
        ctx.fill();
        ctx.restore();
        draw.circle(ctx, Ks[0], Ks[1], 8.2, { color: "rgba(255,240,180,0.55)", width: 1.2 });

        // 名称标注
        if (showText) {
          tag("O", O[0] - 14, O[1] + 14, P.cream);
          tag("A", As[0] + 4, As[1] + 17, C.reference);
          tag("B", Bs[0] - 2, Bs[1] - 21, C.base);
          tag("K", Ks[0] - 22, Ks[1] - 12, C.contact);
          // 基圆
          const baseAng = util.rad(205);
          const bp = sp(rb * Math.cos(baseAng), rb * Math.sin(baseAng));
          tag("基圆 r_b", bp[0] + Math.cos(baseAng) * 34, bp[1] - Math.sin(baseAng) * 34, C.base);
          // 渐开线
          if (t > 0.85) {
            const uu = t * 0.62;
            const ip = sp(
              rb * (Math.cos(uu) + uu * Math.sin(uu)),
              rb * (Math.sin(uu) - uu * Math.cos(uu)),
            );
            const ia = Math.atan2(rb * (Math.sin(uu) - uu * Math.cos(uu)), rb * (Math.cos(uu) + uu * Math.sin(uu)));
            tag("渐开线", ip[0] + Math.cos(ia) * 32, ip[1] - Math.sin(ia) * 32, C.addendum);
          }
          // 发生线
          tag("发生线", L0s[0] - 10, L0s[1] - 14, C.reference, { align: "right" });
          // 压力角（放在夹角内，半透明底，避免挡住速度方向线）
          if (t > 0.68) {
            const am = (angV + angN) / 2;
            const ap = sp(K[0] + 0.36 * rb * Math.cos(am), K[1] + 0.36 * rb * Math.sin(am));
            tag("α_K", ap[0], ap[1], C.pitch, {
              bg: "rgba(8,20,16,0.55)",
              border: null,
              font: font(10.5, 700),
              padX: 3,
              padY: 1,
            });
          }
          tag("r_K", (O[0] + Ks[0]) / 2 + 12, (O[1] + Ks[1]) / 2 - 12, "rgba(244,236,217,0.72)", {
            font: font(10, 600),
            bg: "rgba(8,20,16,0.62)",
          });
        }

        // 底部公式提示
        const hud = "BK = 弧 AB = r_b·t（纯滚动）  ·  cos α_K = r_b / r_K";
        ctx.save();
        ctx.font = font(11, 500);
        const tw = ctx.measureText(hud).width + 24;
        ctx.restore();
        draw.box(ctx, 12, c.h - 42, tw, 30, {
          radius: 9,
          fill: "rgba(8,20,16,0.78)",
          stroke: "rgba(244,236,217,0.10)",
        });
        draw.label(ctx, hud, 12 + tw / 2, c.h - 27, { color: "rgba(244,236,217,0.66)", font: font(11, 500), bg: null });
      }

      /* ── 齿轮啮合视图 ── */
      /** 啮合视图底部状态栏的行（也用于给齿轮预留底部高度） */
      function buildHudLines(active) {
        const o = op;
        const zmin = Math.max(0, Math.round((2 * HA) / Math.pow(Math.sin(alpha), 2)));
        const bad = [];
        if (z1 < zmin) bad.push("z₁ = " + z1);
        if (z2 < zmin) bad.push("z₂ = " + z2);
        const zminLine = bad.length
          ? "根切提示：" + bad.join("、") + " < z_min = " + zmin + "（展成法加工）"
          : "";
        const lines = [];
        if (o.disengaged) {
          if (aPrime > o.aSep + 1e-9) {
            lines.push(
              "已脱开：a′ = " + util.fmt(aPrime, 2) + " mm > r_a1 + r_a2 = " + util.fmt(o.aSep, 2) + " mm",
            );
            lines.push("两齿顶圆已分离，从动轮停转；可分性不再适用");
          } else {
            lines.push("已脱开：a′ = " + util.fmt(aPrime, 2) + " mm 时啮合线长度降为 0");
            lines.push("从动轮停转；中心距可分性不再适用");
          }
          if (zminLine) lines.push(zminLine);
          return lines;
        }
        const epsT = fmtEps(o.eps);
        if (o.eps > 1 + EPS_TOL) {
          lines.push("ε = " + epsT + " > 1：可连续传动（此刻 " + active.length + " 对齿）");
          lines.push("判据：理论 ε≥1；考虑制造/安装误差要求 ε>1");
        } else if (o.eps >= 1 - EPS_TOL) {
          lines.push("ε = " + epsT + "：理论临界（ε≥1 恰好成立）");
          lines.push("考虑制造/安装误差要求 ε>1");
        } else {
          lines.push("ε = " + epsT + " < 1：不能连续传动");
          lines.push(active.length ? "当前齿面接触，周期内有空档" : "空档内无传力，按空载惯性续转示意");
        }
        const std = aPrime <= o.aStd + 1e-9;
        lines.push(
          std
            ? "a′ = a = " + util.fmt(o.aStd, 2) + " mm（标准中心距：节圆与分度圆重合）"
            : "a′ = " + util.fmt(aPrime, 2) + " mm > a = " + util.fmt(o.aStd, 2) + " mm；接触时传动比不变",
        );
        if (zminLine) lines.push(zminLine);
        if (o.clipped) lines.push("齿廓干涉：实际啮合线被基圆切点 N₁ / N₂ 截短");
        return lines;
      }

      function gearView(hudCount) {
        const topPad = 26;
        // 底部状态栏的行数决定预留高度，避免压住齿轮
        const bottomPad = Math.max(92, 34 + Math.max(1, hudCount || 1) * 17);
        const sidePad = 22;
        const spanX = gearBase.ra1 + aPrime + gearBase.ra2;
        const spanY = 2 * Math.max(gearBase.ra1, gearBase.ra2);
        const availW = c.w - sidePad * 2;
        const availH = c.h - topPad - bottomPad;
        const s = Math.max(0.01, Math.min(availW / spanX, availH / spanY));
        const midX = (aPrime + gearBase.ra2 - gearBase.ra1) / 2;
        return { s, ox: c.w / 2 - midX * s, oy: topPad + availH / 2 };
      }

      function drawMesh() {
        const g = gearBase;
        const o = op;
        const active = getActiveContacts();
        const hudLines = buildHudLines(active);
        const v = gearView(hudLines.length);
        const s = v.s;
        const X = (mx) => v.ox + mx * s;
        const Y = (my) => v.oy - my * s;
        const cy = v.oy;
        const showText = showLabels && !quizKey;

        // 从动轮转角使用独立状态 theta2Now：正常啮合时与主动轮同步，脱开后停转（由 solveOp 维护）
        const theta2 = theta2Now;
        const ang1 = -Math.PI / (2 * z1) + theta;
        // 外啮合时，从动轮在节点 P 与主动轮相啮合的是上侧齿廓，
        // 其齿 0 的中线初始位于 π − π/(2z₂)（在连心线下方半个齿厚处）。
        const ang2 = Math.PI - Math.PI / (2 * z2) + theta2;

        /* 齿轮本体（用局部坐标变换绘制，保证与转角一致） */
        function drawBody(centerX, outline, angle, color, stroke, ra) {
          ctx.save();
          ctx.translate(X(centerX), cy);
          ctx.scale(s, -s);
          ctx.rotate(angle);
          ctx.beginPath();
          ctx.moveTo(outline[0][0], outline[0][1]);
          for (let i = 1; i < outline.length; i++) ctx.lineTo(outline[i][0], outline[i][1]);
          ctx.closePath();
          const grad = ctx.createLinearGradient(0, ra, 0, -ra);
          grad.addColorStop(0, util.rgba(color, 0.32));
          grad.addColorStop(0.55, util.rgba(color, 0.15));
          grad.addColorStop(1, util.rgba(color, 0.05));
          ctx.fillStyle = grad;
          ctx.fill();
          ctx.lineJoin = "round";
          ctx.lineCap = "round";
          ctx.strokeStyle = stroke;
          ctx.lineWidth = 1.35 / s;
          ctx.stroke();
          ctx.restore();
        }
        drawBody(0, g.outline1, ang1, C.gear1, "rgba(165,194,255,0.92)", g.ra1);
        drawBody(aPrime, g.outline2, ang2, C.gear2, "rgba(150,235,205,0.9)", g.ra2);

        /* 中心孔与转向箭头 */
        function drawHub(centerX, rmm, driver) {
          const bx = X(centerX);
          const br = Math.max(10, rmm * 0.19 * s);
          draw.circle(ctx, bx, cy, br, { color: "rgba(244,236,217,0.32)", width: 1.2, fill: "rgba(9,22,18,0.94)" });
          draw.circle(ctx, bx, cy, br * 0.66, { color: "rgba(244,236,217,0.10)", width: 1 });
          const ar = Math.max(7.5, br * 0.5);
          if (driver) rotationArc(bx, cy, ar, util.rad(205), util.rad(338), "rgba(244,236,217,0.62)", 1.8);
          else
            rotationArc(
              bx,
              cy,
              ar,
              util.rad(155),
              util.rad(22),
              o.disengaged ? "rgba(244,236,217,0.2)" : "rgba(244,236,217,0.62)",
              1.8,
            );
        }
        drawHub(0, g.r1, true);
        drawHub(aPrime, g.r2, false);

        /* 各圆 */
        function circleAt(cxmm, rmm, color, width, dash) {
          draw.circle(ctx, X(cxmm), cy, Math.max(0.5, rmm * s), { color, width, dash });
        }
        function pair(rmm1, rmm2, color, width, dash) {
          circleAt(0, rmm1, color, width, dash);
          circleAt(aPrime, rmm2, color, width, dash);
        }
        pair(g.rf1, g.rf2, util.rgba(C.root, 0.62), 1.05, [2, 4]);
        pair(g.ra1, g.ra2, util.rgba(C.addendum, 0.86), 1.35, null);
        pair(g.rb1, g.rb2, util.rgba(C.base, 0.9), 1.45, [4, 4]);
        pair(g.r1, g.r2, util.rgba(C.reference, 0.95), 1.55, null);
        pair(o.rho1, o.rho2, C.pitch, 2.3, [10, 6]);

        /* 连心线 */
        draw.dashed(ctx, X(-g.ra1 * 0.25), cy, X(aPrime + g.ra2 * 0.25), cy, {
          color: "rgba(244,236,217,0.2)",
          width: 1,
          dash: [6, 6],
        });

        /* 啮合线 N1N2 与节点 P */
        const Ppt = { x: o.rho1, y: 0 };
        const dvec = { x: Math.sin(o.alphaP), y: Math.cos(o.alphaP) };
        const lp = (sVal) => [X(Ppt.x + sVal * dvec.x), Y(Ppt.y + sVal * dvec.y)];
        const pP = lp(0);
        const pN1 = lp(o.sN1);
        const pN2 = lp(o.sN2);
        const pB1 = lp(o.sB1);
        const pB2 = lp(o.sB2);
        // 理论啮合线（两端略延长）
        draw.polyline(ctx, [lp(o.sN1 - 16 / s), pN1], { color: util.rgba(C.action, 0.32), width: 1.4 });
        draw.polyline(ctx, [pN2, lp(o.sN2 + 16 / s)], { color: util.rgba(C.action, 0.32), width: 1.4 });
        draw.polyline(ctx, [pN1, pN2], { color: util.rgba(C.action, 0.85), width: 1.6 });

        // 实际啮合线：按该处同时啮合的齿对数着色（齿数过少时被 N1/N2 截短）
        const hasPath = !o.disengaged && o.gAlpha > 1e-6;
        const pS = lp(o.sStart);
        const pE = lp(o.sEnd);
        if (o.clipped) {
          // 被基圆切点截掉的 B1B2 余段：这里没有渐开线，不能接触
          draw.polyline(ctx, [pB2, pS], { color: util.rgba(P.red, 0.5), width: 1.5, dash: [3, 4] });
          draw.polyline(ctx, [pE, pB1], { color: util.rgba(P.red, 0.5), width: 1.5, dash: [3, 4] });
        }
        if (hasPath && o.eps >= 1) {
          const nBase = Math.max(1, Math.floor(o.eps + 1e-9));
          const high = Math.max(0, o.gAlpha - nBase * o.pb); // 两端同时多一对齿的区段
          draw.polyline(ctx, [pS, pE], { color: util.rgba(contactColor(nBase), 0.96), width: 5.6 });
          if (high > 1e-9) {
            draw.polyline(ctx, [pS, lp(o.sStart + high)], {
              color: util.rgba(contactColor(nBase + 1), 0.97),
              width: 5.6,
            });
            draw.polyline(ctx, [lp(o.sEnd - high), pE], {
              color: util.rgba(contactColor(nBase + 1), 0.97),
              width: 5.6,
            });
          }
        } else if (hasPath) {
          draw.polyline(ctx, [pS, pE], { color: util.rgba(P.red, 0.95), width: 5.6 });
        }
        if (hasPath) {
          // 实际接触段的两个端点
          dot(pS[0], pS[1], 3.2, o.eps >= 1 ? contactColor(1) : P.red, null);
          dot(pE[0], pE[1], 3.2, o.eps >= 1 ? contactColor(1) : P.red, null);
        }

        // 节点 P、切点 N1/N2
        dot(pN1[0], pN1[1], 3.6, C.base, null);
        dot(pN2[0], pN2[1], 3.6, C.base, null);
        dot(pP[0], pP[1], 5, C.contact, "rgba(255,210,110,0.95)");
        draw.circle(ctx, pP[0], pP[1], 8.5, { color: util.rgba(C.pitch, 0.75), width: 1.3 });

        // 工作压力角 α′：过 P 的节圆公切线（竖直线）与啮合线的夹角
        const tanR = Math.max(30, Math.min(44, 0.12 * Math.min(g.ra1, g.ra2) * s + 20));
        draw.dashed(ctx, pP[0], pP[1] - tanR - 26, pP[0], pP[1] + 12, {
          color: "rgba(244,236,217,0.32)",
          width: 1,
          dash: [4, 4],
        });
        const aStart = -Math.PI / 2;
        const aEnd = o.alphaP - Math.PI / 2;
        ctx.save();
        ctx.strokeStyle = C.pitch;
        ctx.lineWidth = 2;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.arc(pP[0], pP[1], tanR, aStart, aEnd, false);
        ctx.stroke();
        ctx.restore();

        // 接触点：随齿轮转动沿啮合线移动
        active.forEach((sVal) => {
          const pt = lp(sVal);
          ctx.save();
          ctx.shadowColor = "rgba(255,230,150,0.95)";
          ctx.shadowBlur = 18;
          ctx.beginPath();
          ctx.arc(pt[0], pt[1], 9.5, 0, Math.PI * 2);
          ctx.fillStyle = "rgba(255,225,140,0.22)";
          ctx.fill();
          ctx.beginPath();
          ctx.arc(pt[0], pt[1], 5.6, 0, Math.PI * 2);
          ctx.fillStyle = C.contact;
          ctx.fill();
          ctx.restore();
          draw.circle(ctx, pt[0], pt[1], 8.4, { color: "rgba(255,244,205,0.65)", width: 1.2 });
        });

        // 名称标注
        if (showText) {
          tag("O₁", X(0), cy, P.cream, { font: font(10, 600), bg: null, border: null, padX: 0, padY: 0 });
          tag("O₂", X(aPrime), cy, P.cream, { font: font(10, 600), bg: null, border: null, padX: 0, padY: 0 });
          // 沿啮合线法向（屏幕左上方向）交替放置各点名称，避开线的本身
          const nx = -Math.cos(o.alphaP);
          const ny = -Math.sin(o.alphaP);
          tag("P", pP[0] + 22, pP[1] + 10, C.pitch);
          if (!o.disengaged) {
            tag("N₁", pN1[0] - nx * 21, pN1[1] - ny * 21, C.base);
            tag("B₂", pB2[0] + nx * 21, pB2[1] + ny * 21, C.singleZone);
            tag("B₁", pB1[0] - nx * 21, pB1[1] - ny * 21, C.singleZone);
            tag("N₂", pN2[0] + nx * 21, pN2[1] + ny * 21, C.base);
            // α′ 标签：放在夹角平分线方向、圆弧外侧
            const am = (aStart + aEnd) / 2;
            tag("α′", pP[0] + Math.cos(am) * (tanR + 9), pP[1] + Math.sin(am) * (tanR + 9), C.pitch, {
              font: font(12, 700),
            });
          }
        }

        // 脱开时在节点附近给出醒目的状态提示（不依赖“显示标注”开关）
        if (!quizKey && o.disengaged) {
          tag("已脱开 · 无齿廓接触", pP[0], pP[1] - 36, P.red, { font: font(12, 700) });
        }

        // 底部状态
        if (!quizKey) {
          const lines = hudLines;
          ctx.save();
          ctx.font = font(11, 500);
          let tw = 0;
          lines.forEach((ln) => {
            tw = Math.max(tw, ctx.measureText(ln).width);
          });
          ctx.restore();
          const bw = Math.min(c.w - 24, tw + 26);
          const bh = lines.length * 17 + 18;
          draw.box(ctx, 12, c.h - 12 - bh, bw, bh, {
            radius: 10,
            fill: "rgba(8,20,16,0.8)",
            stroke: "rgba(244,236,217,0.10)",
          });
          lines.forEach((ln, i) => {
            draw.label(ctx, ln, 25, c.h - 12 - bh + 19 + i * 17, {
              color:
                i >= (o.disengaged ? 0 : 3)
                  ? "rgba(255,178,142,0.92)"
                  : i === 0
                    ? "rgba(244,236,217,0.82)"
                    : "rgba(244,236,217,0.58)",
              font: font(11, i === 0 ? 600 : 500),
              bg: null,
              align: "left",
            });
          });
        }

        // 自测高亮：只留下被问到的对象，全部名称已在上面隐藏
        if (quizKey) {
          const hl = C.highlight;
          ctx.save();
          ctx.shadowColor = "rgba(255,226,122,0.9)";
          ctx.shadowBlur = 18;
          ctx.strokeStyle = hl;
          ctx.fillStyle = hl;
          ctx.lineCap = "round";
          const glowCircle = (cxpx, cypx, rpx, w) => {
            ctx.lineWidth = w;
            ctx.beginPath();
            ctx.arc(cxpx, cypx, Math.max(1, rpx), 0, Math.PI * 2);
            ctx.stroke();
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.arc(cxpx, cypx, Math.max(1, rpx) + 7, 0, Math.PI * 2);
            ctx.stroke();
          };
          const glowDot = (px, py, r) => {
            ctx.beginPath();
            ctx.arc(px, py, r, 0, Math.PI * 2);
            ctx.fill();
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.arc(px, py, r + 8, 0, Math.PI * 2);
            ctx.stroke();
          };
          if (quizKey === "base" || quizKey === "reference" || quizKey === "pitch" || quizKey === "addendum" || quizKey === "dedendum") {
            const set =
              quizKey === "base"
                ? [g.rb1, g.rb2]
                : quizKey === "reference"
                  ? [g.r1, g.r2]
                  : quizKey === "pitch"
                    ? [o.rho1, o.rho2]
                    : quizKey === "addendum"
                      ? [g.ra1, g.ra2]
                      : [g.rf1, g.rf2];
            glowCircle(X(0), cy, set[0] * s, 4.6);
            glowCircle(X(aPrime), cy, set[1] * s, 4.6);
          } else if (quizKey === "action") {
            ctx.lineWidth = 4.8;
            ctx.beginPath();
            ctx.moveTo(pN1[0], pN1[1]);
            ctx.lineTo(pN2[0], pN2[1]);
            ctx.stroke();
            glowDot(pN1[0], pN1[1], 5);
            glowDot(pN2[0], pN2[1], 5);
          } else if (quizKey === "actual") {
            ctx.lineWidth = 6.2;
            ctx.beginPath();
            ctx.moveTo(pB2[0], pB2[1]);
            ctx.lineTo(pB1[0], pB1[1]);
            ctx.stroke();
            glowDot(pB2[0], pB2[1], 5);
            glowDot(pB1[0], pB1[1], 5);
          } else if (quizKey === "pitchPoint") {
            glowCircle(pP[0], pP[1], 13, 4.4);
            ctx.beginPath();
            ctx.arc(pP[0], pP[1], 7, 0, Math.PI * 2);
            ctx.fill();
          } else if (quizKey === "pressureAngle") {
            // 两条边：过 P 的竖直公切线 + 啮合线；夹角 α′
            const drx = Math.sin(o.alphaP);
            const dry = -Math.cos(o.alphaP);
            ctx.lineWidth = 4;
            ctx.beginPath();
            ctx.moveTo(pP[0], pP[1] - tanR - 34);
            ctx.lineTo(pP[0], pP[1] + 10);
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(pP[0] - drx * 26, pP[1] - dry * 26);
            ctx.lineTo(pP[0] + drx * 66, pP[1] + dry * 66);
            ctx.stroke();
            ctx.lineWidth = 4.2;
            ctx.beginPath();
            ctx.arc(pP[0], pP[1], tanR, -Math.PI / 2, o.alphaP - Math.PI / 2, false);
            ctx.stroke();
            ctx.beginPath();
            ctx.arc(pP[0], pP[1], 6.5, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
        }
      }

      function drawAll() {
        if (!c.w || !c.h || !gearBase) return;
        c.begin();
        if (mode === "form") drawForm();
        else drawMesh();
      }

      /* ── 初始化 ── */
      updateUndercut();
      updateReadouts();
      syncModeUI();
      c.onResize = () => {
        drawAll();
      };
      drawAll();

      function frameLoop(now) {
        if (destroyed) return;
        const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
        last = now;
        const speed = playback.state.speed || 1;
        if (playback.state.playing) {
          if (mode === "form") {
            if (formHold > 0) {
              formHold -= dt;
              if (formHold <= 0) {
                formHold = 0;
                formT = 0;
              }
            } else {
              formT += dt * FORM_RATE * speed;
              if (formT >= T_MAX) {
                formT = T_MAX;
                formHold = 0.9;
              }
            }
            drawAll();
            updateReadouts();
          } else {
            theta += dt * MESH_RATE * speed;
            // 用模运算把角度限制在合理范围，避免长时间运行精度下降
            theta = util.mod(theta, (2 * Math.PI) / z1);
            // 只有仍处于啮合时才带动从动轮；脱开后从动轮保持 theta2Now 不变
            if (!op.disengaged) theta2Now = -(z1 / z2) * theta + op.centerPhase;
            drawAll();
            updateContactReadouts();
          }
        }
        raf = requestAnimationFrame(frameLoop);
      }
      raf = requestAnimationFrame(frameLoop);

      return {
        destroy() {
          destroyed = true;
          cancelAnimationFrame(raf);
          if (quiz.active) quiz.close();
          c.destroy();
        },
      };
    },
  });
})();
