/*!
 * 行星轮系与转化轮系 — 2K-H 单排内外啮合行星轮系（截面运动示意）
 *
 * 齿数：太阳轮 1  z1 = 20（外齿）
 *       行星轮 2  z2 = 20 × 4（均布，外齿）
 *       内齿圈 3  z3 = 60（内齿）
 *       行星架 H
 * 几何条件：z3 = z1 + 2 z2；装配条件 (z1 + z3)/4 = 20 为整数；邻接条件满足。
 *
 * 转化轮系：给整个轮系叠加 −nH 后，行星架静止，各构件转速 n → n − nH，
 *   i13^H = (n1 − nH)/(n3 − nH) = −z3/z1 = −3（1、3 之间经过一次外啮合，取负号）。
 *
 * 画面采用齿廓相位与运动学严格同步的示意：齿顶高、齿根高取标准值，
 * 但为便于观察，角速度按比例放慢（所有构件同比例，传动比不变）。
 */
(function () {
  "use strict";

  const Z1 = 20;
  const Z2 = 20;
  const Z3 = 60;
  const NP = 4;
  const R1 = Z1 / 2; // 分度圆半径（模型单位，模数 m = 1）
  const R2 = Z2 / 2;
  const R3 = Z3 / 2;
  const HA = 1; // 齿顶高
  const HF = 1.25; // 齿根高
  const RING_OUT = R3 + HF + 6.75; // 内齿圈外缘半径 = 38
  const I13H = -Z3 / Z1; // 转化轮系传动比：−3
  const TAU = Math.PI * 2;
  const PHI0 = [0, 90, 180, 270].map((d) => (d * Math.PI) / 180); // 4 个行星轮初始位置（均布）
  const O2 = -Math.PI / Z2; // 行星轮初始相位：内外两个啮合点处均为齿槽，恰好与太阳轮/内齿圈的齿对中

  const C = {
    sun: "#ffb257",
    sunLt: "#ffe3bb",
    sunDk: "#d97534",
    planet: "#62dcc0",
    planetLt: "#c8fff2",
    planetDk: "#1f8e77",
    ring: "#8fb1ff",
    ringLt: "#d6e3ff",
    ringDk: "#4568b3",
    carrier: "#f4ecd9",
    amber: "#ffd166",
    ink: "#f4ecd9",
  };
  const FONT = '"Segoe UI", "Microsoft YaHei", "PingFang SC", sans-serif';
  const MONO = '"Cascadia Code", "Consolas", "Segoe UI", monospace';

  // ui.segmented 的选项是 [显示文字, 值]
  const MODE_OPTIONS = [
    ["固定太阳轮", "fix-sun"],
    ["固定内齿圈", "fix-ring"],
    ["固定行星架", "fix-carrier"],
    ["差动双输入", "diff"],
  ];

  /**
   * 运动学求解（全部为瞬时转速，单位 r/min，逆时针为正）。
   * 只用齿数关系，不做除法求 i13^H，避免 n3 = nH 时出现 0/0。
   */
  function solve(mode, n1In, nHIn) {
    let n1;
    let nH;
    let n3;
    if (mode === "fix-sun") {
      n1 = 0;
      nH = nHIn;
      n3 = ((Z1 + Z3) / Z3) * nH; // n3 = 4/3 · nH
    } else if (mode === "fix-ring") {
      n1 = n1In;
      n3 = 0;
      nH = (Z1 / (Z1 + Z3)) * n1; // nH = n1 / 4
    } else if (mode === "fix-carrier") {
      n1 = n1In;
      nH = 0;
      n3 = -(Z1 / Z3) * n1; // n3 = −n1 / 3
    } else {
      n1 = n1In;
      nH = nHIn;
      // (n1 − nH) + (Z3/Z1)(n3 − nH) = 0  →  n3 = [(z1 + z3) nH − z1 n1] / z3
      n3 = ((Z1 + Z3) * nH - Z1 * n1) / Z3; // (4 nH − n1)/3
    }
    const rel1 = n1 - nH;
    const rel3 = n3 - nH;
    const n2H = -(Z1 / Z2) * rel1; // 转化轮系中 (n1 − nH)/(n2 − nH) = −z2/z1
    const n2 = nH + n2H;
    const stall = Math.abs(n1) < 1e-9 && Math.abs(nH) < 1e-9 && Math.abs(n3) < 1e-9;
    return { n1, nH, n3, n2, n2H, rel1, rel3, i13H: I13H, stall };
  }

  function signOf(v) {
    return Math.abs(v) < 1e-9 ? 0 : v > 0 ? 1 : -1;
  }

  Lab.register({
    id: "planetary",
    chapter: 6,
    priority: 6,
    title: "行星轮系与转化轮系",
    subtitle: "固定不同构件看转速怎么变；给整个轮系叠加 −n_H，周转轮系立刻变成假想的定轴轮系。",
    type: "运动仿真",
    stars: 5,
    page: "教材第 203–206 页（§6-10 周转轮系）",
    tags: ["2K-H 行星轮系", "转化轮系", "传动比", "差动轮系"],
    render(mount, Lab) {
      const { ui, util } = Lab;

      mount.innerHTML = `
        <div class="workbench wb-planetary">
          <section class="stage-panel">
            <div class="stage-topbar">
              <div class="stage-heading">
                <div class="stage-title">2K-H 单排内外啮合行星轮系</div>
                <div class="stage-subtitle">切换固定构件，或叠加 −n_H 把周转轮系转化为定轴轮系</div>
              </div>
              <div class="stage-tools" data-tools></div>
            </div>
            <div class="canvas-wrap" data-stage>
              <span class="stage-tag" data-stage-tag><i></i><span data-stage-tag-text>原轮系 · 绝对转速</span></span>
            </div>
            <div class="stage-caption">
              z<sub>1</sub> = 20、z<sub>2</sub> = 20（4 个均布）、z<sub>3</sub> = 60，满足
              z<sub>3</sub> = z<sub>1</sub> + 2z<sub>2</sub> 与装配条件 (z<sub>1</sub>+z<sub>3</sub>)/4 = 20。
              传动比按 i<sub>ab</sub> = n<sub>a</sub>/n<sub>b</sub> 记（下标依次为分子、分母）；
              规定逆时针（从 +z 端看）为正；动画角速度按比例放慢，传动比关系不变。
            </div>
          </section>
          <aside class="control-panel">
            <div class="panel-heading"><strong>控制台</strong><span>LIVE</span></div>
            <div class="control-scroll">
              <section class="control-section">
                <h4 class="control-heading" data-mode-heading>工况 · 固定构件</h4>
                <div class="pf-modes" data-mode></div>
                <p class="pf-constraint" data-constraint></p>
                <div data-convert-btn></div>
              </section>
              <section class="control-section">
                <h4 class="control-heading">输入转速</h4>
                <div data-n1></div>
                <div data-nh></div>
              </section>
              <section class="control-section">
                <h4 class="control-heading">实时读数</h4>
                <div class="readout-grid" data-readouts></div>
              </section>
            </div>
          </aside>
          <section class="pf-convert" aria-label="转化轮系对照与观察">
            <div class="pf-convert-main">
              <div class="pf-convert-head">
                <strong>转化轮系对照</strong>
                <span class="pf-convert-formula">n′ = n − n<sub>H</sub>　·　i<sub>13</sub><sup>H</sup> = (n<sub>1</sub> − n<sub>H</sub>)/(n<sub>3</sub> − n<sub>H</sub>) = −z<sub>3</sub>/z<sub>1</sub> = −3</span>
              </div>
              <div class="pf-convert-table" data-convert-table></div>
              <p class="pf-convert-foot" data-convert-foot></p>
            </div>
            <div class="pf-observe">
              <h4 class="control-heading">观察 · 传动比与转向</h4>
              <div class="callout pf-insight" data-insight></div>
              <p class="readout-note" data-readout-note></p>
            </div>
          </section>
        </div>`;

      const root = mount.querySelector(".wb-planetary");
      const stageEl = root.querySelector("[data-stage]");
      const toolsEl = root.querySelector("[data-tools]");
      const tagEl = root.querySelector("[data-stage-tag]");
      const tagTextEl = root.querySelector("[data-stage-tag-text]");
      const modeHost = root.querySelector("[data-mode]");
      const n1Host = root.querySelector("[data-n1]");
      const nHHost = root.querySelector("[data-nh]");
      const constraintEl = root.querySelector("[data-constraint]");
      const modeHeadingEl = root.querySelector("[data-mode-heading]");
      const convertHost = root.querySelector("[data-convert-btn]");
      const readoutHost = root.querySelector("[data-readouts]");
      const noteEl = root.querySelector("[data-readout-note]");
      const insightEl = root.querySelector("[data-insight]");
      const tableEl = root.querySelector("[data-convert-table]");
      const footEl = root.querySelector("[data-convert-foot]");

      const playback = ui.playback(toolsEl, { playing: true, speed: 1, speeds: [0.25, 0.5, 1, 2] });

      const modeSeg = ui.segmented(modeHost, {
        label: "固定哪个构件（差动为双输入）",
        options: MODE_OPTIONS,
        value: "fix-ring",
        onChange(v) {
          mode = v;
          updateUI();
        },
      });
      // core 的分段控件需显式 set 一次才会亮起初始选项
      modeSeg.set("fix-ring");

      const n1Slider = ui.slider(n1Host, {
        label: "太阳轮输入转速 n1",
        min: -120,
        max: 120,
        step: 5,
        value: 60,
        unit: "r/min",
        decimals: 0,
        onInput(v) {
          n1In = v;
          updateUI();
        },
      });
      const nHSlider = ui.slider(nHHost, {
        label: "行星架输入转速 nH",
        min: -120,
        max: 120,
        step: 5,
        value: 45,
        unit: "r/min",
        decimals: 0,
        onInput(v) {
          nHIn = v;
          updateUI();
        },
      });

      const convertBtn = ui.button(convertHost, {
        label: "切换到转化轮系",
        className: "btn--primary pf-convert-btn",
        title: "给整个轮系叠加 −nH，使行星架假想静止，转速变为 n − nH",
        onClick() {
          transformed = !transformed;
          updateUI();
        },
      });

      const rN1 = ui.readout(readoutHost, { label: "太阳轮 1 · n1", unit: "r/min", value: "+0.0" });
      const rNH = ui.readout(readoutHost, { label: "行星架 H · nH", unit: "r/min", value: "+0.0" });
      const rN3 = ui.readout(readoutHost, { label: "内齿圈 3 · n3", unit: "r/min", value: "+0.0" });
      const rN2 = ui.readout(readoutHost, { label: "行星轮 2 · n2（绝对）", unit: "r/min", value: "+0.0" });
      const rN2H = ui.readout(readoutHost, { label: "行星轮 2 · n2 − nH（相对）", unit: "r/min", value: "+0.0" });
      const rI = ui.readout(readoutHost, { label: "转化轮系传动比 i13^H", value: "−3.000" });

      const c = Lab.mountCanvas(stageEl, { label: "2K-H 行星轮系截面运动示意" });
      const ctx = c.ctx;

      let mode = "fix-ring";
      let n1In = 60;
      let nHIn = 45;
      let transformed = false;
      let transP = 0; // 0 = 原轮系（绝对转速），1 = 转化轮系（相对转速）
      let theta1 = 0; // 太阳轮绝对转角（rad）
      let thetaH = 0; // 行星架绝对转角（rad）
      let k = solve(mode, n1In, nHIn);
      let dirty = true;
      let destroyed = false;
      let raf = 0;
      let lastT = 0;

      const VIS_RATE = TAU * (0.35 / 60); // 1 r/min 对应的画面角速度（rad/s）：60 r/min 时约 0.35 r/s

      function setReadoutLabel(readout, html) {
        const el = readout.root.querySelector(".readout-label");
        if (el) el.innerHTML = html;
      }

      function pad(v) {
        return util.signed(v, 1);
      }

      // 去掉无意义尾零的数值（用于讲解中的 n 与传动比数值）；负号统一用数学减号
      function fmtNum(v, digits = 2) {
        const n = Number(v);
        if (!Number.isFinite(n)) return "—";
        let s = n.toFixed(digits);
        if (s.indexOf(".") >= 0) s = s.replace(/0+$/, "").replace(/\.$/, "");
        return s.replace("-", "−");
      }

      // 负数作分数的一项时加括号，如 60/(−20)
      function parenNum(v) {
        const s = fmtNum(v);
        return v < 0 ? "(" + s + ")" : s;
      }

      function updateUI() {
        k = solve(mode, n1In, nHIn);
        const diff = mode === "diff";
        // 只显示当前工况下真正可调的输入；被固定的构件由约束确定，不给出可拖动的假输入
        n1Host.hidden = !(mode === "fix-ring" || mode === "fix-carrier" || diff);
        nHHost.hidden = !(mode === "fix-sun" || diff);

        let constraint = "";
        if (mode === "fix-sun") constraint = "固定太阳轮：n1 ≡ 0，输入 nH，从动内齿圈 n3 = 4nH/3。";
        else if (mode === "fix-ring") constraint = "固定内齿圈：n3 ≡ 0，输入 n1，行星架 nH = n1/4（减速输出）。";
        else if (mode === "fix-carrier") constraint = "固定行星架：nH ≡ 0，周转轮系退化为定轴轮系，n3 = −n1/3。";
        else constraint = "差动：n1、nH 是两个独立输入（F = 2），从动内齿圈 n3 = (4nH − n1)/3。";
        // 转化轮系里只有行星架相对静止；“固定太阳轮”等是原轮系的约束，必须加“原轮系”限定
        if (modeHeadingEl) modeHeadingEl.textContent = transformed ? "工况 · 原轮系约束" : "工况 · 固定构件";
        constraintEl.textContent =
          (transformed ? "原轮系" : "") +
          constraint +
          " 逆时针为正。" +
          (transformed ? " 转化后：行星架 H 相对静止，作为转化轮系机架；各轮取相对转速 n − nH。" : "");

        convertBtn.textContent = transformed ? "返回原轮系（取消 −n_H）" : "切换到转化轮系";
        convertBtn.setAttribute("aria-pressed", String(transformed));
        convertBtn.classList.toggle("is-on", transformed);
        convertBtn.title = transformed
          ? "返回原轮系：去掉 −nH 叠加，恢复绝对转速 n"
          : "给整个轮系叠加 −nH，使行星架假想静止，转速变为 n − nH";

        // 读数标签：转化后 1、3、H 的读数都变成 n − nH；n2 绝对转速仅作对照
        if (transformed) {
          setReadoutLabel(rN1, "太阳轮 1 · n<sub>1</sub> − n<sub>H</sub>");
          setReadoutLabel(rNH, "行星架 H · n<sub>H</sub> − n<sub>H</sub>");
          setReadoutLabel(rN3, "内齿圈 3 · n<sub>3</sub> − n<sub>H</sub>");
          setReadoutLabel(rN2, "行星轮 2 · n<sub>2</sub>（绝对，对照）");
          setReadoutLabel(rN2H, "行星轮 2 · n<sub>2</sub> − n<sub>H</sub>（相对）");
        } else {
          setReadoutLabel(rN1, "太阳轮 1 · n<sub>1</sub>");
          setReadoutLabel(rNH, "行星架 H · n<sub>H</sub>");
          setReadoutLabel(rN3, "内齿圈 3 · n<sub>3</sub>");
          setReadoutLabel(rN2, "行星轮 2 · n<sub>2</sub>（绝对）");
          setReadoutLabel(rN2H, "行星轮 2 · n<sub>2</sub> − n<sub>H</sub>（相对）");
        }
        setReadoutLabel(rI, "转化轮系传动比 i<sub>13</sub><sup>H</sup>");

        rN1.set(pad(transformed ? k.rel1 : k.n1), "accent");
        rNH.set(pad(transformed ? k.nH - k.nH : k.nH), "good");
        rN3.set(pad(transformed ? k.rel3 : k.n3), "blue");
        rN2.set(pad(k.n2));
        rN2H.set(pad(k.n2H), "warn");
        rI.set(util.signed(I13H, 3), "accent");

        tagTextEl.textContent = transformed ? "转化轮系 · H 为机架 · 相对转速" : "原轮系 · 绝对转速";
        tagEl.classList.toggle("is-cyan", transformed);

        noteEl.innerHTML = transformed
          ? "转化后：行星架 H 相对静止（n′<sub>H</sub> = n<sub>H</sub> − n<sub>H</sub> = 0），作为转化轮系机架；各轮取相对转速 n′ = n − n<sub>H</sub>。屏幕上行星轮的自转即 n<sub>2</sub> − n<sub>H</sub>。"
          : "n<sub>2</sub> = 2n<sub>H</sub> − n<sub>1</sub>；n<sub>2</sub> − n<sub>H</sub> = −(z<sub>1</sub>/z<sub>2</sub>)(n<sub>1</sub> − n<sub>H</sub>) = n<sub>H</sub> − n<sub>1</sub>（z<sub>1</sub> = z<sub>2</sub>）。";

        // 读数对照表：原转速 n 与转化转速 n − nH 并排
        const rows = [
          ["太阳轮 1", C.sun, k.n1, k.n1 - k.nH, "n<sub>1</sub>"],
          ["行星轮 2", C.planet, k.n2, k.n2 - k.nH, "n<sub>2</sub>"],
          ["内齿圈 3", C.ring, k.n3, k.n3 - k.nH, "n<sub>3</sub>"],
          ["行星架 H", C.carrier, k.nH, 0, "n<sub>H</sub>"],
        ];
        const head =
          '<div class="pf-crow pf-crow--head">' +
          '<span class="pf-cell pf-cell--part">构件</span>' +
          '<span class="pf-cell pf-num' + (transformed ? "" : " is-live") + '">原转速 n（r/min）</span>' +
          '<span class="pf-cell pf-num' + (transformed ? " is-live" : "") + '">转化转速 n′ = n − n<sub>H</sub>（r/min）</span>' +
          "</div>";
        tableEl.innerHTML =
          head +
          rows
            .map(
              (r) =>
                '<div class="pf-crow">' +
                '<span class="pf-cell pf-cell--part"><i style="background:' + r[1] + '"></i>' + r[0] + "</span>" +
                '<span class="pf-cell pf-num' + (transformed ? "" : " is-live") + '">' + pad(r[2]) + "</span>" +
                '<span class="pf-cell pf-num' + (transformed ? " is-live" : "") + '">' + pad(r[3]) + "</span>" +
                "</div>",
            )
            .join("");

        if (transformed) {
          footEl.innerHTML = "右列就是屏幕上各构件的转速：n′ = n − n<sub>H</sub>，行星架 n′<sub>H</sub> = 0。";
        } else if (Math.abs(k.n3 - k.nH) < 1e-9) {
          footEl.innerHTML = "此时 n<sub>3</sub> − n<sub>H</sub> = 0（三构件同速），不能直接用转速差相除；i<sub>13</sub><sup>H</sup> 恒由齿数确定为 −z<sub>3</sub>/z<sub>1</sub> = −3。";
        } else {
          footEl.innerHTML = "对照表左列是绝对转速，右列是叠加 −n<sub>H</sub> 后的相对转速；i<sub>13</sub><sup>H</sup> = −z<sub>3</sub>/z<sub>1</sub> 由齿数确定，不随工况改变。";
        }

        // 观察说明。传动比一律按 i_ab = n_a/n_b：下标 a 是分子、b 是分母。
        // 固定太阳轮时 i_H3 = n_H/n_3 = 3/4，i_3H = n_3/n_H = 4/3，二者互为倒数。
        const lead = transformed ? (mode === "diff" ? "原轮系为" : "原轮系") : "";
        const n1Txt = parenNum(k.n1);
        const nHTxt = parenNum(k.nH);
        const n3Txt = parenNum(k.n3);
        let base = "";
        if (mode === "fix-sun") {
          base =
            lead +
            "固定太阳轮（n<sub>1</sub> = 0）：由 i<sub>13</sub><sup>H</sup> = (0 − n<sub>H</sub>)/(n<sub>3</sub> − n<sub>H</sub>) = −3，得 n<sub>3</sub> = 4n<sub>H</sub>/3，与 n<sub>H</sub> 同向。" +
            "按 i<sub>ab</sub> = n<sub>a</sub>/n<sub>b</sub>：i<sub>H3</sub> = n<sub>H</sub>/n<sub>3</sub> = " +
            nHTxt + "/" + n3Txt + " = 3/4（= z<sub>3</sub>/(z<sub>1</sub>+z<sub>3</sub>)）；" +
            "其倒数 i<sub>3H</sub> = n<sub>3</sub>/n<sub>H</sub> = " + n3Txt + "/" + nHTxt +
            " = 4/3（= 1 + z<sub>1</sub>/z<sub>3</sub>），二者互为倒数。";
        } else if (mode === "fix-ring") {
          base =
            lead +
            "固定内齿圈（n<sub>3</sub> = 0）：n<sub>H</sub> = z<sub>1</sub>/(z<sub>1</sub>+z<sub>3</sub>)·n<sub>1</sub> = n<sub>1</sub>/4，与 n<sub>1</sub> 同向。" +
            "按 i<sub>ab</sub> = n<sub>a</sub>/n<sub>b</sub>：i<sub>1H</sub> = n<sub>1</sub>/n<sub>H</sub> = " +
            n1Txt + "/" + nHTxt + " = 4（= 1 + z<sub>3</sub>/z<sub>1</sub>）；" +
            "其倒数 i<sub>H1</sub> = n<sub>H</sub>/n<sub>1</sub> = " + nHTxt + "/" + n1Txt +
            " = 1/4，二者互为倒数（减速输出）。";
        } else if (mode === "fix-carrier") {
          base =
            lead +
            "固定行星架（n<sub>H</sub> = 0）：周转轮系退化为定轴轮系。" +
            "按 i<sub>ab</sub> = n<sub>a</sub>/n<sub>b</sub>：i<sub>31</sub> = n<sub>3</sub>/n<sub>1</sub> = " +
            n3Txt + "/" + n1Txt + " = −1/3（= −z<sub>1</sub>/z<sub>3</sub>）；" +
            "i<sub>13</sub> = n<sub>1</sub>/n<sub>3</sub> = " + n1Txt + "/" + n3Txt +
            " = −3（= −z<sub>3</sub>/z<sub>1</sub>），二者互为倒数；内齿圈与太阳轮反向。";
        } else {
          base =
            lead +
            "差动（F = 2）：n<sub>1</sub>、n<sub>H</sub> 是两个独立输入；由 z<sub>1</sub>(n<sub>1</sub> − n<sub>H</sub>) + z<sub>3</sub>(n<sub>3</sub> − n<sub>H</sub>) = 0，得 n<sub>3</sub> = [(z<sub>1</sub>+z<sub>3</sub>)n<sub>H</sub> − z<sub>1</sub>n<sub>1</sub>]/z<sub>3</sub> = (4n<sub>H</sub> − n<sub>1</sub>)/3；" +
            "转化轮系中仍有 i<sub>13</sub><sup>H</sup> = (n<sub>1</sub> − n<sub>H</sub>)/(n<sub>3</sub> − n<sub>H</sub>) = −z<sub>3</sub>/z<sub>1</sub> = −3。";
        }
        let insight = "";
        let warn = false;
        if (k.stall) {
          warn = true;
          insight =
            "<strong>输入转速为 0：无法传递运动。</strong>当前工况的自由度 F = " +
            (diff ? "2" : "1") +
            "，但不加输入就没有确定的运动；被固定构件仍为 n = 0。";
        } else if (diff && Math.abs(k.n1 - k.nH) < 1e-9) {
          warn = true;
          insight =
            "<strong>n<sub>1</sub> = n<sub>H</sub>：</strong>三构件像刚体一样同速转动，各构件相对行星架的转速均为 0；此时 i<sub>13</sub><sup>H</sup> 的分子、分母同时为 0，不能由转速差相除求它，但它仍由齿数确定为 −3。";
        } else {
          insight = base;
        }
        if (transformed) {
          insight =
            "<strong>已切换：</strong>原轮系叠加 −n<sub>H</sub> 后，各轮取相对转速 n′ = n − n<sub>H</sub>；转化后行星架 H 相对静止（n′<sub>H</sub> = 0），作为转化轮系机架，周转轮系变成定轴轮系（转化轮系）。各构件间的相对运动不变，所以 i<sub>13</sub><sup>H</sup> = (n<sub>1</sub> − n<sub>H</sub>)/(n<sub>3</sub> − n<sub>H</sub>) 不变。" +
            (k.stall
              ? " 当前输入为 0，机构不转动。"
              : diff && Math.abs(k.n1 - k.nH) < 1e-9
                ? " 当前 n<sub>1</sub> = n<sub>H</sub>，转化后各轮相对转速均为 0，转化轮系全部静止；i<sub>13</sub><sup>H</sup> 的分子、分母同为 0，仍由齿数确定为 −3。"
                : " " + base);
        }
        insightEl.innerHTML = insight;
        insightEl.classList.toggle("is-warn", warn);

        dirty = true;
      }

      /* ───────────────────────── 绘图辅助 ───────────────────────── */

      function smooth(t) {
        return t * t * (3 - 2 * t);
      }

      // 带箭头的圆弧（角度为数学角，逆时针为正；sweepDeg 带符号）
      function arcArrow(cx0, cy0, radius, centerDeg, sweepDeg, color, width) {
        if (!sweepDeg || Math.abs(sweepDeg) < 1) return;
        const aStart = util.rad(centerDeg) - util.rad(sweepDeg) / 2;
        const aEnd = util.rad(centerDeg) + util.rad(sweepDeg) / 2;
        const dir = sweepDeg >= 0 ? 1 : -1;
        const N = 26;
        const pts = [];
        for (let i = 0; i <= N; i++) {
          const a = aStart + ((aEnd - aStart) * i) / N;
          pts.push([cx0 + radius * Math.cos(a), cy0 - radius * Math.sin(a)]);
        }
        const tx = -Math.sin(aEnd) * dir;
        const ty = -Math.cos(aEnd) * dir;
        const head = Math.max(7, width * 3.1);
        const end = pts[N];
        const tip = [end[0] + tx * head * 0.45, end[1] + ty * head * 0.45];
        const base = [end[0] - tx * head * 0.55, end[1] - ty * head * 0.55];
        ctx.save();
        ctx.strokeStyle = color;
        ctx.fillStyle = color;
        ctx.lineWidth = width;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.shadowColor = "rgba(0, 0, 0, 0.55)";
        ctx.shadowBlur = 3;
        ctx.beginPath();
        ctx.moveTo(pts[0][0], pts[0][1]);
        for (let i = 1; i < N - 1; i++) ctx.lineTo(pts[i][0], pts[i][1]);
        ctx.lineTo(base[0], base[1]);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(tip[0], tip[1]);
        ctx.lineTo(base[0] - ty * head * 0.55, base[1] + tx * head * 0.55);
        ctx.lineTo(base[0] + ty * head * 0.55, base[1] - tx * head * 0.55);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      // 圆角标签；align: left / right / center
      function tagBox(text, x, y, color, opts) {
        const o = opts || {};
        const font = o.font || "700 11px " + FONT;
        ctx.save();
        ctx.font = font;
        const tw = ctx.measureText(text).width;
        const padX = o.padX == null ? 8 : o.padX;
        const h = o.h == null ? (o.small ? 20 : 23) : o.h;
        const wBox = tw + padX * 2;
        let bx = x;
        if (o.align === "right") bx = x - wBox;
        else if (o.align === "center" || o.align == null) bx = x - wBox / 2;
        const by = y - h / 2;
        ctx.fillStyle = o.bg || "rgba(7, 19, 15, 0.9)";
        Lab.draw.roundRect(ctx, bx, by, wBox, h, 7);
        ctx.fill();
        ctx.strokeStyle = o.border || util.rgba(color, 0.38);
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.fillStyle = color;
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.fillText(text, bx + padX, y + 0.5);
        ctx.restore();
        return wBox;
      }

      // 构件编号徽标；fixed 时附带接地（固定）符号
      function badge(x, y, text, color, fixed) {
        ctx.save();
        ctx.font = "700 11px " + FONT;
        const tw = ctx.measureText(text).width;
        const iconW = fixed ? 13 : 0;
        const padX = 7;
        const wBox = tw + padX * 2 + iconW;
        const h = 20;
        const bx = x - wBox / 2;
        const by = y - h / 2;
        ctx.fillStyle = "rgba(6, 18, 14, 0.92)";
        Lab.draw.roundRect(ctx, bx, by, wBox, h, 7);
        ctx.fill();
        ctx.strokeStyle = util.rgba(color, 0.72);
        ctx.lineWidth = 1.1;
        ctx.stroke();
        if (fixed) {
          const gx = bx + padX + 4;
          const gy = y;
          ctx.strokeStyle = color;
          ctx.lineWidth = 1.25;
          ctx.lineCap = "round";
          ctx.beginPath();
          ctx.moveTo(gx, gy - 5.2);
          ctx.lineTo(gx, gy + 0.4);
          ctx.moveTo(gx - 4.4, gy + 0.4);
          ctx.lineTo(gx + 4.4, gy + 0.4);
          for (let i = 0; i < 3; i++) {
            ctx.moveTo(gx - 4.4 + i * 3.4, gy + 0.4);
            ctx.lineTo(gx - 6.2 + i * 3.4, gy + 3.8);
          }
          ctx.stroke();
        }
        ctx.fillStyle = color;
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.fillText(text, bx + padX + iconW, y + 0.5);
        ctx.restore();
      }

      /* ───────────────────────── 主绘制 ───────────────────────── */

      function draw() {
        const w = c.w;
        const h = c.h;
        if (!w || !h || w < 20 || h < 20) return;
        c.begin();

        const st = solve(mode, n1In, nHIn);
        const stall = st.stall;
        const q = smooth(util.clamp(transP, 0, 1));

        // 参考系显示角：原轮系直接显示绝对转角；转化轮系中把整个轮系减去 θH
        const d1 = theta1 - q * thetaH;
        const dH = (1 - q) * thetaH;
        const d3 = thetaH - (Z1 / Z3) * (theta1 - thetaH) - q * thetaH;
        const d2H = -(Z1 / Z2) * (theta1 - thetaH); // 行星轮相对行星架的自转

        // 图例（底部，自动换行）与几何区
        // 窄画布（上下布局的手机等）：画布只有约 330×288，隐藏内联徽标，固定构件写进图例
        const compact = w < 560;
        const fixSuffix = " · 固定";
        const fixTag = (m) => (mode === m ? (transformed ? " · 原轮系固定" : fixSuffix) : "");
        const legendItems = compact
          ? [
              { t: "1 太阳轮 20齿" + fixTag("fix-sun"), c: C.sun },
              { t: "2 行星轮 20齿 ×4", c: C.planet },
              { t: "3 内齿圈 60齿" + fixTag("fix-ring"), c: C.ring },
              {
                t:
                  "H 行星架" +
                  (transformed
                    ? mode === "fix-carrier"
                      ? " · 原轮系固定/转化机架"
                      : " · 转化机架"
                    : fixTag("fix-carrier")),
                c: C.carrier,
              },
            ]
          : [
              { t: "太阳轮 1 · z1 = 20", c: C.sun },
              { t: "行星轮 2 · z2 = 20（4 个均布）", c: C.planet },
              { t: "内齿圈 3 · z3 = 60", c: C.ring },
              { t: "行星架 H", c: C.carrier },
            ];
        const legFont = "500 " + (compact ? 10 : 10.5) + "px " + FONT;
        ctx.save();
        ctx.font = legFont;
        const gap = compact ? 11 : 18;
        const rows = [];
        let rowX = 14;
        for (const item of legendItems) {
          const tw = ctx.measureText(item.t).width + 14;
          if (rowX + tw > w - 12 && rowX > 14) {
            rows.push([]);
            rowX = 14;
          }
          if (!rows.length) rows.push([]);
          rows[rows.length - 1].push({ x: rowX, t: item.t, c: item.c });
          rowX += tw + gap;
        }
        ctx.restore();
        const legendH = rows.length * 18 + 4;

        const topPad = 40;
        const bottomPad = legendH + 8;
        const availH = h - topPad - bottomPad;
        const Rfit = Math.max(30, Math.min(availH / 2 - 2, w / 2 - 14));
        const s = Rfit / RING_OUT;
        const cx = w / 2;
        const cy = topPad + availH / 2;
        const X = (rU, a) => cx + rU * s * Math.cos(a);
        const Y = (rU, a) => cy - rU * s * Math.sin(a);

        /* 1. 内齿圈 3：外圆 + 内齿廓，按 evenodd 填充成环带 */
        {
          ctx.save();
          ctx.beginPath();
          ctx.arc(cx, cy, RING_OUT * s, 0, TAU);
          ctx.closePath();
          const p = TAU / Z3;
          const rootR = R3 + HF;
          const tipR = R3 - HA;
          let first = true;
          for (let k2 = 0; k2 < Z3; k2++) {
            const a = d3 + k2 * p;
            const seq = [
              [rootR, a - 0.29 * p],
              [tipR, a - 0.12 * p],
              [tipR, a + 0.12 * p],
              [rootR, a + 0.29 * p],
            ];
            for (const item of seq) {
              const x = X(item[0], item[1]);
              const y = Y(item[0], item[1]);
              if (first) {
                ctx.moveTo(x, y);
                first = false;
              } else ctx.lineTo(x, y);
            }
          }
          ctx.closePath();
          const g = ctx.createLinearGradient(cx - RING_OUT * s, cy - RING_OUT * s, cx + RING_OUT * s, cy + RING_OUT * s);
          g.addColorStop(0, "#9dbbf5");
          g.addColorStop(0.48, "#587cc2");
          g.addColorStop(1, "#2f4d86");
          ctx.fillStyle = g;
          ctx.fill("evenodd");
          ctx.strokeStyle = "rgba(207, 223, 255, 0.62)";
          ctx.lineWidth = 1.15;
          ctx.lineJoin = "round";
          ctx.stroke();
          ctx.restore();
        }

        /* 2. 各外齿轮：太阳轮 + 行星轮 */
        function externalGear(centerX, centerY, z, phase, rP, lt, dk, strokeHex) {
          const stroke = util.rgba(strokeHex, 0.85);
          const p = TAU / z;
          const rootR = rP - HF;
          const tipR = rP + HA;
          ctx.save();
          ctx.beginPath();
          let first = true;
          for (let k2 = 0; k2 < z; k2++) {
            const a = phase + k2 * p;
            const seq = [
              [rootR, a - 0.29 * p],
              [tipR, a - 0.13 * p],
              [tipR, a + 0.13 * p],
              [rootR, a + 0.29 * p],
            ];
            for (const item of seq) {
              const x = centerX + item[0] * s * Math.cos(item[1]);
              const y = centerY - item[0] * s * Math.sin(item[1]);
              if (first) {
                ctx.moveTo(x, y);
                first = false;
              } else ctx.lineTo(x, y);
            }
          }
          ctx.closePath();
          const g = ctx.createRadialGradient(centerX - rP * s * 0.25, centerY - rP * s * 0.3, rP * s * 0.08, centerX, centerY, (rP + HA) * s);
          g.addColorStop(0, lt);
          g.addColorStop(1, dk);
          ctx.fillStyle = g;
          ctx.fill();
          ctx.strokeStyle = stroke;
          ctx.lineWidth = 1.35;
          ctx.lineJoin = "round";
          ctx.stroke();
          // 齿根圆内的轮毂暗环，增加层次
          ctx.beginPath();
          ctx.arc(centerX, centerY, Math.max(2, (rP - HF * 2.6) * s), 0, TAU);
          ctx.strokeStyle = util.rgba(strokeHex, 0.3);
          ctx.lineWidth = 1;
          ctx.stroke();
          // 分度圆（细虚线）
          ctx.setLineDash([4, 5]);
          ctx.beginPath();
          ctx.arc(centerX, centerY, rP * s, 0, TAU);
          ctx.strokeStyle = util.rgba(strokeHex, 0.55);
          ctx.lineWidth = 1;
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.restore();
        }

        externalGear(cx, cy, Z1, d1, R1, C.sunLt, C.sunDk, "#ffe2bb");
        const planetCenters = [];
        for (let j = 0; j < NP; j++) {
          const ang = PHI0[j] + dH;
          const px0 = cx + (R1 + R2) * s * Math.cos(ang);
          const py0 = cy - (R1 + R2) * s * Math.sin(ang);
          planetCenters.push([px0, py0, ang]);
          // 行星轮相位：相对行星架的自转 + 随行星架的公转
          externalGear(px0, py0, Z2, O2 + d2H + dH, R2, C.planetLt, C.planetDk, "#c8fff2");
        }
        // 内齿圈分度圆
        ctx.save();
        ctx.setLineDash([5, 6]);
        ctx.beginPath();
        ctx.arc(cx, cy, R3 * s, 0, TAU);
        ctx.strokeStyle = util.rgba(C.ring, 0.55);
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.restore();

        /* 3. 行星架 H：半透明臂 + 轮毂 + 行星轮轴销 */
        ctx.save();
        for (let j = 0; j < NP; j++) {
          const ang = PHI0[j] + dH;
          const ux = Math.cos(ang);
          const uy = -Math.sin(ang);
          const nx = -uy;
          const ny = ux;
          const rA = 4.2;
          const rB = R1 + R2;
          const hwA = 2.0 * s;
          const hwB = 3.0 * s;
          const ax = cx + ux * rA * s;
          const ay = cy + uy * rA * s;
          const bx0 = cx + ux * rB * s;
          const by0 = cy + uy * rB * s;
          ctx.beginPath();
          ctx.moveTo(ax + nx * hwA, ay + ny * hwA);
          ctx.lineTo(bx0 + nx * hwB, by0 + ny * hwB);
          ctx.lineTo(bx0 - nx * hwB, by0 - ny * hwB);
          ctx.lineTo(ax - nx * hwA, ay - ny * hwA);
          ctx.closePath();
          ctx.fillStyle = "rgba(244, 236, 217, 0.14)";
          ctx.fill();
          ctx.strokeStyle = "rgba(244, 236, 217, 0.82)";
          ctx.lineWidth = 1.2;
          ctx.lineJoin = "round";
          ctx.stroke();
        }
        // 行星轮轴销
        for (let j = 0; j < NP; j++) {
          const pc = planetCenters[j];
          ctx.beginPath();
          ctx.arc(pc[0], pc[1], Math.max(3, 2.9 * s), 0, TAU);
          ctx.fillStyle = "rgba(6, 18, 14, 0.94)";
          ctx.fill();
          ctx.strokeStyle = "rgba(244, 236, 217, 0.85)";
          ctx.lineWidth = 1.6;
          ctx.stroke();
        }
        // 中心轮毂
        const hubR = Math.max(9, 4.4 * s);
        ctx.beginPath();
        ctx.arc(cx, cy, hubR, 0, TAU);
        ctx.fillStyle = "rgba(7, 20, 16, 0.95)";
        ctx.fill();
        ctx.strokeStyle = "rgba(244, 236, 217, 0.9)";
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.restore();

        /* 4. 转向箭头（按当前所显示参考系的转速方向；固定构件不画） */
        const showRel = transformed;
        const vSun = showRel ? st.rel1 : st.n1;
        const vRing = showRel ? st.rel3 : st.n3;
        const vCarr = showRel ? 0 : st.nH;
        // 行星轮自转方向只看角速度：原轮系用绝对自转 n2，转化轮系用相对自转 n2H。
        // 不能用取余后的转角符号（theta1、thetaH 都被 % TAU 截断，且 d2abs 混入了整圈数）。
        const vPlanet = showRel ? st.n2H : st.n2;
        const aSun = signOf(vSun);
        const aRing = signOf(vRing);
        const aCarr = signOf(vCarr);
        const aPlanet = signOf(vPlanet);
        // 记录本帧实际用于画箭头的方向（+1 逆时针、−1 顺时针、0 不画），供自动化核对
        stageEl.dataset.arrows = "sun:" + aSun + " ring:" + aRing + " carrier:" + aCarr + " planet:" + aPlanet;
        stageEl.dataset.theta1 = (((theta1 % TAU) + TAU) % TAU).toFixed(3);
        stageEl.dataset.thetaH = (((thetaH % TAU) + TAU) % TAU).toFixed(3);
        // 箭头用比构件底色更亮的颜色，保证压在齿轮体上也清楚
        if (aSun) arcArrow(cx, cy, 6.5 * s, 315, 46 * aSun, "#fff3df", 2.8);
        if (aRing) arcArrow(cx, cy, 34.6 * s, 225, 40 * aRing, "#f2f6ff", 3.0);
        if (aCarr) arcArrow(cx, cy, 25.2 * s, 45, 32 * aCarr, "#fff7e8", 2.8);
        {
          const pc = planetCenters[1]; // 顶部行星轮（90°）
          if (aPlanet) arcArrow(pc[0], pc[1], 6.0 * s, 180, 72 * aPlanet, "#f0fffa", 2.6);
        }

        /* 5. 构件徽标（固定构件带接地符号；窄画布改用图例标注）
           转化轮系中只有行星架 H 是机架：原轮系的固定构件只标“原轮系固定”且不带接地符号。 */
        if (!compact) {
          // 太阳轮 1：放在 135° 空档
          badge(
            X(6.1, util.rad(135)),
            Y(6.1, util.rad(135)),
            "1" + (mode === "fix-sun" ? (transformed ? " 原轮系固定" : " 固定") : ""),
            C.sun,
            mode === "fix-sun" && !transformed,
          );
          // 内齿圈 3：放在环带 135° 处
          badge(
            X(34.6, util.rad(135)),
            Y(34.6, util.rad(135)),
            "3" + (mode === "fix-ring" ? (transformed ? " 原轮系固定" : " 固定") : ""),
            C.ring,
            mode === "fix-ring" && !transformed,
          );
          // 行星轮 2：标在顶部行星轮上（随行星架公转）
          {
            const pc = planetCenters[1];
            badge(pc[0] + 5.9 * s, pc[1], "2", C.planet, false);
          }
        }
        // 行星架 H：中心轮毂
        if (transformed && !compact) {
          badge(cx, cy, "H 转化机架", C.carrier, true);
        } else if (mode === "fix-carrier" && !compact) {
          badge(cx, cy, "H 固定", C.carrier, true);
        } else {
          ctx.save();
          ctx.font = "700 " + Math.max(11, Math.min(14, 3.2 * s)) + "px " + FONT;
          ctx.fillStyle = C.carrier;
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText("H", cx, cy + 0.5);
          ctx.restore();
        }

        /* 6. 自由度 / 输入状态的右上角小标签 */
        const fText = stall
          ? "输入为 0"
          : transformed
            ? "转化轮系 · 定轴"
            : mode === "diff"
              ? "F = 2 · 差动"
              : "F = 1 · 固定 1 个构件";
        tagBox(fText, w - 12, 20, stall ? C.amber : "rgba(244, 236, 217, 0.72)", {
          align: "right",
          font: "600 10.5px " + FONT,
          h: 22,
          padX: 9,
          bg: "rgba(7, 19, 15, 0.82)",
          border: stall ? "rgba(255, 209, 102, 0.55)" : "rgba(244, 236, 217, 0.16)",
        });

        /* 7. 图例 */
        ctx.save();
        ctx.font = legFont;
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        const legTop = h - legendH - 3;
        rows.forEach((row, ri) => {
          const y = legTop + ri * 18 + 9;
          row.forEach((it) => {
            ctx.fillStyle = it.c;
            ctx.beginPath();
            ctx.arc(it.x + 4, y, 3.4, 0, TAU);
            ctx.fill();
            ctx.fillStyle = "rgba(244, 236, 217, 0.66)";
            ctx.fillText(it.t, it.x + 13, y + 0.5);
          });
        });
        ctx.restore();

        /* 8. 输入为 0 时的醒目提示（不参与任何除法） */
        if (stall) {
          tagBox("输入转速为 0 · 无法传递运动", cx, cy, C.amber, {
            align: "center",
            font: "700 12.5px " + FONT,
            h: 30,
            padX: 14,
            bg: "rgba(20, 19, 8, 0.93)",
            border: "rgba(255, 209, 102, 0.6)",
          });
        }
        // 转化进行中的短暂提示
        if (transP > 0.02 && transP < 0.98) {
          tagBox("正在叠加 −n_H …", cx, topPad + 8 + legendH * 0 + 12, "rgba(140, 231, 204, 0.92)", {
            align: "center",
            font: "600 10.5px " + MONO,
            h: 22,
            padX: 9,
            bg: "rgba(7, 22, 17, 0.86)",
            border: "rgba(93, 214, 176, 0.38)",
          });
        }
      }

      /* ───────────────────────── 动画循环 ───────────────────────── */

      function frame(now) {
        if (destroyed) return;
        const dt = lastT ? Math.min(0.05, Math.max(0, (now - lastT) / 1000)) : 0;
        lastT = now;
        let changed = false;
        // 参考系切换动画（0.5 s）：只是显示的过渡，不改变真实运动
        const target = transformed ? 1 : 0;
        if (transP !== target && dt > 0) {
          const step = dt / 0.5;
          transP = target > transP ? Math.min(target, transP + step) : Math.max(target, transP - step);
          changed = true;
        }
        if (playback.state.playing && dt > 0) {
          const sp = playback.state.speed || 1;
          const dAng = VIS_RATE * sp * dt;
          if (!k.stall) {
            theta1 += k.n1 * dAng;
            thetaH += k.nH * dAng;
            theta1 %= TAU;
            thetaH %= TAU;
            changed = true;
          }
        }
        if (changed || dirty) {
          dirty = false;
          draw();
        }
        raf = requestAnimationFrame(frame);
      }

      c.onResize = () => {
        draw();
      };

      updateUI();
      raf = requestAnimationFrame(frame);

      return {
        destroy() {
          destroyed = true;
          if (raf) cancelAnimationFrame(raf);
          raf = 0;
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
