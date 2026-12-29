/*!
 * 梁的弯曲：剪力图与弯矩图
 * 简支梁 + 可移动集中力 + 可移动集中力偶；同步显示支反力、FQ 图、M 图、
 * 挠曲线与所选截面的弯曲正应力分布。
 */
(function () {
  "use strict";

  const ui = Lab.ui;
  const util = Lab.util;
  const draw = Lab.draw;
  const P = Lab.palette;

  const L = 6.0; // m
  const E = 200e9; // Pa
  const B_RECT = 0.10; // m
  const H_RECT = 0.20; // m
  const I_Z = (B_RECT * Math.pow(H_RECT, 3)) / 12; // m^4
  const W_Z = I_Z / (H_RECT / 2); // m^3
  const AUTO_CENTER = 3.0;
  const AUTO_AMP = 2.35;

  Lab.register({
    id: "beam",
    chapter: 3,
    priority: 9,
    title: "梁的弯曲：剪力图与弯矩图",
    subtitle: "拖动梁上的集中力或播放载荷移动，梁的支反力、剪力图、弯矩图、挠曲线和截面正应力同步变化。",
    type: "参数交互",
    stars: 5,
    page: "教材第 81–93 页",
    tags: ["剪力与弯矩", "截面法", "弯曲正应力", "挠曲线"],

    render(mount, Lab) {
      let forceF = 10; // kN，向下为正
      let forceX = 2.5; // m
      let coupleM = 6; // kN·m，顺时针为正
      let coupleX = 4.0; // m
      let sectionX = 3.0; // m
      let showLabels = true;
      let defl = { xs: [], w: [] };
      let beamMap = { x0: 0, x1: 0, yBeam: 0, ready: false };
      let dragging = false;
      let destroyed = false;
      let raf = 0;
      let last = performance.now();
      let xPhase = 0;
      let playback = null;

      mount.innerHTML = `
        <div class="workbench wb-beam">
          <section class="stage-panel">
            <div class="stage-topbar">
              <div class="stage-heading">
                <div class="stage-title">简支梁 · 内力与应力</div>
                <div class="stage-subtitle">在梁上按住拖动，或拖动右侧滑块；所有图形实时联动</div>
              </div>
              <div class="stage-tools" data-tools></div>
            </div>
            <div class="canvas-wrap" data-stage></div>
            <div class="stage-caption">
              简支梁跨度 <code>L = 6.00 m</code>；矩形截面 <code>b × h = 100 × 200 mm</code>，<code>E = 200 GPa</code>。
              挠曲线按线弹性小变形计算并放大显示。弯矩正值为下侧受拉（凹面向上），<code>M₀</code> 以顺时针为正。
            </div>
          </section>
          <aside class="control-panel">
            <div class="panel-heading"><strong>控制台</strong><span>BEAM</span></div>
            <div class="control-scroll">
              <section class="control-section">
                <h4 class="control-heading">载荷</h4>
                <div data-load-host></div>
                <p class="panel-note">集中力向下为正；集中力偶顺时针为正。力偶处弯矩图突变 <strong>+M₀</strong>，集中力处剪力图突变 <strong>−F</strong>。</p>
              </section>
              <section class="control-section">
                <h4 class="control-heading">取截面</h4>
                <div data-section-host></div>
              </section>
              <section class="control-section">
                <h4 class="control-heading">实时读数</h4>
                <div class="readout-grid" data-readouts></div>
                <div class="beam-legend-host" data-legend></div>
              </section>
              <section class="control-section">
                <div class="beam-reset-row">
                  <button class="tool-btn" type="button" data-reset>恢复默认参数</button>
                </div>
                <div class="callout"><strong>先看突变：</strong>把 F 拖到梁上不同位置，剪力图在 F 作用点处上下跳变；改变 M₀，弯矩图在力偶处上下跳变。</div>
              </section>
            </div>
          </aside>
        </div>`;

      const stageEl = mount.querySelector("[data-stage]");
      const toolsEl = mount.querySelector("[data-tools]");
      const loadHost = mount.querySelector("[data-load-host]");
      const sectionHost = mount.querySelector("[data-section-host]");
      const readoutHost = mount.querySelector("[data-readouts]");
      const legendHost = mount.querySelector("[data-legend]");
      const c = Lab.mountCanvas(stageEl, { label: "简支梁的受力、剪力图、弯矩图、挠曲线与正应力分布" });
      const ctx = c.ctx;
      c.canvas.style.cursor = "ew-resize";
      c.canvas.style.touchAction = "pan-y";

      /* ── 读数 ── */

      const ro = {};
      function makeReadout(key, label, unit) {
        ro[key] = ui.readout(readoutHost, { label, unit });
      }
      makeReadout("RA", "支座反力 F_A", "kN");
      makeReadout("RB", "支座反力 F_B", "kN");
      makeReadout("Qmax", "最大剪力 |FQ|max", "kN");
      makeReadout("Mmax", "最大弯矩 |M|max", "kN·m");
      makeReadout("wmax", "最大挠度 |w|max", "mm");
      makeReadout("sigMax", "全梁最大正应力", "MPa");
      makeReadout("Msec", "截面弯矩 M(x_s)", "kN·m");
      makeReadout("sigSec", "截面最大正应力", "MPa");

      ui.legend(
        legendHost,
        [
          { label: "拉力 / 正应力", color: P.orange },
          { label: "压力 / 负应力", color: P.cyan },
          { label: "挠曲线", color: P.mint },
          { label: "集中力偶", color: P.purple },
        ],
        { inline: true },
      );

      /* ── 载荷计算 ── */

      function reactions() {
        // 对 A 点取矩，逆时针为正：F_B·L − F·x_F − M₀ = 0
        const RB = (forceF * forceX + coupleM) / L;
        const RA = forceF - RB;
        return { RA, RB };
      }

      function shearAt(x) {
        const { RA } = reactions();
        return x < forceX ? RA : RA - forceF;
      }

      // includeJump = true 时取集中力偶右侧极限值；false 时取左侧极限值。
      function momentAt(x, includeJump = true) {
        const { RA } = reactions();
        const hf = x >= forceX ? 1 : 0;
        const hm = includeJump ? (x >= coupleX ? 1 : 0) : x > coupleX ? 1 : 0;
        return RA * x - forceF * hf * (x - forceX) + (hm ? coupleM : 0);
      }

      function computeDeflection() {
        const N = 720;
        const dx = L / N;
        const xs = [];
        const f = [];
        for (let i = 0; i <= N; i++) {
          const x = i * dx;
          xs.push(x);
          f.push((momentAt(x, true) * 1000) / (E * I_Z)); // 1/m
        }
        const slope = new Array(N + 1).fill(0);
        for (let i = 1; i <= N; i++) slope[i] = slope[i - 1] + 0.5 * (f[i - 1] + f[i]) * dx;
        const J = new Array(N + 1).fill(0);
        for (let i = 1; i <= N; i++) J[i] = J[i - 1] + 0.5 * (slope[i - 1] + slope[i]) * dx;
        const theta0 = -J[N] / L;
        // y 向上为正；向下挠度 w（mm）取负号。
        const w = J.map((v, i) => -(v + theta0 * xs[i]) * 1000);
        defl = { xs, w };
      }

      function interpolateDeflection(x) {
        if (!defl.xs.length) return 0;
        const N = defl.xs.length - 1;
        const u = util.clamp(x / L, 0, 1) * N;
        const i = Math.min(N - 1, Math.floor(u));
        const t = u - i;
        return util.lerp(defl.w[i], defl.w[i + 1], t);
      }

      function sectionMoments() {
        const left = momentAt(sectionX, false);
        const right = momentAt(sectionX, true);
        const atJump = Math.abs(sectionX - coupleX) < 1e-6 && Math.abs(coupleM) > 1e-9;
        return { left, right, value: atJump ? (left + right) / 2 : right, atJump };
      }

      function computeAll() {
        computeDeflection();
        updateReadouts();
        drawScene();
      }

      function updateReadouts() {
        const { RA, RB } = reactions();
        const q1 = Math.abs(RA);
        const q2 = Math.abs(RA - forceF);
        const qMax = Math.max(q1, q2);
        // 弯矩在每段内线性，极值只会出现在端点或突变两侧。
        const cand = [0, forceX, coupleX - 1e-7, coupleX + 1e-7, L].filter((x) => x >= 0 && x <= L);
        let mMax = 0;
        cand.forEach((x) => {
          mMax = Math.max(mMax, Math.abs(momentAt(x, false)), Math.abs(momentAt(x, true)));
        });
        // 保险：再扫一遍均匀点，避免漏掉数值上的分段边界。
        for (let i = 0; i <= 240; i++) mMax = Math.max(mMax, Math.abs(momentAt((i / 240) * L, true)));

        const wMax = defl.w.reduce((a, v) => Math.max(a, Math.abs(v)), 0);
        const sigMax = (mMax * 1000) / (W_Z * 1e6);
        const sec = sectionMoments();
        const sigSec = (Math.abs(sec.value) * 1000) / (W_Z * 1e6);

        ro.RA.set(util.signed(RA, 2), RA >= 0 ? "good" : "warn");
        ro.RB.set(util.signed(RB, 2), RB >= 0 ? "good" : "warn");
        ro.Qmax.set(util.fmt(qMax, 2), "blue");
        ro.Mmax.set(util.fmt(mMax, 2), "accent");
        ro.wmax.set(util.fmt(wMax, 3), "good");
        ro.sigMax.set(util.fmt(sigMax, 2), "blue");
        ro.Msec.set(util.signed(sec.value, 2), Math.abs(sec.value) > mMax * 0.999 ? "accent" : undefined);
        ro.sigSec.set(util.fmt(sigSec, 2), "blue");
      }

      /* ── 控件 ── */

      const forceSlider = ui.slider(loadHost, {
        label: "集中力 F（向下为正）",
        min: 0,
        max: 20,
        step: 0.5,
        value: forceF,
        unit: "kN",
        decimals: 1,
        onInput(v) {
          forceF = v;
          computeAll();
        },
      });

      const forcePosSlider = ui.slider(loadHost, {
        label: "集中力位置 x_F",
        min: 0.5,
        max: 5.5,
        step: 0.05,
        value: forceX,
        unit: "m",
        decimals: 2,
        onInput(v) {
          forceX = v;
          syncPhase();
          computeAll();
        },
      });

      const coupleSlider = ui.slider(loadHost, {
        label: "集中力偶 M₀（顺时针为正）",
        min: -10,
        max: 10,
        step: 0.5,
        value: coupleM,
        unit: "kN·m",
        decimals: 1,
        onInput(v) {
          coupleM = v;
          computeAll();
        },
      });

      const couplePosSlider = ui.slider(loadHost, {
        label: "集中力偶位置 x_M",
        min: 0.5,
        max: 5.5,
        step: 0.05,
        value: coupleX,
        unit: "m",
        decimals: 2,
        onInput(v) {
          coupleX = v;
          computeAll();
        },
      });

      const sectionSlider = ui.slider(sectionHost, {
        label: "所选截面位置 x_s（取截面画应力）",
        min: 0.2,
        max: 5.8,
        step: 0.05,
        value: sectionX,
        unit: "m",
        decimals: 2,
        onInput(v) {
          sectionX = v;
          updateReadouts();
          drawScene();
        },
      });

      mount.querySelector("[data-reset]").addEventListener("click", () => {
        forceF = 10;
        forceX = 2.5;
        coupleM = 6;
        coupleX = 4.0;
        sectionX = 3.0;
        forceSlider.set(forceF);
        forcePosSlider.set(forceX);
        coupleSlider.set(coupleM);
        couplePosSlider.set(coupleX);
        sectionSlider.set(sectionX);
        syncPhase();
        computeAll();
      });

      const labelsToggle = ui.toggle(toolsEl, {
        value: true,
        label: "显示数值",
        onChange(on) {
          showLabels = on;
          drawScene();
        },
      });

      playback = ui.playback(toolsEl, {
        playing: false,
        speed: 1,
        onChange(state) {
          if (state.playing) syncPhase();
        },
      });

      function syncPhase() {
        xPhase = Math.acos(util.clamp((forceX - AUTO_CENTER) / AUTO_AMP, -1, 1));
      }

      /* ── 绘制辅助 ── */

      function momentJumpPath() {
        const events = [forceX, coupleX].filter((x) => x > 0 && x < L).sort((a, b) => a - b);
        const uniq = [];
        events.forEach((x) => {
          if (!uniq.some((y) => Math.abs(y - x) < 1e-9)) uniq.push(x);
        });
        const verts = [{ x: 0, v: 0 }];
        uniq.forEach((x) => {
          const left = momentAt(x, false);
          const right = momentAt(x, true);
          verts.push({ x, v: left });
          if (Math.abs(right - left) > 1e-9) verts.push({ x, v: right });
          else verts[verts.length - 1].v = right;
        });
        verts.push({ x: L, v: 0 });
        return verts;
      }

      function shearVertices() {
        const { RA } = reactions();
        const r = RA - forceF;
        return [
          { x: 0, v: RA },
          { x: forceX, v: RA },
          { x: forceX, v: r },
          { x: L, v: r },
        ];
      }

      function fillDiagram(vertices, mapX, mapY, zeroY, posColor, negColor) {
        for (let i = 0; i < vertices.length - 1; i++) {
          let a = vertices[i];
          let b = vertices[i + 1];
          if (Math.abs(a.x - b.x) < 1e-8 && Math.abs(a.v - b.v) > 1e-8) continue;
          const parts = [];
          if (a.v * b.v < 0) {
            const t = a.v / (a.v - b.v);
            const xm = a.x + (b.x - a.x) * t;
            parts.push([a, { x: xm, v: 0 }], [{ x: xm, v: 0 }, b]);
          } else {
            parts.push([a, b]);
          }
          parts.forEach(([p, q]) => {
            if (Math.abs(q.x - p.x) < 1e-6) return;
            const avg = (p.v + q.v) / 2;
            if (Math.abs(avg) < 1e-9) return;
            const fill = avg > 0 ? posColor : negColor;
            ctx.save();
            ctx.beginPath();
            ctx.moveTo(mapX(p.x), zeroY);
            ctx.lineTo(mapX(p.x), mapY(p.v));
            ctx.lineTo(mapX(q.x), mapY(q.v));
            ctx.lineTo(mapX(q.x), zeroY);
            ctx.closePath();
            ctx.fillStyle = fill;
            ctx.fill();
            ctx.restore();
          });
        }
      }

      function drawDiagramRow(rowTop, rowH, opts) {
        const plotTop = rowTop + 22;
        const plotBottom = rowTop + rowH - 4;
        const plotH = Math.max(20, plotBottom - plotTop);
        const zeroY = plotTop + plotH * (opts.zeroRatio == null ? 0.55 : opts.zeroRatio);
        const maxAbs = Math.max(1e-9, ...opts.vertices.map((v) => Math.abs(v.v)));
        const amp = Math.min(zeroY - plotTop, plotBottom - zeroY) * 0.84;
        const positiveDown = !!opts.positiveDown;
        const mapX = (x) => opts.x0 + (x / L) * (opts.x1 - opts.x0);
        const mapY = (v) => (positiveDown ? zeroY + (v / maxAbs) * amp : zeroY - (v / maxAbs) * amp);

        // 标题
        draw.label(ctx, opts.title, opts.x0, rowTop + 10, {
          align: "left",
          color: opts.color,
          bg: null,
          font: '700 11.5px "Segoe UI", "Microsoft YaHei", sans-serif',
          padX: 0,
          padY: 0,
        });
        if (showLabels) {
          draw.label(ctx, opts.signLabel, opts.x1, rowTop + 10, {
            align: "right",
            color: "rgba(244,236,217,0.38)",
            bg: null,
            font: '500 9.5px "Microsoft YaHei", sans-serif',
            padX: 0,
            padY: 0,
          });
        }

        // 网格与零线
        draw.dashed(ctx, opts.x0, zeroY, opts.x1, zeroY, {
          color: "rgba(244,236,217,0.3)",
          width: 1.2,
          dash: [],
        });
        draw.dashed(ctx, opts.x0, plotTop, opts.x1, plotTop, {
          color: "rgba(244,236,217,0.06)",
          width: 1,
          dash: [4, 5],
        });
        draw.dashed(ctx, opts.x0, plotBottom, opts.x1, plotBottom, {
          color: "rgba(244,236,217,0.06)",
          width: 1,
          dash: [4, 5],
        });

        fillDiagram(
          opts.vertices,
          mapX,
          mapY,
          zeroY,
          util.rgba(opts.posColor, 0.17),
          util.rgba(opts.negColor, 0.15),
        );
        draw.polyline(
          ctx,
          opts.vertices.map((v) => [mapX(v.x), mapY(v.v)]),
          { color: opts.color, width: 2.2 },
        );

        // 极值提示
        if (showLabels) {
          draw.label(ctx, `max |${opts.symbol}| = ${util.fmt(maxAbs, 2)} ${opts.unit}`, opts.x1, plotBottom - 8, {
            align: "right",
            color: "rgba(244,236,217,0.42)",
            bg: null,
            font: '500 9.5px "Cascadia Code", Consolas, monospace',
            padX: 0,
            padY: 0,
          });
        }

        // 突变标注
        (opts.annotations || []).forEach((an) => {
          if (!showLabels) return;
          const ax = util.clamp(mapX(an.x), opts.x0 + 80, opts.x1 - 80);
          draw.label(ctx, an.text, ax, rowTop + 32, {
            color: an.color,
            bg: "rgba(9,22,18,0.88)",
            border: util.rgba(an.color, 0.32),
            font: '600 10px "Microsoft YaHei", sans-serif',
            padX: 6,
            padY: 2,
          });
        });

        return { top: rowTop, bottom: rowTop + rowH, plotTop, plotBottom, zeroY, mapX, mapY };
      }

      function drawSupport(x, yBeam, kind) {
        const baseY = yBeam + 24;
        ctx.save();
        ctx.strokeStyle = "rgba(244,236,217,0.56)";
        ctx.lineWidth = 1.6;
        ctx.fillStyle = "rgba(244,236,217,0.06)";
        ctx.beginPath();
        ctx.moveTo(x, yBeam + 5);
        ctx.lineTo(x - 11, baseY);
        ctx.lineTo(x + 11, baseY);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        if (kind === "roller") {
          ctx.fillStyle = "#0b1714";
          ctx.beginPath();
          ctx.arc(x - 5.5, baseY + 4.5, 3.2, 0, Math.PI * 2);
          ctx.arc(x + 5.5, baseY + 4.5, 3.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(x - 17, baseY + 10);
          ctx.lineTo(x + 17, baseY + 10);
          ctx.stroke();
          for (let i = -3; i <= 3; i++) {
            ctx.strokeStyle = "rgba(244,236,217,0.3)";
            ctx.beginPath();
            ctx.moveTo(x + i * 5, baseY + 10);
            ctx.lineTo(x + i * 5 - 4, baseY + 16);
            ctx.stroke();
          }
        } else {
          ctx.beginPath();
          ctx.moveTo(x - 17, baseY);
          ctx.lineTo(x + 17, baseY);
          ctx.stroke();
          for (let i = -3; i <= 3; i++) {
            ctx.strokeStyle = "rgba(244,236,217,0.3)";
            ctx.beginPath();
            ctx.moveTo(x + i * 5, baseY);
            ctx.lineTo(x + i * 5 - 4, baseY + 7);
            ctx.stroke();
          }
        }
        ctx.restore();
      }

      function drawCouple(x, y, clockwise, radius, color) {
        const start = -0.18 * Math.PI;
        const sweep = (clockwise ? 1 : -1) * 1.55 * Math.PI;
        const end = start + sweep;
        ctx.save();
        ctx.strokeStyle = color;
        ctx.fillStyle = color;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(x, y, radius, start, end, sweep < 0);
        ctx.stroke();
        const tx = x + radius * Math.cos(end);
        const ty = y + radius * Math.sin(end);
        const dir = end + (sweep > 0 ? Math.PI / 2 : -Math.PI / 2);
        const h = 7.5;
        ctx.beginPath();
        ctx.moveTo(tx, ty);
        ctx.lineTo(tx - h * Math.cos(dir - 0.45), ty - h * Math.sin(dir - 0.45));
        ctx.lineTo(tx - h * Math.cos(dir + 0.45), ty - h * Math.sin(dir + 0.45));
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      function drawChartGridText(row, x0, x1) {
        // 预留：可加横轴刻度；当前由梁和截面线承担空间对应。
      }

      function drawStressPanel(left, top, width, height, sigmaTop, sigmaBottom, Ms) {
        const title = `截面正应力（x_s = ${util.fmt(sectionX, 2)} m）`;
        draw.label(ctx, title, left, top + 10, {
          align: "left",
          color: P.orange,
          bg: null,
          font: '700 11.5px "Segoe UI", "Microsoft YaHei", sans-serif',
          padX: 0,
          padY: 0,
        });
        const yTop = top + 50;
        const yBot = top + height - 30;
        if (yBot - yTop < 30) return;
        const yN = (yTop + yBot) / 2;
        const cx = left + width * 0.5;
        const maxSpan = Math.max(12, width * 0.27);
        const maxAbs = Math.max(Math.abs(sigmaTop), Math.abs(sigmaBottom), 1e-9);
        const span = Math.abs(Ms) < 0.005 ? 0 : maxSpan;
        const topSpan = (Math.abs(sigmaTop) / maxAbs) * span;
        const botSpan = (Math.abs(sigmaBottom) / maxAbs) * span;
        const topSign = sigmaTop >= 0 ? 1 : -1;
        const botSign = sigmaBottom >= 0 ? 1 : -1;

        // 中性轴与截面高度参考线
        draw.dashed(ctx, left + 6, yN, left + width - 6, yN, {
          color: "rgba(244,236,217,0.26)",
          width: 1,
          dash: [4, 5],
        });
        draw.dashed(ctx, cx, yTop - 8, cx, yBot + 8, {
          color: "rgba(244,236,217,0.23)",
          width: 1,
          dash: [],
        });
        if (showLabels) {
          draw.label(ctx, "σ = 0", left + width - 8, yN - 8, {
            align: "right",
            color: "rgba(244,236,217,0.36)",
            bg: null,
            font: '500 9px "Microsoft YaHei", sans-serif',
            padX: 0,
            padY: 0,
          });
        }

        // 上缘应力
        if (topSpan > 0.1) {
          const cTop = sigmaTop >= 0 ? P.orange : P.cyan;
          ctx.save();
          ctx.beginPath();
          ctx.moveTo(cx, yTop);
          ctx.lineTo(cx + topSign * topSpan, yTop);
          ctx.lineTo(cx, yN);
          ctx.closePath();
          ctx.fillStyle = util.rgba(cTop, 0.25);
          ctx.fill();
          ctx.strokeStyle = util.rgba(cTop, 0.9);
          ctx.lineWidth = 1.7;
          ctx.stroke();
          // 应力箭头
          ctx.strokeStyle = util.rgba(cTop, 0.9);
          ctx.lineWidth = 1.3;
          ctx.beginPath();
          ctx.moveTo(cx, yTop + (yN - yTop) * 0.45);
          ctx.lineTo(cx + topSign * topSpan * 0.5, yTop + (yN - yTop) * 0.45);
          ctx.stroke();
          draw.arrow(
            ctx,
            cx,
            yTop + (yN - yTop) * 0.45,
            cx + topSign * topSpan * 0.52,
            yTop + (yN - yTop) * 0.45,
            { color: cTop, width: 1.2, head: 5 },
          );
          ctx.restore();
        }
        // 下缘应力
        if (botSpan > 0.1) {
          const cBot = sigmaBottom >= 0 ? P.orange : P.cyan;
          ctx.save();
          ctx.beginPath();
          ctx.moveTo(cx, yBot);
          ctx.lineTo(cx + botSign * botSpan, yBot);
          ctx.lineTo(cx, yN);
          ctx.closePath();
          ctx.fillStyle = util.rgba(cBot, 0.25);
          ctx.fill();
          ctx.strokeStyle = util.rgba(cBot, 0.9);
          ctx.lineWidth = 1.7;
          ctx.stroke();
          draw.arrow(
            ctx,
            cx,
            yBot - (yBot - yN) * 0.45,
            cx + botSign * botSpan * 0.52,
            yBot - (yBot - yN) * 0.45,
            { color: cBot, width: 1.2, head: 5 },
          );
          ctx.restore();
        }

        if (showLabels) {
          const topLabel = `上缘 ${util.signed(sigmaTop, 1)} MPa`;
          const botLabel = `下缘 ${util.signed(sigmaBottom, 1)} MPa`;
          const font = width < 150 ? '600 9px "Microsoft YaHei", sans-serif' : '600 10px "Microsoft YaHei", sans-serif';
          draw.label(ctx, topLabel, cx, yTop - 13, {
            color: sigmaTop >= 0 ? "#ffb18e" : "#9cdcf0",
            bg: "rgba(9,22,18,0.84)",
            font,
            padX: 4,
            padY: 2,
          });
          draw.label(ctx, botLabel, cx, yBot + 14, {
            color: sigmaBottom >= 0 ? "#ffb18e" : "#9cdcf0",
            bg: "rgba(9,22,18,0.84)",
            font,
            padX: 4,
            padY: 2,
          });
        }
        if (Math.abs(Ms) < 0.005 && showLabels) {
          draw.label(ctx, "无弯矩，σ = 0", cx, (yTop + yBot) / 2 + 22, {
            color: "rgba(244,236,217,0.55)",
            bg: "rgba(9,22,18,0.82)",
            font: '500 10px "Microsoft YaHei", sans-serif',
          });
        }
      }

      /* ── 主绘制 ── */

      function drawScene() {
        if (destroyed) return;
        c.begin();
        if (c.w < 80 || c.h < 260) return;
        const W = c.w;
        const H = c.h;
        const left = W < 560 ? 42 : 54;
        const right = W < 560 ? 10 : 18;
        const x0 = left + 4;
        const x1 = W - right - 12;
        const top = 14;
        const beamH = util.clamp(H * 0.24, 146, 168);
        const fqH = util.clamp(H * 0.125, 68, 88);
        const mH = util.clamp(H * 0.14, 76, 98);
        const gap = 9;
        const fqTop = top + beamH + gap;
        const mTop = fqTop + fqH + gap;
        const bottomTop = mTop + mH + gap + 2;
        const bottomH = Math.max(80, H - bottomTop - 10);
        const yBeam = top + 68;
        beamMap = { x0, x1, yBeam, ready: true };
        const mapX = (x) => x0 + (x / L) * (x1 - x0);
        const xFp = mapX(forceX);
        const xMp = mapX(coupleX);
        const xSp = mapX(sectionX);

        /* 1. 梁、载荷与支座反力 */
        const { RA, RB } = reactions();
        const FONT_SMALL = '600 10px "Microsoft YaHei", sans-serif';

        // 梁
        draw.box(ctx, x0, yBeam - 5, x1 - x0, 10, {
          radius: 5,
          fill: "rgba(154,181,168,0.28)",
          stroke: "rgba(244,236,217,0.40)",
          width: 1.2,
        });
        // 高光细线
        ctx.save();
        ctx.strokeStyle = "rgba(244,236,217,0.24)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x0 + 5, yBeam - 2.5);
        ctx.lineTo(x1 - 5, yBeam - 2.5);
        ctx.stroke();
        ctx.restore();

        // 支座反力（正向上时从下方指向梁；负值时从上方指向梁）
        [
          { x: x0, v: RA, label: `F_A = ${util.signed(RA, 2)} kN` },
          { x: x1, v: RB, label: `F_B = ${util.signed(RB, 2)} kN` },
        ].forEach((r) => {
          if (Math.abs(r.v) > 0.001) {
            if (r.v >= 0) {
              draw.arrow(ctx, r.x, yBeam + 47, r.x, yBeam + 7, { color: P.mint, width: 2.2, head: 8 });
            } else {
              draw.arrow(ctx, r.x, yBeam - 30, r.x, yBeam - 5, { color: P.mint, width: 2.2, head: 8 });
            }
          }
          if (showLabels) {
            const lx = util.clamp(r.x + (r.x === x0 ? 54 : -54), x0 + 42, x1 - 42);
            draw.label(ctx, r.label, lx, yBeam + 55, {
              color: P.mint,
              bg: "rgba(9,22,18,0.86)",
              border: "rgba(93,214,176,0.25)",
              font: FONT_SMALL,
              padX: 6,
              padY: 2,
            });
          }
        });

        // 固定铰支座 A 与活动铰支座 B
        drawSupport(x0, yBeam, "pin");
        drawSupport(x1, yBeam, "roller");
        if (showLabels) {
          draw.label(ctx, "A", x0 - 16, yBeam - 1, {
            color: P.cream,
            bg: "rgba(9,22,18,0.82)",
            font: '700 10px "Cascadia Code", Consolas, monospace',
            padX: 4,
            padY: 1,
          });
          draw.label(ctx, "B", x1 + 14, yBeam - 1, {
            color: P.cream,
            bg: "rgba(9,22,18,0.82)",
            font: '700 10px "Cascadia Code", Consolas, monospace',
            padX: 4,
            padY: 1,
          });
        }

        // 集中力
        if (forceF > 0.001) {
          draw.arrow(ctx, xFp, yBeam - 50, xFp, yBeam - 5, { color: P.orange, width: 2.7, head: 10 });
          if (showLabels) {
            draw.label(ctx, `F = ${util.fmt(forceF, 1)} kN`, xFp, yBeam - 64, {
              color: "#ffb18e",
              bg: "rgba(9,22,18,0.88)",
              border: "rgba(255,122,69,0.28)",
              font: '600 10.5px "Microsoft YaHei", sans-serif',
              padX: 6,
              padY: 2,
            });
          }
        } else if (showLabels) {
          draw.label(ctx, "F = 0", xFp, yBeam - 64, {
            color: "rgba(244,236,217,0.4)",
            bg: null,
            font: FONT_SMALL,
            padX: 0,
            padY: 0,
          });
        }

        // 集中力偶
        if (Math.abs(coupleM) > 0.001) {
          drawCouple(xMp, yBeam - 28, coupleM > 0, 16, P.purple);
          if (showLabels) {
            const dir = coupleM > 0 ? "顺" : "逆";
            const lx = util.clamp(xMp + (xMp > x1 - 120 ? -66 : 66), x0 + 62, x1 - 62);
            draw.label(ctx, `M₀ = ${util.signed(coupleM, 1)} kN·m（${dir}）`, lx, yBeam - 44, {
              color: "#d5c8ff",
              bg: "rgba(9,22,18,0.88)",
              border: "rgba(182,156,255,0.3)",
              font: '600 10px "Microsoft YaHei", sans-serif',
              padX: 6,
              padY: 2,
            });
          }
        }

        // 截面位置标记
        draw.dashed(ctx, xSp, yBeam - 26, xSp, yBeam + 44, {
          color: P.amber,
          width: 1.3,
          dash: [4, 4],
        });
        ctx.save();
        ctx.fillStyle = P.amber;
        ctx.beginPath();
        ctx.moveTo(xSp, yBeam - 8);
        ctx.lineTo(xSp - 5, yBeam - 17);
        ctx.lineTo(xSp + 5, yBeam - 17);
        ctx.closePath();
        ctx.fill();
        ctx.restore();

        if (showLabels) {
          draw.label(ctx, "L = 6.00 m", x1, top + 5, {
            align: "right",
            color: "rgba(244,236,217,0.36)",
            bg: null,
            font: '500 9.5px "Cascadia Code", Consolas, monospace',
            padX: 0,
            padY: 0,
          });
        }

        /* 2. 剪力图 */
        const qVertices = shearVertices();
        const qRow = drawDiagramRow(fqTop, fqH, {
          x0,
          x1,
          vertices: qVertices,
          title: "剪力图 F_Q（kN）",
          symbol: "F_Q",
          unit: "kN",
          color: P.cyan,
          posColor: P.cyan,
          negColor: P.blue,
          zeroRatio: 0.55,
          positiveDown: false,
          signLabel: "＋上 / －下",
          annotations:
            forceF > 0.001
              ? [{ x: forceX, text: `F 引起剪切突变  ${util.signed(-forceF, 1)} kN`, color: P.cyan }]
              : [],
        });

        /* 3. 弯矩图 */
        const mVertices = momentJumpPath();
        const mRow = drawDiagramRow(mTop, mH, {
          x0,
          x1,
          vertices: mVertices,
          title: "弯矩图 M（kN·m）",
          symbol: "M",
          unit: "kN·m",
          color: P.amber,
          posColor: P.amber,
          negColor: P.purple,
          zeroRatio: 0.45,
          positiveDown: true,
          signLabel: "＋下侧受拉 / －上侧受拉",
          annotations:
            Math.abs(coupleM) > 0.001
              ? [{ x: coupleX, text: `M₀ 引起弯矩突变  ${util.signed(coupleM, 1)} kN·m`, color: P.amber }]
              : [],
        });

        // 让所选截面贯穿三个主图
        draw.dashed(ctx, xSp, qRow.plotTop - 6, xSp, mRow.plotBottom, {
          color: "rgba(242,184,75,0.28)",
          width: 1,
          dash: [3, 6],
        });

        /* 4. 下部：挠曲线 + 截面正应力 */
        const plotW = x1 - x0;
        const leftW = plotW * (W < 600 ? 0.47 : 0.53);
        const deflLeft = x0;
        const deflRight = x0 + leftW;
        const stressLeft = deflRight + 16;
        const stressW = x1 - stressLeft;
        const deflTop = bottomTop;
        const deflPlotTop = deflTop + 24;
        const deflPlotBottom = deflTop + bottomH - 10;

        // 挠曲线
        draw.label(ctx, "挠曲线（放大显示，向下为正）", deflLeft, deflTop + 10, {
          align: "left",
          color: P.mint,
          bg: null,
          font: '700 11.5px "Segoe UI", "Microsoft YaHei", sans-serif',
          padX: 0,
          padY: 0,
        });
        if (deflPlotBottom - deflPlotTop > 22) {
          let lo = 0;
          let hi = 0;
          defl.w.forEach((v) => {
            lo = Math.min(lo, v);
            hi = Math.max(hi, v);
          });
          const spanW = Math.max(1e-6, hi - lo);
          const padW = spanW * 0.08;
          const lo2 = lo - padW;
          const hi2 = hi + padW;
          const dmapX = (x) => deflLeft + (x / L) * (deflRight - deflLeft);
          const dmapY = (w) => deflPlotTop + ((w - lo2) / (hi2 - lo2)) * (deflPlotBottom - deflPlotTop);
          const zeroY = dmapY(0);
          draw.dashed(ctx, deflLeft, zeroY, deflRight, zeroY, {
            color: "rgba(244,236,217,0.3)",
            width: 1.1,
            dash: [],
          });
          const pts = defl.xs.map((x, i) => [dmapX(x), dmapY(defl.w[i])]);
          // 挠度填充
          ctx.save();
          ctx.beginPath();
          ctx.moveTo(dmapX(0), zeroY);
          pts.forEach((p) => ctx.lineTo(p[0], p[1]));
          ctx.lineTo(dmapX(L), zeroY);
          ctx.closePath();
          ctx.fillStyle = "rgba(93,214,176,0.10)";
          ctx.fill();
          ctx.restore();
          draw.polyline(ctx, pts, { color: P.mint, width: 2.2 });

          const maxAbsW = defl.w.reduce((a, v) => Math.max(a, Math.abs(v)), 0);
          if (maxAbsW > 0.01) {
            let mi = 0;
            for (let i = 1; i < defl.w.length; i++) {
              if (Math.abs(defl.w[i]) > Math.abs(defl.w[mi])) mi = i;
            }
            const px = dmapX(defl.xs[mi]);
            const py = dmapY(defl.w[mi]);
            ctx.save();
            ctx.fillStyle = P.orange;
            ctx.strokeStyle = "#0b1a15";
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.arc(px, py, 4, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            ctx.restore();
            if (showLabels) {
              const labelY = defl.w[mi] >= 0 ? Math.min(deflPlotBottom - 6, py + 18) : Math.max(deflPlotTop + 10, py - 18);
              const labelX = util.clamp(px, deflLeft + 52, deflRight - 52);
              draw.label(ctx, `w_max = ${util.fmt(maxAbsW, 3)} mm`, labelX, labelY, {
                color: "#ffb18e",
                bg: "rgba(9,22,18,0.86)",
                border: "rgba(255,122,69,0.25)",
                font: '600 9.5px "Microsoft YaHei", sans-serif',
                padX: 5,
                padY: 2,
              });
            }
          }
        }

        // 截面正应力
        const sec = sectionMoments();
        const sigmaTop = (-sec.value * 1000) / (W_Z * 1e6);
        const sigmaBottom = (sec.value * 1000) / (W_Z * 1e6);
        drawStressPanel(stressLeft, deflTop, stressW, bottomH, sigmaTop, sigmaBottom, sec.value);

        // 右下留白处给截面位置一个补充读数
        if (showLabels && bottomH > 128) {
          draw.label(ctx, `所选截面 x_s = ${util.fmt(sectionX, 2)} m`, stressLeft, deflTop + bottomH - 7, {
            align: "left",
            color: "rgba(244,236,217,0.34)",
            bg: null,
            font: '500 9px "Cascadia Code", Consolas, monospace',
            padX: 0,
            padY: 0,
          });
        }
      }

      /* ── 画布拖动集中力 ── */

      function updateForceFromPointer(pos) {
        const { x0, x1, ready } = beamMap;
        if (!ready) return;
        const x = util.clamp(((pos.x - x0) / (x1 - x0)) * L, 0.5, L - 0.5);
        const snapped = Math.round(x * 20) / 20;
        if (Math.abs(snapped - forceX) > 1e-9) {
          forceX = snapped;
          syncPhase();
          forcePosSlider.set(forceX);
          computeAll();
        }
      }

      function onPointerDown(e) {
        const pos = c.getPos(e);
        const b = beamMap;
        if (!b.ready) return;
        if (pos.x >= b.x0 - 8 && pos.x <= b.x1 + 8 && pos.y >= b.yBeam - 72 && pos.y <= b.yBeam + 48) {
          dragging = true;
          try {
            c.canvas.setPointerCapture(e.pointerId);
          } catch (err) {
            /* 忽略指针捕获失败 */
          }
          if (playback.state.playing) playback.setPlaying(false);
          updateForceFromPointer(pos);
        }
      }

      function onPointerMove(e) {
        if (!dragging) return;
        updateForceFromPointer(c.getPos(e));
      }

      function onPointerUp(e) {
        if (!dragging) return;
        dragging = false;
        try {
          c.canvas.releasePointerCapture(e.pointerId);
        } catch (err) {
          /* 忽略指针捕获释放失败 */
        }
      }

      c.canvas.addEventListener("pointerdown", onPointerDown);
      c.canvas.addEventListener("pointermove", onPointerMove);
      c.canvas.addEventListener("pointerup", onPointerUp);
      c.canvas.addEventListener("pointercancel", onPointerUp);

      /* ── 初始化与动画循环 ── */

      computeDeflection();
      updateReadouts();
      syncPhase();
      c.onResize = () => {
        drawScene();
      };
      drawScene();

      function frameLoop(now) {
        if (destroyed) return;
        const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
        last = now;
        if (playback.state.playing) {
          xPhase += 0.95 * (playback.state.speed || 1) * dt;
          const nx = Math.round((AUTO_CENTER + AUTO_AMP * Math.cos(xPhase)) * 20) / 20;
          if (Math.abs(nx - forceX) > 1e-9) {
            forceX = nx;
            forcePosSlider.set(forceX);
            computeAll();
          }
        }
        raf = requestAnimationFrame(frameLoop);
      }
      raf = requestAnimationFrame(frameLoop);

      return {
        destroy() {
          destroyed = true;
          cancelAnimationFrame(raf);
          c.canvas.removeEventListener("pointerdown", onPointerDown);
          c.canvas.removeEventListener("pointermove", onPointerMove);
          c.canvas.removeEventListener("pointerup", onPointerUp);
          c.canvas.removeEventListener("pointercancel", onPointerUp);
          c.destroy();
        },
      };
    },
  });
})();
