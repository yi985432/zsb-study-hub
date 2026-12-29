/*!
 * 带传动的弹性滑动与打滑 · 交互模型
 * 开口传动：主动轮 1（左，小轮）顺时针 → 带顺时针 → 从动轮 2（右，大轮）顺时针。
 * 紧边在下、松边在上；F1 = F0 + F/2，F2 = F0 − F/2；Fmax = 2F0 (e^{fα1} − 1)/(e^{fα1} + 1)。
 * F ≤ Fmax：正常传动，仅存在由带的弹性变形差引起的弹性滑动（ε = F/(EA)，约 1%–2%，不可避免）。
 * F > Fmax：打滑（过载失效）；模型让带速随过载程度下降，过载达 1.6Fmax 时从动轮停转（教学示意）。
 */
(function () {
  "use strict";

  const util = Lab.util;
  const draw = Lab.draw;
  const ui = Lab.ui;
  const P = Lab.palette;

  const N1 = 1450; // 主动轮转速 r/min
  const D2 = 240; // 从动轮基准直径 mm
  const A0 = 300; // 中心距 mm
  const EA = 18000; // 带的拉伸刚度 N
  const AREA = 140; // 带的截面积 mm²
  const HB = 11; // 带的厚度 mm
  const RHO = 1100; // 带的密度 kg/m³
  const E_BEND = 10; // 弯曲弹性模量 MPa（教学取值）
  const Q_STOP = 1.6; // F / Fmax 达到该值时从动轮停转（教学示意）
  const TS = 0.02; // 动画时间缩放：真实 1 s ↔ 动画 0.02 s
  const FONT = '"Microsoft YaHei", "PingFang SC", "Segoe UI", sans-serif';

  const TIGHT = "#ff8a5c";
  const SLACK = "#6bc7e8";

  Lab.register({
    id: "belt-drive",
    chapter: 6,
    priority: 13,
    title: "带传动的弹性滑动与打滑",
    subtitle: "调初拉力、负载与摩擦系数，看紧边松边、带速与从动轮转速怎样变化，区分不可避免的弹性滑动和过载引起的打滑。",
    type: "运动仿真",
    stars: 5,
    page: "教材第 156–163 页",
    tags: ["紧边/松边", "包角", "弹性滑动", "打滑", "应力分布"],

    render(mount) {
      /* ── 状态 ── */
      let F0 = 400;
      let loadF = 250;
      let fric = 0.5;
      let d1 = 110;
      let showLabels = true;
      let phys = null;
      let wAng1 = 0;
      let wAng2 = 0;
      let marks = [];
      let rimPx = 0;
      let beltPx = 0;
      let raf = 0;
      let destroyed = false;
      let last = performance.now();

      /* ── 页面骨架 ── */
      mount.innerHTML = `
        <div class="workbench wb-belt">
          <section class="stage-panel">
            <div class="stage-topbar">
              <div class="stage-heading">
                <div class="stage-title">带传动 · 弹性滑动与打滑</div>
                <div class="stage-subtitle">调初拉力、负载与摩擦系数，看带速、从动轮转速与应力怎样变化</div>
              </div>
              <div class="stage-tools" data-tools></div>
            </div>
            <div class="canvas-wrap is-tall" data-stage>
              <span class="stage-tag"><i></i><b data-tag>带传动 · 正常</b></span>
            </div>
            <div class="belt-stress">
              <div class="belt-stress-head">
                <div class="belt-stress-title">带的应力分布 <small>沿传动方向展开 · MPa · 最大应力在紧边绕入小带轮处</small></div>
                <div class="belt-stress-legend">
                  <span><i class="lg lg-t"></i>拉应力</span>
                  <span><i class="lg lg-c"></i>离心应力</span>
                  <span><i class="lg lg-b"></i>弯曲应力</span>
                  <span><i class="lg lg-s"></i>总应力</span>
                </div>
              </div>
              <div class="belt-stress-plot" data-stress></div>
            </div>
            <div class="stage-caption">
              <strong>看什么：</strong>主动轮靠摩擦带动带，带再带动从动轮。紧边在下（F₁ 大）、松边在上（F₂ 小），
              <code>F = F₁ − F₂</code>。带上同色圆点是随带运动的记号，左下角小窗把主动轮包角展开，能看到带相对轮缘的滞后。
            </div>
          </section>
          <aside class="control-panel">
            <div class="panel-heading"><strong>控制台</strong><span>BELT</span></div>
            <div class="control-scroll">
              <section class="control-section">
                <h4 class="control-heading">载荷与摩擦</h4>
                <div data-controls></div>
                <p class="panel-note">
                  固定几何：d₂ = 240 mm，中心距 a = 300 mm，n₁ = 1450 r/min。带的模型参数：EA = 18 kN，A = 140 mm²，h = 11 mm，ρ = 1100 kg/m³。
                </p>
              </section>
              <section class="control-section">
                <h4 class="control-heading">图例</h4>
                <div data-legend></div>
              </section>
              <section class="control-section">
                <h4 class="control-heading">实时读数</h4>
                <div class="readout-grid" data-readouts></div>
              </section>
              <section class="control-section">
                <div class="callout"><strong>受力：</strong>有效拉力 F = F₁ − F₂ 由摩擦传递；F₁ = F₀ + F/2，F₂ = F₀ − F/2。极限状态时 F₁/F₂ = e<sup>fα₁</sup>，所以 F<sub>max</sub> = 2F₀(e<sup>fα₁</sup> − 1)/(e<sup>fα₁</sup> + 1)。</div>
                <div class="callout is-teal"><strong>弹性滑动：</strong>带是弹性体，紧边应变大于松边；带在主动轮上由紧变松时逐渐缩短，速度略低于轮缘而滞后，在从动轮上则超前于轮缘。它是正常工作的固有现象（一般 V 带滑动率约 1%–2%，本模型中随载荷增大而增大），无法避免。</div>
                <div class="callout"><strong>打滑：</strong>F &gt; F<sub>max</sub> 时带与轮缘发生显著相对滑动，带速与从动轮转速下降，严重时从动轮停转。打滑是过载失效，增大 F₀、包角 α₁ 或摩擦系数 f 都能提高 F<sub>max</sub>。打滑后的速度下降为教学示意。</div>
              </section>
            </div>
          </aside>
        </div>`;

      const stageEl = mount.querySelector("[data-stage]");
      const toolsEl = mount.querySelector("[data-tools]");
      const tagEl = mount.querySelector("[data-tag]");
      const controlHost = mount.querySelector("[data-controls]");
      const legendHost = mount.querySelector("[data-legend]");
      const readoutHost = mount.querySelector("[data-readouts]");
      const stressPlotEl = mount.querySelector("[data-stress]");
      const c = Lab.mountCanvas(stageEl, { label: "带传动弹性滑动与打滑动画" });
      const ctx = c.ctx;
      const stress = Lab.mountCanvas(stressPlotEl, { label: "带的应力分布图" });
      const sctx = stress.ctx;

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
              bg: "rgba(8,20,16,0.84)",
              border: util.rgba(color, 0.22),
              font: font(11, 600),
              padX: 6,
              padY: 3,
            },
            extra || {},
          ),
        );
      }

      /** 顺时针方向的弧形箭头（canvas 角度） */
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
        const h = Math.max(6, width * 3.4);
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

      /* ── 控件 ── */
      const sF0 = ui.slider(controlHost, {
        label: "初拉力 F₀",
        min: 200,
        max: 600,
        step: 10,
        value: F0,
        unit: "N",
        decimals: 0,
        onInput(v) {
          F0 = v;
          recompute();
          updateReadouts();
          drawAll();
          drawStress();
        },
      });
      const sLoad = ui.slider(controlHost, {
        label: "负载（有效圆周力 F）",
        min: 0,
        max: 1800,
        step: 10,
        value: loadF,
        unit: "N",
        decimals: 0,
        onInput(v) {
          loadF = v;
          recompute();
          updateReadouts();
          drawAll();
          drawStress();
        },
      });
      const sFric = ui.slider(controlHost, {
        label: "当量摩擦系数 f",
        min: 0.2,
        max: 0.9,
        step: 0.05,
        value: fric,
        unit: "",
        decimals: 2,
        onInput(v) {
          fric = v;
          recompute();
          updateReadouts();
          drawAll();
          drawStress();
        },
      });
      const sD1 = ui.slider(controlHost, {
        label: "小带轮基准直径 d₁",
        min: 90,
        max: 140,
        step: 5,
        value: d1,
        unit: "mm",
        decimals: 0,
        onInput(v) {
          d1 = v;
          recompute();
          updateReadouts();
          drawAll();
          drawStress();
        },
      });
      void sF0;
      void sLoad;
      void sFric;
      void sD1;

      /* ── 图例与读数 ── */
      ui.legend(
        legendHost,
        [
          { label: "紧边（下）", color: TIGHT },
          { label: "松边（上）", color: SLACK },
          { label: "带的记号（橙点为观察点）", color: "#ffd166" },
          { label: "轮缘刻度", color: "#d9d2c2" },
          { label: "打滑提示", color: P.red },
        ],
        { inline: true },
      );

      const r = {};
      r.v1 = ui.readout(readoutHost, { label: "主动轮圆周速度 v₁", unit: "m/s" });
      r.vb = ui.readout(readoutHost, { label: "带速 v（紧边带速）", unit: "m/s" });
      r.n2 = ui.readout(readoutHost, { label: "从动轮转速 n₂", unit: "r/min" });
      r.slip = ui.readout(readoutHost, { label: "滑动率 ε = (v₁ − v₂)/v₁", unit: "%" });
      r.force = ui.readout(readoutHost, { label: "紧边 / 松边拉力 F₁ / F₂", unit: "N" });
      r.fmax = ui.readout(readoutHost, { label: "临界有效拉力 Fmax", unit: "N" });
      r.angle = ui.readout(readoutHost, { label: "小轮包角 α₁", unit: "°" });
      r.status = ui.readout(readoutHost, { label: "运行状态" });

      /* ── 播放与工具 ── */
      const playback = ui.playback(toolsEl, { playing: true, speed: 1 });
      ui.toggle(toolsEl, {
        value: true,
        label: "显示标注",
        onChange(on) {
          showLabels = on;
          drawAll();
        },
      });
      ui.button(toolsEl, {
        label: "重置",
        className: "btn--ghost btn--sm",
        title: "重置带的记号、轮缘相位与转动角度（保留参数）",
        onClick() {
          resetMotion();
        },
      });

      /* ── 计算 ── */
      function resetMarks() {
        if (!phys) return;
        const n = 12;
        marks = [];
        for (let i = 0; i < n; i++) marks.push((phys.L * i) / n);
      }

      function recompute() {
        const r1 = d1 / 2;
        const r2 = D2 / 2;
        const beta = Math.asin(util.clamp((r2 - r1) / A0, -1, 1));
        const alpha1 = Math.PI - 2 * beta;
        const alpha2 = Math.PI + 2 * beta;
        const Ls = Math.sqrt(Math.max(1, A0 * A0 - (r2 - r1) * (r2 - r1)));
        const L1 = r1 * alpha1;
        const L2 = r2 * alpha2;
        const L = L1 + Ls + L2 + Ls;
        const oldL = phys ? phys.L : null;

        const v1 = (Math.PI * d1 * N1) / 60000;
        const fAlpha = fric * alpha1;
        const eF = Math.exp(fAlpha);
        const Fmax = (2 * F0 * (eF - 1)) / (eF + 1);
        const q = Fmax > 1e-9 ? loadF / Fmax : 0;
        const sigma = q > 1 ? util.clamp((q - 1) / (Q_STOP - 1), 0, 1) : 0;
        const Feff = Math.min(loadF, Fmax);
        const F1 = F0 + Feff / 2;
        const F2 = F0 - Feff / 2;
        const epsBel = Feff / EA;
        const vTight = v1 * (1 - 0.5 * sigma);
        const vSlack = vTight * (1 - epsBel);
        const v2 = vSlack * (1 - sigma);
        const n2 = (v2 * 60000) / (Math.PI * D2);
        const slipRate = v1 > 1e-9 ? (v1 - v2) / v1 : 0;
        const status = sigma >= 0.999 ? "stall" : q > 1 + 1e-9 ? "slip" : "normal";
        const stressNow = {
          t1: F1 / AREA,
          t2: F2 / AREA,
          c: (RHO * vSlack * vSlack) / 1e6,
          b1: (E_BEND * HB) / d1,
          b2: (E_BEND * HB) / D2,
        };
        phys = {
          r1,
          r2,
          beta,
          alpha1,
          alpha2,
          Ls,
          L1,
          L2,
          L,
          v1,
          fAlpha,
          eF,
          Fmax,
          q,
          sigma,
          Feff,
          F1,
          F2,
          epsBel,
          vTight,
          vSlack,
          v2,
          n2,
          slipRate,
          status,
          stress: stressNow,
        };
        if (!marks.length) resetMarks();
        else if (oldL && Math.abs(oldL - L) > 1e-9) marks = marks.map((s) => (s * L) / oldL);
      }

      function tensionAt(s) {
        const p = phys;
        const ss = util.mod(s, p.L);
        if (ss < p.L1) return p.F1 + (p.F2 - p.F1) * (ss / p.L1);
        if (ss < p.L1 + p.Ls) return p.F2;
        if (ss < p.L1 + p.Ls + p.L2) return p.F2 + (p.F1 - p.F2) * ((ss - p.L1 - p.Ls) / p.L2);
        return p.F1;
      }

      function updateReadouts() {
        if (!phys) return;
        const p = phys;
        const tone = p.status === "normal" ? "good" : p.status === "slip" ? "warn" : "red";
        r.v1.set(util.fmt(p.v1, 2), "blue");
        r.vb.set(util.fmt(p.vTight, 2), p.status === "normal" ? undefined : "warn");
        r.n2.set(util.fmt(p.n2, 0), p.status === "normal" ? undefined : "warn");
        r.slip.set(util.fmt(p.slipRate * 100, 1), tone);
        r.force.set(util.fmt(p.F1, 0) + " / " + util.fmt(p.F2, 0));
        r.fmax.set(util.fmt(p.Fmax, 0), "accent");
        r.angle.set(util.fmt(util.deg(p.alpha1), 1));
        r.status.set(
          p.status === "normal" ? "正常（弹性滑动）" : p.status === "slip" ? "打滑（过载）" : "从动轮停转",
          tone,
        );
        tagEl.textContent =
          p.status === "normal" ? "带传动 · 正常" : p.status === "slip" ? "带传动 · 打滑" : "带传动 · 从动轮停转";
      }

      /* ── 几何：真实 mm → 画布 px ── */
      function viewFor() {
        const w = c.w;
        const h = c.h;
        const p = phys;
        const top = 46;
        const bottom = 136;
        const availH = Math.max(80, h - top - bottom);
        const availW = Math.max(80, w - 64);
        const totalW = A0 + p.r1 + p.r2;
        const S = Math.min(availW / totalW, availH / (2 * p.r2 + 16));
        const totalPx = totalW * S;
        const x1 = (w - totalPx) / 2 + p.r1 * S;
        const x2 = x1 + A0 * S;
        const cy = top + availH / 2;
        return { S, x1, x2, cy, r1s: p.r1 * S, r2s: p.r2 * S };
      }

      /** 带上弧长 s（mm，从 A 点即小轮紧边切点起，顺时针为正）→ 画布位置与切线 */
      function framePath(g, s) {
        const p = phys;
        const ss = util.mod(s, p.L);
        const beta = p.beta;
        if (ss < p.L1) {
          const a = Math.PI / 2 + beta + ss / p.r1;
          const f = ss / p.L1;
          return {
            x: g.x1 + g.r1s * Math.cos(a),
            y: g.cy + g.r1s * Math.sin(a),
            ang: a + Math.PI / 2,
            F: p.F1 + (p.F2 - p.F1) * f,
          };
        }
        if (ss < p.L1 + p.Ls) {
          const f = (ss - p.L1) / p.Ls;
          const ax = g.x1 - g.r1s * Math.sin(beta);
          const ay = g.cy - g.r1s * Math.cos(beta);
          const bx = g.x2 - g.r2s * Math.sin(beta);
          const by = g.cy - g.r2s * Math.cos(beta);
          return { x: ax + (bx - ax) * f, y: ay + (by - ay) * f, ang: -beta, F: p.F2 };
        }
        if (ss < p.L1 + p.Ls + p.L2) {
          const f = (ss - p.L1 - p.Ls) / p.L2;
          const a = (3 * Math.PI) / 2 - beta + (ss - p.L1 - p.Ls) / p.r2;
          return {
            x: g.x2 + g.r2s * Math.cos(a),
            y: g.cy + g.r2s * Math.sin(a),
            ang: a + Math.PI / 2,
            F: p.F2 + (p.F1 - p.F2) * f,
          };
        }
        const f = (ss - p.L1 - p.Ls - p.L2) / p.Ls;
        const ax = g.x2 - g.r2s * Math.sin(beta);
        const ay = g.cy + g.r2s * Math.cos(beta);
        const bx = g.x1 - g.r1s * Math.sin(beta);
        const by = g.cy + g.r1s * Math.cos(beta);
        return { x: ax + (bx - ax) * f, y: ay + (by - ay) * f, ang: Math.PI + beta, F: p.F1 };
      }

      /* ── 主画布 ── */
      function drawWheel(g, cx, RR, ang, color) {
        const rr = Math.max(12, RR - 4.5);
        ctx.save();
        const grad = ctx.createRadialGradient(cx - rr * 0.28, g.cy - rr * 0.36, rr * 0.08, cx, g.cy, rr);
        grad.addColorStop(0, "rgba(62,96,86,0.96)");
        grad.addColorStop(0.62, "rgba(24,48,40,0.97)");
        grad.addColorStop(1, "rgba(10,24,20,0.99)");
        ctx.beginPath();
        ctx.arc(cx, g.cy, rr, 0, Math.PI * 2);
        ctx.fillStyle = grad;
        ctx.fill();
        ctx.lineWidth = 2.2;
        ctx.strokeStyle = "rgba(233,220,196,0.74)";
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(cx, g.cy, Math.max(4, rr - 7), 0, Math.PI * 2);
        ctx.strokeStyle = util.rgba(color, 0.5);
        ctx.lineWidth = 2;
        ctx.stroke();

        // 随轮转动的轮缘刻度与轮辐
        ctx.save();
        ctx.translate(cx, g.cy);
        ctx.rotate(ang);
        const nTick = 24;
        for (let i = 0; i < nTick; i++) {
          const a = (i * Math.PI * 2) / nTick;
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * (rr - 17), Math.sin(a) * (rr - 17));
          ctx.lineTo(Math.cos(a) * (rr - 9), Math.sin(a) * (rr - 9));
          ctx.strokeStyle = "rgba(244,236,217,0.44)";
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }
        for (let i = 0; i < 5; i++) {
          const a = (i * Math.PI * 2) / 5 + 0.3;
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * rr * 0.24, Math.sin(a) * rr * 0.24);
          ctx.lineTo(Math.cos(a) * rr * 0.72, Math.sin(a) * rr * 0.72);
          ctx.strokeStyle = "rgba(244,236,217,0.15)";
          ctx.lineWidth = 3.4;
          ctx.lineCap = "round";
          ctx.stroke();
        }
        ctx.restore();

        // 轮毂
        draw.circle(ctx, cx, g.cy, Math.max(6, rr * 0.2), {
          fill: "rgba(8,18,15,0.97)",
          color: "rgba(244,236,217,0.5)",
          width: 1.6,
        });
        draw.circle(ctx, cx, g.cy, Math.max(2, rr * 0.07), { fill: "rgba(244,236,217,0.6)", stroke: false });
        // 转向：两轮都顺时针
        rotationArc(cx, g.cy, Math.max(10, rr * 0.34), util.rad(200), util.rad(340), util.rgba(color, 0.92), 2.3);
        ctx.restore();
      }

      function drawBelt() {
        const p = phys;
        if (!p) return;
        const w = c.w;
        const h = c.h;
        const g = viewFor();

        /* 带：粗底带 + 按张力着色的带面 */
        const NB = 150;
        const pts = [];
        for (let i = 0; i <= NB; i++) {
          const s = (p.L * i) / NB;
          const q = framePath(g, s);
          const frac = p.Feff > 1e-6 ? util.clamp((p.F1 - q.F) / p.Feff, 0, 1) : 0.25;
          pts.push({ x: q.x, y: q.y, color: util.mix(TIGHT, SLACK, frac) });
        }
        ctx.save();
        ctx.lineJoin = "round";
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
        ctx.strokeStyle = "rgba(244,236,217,0.13)";
        ctx.lineWidth = 12;
        ctx.stroke();
        ctx.lineWidth = 7.6;
        for (let i = 1; i < pts.length; i++) {
          ctx.beginPath();
          ctx.moveTo(pts[i - 1].x, pts[i - 1].y);
          ctx.lineTo(pts[i].x, pts[i].y);
          ctx.strokeStyle = pts[i].color;
          ctx.stroke();
        }
        ctx.restore();

        /* 两带轮 */
        drawWheel(g, g.x1, g.r1s, wAng1, "#ff9a6b");
        drawWheel(g, g.x2, g.r2s, wAng2, "#6fdcc0");

        /* 打滑时主动轮包角上的红色提示弧 */
        if (p.status !== "normal") {
          const a0 = Math.PI / 2 + p.beta;
          const a1 = (3 * Math.PI) / 2 - p.beta;
          ctx.save();
          ctx.shadowColor = "rgba(255,98,98,0.8)";
          ctx.shadowBlur = 16 + 8 * p.sigma;
          ctx.strokeStyle = "rgba(255,98,98," + (0.28 + 0.35 * p.sigma).toFixed(2) + ")";
          ctx.lineWidth = 9;
          ctx.lineCap = "round";
          ctx.beginPath();
          ctx.arc(g.x1, g.cy, g.r1s + 11, a0, a1, false);
          ctx.stroke();
          ctx.restore();
        }

        /* 小轮包角 α1 的弧线（轮内）与标注 */
        const wrapR = Math.max(8, g.r1s * 0.6);
        rotationArc(g.x1, g.cy, wrapR, Math.PI / 2 + p.beta, (3 * Math.PI) / 2 - p.beta, P.amber, 2.2);
        if (showLabels) {
          // 画布较窄时只保留短名称，避免标注互相覆盖
          const compact = w < 560;
          tag("α₁ = " + util.fmt(util.deg(p.alpha1), 1) + "°", g.x1 - 6, g.cy - g.r1s - (compact ? 20 : 22), P.amber, {
            align: "left",
            font: font(compact ? 10.5 : 11, 700),
          });
          tag(compact ? "主动轮 1" : "主动轮 1 · d₁ = " + util.fmt(d1, 0) + " mm", g.x1 + (compact ? 0 : 6), g.cy + g.r1s + (compact ? 26 : 28), "#ffb08a", {
            font: font(compact ? 10.5 : 11, 600),
          });
          tag(compact ? "从动轮 2" : "从动轮 2 · d₂ = " + util.fmt(D2, 0) + " mm", g.x2, g.cy - g.r2s - (compact ? 18 : 21), "#9ae8d2", {
            font: font(compact ? 10.5 : 11, 600),
          });
        }

        /* 带上的记号：随带运动；0 号是醒目的橙色观察点 */
        marks.forEach((s, i) => {
          const q = framePath(g, s);
          const special = i === 0;
          ctx.save();
          ctx.beginPath();
          ctx.arc(q.x, q.y, special ? 5.6 : 3.4, 0, Math.PI * 2);
          ctx.fillStyle = special ? "#ffd166" : "rgba(255,246,220,0.95)";
          ctx.fill();
          ctx.lineWidth = special ? 2 : 1.4;
          ctx.strokeStyle = "rgba(10,22,18,0.95)";
          ctx.stroke();
          if (special) {
            ctx.beginPath();
            ctx.arc(q.x, q.y, 9.4, 0, Math.PI * 2);
            ctx.strokeStyle = "rgba(255,209,102,0.55)";
            ctx.lineWidth = 1.3;
            ctx.stroke();
          }
          ctx.restore();
        });

        /* 带的行进方向箭头（3 个固定位置） */
        [
          p.L1 + p.Ls * 0.5, // 松边中点
          p.L1 + p.Ls + p.L2 * 0.5, // 大轮右侧
          p.L1 + p.Ls + p.L2 + p.Ls * 0.5, // 紧边中点
        ].forEach((sPos) => {
          const q = framePath(g, sPos);
          ctx.save();
          ctx.translate(q.x, q.y);
          ctx.rotate(q.ang);
          ctx.fillStyle = "rgba(9,22,18,0.92)";
          ctx.strokeStyle = "rgba(244,236,217,0.85)";
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(7, 0);
          ctx.lineTo(-4, -4.6);
          ctx.lineTo(-1.5, 0);
          ctx.lineTo(-4, 4.6);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        });

        /* 紧边 / 松边标注（只在显示标注时出现） */
        const topMid = framePath(g, p.L1 + p.Ls * 0.5);
        const botMid = framePath(g, p.L1 + p.Ls + p.L2 + p.Ls * 0.5);
        if (showLabels) {
          tag("松边 F₂ = " + util.fmt(p.F2, 0) + " N", topMid.x, topMid.y - 26, SLACK, { font: font(11, 700) });
          tag("紧边 F₁ = " + util.fmt(p.F1, 0) + " N", botMid.x, botMid.y + 30, TIGHT, { font: font(11, 700) });
          // 两端向外的拉力箭头
          const len = 26;
          const gap = 74;
          draw.arrow(ctx, topMid.x - gap, topMid.y - 26, topMid.x - gap - len, topMid.y - 26, {
            color: SLACK,
            width: 2,
            head: 7,
          });
          draw.arrow(ctx, topMid.x + gap, topMid.y - 26, topMid.x + gap + len, topMid.y - 26, {
            color: SLACK,
            width: 2,
            head: 7,
          });
          draw.arrow(ctx, botMid.x - gap, botMid.y + 30, botMid.x - gap - len, botMid.y + 30, {
            color: TIGHT,
            width: 2,
            head: 7,
          });
          draw.arrow(ctx, botMid.x + gap, botMid.y + 30, botMid.x + gap + len, botMid.y + 30, {
            color: TIGHT,
            width: 2,
            head: 7,
          });
        }

        /* 打滑 / 停转的状态提示（始终显示） */
        if (p.status !== "normal") {
          const text =
            p.status === "stall"
              ? "从动轮停转：带在从动轮上打滑"
              : "打滑：F > Fmax，带相对轮缘显著滑动";
          tag(text, (g.x1 + g.x2) / 2, h - 134, P.red, { font: font(11.5, 700) });
        }

        /* 左下角：弹性滑动放大示意（主动轮包角展开） */
        drawCreepInset(g, w, h);
      }

      function drawCreepInset(g, w, h) {
        const p = phys;
        const insetW = Math.min(330, w - 20);
        const insetH = 100;
        const ix = 10;
        const iy = h - 10 - insetH;
        draw.box(ctx, ix, iy, insetW, insetH, {
          radius: 12,
          fill: "rgba(8,20,16,0.84)",
          stroke: "rgba(244,236,217,0.10)",
        });
        const title =
          p.status === "normal"
            ? "弹性滑动放大示意 · 主动轮包角展开"
            : p.status === "slip"
              ? "打滑放大示意：带相对轮缘整体后滑"
              : "打滑放大示意：从动轮停转";
        draw.label(ctx, title, ix + 12, iy + 15, {
          color: p.status === "normal" ? "rgba(244,236,217,0.72)" : "rgba(255,150,130,0.95)",
          font: font(10.5, 600),
          bg: null,
          align: "left",
        });
        const x0 = ix + 46;
        const stripW = Math.max(40, insetW - 46 - 12);
        const yTick = iy + 42;
        const yDot = iy + 66;
        ctx.save();
        ctx.beginPath();
        ctx.rect(x0, iy + 28, stripW, 50);
        ctx.clip();
        // 轮缘刻度（以主动轮圆周速度滚动）
        const spacing = 30;
        const n = Math.ceil(stripW / spacing) + 2;
        for (let i = -1; i < n; i++) {
          const px = x0 + util.mod(rimPx + i * spacing, stripW);
          ctx.beginPath();
          ctx.moveTo(px, yTick - 8);
          ctx.lineTo(px, yTick + 8);
          ctx.strokeStyle = "rgba(244,236,217,0.62)";
          ctx.lineWidth = 1.8;
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(px - 1.5, yTick - 12);
          ctx.lineTo(px + 1.5, yTick - 12);
          ctx.strokeStyle = "rgba(244,236,217,0.5)";
          ctx.lineWidth = 2.6;
          ctx.stroke();
        }
        // 带上的点（以带在主动轮出口的速度滚动，略慢于轮缘）
        for (let i = -1; i < n; i++) {
          const px = x0 + util.mod(beltPx + i * spacing, stripW);
          ctx.beginPath();
          ctx.arc(px, yDot, 3.7, 0, Math.PI * 2);
          ctx.fillStyle = "#ffd166";
          ctx.fill();
          ctx.lineWidth = 1.2;
          ctx.strokeStyle = "rgba(10,22,18,0.95)";
          ctx.stroke();
        }
        ctx.restore();
        draw.label(ctx, "轮缘", ix + 12, yTick, { color: "rgba(244,236,217,0.55)", font: font(10, 500), bg: null, align: "left" });
        draw.label(ctx, "带", ix + 12, yDot, { color: "#ffd166", font: font(10, 600), bg: null, align: "left" });
        const note =
          p.status === "normal"
            ? "带由紧变松逐渐缩短 → 带速略低于轮缘，滞后不可避免"
            : p.status === "slip"
              ? "带速 v 明显低于轮缘 v₁；轮缘刻度跑在带的前面"
              : "带仍在移动，但已带不动从动轮";
        draw.label(ctx, note, ix + 12, iy + 89, {
          color: p.status === "normal" ? "rgba(244,236,217,0.5)" : "rgba(255,170,150,0.85)",
          font: font(9.5, 500),
          bg: null,
          align: "left",
        });
      }

      /* ── 应力分布图 ── */
      function drawStress() {
        if (!stress.w || !stress.h || !phys) return;
        const p = phys;
        const st = p.stress;
        const w = stress.w;
        const h = stress.h;
        const padL = 40;
        const padR = 12;
        const padT = 10;
        const padB = 24;
        const plotW = Math.max(10, w - padL - padR);
        const plotH = Math.max(10, h - padT - padB);
        stress.begin();

        const tension = (s) => tensionAt(s) / AREA;
        const bend = (s) => {
          // 注意不要对 s 取模：s = L 处位于紧边直线段上，弯曲应力应为 0
          if (s < p.L1) return st.b1;
          if (s >= p.L1 + p.Ls && s < p.L1 + p.Ls + p.L2) return st.b2;
          return 0;
        };
        const maxTotal = Math.max(
          st.t1 + st.c + st.b1,
          st.t1 + st.c + st.b2,
          st.t2 + st.c + Math.max(st.b1, st.b2),
        );
        const yMax = Math.max(0.5, maxTotal * 1.16);
        const xOf = (s) => padL + (s / p.L) * plotW;
        const yOf = (v) => padT + plotH - (v / yMax) * plotH;

        // 网格与纵轴刻度
        for (let i = 0; i <= 3; i++) {
          const v = (yMax * i) / 3;
          const yy = yOf(v);
          sctx.beginPath();
          sctx.moveTo(padL, yy);
          sctx.lineTo(padL + plotW, yy);
          sctx.strokeStyle = "rgba(244,236,217,0.07)";
          sctx.lineWidth = 1;
          sctx.stroke();
          draw.label(sctx, util.fmt(v, 1), padL - 6, yy, {
            color: "rgba(244,236,217,0.45)",
            font: font(9, 500),
            bg: null,
            align: "right",
          });
        }

        // 分区竖线
        const zones = [
          { a: 0, b: p.L1, label: "小轮包角" },
          { a: p.L1, b: p.L1 + p.Ls, label: "松边（上）" },
          { a: p.L1 + p.Ls, b: p.L1 + p.Ls + p.L2, label: "大轮包角" },
          { a: p.L1 + p.Ls + p.L2, b: p.L, label: "紧边（下）" },
        ];
        zones.forEach((z, i) => {
          if (i > 0) {
            sctx.beginPath();
            sctx.moveTo(xOf(z.a), padT);
            sctx.lineTo(xOf(z.a), padT + plotH);
            sctx.strokeStyle = "rgba(244,236,217,0.10)";
            sctx.lineWidth = 1;
            sctx.setLineDash([3, 4]);
            sctx.stroke();
            sctx.setLineDash([]);
          }
          draw.label(sctx, z.label, (xOf(z.a) + xOf(z.b)) / 2, h - 9, {
            color: "rgba(244,236,217,0.56)",
            font: font(9.5, 500),
            bg: null,
          });
        });

        const fillStack = (sA, sB, bottomFn, topFn, fill, stroke) => {
          const N = 30;
          sctx.beginPath();
          sctx.moveTo(xOf(sA), yOf(bottomFn(sA)));
          for (let i = 1; i <= N; i++) {
            const s = sA + ((sB - sA) * i) / N;
            sctx.lineTo(xOf(s), yOf(bottomFn(s)));
          }
          for (let i = N; i >= 0; i--) {
            const s = sA + ((sB - sA) * i) / N;
            sctx.lineTo(xOf(s), yOf(topFn(s)));
          }
          sctx.closePath();
          sctx.fillStyle = fill;
          sctx.fill();
          if (stroke) {
            sctx.strokeStyle = stroke;
            sctx.lineWidth = 1;
            sctx.stroke();
          }
        };

        // 拉应力（最下层）
        fillStack(0, p.L, () => 0, (s) => tension(s), "rgba(93,214,176,0.42)", "rgba(93,214,176,0.5)");
        // 离心应力（整段都有，随带速平方变化）
        fillStack(
          0,
          p.L,
          (s) => tension(s),
          (s) => tension(s) + st.c,
          "rgba(126,166,255,0.55)",
          "rgba(126,166,255,0.45)",
        );
        // 弯曲应力：只在小轮包角、大轮包角上
        fillStack(
          0,
          p.L1,
          (s) => tension(s) + st.c,
          (s) => tension(s) + st.c + st.b1,
          "rgba(255,122,69,0.5)",
          "rgba(255,122,69,0.55)",
        );
        fillStack(
          p.L1 + p.Ls,
          p.L1 + p.Ls + p.L2,
          (s) => tension(s) + st.c,
          (s) => tension(s) + st.c + st.b2,
          "rgba(255,122,69,0.5)",
          "rgba(255,122,69,0.55)",
        );
        // 总应力线
        zones.forEach((z) => {
          sctx.beginPath();
          const N = 24;
          for (let i = 0; i <= N; i++) {
            const s = z.a + ((z.b - z.a) * i) / N;
            const v = tension(s) + st.c + bend(s);
            if (i === 0) sctx.moveTo(xOf(s), yOf(v));
            else sctx.lineTo(xOf(s), yOf(v));
          }
          sctx.strokeStyle = "#f4ecd9";
          sctx.lineWidth = 2.2;
          sctx.lineJoin = "round";
          sctx.stroke();
        });
        // 最大应力点（紧边绕入小带轮处 s = 0）
        const peak = tension(0) + st.c + st.b1;
        sctx.beginPath();
        sctx.arc(xOf(0), yOf(peak), 4.2, 0, Math.PI * 2);
        sctx.fillStyle = "#ffe27a";
        sctx.fill();
        sctx.lineWidth = 1.4;
        sctx.strokeStyle = "rgba(10,22,18,0.9)";
        sctx.stroke();
        draw.label(sctx, "σmax", xOf(0) + 8, yOf(peak) - 8, {
          color: "#ffe27a",
          font: font(9.5, 700),
          bg: "rgba(8,20,16,0.72)",
          align: "left",
          padX: 4,
          padY: 1,
        });

        // 坐标轴
        sctx.beginPath();
        sctx.moveTo(padL, padT + plotH);
        sctx.lineTo(padL + plotW, padT + plotH);
        sctx.moveTo(padL, padT);
        sctx.lineTo(padL, padT + plotH);
        sctx.strokeStyle = "rgba(244,236,217,0.28)";
        sctx.lineWidth = 1.2;
        sctx.stroke();
      }

      function drawAll() {
        if (!c.w || !c.h || !phys) return;
        c.begin();
        drawBelt();
      }

      function resetMotion() {
        if (!phys) return;
        resetMarks();
        wAng1 = 0;
        wAng2 = 0;
        rimPx = 0;
        beltPx = 0;
        drawAll();
      }

      /* ── 初始化 ── */
      recompute();
      updateReadouts();
      c.onResize = () => {
        drawAll();
      };
      stress.onResize = () => {
        drawStress();
      };
      drawAll();
      drawStress();

      function frameLoop(now) {
        if (destroyed) return;
        const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
        last = now;
        const speed = playback.state.speed || 1;
        if (playback.state.playing && phys) {
          const p = phys;
          // 带轮转角：主动轮由电机决定（v1），从动轮由带速与打滑程度决定（v2）
          wAng1 = util.mod(wAng1 + ((p.v1 * 1000 * TS) / p.r1) * dt * speed, Math.PI * 2);
          wAng2 = util.mod(wAng2 + ((p.v2 * 1000 * TS) / p.r2) * dt * speed, Math.PI * 2);
          // 带上的记号按当地带速前进：u(s) = v紧·[1 − (F1 − F(s))/EA]
          for (let i = 0; i < marks.length; i++) {
            const s = marks[i];
            const f = tensionAt(s);
            const u = p.vTight * (1 - (p.F1 - f) / EA);
            marks[i] = util.mod(s + u * 1000 * TS * dt * speed, p.L);
          }
          // 放大示意小窗的滚动相位（与真实速度成比例）
          rimPx = util.mod(rimPx + p.v1 * 18 * dt * speed, 4320);
          beltPx = util.mod(beltPx + p.vSlack * 18 * dt * speed, 4320);
          drawAll();
        }
        raf = requestAnimationFrame(frameLoop);
      }
      raf = requestAnimationFrame(frameLoop);

      return {
        destroy() {
          destroyed = true;
          cancelAnimationFrame(raf);
          c.destroy();
          stress.destroy();
        },
      };
    },
  });
})();
