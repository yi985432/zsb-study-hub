/*!
 * cam.js — 凸轮机构与从动件运动规律
 * 对心直动滚子从动件盘形凸轮：等速运动 / 等加速等减速运动 / 简谐运动
 * 凸轮轮廓按反转法直接生成：理论轮廓 = 滚子中心轨迹 r(φ) = r0 + s(360° − φ)，
 * 实际轮廓 = 理论轮廓向内法向偏置滚子半径 rq。
 */
(function () {
  "use strict";

  const U = window.Lab.util;
  const D = window.Lab.draw;
  const P = window.Lab.palette;
  const FONT = '"Segoe UI", "Microsoft YaHei", "PingFang SC", sans-serif';

  const RPM = 60; // 凸轮转速 r/min（动画速度只改变演示快慢）
  const OMEGA = (2 * Math.PI * RPM) / 60; // rad/s
  const R0 = 50; // 基圆半径 mm
  const ROLLER = 7; // 滚子半径 mm
  const FAR_DWELL = 40; // 远休止角 °
  const N_CHART = 720; // 曲线采样数
  // 等速运动在速度跃变边界之后多大角度内仍按“瞬时冲击”读数（也覆盖暂停在边界的情形）
  const IMPACT_TOL_DEG = 2.5;

  const DEFAULTS = { law: "parabolic", rise: 150, ret: 120, lift: 20 };

  const LAWS = {
    constant: {
      name: "等速运动",
      impact: "刚性冲击",
      tone: "red",
      observe:
        "推程中速度 v 为水平线、加速度 a = 0；但推程（回程）起点与终点速度突变，瞬时加速度趋于无穷大（理想脉冲，常规加速度无定义），产生刚性冲击。图中红色竖线与 Δv 标出这些瞬时冲击，只宜用于低速轻载。",
    },
    parabolic: {
      name: "等加速等减速",
      impact: "柔性冲击",
      tone: "warn",
      observe:
        "推程前半程等加速、后半程等减速，加速度 a 为两段水平线；在起点、中点和终点加速度发生有限突变，产生柔性冲击，比刚性冲击轻微。",
    },
    harmonic: {
      name: "简谐运动",
      impact: "柔性冲击",
      tone: "warn",
      observe:
        "按余弦加速度规律运动；行程起点和终点加速度发生有限突变，惯性力冲击有限，属于柔性冲击，适用于中速场合。",
    },
  };

  /**
   * 上升段运动规律（局部转角 x ∈ [0, span]，rad）。
   * 返回 s（mm）、ds/dθ（mm/rad）、d²s/dθ²（mm/rad²）。
   */
  function riseLaw(law, x, span, lift) {
    const d = Math.max(1e-6, span);
    const t = U.clamp(x, 0, d);
    if (law === "constant") {
      return { s: (lift * t) / d, v: lift / d, a: 0 };
    }
    if (law === "parabolic") {
      if (t <= d / 2) {
        return {
          s: 2 * lift * Math.pow(t / d, 2),
          v: (4 * lift * t) / (d * d),
          a: (4 * lift) / (d * d),
        };
      }
      const u = d - t;
      return {
        s: lift - 2 * lift * Math.pow(u / d, 2),
        v: (4 * lift * u) / (d * d),
        a: -(4 * lift) / (d * d),
      };
    }
    // 简谐运动（余弦加速度）
    const w = Math.PI / d;
    return {
      s: (lift / 2) * (1 - Math.cos(w * t)),
      v: (lift / 2) * w * Math.sin(w * t),
      a: (lift / 2) * w * w * Math.cos(w * t),
    };
  }

  /** 由参数生成位移规律、曲线采样与凸轮轮廓（单位 mm，凸轮固连坐标系）。 */
  function createModel(law, riseDeg, retDeg, lift) {
    const r1 = U.rad(riseDeg);
    const r2 = U.rad(FAR_DWELL);
    const r3 = U.rad(retDeg);
    const r4 = Math.max(0, 2 * Math.PI - r1 - r2 - r3);

    // 等速运动的推程/回程与休止段交界处速度突变，加速度在分段内部为 0，在边界处是理想脉冲
    // （常规意义下无定义）。这里单独记录这些冲击边界，绝不用有限加速度值表示脉冲。
    const impulses = [];
    if (law === "constant") {
      const vRise = (lift / r1) * OMEGA; // 推程速度 mm/s（保持原来的速度值）
      const vRet = (lift / r3) * OMEGA; // 回程速度大小 mm/s
      impulses.push(
        { theta: 0, deltaV: vRise, from: 0, to: vRise, label: "推程起点" },
        { theta: riseDeg, deltaV: -vRise, from: vRise, to: 0, label: "推程终点" },
        { theta: riseDeg + FAR_DWELL, deltaV: -vRet, from: 0, to: -vRet, label: "回程起点" },
        { theta: riseDeg + FAR_DWELL + retDeg, deltaV: vRet, from: -vRet, to: 0, label: "回程终点" },
      );
    }

    /** 相位处于冲击边界上或刚越过边界（容差内）时返回该边界，否则返回 null。 */
    function impulseNear(thetaDeg) {
      if (!impulses.length) return null;
      const th = U.mod(thetaDeg, 360);
      for (let i = 0; i < impulses.length; i++) {
        const d = U.mod(th - impulses[i].theta, 360);
        if (d <= IMPACT_TOL_DEG + 1e-9) return impulses[i];
      }
      return null;
    }

    /** 动画一帧内从 prevDeg 转到 nextDeg；若越过（或正离开）冲击边界则返回该边界。 */
    function crossedImpulse(prevDeg, nextDeg) {
      if (!impulses.length) return null;
      const step = U.mod(nextDeg - prevDeg, 360);
      if (!(step > 1e-9)) return null;
      let hit = null;
      let best = Infinity;
      for (let i = 0; i < impulses.length; i++) {
        const d = U.mod(impulses[i].theta - prevDeg, 360);
        if (d <= step + 1e-9 && d < best) {
          best = d;
          hit = impulses[i];
        }
      }
      return hit;
    }

    function at(thetaDeg) {
      const th = U.rad(U.mod(thetaDeg, 360));
      let phase, label, s, v, a;
      if (th < r1) {
        const u = riseLaw(law, th, r1, lift);
        phase = "rise";
        label = "推程";
        s = u.s;
        v = u.v * OMEGA;
        a = u.a * OMEGA * OMEGA;
      } else if (th < r1 + r2) {
        phase = "far";
        label = "远休止";
        s = lift;
        v = 0;
        a = 0;
      } else if (th < r1 + r2 + r3) {
        const u = riseLaw(law, th - r1 - r2, r3, lift);
        phase = "return";
        label = "回程";
        s = lift - u.s;
        v = -u.v * OMEGA;
        a = -u.a * OMEGA * OMEGA;
      } else {
        phase = "near";
        label = "近休止";
        s = 0;
        v = 0;
        a = 0;
      }
      return { theta: U.normDeg(thetaDeg), s, v, a, phase, label, impulse: impulseNear(thetaDeg) };
    }

    // 位移、速度、加速度线图采样
    const samples = [];
    for (let i = 0; i <= N_CHART; i++) {
      const th = (i / N_CHART) * 360;
      const f = at(th);
      samples.push({ theta: th, s: f.s, v: f.v, a: f.a });
    }
    let vmax = 0;
    let amax = 0;
    samples.forEach((p) => {
      vmax = Math.max(vmax, Math.abs(p.v));
      amax = Math.max(amax, Math.abs(p.a));
    });
    vmax = Math.max(vmax, 1e-6);
    amax = Math.max(amax, 1e-6);

    // 反转法生成理论轮廓（滚子中心轨迹）。φ 为从动件导路方向沿凸轮转向（顺时针）量取的凸轮固连角。
    const N_PITCH = 1440;
    const centers = [];
    const pitch = [];
    for (let i = 0; i <= N_PITCH; i++) {
      const phi = (i / N_PITCH) * 360;
      const th = U.mod(360 - phi, 360);
      const r = R0 + at(th).s;
      const ph = U.rad(phi);
      const x = r * Math.sin(ph);
      const y = -r * Math.cos(ph);
      pitch.push([x, y]);
      if (i < N_PITCH) centers.push({ phi, x, y });
    }

    // 实际轮廓 = 以理论轮廓上各点为圆心、rq 为半径的滚子圆族的内包络。
    // 实际轮廓是星形的：沿每条凸轮固连射线 ψ，取所有与该射线相交的滚子圆盘中“近端交点”的最小值，
    // 即得实际轮廓半径。理论轮廓的尖角处会自动得到正确的包络（凹角为滚子圆弧、凸角为尖点）。
    const N_ACTUAL = 2880;
    const actual = [];
    const stepDeg = 360 / N_PITCH;
    for (let j = 0; j < N_ACTUAL; j++) {
      const psi = (j / N_ACTUAL) * 360;
      const ps = U.rad(psi);
      const ux = Math.sin(ps);
      const uy = -Math.cos(ps);
      let inner = Infinity;
      // 滚子半径 7 mm、理论轮廓最小半径 50 mm，故只可能影响 ±14° 以内的射线交点
      const k0 = Math.floor((psi - 14) / stepDeg);
      const k1 = Math.ceil((psi + 14) / stepDeg);
      for (let kk = k0; kk <= k1; kk++) {
        const c = centers[U.mod(kk, N_PITCH)];
        let dp = c.phi - psi;
        if (dp > 180) dp -= 360;
        else if (dp < -180) dp += 360;
        if (dp > 14.5 || dp < -14.5) continue;
        const perp = Math.abs(c.x * uy - c.y * ux);
        if (perp > ROLLER) continue;
        const t = c.x * ux + c.y * uy;
        const near = t - Math.sqrt(Math.max(0, ROLLER * ROLLER - perp * perp));
        if (near < inner) inner = near;
      }
      if (!isFinite(inner)) inner = R0 - ROLLER;
      actual.push([inner * ux, inner * uy]);
    }

    /**
     * 当前转角下滚子与凸轮实际轮廓的接触点（凸轮固连坐标旋转 θ 后、以轮心为原点的 mm 偏移）。
     * 接触法线过滚子中心与凸轮转动中心，所以接触点一般不总在滚子正下方。
     */
    function contactAt(thetaDeg) {
      const cyRoll = -(R0 + at(thetaDeg).s);
      const a = U.rad(thetaDeg);
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      let best = [0, cyRoll];
      let bestD = Infinity;
      for (let i = 0; i < actual.length; i++) {
        const rx = actual[i][0] * ca - actual[i][1] * sa;
        const ry = actual[i][0] * sa + actual[i][1] * ca;
        const d = rx * rx + (ry - cyRoll) * (ry - cyRoll);
        if (d < bestD) {
          bestD = d;
          best = [rx, ry];
        }
      }
      return best;
    }

    return {
      at,
      contactAt,
      samples,
      pitch,
      actual,
      vmax,
      amax,
      riseDeg,
      retDeg,
      lift,
      law,
      phases: { r1, r2, r3, r4 },
      impulses,
      impulseNear,
      crossedImpulse,
    };
  }

  function fmtTick(v) {
    const a = Math.abs(v);
    let s;
    if (a >= 100) s = v.toFixed(0);
    else if (a >= 10) s = v.toFixed(1);
    else s = v.toFixed(2);
    if (s.indexOf(".") >= 0) s = s.replace(/0+$/, "").replace(/\.$/, "");
    return s.replace("-", "−");
  }

  Lab.register({
    id: "cam",
    chapter: 5,
    priority: 12,
    title: "凸轮机构与从动件运动规律",
    subtitle: "转动凸轮，看推程、回程与位移、速度、加速度线图如何同步变化。",
    type: "运动仿真",
    stars: 5,
    page: "教材第 139–144 页（§5-3）",
    tags: ["盘形凸轮", "滚子从动件", "运动规律", "刚性冲击", "柔性冲击"],
    render(mount, Lab) {
      const state = { law: DEFAULTS.law, rise: DEFAULTS.rise, ret: DEFAULTS.ret, lift: DEFAULTS.lift, showTheory: true };
      let theta = 0; // 凸轮转角（等于从动件的运动角）
      let model = createModel(state.law, state.rise, state.ret, state.lift);

      const root = document.createElement("div");
      root.className = "wb-cam";
      root.innerHTML = `
        <div class="workbench">
          <section class="stage-panel">
            <div class="stage-topbar">
              <div class="stage-heading">
                <div class="stage-title">对心直动滚子从动件盘形凸轮</div>
                <div class="stage-subtitle">凸轮顺时针匀速转动，右侧同步描出位移 s、速度 v、加速度 a。</div>
              </div>
              <div class="stage-tools" data-tools></div>
            </div>
            <div class="canvas-wrap is-tall" data-stage>
              <span class="stage-tag"><i></i>实时仿真</span>
            </div>
            <div class="stage-caption"><strong>实际轮廓</strong>由滚子中心轨迹（理论轮廓）向内法向偏置滚子半径 r<sub>q</sub> = 7 mm 得到；虚线圆为基圆 r<sub>0</sub> = 50 mm。</div>
          </section>
          <aside class="control-panel">
            <div class="panel-heading"><strong>控制台</strong><span>LIVE</span></div>
            <div class="control-scroll">
              <section class="control-section">
                <h4 class="control-heading">运动规律与凸轮尺寸</h4>
                <div data-law></div>
                <div data-params></div>
              </section>
              <section class="control-section">
                <h4 class="control-heading">实时读数</h4>
                <div class="readout-grid" data-readouts></div>
                <div class="cam-impact-note" data-impact-note hidden></div>
              </section>
              <section class="control-section">
                <div class="callout" data-callout></div>
                <p class="control-foot">凸轮转速 n = 60 r/min，ω = 2π rad/s；播放速度只改变演示快慢，不改变读数与曲线。</p>
              </section>
            </div>
          </aside>
        </div>`;
      mount.appendChild(root);

      const toolsEl = root.querySelector("[data-tools]");
      const stageEl = root.querySelector("[data-stage]");
      const lawHost = root.querySelector("[data-law]");
      const paramsHost = root.querySelector("[data-params]");
      const readoutHost = root.querySelector("[data-readouts]");
      const impactNoteEl = root.querySelector("[data-impact-note]");
      const calloutEl = root.querySelector("[data-callout]");

      const c = Lab.mountCanvas(stageEl, { label: "凸轮机构与从动件位移、速度、加速度线图" });
      const ctx = c.ctx;

      let dirty = true;
      let impulseFlash = null; // 动画帧内刚越过的冲击边界（用于“刚跨过边界”那一帧的读数与标记）
      function invalidate() {
        dirty = true;
      }

      /* ─────────────────────────── 控件 ─────────────────────────── */

      const playback = Lab.ui.playback(toolsEl, { playing: true, speed: 1, speeds: [0.25, 0.5, 1, 2] });
      Lab.ui.toggle(toolsEl, {
        value: true,
        label: "理论轮廓",
        onChange(on) {
          state.showTheory = on;
          invalidate();
        },
      });

      const lawSeg = Lab.ui.segmented(lawHost, {
        label: "从动件运动规律",
        options: [
          ["等速运动", "constant"],
          ["等加速等减速", "parabolic"],
          ["简谐运动", "harmonic"],
        ],
        value: state.law,
        onChange(v) {
          state.law = v;
          rebuild();
        },
      });
      lawSeg.set(state.law, false); // 公共 segmented 控件不会自动标记初始选中项
      const riseSlider = Lab.ui.slider(paramsHost, {
        label: "推程运动角 δ₁",
        min: 120,
        max: 160,
        step: 5,
        value: state.rise,
        unit: "°",
        decimals: 0,
        onInput(v) {
          state.rise = v;
          rebuild();
        },
      });
      const retSlider = Lab.ui.slider(paramsHost, {
        label: "回程运动角 δ₃",
        min: 100,
        max: 140,
        step: 5,
        value: state.ret,
        unit: "°",
        decimals: 0,
        onInput(v) {
          state.ret = v;
          rebuild();
        },
      });
      const liftSlider = Lab.ui.slider(paramsHost, {
        label: "行程 h",
        min: 10,
        max: 30,
        step: 1,
        value: state.lift,
        unit: "mm",
        decimals: 0,
        onInput(v) {
          state.lift = v;
          rebuild();
        },
      });

      const rTheta = Lab.ui.readout(readoutHost, { label: "凸轮转角 δ", unit: "°" });
      const rS = Lab.ui.readout(readoutHost, { label: "从动件位移 s", unit: "mm" });
      const rV = Lab.ui.readout(readoutHost, { label: "速度 v", unit: "mm/s" });
      const rA = Lab.ui.readout(readoutHost, { label: "加速度 a", unit: "mm/s²" });
      const rPhase = Lab.ui.readout(readoutHost, { label: "运动阶段", value: "推程" });
      const rImpact = Lab.ui.readout(readoutHost, { label: "冲击特性", value: "柔性冲击" });
      const rAUnit = rA.root.querySelector("small");

      const resetBtn = Lab.ui.button(toolsEl, {
        label: "复位",
        className: "btn--ghost btn--sm",
        title: "恢复默认参数并回到转角 0°",
        onClick() {
          state.law = DEFAULTS.law;
          state.rise = DEFAULTS.rise;
          state.ret = DEFAULTS.ret;
          state.lift = DEFAULTS.lift;
          theta = 0;
          lawSeg.set(state.law, false);
          riseSlider.set(state.rise, false);
          retSlider.set(state.ret, false);
          liftSlider.set(state.lift, false);
          rebuild();
          draw();
        },
      });
      resetBtn.setAttribute("aria-label", "恢复默认参数");

      function syncCallout() {
        const law = LAWS[state.law];
        calloutEl.innerHTML = "<strong>观察：</strong>" + law.observe;
      }

      function rebuild() {
        model = createModel(state.law, state.rise, state.ret, state.lift);
        impulseFlash = null;
        syncCallout();
        invalidate();
      }

      /* ─────────────────────────── 布局 ─────────────────────────── */

      function layoutFor(w, h) {
        if (w >= 580) {
          const camW = Math.round(w * 0.44);
          return {
            wide: true,
            cam: { x: 6, y: 4, w: camW - 8, h: h - 8 },
            chart: { x: camW + 2, y: 4, w: w - camW - 10, h: h - 8 },
          };
        }
        const camH = Math.max(220, Math.round(h * 0.43));
        return {
          wide: false,
          cam: { x: 4, y: 4, w: w - 8, h: camH },
          chart: { x: 12, y: camH + 12, w: w - 24, h: h - camH - 20 },
        };
      }

      /* ─────────────────────────── 小工具 ─────────────────────────── */

      function pill(text, x, y, color, alignRight) {
        ctx.save();
        ctx.font = "600 10.5px " + FONT;
        const tw = ctx.measureText(text).width;
        const w = tw + 28;
        const h = 21;
        if (alignRight) x -= w;
        D.roundRect(ctx, x, y - h / 2, w, h, 7);
        ctx.fillStyle = "rgba(8,20,16,0.72)";
        ctx.fill();
        ctx.strokeStyle = "rgba(244,236,217,0.14)";
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.restore();
        D.circle(ctx, x + 11, y, 3, { fill: color, stroke: false });
        D.label(ctx, text, x + 18, y, {
          align: "left",
          color: "rgba(244,236,217,0.92)",
          font: "600 10.5px " + FONT,
          padX: 0,
          padY: 0,
        });
        return w;
      }

      const PHASE_COLOR = { rise: P.mint, far: P.blue, return: P.orange, near: P.muted };
      const PHASE_TEXT = { rise: "推程 · 上升", far: "远休止", return: "回程 · 下降", near: "近休止" };
      const PHASE_TONE = { rise: "good", far: "blue", return: "accent", near: "" };

      /* ─────────────────────────── 凸轮视图 ─────────────────────────── */

      function drawCam(area, info) {
        const Rmax = R0 + state.lift + ROLLER;
        const k = Math.min((area.w * 0.38) / Rmax, (area.h * 0.33) / Rmax);
        if (!(k > 0.05)) return; // 挂载瞬间画布过小，跳过绘制
        const cx = area.x + area.w * 0.5;
        const cy = area.y + area.h * 0.585;
        const rad = U.rad(theta);
        const cosT = Math.cos(rad);
        const sinT = Math.sin(rad);
        const toScreen = (x, y) => {
          const rx = x * cosT - y * sinT;
          const ry = x * sinT + y * cosT;
          return [cx + rx * k, cy + ry * k];
        };

        // 基圆（虚线）
        D.circle(ctx, cx, cy, R0 * k, { color: "rgba(244,236,217,0.24)", width: 1.1, dash: [4, 5] });

        // 转向弧（顺时针）
        const arrR = Rmax * k + 14;
        ctx.save();
        ctx.strokeStyle = "rgba(244,236,217,0.4)";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(cx, cy, arrR, -0.85, 0.6);
        ctx.stroke();
        ctx.restore();
        D.arrow(
          ctx,
          cx + arrR * Math.cos(0.48),
          cy + arrR * Math.sin(0.48),
          cx + arrR * Math.cos(0.6),
          cy + arrR * Math.sin(0.6),
          { color: "rgba(244,236,217,0.55)", width: 1.5, head: 7 },
        );
        D.label(ctx, "ω", cx + arrR * Math.cos(-0.12) + 5, cy + arrR * Math.sin(-0.12) - 3, {
          align: "left",
          color: "rgba(244,236,217,0.55)",
          font: "600 11px " + FONT,
          padX: 0,
          padY: 0,
        });

        // 实际轮廓
        const grad = ctx.createRadialGradient(cx - Rmax * k * 0.28, cy - Rmax * k * 0.32, 4, cx, cy, Rmax * k * 1.05);
        grad.addColorStop(0, "#428a77");
        grad.addColorStop(0.55, "#255c4e");
        grad.addColorStop(1, "#12362e");
        ctx.save();
        ctx.beginPath();
        for (let i = 0; i < model.actual.length; i++) {
          const p = toScreen(model.actual[i][0], model.actual[i][1]);
          if (i === 0) ctx.moveTo(p[0], p[1]);
          else ctx.lineTo(p[0], p[1]);
        }
        ctx.closePath();
        ctx.fillStyle = grad;
        ctx.fill();
        ctx.shadowColor = "rgba(93,214,176,0.28)";
        ctx.shadowBlur = 14;
        ctx.strokeStyle = "#86e3c8";
        ctx.lineWidth = 2.2;
        ctx.lineJoin = "round";
        ctx.stroke();
        ctx.restore();

        // 理论轮廓（滚子中心轨迹）
        if (state.showTheory) {
          const theory = model.pitch.map((p) => toScreen(p[0], p[1]));
          D.polyline(ctx, theory, { color: "rgba(242,184,75,0.92)", width: 1.5, dash: [5, 4], close: true });
        }

        // 推程起点标记（随凸轮转动）与转角 θ
        const startP = toScreen(model.actual[0][0], model.actual[0][1]);
        D.dashed(ctx, cx, cy, startP[0], startP[1], { color: "rgba(255,177,142,0.8)", width: 1.3, dash: [4, 4] });
        D.circle(ctx, startP[0], startP[1], 3, { fill: "#ffb18e", stroke: false });
        const rArc = R0 * k * 0.5;
        if (theta > 2) {
          ctx.save();
          ctx.strokeStyle = "rgba(255,177,142,0.85)";
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(cx, cy, rArc, -Math.PI / 2, -Math.PI / 2 + rad);
          ctx.stroke();
          ctx.restore();
          const aEnd = -Math.PI / 2 + rad;
          D.arrow(
            ctx,
            cx + rArc * Math.cos(aEnd - 0.1),
            cy + rArc * Math.sin(aEnd - 0.1),
            cx + rArc * Math.cos(aEnd),
            cy + rArc * Math.sin(aEnd),
            { color: "rgba(255,177,142,0.9)", width: 1.4, head: 6 },
          );
          const midA = -Math.PI / 2 + rad / 2;
          D.label(ctx, "θ", cx + (rArc + 12) * Math.cos(midA), cy + (rArc + 12) * Math.sin(midA), {
            color: "#ffb18e",
            font: "700 11px " + FONT,
            padX: 0,
            padY: 0,
          });
        }

        // 轮毂
        D.circle(ctx, cx, cy, Math.max(5, R0 * k * 0.115), { fill: "#0d211b", color: "rgba(244,236,217,0.55)", width: 1.4 });
        D.circle(ctx, cx, cy, Math.max(1.6, R0 * k * 0.03), { fill: "#f4ecd9", stroke: false });

        // 从动件导路（固定）
        const rollY = cy - (R0 + info.s) * k;
        const rollR = ROLLER * k;
        const rodW = Math.max(6.5, k * 5.2);
        const rodTop = area.y + area.h * 0.045;
        const gcy = area.y + area.h * 0.15;
        const gh = Math.max(15, Math.min(24, area.h * 0.052));
        D.box(ctx, cx - rodW - 11, gcy - gh / 2, 2 * rodW + 22, gh, {
          radius: 4,
          fill: "rgba(244,236,217,0.09)",
          stroke: "rgba(244,236,217,0.32)",
          width: 1,
        });
        D.dashed(ctx, cx - rodW - 11, gcy - gh / 2, cx + rodW + 11, gcy + gh / 2, { color: "rgba(244,236,217,0.10)", width: 1, dash: [3, 4] });
        D.dashed(ctx, cx + rodW + 11, gcy - gh / 2, cx - rodW - 11, gcy + gh / 2, { color: "rgba(244,236,217,0.10)", width: 1, dash: [3, 4] });

        // 推杆
        const rodGrad = ctx.createLinearGradient(cx - rodW, 0, cx + rodW, 0);
        rodGrad.addColorStop(0, "#7c948c");
        rodGrad.addColorStop(0.45, "#e0eae6");
        rodGrad.addColorStop(1, "#6d857d");
        ctx.save();
        ctx.beginPath();
        ctx.rect(cx - rodW, rodTop, rodW * 2, Math.max(1, rollY - rodTop));
        ctx.fillStyle = rodGrad;
        ctx.fill();
        ctx.strokeStyle = "rgba(244,236,217,0.35)";
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.restore();

        // 滚子
        const rGrad = ctx.createRadialGradient(cx - rollR * 0.35, rollY - rollR * 0.4, rollR * 0.15, cx, rollY, rollR);
        rGrad.addColorStop(0, "#f8f3e8");
        rGrad.addColorStop(0.6, "#cfdcd6");
        rGrad.addColorStop(1, "#8fa59e");
        D.circle(ctx, cx, rollY, rollR, { fill: rGrad, color: "#f4ecd9", width: 1.5 });
        D.circle(ctx, cx, rollY, rollR * 0.36, { fill: "#17362e", color: "rgba(244,236,217,0.55)", width: 1.2 });
        D.circle(ctx, cx, rollY, 1.8, { fill: "#f4ecd9", stroke: false });
        // 接触点（实际轮廓与滚子的切点，随法线方向略偏离滚子正下方）
        const contact = model.contactAt(theta);
        const contactX = cx + contact[0] * k;
        const contactY = cy + contact[1] * k;
        D.circle(ctx, contactX, contactY, 4.4, { fill: "rgba(255,122,69,0.22)", stroke: false });
        D.circle(ctx, contactX, contactY, 2.4, { fill: "#ffb18e", stroke: false });

        // 标注：滚子从动件
        D.label(ctx, "滚子从动件", cx + rodW + 18, gcy, {
          align: "left",
          color: "rgba(244,236,217,0.72)",
          bg: "rgba(8,20,16,0.66)",
          font: "500 10px " + FONT,
          padX: 6,
          padY: 3,
        });

        // 位移 s 的尺寸标注（从最低位置滚子中心量起）
        const y0 = cy - R0 * k;
        const dimX = cx - Math.max(24, R0 * k * 0.5);
        const amber = "#f2b84b";
        ctx.save();
        ctx.strokeStyle = "rgba(242,184,75,0.75)";
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(dimX - 6, y0);
        ctx.lineTo(dimX + 8, y0);
        ctx.moveTo(dimX - 6, rollY);
        ctx.lineTo(dimX + 8, rollY);
        ctx.stroke();
        ctx.restore();
        if (y0 - rollY > 3) {
          const midY = (y0 + rollY) / 2;
          D.arrow(ctx, dimX, midY, dimX, y0, { color: amber, width: 1.3, head: 6 });
          D.arrow(ctx, dimX, midY, dimX, rollY, { color: amber, width: 1.3, head: 6 });
        }
        D.label(ctx, "s = " + U.fmt(info.s, 2) + " mm", dimX - 9, (y0 + rollY) / 2, {
          align: "right",
          color: amber,
          bg: "rgba(8,20,16,0.7)",
          font: "600 10px " + FONT,
          padX: 5,
          padY: 3,
        });

        // 阶段药丸：正处于/刚越过速度跃变边界时提示瞬时冲击
        const pillText = info.impulse ? info.impulse.label + " · 冲击" : PHASE_TEXT[info.phase];
        pill(pillText, area.x + area.w - 8, area.y + 16, info.impulse ? P.red : PHASE_COLOR[info.phase], true);

        // 图例
        const ly = area.y + area.h - 12;
        let lx = area.x + 10;
        const legItems = [{ label: "实际轮廓", color: "#86e3c8", dash: null }];
        if (state.showTheory) legItems.push({ label: "理论轮廓", color: "#f2b84b", dash: [4, 3] });
        legItems.push({ label: "基圆", color: "rgba(244,236,217,0.45)", dash: [3, 4] });
        legItems.forEach((it) => {
          ctx.save();
          ctx.strokeStyle = it.color;
          ctx.lineWidth = it.dash ? 1.6 : 2.2;
          if (it.dash) ctx.setLineDash(it.dash);
          ctx.beginPath();
          ctx.moveTo(lx, ly);
          ctx.lineTo(lx + 16, ly);
          ctx.stroke();
          ctx.restore();
          D.label(ctx, it.label, lx + 21, ly, {
            align: "left",
            color: "rgba(244,236,217,0.62)",
            font: "500 10px " + FONT,
            padX: 0,
            padY: 0,
          });
          ctx.save();
          ctx.font = "500 10px " + FONT;
          lx += 21 + ctx.measureText(it.label).width + 12;
          ctx.restore();
        });
      }

      /* ─────────────────────────── s–v–a 线图 ─────────────────────────── */

      function drawCharts(area, info) {
        const wide = area.w >= 300;
        const x0 = area.x + (wide ? 46 : 40);
        const x1 = area.x + area.w - 10;
        const plotW = x1 - x0;
        if (plotW < 60 || area.h < 130) return;
        const X = (deg) => x0 + (deg / 360) * plotW;
        const bands = [
          { a: 0, b: state.rise, color: P.mint, fill: "rgba(93,214,176,0.55)", soft: "rgba(93,214,176,0.055)", label: "推程" },
          { a: state.rise, b: state.rise + FAR_DWELL, color: P.blue, fill: "rgba(126,166,255,0.5)", soft: "rgba(126,166,255,0.045)", label: "远休止" },
          {
            a: state.rise + FAR_DWELL,
            b: state.rise + FAR_DWELL + state.ret,
            color: P.orange,
            fill: "rgba(255,122,69,0.55)",
            soft: "rgba(255,122,69,0.05)",
            label: "回程",
          },
          {
            a: state.rise + FAR_DWELL + state.ret,
            b: 360,
            color: P.muted,
            fill: "rgba(147,164,156,0.45)",
            soft: "rgba(244,236,217,0.025)",
            label: "近休止",
          },
        ];

        // 顶部阶段条
        const stripY = area.y + 5;
        bands.forEach((b) => {
          const bx0 = X(b.a);
          const bx1 = X(b.b);
          if (bx1 - bx0 < 1) return;
          ctx.fillStyle = b.fill;
          ctx.fillRect(bx0, stripY, bx1 - bx0, 4);
          if (bx1 - bx0 >= 30) {
            D.label(ctx, b.label, (bx0 + bx1) / 2, stripY + 16, {
              color: b.color,
              font: "600 10px " + FONT,
              padX: 0,
              padY: 0,
            });
          }
        });

        const rows = [
          { key: "s", title: "位移 s（mm）", color: P.mint, max: state.lift, signed: false },
          { key: "v", title: "速度 v（mm/s）", color: P.amber, max: model.vmax, signed: true },
          { key: "a", title: "加速度 a（mm/s²）", color: P.orange, max: model.amax, signed: true },
        ];
        const topPad = 31;
        const bottomAxis = wide ? 19 : 17;
        const gap = wide ? 8 : 6;
        const rowH = (area.h - topPad - bottomAxis - gap * 2) / 3;
        const xC = X(U.normDeg(info.theta));
        const boundaries = [state.rise, state.rise + FAR_DWELL, state.rise + FAR_DWELL + state.ret];
        const isConstant = state.law === "constant";
        const impulseNow = info.impulse || null;

        // 等速运动：在加速度图中用红色竖直脉冲带标出速度跃变边界（理想脉冲，a 无定义）。
        // Δv > 0 画向上箭头，Δv < 0 画向下箭头；Δv 大小标在边界旁。
        function drawImpulseMarks(g, x0g, x1g, topg, botg, yZero, Xf) {
          const RED = "#ff7f73";
          model.impulses.forEach((b, bi) => {
            const x = Xf(b.theta);
            g.save();
            const cutL = Math.max(x0g, x - 5);
            const cutR = Math.min(x1g, x + 5);
            g.fillStyle = "rgba(9,20,17,0.94)";
            g.fillRect(cutL, topg, cutR - cutL, botg - topg);
            const halo = g.createLinearGradient(Math.max(x0g, x - 12), 0, Math.min(x1g, x + 12), 0);
            halo.addColorStop(0, "rgba(255,98,98,0)");
            halo.addColorStop(0.5, "rgba(255,98,98,0.34)");
            halo.addColorStop(1, "rgba(255,98,98,0)");
            g.fillStyle = halo;
            g.fillRect(Math.max(x0g, x - 12), topg, Math.min(x1g, x + 12) - Math.max(x0g, x - 12), botg - topg);
            g.restore();
            // 竖直脉冲线
            D.polyline(g, [[x, topg + 2], [x, botg - 2]], { color: RED, width: 2.4, lineCap: "butt" });
            // 方向箭头
            const up = b.deltaV > 0;
            const yFrom = yZero + (up ? 14 : -14);
            const yTo = up ? topg + 23 : botg - 23;
            D.arrow(g, x, yFrom, x, yTo, { color: RED, width: 1.9, head: 7 });
            // 零线处的 ∞ 徽标（文字符号，不表示某个有限的加速度数值）
            const badgeX = x < x0g + 10 ? x + 8 : x;
            D.label(g, "∞", badgeX, yZero, {
              color: "#fff3ee",
              bg: "rgba(56,18,15,0.98)",
              border: "rgba(255,127,115,0.75)",
              radius: 5,
              font: "700 11px " + FONT,
              padX: 4,
              padY: 1,
              lineH: 13,
            });
            // Δv 标注：起点类边界标在脉冲线右侧、终点类边界标在左侧，并交错放到上/下两带，
            // 这样远休止（40°）等窄相位区里相邻标注也不会跨过另一条脉冲线。
            const txt = "Δv " + U.signed(b.deltaV, 1);
            const toLeft = bi % 2 === 1;
            const yLab = bi % 2 === 0 ? topg + 12 : botg - 12;
            D.label(g, txt, x + (toLeft ? -8 : 8), yLab, {
              align: toLeft ? "right" : "left",
              color: "#ffc4ba",
              bg: "rgba(8,20,16,0.88)",
              font: "700 9.5px " + FONT,
              padX: 4,
              padY: 2,
            });
          });
        }

        rows.forEach((row, idx) => {
          const top = area.y + topPad + idx * (rowH + gap);
          const plotTop = top + 18;
          const plotBot = top + rowH - 3;
          const isImpulseRow = isConstant && row.key === "a";
          D.box(ctx, area.x, top, area.w, rowH, {
            radius: 9,
            fill: "rgba(244,236,217,0.026)",
            stroke: "rgba(244,236,217,0.06)",
            width: 1,
          });
          // 阶段底色
          bands.forEach((b) => {
            const bx0 = X(b.a);
            const bx1 = X(b.b);
            if (bx1 - bx0 < 0.5) return;
            ctx.fillStyle = b.soft;
            ctx.fillRect(bx0, plotTop, bx1 - bx0, plotBot - plotTop);
          });
          boundaries.forEach((bd) => {
            D.dashed(ctx, X(bd), plotTop, X(bd), plotBot, { color: "rgba(244,236,217,0.13)", width: 1, dash: [2, 4] });
          });
          // 标题
          D.label(ctx, row.title, x0, top + 9, {
            align: "left",
            color: row.color,
            font: "600 11px " + FONT,
            padX: 0,
            padY: 0,
          });
          if (isImpulseRow) {
            // 只有空间足够时才放右侧图例，避免与左侧标题重叠
            ctx.save();
            ctx.font = "600 9.5px " + FONT;
            const titleW = ctx.measureText(row.title).width;
            ctx.restore();
            if (plotW - titleW >= 96) {
              D.label(ctx, "理想脉冲 · a 无定义", x1, top + 9, {
                align: "right",
                color: "#ff9a8a",
                font: "600 9.5px " + FONT,
                padX: 0,
                padY: 0,
              });
            }
          }

          // 纵坐标映射
          let mapY;
          let ticks;
          if (row.signed) {
            const mid = (plotTop + plotBot) / 2;
            const half = (plotBot - plotTop) / 2 - 7;
            mapY = (v) => mid - (v / row.max) * half;
            ticks = isImpulseRow ? [0] : [-row.max, 0, row.max];
          } else {
            const yTop = plotTop + 8;
            const yBot = plotBot - 4;
            mapY = (v) => yBot - (v / row.max) * (yBot - yTop);
            ticks = [0, state.lift / 2, state.lift];
          }

          // 网格线与纵轴刻度
          ticks.forEach((tv) => {
            const yy = mapY(tv);
            const isZero = row.signed && tv === 0;
            D.dashed(ctx, x0, yy, x1, yy, {
              color: isZero ? "rgba(244,236,217,0.3)" : "rgba(244,236,217,0.075)",
              width: 1,
              dash: isZero ? [4, 4] : [],
            });
            D.label(ctx, fmtTick(tv), x0 - 7, yy, {
              align: "right",
              color: "rgba(244,236,217,0.45)",
              font: "500 9.5px " + FONT,
              padX: 0,
              padY: 0,
            });
          });

          // 曲线
          if (isImpulseRow) {
            // 等速运动：a 仅在分段内部为 0；在冲击边界处留出缺口，由红色脉冲符号表示
            const yZeroCurve = mapY(0);
            const lineGap = 4;
            ctx.save();
            ctx.strokeStyle = row.color;
            ctx.lineWidth = 2.2;
            ctx.lineCap = "round";
            ctx.beginPath();
            bands.forEach((b, bi) => {
              const segA = X(b.a) + lineGap;
              const segB = X(b.b) - (bi === bands.length - 1 ? 0 : lineGap);
              if (segB - segA < 1) return;
              ctx.moveTo(segA, yZeroCurve);
              ctx.lineTo(segB, yZeroCurve);
            });
            ctx.stroke();
            ctx.restore();
          } else {
            const pts = model.samples.map((p) => [X(p.theta), mapY(p[row.key])]);
            if (row.key === "s") {
              ctx.save();
              ctx.beginPath();
              ctx.moveTo(x0, plotBot - 2);
              pts.forEach((p) => ctx.lineTo(p[0], p[1]));
              ctx.lineTo(x1, plotBot - 2);
              ctx.closePath();
              ctx.fillStyle = "rgba(93,214,176,0.09)";
              ctx.fill();
              ctx.restore();
            }
            D.polyline(ctx, pts, { color: row.color, width: 2.2 });
          }

          // 加速度图中的瞬时冲击标记
          if (isImpulseRow) drawImpulseMarks(ctx, x0, x1, plotTop, plotBot, mapY(0), X);

          // 游标与当前值圆点
          D.dashed(ctx, xC, plotTop, xC, plotBot, { color: "rgba(244,236,217,0.42)", width: 1, dash: [3, 3] });
          if (isImpulseRow && impulseNow) {
            // 当前正处在/刚越过速度跃变边界：不把 a 画成有限的 0 点，改为圈出该边界的 ∞ 徽标
            const xImp = X(impulseNow.theta);
            const yImp = mapY(0);
            const bx = xImp < x0 + 10 ? xImp + 8 : xImp;
            D.circle(ctx, bx, yImp, 11.5, { color: "#fff1ec", width: 1.8 });
            D.circle(ctx, bx, yImp, 16, { color: "rgba(255,138,128,0.45)", width: 1.2 });
          } else {
            const cyv = mapY(info[row.key]);
            D.circle(ctx, xC, cyv, 6.5, { fill: U.rgba(row.color, 0.22), stroke: false });
            D.circle(ctx, xC, cyv, 3.4, { fill: row.color, color: "#0b1714", width: 1.5 });
          }

          // 横轴刻度（仅最后一行）
          if (idx === 2) {
            const yL = plotBot + 10;
            [0, 90, 180, 270, 360].forEach((deg) => {
              D.label(ctx, deg + "°", X(deg), yL, {
                align: deg === 0 ? "left" : deg === 360 ? "right" : "center",
                color: "rgba(244,236,217,0.45)",
                font: "500 9.5px " + FONT,
                padX: 0,
                padY: 0,
              });
            });
          }
        });
      }

      /* ─────────────────────────── 读数与绘制 ─────────────────────────── */

      function fmtSpeed(v) {
        return U.signed(v, 1) + " mm/s";
      }

      function updateReadouts(info, impulse) {
        const law = LAWS[state.law];
        rTheta.set(U.fmt(info.theta, 1), "blue");
        rS.set(U.fmt(info.s, 2), "good");
        rV.set(U.signed(info.v, 1), "warn");
        // 速度跃变处加速度为理想脉冲：只显示“无定义”，不伪造有限加速度或数值化的无穷大
        rA.set(impulse ? "无定义" : U.signed(info.a, 1), impulse ? "red" : "accent");
        rAUnit.textContent = impulse ? "（理想脉冲）" : "mm/s²";
        rPhase.set(impulse ? impulse.label + "·冲击" : info.label, impulse ? "red" : PHASE_TONE[info.phase]);
        if (state.law === "constant") {
          // 等速运动：边界处为瞬时刚性冲击，分段内部 a = 0（冲击只发生在边界）
          rImpact.set(impulse ? "刚性冲击·瞬时" : "刚性冲击·边界", "red");
        } else {
          rImpact.set(law.impact, law.tone);
        }
        if (state.law === "constant") {
          impactNoteEl.hidden = false;
          if (impulse) {
            impactNoteEl.classList.add("is-impact");
            impactNoteEl.innerHTML =
              "<strong>瞬时冲击 · " +
              impulse.label +
              "：</strong>速度由 " +
              fmtSpeed(impulse.from) +
              " 突变为 " +
              fmtSpeed(impulse.to) +
              "（Δv = " +
              fmtSpeed(impulse.deltaV) +
              "），为理想脉冲，常规加速度无定义，属刚性冲击。";
          } else {
            impactNoteEl.classList.remove("is-impact");
            impactNoteEl.innerHTML =
              "<strong>等速运动：</strong>当前位于分段内部，加速度 a = 0；推程、回程与休止段的交界处速度突变（Δv ≠ 0），为理想脉冲、刚性冲击。";
          }
        } else {
          impactNoteEl.hidden = true;
          impactNoteEl.classList.remove("is-impact");
          impactNoteEl.innerHTML = "";
        }
      }

      function draw() {
        if (!c.w || !c.h || c.w < 240 || c.h < 220) return;
        const info = model.at(theta);
        const impulse = impulseFlash || info.impulse;
        const view = impulse ? Object.assign({}, info, { impulse }) : info;
        updateReadouts(info, impulse);
        c.begin();
        const L = layoutFor(c.w, c.h);
        drawCam(L.cam, view);
        drawCharts(L.chart, view);
      }

      c.onResize = () => {
        draw();
      };

      syncCallout();
      draw();

      /* ─────────────────────────── 动画循环 ─────────────────────────── */

      let rafId = 0;
      let lastTs = 0;
      let destroyed = false;
      function frame(ts) {
        if (destroyed) return;
        rafId = requestAnimationFrame(frame);
        if (!lastTs) lastTs = ts;
        const dt = Math.min(0.06, Math.max(0, (ts - lastTs) / 1000));
        lastTs = ts;
        impulseFlash = null;
        if (playback.state.playing && dt > 0) {
          const prevTheta = theta;
          theta = U.mod(theta + 360 * (RPM / 60) * playback.state.speed * dt, 360);
          // 等速运动：即使一帧跨过了速度跃变边界（低帧率或高倍速），也要在这一帧给出瞬时冲击读数
          if (state.law === "constant") impulseFlash = model.crossedImpulse(prevTheta, theta);
          dirty = true;
        }
        if (dirty) {
          dirty = false;
          draw();
        }
      }
      rafId = requestAnimationFrame(frame);

      return {
        destroy() {
          destroyed = true;
          cancelAnimationFrame(rafId);
          c.destroy();
          root.remove();
        },
      };
    },
  });
})();
