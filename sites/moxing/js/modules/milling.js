/*!
 * milling.js — 顺铣与逆铣
 * 圆周铣削示意：铣刀在工件上方，两幅对比图的进给方向都向右。
 * 取刀齿圆周最低点为 φ = 0，朝切入侧（左）φ 增大；每齿切削厚度按 h ≈ fz·sinφ 计算。
 * 顺铣：切削处刀齿向右（与进给同向，逆时针旋转），切厚由最大 → 0，垂直分力向下压紧工件；
 * 逆铣：切削处刀齿向左（与进给反向，顺时针旋转），切厚由 0 → 最大，垂直分力向上有抬起趋势。
 */
(function () {
  "use strict";

  const U = window.Lab.util;
  const D = window.Lab.draw;
  const P = window.Lab.palette;
  const FONT = '"Segoe UI", "Microsoft YaHei", "PingFang SC", sans-serif';

  const DEFAULTS = { fz: 0.15, z: 6, dia: 70, ap: 6 };

  const PROCESSES = [
    {
      key: "climb",
      name: "顺铣",
      color: P.mint,
      dirAng: -1, // 画布角度递减 = 逆时针；圆周最低点切向向右，与进给同向
      sub: "切削处刀齿向右 · 与进给同向",
      shortSub: "切削处与进给同向",
      thick: "切厚：最大 → 0",
      shortThick: "最大 → 0",
      surface: "已加工表面 · 较光洁",
      surfaceColor: "#ffb1c4",
      cold: false,
      inSurface: "待加工表面",
      outSurface: "已加工表面",
      fv: "向下，压紧工件",
      fh: "与进给同向",
    },
    {
      key: "up",
      name: "逆铣",
      color: P.orange,
      dirAng: 1, // 画布角度递增 = 顺时针；圆周最低点切向向左，与进给反向
      sub: "切削处刀齿向左 · 与进给相反",
      shortSub: "切削处与进给反向",
      thick: "切厚：0 → 最大",
      shortThick: "0 → 最大",
      surface: "已加工表面 · 冷硬层",
      surfaceColor: "#ff9ab5",
      cold: true,
      inSurface: "已加工表面",
      outSurface: "待加工表面",
      fv: "向上，有抬起趋势",
      fh: "与进给反向",
    },
  ];

  const COLORS = { feed: "#ffd166", ft: "#ff8a5c", fh: P.mint, fv: P.purple };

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
    id: "milling",
    chapter: 10,
    priority: 18,
    title: "顺铣与逆铣",
    subtitle: "同一进给方向，刀齿转向相反：切削厚度、受力方向与已加工表面都会改变。",
    type: "运动仿真",
    stars: 5,
    page: "教材第 10 章 · 铣削加工",
    tags: ["铣削", "顺铣", "逆铣", "切削厚度", "冷硬层"],
    render(mount, Lab) {
      const state = { fz: DEFAULTS.fz, z: DEFAULTS.z, dia: DEFAULTS.dia, ap: DEFAULTS.ap };
      let animT = 0; // 累计动画时间（只受播放速度影响）

      const root = document.createElement("div");
      root.className = "wb-milling";
      root.innerHTML = `
        <div class="workbench">
          <section class="stage-panel">
            <div class="stage-topbar">
              <div class="stage-heading">
                <div class="stage-title">顺铣与逆铣 · 同一进给方向对比</div>
                <div class="stage-subtitle">两图进给方向都向右：上图刀齿在切削处向右（逆时针），下图向左（顺时针）。</div>
              </div>
              <div class="stage-tools" data-tools></div>
            </div>
            <div class="canvas-wrap" data-stage></div>
            <div class="stage-caption">切削厚度按常用近似式 <strong>h = f<sub>z</sub>·sin φ</strong> 计算，φ 为该刀齿在切削弧上的位置角（最低点为 0）；工件上的滚动箭头表示进给方向，动画为示意。</div>
          </section>
          <aside class="control-panel">
            <div class="panel-heading"><strong>控制台</strong><span>LIVE</span></div>
            <div class="control-scroll">
              <section class="control-section">
                <h4 class="control-heading">铣削参数</h4>
                <div data-params></div>
              </section>
              <section class="control-section">
                <h4 class="control-heading">实时读数</h4>
                <div class="readout-grid" data-readouts></div>
              </section>
              <section class="control-section">
                <div class="callout is-teal"><strong>观察：</strong>两图进给都向右。顺铣时切削处刀齿向右，切厚由最大降到零，垂直分力压紧工件；逆铣时刀齿向左，切厚由零增到最大，垂直分力有抬起工件的趋势。</div>
                <p class="control-foot">“瞬时切厚”取当前正在切削的各刀齿中最大的 h；没有刀齿在切削弧内时为 0（断续切削）。</p>
              </section>
            </div>
          </aside>
        </div>
        <div class="milling-notes">
          <article class="milling-note is-climb">
            <header><span class="milling-chip">顺铣</span><strong>切厚由最大到零，压紧工件</strong></header>
            <dl>
              <div><dt>表面质量</dt><dd>刀齿从待加工表面切入，切出时切厚趋近于零，对已加工表面的挤压小，已加工表面较光洁，精加工常用。</dd></div>
              <div><dt>受力与进给</dt><dd>切向力的垂直分力向下，把工件压向工作台；纵向分力与进给方向相同，有拉动工作台向前的趋势。</dd></div>
              <div><dt>适用场合</dt><dd>宜加工无硬皮的工件（有硬皮时刀齿易崩刃）；机床进给机构需有消除间隙的装置（如滚珠丝杠），以免工作台窜动。</dd></div>
            </dl>
          </article>
          <article class="milling-note is-up">
            <header><span class="milling-chip">逆铣</span><strong>切厚由零到最大，有抬起趋势</strong></header>
            <dl>
              <div><dt>表面质量</dt><dd>刀齿从已加工表面切入，切厚由零逐渐增大；切入时在已加工表面上滑行、挤压，形成冷硬层，表面质量较差。</dd></div>
              <div><dt>受力与进给</dt><dd>垂直分力向上，有把工件抬起的趋势，夹紧要可靠；纵向分力与进给方向相反，使工作台顶紧丝杠，工作较平稳。</dd></div>
              <div><dt>适用场合</dt><dd>对机床进给机构的间隙不敏感，适用于加工有硬皮的毛坯、粗加工，或工件夹紧可靠的场合。</dd></div>
            </dl>
          </article>
          <p class="milling-foot">注：图中为圆周铣削的简化示意，切削厚度采用 h ≈ f<sub>z</sub>·sin φ 近似（未计刀齿跳动、刀具磨损、机床刚度等实际因素）；动画中的刀具转速与工件滚动仅为演示，切削厚度读数只由 f<sub>z</sub>、z、D、a<sub>p</sub> 决定。</p>
        </div>`;
      mount.appendChild(root);

      const toolsEl = root.querySelector("[data-tools]");
      const stageEl = root.querySelector("[data-stage]");
      const paramsHost = root.querySelector("[data-params]");
      const readoutHost = root.querySelector("[data-readouts]");

      const c = Lab.mountCanvas(stageEl, { label: "顺铣与逆铣对比：铣刀旋转、工件进给、切削厚度与受力方向" });
      const ctx = c.ctx;

      let dirty = true;
      function invalidate() {
        dirty = true;
      }

      /* ─────────────────────────── 控件 ─────────────────────────── */

      const playback = Lab.ui.playback(toolsEl, { playing: true, speed: 0.5, speeds: [0.25, 0.5, 1, 2] });
      const fzSlider = Lab.ui.slider(paramsHost, {
        label: "每齿进给量 f_z",
        min: 0.05,
        max: 0.3,
        step: 0.01,
        value: state.fz,
        unit: "mm/z",
        decimals: 2,
        onInput(v) {
          state.fz = v;
          invalidate();
        },
      });
      const zSlider = Lab.ui.slider(paramsHost, {
        label: "铣刀齿数 z",
        min: 4,
        max: 10,
        step: 1,
        value: state.z,
        unit: "齿",
        decimals: 0,
        onInput(v) {
          state.z = v;
          invalidate();
        },
      });
      const diaSlider = Lab.ui.slider(paramsHost, {
        label: "铣刀直径 D",
        min: 60,
        max: 100,
        step: 5,
        value: state.dia,
        unit: "mm",
        decimals: 0,
        onInput(v) {
          state.dia = v;
          invalidate();
        },
      });
      const apSlider = Lab.ui.slider(paramsHost, {
        label: "背吃刀量 a_p",
        min: 4,
        max: 10,
        step: 1,
        value: state.ap,
        unit: "mm",
        decimals: 0,
        onInput(v) {
          state.ap = v;
          invalidate();
        },
      });

      const rPhi = Lab.ui.readout(readoutHost, { label: "接触角 φ_max", unit: "°" });
      const rH = Lab.ui.readout(readoutHost, { label: "每齿最大切厚 h_max", unit: "mm" });
      const rClimb = Lab.ui.readout(readoutHost, { label: "顺铣 瞬时切厚", unit: "mm" });
      const rUp = Lab.ui.readout(readoutHost, { label: "逆铣 瞬时切厚", unit: "mm" });

      const resetBtn = Lab.ui.button(toolsEl, {
        label: "复位",
        className: "btn--ghost btn--sm",
        title: "恢复默认参数",
        onClick() {
          state.fz = DEFAULTS.fz;
          state.z = DEFAULTS.z;
          state.dia = DEFAULTS.dia;
          state.ap = DEFAULTS.ap;
          animT = 0;
          fzSlider.set(state.fz, false);
          zSlider.set(state.z, false);
          diaSlider.set(state.dia, false);
          apSlider.set(state.ap, false);
          invalidate();
          draw();
        },
      });
      resetBtn.setAttribute("aria-label", "恢复默认参数");

      /* ─────────────────────────── 布局 ─────────────────────────── */

      function panelLayouts(w, h) {
        const gap = Math.max(8, Math.min(14, h * 0.018));
        const panelH = (h - gap * 3) / 2;
        const res = [];
        for (let i = 0; i < 2; i++) {
          const panel = { x: 8, y: gap + i * (panelH + gap), w: w - 16, h: panelH };
          const wide = panel.w >= 480 && panelH >= 230;
          if (wide) {
            const mechW = Math.round(panel.w * 0.56);
            res.push({
              panel,
              wide,
              mech: { x: panel.x + 10, y: panel.y + 32, w: mechW - 16, h: panel.h - 40 },
              info: { x: panel.x + mechW + 6, y: panel.y + 32, w: panel.w - mechW - 16, h: panel.h - 40 },
            });
          } else {
            const mechH = Math.min(230, Math.max(140, panel.h * 0.4));
            res.push({
              panel,
              wide,
              mech: { x: panel.x + 8, y: panel.y + 32, w: panel.w - 16, h: mechH - 6 },
              info: { x: panel.x + 12, y: panel.y + 32 + mechH, w: panel.w - 24, h: panel.h - mechH - 38 },
            });
          }
        }
        return res;
      }

      /* ─────────────────────────── 瞬时状态 ─────────────────────────── */

      function geomNow() {
        const R = state.dia / 2;
        const phiMax = Math.acos(U.clamp(1 - state.ap / R, -1, 1));
        return { R, phiMax, hMax: state.fz * Math.sin(phiMax) };
      }

      /** 当前位于切削弧内的刀齿（画布角度 a：底部为 90°，向切入侧增大） */
      function teethNow(proc, g) {
        const step = (Math.PI * 2) / state.z;
        const out = [];
        for (let k = 0; k < state.z; k++) {
          const a = U.mod(k * step + animT * Math.PI * 2 * proc.dirAng, Math.PI * 2);
          const rel = U.mod(a - Math.PI / 2, Math.PI * 2);
          if (rel <= g.phiMax + 1e-9) {
            out.push({
              angle: a,
              phi: rel,
              prog: proc.key === "climb" ? g.phiMax - rel : rel, // 切入 → 切出的进度
              h: state.fz * Math.sin(rel),
            });
          }
        }
        return out;
      }

      /* ─────────────────────────── 面板标题 ─────────────────────────── */

      function drawPanelHeader(proc, p) {
        const x = p.x + 14;
        const y = p.y + 17;
        ctx.save();
        ctx.font = "700 12px " + FONT;
        const bw = ctx.measureText(proc.name).width + 20;
        D.roundRect(ctx, x, y - 11, bw, 22, 7);
        ctx.fillStyle = U.rgba(proc.color, 0.16);
        ctx.fill();
        ctx.strokeStyle = U.rgba(proc.color, 0.45);
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.restore();
        D.label(ctx, proc.name, x + bw / 2, y, {
          align: "center",
          color: proc.color,
          font: "700 12px " + FONT,
          padX: 0,
          padY: 0,
        });
        const subText = p.w >= 520 ? proc.sub : proc.shortSub;
        const subX = x + bw + 9;
        D.label(ctx, subText, subX, y, {
          align: "left",
          color: "rgba(244,236,217,0.7)",
          font: "500 10.5px " + FONT,
          padX: 0,
          padY: 0,
        });
        ctx.save();
        ctx.font = "500 10.5px " + FONT;
        const sw = ctx.measureText(subText).width;
        const rightText = p.w >= 520 ? proc.thick : proc.shortThick;
        ctx.font = "600 10.5px " + FONT;
        const rw = ctx.measureText(rightText).width;
        ctx.restore();
        if (subX + sw + 14 + rw <= p.x + p.w - 10) {
          D.label(ctx, rightText, p.x + p.w - 14, y, {
            align: "right",
            color: proc.color,
            font: "600 10.5px " + FONT,
            padX: 0,
            padY: 0,
          });
        }
      }

      /* ─────────────────────────── 机构区 ─────────────────────────── */

      function drawMechanism(proc, m, g, teeth) {
        const R_px = Math.min(m.h * 0.26, m.w * 0.155);
        // 画布刚挂载 / 尺寸尚未稳定时面板高度可能极小，此时直接跳过本面板，等 resize 后再重绘
        if (!(R_px >= 12) || m.w < 120 || m.h < 80) return;
        const cx = m.x + m.w * 0.47;
        const cy = m.y + m.h * 0.4;
        const cosT = Math.cos(g.phiMax);
        const sinT = Math.sin(g.phiMax);
        const yFin = cy + R_px;
        const yTop = cy + R_px * cosT;
        const entryX = cx - R_px * sinT;
        const toothH = U.clamp(R_px * 0.14, 6.5, 11);
        const bodyR = Math.max(R_px * 0.5, R_px - toothH);
        const wx0 = m.x + 6;
        const wx1 = m.x + m.w - 6;
        const thick = Math.max(26, m.h * 0.18);
        const yBot = yFin + thick;
        const scroll = animT * 20 * state.fz * state.z; // 进给纹理的滚动（示意）

        // 工件剩余材料：左侧待加工表面 → 沿切削弧 → 右侧已加工表面
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(wx0, yBot);
        ctx.lineTo(wx0, yTop);
        ctx.lineTo(entryX, yTop);
        const arcN = 22;
        for (let i = 1; i <= arcN; i++) {
          const phi = g.phiMax * (1 - i / arcN);
          ctx.lineTo(cx - R_px * Math.sin(phi), cy + R_px * Math.cos(phi));
        }
        ctx.lineTo(wx1, yFin);
        ctx.lineTo(wx1, yBot);
        ctx.closePath();
        const wg = ctx.createLinearGradient(0, yTop, 0, yBot);
        wg.addColorStop(0, "#35595a");
        wg.addColorStop(0.5, "#28494a");
        wg.addColorStop(1, "#193233");
        ctx.fillStyle = wg;
        ctx.fill();
        ctx.strokeStyle = "rgba(244,236,217,0.22)";
        ctx.lineWidth = 1.2;
        ctx.lineJoin = "round";
        ctx.stroke();
        ctx.restore();

        // 工件内滚动的进给方向箭头
        const spacing = 32;
        const scrollOff = U.mod(scroll, spacing);
        ctx.save();
        ctx.strokeStyle = "rgba(255,209,102,0.36)";
        ctx.lineWidth = 1.5;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        const chevY = yBot - 9;
        for (let x = wx0 - spacing + scrollOff; x < wx1; x += spacing) {
          const px = x + 4;
          if (px - 4 < wx0 + 3 || px + 4 > wx1 - 3) continue;
          ctx.beginPath();
          ctx.moveTo(px - 3.5, chevY - 3.5);
          ctx.lineTo(px + 2.5, chevY);
          ctx.lineTo(px - 3.5, chevY + 3.5);
          ctx.stroke();
        }
        ctx.restore();

        // 已加工表面
        ctx.save();
        ctx.strokeStyle = proc.cold ? "rgba(255,154,181,0.9)" : "#8be5c9";
        ctx.lineWidth = 2;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(cx + 1, yFin);
        ctx.lineTo(wx1, yFin);
        ctx.stroke();
        ctx.restore();

        // 逆铣：已加工表面下方的冷硬层
        const bh = 6;
        if (proc.cold) {
          const bx0 = cx + 4;
          const bx1 = wx1 - 3;
          ctx.save();
          ctx.fillStyle = "rgba(255,154,181,0.18)";
          ctx.fillRect(bx0, yFin + 1, bx1 - bx0, bh);
          ctx.beginPath();
          ctx.rect(bx0, yFin + 1, bx1 - bx0, bh);
          ctx.clip();
          ctx.strokeStyle = "rgba(255,154,181,0.45)";
          ctx.lineWidth = 1;
          for (let x = bx0 - bh; x < bx1 + bh; x += 6) {
            ctx.beginPath();
            ctx.moveTo(x, yFin + 1 + bh + 1);
            ctx.lineTo(x + bh + 1, yFin);
            ctx.stroke();
          }
          ctx.restore();
        }

        // 表面文字（写在材料内部，避开刀盘）
        D.label(ctx, "待加工表面", wx0 + 4, yTop - 8, {
          align: "left",
          color: "rgba(244,236,217,0.58)",
          font: "500 10px " + FONT,
          padX: 0,
          padY: 0,
        });
        D.label(ctx, proc.surface, wx1 - 6, proc.cold ? yFin + bh + 12 : yFin + 13, {
          align: "right",
          color: proc.cold ? "#ffb1c4" : "#9be9d1",
          font: "500 10px " + FONT,
          padX: 0,
          padY: 0,
        });

        // 进给方向（两图都向右）
        const feedY = yTop - 27;
        D.arrow(ctx, wx0 + 4, feedY, wx0 + 50, feedY, { color: COLORS.feed, width: 2.4, head: 8 });
        D.label(ctx, m.w < 330 ? "进给" : "进给 v_f", wx0 + 56, feedY, {
          align: "left",
          color: COLORS.feed,
          font: "600 10px " + FONT,
          padX: 0,
          padY: 0,
        });

        // 背吃刀量 a_p
        const dimX = entryX - 16;
        const midY = (yTop + yFin) / 2;
        ctx.save();
        ctx.strokeStyle = "rgba(242,184,75,0.8)";
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(dimX - 4, yTop);
        ctx.lineTo(dimX + 4, yTop);
        ctx.moveTo(dimX - 4, yFin);
        ctx.lineTo(dimX + 4, yFin);
        ctx.stroke();
        ctx.restore();
        if (yFin - yTop > 7) {
          D.arrow(ctx, dimX, midY, dimX, yTop, { color: "#f2b84b", width: 1.2, head: 4.5 });
          D.arrow(ctx, dimX, midY, dimX, yFin, { color: "#f2b84b", width: 1.2, head: 4.5 });
        }
        D.label(ctx, "a_p = " + state.ap + " mm", dimX - 6, midY, {
          align: "right",
          color: "#f2b84b",
          font: "500 9.5px " + FONT,
          padX: 0,
          padY: 0,
        });

        // 刀盘
        const innerR = Math.max(0, bodyR * 0.1);
        const outerR = Math.max(innerR, bodyR);
        const cg = ctx.createRadialGradient(cx - bodyR * 0.35, cy - bodyR * 0.4, innerR, cx, cy, outerR);
        cg.addColorStop(0, "#e3ece8");
        cg.addColorStop(0.5, "#a9bdb6");
        cg.addColorStop(1, "#63786f");
        D.circle(ctx, cx, cy, bodyR, { fill: cg, color: "rgba(244,236,217,0.55)", width: 1.6 });

        // 刀齿
        const step = (Math.PI * 2) / state.z;
        const half = step * 0.33;
        const tips = [];
        for (let k = 0; k < state.z; k++) {
          const a = U.mod(k * step + animT * Math.PI * 2 * proc.dirAng, Math.PI * 2);
          const rel = U.mod(a - Math.PI / 2, Math.PI * 2);
          const isActive = rel <= g.phiMax + 1e-9;
          const tipA = a + proc.dirAng * half * 0.3;
          const p1 = [cx + (bodyR - 1) * Math.cos(a - half), cy + (bodyR - 1) * Math.sin(a - half)];
          const p2 = [cx + R_px * Math.cos(tipA), cy + R_px * Math.sin(tipA)];
          const p3 = [cx + (bodyR - 1) * Math.cos(a + half), cy + (bodyR - 1) * Math.sin(a + half)];
          D.polyline(ctx, [p1, p2, p3], {
            close: true,
            fill: isActive ? "#ffd166" : "#dbe6e1",
            color: isActive ? "#ffb18e" : "rgba(18,36,31,0.55)",
            width: 1.1,
          });
          if (isActive) tips.push({ angle: a, rel });
        }

        // 正在切削的刀齿上的切向力 F_t（沿刀齿运动方向，大小随切厚变化）
        const hMaxSin = Math.max(1e-6, Math.sin(g.phiMax));
        tips.forEach((t) => {
          const dir = [-proc.dirAng * Math.sin(t.angle), proc.dirAng * Math.cos(t.angle)];
          const tx = cx + R_px * Math.cos(t.angle);
          const ty = cy + R_px * Math.sin(t.angle);
          const len = 15 + 24 * (Math.sin(t.rel) / hMaxSin);
          D.arrow(ctx, tx, ty, tx + dir[0] * len, ty + dir[1] * len, { color: COLORS.ft, width: 2.2, head: 8 });
        });

        // 轮毂、齿数与转向
        D.circle(ctx, cx, cy, Math.max(4, bodyR * 0.16), { fill: "#31453f", color: "rgba(244,236,217,0.62)", width: 1.4 });
        D.circle(ctx, cx, cy, Math.max(1.4, bodyR * 0.045), { fill: "#f4ecd9", stroke: false });
        D.label(ctx, "z = " + state.z, cx, cy + bodyR * 0.52, {
          color: "rgba(20,38,33,0.72)",
          font: "700 10px " + FONT,
          padX: 0,
          padY: 0,
        });
        const rr = R_px + 15;
        const aMid = -Math.PI / 2;
        const sweep = 0.8;
        ctx.save();
        ctx.strokeStyle = proc.color;
        ctx.lineWidth = 1.6;
        ctx.lineCap = "round";
        ctx.beginPath();
        if (proc.dirAng === -1) ctx.arc(cx, cy, rr, aMid + sweep, aMid - sweep, true);
        else ctx.arc(cx, cy, rr, aMid - sweep, aMid + sweep, false);
        ctx.stroke();
        ctx.restore();
        const aEnd = aMid + proc.dirAng * sweep;
        D.arrow(
          ctx,
          cx + rr * Math.cos(aEnd - proc.dirAng * 0.12),
          cy + rr * Math.sin(aEnd - proc.dirAng * 0.12),
          cx + rr * Math.cos(aEnd),
          cy + rr * Math.sin(aEnd),
          { color: proc.color, width: 1.6, head: 7 },
        );
        D.label(ctx, "n", cx, cy - rr - 8, { color: proc.color, font: "700 11px " + FONT, padX: 0, padY: 0 });
      }

      /* ─────────────────────────── 切削厚度图 ─────────────────────────── */

      function drawThicknessChart(proc, box, g, teeth) {
        D.box(ctx, box.x, box.y, box.w, box.h, {
          radius: 10,
          fill: "rgba(244,236,217,0.026)",
          stroke: "rgba(244,236,217,0.065)",
          width: 1,
        });
        const x0 = box.x + 34;
        const x1 = box.x + box.w - 12;
        if (x1 - x0 < 50) return;
        const titleY = box.y + 14;
        D.label(ctx, "切厚 h = f_z·sin φ", box.x + 11, titleY, {
          align: "left",
          color: "rgba(244,236,217,0.74)",
          font: "600 10.5px " + FONT,
          padX: 0,
          padY: 0,
        });
        const hLabel = box.w < 235 ? "h_max " + U.fmt(g.hMax, 3) : "h_max = " + U.fmt(g.hMax, 3) + " mm";
        D.label(ctx, hLabel, box.x + box.w - 11, titleY, {
          align: "right",
          color: proc.color,
          font: "600 10.5px " + FONT,
          padX: 0,
          padY: 0,
        });
        const plotTop = box.y + 40;
        const plotBot = box.y + box.h - 24;
        if (plotBot - plotTop < 16) return;
        const X = (p) => x0 + (p / g.phiMax) * (x1 - x0);
        const Yv = (h) => plotBot - (h / Math.max(1e-9, g.hMax)) * (plotBot - plotTop);

        D.dashed(ctx, x0, plotBot, x1, plotBot, { color: "rgba(244,236,217,0.3)", width: 1, dash: [3, 3] });
        D.dashed(ctx, x0, plotTop, x1, plotTop, { color: "rgba(244,236,217,0.07)", width: 1, dash: [] });
        D.label(ctx, fmtTick(g.hMax), x0 - 6, plotTop, {
          align: "right",
          color: "rgba(244,236,217,0.5)",
          font: "500 9.5px " + FONT,
          padX: 0,
          padY: 0,
        });
        D.label(ctx, "0", x0 - 6, plotBot, {
          align: "right",
          color: "rgba(244,236,217,0.45)",
          font: "500 9.5px " + FONT,
          padX: 0,
          padY: 0,
        });

        // h(φ) 曲线：横轴为刀齿从切入到切出的进度
        const N = 90;
        const pts = [];
        for (let i = 0; i <= N; i++) {
          const p = (i / N) * g.phiMax;
          const phi = proc.key === "climb" ? g.phiMax - p : p;
          pts.push([X(p), Yv(state.fz * Math.sin(phi))]);
        }
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(pts[0][0], plotBot);
        pts.forEach((pt) => ctx.lineTo(pt[0], pt[1]));
        ctx.lineTo(pts[pts.length - 1][0], plotBot);
        ctx.closePath();
        ctx.fillStyle = U.rgba(proc.color, 0.14);
        ctx.fill();
        ctx.restore();
        D.polyline(ctx, pts, { color: proc.color, width: 2.2 });

        // 正在切削的刀齿在曲线上的位置
        teeth.forEach((t) => {
          const x = X(t.prog);
          const y = Yv(t.h);
          D.circle(ctx, x, y, 6, { fill: U.rgba(proc.color, 0.25), stroke: false });
          D.circle(ctx, x, y, 3.2, { fill: "#fff8ec", color: proc.color, width: 1.6 });
        });

        // 切入 / 切出 对应的表面（窄卡片用紧凑写法，避免两段文字相撞）
        const compact = box.w < 235;
        const inText = compact ? "切入·" + proc.inSurface.replace("表面", "面") : "切入：" + proc.inSurface;
        const outText = compact ? "切出·" + proc.outSurface.replace("表面", "面") : "切出：" + proc.outSurface;
        D.label(ctx, inText, x0, plotBot + 14, {
          align: "left",
          color: "rgba(244,236,217,0.58)",
          font: "500 9.5px " + FONT,
          padX: 0,
          padY: 0,
        });
        D.label(ctx, outText, x1, plotBot + 14, {
          align: "right",
          color: "rgba(244,236,217,0.58)",
          font: "500 9.5px " + FONT,
          padX: 0,
          padY: 0,
        });
      }

      /* ─────────────────────────── 受力示意 ─────────────────────────── */

      /**
       * 力的分解示意：切向力 F_t 为合力，F_h、F_v 是它的水平、垂直分力。
       * 顺铣：F_t 向右下方（F_h 与进给同向，F_v 向下）；逆铣：F_t 向左上方（F_h 与进给反向，F_v 向上）。
       */
      function drawForceDiagram(proc, d) {
        const armH = U.clamp(d.w * 0.44, 26, 42);
        const armV = U.clamp(d.h * 0.36, 24, 40);
        const climb = proc.key === "climb";
        const topOff = (d.h - armV) / 2 - 3;
        // 顺铣：原点在左上；逆铣：原点在右下
        const ox = climb ? d.x + 8 : d.x + 8 + armH;
        const oy = climb ? d.y + topOff : d.y + topOff + armV;
        const sx = climb ? 1 : -1; // 水平分力方向
        const sy = climb ? 1 : -1; // 垂直分力方向
        const H = [ox + sx * armH, oy];
        const V = [ox, oy + sy * armV];
        const T = [ox + sx * armH, oy + sy * armV];
        D.dashed(ctx, H[0], H[1], T[0], T[1], { color: "rgba(244,236,217,0.26)", width: 1, dash: [3, 3] });
        D.dashed(ctx, V[0], V[1], T[0], T[1], { color: "rgba(244,236,217,0.26)", width: 1, dash: [3, 3] });
        D.arrow(ctx, ox, oy, H[0], H[1], { color: COLORS.fh, width: 1.8, head: 7 });
        D.arrow(ctx, ox, oy, V[0], V[1], { color: COLORS.fv, width: 1.8, head: 7 });
        D.arrow(ctx, ox, oy, T[0], T[1], { color: COLORS.ft, width: 2.3, head: 8 });
        // 标注
        D.label(ctx, "F_h", (ox + H[0]) / 2, climb ? oy - 10 : oy + 10, {
          color: COLORS.fh,
          font: "700 10px " + FONT,
          padX: 0,
          padY: 0,
        });
        D.label(ctx, "F_v", climb ? ox + 11 : ox + 11, (oy + V[1]) / 2, {
          color: COLORS.fv,
          font: "700 10px " + FONT,
          padX: 0,
          padY: 0,
        });
        D.label(ctx, "F_t", (ox + T[0]) / 2 + (climb ? 10 : -4), (oy + T[1]) / 2 + (climb ? -8 : 12), {
          align: "center",
          color: COLORS.ft,
          font: "700 10px " + FONT,
          padX: 0,
          padY: 0,
        });
      }

      function drawForceCard(proc, box) {
        D.box(ctx, box.x, box.y, box.w, box.h, {
          radius: 10,
          fill: "rgba(244,236,217,0.02)",
          stroke: "rgba(244,236,217,0.06)",
          width: 1,
        });
        const withDiagram = box.w >= 246 && box.h >= 96;
        let tx = box.x + 10;
        if (withDiagram) {
          const dw = Math.min(104, box.w * 0.38);
          drawForceDiagram(proc, { x: box.x + 8, y: box.y + 8, w: dw, h: box.h - 16 });
          tx = box.x + 8 + dw + 8;
        }
        const lines = [
          { text: "F_t 沿刀齿运动方向", color: COLORS.ft },
          { text: "F_v " + proc.fv, color: COLORS.fv },
          { text: "F_h " + proc.fh, color: COLORS.fh },
        ];
        const showHead = box.h >= 108;
        const lineH = 16;
        const total = lines.length * lineH + (showHead ? 16 : 0);
        let ty = box.y + (box.h - total) / 2 + 8;
        if (showHead) {
          D.label(ctx, "受力方向", tx, ty, {
            align: "left",
            color: "rgba(244,236,217,0.45)",
            font: "600 9.5px " + FONT,
            padX: 0,
            padY: 0,
          });
          ty += 16;
        }
        lines.forEach((ln) => {
          D.circle(ctx, tx + 4, ty, 3.2, { fill: ln.color, stroke: false });
          D.label(ctx, ln.text, tx + 13, ty, {
            align: "left",
            color: "rgba(244,236,217,0.82)",
            font: "500 10px " + FONT,
            padX: 0,
            padY: 0,
          });
          ty += lineH;
        });
      }

      /* ─────────────────────────── 面板组装 ─────────────────────────── */

      function drawPanel(proc, L, g, teeth) {
        const p = L.panel;
        D.box(ctx, p.x, p.y, p.w, p.h, {
          radius: 14,
          fill: "rgba(244,236,217,0.022)",
          stroke: "rgba(244,236,217,0.07)",
          width: 1,
        });
        drawPanelHeader(proc, p);
        drawMechanism(proc, L.mech, g, teeth);
        drawInfo(proc, L.info, g, teeth);
      }

      function drawInfo(proc, info, g, teeth) {
        let chartH = U.clamp(info.h * 0.54, 82, 168);
        chartH = Math.min(chartH, Math.max(64, info.h - 56));
        const forceH = Math.max(40, info.h - chartH - 6);
        drawThicknessChart(proc, { x: info.x, y: info.y, w: info.w, h: chartH }, g, teeth);
        drawForceCard(proc, { x: info.x, y: info.y + chartH + 6, w: info.w, h: forceH });
      }

      /* ─────────────────────────── 绘制入口 ─────────────────────────── */

      function draw() {
        if (!c.w || !c.h || c.w < 240 || c.h < 260) return;
        const g = geomNow();
        c.begin();
        const layouts = panelLayouts(c.w, c.h);
        const inst = { climb: 0, up: 0 };
        PROCESSES.forEach((proc, i) => {
          const teeth = teethNow(proc, g);
          teeth.forEach((t) => {
            inst[proc.key] = Math.max(inst[proc.key], t.h);
          });
          drawPanel(proc, layouts[i], g, teeth);
        });
        rPhi.set(U.fmt(U.deg(g.phiMax), 1), "blue");
        rH.set(U.fmt(g.hMax, 3), "warn");
        rClimb.set(U.fmt(inst.climb, 3), "good");
        rUp.set(U.fmt(inst.up, 3), "accent");
      }

      c.onResize = () => {
        draw();
      };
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
        if (playback.state.playing && dt > 0) {
          animT += dt * playback.state.speed;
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
