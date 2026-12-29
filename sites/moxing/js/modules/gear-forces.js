/*!
 * 齿轮与蜗杆的空间受力 — 3D 模型
 *
 * 模式：直齿圆柱齿轮 / 斜齿圆柱齿轮 / 蜗杆–蜗轮（主动轮或蜗杆受力，从动件反作用在卡片中给出）。
 *
 * 坐标约定（与画面里的 x / y / z 轴一致）：
 *   直齿 / 斜齿：主动轮轴为 z 轴，主动轮中心在原点，两轮在主动轮顶部 P = (0, R, 0) 外啮合；
 *                转向按从 +z 端（默认朝向观察者）看向原点判定，逆时针为正。
 *   蜗杆–蜗轮：蜗杆轴为 x 轴、蜗轮轴为 z 轴，蜗杆在蜗轮正下方，接触点在原点；
 *                蜗杆转向从 +x 端看，蜗轮转向从 +z 端看。
 *
 * 受力关系（α = αn = 20°）：
 *   直齿：Ft1 = 2T1/d1，Fr1 = Ft1 tanα，Fa1 = 0；
 *   斜齿：Ft1 = 2T1/d1，Fr1 = Ft1 tanαn / cosβ，Fa1 = Ft1 tanβ；
 *   蜗杆：Ft1 = 2T1/d1 = Fa2，Fa1 = Ft2 = 2T2/d2，Fr1 = Fr2 = Ft2 tanα。
 *
 * 方向规则：
 *   主动轮在啮合点的圆周力 Ft1 与它的运动方向相反，径向力 Fr1 沿半径指向主动轮中心（外啮合）；
 *   轴向力 Fa1：主动轮左旋用左手、右旋用右手，四指顺着转向（从轴的正端看），拇指指向 Fa1；
 *   蜗轮啮合点的切向力 Ft2 = −Fa1，由此定出蜗轮转向（与课本“四指顺蜗杆转向，拇指反向即蜗轮
 *   啮合点线速度方向”的右手定则一致）。
 *
 * 示意说明：螺旋线、螺纹线、转向圆弧以及动画转速均为示意（螺旋线随 β / γ 改变倾斜程度），
 * 力的数值、方向与公式是精确的。γ 不直接进入 Ft1、Fa1、Fr1 的大小公式（它们由 T1、d1、T2、d2
 * 直接计算），但决定同一蜗杆传动的效率与 T2：
 *   η = (T2/T1)(d1/d2) tanγ ≤ 1（能量守恒；T2 与 T1 是同一对蜗杆–蜗轮上的转矩）；
 *   默认按目标 η0 = 0.80 联动：T2 = η0·T1·(d2/d1)/tanγ，保证输入自洽；
 *   手动独立给定 T2 时，若算出 η > 1，界面给出“超界警告”，提示这组参数不可能属于同一传动。
 * 分力公式（Ft1 = 2T1/d1、Fa1 = Ft2 = 2T2/d2、Fr1 = Fa1 tanα）保持不变，仅在蜗杆模式下做上述校核。
 */
(function () {
  "use strict";

  const TAU = Math.PI * 2;
  const ALPHA = (20 * Math.PI) / 180;
  const ETA_LINK = 0.8; // 蜗杆模式默认联动的目标效率（模型设定值，用于反算 T2）
  const T2_MIN = 50; // 手动 T2 滑块下限（保证总能调到 η ≤ 1 的自洽区）
  const T2_MAX = 3000;
  const FONT = '"Segoe UI", "Microsoft YaHei", "PingFang SC", sans-serif';
  const C = {
    ft: "#ff7a45",
    fr: "#6bc7e8",
    fa: "#b69cff",
    hi: "#ffe08a",
    cream: "#f4ecd9",
    dim: "#667a72",
    axisX: "#e2a487",
    axisY: "#9cc9a8",
    axisZ: "#9fb4e8",
    amber: "#f2b84b",
  };
  const MODE_LABEL = { spur: "直齿圆柱齿轮", helix: "斜齿圆柱齿轮", worm: "蜗杆–蜗轮" };
  const MODE_OPTIONS = [
    ["直齿圆柱齿轮", "spur"],
    ["斜齿圆柱齿轮", "helix"],
    ["蜗杆–蜗轮", "worm"],
  ];
  const MODE_TITLE = { spur: "直齿圆柱齿轮", helix: "斜齿圆柱齿轮", worm: "蜗杆–蜗轮" };

  const QUIZ_ITEMS = [
    {
      key: "ft",
      label: "圆周力 Ft（切向力）",
      detail: "Ft 沿分度圆切线方向，与主动轮在啮合点的运动方向相反；Ft = 2T1/d1，是传递转矩的力。",
    },
    {
      key: "fr",
      label: "径向力 Fr",
      detail: "Fr 沿半径指向主动轮中心（外啮合）；直齿 Fr = Ft·tanα，斜齿 Fr = Ft·tanαn/cosβ。",
    },
    {
      key: "fa",
      label: "轴向力 Fa",
      detail: "Fa 沿轴线方向；斜齿 Fa = Ft·tanβ，蜗杆 Fa1 = Ft2 = 2T2/d2。主动轮左旋用左手、右旋用右手，四指顺转向，拇指指向 Fa。",
    },
    {
      key: "hand",
      label: "轮齿旋向 / 螺旋线（右旋、左旋）",
      detail: "把轴线竖直，螺旋线向右升高为右旋，向左升高为左旋；蜗杆右旋用右手、左旋用左手判定 Fa1。",
    },
    {
      key: "rot",
      label: "主动轮的转向",
      detail: "转向按从轴的正端看向原点判定；主动轮 Ft 与它在啮合点的运动方向相反，从动轮转向与 Ft 同向。",
    },
  ];

  /* ───────────────────────── 受力计算（纯函数） ───────────────────────── */

  function solve(s) {
    const tanA = Math.tan(ALPHA);
    const beta = (s.beta * Math.PI) / 180;
    const r = { mode: s.mode, rot: s.rot, hand: s.hand };
    if (s.mode === "worm") {
      const ft1 = (2 * s.T1 * 1000) / s.d1;
      const fa1 = (2 * s.T2 * 1000) / s.d2; // = Ft2
      const fr1 = fa1 * tanA;
      // 同一蜗杆传动的能量守恒校核：η = 输出功率 / 输入功率 = (T2 ω2)/(T1 ω1)
      // 蜗杆副运动学给出 ω2/ω1 = (d1/d2) tanγ，所以 η = (T2/T1)(d1/d2)tanγ，必须 ≤ 1。
      r.eta = (s.T2 / s.T1) * (s.d1 / s.d2) * Math.tan((s.gamma * Math.PI) / 180);
      r.forces = { ft: ft1, fr: fr1, fa: fa1 };
      r.raw = { ft1, fa1, fr1 };
      r.dir = { ft: [0, 0, -s.rot], fr: [0, -1, 0], fa: [s.hand * s.rot, 0, 0] };
      r.ftDir = r.dir.ft;
      r.frDir = r.dir.fr;
      r.faDir = r.dir.fa;
      r.wheelRot = -s.hand * s.rot; // 蜗轮转向（绕 +z，逆时针为正）
      r.mateRot = r.wheelRot;
      r.mateAxis = "+z";
      // 从动蜗轮受力（与蜗杆对应力反向）：Ft2 = −Fa1，Fa2 = −Ft1，Fr2 = −Fr1
      r.reactions = { ft: fa1, fa: ft1, fr: fr1 };
      r.reactDir = { ft: [-s.hand * s.rot, 0, 0], fa: [0, 0, s.rot], fr: [0, 1, 0] };
      r.turnLabel = "蜗轮转向（从 +z 端看）";
      r.forceLabels = { ft: "圆周力 Ft1（蜗杆）", fr: "径向力 Fr1（蜗杆）", fa: "轴向力 Fa1（蜗杆）" };
    } else {
      const ft = (2 * s.T1 * 1000) / s.d1;
      const fr = s.mode === "spur" ? ft * tanA : (ft * tanA) / Math.cos(beta);
      const fa = s.mode === "spur" ? 0 : ft * Math.tan(beta);
      r.forces = { ft, fr, fa };
      r.raw = { ft1: ft, ft, fr, fa };
      r.dir = { ft: [s.rot, 0, 0], fr: [0, -1, 0], fa: [0, 0, s.hand * s.rot] };
      r.ftDir = r.dir.ft;
      r.frDir = r.dir.fr;
      r.faDir = r.dir.fa;
      r.mateRot = -s.rot; // 外啮合从动轮与主动轮反向（同绕 +z）
      r.mateAxis = "+z";
      r.reactions = { ft, fa, fr };
      r.reactDir = { ft: [-s.rot, 0, 0], fa: [0, 0, -s.hand * s.rot], fr: [0, 1, 0] };
      r.turnLabel = "从动轮转向（从 +z 端看）";
      r.forceLabels = { ft: "圆周力 Ft1", fr: "径向力 Fr1", fa: "轴向力 Fa1" };
    }
    return r;
  }

  function dirLabel(v) {
    if (v[0] > 0.5) return "+x";
    if (v[0] < -0.5) return "−x";
    if (v[1] > 0.5) return "+y";
    if (v[1] < -0.5) return "−y";
    if (v[2] > 0.5) return "+z";
    if (v[2] < -0.5) return "−z";
    return "—";
  }
  function numN(v) {
    return Math.round(v)
      .toString()
      .replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  }
  function kN(v) {
    return (v / 1000).toFixed(2);
  }
  function fmtT2(v) {
    const r = Math.round(v * 10) / 10;
    return Math.abs(r - Math.round(r)) < 1e-9 ? String(Math.round(r)) : r.toFixed(1);
  }
  function forceLen(F) {
    return Math.max(0.22, Math.min(1.3, 0.24 + 0.007 * Math.sqrt(Math.max(0, F))));
  }
  function rotWord(sign) {
    return sign > 0 ? "逆时针" : "顺时针";
  }
  function handWord(sign) {
    return sign > 0 ? "右旋" : "左旋";
  }

  Lab.register({
    id: "gear-forces",
    chapter: 6,
    priority: 14,
    title: "齿轮与蜗杆的空间受力",
    subtitle: "把圆周力 F_t、径向力 F_r、轴向力 F_a 放回三维坐标系，看清旋向、转向与力的方向。",
    type: "3D 模型",
    stars: 5,
    page: "教材第 6 章 · §6-5 斜齿 / §6-9 蜗杆（第 183–199 页）",
    tags: ["Ft 圆周力", "Fr 径向力", "Fa 轴向力", "旋向与转向", "左右手定则"],
    render(mount, Lab) {
      const { ui, util, g3, Three } = Lab;

      mount.innerHTML = `
        <div class="workbench wb-gearforce">
          <section class="stage-panel">
            <div class="stage-topbar">
              <div class="stage-heading">
                <div class="stage-title" data-stage-title>斜齿圆柱齿轮 · 主动轮 1 受力</div>
                <div class="stage-subtitle">拖动旋转 · 滚轮缩放 · 双击复位；参数改变时三维力矢量实时更新</div>
              </div>
              <div class="stage-tools" data-tools></div>
            </div>
            <div class="canvas-wrap is-tall" data-stage>
              <span class="stage-tag"><i></i><span data-stage-tag-text>3D 受力 · 斜齿</span></span>
            </div>
            <div class="stage-caption" data-caption></div>
          </section>
          <aside class="control-panel">
            <div class="panel-heading"><strong>控制台</strong><span>LIVE</span></div>
            <div class="control-scroll">
              <section class="control-section">
                <h4 class="control-heading">传动类型</h4>
                <div data-mode></div>
              </section>
              <section class="control-section">
                <h4 class="control-heading">载荷与分度圆直径</h4>
                <div class="gf-pair">
                  <div data-t1></div>
                  <div data-d1></div>
                </div>
                <div class="gf-pair" data-worm-pair>
                  <div data-t2></div>
                  <div data-d2></div>
                </div>
                <div data-t2-mode></div>
                <div class="gf-consistency" data-consistency hidden></div>
              </section>
              <section class="control-section">
                <h4 class="control-heading">几何 · 转向 · 旋向</h4>
                <div data-beta></div>
                <div data-gamma></div>
                <div data-turn></div>
                <div data-hand></div>
              </section>
              <section class="control-section">
                <h4 class="control-heading">实时读数</h4>
                <div class="readout-grid" data-readouts></div>
                <p class="gf-readout-note" data-readout-note></p>
              </section>
            </div>
          </aside>
          <div class="gf-strip" aria-label="受力公式、方向判据与从动件反作用">
            <article class="gf-card">
              <h4>主动轮受力 · 公式</h4>
              <div class="gf-lines" data-card-formulas></div>
            </article>
            <article class="gf-card">
              <h4>方向判据 · 左右手定则</h4>
              <div class="gf-lines" data-card-rule></div>
            </article>
            <article class="gf-card">
              <h4>从动件反作用 · 牛顿第三定律</h4>
              <div class="gf-lines" data-card-react></div>
            </article>
          </div>
        </div>`;

      const root = mount.querySelector(".wb-gearforce");
      const stageEl = root.querySelector("[data-stage]");
      const toolsEl = root.querySelector("[data-tools]");
      const stageTitleEl = root.querySelector("[data-stage-title]");
      const tagTextEl = root.querySelector("[data-stage-tag-text]");
      const captionEl = root.querySelector("[data-caption]");
      const modeHost = root.querySelector("[data-mode]");
      const t1Host = root.querySelector("[data-t1]");
      const d1Host = root.querySelector("[data-d1]");
      const t2Host = root.querySelector("[data-t2]");
      const d2Host = root.querySelector("[data-d2]");
      const wormPair = root.querySelector("[data-worm-pair]");
      const t2ModeHost = root.querySelector("[data-t2-mode]");
      const consistencyEl = root.querySelector("[data-consistency]");
      const betaHost = root.querySelector("[data-beta]");
      const gammaHost = root.querySelector("[data-gamma]");
      const turnHost = root.querySelector("[data-turn]");
      const handHost = root.querySelector("[data-hand]");
      const readoutHost = root.querySelector("[data-readouts]");
      const readoutNote = root.querySelector("[data-readout-note]");
      const formulasEl = root.querySelector("[data-card-formulas]");
      const ruleEl = root.querySelector("[data-card-rule]");
      const reactEl = root.querySelector("[data-card-react]");

      let mode = "helix";
      let T1 = 200;
      let d1 = 80;
      let T2 = 1000;
      let d2 = 240;
      let betaDeg = 15;
      let gammaDeg = 15;
      let rot = 1; // +1 逆时针（从所标轴的正端看），−1 顺时针
      let hand = 1; // +1 右旋，−1 左旋
      let t2Linked = true; // 蜗杆模式：默认按目标效率 η0 = ETA_LINK 联动 T2
      let gearAngle = 0;
      let wormAngle = 0;
      let wheelAngle = 0;
      let quizKey = null;
      let quizModeBackup = null;
      let dirty = true;
      let destroyed = false;
      let raf = 0;
      let lastT = 0;
      let k = solve({ mode, T1, d1, T2, d2, beta: betaDeg, gamma: gammaDeg, rot, hand });

      const GEAR_RATE = 0.55; // 画面角速度 rad/s（示意）
      const WORM_RATE = 1.0;
      const WHEEL_FACTOR = 0.14;

      /* ───────────────────────── 控件 ───────────────────────── */

      const playback = ui.playback(toolsEl, { playing: true, speed: 1, speeds: [0.25, 0.5, 1, 2] });

      const resetViewBtn = document.createElement("button");
      resetViewBtn.type = "button";
      resetViewBtn.className = "tool-btn";
      resetViewBtn.textContent = "重置视角";
      resetViewBtn.title = "重置视角（也可以双击画面）";
      resetViewBtn.addEventListener("click", () => scene.resetView());
      toolsEl.appendChild(resetViewBtn);

      const modeSeg = ui.segmented(modeHost, {
        label: "选择传动类型",
        options: MODE_OPTIONS,
        value: "helix",
        onChange(v) {
          mode = v;
          updateUI();
        },
      });
      modeSeg.set("helix");

      const t1Slider = ui.slider(t1Host, {
        label: "转矩 T1",
        min: 50,
        max: 500,
        step: 10,
        value: 200,
        unit: "N·m",
        decimals: 0,
        onInput(v) {
          T1 = v;
          updateUI();
        },
      });
      const d1Slider = ui.slider(d1Host, {
        label: "直径 d1",
        min: 40,
        max: 160,
        step: 5,
        value: 80,
        unit: "mm",
        decimals: 0,
        onInput(v) {
          d1 = v;
          updateUI();
        },
      });
      const t2Slider = ui.slider(t2Host, {
        label: "蜗轮转矩 T2",
        min: T2_MIN,
        max: T2_MAX,
        step: 50,
        value: 1000,
        unit: "N·m",
        decimals: 0,
        onInput(v) {
          T2 = v;
          updateUI();
        },
      });
      const d2Slider = ui.slider(d2Host, {
        label: "蜗轮直径 d2",
        min: 120,
        max: 400,
        step: 10,
        value: 240,
        unit: "mm",
        decimals: 0,
        onInput(v) {
          d2 = v;
          updateUI();
        },
      });
      // 蜗杆模式专用：T2 的取法。默认按目标效率 η0 联动，保证 T1、d1、T2、d2、γ 属于同一传动；
      // 切到“手动独立”后可以自由给定 T2，界面会实时做 η ≤ 1 的能量守恒校核并给出超界警告。
      const t2ModeSeg = ui.segmented(t2ModeHost, {
        label: "蜗轮转矩 T₂ 的取法",
        options: [
          ["按 η = 0.80 联动", "link"],
          ["手动独立", "manual"],
        ],
        value: "link",
        onChange(v) {
          t2Linked = v === "link";
          if (!t2Linked) {
            // 从联动切到手动：把联动值落到手动滑块的步长与量程内
            T2 = util.clamp(50 * Math.round(T2 / 50), T2_MIN, T2_MAX);
            t2Slider.set(T2, false);
          }
          updateUI();
        },
      });
      t2ModeSeg.set("link");
      const betaSlider = ui.slider(betaHost, {
        label: "螺旋角 β",
        min: 8,
        max: 30,
        step: 1,
        value: 15,
        unit: "°",
        decimals: 0,
        onInput(v) {
          betaDeg = v;
          updateUI();
        },
      });
      const gammaSlider = ui.slider(gammaHost, {
        label: "导程角 γ",
        min: 5,
        max: 30,
        step: 1,
        value: 15,
        unit: "°",
        decimals: 0,
        onInput(v) {
          gammaDeg = v;
          updateUI();
        },
      });

      const turnSeg = ui.segmented(turnHost, {
        label: "主动轮转向（从 +z 端看）",
        options: [
          ["逆时针", 1],
          ["顺时针", -1],
        ],
        value: 1,
        onChange(v) {
          rot = Number(v);
          updateUI();
        },
      });
      turnSeg.set(1);

      const handSeg = ui.segmented(handHost, {
        label: "轮齿旋向（主动轮）",
        options: [
          ["右旋", 1],
          ["左旋", -1],
        ],
        value: 1,
        onChange(v) {
          hand = Number(v);
          updateUI();
        },
      });
      handSeg.set(1);

      const rFt = ui.readout(readoutHost, { label: "圆周力 Ft1", unit: "kN", value: "0.00" });
      const rFr = ui.readout(readoutHost, { label: "径向力 Fr1", unit: "kN", value: "0.00" });
      const rFa = ui.readout(readoutHost, { label: "轴向力 Fa1", unit: "kN", value: "0.00" });
      const rTurn = ui.readout(readoutHost, { label: "从动轮转向（从 +z 端看）", value: "—" });

      /* ───────────────────────── 3D 画布 ───────────────────────── */

      const c = Lab.mountCanvas(stageEl, { label: "齿轮与蜗杆空间受力三维模型，可拖动旋转、滚轮缩放" });
      const scene = new Three(c, {
        yaw: -0.62,
        pitch: 0.36,
        zoom: 1,
        scale: 1,
        cameraDist: 7.2,
        focal: 7.2,
        light: [0.38, 0.76, 0.6],
      });

      c.onResize = () => {
        applyScale();
        scene.render();
      };

      /**
       * 画面缩放与“自测让位”：
       *   ≥ 901px：自测浮层用固定定位放到页面右侧（画布外），画面不动；
       *   721–900px：浮层仍在画布右上，把模型移到左下并缩小；
       *   ≤ 720px：浮层在画布底部，把模型移到上方并缩小。
       * 这样无论哪种布局，高亮的力矢量/旋向线/转向箭头都不会被题目面板盖住。
       */
      function applyScale() {
        const w = c.w || 640;
        const h = c.h || 480;
        const m = Math.min(w, h);
        const base = util.clamp(m / 580, 0.86, 1.0);
        const normal = base * (mode === "worm" ? 0.98 : 1.18);
        const quiz = !!quizKey;
        if (!quiz) {
          scene.panX = 0;
          scene.panY = 0;
          scene.scale = normal;
          return;
        }
        const vw = window.innerWidth || 1440;
        if (vw > 900) {
          scene.panX = 0;
          scene.panY = 0;
          scene.scale = normal;
        } else if (vw > 720) {
          scene.panX = -w * 0.27;
          scene.panY = h * 0.08;
          scene.scale = normal * 0.72;
        } else {
          scene.panX = 0;
          scene.panY = -h * 0.24;
          scene.scale = normal * 0.72;
        }
      }

      // 自测中用户双击/点“重置视角”时，resetView 会把 pan 归零 —— 这里重新应用让位
      scene.onChange = () => {
        if (quizKey) applyScale();
        scene.render();
      };

      /* ───────────────────────── 自测 ───────────────────────── */

      function lockModes(lock) {
        modeSeg.root.querySelectorAll("button").forEach((b) => {
          b.disabled = lock;
        });
        root.classList.toggle("is-mode-locked", lock);
      }

      const quiz = ui.selfTest({
        toolbar: toolsEl,
        stage: stageEl,
        title: "隐藏标注 · 自测",
        prompt: "名称已隐藏，高亮的是哪一项？",
        items: QUIZ_ITEMS,
        onStart() {
          quizModeBackup = mode;
          // 直齿没有 Fa / 旋向，自测先在斜齿模式下进行；结束后恢复原来的模式
          if (mode === "spur") {
            mode = "helix";
            modeSeg.set("helix");
            updateUI();
          }
          lockModes(true);
        },
        onHighlight(item) {
          quizKey = item.key;
          root.classList.add("is-quizzing");
          dirty = true;
          build();
        },
        onClear() {
          quizKey = null;
          root.classList.remove("is-quizzing");
          dirty = true;
          build();
        },
        onStop() {
          lockModes(false);
          if (quizModeBackup && quizModeBackup !== mode) {
            mode = quizModeBackup;
            modeSeg.set(mode);
            updateUI();
          }
          quizModeBackup = null;
          dirty = true;
        },
      });

      /* ───────────────────────── 读数、卡片与说明 ───────────────────────── */

      function setReadoutLabel(readout, html) {
        const el = readout.root.querySelector(".readout-label");
        if (el) el.innerHTML = html;
      }
      function eqLine(color, html) {
        return '<div class="gf-line"><i class="gf-dot" style="background:' + color + '"></i><span class="gf-eq">' + html + "</span></div>";
      }
      function txtLine(html) {
        return '<div class="gf-line gf-line--text"><span class="gf-eq">' + html + "</span></div>";
      }

      function updateUI() {
        // 蜗杆模式且“联动”时，按目标效率 η0 = ETA_LINK 由 T1、d1、d2、γ 反算 T2，
        // 使 (T2/T1)(d1/d2)tanγ = η0 < 1 恒成立。T2 保留 0.1 N·m，避免四舍五入把 η 推到 1 以上。
        if (mode === "worm" && t2Linked) {
          const tanG = Math.tan((gammaDeg * Math.PI) / 180);
          const target = (ETA_LINK * T1 * (d2 / d1)) / tanG;
          T2 = Math.max(0.1, Math.round(target * 10) / 10);
        }
        k = solve({ mode, T1, d1, T2, d2, beta: betaDeg, gamma: gammaDeg, rot, hand });
        const worm = mode === "worm";
        const spur = mode === "spur";
        const helix = mode === "helix";

        // 只显示当前模式用得到的控件
        wormPair.hidden = !worm;
        t2ModeHost.hidden = !worm;
        t2Slider.root.hidden = worm && t2Linked; // 联动时 T2 由计算得到，不显示手动滑块
        consistencyEl.hidden = !worm;
        betaHost.hidden = !helix;
        gammaHost.hidden = !worm;
        handHost.hidden = spur;
        turnSeg.root.querySelector(".control-label").textContent = worm ? "蜗杆转向（从 +x 端看）" : "主动轮转向（从 +z 端看）";
        handSeg.root.querySelector(".control-label").textContent = worm ? "蜗杆旋向" : "轮齿旋向（主动轮）";

        // 标题与标签
        stageTitleEl.textContent = MODE_TITLE[mode] + (worm ? " · 蜗杆 1（主动）受力" : " · 主动轮 1 受力");
        tagTextEl.textContent = "3D 受力 · " + (worm ? "蜗杆–蜗轮" : spur ? "直齿" : "斜齿");

        // 读数（面板窄，标签要短；转向的轴端约定写在控件标签与公式卡里）
        setReadoutLabel(rFt, "F<sub>t1</sub> 圆周力");
        setReadoutLabel(rFr, "F<sub>r1</sub> 径向力");
        setReadoutLabel(rFa, "F<sub>a1</sub> 轴向力");
        setReadoutLabel(rTurn, worm ? "蜗轮转向" : "从动轮转向");
        rFt.set(kN(k.forces.ft), "accent");
        rFr.set(kN(k.forces.fr), "blue");
        rFa.set(kN(k.forces.fa), spur ? "" : "warn");
        rTurn.set(rotWord(k.mateRot), "good");

        /* 蜗杆模式：能量守恒 / 自洽校核 */
        if (worm) {
          const eta = k.eta;
          const bad = eta > 1 + 1e-9;
          consistencyEl.classList.toggle("is-bad", bad);
          consistencyEl.classList.toggle("is-ok", !bad);
          if (bad) {
            consistencyEl.innerHTML =
              "<b>超界警告</b>　η = (T<sub>2</sub>/T<sub>1</sub>)(d<sub>1</sub>/d<sub>2</sub>)·tanγ = <b>" +
              util.fmt(eta, 3) +
              "</b> &gt; 1，违反能量守恒：这组 T<sub>1</sub>、d<sub>1</sub>、T<sub>2</sub>、d<sub>2</sub>、γ 不可能属于同一蜗杆传动。" +
              "请减小 T<sub>2</sub> 或 γ、增大 T<sub>1</sub> 或 d<sub>1</sub>，或切回“按 η = 0.80 联动”。此时下面各力的公式仍按单个分力计算，但不能当作同一传动的真实受力。";
          } else if (t2Linked) {
            consistencyEl.innerHTML =
              "<b>联动自洽</b>　按目标效率 η<sub>0</sub> = 0.80（模型设定），由 T<sub>1</sub>、d<sub>1</sub>、d<sub>2</sub>、γ 反算 T<sub>2</sub> = <b>" +
              fmtT2(T2) +
              " N·m</b>；效率校核 η = (T<sub>2</sub>/T<sub>1</sub>)(d<sub>1</sub>/d<sub>2</sub>)·tanγ = <b>" +
              util.fmt(eta, 3) +
              "</b> ≤ 1，输入物理自洽。";
          } else {
            consistencyEl.innerHTML =
              "<b>手动校核</b>　η = (T<sub>2</sub>/T<sub>1</sub>)(d<sub>1</sub>/d<sub>2</sub>)·tanγ = <b>" +
              util.fmt(eta, 3) +
              "</b> ≤ 1，这组参数可以属于同一蜗杆传动。η 越接近 1，传动效率越高；η 越小说明损耗越大。";
          }
        }

        readoutNote.innerHTML = worm
          ? "取 α = 20°；T<sub>2</sub>、d<sub>2</sub> 为蜗轮参数；F<sub>a1</sub> = F<sub>t2</sub> = 2T<sub>2</sub>/d<sub>2</sub>。γ 不直接进入力的公式，但用于效率 η = (T<sub>2</sub>/T<sub>1</sub>)(d<sub>1</sub>/d<sub>2</sub>)·tanγ ≤ 1 的校核与 T<sub>2</sub> 联动（见上方校核框）。"
          : "取 α = α<sub>n</sub> = 20°；F<sub>t1</sub> = 2T<sub>1</sub>/d<sub>1</sub>，力已换算为 kN；箭头长度随力的大小单调变化（示意比例）。";

        const Ft = k.forces.ft;
        const Fr = k.forces.fr;
        const Fa = k.forces.fa;

        /* 卡片一：公式与数值 */
        let fl = "";
        if (spur) {
          fl += eqLine(C.ft, "F<sub>t1</sub> = 2T<sub>1</sub>/d<sub>1</sub> = 2×" + T1 + "×10<sup>3</sup>/" + d1 + " = <b>" + numN(Ft) + " N</b>");
          fl += eqLine(C.fr, "F<sub>r1</sub> = F<sub>t1</sub>·tanα = " + numN(Ft) + "×tan20° = <b>" + numN(Fr) + " N</b>");
          fl += eqLine(C.fa, "F<sub>a1</sub> = 0（直齿 β = 0，无轴向力）");
        } else if (helix) {
          fl += eqLine(C.ft, "F<sub>t1</sub> = 2T<sub>1</sub>/d<sub>1</sub> = 2×" + T1 + "×10<sup>3</sup>/" + d1 + " = <b>" + numN(Ft) + " N</b>");
          fl += eqLine(C.fr, "F<sub>r1</sub> = F<sub>t1</sub>·tanα<sub>n</sub>/cosβ = " + numN(Ft) + "×tan20°/cos" + betaDeg + "° = <b>" + numN(Fr) + " N</b>");
          fl += eqLine(C.fa, "F<sub>a1</sub> = F<sub>t1</sub>·tanβ = " + numN(Ft) + "×tan" + betaDeg + "° = <b>" + numN(Fa) + " N</b>");
        } else {
          fl += eqLine(C.ft, "F<sub>t1</sub> = 2T<sub>1</sub>/d<sub>1</sub> = 2×" + T1 + "×10<sup>3</sup>/" + d1 + " = <b>" + numN(Ft) + " N</b>");
          fl += eqLine(C.fa, "F<sub>a1</sub> = F<sub>t2</sub> = 2T<sub>2</sub>/d<sub>2</sub> = 2×" + fmtT2(T2) + "×10<sup>3</sup>/" + d2 + " = <b>" + numN(Fa) + " N</b>");
          fl += eqLine(C.fr, "F<sub>r1</sub> = F<sub>t2</sub>·tanα = " + numN(Fa) + "×tan20° = <b>" + numN(Fr) + " N</b>");
        }
        formulasEl.innerHTML = fl;

        /* 卡片二：方向判据 */
        let rl = "";
        const turnPhrase = rotWord(rot) + "（从 +z 端看）";
        if (spur) {
          rl += txtLine("直齿 β = 0：没有轴向力，端面内只有 F<sub>t1</sub> 与 F<sub>r1</sub> 两个分量，二者垂直。");
          rl += txtLine("当前：" + turnPhrase + " → F<sub>t1</sub> 沿 " + dirLabel(k.ftDir) + "（与啮合点运动方向相反），F<sub>r1</sub> 沿 " + dirLabel(k.frDir) + "（指向主动轮中心）。");
        } else if (helix) {
          rl += txtLine("主动轮左旋用左手、右旋用右手；四指顺着主动轮转向，拇指指向 F<sub>a1</sub>。");
          rl += txtLine(
            "当前：" + handWord(hand) + " · " + turnPhrase + " → " + (hand > 0 ? "右" : "左") + "手四指顺转向，拇指朝 " + dirLabel(k.faDir) + "，即 F<sub>a1</sub> 沿 " + dirLabel(k.faDir) +
              "；F<sub>t1</sub> 沿 " + dirLabel(k.ftDir) + "，F<sub>r1</sub> 沿 " + dirLabel(k.frDir) + "。",
          );
          rl += txtLine("F<sub>t1</sub> ⟂ F<sub>r1</sub> ⟂ F<sub>a1</sub>，三力两两垂直；外啮合的两斜齿轮旋向相反、螺旋角大小相等。");
        } else {
          rl += txtLine("蜗杆：右旋用右手、左旋用左手；四指顺着蜗杆转向（从 +x 端看），拇指指向 F<sub>a1</sub>。蜗轮啮合点的切向力 F<sub>t2</sub> 与 F<sub>a1</sub> 反向。");
          rl += txtLine(
            "当前：" + handWord(hand) + " · 从 +x 端看" + turnPhrase.replace("（从 +z 端看）", "") + " → 拇指朝 " + dirLabel(k.faDir) + "，F<sub>a1</sub> 沿 " + dirLabel(k.faDir) +
              "；F<sub>t1</sub> 沿 " + dirLabel(k.ftDir) + "，F<sub>r1</sub> 沿 " + dirLabel(k.frDir) + "。",
          );
          rl += txtLine(
            "F<sub>t2</sub> 沿 " + dirLabel(k.reactDir.ft) + "，推动蜗轮从 +z 端看为" + rotWord(k.wheelRot) + "转动。γ 不直接出现在 F<sub>t1</sub>、F<sub>a1</sub>、F<sub>r1</sub> 的公式中，但同一蜗杆传动的 T<sub>2</sub> 与效率必须满足 η = (T<sub>2</sub>/T<sub>1</sub>)(d<sub>1</sub>/d<sub>2</sub>)·tanγ ≤ 1。",
          );
        }
        ruleEl.innerHTML = rl;

        /* 卡片三：从动件反作用 */
        let al = "";
        if (worm) {
          al += eqLine(null, "F<sub>t2</sub> = −F<sub>a1</sub>：沿 " + dirLabel(k.reactDir.ft) + "，大小 <b>" + kN(k.reactions.ft) + " kN</b>");
          al += eqLine(null, "F<sub>a2</sub> = −F<sub>t1</sub>：沿 " + dirLabel(k.reactDir.fa) + "，大小 <b>" + kN(k.reactions.fa) + " kN</b>");
          al += eqLine(null, "F<sub>r2</sub> = −F<sub>r1</sub>：沿 " + dirLabel(k.reactDir.fr) + "，大小 <b>" + kN(k.reactions.fr) + " kN</b>");
          al += txtLine("从动蜗轮 2 的转向：" + rotWord(k.mateRot) + "（从 +z 端看），由 F<sub>t2</sub> = −F<sub>a1</sub> 判定。");
        } else {
          al += eqLine(null, "F<sub>t2</sub> = −F<sub>t1</sub>：沿 " + dirLabel(k.reactDir.ft) + "，大小 <b>" + kN(Ft) + " kN</b>");
          al += eqLine(null, "F<sub>r2</sub> = −F<sub>r1</sub>：沿 " + dirLabel(k.reactDir.fr) + "，大小 <b>" + kN(Fr) + " kN</b>");
          if (spur) al += eqLine(null, "F<sub>a2</sub> = −F<sub>a1</sub> = 0（直齿无轴向力）");
          else al += eqLine(null, "F<sub>a2</sub> = −F<sub>a1</sub>：沿 " + dirLabel(k.reactDir.fa) + "，大小 <b>" + kN(Fa) + " kN</b>");
          al += txtLine("外啮合：从动轮 2 与主动轮转向相反，从 +z 端看为" + rotWord(k.mateRot) + "。");
        }
        reactEl.innerHTML = al;

        /* 图下注释 */
        if (spur) {
          captionEl.innerHTML =
            "坐标：主动轮轴为 z 轴，两轮在主动轮顶部啮合；转向从 +z 端看向原点判定。<strong>直齿 β = 0 → 无轴向力</strong>，端面内只有 F<sub>t1</sub> 与 F<sub>r1</sub>，α = 20°。箭头长度随力的大小单调变化（示意比例），读数与公式为精确值。";
        } else if (helix) {
          captionEl.innerHTML =
            "坐标：主动轮轴为 z 轴，两轮在主动轮顶部啮合；转向从 +z 端看向原点判定。F<sub>t1</sub> 在端面内、与啮合点运动方向相反；F<sub>r1</sub> 沿半径指向轮心；F<sub>a1</sub> 沿 z 轴，三者两两垂直。α<sub>n</sub> = 20°；螺旋线为示意，力矢量与读数为精确值。";
        } else {
          captionEl.innerHTML =
            "坐标：蜗杆轴为 x 轴、蜗轮轴为 z 轴，接触点在原点；蜗杆转向从 +x 端看，蜗轮转向从 +z 端看。F<sub>t1</sub> = 2T<sub>1</sub>/d<sub>1</sub>，F<sub>a1</sub> = F<sub>t2</sub> = 2T<sub>2</sub>/d<sub>2</sub>，F<sub>r1</sub> = F<sub>t2</sub>·tanα（α = 20°）。同一传动须满足 η = (T<sub>2</sub>/T<sub>1</sub>)(d<sub>1</sub>/d<sub>2</sub>)·tanγ ≤ 1：默认按 η<sub>0</sub> = 0.80 联动 T<sub>2</sub>，手动给 T<sub>2</sub> 时若 η &gt; 1 会给出超界警告。螺纹线与动画转速为示意。";
        }

        dirty = true;
      }

      /* ───────────────────────── 3D 场景构建辅助 ───────────────────────── */

      const isQuizNow = () => !!quizKey;

      function forceStyle(key) {
        if (!isQuizNow()) {
          return { color: key === "ft" ? C.ft : key === "fr" ? C.fr : C.fa, width: 3.4, head: 11, alpha: 1 };
        }
        if (quizKey === key) return { color: C.hi, width: 4.8, head: 14, alpha: 1 };
        return { color: C.dim, width: 2.1, head: 8, alpha: 0.55 };
      }
      function traceStyle(target) {
        if (!isQuizNow()) return { color: "#f4ecd9", width: 1.7, alpha: 0.82 };
        if (quizKey === "hand" && target) return { color: C.hi, width: 2.9, alpha: 1 };
        return { color: C.dim, width: 1.4, alpha: 0.5 };
      }
      function rotationStyle(target) {
        if (!isQuizNow()) return { color: "#f4ecd9", width: 2.6, alpha: 0.95 };
        if (quizKey === "rot" && target) return { color: C.hi, width: 3.8, alpha: 1 };
        return { color: C.dim, width: 1.9, alpha: 0.5 };
      }
      function plainLabel(pos, text, opts) {
        if (isQuizNow()) return;
        scene.addLabel(pos, text, {
          color: C.cream,
          bg: "rgba(7, 19, 15, 0.86)",
          border: "rgba(244, 236, 217, 0.14)",
          font: "600 11px " + FONT,
          padX: 7,
          padY: 4,
          depthBias: -92,
          ...opts,
        });
      }

      // 加一根三维力箭头：深色衬底 + 彩色箭头 + 标签（自测时隐藏标签）
      function addForce(origin, dir, len, key, labelText, labelOpts) {
        const st = forceStyle(key);
        const tip = [origin[0] + dir[0] * len, origin[1] + dir[1] * len, origin[2] + dir[2] * len];
        scene.addLine(origin, tip, { color: "rgba(0, 0, 0, 0.5)", width: st.width + 3.6, alpha: 0.55, depthBias: -24 });
        scene.addArrow(origin, tip, { color: st.color, width: st.width, arrowHead: st.head, alpha: st.alpha, depthBias: -25 });
        if (!isQuizNow()) {
          scene.addLabel(tip, labelText, {
            color: key === "ft" ? "#ffc4a8" : key === "fr" ? "#a9e4fb" : "#d8c9ff",
            bg: "rgba(7, 19, 15, 0.92)",
            border: util.rgba(key === "ft" ? C.ft : key === "fr" ? C.fr : C.fa, 0.45),
            font: "700 11.5px " + FONT,
            padX: 7,
            padY: 4,
            depthBias: -96,
            align: labelOpts.align,
            offsetX: labelOpts.ox,
            offsetY: labelOpts.oy,
          });
        }
        return tip;
      }

      // 绕 z 轴（plane="xy"）或绕 x 轴（plane="yz"）的转向圆弧 + 箭头
      function addRotationArrow(center, plane, radius, startDeg, sweepDeg, isTarget) {
        const st = rotationStyle(isTarget);
        const N = 40;
        const pts = [];
        for (let i = 0; i <= N; i++) {
          const a = (startDeg * Math.PI) / 180 + ((sweepDeg * Math.PI) / 180) * (i / N);
          if (plane === "xy") pts.push([center[0] + radius * Math.cos(a), center[1] + radius * Math.sin(a), center[2]]);
          else pts.push([center[0], center[1] + radius * Math.cos(a), center[2] + radius * Math.sin(a)]);
        }
        scene.addPath(pts, { color: st.color, width: st.width, alpha: st.alpha, depthBias: -18 });
        scene.addArrow(pts[N - 2], pts[N], { color: st.color, width: st.width, arrowHead: 11, alpha: st.alpha, depthBias: -19 });
      }

      // 坐标轴三线（x 向右、y 向上、z 朝向观察者）
      function addGizmo(g) {
        const L = 0.42;
        const defs = [
          { v: [1, 0, 0], c: C.axisX, t: "x", ox: 12, oy: -9 },
          { v: [0, 1, 0], c: C.axisY, t: "y", ox: 0, oy: -15 },
          { v: [0, 0, 1], c: C.axisZ, t: "z", ox: -10, oy: 11 },
        ];
        defs.forEach((d) => {
          const end = [g[0] + d.v[0] * L, g[1] + d.v[1] * L, g[2] + d.v[2] * L];
          scene.addArrow(g, end, { color: d.c, width: 1.6, arrowHead: 8, dash: [4, 3], alpha: 0.95, depthBias: -12 });
          scene.addLabel(end, d.t, {
            color: d.c,
            bg: "rgba(7, 19, 15, 0.88)",
            border: "rgba(244, 236, 217, 0.16)",
            font: "700 11px " + FONT,
            offsetX: d.ox,
            offsetY: d.oy,
            padX: 5,
            padY: 2,
            depthBias: -98,
          });
        });
        scene.addCircle(g, [0, 0, 1], 0.02, { color: "#f4ecd9", width: 1.5, fill: "#f4ecd9", segments: 10, depthBias: -11 });
      }

      /* ───────────────────────── 直齿 / 斜齿场景 ───────────────────────── */

      function buildGear(r) {
        const quiz = isQuizNow();
        const R = 0.46 + 0.38 * ((d1 - 40) / 120); // 分度圆半径示意（40→0.46，160→0.84）
        const b = 0.56;
        const hubR = 0.2;

        // 轴与轮毂
        g3.addCylinder(scene, { a: [0, 0, -1.28], b: [0, 0, 1.28], radius: 0.105, fill: "#83989a", capFill: "#a9bfbd", segments: 18, stroke: "rgba(255,255,255,0.06)", lineWidth: 0.7 });
        g3.addCylinder(scene, { a: [0, 0, -0.34], b: [0, 0, 0.36], radius: hubR, fill: "#617a77", capFill: "#8ea8a2", segments: 24, stroke: "rgba(255,255,255,0.07)", lineWidth: 0.7 });

        // 分度圆柱（简化成齿坯圆柱）
        g3.addCylinder(scene, {
          a: [0, 0, -b / 2],
          b: [0, 0, b / 2],
          radius: R,
          fill: "#89a3b0",
          capFill: "#b3cbd1",
          segments: 34,
          stroke: "rgba(255, 255, 255, 0.07)",
          lineWidth: 0.7,
        });

        // 齿向线：直齿为平行于轴线的直线；斜齿为螺旋线（右旋：θ 随 +z 增大而增大）
        const tr = traceStyle(true);
        const traces = 22;
        const steps = mode === "helix" ? 18 : 10;
        for (let i = 0; i < traces; i++) {
          const th0 = (TAU * i) / traces + gearAngle;
          const pts = [];
          for (let j = 0; j <= steps; j++) {
            const z = -b / 2 + (b * j) / steps;
            const th = th0 + (mode === "helix" ? (hand * Math.tan((betaDeg * Math.PI) / 180) * z) / R : 0);
            pts.push([(R + 0.013) * Math.cos(th), (R + 0.013) * Math.sin(th), z]);
          }
          scene.addPath(pts, { color: tr.color, width: Math.max(1.5, tr.width + 0.15), alpha: tr.alpha, depthBias: -0.12 });
        }

        // 前端面上的分度圆
        scene.addCircle([0, 0, b / 2 + 0.02], [0, 0, 1], R, {
          color: quiz ? "rgba(242, 184, 75, 0.28)" : "rgba(242, 184, 75, 0.95)",
          width: 2,
          segments: 60,
          closed: true,
          depthBias: -2,
        });

        // 啮合点
        const P = [0, R, 0];
        scene.addCircle(P, [0, 0, 1], 0.028, { color: "#fff3df", width: 2, fill: "#fff3df", segments: 12, depthBias: -22 });

        // 啮合点处三个互相垂直的力
        const Ft = r.forces.ft;
        const Fr = r.forces.fr;
        const Fa = r.forces.fa;
        addForce(P, r.dir.ft, forceLen(Ft), "ft", "Ft1 = " + kN(Ft) + " kN", { align: "center", ox: 0, oy: -16 });
        addForce(P, r.dir.fr, forceLen(Fr), "fr", "Fr1 = " + kN(Fr) + " kN", { align: "center", ox: 0, oy: 18 });
        if (mode === "helix") {
          const plus = r.dir.fa[2] > 0;
          addForce(P, r.dir.fa, forceLen(Fa), "fa", "Fa1 = " + kN(Fa) + " kN", { align: plus ? "right" : "left", ox: plus ? -12 : 12, oy: plus ? 10 : -12 });
        } else {
          // 直齿：没有轴向力箭头，明确标注为零
          plainLabel([0.2, R + 0.28, 0.62], "Fa = 0 · 直齿无轴向力", { color: "#d7c29b", border: "rgba(242, 184, 75, 0.28)", font: "600 10.5px " + FONT, align: "center", padX: 7, padY: 4 });
        }

        // 主动轮转向圆弧（浮在齿轮前端面之前，绕 z 轴）
        const zArc = b / 2 + 0.34;
        const rArc = R * 0.62;
        const sweep = rot * 235;
        addRotationArrow([0, 0, zArc], "xy", rArc, 150, sweep, true);
        if (!quiz) {
          const aC = ((150 + sweep / 2) * Math.PI) / 180;
          const anchor = [rArc * Math.cos(aC), rArc * Math.sin(aC), zArc];
          plainLabel(anchor, "转向：" + rotWord(rot), rot > 0 ? { align: "center", offsetY: 22, color: "#fff4e2" } : { align: "left", offsetX: 18, color: "#fff4e2" });
        }

        /* 名称与数值标签（自测时全部隐藏） */
        if (!quiz) {
          // 主动轮名称放到齿轮左上方（离开啮合点附近的三力标签）
          plainLabel([-R * 1.35, R + 0.42, 0.05], "主动轮 1\n（外啮合小齿轮）", { align: "center" });
          // 旋向 / 螺旋角放到齿轮左侧，避免与上方的 Ft 标签相撞
          const handText = (mode === "helix" ? handWord(hand) + " · β = " + betaDeg + "°" : "直齿 · β = 0°");
          plainLabel([-R - 0.03, -0.08, 0.0], handText, { align: "right", offsetX: -16, color: "#ffe9c9" });
          const pa = (20 * Math.PI) / 180;
          plainLabel([(R + 0.01) * Math.cos(pa), (R + 0.01) * Math.sin(pa), b / 2 + 0.03], "分度圆 d1 = " + d1 + " mm", {
            align: "left",
            offsetX: 8,
            color: "#f5cd86",
            border: "rgba(242, 184, 75, 0.3)",
          });
        }

        addGizmo([-1.18, -0.82, 0.5]);
      }

      /* ───────────────────────── 蜗杆–蜗轮场景 ───────────────────────── */

      function buildWorm(r) {
        const quiz = isQuizNow();
        const r1 = 0.3; // 蜗杆半径（示意）
        const r2 = 0.72; // 蜗轮半径（示意）
        const bw = 0.28; // 蜗轮宽度
        const Lh = 1.1; // 蜗杆半长
        const wc = [0, -r1, 0]; // 蜗杆轴线位置
        const wc2 = [0, r2, 0]; // 蜗轮中心
        const wheelRot = r.wheelRot;

        // 两根轴
        g3.addCylinder(scene, { a: [-1.55, -r1, 0], b: [1.55, -r1, 0], radius: 0.085, fill: "#83989a", capFill: "#a9bfbd", segments: 16, stroke: "rgba(255,255,255,0.06)", lineWidth: 0.7 });
        g3.addCylinder(scene, { a: [0, r2, -1.2], b: [0, r2, 1.2], radius: 0.09, fill: "#83989a", capFill: "#a9bfbd", segments: 16, stroke: "rgba(255,255,255,0.06)", lineWidth: 0.7 });

        // 蜗轮：轮缘圆柱 + 轮毂
        g3.addCylinder(scene, { a: [0, r2, -bw / 2], b: [0, r2, bw / 2], radius: r2, fill: "#7f9ab6", capFill: "#aec7d8", segments: 34, stroke: "rgba(255,255,255,0.07)", lineWidth: 0.7 });
        g3.addCylinder(scene, { a: [0, r2, -bw / 2 - 0.07], b: [0, r2, bw / 2 + 0.07], radius: 0.2, fill: "#5c7686", capFill: "#8ba6b2", segments: 22, stroke: "rgba(255,255,255,0.07)", lineWidth: 0.7 });

        // 蜗轮前端面：均布齿槽短线（随蜗轮按轮齿转向转动）
        for (let i = 0; i < 28; i++) {
          const a = (TAU * i) / 28 + wheelAngle;
          const ca = Math.cos(a);
          const sa = Math.sin(a);
          scene.addLine([(r2 - 0.1) * ca, r2 + (r2 - 0.1) * sa, bw / 2 + 0.014], [(r2 - 0.012) * ca, r2 + (r2 - 0.012) * sa, bw / 2 + 0.014], {
            color: "rgba(244, 236, 217, 0.55)",
            width: 1.4,
            depthBias: -3,
          });
        }
        // 一条醒目的基准线，方便看出蜗轮转向
        {
          const a = wheelAngle + 0.45;
          const idxColor = quiz ? "rgba(242, 184, 75, 0.45)" : "rgba(242, 184, 75, 0.95)";
          scene.addLine([0.24 * Math.cos(a), r2 + 0.24 * Math.sin(a), bw / 2 + 0.02], [(r2 - 0.03) * Math.cos(a), r2 + (r2 - 0.03) * Math.sin(a), bw / 2 + 0.02], {
            color: idxColor,
            width: 2.4,
            depthBias: -4,
          });
        }

        // 蜗杆：分度圆柱
        g3.addCylinder(scene, { a: [-Lh, -r1, 0], b: [Lh, -r1, 0], radius: r1, fill: "#89a3b0", capFill: "#b3cbd1", segments: 28, stroke: "rgba(255,255,255,0.07)", lineWidth: 0.7 });
        // 蜗杆分度圆（右端端面处的一圈）
        scene.addCircle([Lh + 0.012, -r1, 0], [1, 0, 0], r1, { color: quiz ? "rgba(242, 184, 75, 0.25)" : "rgba(242, 184, 75, 0.85)", width: 1.8, segments: 44, closed: true, depthBias: -2 });

        // 蜗杆螺纹线：右旋（沿 +x 看逆时针前进 +x 方向），随 wormAngle 绕 x 轴转动
        // 为便于看清旋向，画面对导程角做了视觉放大；读数里的 γ 才是输入值
        const gammaVis = 25 + ((gammaDeg - 5) * (45 - 25)) / 25;
        const tanV = Math.tan((gammaVis * Math.PI) / 180);
        const tr = traceStyle(true);
        const starts = 2;
        const segs = 54;
        for (let s = 0; s < starts; s++) {
          const pts = [];
          for (let j = 0; j <= segs; j++) {
            const x = -Lh + 0.02 + ((2 * Lh - 0.04) * j) / segs;
            const th = (s * TAU) / starts + (hand * x) / (r1 * tanV) + wormAngle;
            pts.push([x, -r1 + (r1 + 0.013) * Math.cos(th), (r1 + 0.013) * Math.sin(th)]);
          }
          scene.addPath(pts, { color: tr.color, width: Math.max(1.5, tr.width + 0.2), alpha: tr.alpha, depthBias: -0.1 });
        }

        // 接触点
        scene.addCircle([0, 0, 0], [0, 0, 1], 0.028, { color: "#fff3df", width: 2, fill: "#fff3df", segments: 12, depthBias: -22 });

        // 蜗杆受力：Ft1、Fr1、Fa1（在接触点）
        const Ft = r.forces.ft;
        const Fr = r.forces.fr;
        const Fa = r.forces.fa;
        addForce([0, 0, 0], r.dir.ft, forceLen(Ft), "ft", "Ft1 = " + kN(Ft) + " kN", r.dir.ft[2] > 0 ? { align: "right", ox: -12, oy: 10 } : { align: "left", ox: 12, oy: -12 });
        addForce([0, 0, 0], r.dir.fr, forceLen(Fr), "fr", "Fr1 = " + kN(Fr) + " kN", { align: "center", ox: 0, oy: 18 });
        addForce([0, 0, 0], r.dir.fa, forceLen(Fa), "fa", "Fa1 = " + kN(Fa) + " kN", { align: "center", ox: 0, oy: -16 });

        // 蜗杆转向圆弧：绕 x 轴，放在蜗杆右端之外
        const ax = Lh + 0.24;
        const rArc = 0.36;
        const wsweep = rot * 240;
        addRotationArrow([ax, -r1, 0], "yz", rArc, -55, wsweep, true);

        // 蜗轮转向圆弧：绕 z 轴，浮在蜗轮前端面之前
        const zArc2 = bw / 2 + 0.36;
        const rArc2 = 0.46;
        const w2sweep = wheelRot * 235;
        addRotationArrow([0, r2, zArc2], "xy", rArc2, 150, w2sweep, false);

        if (!quiz) {
          // 旋转标签
          const aW = ((-55 + wsweep / 2) * Math.PI) / 180;
          plainLabel([ax, -r1 + rArc * Math.cos(aW), rArc * Math.sin(aW)], "蜗杆：" + rotWord(rot), { align: "center", offsetY: 20, color: "#fff4e2" });
          const aW2 = ((150 + w2sweep / 2) * Math.PI) / 180;
          const anchor2 = [rArc2 * Math.cos(aW2), r2 + rArc2 * Math.sin(aW2), zArc2];
          plainLabel(anchor2, "蜗轮：" + rotWord(wheelRot), wheelRot > 0 ? { align: "center", offsetY: 22, color: "#fff4e2" } : { align: "left", offsetX: 18, color: "#fff4e2" });

          // 名称：蜗杆名称放到蜗杆左上方，旋向放到蜗杆左下方，避开 Fa1 标签
          plainLabel([-Lh + 0.05, -r1 + 0.42, 0.05], "蜗杆 1\n（主动）", { align: "right", offsetX: -14 });
          plainLabel([0, 2 * r2 + 0.09, 0], "蜗轮 2\n（从动）", { align: "center", offsetY: -12 });
          plainLabel([-0.78, -0.12, 0.2], handWord(hand) + " · γ = " + gammaDeg + "°", { align: "center", color: "#ffe9c9" });

          // 蜗轮分度圆与标签
          const a = (20 * Math.PI) / 180;
          scene.addCircle([0, r2, bw / 2 + 0.02], [0, 0, 1], r2, { color: "rgba(242, 184, 75, 0.85)", width: 2, segments: 60, closed: true, depthBias: -2 });
          plainLabel([r2 * Math.cos(a), r2 + r2 * Math.sin(a), bw / 2 + 0.03], "蜗轮分度圆 d2 = " + d2 + " mm", {
            align: "left",
            offsetX: 8,
            color: "#f5cd86",
            border: "rgba(242, 184, 75, 0.3)",
          });
        }

        addGizmo([-1.32, 0.92, 0.5]);
      }

      /* ───────────────────────── 重建场景 ───────────────────────── */

      function build() {
        applyScale();
        scene.clear();
        const r = solve({ mode, T1, d1, T2, d2, beta: betaDeg, gamma: gammaDeg, rot, hand });
        if (mode === "worm") buildWorm(r);
        else buildGear(r);
        scene.render();
      }

      /* ───────────────────────── 动画循环 ───────────────────────── */

      function frame(now) {
        if (destroyed) return;
        const dt = lastT ? Math.min(0.05, Math.max(0, (now - lastT) / 1000)) : 0;
        lastT = now;
        let changed = false;
        if (playback.state.playing && dt > 0) {
          const sp = playback.state.speed || 1;
          if (mode === "worm") {
            wormAngle = (wormAngle + rot * WORM_RATE * sp * dt) % TAU;
            wheelAngle = (wheelAngle + -hand * rot * WORM_RATE * WHEEL_FACTOR * sp * dt) % TAU;
          } else {
            gearAngle = (gearAngle + rot * GEAR_RATE * sp * dt) % TAU;
          }
          changed = true;
        }
        if (changed || dirty) {
          dirty = false;
          build();
        }
        raf = requestAnimationFrame(frame);
      }

      updateUI();
      applyScale();
      raf = requestAnimationFrame(frame);

      return {
        destroy() {
          destroyed = true;
          if (raf) cancelAnimationFrame(raf);
          raf = 0;
          try {
            if (quiz && typeof quiz.close === "function") quiz.close();
          } catch (e) {
            /* 忽略 */
          }
          try {
            c.destroy();
          } catch (e) {
            /* 忽略：画布可能已被父容器移除 */
          }
        },
      };
    },
  });
})();
