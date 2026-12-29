/*!
 * 车刀几何角度 3D 模型
 * 三面两刃一尖 / 基面 Pr、切削平面 Ps、正交平面 Po / γ₀、α₀、β₀、κr、λs
 * 纯原生 JavaScript，依赖 core.js 的 Lab.Three 伪 3D 引擎。
 */
(function () {
  "use strict";

  const rad = (d) => (d * Math.PI) / 180;
  const PI = Math.PI;
  const Y = [0, 1, 0];

  /* ── 三维向量小工具 ── */
  const V = {
    add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
    sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
    mul: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
    dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
    cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
    len: (a) => Math.hypot(a[0], a[1], a[2]),
    norm(a) {
      const l = Math.hypot(a[0], a[1], a[2]) || 1;
      return [a[0] / l, a[1] / l, a[2] / l];
    },
  };

  /* ── 颜色 ── */
  const C = {
    gamma: "#ff9a62",
    alpha: "#5dd6b0",
    beta: "#f4ecd9",
    kappa: "#ffd166",
    lambda: "#ff9ab5",
    Pr: "#f2b84b",
    Ps: "#6bc7e8",
    Po: "#b69cff",
    edgeMain: "#ffb35c",
    edgeMinor: "#ffe08a",
    tip: "#fff1c9",
    quiz: "#ffe7a3",
  };

  /* ── 几何常量（模型坐标；刃口示意尺寸，不按实际比例） ── */
  const GEO = {
    mainHalf: 1.15, // 主切削刃在基面上的投影长度
    minorHalf: 0.86, // 副切削刃在基面上的投影长度
    bottomY: -0.72, // 刀头底面高度
    shankLen: 1.0, // 刀柄长度
    krMinor: 15, // 固定副偏角 κr′（展示用）
    alphaMinor: 8, // 固定副后角 α₀′（展示用）
  };

  /* ── 视角偏移：把刀头 + 刀柄挪到画面中央 ── */
  const OFF = [-0.1, 0.22, 0.8];

  const FACE_STYLE = {
    rake: { fill: "#8fb4d4" },
    main: { fill: "#6f8794" },
    minor: { fill: "#a3b1a2" },
    back: { fill: "#5f7370" },
    bottom: { fill: "#3f4d49" },
  };

  const PRESETS = [
    { key: "standard", label: "标准外圆车刀", gamma: 12, alpha: 8, kr: 75, ls: 0 },
    { key: "finish", label: "精车 · 大前角", gamma: 20, alpha: 10, kr: 60, ls: 10 },
    { key: "rough", label: "粗车 · 负刃倾角", gamma: 6, alpha: 6, kr: 75, ls: -12 },
    { key: "negative", label: "负前角", gamma: -10, alpha: 8, kr: 90, ls: 0 },
  ];
  const DEFAULTS = { gamma: 12, alpha: 8, kr: 75, ls: 0 };

  const PLANE_LABEL = { Pr: "基面 Pr", Ps: "切削平面 Ps", Po: "正交平面 Po" };
  const PLANE_KEYS = ["Pr", "Ps", "Po"];
  const ANGLE_KEYS = ["rake", "clearance", "wedge", "approach", "inclination"];
  const PLANE_ARCS = { Pr: ["approach"], Ps: ["inclination"], Po: ["rake", "clearance", "wedge"] };

  const QUIZ_ITEMS = [
    {
      key: "rake",
      label: "前角 γ₀",
      detail:
        "在正交平面 Po 内测量：前刀面与基面的夹角。前角越大刃口越锋利、切削阻力和功率越小；但过大会削弱刃口强度、加剧磨损。硬质合金、淬硬材料常取小前角甚至负前角。",
    },
    {
      key: "clearance",
      label: "后角 α₀",
      detail:
        "在正交平面 Po 内测量：主后面与切削平面的夹角。后角的作用是减小后面与工件之间的摩擦，必须取正值；过大会削弱刃口强度。粗加工取小值，精加工取大值。",
    },
    {
      key: "wedge",
      label: "楔角 β₀",
      detail:
        "在正交平面 Po 内测量：前刀面与主后面之间的夹角，β₀ = 90° − γ₀ − α₀。楔角不独立取值，它直接反映刀头的强度。",
    },
    {
      key: "approach",
      label: "主偏角 κr",
      detail:
        "在基面 Pr 内测量：主切削刃在基面上的投影与进给方向的夹角。它影响主切削刃在切向、径向、轴向的受力分配，以及刀头强度、散热和已加工表面粗糙度。",
    },
    {
      key: "inclination",
      label: "刃倾角 λs",
      detail:
        "在切削平面 Ps 内测量：主切削刃与基面的夹角（教材第 325 页图 10-8）。刀尖为主切削刃最高点时 λs 为正，切屑流向待加工表面；刀尖为最低点时 λs 为负，可保护刀尖、提高刀头强度，切屑流向已加工表面。",
    },
    {
      key: "Pr",
      label: "基面 Pr",
      detail:
        "通过切削刃上的选定点、并与该点切削速度方向垂直的平面。主偏角 κr、副偏角 κr′ 和刀尖角 εr 都在基面内测量。",
    },
    {
      key: "Ps",
      label: "切削平面 Ps",
      detail:
        "通过切削刃上的选定点、与主切削刃相切并垂直于基面的平面。刃倾角 λs 在切削平面内测量。",
    },
    {
      key: "Po",
      label: "正交平面 Po",
      detail:
        "通过切削刃上的选定点、并同时垂直于基面和切削平面的平面。前角 γ₀、后角 α₀ 和楔角 β₀ 在正交平面内测量。",
    },
  ];

  /* ── 三阶线性方程（Cramer 法则） ── */
  function solve3(A, b) {
    const det = (m) =>
      m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) -
      m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) +
      m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
    const D = det(A);
    if (Math.abs(D) < 1e-9) return null;
    const out = [];
    for (let k = 0; k < 3; k++) {
      const M = A.map((row) => row.slice());
      for (let i = 0; i < 3; i++) M[i][k] = b[i];
      out.push(det(M) / D);
    }
    return out;
  }

  /* 把共面点按绕面法线的角度排序，得到凸多边形顶点顺序 */
  function sortFace(pts, normal) {
    if (pts.length < 3) return pts.slice();
    const ctr = pts.reduce((s, v) => V.add(s, v), [0, 0, 0]).map((x) => x / pts.length);
    let a = V.cross(normal, Math.abs(normal[1]) > 0.9 ? [1, 0, 0] : Y);
    a = V.norm(a);
    const b = V.norm(V.cross(normal, a));
    return pts.slice().sort((p, q) => {
      const ap = V.sub(p, ctr);
      const aq = V.sub(q, ctr);
      return Math.atan2(V.dot(ap, b), V.dot(ap, a)) - Math.atan2(V.dot(aq, b), V.dot(aq, a));
    });
  }

  /**
   * 由四个刀具角度构造刀头。
   * 坐标：x 沿进给方向的反向（进给 f = −x），y 竖直向上，z 朝向观察者；
   * 刀尖位于原点，刀头与刀柄沿 −z 方向伸出。
   *
   * 构造思路（均为真实平面求交，不是贴图）：
   *  - 主切削刃方向 e1：在基面内的投影 u 与进给方向 f 成 κr；再绕投影线倾斜 λs
   *    （e1 = u·cos λs − y·sin λs）。刀尖最高 ⇔ λs > 0，刀尖最低 ⇔ λs < 0
   *    （教材第 325 页图 10-8：刀尖为主切削刃最高点时 λs 为正）。
   *  - 前刀面 R：包含 e1，在正交平面 Po(n, y) 内与基面的迹线成 γ₀；
   *  - 主后面 A：包含 e1，在 Po 内与切削平面 Ps 的迹线成 α₀；
   *  - 副切削刃 e2：前刀面 R 与过基面内 h2 的竖直平面的交线（副偏角 κr′ 固定）；
   *  - 副后面 A′：包含 e2，与其正交平面内的竖直方向成固定副后角 α₀′；
   *  - 后刀面（刀头背面）为过两条刃口后端点的竖直平面；底面为水平面。
   * 五个半空间的交集是一个凸六面体（2 个三角形 + 3 个四边形 + 1 个四边形）。
   */
  function computeTool(p) {
    const gam = rad(p.gamma);
    const alp = rad(p.alpha);
    const kr = rad(p.kr);
    const lam = rad(p.ls);
    const kp = rad(GEO.krMinor);
    const alp2 = rad(GEO.alphaMinor);

    const u = [-Math.cos(kr), 0, -Math.sin(kr)]; // 主切削刃投影方向（由刀尖指向后端）
    const n = [Math.sin(kr), 0, -Math.cos(kr)]; // 基面内垂直 u、指向前刀面内部
    const h2 = [Math.cos(kp), 0, -Math.sin(kp)]; // 副切削刃投影方向

    // 刃倾角 λs：主切削刃与基面的夹角。按教材约定，刀尖为主切削刃最高点时 λs > 0，
    // 所以主刃后端随 λs 增大而降低；e1 为单位向量，其竖直分量为 −sin λs。
    const e1 = V.sub(V.mul(u, Math.cos(lam)), V.mul(Y, Math.sin(lam))); // 主切削刃单位方向（刀尖 → 后端）
    const rDir = V.sub(V.mul(n, Math.cos(gam)), V.mul(Y, Math.sin(gam))); // 前刀面在 Po 内的迹线
    const fA = V.sub(V.mul(n, Math.sin(alp)), V.mul(Y, Math.cos(alp))); // 主后面在 Po 内的迹线

    const nR = V.norm(V.cross(rDir, e1)); // 前刀面外法线（朝上）
    const nA = V.norm(V.cross(e1, fA)); // 主后面外法线

    // 副切削刃：前刀面与过 h2 的竖直平面的交线
    const ty = -V.dot(nR, h2) / V.dot(nR, Y);
    const e2 = V.norm(V.add(h2, V.mul(Y, ty)));

    // 副后面
    const p2 = [-Math.sin(kp), 0, -Math.cos(kp)];
    const fA2 = V.sub(V.mul(p2, Math.sin(alp2)), V.mul(Y, Math.cos(alp2)));
    const nA2 = V.norm(V.cross(fA2, e2));

    // 刀头背面：过两条刃口在基面上投影的端点的竖直平面
    const Mh = V.mul(u, GEO.mainHalf);
    const Nh = V.mul(h2, GEO.minorHalf);
    const dd = V.sub(Nh, Mh);
    let gb = V.norm([dd[2], 0, -dd[0]]);
    if (V.dot(gb, Mh) < 0) gb = V.mul(gb, -1);

    // 半空间统一写成 n·X ≤ c
    const planes = [
      { id: "rake", n: nR, c: 0 },
      { id: "main", n: nA, c: 0 },
      { id: "minor", n: nA2, c: 0 },
      { id: "back", n: gb, c: V.dot(gb, Mh) },
      { id: "bottom", n: [0, -1, 0], c: -GEO.bottomY },
    ];

    // 顶点：三平面交点中满足全部半空间者
    const verts = [];
    for (let i = 0; i < planes.length; i++)
      for (let j = i + 1; j < planes.length; j++)
        for (let k = j + 1; k < planes.length; k++) {
          const X = solve3([planes[i].n, planes[j].n, planes[k].n], [planes[i].c, planes[j].c, planes[k].c]);
          if (!X) continue;
          let ok = true;
          for (const pl of planes) {
            if (V.dot(pl.n, X) > pl.c + 1e-6) {
              ok = false;
              break;
            }
          }
          if (!ok) continue;
          if (!verts.some((v) => V.len(V.sub(v, X)) < 1e-5)) verts.push(X);
        }

    const faces = planes.map((pl) => {
      const pts = verts.filter((v) => Math.abs(V.dot(pl.n, v) - pl.c) < 1e-4);
      return { id: pl.id, pts: sortFace(pts, pl.n) };
    });

    return { u, n, h2, e1, e2, rDir, fA, fA2, nR, nA, nA2, gb, Mh, Nh, ty, planes, verts, faces };
  }

  function arcPoints(center, basisA, basisB, radius, a0, a1, segs) {
    const n = segs || Math.max(8, Math.ceil(Math.abs(a1 - a0) / 0.06));
    const pts = [];
    for (let i = 0; i <= n; i++) {
      const t = a0 + ((a1 - a0) * i) / n;
      pts.push(
        V.add(center, V.add(V.mul(basisA, radius * Math.cos(t)), V.mul(basisB, radius * Math.sin(t)))),
      );
    }
    return pts;
  }

  Lab.register({
    id: "lathe-tool",
    chapter: 10,
    priority: 8,
    title: "车刀几何角度 3D 模型",
    subtitle:
      "三面两刃一尖，转动车刀看清 γ₀、α₀、β₀、κr、λs 与三个参考平面；参数一改，刀面、刃口和楔角跟着真实变化。",
    type: "3D 模型",
    stars: 5,
    page: "教材第 323–325 页（图 10-8 在第 325 页）",
    tags: ["三面两刃一尖", "基面 / 切削平面 / 正交平面", "前角 / 后角 / 主偏角 / 刃倾角", "隐藏标注自测"],

    render(mount, Lab) {
      const { util, ui, Three } = Lab;
      const state = {
        gamma: DEFAULTS.gamma,
        alpha: DEFAULTS.alpha,
        kr: DEFAULTS.kr,
        ls: DEFAULTS.ls,
        preset: "standard",
        planesOn: true,
        planeMode: "all",
        quizKey: null,
      };

      mount.innerHTML = `
        <div class="workbench wb-lathe">
          <section class="stage-panel">
            <div class="stage-topbar">
              <div class="stage-heading">
                <div class="stage-title">车刀几何角度 · 三面两刃一尖</div>
                <div class="stage-subtitle">拖动旋转 · 滚轮缩放 · 改角度看刀面与参考平面怎样变</div>
              </div>
              <div class="stage-tools" data-tools></div>
            </div>
            <div class="canvas-wrap is-tall" data-stage>
              <span class="stage-tag"><i></i>3D 模型 · 可旋转</span>
              <span class="stage-hint">拖动旋转 · 滚轮缩放 · 双击复位</span>
            </div>
            <div class="lt-legend" data-legend></div>
            <div class="stage-caption">
              <strong>看什么：</strong>刀头由三个面（前刀面、主后面、副后面）、两条切削刃（主切削刃 S、副切削刃 S′）和一个刀尖组成，颜色对应上方图例。
              半透明平面分别是基面 <code>Pr</code>、切削平面 <code>Ps</code>、正交平面 <code>Po</code>。
              转到刀尖一侧，可以看清 γ₀、α₀、β₀ 同在正交平面内；把平面拆开单看，更容易分辨它们各自的测量平面。
            </div>
          </section>
          <aside class="control-panel">
            <div class="panel-heading"><strong>控制台</strong><span>LATHE-TOOL</span></div>
            <div class="control-scroll">
              <section class="control-section">
                <h4 class="control-heading">刀具角度（静态标注角度）</h4>
                <div data-sliders></div>
              </section>
              <section class="control-section">
                <h4 class="control-heading">刀型预设与参考平面</h4>
                <div data-presets class="lt-presets"></div>
                <div data-planes class="lt-planes"></div>
              </section>
              <section class="control-section">
                <h4 class="control-heading">实时读数</h4>
                <div class="readout-grid" data-readouts></div>
                <p class="readout-note" data-note></p>
              </section>
              <section class="control-section">
                <div class="callout">
                  <strong>刃倾角 λs 的约定：</strong>在切削平面 Ps 内测量主切削刃与基面的夹角（教材第 325 页图 10-8）。刀尖为主切削刃最高点时 λs 为正，切屑流向待加工表面；刀尖为最低点时 λs 为负，可保护刀尖、提高刀头强度，切屑流向已加工表面。后角 α₀ 必须为正值。
                </div>
              </section>
            </div>
          </aside>
        </div>`;

      const stageEl = mount.querySelector("[data-stage]");
      const toolsEl = mount.querySelector("[data-tools]");
      const sliderHost = mount.querySelector("[data-sliders]");
      const presetHost = mount.querySelector("[data-presets]");
      const planeHost = mount.querySelector("[data-planes]");
      const readoutHost = mount.querySelector("[data-readouts]");
      const noteEl = mount.querySelector("[data-note]");
      const legendHost = mount.querySelector("[data-legend]");

      const c = Lab.mountCanvas(stageEl, { label: "车刀几何角度三维模型，可拖动旋转与滚轮缩放" });
      const scene = new Three(c, { yaw: -0.64, pitch: 0.5, zoom: 1.42, scale: 1, cameraDist: 7.2, focal: 7.2 });

      /* ───────────── 控件 ───────────── */

      const sliders = {};
      sliders.gamma = ui.slider(sliderHost, {
        label: "前角 γ₀（正 / 零 / 负）",
        min: -12,
        max: 20,
        step: 1,
        value: state.gamma,
        unit: "°",
        format: (v) => util.signed(v, 0),
        onInput(v) {
          state.gamma = v;
          onParamChange();
        },
      });
      sliders.alpha = ui.slider(sliderHost, {
        label: "后角 α₀（必须为正值）",
        min: 4,
        max: 14,
        step: 1,
        value: state.alpha,
        unit: "°",
        decimals: 0,
        onInput(v) {
          state.alpha = v;
          onParamChange();
        },
      });
      sliders.kr = ui.slider(sliderHost, {
        label: "主偏角 κr",
        min: 45,
        max: 95,
        step: 1,
        value: state.kr,
        unit: "°",
        decimals: 0,
        onInput(v) {
          state.kr = v;
          onParamChange();
        },
      });
      sliders.ls = ui.slider(sliderHost, {
        label: "刃倾角 λs（负 / 零 / 正）",
        min: -15,
        max: 15,
        step: 1,
        value: state.ls,
        unit: "°",
        format: (v) => util.signed(v, 0),
        onInput(v) {
          state.ls = v;
          onParamChange();
        },
      });

      const presetSeg = ui.segmented(presetHost, {
        options: PRESETS.map((p) => [p.label, p.key]),
        value: state.preset,
        onChange(v) {
          applyPreset(v);
        },
      });

      const planeSeg = ui.segmented(planeHost, {
        label: "参考平面（可单看某一个）",
        options: [
          ["全部显示", "all"],
          ["只看基面 Pr", "Pr"],
          ["只看切削平面 Ps", "Ps"],
          ["只看正交平面 Po", "Po"],
        ],
        value: "all",
        onChange(v) {
          state.planeMode = v;
          build();
        },
      });

      ui.toggle(toolsEl, {
        value: true,
        label: "参考平面",
        onChange(on) {
          state.planesOn = on;
          build();
        },
      });

      const resetBtn = document.createElement("button");
      resetBtn.type = "button";
      resetBtn.className = "tool-btn";
      resetBtn.textContent = "重置视角";
      resetBtn.setAttribute("aria-label", "重置三维视角");
      resetBtn.addEventListener("click", () => scene.resetView());
      toolsEl.appendChild(resetBtn);

      const rBeta = ui.readout(readoutHost, { label: "楔角 β₀", unit: "°" });
      const rRake = ui.readout(readoutHost, { label: "前角类型" });
      const rFlow = ui.readout(readoutHost, { label: "切屑流向" });
      const rTip = ui.readout(readoutHost, { label: "刀尖强度" });

      ui.legend(
        legendHost,
        [
          { label: "前刀面", color: "#8fb4d4" },
          { label: "主后面", color: "#6f8794" },
          { label: "副后面", color: "#a3b1a2" },
          { label: "刀柄", color: "#82968e" },
          { label: "主切削刃 S", color: C.edgeMain },
          { label: "副切削刃 S′", color: C.edgeMinor },
          { label: "刀尖", color: C.tip },
        ],
        { inline: true },
      );

      const quiz = ui.selfTest({
        toolbar: toolsEl,
        stage: stageEl,
        title: "隐藏标注 · 自测",
        prompt: "高亮的是哪个角度或参考平面？",
        items: QUIZ_ITEMS,
        onStart() {
          state.quizKey = null;
          build();
        },
        onHighlight(item) {
          state.quizKey = item.key;
          build();
        },
        onClear() {
          state.quizKey = null;
          build();
        },
      });

      /* ───────────── 状态联动 ───────────── */

      function presetOf(p) {
        return PRESETS.find((x) => x.gamma === p.gamma && x.alpha === p.alpha && x.kr === p.kr && x.ls === p.ls) || null;
      }

      function onParamChange() {
        const match = presetOf(state);
        state.preset = match ? match.key : "custom";
        presetSeg.set(state.preset);
        updateReadouts();
        build();
      }

      function applyPreset(key) {
        const p = PRESETS.find((x) => x.key === key);
        if (!p) return;
        state.gamma = p.gamma;
        state.alpha = p.alpha;
        state.kr = p.kr;
        state.ls = p.ls;
        state.preset = p.key;
        sliders.gamma.set(p.gamma);
        sliders.alpha.set(p.alpha);
        sliders.kr.set(p.kr);
        sliders.ls.set(p.ls);
        presetSeg.set(p.key);
        updateReadouts();
        build();
      }

      function updateReadouts() {
        const beta = 90 - state.gamma - state.alpha;
        rBeta.set(util.fmt(beta, 0), "accent");
        if (state.gamma > 0) rRake.set("正前角", "good");
        else if (state.gamma < 0) rRake.set("负前角", "warn");
        else rRake.set("零前角", "accent");
        if (state.ls > 0) rFlow.set("待加工表面", "blue");
        else if (state.ls < 0) rFlow.set("已加工表面", "warn");
        else rFlow.set("沿法向流出", "accent");
        if (state.ls < 0) rTip.set("受保护", "good");
        else if (state.ls > 0) rTip.set("较弱", "warn");
        else rTip.set("一般", "accent");
        noteEl.textContent =
          "γ₀ + β₀ + α₀ = 90°；γ₀、α₀、β₀ 在正交平面 Po 内测量，κr 在基面 Pr 内，λs 在切削平面 Ps 内。正刃倾角使刀尖成为主切削刃上的最高点；负刃倾角使刀尖成为最低点，有利于保护刀尖、提高刀头强度。";
      }

      /* ───────────── 绘制 ───────────── */

      function build() {
        scene.clear();

        const p = { gamma: state.gamma, alpha: state.alpha, kr: state.kr, ls: state.ls };
        const gam = rad(p.gamma);
        const alp = rad(p.alpha);
        const kr = rad(p.kr);
        const lam = rad(p.ls);
        const geo = computeTool(p);
        const { u, n, h2, e1, e2, rDir, fA, gb, Mh, Nh } = geo;

        const quizKey = state.quizKey;
        const planeQuiz = quizKey && PLANE_KEYS.includes(quizKey);
        const angleQuiz = quizKey && ANGLE_KEYS.includes(quizKey);
        const labelsOn = !quizKey;

        // 模型坐标 → 画面坐标
        const Wp = (pt) => [pt[0] + OFF[0], pt[1] + OFF[1], pt[2] + OFF[2]];
        const poly = (pts, opts) => scene.addPolygon(pts.map(Wp), opts);
        const line = (a, b, opts) => scene.addLine(Wp(a), Wp(b), opts);
        const arrow = (a, b, opts) => scene.addArrow(Wp(a), Wp(b), opts);
        const path = (pts, opts) => scene.addPath(pts.map(Wp), opts);
        const label = (pt, text, opts) => scene.addLabel(Wp(pt), text, opts);
        const circle = (center, axis, radius, opts) => scene.addCircle(Wp(center), axis, radius, opts);

        const fontBody = '600 11.5px "Segoe UI", "Microsoft YaHei", "PingFang SC", sans-serif';
        const fontAngle = '700 13px "Segoe UI", "Microsoft YaHei", "PingFang SC", sans-serif';
        const fontSmall = '600 11px "Segoe UI", "Microsoft YaHei", "PingFang SC", sans-serif';
        const bg = "rgba(8,20,16,0.86)";

        const P = [0, 0, 0];
        const feed = [-1, 0, 0]; // 进给方向（由刀尖指向外侧，−x）
        const tM = GEO.mainHalf / Math.cos(lam);
        const M = V.mul(e1, tM);
        const N = [h2[0] * GEO.minorHalf, geo.ty * GEO.minorHalf, h2[2] * GEO.minorHalf];

        /* 1. 刀柄（斜向刀头背面伸出，与背面贴合） */
        {
          const m = V.mul(V.add(Mh, Nh), 0.5);
          const eh = V.norm(V.sub(Nh, Mh));
          const half = 0.3 * V.len(V.sub(Nh, Mh));
          const yTop = Math.max(GEO.bottomY + 0.24, Math.min(M[1], N[1], 0) - 0.07);
          const yBot = GEO.bottomY + 0.055;
          const L = GEO.shankLen;
          const corner = (side, y, along) => [
            m[0] + eh[0] * half * side + gb[0] * along,
            y,
            m[2] + eh[2] * half * side + gb[2] * along,
          ];
          const Fp = corner(1, yTop, 0);
          const Fn = corner(-1, yTop, 0);
          const Gp = corner(1, yBot, 0);
          const Gn = corner(-1, yBot, 0);
          const Rp = corner(1, yTop, L);
          const Rn = corner(-1, yTop, L);
          const Sp = corner(1, yBot, L);
          const Sn = corner(-1, yBot, L);
          const shankFaces = [
            { pts: [Fp, Fn, Rn, Rp], fill: "#82968e" },
            { pts: [Gp, Gn, Sn, Sp], fill: "#4c5d57" },
            { pts: [Fp, Gp, Sp, Rp], fill: "#73877f" },
            { pts: [Fn, Gn, Sn, Rn], fill: "#667a73" },
            { pts: [Rp, Rn, Sn, Sp], fill: "#5c706a" },
          ];
          shankFaces.forEach((f) => poly(f.pts, { fill: f.fill, stroke: "rgba(255,255,255,0.10)", lineWidth: 1, alpha: 1 }));
          if (labelsOn) {
            label(V.add(corner(0, yTop, L * 0.56), [0, 0.26, 0]), "刀柄", {
              color: "#dbe8e2",
              bg,
              font: fontBody,
              depthBias: -9,
            });
          }
        }

        /* 2. 刀头五面体 */
        geo.faces.forEach((f) => {
          if (f.pts.length < 3) return;
          const style = FACE_STYLE[f.id] || { fill: "#7d929b" };
          poly(f.pts, {
            fill: style.fill,
            stroke: "rgba(255,255,255,0.26)",
            lineWidth: 1.3,
            alpha: 1,
            depthBias: 0,
          });
        });

        // 刀头的辅助棱线：主后面与副后面的交棱、底面各棱，帮助分辨三个刀面
        {
          const Pb = solve3([geo.nA, geo.nA2, [0, -1, 0]], [0, 0, -GEO.bottomY]);
          const Mb = solve3([geo.nA, gb, [0, -1, 0]], [0, V.dot(gb, Mh), -GEO.bottomY]);
          const Nb = solve3([geo.nA2, gb, [0, -1, 0]], [0, V.dot(gb, Mh), -GEO.bottomY]);
          if (Pb && Mb && Nb) {
            const edgeCol = "rgba(244,236,217,0.42)";
            line(P, Pb, { color: edgeCol, width: 1.5, depthBias: -1.6 });
            line(Pb, Mb, { color: edgeCol, width: 1.4, depthBias: -1.6 });
            line(Pb, Nb, { color: edgeCol, width: 1.4, depthBias: -1.6 });
            line(M, Mb, { color: edgeCol, width: 1.4, depthBias: 1.2 });
            line(N, Nb, { color: edgeCol, width: 1.4, depthBias: 1.2 });
          }
        }

        /* 3. 两条切削刃 + 刀尖 */
        const edgeM = V.mul(e1, tM);
        const edgeN = N;
        line(P, edgeM, { color: C.edgeMain, width: 3.4, depthBias: -2.4 });
        line(P, edgeM, { color: "rgba(255,179,92,0.22)", width: 9, depthBias: -2.2 });
        line(P, edgeN, { color: C.edgeMinor, width: 2.8, depthBias: -2.4 });
        line(P, edgeN, { color: "rgba(255,224,138,0.20)", width: 8, depthBias: -2.2 });
        circle(P, Y, 0.045, {
          color: C.tip,
          fill: "rgba(255,241,201,0.95)",
          width: 1.6,
          segments: 20,
          closed: true,
          depthBias: -7,
        });

        /* 4. 参考平面 */
        function rectIn(a, b, s0, s1, t0, t1) {
          return [
            V.add(V.mul(a, s0), V.mul(b, t0)),
            V.add(V.mul(a, s1), V.mul(b, t0)),
            V.add(V.mul(a, s1), V.mul(b, t1)),
            V.add(V.mul(a, s0), V.mul(b, t1)),
          ];
        }
        const planeDefs = {
          Pr: {
            pts: [
              [-1.12, 0, -1.38],
              [1.05, 0, -1.38],
              [1.05, 0, 0.42],
              [-1.12, 0, 0.42],
            ],
            labelPos: [-0.72, 0.02, 0.34],
            color: C.Pr,
          },
          Ps: {
            pts: rectIn(u, Y, -0.34, 1.32, -0.92, 0.8),
            labelPos: V.add(V.mul(u, 0.1), V.mul(Y, 0.78)),
            color: C.Ps,
          },
          Po: {
            pts: rectIn(n, Y, -0.6, 0.92, -0.92, 0.8),
            labelPos: V.add(V.mul(n, -0.5), V.mul(Y, 0.74)),
            color: C.Po,
          },
        };

        function planeVisible(name) {
          if (quizKey) {
            if (planeQuiz) return quizKey === name;
            return true; // 角度自测时三个平面都留作参照，但不高亮
          }
          if (!state.planesOn) return false;
          return state.planeMode === "all" || state.planeMode === name;
        }

        PLANE_KEYS.forEach((name) => {
          if (!planeVisible(name)) return;
          const def = planeDefs[name];
          const strong = planeQuiz && quizKey === name;
          poly(def.pts, {
            fill: def.color,
            alpha: strong ? 0.26 : 0.085,
            stroke: null,
            shade: false,
            depthBias: strong ? -6 : -0.4,
            glow: strong ? def.color : null,
          });
          for (let i = 0; i < def.pts.length; i++) {
            const a = def.pts[i];
            const b = def.pts[(i + 1) % def.pts.length];
            if (strong) {
              line(a, b, { color: def.color, width: 10, alpha: 0.2, depthBias: -6.6 });
              line(a, b, { color: "#fff6d6", width: 3.2, alpha: 0.95, depthBias: -7 });
              line(a, b, { color: def.color, width: 5.4, alpha: 0.28, depthBias: -6.8 });
            } else {
              line(a, b, { color: def.color, width: 1.3, alpha: 0.88, depthBias: -4.2 });
            }
          }
          if (labelsOn) {
            label(def.labelPos, PLANE_LABEL[name], {
              color: def.color,
              bg,
              border: util.rgba(def.color, 0.35),
              font: fontBody,
              depthBias: -9,
            });
          }
        });

        /* 5. 角度弧与参考线 */
        const negY = [0, -1, 0];
        const arcDefs = {
          rake: {
            color: C.gamma,
            radius: 0.66,
            labelRadius: 0.9,
            basis: [n, Y],
            a0: 0,
            a1: -gam,
            legs: [
              { dir: n, len: 0.92, color: C.Pr, dash: [5, 4] },
              { dir: rDir, len: 1.02, color: C.gamma },
            ],
            text: "γ₀",
          },
          clearance: {
            color: C.alpha,
            radius: 0.46,
            labelRadius: 0.74,
            basis: [n, Y],
            a0: -PI / 2,
            a1: -PI / 2 + alp,
            legs: [
              { dir: negY, len: 0.82, color: C.Ps, dash: [5, 4] },
              { dir: fA, len: 0.74, color: C.alpha },
            ],
            text: "α₀",
          },
          wedge: {
            color: C.beta,
            radius: 0.3,
            labelRadius: 0.5,
            basis: [n, Y],
            a0: -gam,
            a1: -PI / 2 + alp,
            legs: [
              { dir: rDir, len: 0.66, color: C.gamma },
              { dir: fA, len: 0.66, color: C.alpha },
            ],
            text: "β₀",
          },
          approach: {
            color: C.kappa,
            radius: 0.62,
            labelRadius: 0.92,
            basis: [feed, [0, 0, -1]],
            a0: 0,
            a1: kr,
            legs: [
              { dir: feed, len: 1.3, color: C.kappa, arrowHead: 9 },
              { dir: u, len: 1.2, color: C.kappa, dash: [6, 4] },
            ],
            text: "κr",
          },
          inclination: {
            color: C.lambda,
            radius: 0.72,
            labelRadius: 0.96,
            basis: [u, Y],
            a0: 0,
            // e1 = u·cos λs − Y·sin λs，在 (u, Y) 基底中对应角度 −λs
            a1: -lam,
            legs: [
              { dir: u, len: 1.2, color: C.Ps, dash: [5, 4] },
              { dir: e1, len: 1.08, color: C.lambda },
            ],
            text: "λs",
            // 标签放在角弧所在一侧：正 λs 弧在 u 下方，负 λs 弧在 u 上方
            customLabel: V.add(V.mul(u, 0.16), V.mul(Y, state.ls >= 0 ? -0.26 : 0.26)),
          },
        };

        function drawLeg(leg, highlight) {
          const end = V.mul(leg.dir, leg.len);
          if (highlight) {
            line(P, end, { color: C.quiz, width: 9, alpha: 0.2, depthBias: -7.6 });
            if (leg.arrowHead) arrow(P, end, { color: C.quiz, width: 3.4, arrowHead: leg.arrowHead + 2, depthBias: -8 });
            else line(P, end, { color: C.quiz, width: 3.4, alpha: 1, depthBias: -8 });
            return;
          }
          if (leg.arrowHead) {
            arrow(P, end, { color: leg.color, width: 2.5, arrowHead: leg.arrowHead, depthBias: -5 });
          } else if (leg.dash) {
            line(P, end, { color: leg.color, width: 2.0, dash: leg.dash, alpha: 0.92, depthBias: -4.8 });
          } else {
            line(P, end, { color: leg.color, width: 2.5, alpha: 0.95, depthBias: -4.8 });
          }
        }

        function drawArc(key, highlight) {
          const def = arcDefs[key];
          drawLeg(def.legs[0], highlight);
          drawLeg(def.legs[1], highlight);
          if (Math.abs(def.a1 - def.a0) < 0.004) return;
          const pts = arcPoints(P, def.basis[0], def.basis[1], def.radius, def.a0, def.a1);
          if (highlight) {
            // 用半透明扇形把角度区域整体照亮，即使角度很小也能看清
            poly([P, ...pts, P], { fill: C.quiz, alpha: 0.16, stroke: null, shade: false, depthBias: -7.4 });
            path(pts, { color: C.quiz, width: 13, alpha: 0.22, depthBias: -8.2 });
            path(pts, { color: C.quiz, width: 4.6, alpha: 1, depthBias: -8.6 });
            // 弧两端的小圆点，强调这是被问到的角
            [pts[0], pts[pts.length - 1]].forEach((pt) => {
              circle(pt, def.basis[0], 0.036, {
                color: C.quiz,
                fill: "rgba(255,231,163,0.95)",
                width: 1.4,
                segments: 14,
                closed: true,
                depthBias: -9,
              });
            });
          } else {
            path(pts, { color: def.color, width: 2.7, alpha: 0.95, depthBias: -6 });
          }
        }

        function arcAllowed(key) {
          if (quizKey) return quizKey === key;
          if (state.planeMode === "all") return true;
          return PLANE_ARCS[state.planeMode].includes(key);
        }

        ANGLE_KEYS.forEach((key) => {
          if (!arcAllowed(key)) return;
          drawArc(key, !!angleQuiz);
        });

        // 角度自测时只保留被问到的弧和它的两条边；答题前不出现任何文字
        if (labelsOn) {
          ANGLE_KEYS.forEach((key) => {
            if (!arcAllowed(key)) return;
            const def = arcDefs[key];
            if (Math.abs(def.a1 - def.a0) < 0.004) {
              // 角度为 0° 时，弧退化成点，标签放在第一条参考线上
              const dir = def.legs[0].dir;
              label(V.mul(dir, def.labelRadius), def.text, {
                color: def.color,
                bg,
                border: util.rgba(def.color, 0.35),
                font: fontAngle,
                depthBias: -9,
              });
              return;
            }
            const mid = (def.a0 + def.a1) / 2;
            const dir = V.add(V.mul(def.basis[0], Math.cos(mid)), V.mul(def.basis[1], Math.sin(mid)));
            label(def.customLabel || V.mul(dir, def.labelRadius), def.text, {
              color: def.color,
              bg,
              border: util.rgba(def.color, 0.35),
              font: fontAngle,
              depthBias: -9,
            });
          });
        }

        /* 6. 刀面、刀刃、刀尖文字标注（自测时全部隐藏） */
        if (labelsOn) {
          const faceOf = (id) => geo.faces.find((f) => f.id === id) || { pts: [] };
          const centroid = (pts) => pts.reduce((s, v) => V.add(s, v), [0, 0, 0]).map((x) => x / Math.max(1, pts.length));

          const rakeC = centroid(faceOf("rake").pts);
          label(V.add(rakeC, [0, 0.04, 0]), "前刀面", { color: "#eaf4ff", bg, border: "rgba(234,244,255,0.2)", font: fontBody, depthBias: -9 });

          const minorOut = [Math.sin(rad(GEO.krMinor)), 0, Math.cos(rad(GEO.krMinor))];
          label(V.add(V.mul(edgeM, 0.82), V.add(V.mul(n, -0.18), [0, 0.06, 0])), "主切削刃", {
            color: C.edgeMain,
            bg,
            border: "rgba(255,179,92,0.35)",
            font: fontSmall,
            depthBias: -9,
          });
          label(V.add(V.mul(edgeN, 0.56), V.add(V.mul(minorOut, 0.2), [0, 0.1, 0])), "副切削刃", {
            color: C.edgeMinor,
            bg,
            border: "rgba(255,224,138,0.32)",
            font: fontSmall,
            depthBias: -9,
          });
          label([0.14, 0.16, 0.22], "刀尖", { color: C.tip, bg, border: "rgba(255,241,201,0.35)", font: fontSmall, depthBias: -9 });
        }

        scene.render();
      }

      updateReadouts();
      build();

      return {
        destroy() {
          // 3D 场景没有独立动画循环；取消画布监听并释放挂载
          try {
            c.destroy();
          } catch (err) {
            /* 忽略清理异常 */
          }
          if (quiz && typeof quiz.close === "function") {
            try {
              quiz.close();
            } catch (err) {
              /* 忽略清理异常 */
            }
          }
        },
      };
    },
  });
})();
