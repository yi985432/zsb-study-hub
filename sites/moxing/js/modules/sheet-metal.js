/*!
 * 落料、冲孔与拉深
 * 冲裁三阶段（弹性变形 → 塑性变形 → 断裂分离）、落料/冲孔对比、拉深（压边圈、起皱/拉裂）与弯曲回弹。
 */
(function () {
  "use strict";

  const util = Lab.util;
  const draw = Lab.draw;

  const DW = 880;
  const DH = 560;
  const NW = 360;
  const NH = 470;

  const C = {
    sheet: "#a9bbb4",
    sheetTop: "#cddbd5",
    product: "#5dd6b0",
    productTop: "#9ff0d8",
    scrap: "#d98b72",
    scrapTop: "#f0b29d",
    punch: "#7ea6ff",
    die: "#5f7d8c",
    amber: "#f2b84b",
    red: "#ff6b5e",
    cream: "#f4ecd9",
    muted: "#93a49c",
    crack: "#fff1c9",
  };

  const FONT = '600 10.5px "Segoe UI", "Microsoft YaHei", "PingFang SC", sans-serif';
  const FONT_B = '700 11px "Segoe UI", "Microsoft YaHei", "PingFang SC", sans-serif';
  const FONT_S = '600 10px "Segoe UI", "Microsoft YaHei", "PingFang SC", sans-serif';
  const FONT_T = '700 12.5px "Segoe UI", "Microsoft YaHei", "PingFang SC", sans-serif';

  function clamp(v, a, b) {
    return Math.max(a, Math.min(b, v));
  }
  function smooth(t) {
    t = clamp(t, 0, 1);
    return t * t * (3 - 2 * t);
  }
  function easeInOut(t) {
    t = clamp(t, 0, 1);
    return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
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

  function arrow(ctx, x1, y1, x2, y2, color, width, head, alpha) {
    const ang = Math.atan2(y2 - y1, x2 - x1);
    ctx.save();
    ctx.globalAlpha = alpha == null ? 1 : alpha;
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2 - Math.cos(ang) * head * 0.6, y2 - Math.sin(ang) * head * 0.6);
    ctx.stroke();
    ctx.restore();
    arrowHead(ctx, x2, y2, ang, head, color, alpha);
  }

  function metalGrad(ctx, y0, y1, a, b, c) {
    const g = ctx.createLinearGradient(0, y0, 0, y1);
    g.addColorStop(0, a);
    g.addColorStop(0.5, b);
    g.addColorStop(1, c);
    return g;
  }

  function hatch(ctx, x, y, w, h, color, step, alpha) {
    ctx.save();
    draw.roundRect(ctx, x, y, w, h, 3);
    ctx.clip();
    ctx.globalAlpha = alpha == null ? 0.4 : alpha;
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.2;
    for (let k = x - h; k < x + w + h; k += step) {
      ctx.beginPath();
      ctx.moveTo(k, y + h);
      ctx.lineTo(k + h, y);
      ctx.stroke();
    }
    ctx.restore();
  }

  function sceneMeta(w, h) {
    const narrow = w < 600;
    const dw = narrow ? NW : DW;
    const dh = narrow ? NH : DH;
    const s = Math.min(w / dw, h / dh);
    return { narrow, dw, dh, s, ox: (w - dw * s) / 2, oy: (h - dh * s) / 2 };
  }

  /* ── 冲裁几何 ── */
  function blankGeom(narrow, zPx) {
    if (narrow) {
      return {
        narrow: true,
        cx: 180,
        punchHalf: 58,
        dieHalf: 58 + zPx,
        sheetTop: 200,
        sheetBottom: 230,
        tPx: 30,
        sheetMid: 215,
        sheetX1: 28,
        sheetX2: 332,
        dieTop: 230,
        dieBottom: 322,
        shoeTop: 322,
        shoeBottom: 338,
        shoeX1: 24,
        shoeX2: 336,
        punchLen: 130,
        punchStartBottom: 166,
        barY: NH - 26,
        slugRest: 279,
        punchMaxBottom: 247,
      };
    }
    return {
      narrow: false,
      cx: 440,
      punchHalf: 75,
      dieHalf: 75 + zPx,
      sheetTop: 286,
      sheetBottom: 332,
      tPx: 46,
      sheetMid: 309,
      sheetX1: 120,
      sheetX2: 760,
      dieTop: 332,
      dieBottom: 452,
      shoeTop: 452,
      shoeBottom: 472,
      shoeX1: 118,
      shoeX2: 762,
      punchLen: 200,
      punchStartBottom: 236,
      barY: 528,
      slugRest: 400,
      punchMaxBottom: 358,
    };
  }

  /* ── 拉深几何 ── */
  function drawGeom(narrow) {
    if (narrow) {
      return {
        narrow: true,
        cx: 180,
        blankHalf: 120,
        dieHalf: 78,
        punchHalf: 60,
        ts: 13,
        yFm: 228.5,
        dieTop: 235,
        dieBottom: 372,
        shoeTop: 372,
        shoeBottom: 388,
        xOuter: 22,
        xOuter2: 338,
        binderOuter: 92,
        binderTop: 186,
        binderBottom: 219,
        dMax: 44,
        punchLen: 150,
        barY: NH - 26,
      };
    }
    return {
      narrow: false,
      cx: 440,
      blankHalf: 210,
      dieHalf: 140,
      punchHalf: 108,
      ts: 18,
      yFm: 286,
      dieTop: 295,
      dieBottom: 470,
      shoeTop: 470,
      shoeBottom: 490,
      xOuter: 118,
      xOuter2: 762,
      binderOuter: 150,
      binderTop: 254,
      binderBottom: 276,
      dMax: 78,
      punchLen: 200,
      barY: 528,
    };
  }

  /* ── 弯曲几何 ── */
  function bendGeom(narrow) {
    if (narrow) {
      return {
        narrow: true,
        cx: 180,
        S: 78,
        ts: 14,
        yS: 238,
        ySm: 231,
        halfLen: 140,
        dieOuter: 52,
        dieBottom: 368,
        yTop: 30,
        barY: NH - 26,
      };
    }
    return {
      narrow: false,
      cx: 440,
      S: 150,
      ts: 18,
      yS: 310,
      ySm: 301,
      halfLen: 250,
      dieOuter: 150,
      dieBottom: 516,
      yTop: 38,
      barY: 528,
    };
  }

  /* ── 模型注册 ── */
  Lab.register({
    id: "sheet-metal",
    chapter: 9,
    priority: 20,
    title: "落料、冲孔与拉深",
    subtitle: "看冲裁三阶段怎样让板料分离，对比落料与冲孔的成品/废料，再观察拉深的压边、起皱与拉裂，以及弯曲卸载后的回弹。",
    type: "过程动画",
    stars: 5,
    page: "教材第 306–308 页",
    tags: ["冲裁三阶段", "落料与冲孔", "拉深与压边", "起皱/拉裂", "弯曲回弹"],

    render(mount, Lab) {
      let alive = true;
      let raf = 0;
      let lastTs = 0;
      let t = 0; // 当前工序的循环时间
      let mode = "blank"; // blank | pierce | draw | bend
      let clearance = 0.12;
      let binder = 55;
      let bendAngle = 90;
      let ratio = 2.5;
      let lastCapKey = "";

      const CYCLES = { blank: 6.8, pierce: 6.8, draw: 7.2, bend: 6.4 };

      mount.innerHTML = `
        <div class="workbench wb-sheetmetal">
          <section class="stage-panel">
            <div class="stage-topbar">
              <div class="stage-heading">
                <div class="stage-title">板料冲压 · 工序实时剖面</div>
                <div class="stage-subtitle">切换工序、拖动间隙或压边力，看凸模下行时板料怎样分离或成形</div>
              </div>
              <div class="stage-tools" data-tools></div>
            </div>
            <div class="canvas-wrap is-tall" data-stage>
              <span class="stage-tag"><i></i>实时冲压</span>
            </div>
            <div class="stage-caption" data-caption></div>
          </section>
          <aside class="control-panel">
            <div class="panel-heading"><strong>控制台</strong><span>SHEET METAL</span></div>
            <div class="control-scroll">
              <section class="control-section">
                <h4 class="control-heading">工序选择</h4>
                <div data-mode></div>
                <p class="panel-note" style="margin-top:9px">落料与冲孔统称冲裁；拉深把平板毛坯变成开口空心件（壁厚基本不变）；弯曲卸载后会产生回弹。</p>
              </section>
              <section class="control-section">
                <h4 class="control-heading">工艺参数</h4>
                <div data-w-clear></div>
                <div data-w-binder></div>
                <div data-w-angle></div>
                <div data-w-ratio></div>
                <p class="panel-note" data-param-note style="margin-top:8px"></p>
              </section>
              <section class="control-section">
                <h4 class="control-heading">实时读数</h4>
                <div class="readout-grid" data-ro-blank></div>
                <div class="readout-grid" data-ro-draw></div>
                <div class="readout-grid" data-ro-bend></div>
                <div class="legend is-inline" data-legend></div>
              </section>
              <section class="control-section">
                <div class="callout" data-note></div>
              </section>
            </div>
          </aside>
          <section class="sm-strip" aria-label="工序要点">
            <div class="sm-step"><span>01</span><strong>弹性变形</strong><p>凸模压下，板料弹性弯曲与轻微压入，尚未屈服；卸载可恢复。</p></div>
            <div class="sm-step"><span>02</span><strong>塑性变形</strong><p>刃口处材料屈服、剪切滑移，间隙处材料被拉入凹模，形成光亮剪切面。</p></div>
            <div class="sm-step"><span>03</span><strong>断裂分离</strong><p>裂纹从凸、凹模刃口同时产生并向中间扩展；间隙合适时上下裂纹对正、相遇，板料分离。</p></div>
            <div class="sm-step is-accent"><span>工艺关键</span><strong>间隙 · 压边 · 回弹</strong><p>冲裁间隙要合适；拉深压边力太小会起皱、太大会拉裂；弯曲要考虑回弹补偿。</p></div>
          </section>
        </div>`;

      const toolsEl = mount.querySelector("[data-tools]");
      const stageEl = mount.querySelector("[data-stage]");
      const captionEl = mount.querySelector("[data-caption]");
      const modeWrap = mount.querySelector("[data-mode]");
      const wClearWrap = mount.querySelector("[data-w-clear]");
      const wBinderWrap = mount.querySelector("[data-w-binder]");
      const wAngleWrap = mount.querySelector("[data-w-angle]");
      const wRatioWrap = mount.querySelector("[data-w-ratio]");
      const paramNote = mount.querySelector("[data-param-note]");
      const noteEl = mount.querySelector("[data-note]");
      const roBlankWrap = mount.querySelector("[data-ro-blank]");
      const roDrawWrap = mount.querySelector("[data-ro-draw]");
      const roBendWrap = mount.querySelector("[data-ro-bend]");
      const legendWrap = mount.querySelector("[data-legend]");

      const playback = Lab.ui.playback(toolsEl, {
        playing: true,
        speed: 1,
        speeds: [0.25, 0.5, 1, 2],
      });
      Lab.ui.button(toolsEl, {
        label: "重播",
        className: "btn--ghost btn--sm",
        title: "从头播放当前工序",
        onClick() {
          t = 0;
          renderAll();
        },
      });

      const modeSeg = Lab.ui.segmented(modeWrap, {
        options: [
          ["落料", "blank"],
          ["冲孔", "pierce"],
          ["拉深", "draw"],
          ["回弹", "bend"],
        ],
        value: mode,
        onChange(v) {
          mode = v;
          t = 0;
          applyModeVisibility();
          renderAll();
        },
      });

      const clearSlider = Lab.ui.slider(wClearWrap, {
        label: "凸凹模间隙 z（单边）",
        min: 0.04,
        max: 0.24,
        step: 0.01,
        value: clearance,
        unit: "mm",
        decimals: 2,
        onInput(v) {
          clearance = v;
          t = 0;
          renderAll();
        },
      });
      const binderSlider = Lab.ui.slider(wBinderWrap, {
        label: "压边力",
        min: 0,
        max: 100,
        step: 5,
        value: binder,
        unit: "%",
        decimals: 0,
        onInput(v) {
          binder = v;
          t = 0;
          renderAll();
        },
      });
      const angleSlider = Lab.ui.slider(wAngleWrap, {
        label: "模具内角 α（β = 180°−α）",
        min: 80,
        max: 120,
        step: 5,
        value: bendAngle,
        unit: "°",
        decimals: 0,
        onInput(v) {
          bendAngle = v;
          t = 0;
          renderAll();
        },
      });
      const ratioSlider = Lab.ui.slider(wRatioWrap, {
        label: "相对弯曲半径 r/t",
        min: 1,
        max: 6,
        step: 0.5,
        value: ratio,
        unit: "",
        decimals: 1,
        onInput(v) {
          ratio = v;
          t = 0;
          renderAll();
        },
      });

      const ro = {
        blankStage: Lab.ui.readout(roBlankWrap, { label: "当前阶段" }),
        blankGap: Lab.ui.readout(roBlankWrap, { label: "凸凹模间隙 z", unit: "mm" }),
        blankEval: Lab.ui.readout(roBlankWrap, { label: "间隙评价" }),
        blankSheet: Lab.ui.readout(roBlankWrap, { label: "板料厚度 t", unit: "mm" }),
        blankGood: Lab.ui.readout(roBlankWrap, { label: "工件（成品）" }),
        blankScrap: Lab.ui.readout(roBlankWrap, { label: "废料" }),
        drawStage: Lab.ui.readout(roDrawWrap, { label: "当前阶段" }),
        drawBinder: Lab.ui.readout(roDrawWrap, { label: "压边力", unit: "%" }),
        drawDepth: Lab.ui.readout(roDrawWrap, { label: "拉深深度 h", unit: "mm" }),
        drawM: Lab.ui.readout(roDrawWrap, { label: "拉深系数 m = d/D" }),
        drawJudge: Lab.ui.readout(roDrawWrap, { label: "成形判定" }),
        bendStage: Lab.ui.readout(roBendWrap, { label: "当前阶段" }),
        bendAlpha: Lab.ui.readout(roBendWrap, { label: "模具内角 α", unit: "°" }),
        bendBeta: Lab.ui.readout(roBendWrap, { label: "弯曲角 β = 180°−α", unit: "°" }),
        bendRatio: Lab.ui.readout(roBendWrap, { label: "相对弯曲半径 r/t" }),
        bendSpring: Lab.ui.readout(roBendWrap, { label: "回弹角 Δα", unit: "°" }),
        bendAfter: Lab.ui.readout(roBendWrap, { label: "卸载后内角", unit: "°" }),
      };

      Lab.ui.legend(
        legendWrap,
        [
          { label: "工件（成品）", color: C.product },
          { label: "废料", color: C.scrap },
          { label: "板料", color: C.sheet },
          { label: "凸模 / 凹模", color: C.punch },
        ],
        { inline: true },
      );

      const c = Lab.mountCanvas(stageEl, {
        label: "板料冲压剖面：凸模、凹模、板料、压边圈；可选落料、冲孔、拉深与弯曲回弹工序。",
      });

      /* ── 工具：把设计坐标标注画到实际像素 ── */
      function makeLabelCollector() {
        return { labels: [], leaders: [] };
      }
      function addLabel(L, text, x, y, opts) {
        L.labels.push(Object.assign({ text, x, y }, opts || {}));
      }
      function addLeader(L, x1, y1, x2, y2, opts) {
        L.leaders.push(Object.assign({ x1, y1, x2, y2 }, opts || {}));
      }
      function flushLabels(ctx, meta, L) {
        L.leaders.forEach((l) => {
          strokeLine(
            ctx,
            [
              [meta.ox + l.x1 * meta.s, meta.oy + l.y1 * meta.s],
              [meta.ox + l.x2 * meta.s, meta.oy + l.y2 * meta.s],
            ],
            l.color || "rgba(244,236,217,0.35)",
            1,
            l.alpha == null ? 0.9 : l.alpha,
          );
        });
        L.labels.forEach((l) => {
          ctx.save();
          ctx.globalAlpha = l.alpha == null ? 1 : l.alpha;
          draw.label(ctx, l.text, meta.ox + l.x * meta.s, meta.oy + l.y * meta.s, {
            color: l.color || "rgba(244,236,217,0.9)",
            bg: l.bg === null ? null : l.bg || "rgba(7,17,13,0.78)",
            border: l.border || null,
            font: l.font || FONT_S,
            align: l.align || "center",
            padX: l.padX == null ? 5 : l.padX,
            padY: l.padY == null ? 2.5 : l.padY,
          });
          ctx.restore();
        });
      }

      /* ── 通用：底部进度条 ── */
      function drawProgress(ctx, meta, frac, barY, labelLeft, labelRight) {
        const x0 = meta.narrow ? 24 : 64;
        const w = meta.narrow ? 312 : 752;
        const h = meta.narrow ? 4.5 : 5.5;
        ctx.save();
        draw.roundRect(ctx, x0, barY, w, h, h / 2);
        ctx.fillStyle = "rgba(244,236,217,0.11)";
        ctx.fill();
        if (frac > 0.002) {
          draw.roundRect(ctx, x0, barY, Math.max(h, w * clamp(frac, 0, 1)), h, h / 2);
          const g = ctx.createLinearGradient(x0, 0, x0 + w, 0);
          g.addColorStop(0, "#5dd6b0");
          g.addColorStop(0.55, "#f2b84b");
          g.addColorStop(1, "#ff7a45");
          ctx.fillStyle = g;
          ctx.fill();
        }
        ctx.restore();
      }

      /* ══════════════════ 冲裁（落料 / 冲孔） ══════════════════ */
      function blankFrame(tt, narrow) {
        // 返回：punchBottom, sep(0..1 裂纹扩展), separated, slugTop, stageKey, stageName
        const T = { appr: 0.6, elasticEnd: 1.7, plasticEnd: 3.4, fractureEnd: 4.4, sepFrac: 0.8 };
        const gb = blankGeom(!!narrow, 1);
        const top = gb.sheetTop;
        const tPx = gb.tPx;
        const bt = tt;
        let punchBottom;
        let sep = 0;
        let separated = false;
        let stageKey = "approach";
        if (bt < T.appr) {
          punchBottom = gb.punchStartBottom + (top - gb.punchStartBottom) * smooth(bt / T.appr);
          stageKey = "approach";
        } else if (bt < T.elasticEnd) {
          punchBottom = top + 0.15 * tPx * smooth((bt - T.appr) / (T.elasticEnd - T.appr));
          stageKey = "elastic";
        } else if (bt < T.plasticEnd) {
          punchBottom = top + 0.15 * tPx + 0.5 * tPx * smooth((bt - T.elasticEnd) / (T.plasticEnd - T.elasticEnd));
          stageKey = "plastic";
        } else if (bt < T.fractureEnd) {
          punchBottom = top + 0.65 * tPx + (gb.punchMaxBottom - (top + 0.65 * tPx)) * easeInOut((bt - T.plasticEnd) / (T.fractureEnd - T.plasticEnd));
          sep = clamp((bt - T.plasticEnd) / (T.fractureEnd - T.plasticEnd), 0, 1);
          stageKey = bt >= T.plasticEnd + (T.fractureEnd - T.plasticEnd) * T.sepFrac ? "done" : "fracture";
          separated = sep >= T.sepFrac;
        } else {
          punchBottom = gb.punchMaxBottom;
          sep = 1;
          separated = true;
          stageKey = "done";
        }
        return { punchBottom, sep, separated, stageKey, T };
      }

      function drawBlank(ctx, meta, L, tt, isPierce) {
        const z = clearance;
        const zPx = (meta.narrow ? 3 : 5) + ((z - 0.04) / 0.2) * (meta.narrow ? 8 : 11);
        const gb = blankGeom(meta.narrow, zPx);
        const fr = blankFrame(tt, meta.narrow);
        const cx = gb.cx;
        const ph = gb.punchHalf;
        const dh = gb.dieHalf;
        const tPx = gb.tPx;
        const top = gb.sheetTop;
        const bot = gb.sheetBottom;
        const dPunch = Math.max(0, fr.punchBottom - top);
        const gapSmall = clamp((0.1 - z) / 0.06, 0, 1);
        const gapLarge = clamp((z - 0.2) / 0.04, 0, 1);
        const gapBad = Math.max(gapSmall, gapLarge);

        // 颜色：分离后成品与废料区分
        const sepT = fr.T.plasticEnd + (fr.T.fractureEnd - fr.T.plasticEnd) * fr.T.sepFrac;
        const colorMix = clamp((tt - sepT) / 0.25, 0, 1);
        const productColor = util.mix(C.sheet, C.product, colorMix);
        const productTop = util.mix(C.sheetTop, C.productTop, colorMix);
        const scrapColor = util.mix(C.sheet, C.scrap, colorMix);
        const scrapTop = util.mix(C.sheetTop, C.scrapTop, colorMix);
        const flangeRole = isPierce ? "product" : "scrap";
        const slugRole = isPierce ? "scrap" : "product";
        const flangeColor = flangeRole === "product" ? productColor : scrapColor;
        const flangeTop = flangeRole === "product" ? productTop : scrapTop;
        const slugColor = slugRole === "product" ? productColor : scrapColor;
        const slugTopColor = slugRole === "product" ? productTop : scrapTop;

        // 模架导轨
        strokeLine(ctx, [[cx - 270, 20], [cx - 270, 510]], "rgba(244,236,217,0.08)", 2, 1, [6, 8]);
        strokeLine(ctx, [[cx + 270, 20], [cx + 270, 510]], "rgba(244,236,217,0.08)", 2, 1, [6, 8]);

        // 凹模（左右两块 + 下模座）
        draw.roundRect(ctx, gb.shoeX1, gb.shoeTop, gb.shoeX2 - gb.shoeX1, gb.shoeBottom - gb.shoeTop, 5);
        ctx.fillStyle = "#22323a";
        ctx.fill();
        ctx.strokeStyle = "rgba(159,180,201,0.4)";
        ctx.lineWidth = 1.4;
        ctx.stroke();
        const blockStyle = (x0, x1) => {
          draw.roundRect(ctx, x0, gb.dieTop, x1 - x0, gb.dieBottom - gb.dieTop, 4);
          ctx.fillStyle = metalGrad(ctx, gb.dieTop, gb.dieBottom, "#3e5765", "#2f4551", "#22333d");
          ctx.fill();
          ctx.strokeStyle = "rgba(170,196,214,0.75)";
          ctx.lineWidth = 1.6;
          ctx.stroke();
        };
        blockStyle(gb.shoeX1 + 22, cx - dh);
        blockStyle(cx + dh, gb.shoeX2 - 22);
        hatch(ctx, gb.shoeX1 + 22, gb.dieTop, cx - dh - gb.shoeX1 - 22, gb.dieBottom - gb.dieTop, "#cfe2ee", 22, 0.14);
        hatch(ctx, cx + dh, gb.dieTop, gb.shoeX2 - 22 - cx - dh, gb.dieBottom - gb.dieTop, "#cfe2ee", 22, 0.14);

        // 板料（连续体）／分离后的法兰与落下部分
        const defl = (x) => {
          const ad = Math.abs(x - cx);
          if (ad <= ph) return dPunch;
          if (ad >= dh) return 0;
          const k = (dh - ad) / Math.max(0.001, dh - ph);
          return dPunch * smooth(k);
        };
        if (!fr.separated) {
          ctx.save();
          ctx.beginPath();
          ctx.moveTo(gb.sheetX1, top + defl(gb.sheetX1));
          for (let x = gb.sheetX1 + 4; x <= gb.sheetX2; x += 4) ctx.lineTo(x, top + defl(x));
          ctx.lineTo(gb.sheetX2, bot + defl(gb.sheetX2));
          for (let x = gb.sheetX2 - 4; x >= gb.sheetX1; x -= 4) ctx.lineTo(x, bot + defl(x));
          ctx.closePath();
          const sg = ctx.createLinearGradient(0, top, 0, bot + dPunch);
          sg.addColorStop(0, colorMix > 0.5 ? flangeTop : C.sheetTop);
          sg.addColorStop(0.5, util.mix(C.sheet, flangeRole === "product" ? C.product : C.scrap, colorMix * 0.6));
          sg.addColorStop(1, C.sheet);
          ctx.fillStyle = sg;
          ctx.fill();
          ctx.strokeStyle = "rgba(244,236,217,0.4)";
          ctx.lineWidth = 1.2;
          ctx.stroke();
          ctx.restore();
        } else {
          // 法兰（带孔条料）
          [gb.sheetX1, cx + dh].forEach((x0, i) => {
            const x1 = i === 0 ? cx - dh : gb.sheetX2;
            const g = ctx.createLinearGradient(0, top, 0, bot);
            g.addColorStop(0, flangeTop);
            g.addColorStop(0.5, flangeColor);
            g.addColorStop(1, util.shade(flangeColor, 0.8));
            ctx.fillStyle = g;
            ctx.fillRect(x0, top, x1 - x0, tPx);
            ctx.strokeStyle = "rgba(244,236,217,0.38)";
            ctx.lineWidth = 1.2;
            ctx.strokeRect(x0, top, x1 - x0, tPx);
          });
          // 落下的小块：随凸模下行，然后自由落下
          let slugTop;
          if (tt < fr.T.fractureEnd) slugTop = fr.punchBottom;
          else {
            const u = clamp((tt - fr.T.fractureEnd) / 1.15, 0, 1);
            slugTop = gb.punchMaxBottom + (gb.slugRest - gb.punchMaxBottom) * (1 - Math.pow(1 - u, 2));
          }
          const sg = ctx.createLinearGradient(0, slugTop, 0, slugTop + tPx);
          sg.addColorStop(0, slugTopColor);
          sg.addColorStop(0.5, slugColor);
          sg.addColorStop(1, util.shade(slugColor, 0.8));
          ctx.fillStyle = sg;
          ctx.fillRect(cx - ph, slugTop, ph * 2, tPx);
          ctx.strokeStyle = "rgba(244,236,217,0.4)";
          ctx.lineWidth = 1.2;
          ctx.strokeRect(cx - ph, slugTop, ph * 2, tPx);
        }

        // 塑性剪切区高亮（间隙附近）
        if (fr.stageKey === "plastic" || fr.stageKey === "fracture" || (fr.stageKey === "done" && !fr.separated)) {
          const k = clamp((dPunch - 5) / 18, 0, 1) * (1 - colorMix);
          if (k > 0.02) {
            [-1, 1].forEach((sgn) => {
              const x1 = cx + sgn * ph;
              const x2 = cx + sgn * dh;
              const top1 = top + dPunch;
              const bot1 = bot + dPunch;
              ctx.save();
              ctx.globalAlpha = 0.3 + 0.35 * k;
              const g = ctx.createLinearGradient(x1, 0, x2, 0);
              g.addColorStop(0, "rgba(255,209,102,0.95)");
              g.addColorStop(1, "rgba(255,122,69,0.35)");
              ctx.fillStyle = g;
              ctx.beginPath();
              ctx.moveTo(x1, top1);
              ctx.lineTo(x2, top);
              ctx.lineTo(x2, bot);
              ctx.lineTo(x1, bot1);
              ctx.closePath();
              ctx.fill();
              ctx.restore();
            });
          }
        }

        // 裂纹
        if (fr.stageKey === "fracture") {
          const sep = fr.sep;
          const topYp = top + dPunch;
          const drawCrack = (sgn, dirFromTop) => {
            const xa = cx + sgn * ph;
            const xb = cx + sgn * dh;
            const pts = [];
            for (let i = 0; i <= 8; i++) {
              const u = i / 8;
              const base = util.lerp(xa, xb, u);
              const jag = Math.sin(u * Math.PI * 5) * (1.4 + gapBad * 2.2) * (u > 0.06 && u < 0.94 ? 1 : 0);
              pts.push([base + sgn * jag, util.lerp(topYp, bot, u)]);
            }
            // 上裂纹：从凸模刃口向下；下裂纹：从凹模刃口向上
            const reach = clamp(sep * 0.62, 0.02, 0.62);
            ctx.save();
            ctx.strokeStyle = C.crack;
            ctx.lineWidth = 1.9;
            ctx.lineJoin = "round";
            ctx.shadowColor = "rgba(255,209,102,0.9)";
            ctx.shadowBlur = 6;
            if (dirFromTop) {
              ctx.beginPath();
              for (let i = 0; i <= 8; i++) {
                const u = (i / 8) * reach;
                const x = util.lerp(xa, xb, u) + sgn * Math.sin(u * Math.PI * 5) * (1.4 + gapBad * 2.2);
                const y = util.lerp(topYp, bot, u);
                if (i === 0) ctx.moveTo(x, y);
                else ctx.lineTo(x, y);
              }
              ctx.stroke();
            } else {
              ctx.beginPath();
              for (let i = 0; i <= 8; i++) {
                const u = 1 - (i / 8) * reach;
                const x = util.lerp(xa, xb, u) + sgn * Math.sin(u * Math.PI * 5) * (1.4 + gapBad * 2.2);
                const y = util.lerp(topYp, bot, u);
                if (i === 0) ctx.moveTo(x, y);
                else ctx.lineTo(x, y);
              }
              ctx.stroke();
            }
            ctx.restore();
          };
          [-1, 1].forEach((sgn) => {
            drawCrack(sgn, true);
            drawCrack(sgn, false);
          });
        }

        // 毛刺（间隙偏小或偏大时明显）
        if (fr.separated && gapBad > 0.08) {
          const bh = 2.2 + gapBad * 5.5;
          const xL = cx - dh;
          const xR = cx + dh;
          const drawBurr = (x, dir) => {
            ctx.save();
            ctx.fillStyle = "rgba(255,190,120,0.95)";
            ctx.beginPath();
            ctx.moveTo(x, bot);
            ctx.lineTo(x + dir * bh, bot + bh * 1.15);
            ctx.lineTo(x + dir * 0.8, bot);
            ctx.closePath();
            ctx.fill();
            ctx.restore();
          };
          drawBurr(xL, 1);
          drawBurr(xR, -1);
          drawBurr(cx - ph, -1);
          drawBurr(cx + ph, 1);
        }

        // 凸模 + 固定板
        const pTop = fr.punchBottom - gb.punchLen;
        ctx.save();
        draw.roundRect(ctx, cx - ph - 34, pTop - 32, (ph + 34) * 2, 34, 6);
        ctx.fillStyle = metalGrad(ctx, pTop - 32, pTop + 2, "#4f6272", "#3d4f5c", "#2f3e48");
        ctx.fill();
        ctx.strokeStyle = "rgba(180,205,225,0.6)";
        ctx.lineWidth = 1.5;
        ctx.stroke();
        draw.roundRect(ctx, cx - ph, pTop, ph * 2, gb.punchLen + 2, 5);
        const pg = ctx.createLinearGradient(cx - ph, 0, cx + ph, 0);
        pg.addColorStop(0, "#5c7c98");
        pg.addColorStop(0.28, "#a9c4dc");
        pg.addColorStop(0.55, "#cfe1f0");
        pg.addColorStop(0.8, "#8eafc9");
        pg.addColorStop(1, "#5a7994");
        ctx.fillStyle = pg;
        ctx.fill();
        ctx.strokeStyle = "rgba(226,240,252,0.85)";
        ctx.lineWidth = 1.6;
        ctx.stroke();
        ctx.restore();

        // 间隙标注（引到右上空白处）
        const dimY = top - (meta.narrow ? 30 : 34);
        strokeLine(ctx, [[cx + ph, top - 4], [cx + ph, dimY - 6]], "rgba(242,184,75,0.7)", 1, 0.9);
        strokeLine(ctx, [[cx + dh, top - 4], [cx + dh, dimY - 6]], "rgba(242,184,75,0.7)", 1, 0.9);
        arrow(ctx, cx + ph + (meta.narrow ? 18 : 16), dimY, cx + ph, dimY, C.amber, 1.6, 5, 0.95);
        arrow(ctx, cx + dh + 2, dimY, cx + dh, dimY, C.amber, 1.6, 5, 0.95);
        strokeLine(ctx, [[cx + ph, dimY], [cx + dh, dimY]], C.amber, 1.4, 0.9);

        drawProgress(ctx, meta, clamp(tt / CYCLES[mode], 0, 1), gb.barY, "", "");

        // ── 标注 ──
        addLabel(L, "凸模", cx - ph - 14, pTop + 44, { align: "right", color: "#cfe0f3", font: FONT_S });
        addLeader(L, cx - ph - 10, pTop + 44, cx - ph - 2, pTop + 46);
        addLabel(L, "凹模", cx - dh - (meta.narrow ? 14 : 70), (gb.dieTop + gb.dieBottom) / 2, {
          align: "center",
          color: "#bfd4e5",
          font: FONT_S,
        });
        addLabel(L, "z = " + z.toFixed(2) + " mm", cx + dh + (meta.narrow ? 8 : 12), dimY - 2, {
          align: "left",
          color: "#ffd48a",
          font: FONT_S,
        });
        // 板料 / 工件 / 废料
        const flangeLabelX = gb.sheetX1 + (meta.narrow ? 4 : 22);
        const flangeLabelY = top - 22;
        if (!fr.separated) {
          addLabel(L, "板料", flangeLabelX, flangeLabelY, { align: "left", color: "#e2ece7", font: FONT_S });
        } else {
          addLabel(L, flangeRole === "product" ? "工件（带孔条料）" : "废料（带孔条料）", flangeLabelX, flangeLabelY, {
            align: "left",
            color: flangeRole === "product" ? "#9ff0d8" : "#f0b29d",
            font: FONT_S,
            alpha: colorMix,
          });
          const sy = meta.narrow ? 372 : 500;
          addLabel(L, slugRole === "product" ? "工件：落下的板料" : "废料：冲下的小块", cx, sy, {
            align: "center",
            color: slugRole === "product" ? "#9ff0d8" : "#f0b29d",
            font: FONT_S,
            alpha: colorMix,
          });
        }
        if (fr.stageKey === "done" && tt > 4.6) {
          const gapTxt = gapSmall > 0.2 ? "间隙偏小 · 二次剪切/毛刺" : gapLarge > 0.2 ? "间隙偏大 · 拉裂/毛刺大" : "间隙合适 · 上下裂纹对正";
          addLabel(L, gapTxt, cx, gb.barY - 12, { align: "center", color: gapBad > 0.2 ? "#ffbf88" : "#9fe6c8", font: FONT_S });
        }
      }

      /* ══════════════════ 拉深 ══════════════════ */
      function drawCupPath(ctx, gd, D) {
        const cx = gd.cx;
        const ts = gd.ts;
        const yFm = gd.yFm;
        const wallX = gd.punchHalf + ts / 2;
        const yBm = yFm + D;
        const xEdge = gd.blankHalf - D * 0.7;
        const r1 = Math.min(14, D * 0.5);
        const r2 = Math.min(12, D * 0.5);
        ctx.beginPath();
        ctx.moveTo(cx - xEdge, yFm);
        ctx.lineTo(cx - wallX - r1, yFm);
        ctx.quadraticCurveTo(cx - wallX, yFm, cx - wallX, yFm + r1);
        ctx.lineTo(cx - wallX, yBm - r2);
        ctx.quadraticCurveTo(cx - wallX, yBm, cx - wallX + r2, yBm);
        ctx.lineTo(cx + wallX - r2, yBm);
        ctx.quadraticCurveTo(cx + wallX, yBm, cx + wallX, yBm - r2);
        ctx.lineTo(cx + wallX, yFm + r1);
        ctx.quadraticCurveTo(cx + wallX, yFm, cx + wallX + r1, yFm);
        ctx.lineTo(cx + xEdge, yFm);
      }

      function drawDraw(ctx, meta, L, tt) {
        const gd = drawGeom(meta.narrow);
        const cx = gd.cx;
        const ts = gd.ts;
        const dMax = gd.dMax;
        const yFm = gd.yFm;
        const wallX = gd.punchHalf + ts / 2;
        // 时序
        const T = { appr: 0.7, drawEnd: 5.0, holdEnd: 5.6, cycle: 7.2 };
        let D = 0;
        let punchLift = 0;
        let phase = "approach";
        if (tt < T.appr) {
          punchLift = 30 * (1 - smooth(tt / T.appr));
          phase = "approach";
        } else if (tt < T.drawEnd) {
          D = dMax * easeInOut((tt - T.appr) / (T.drawEnd - T.appr));
          phase = "draw";
        } else if (tt < T.holdEnd) {
          D = dMax;
          phase = "hold";
        } else {
          D = dMax;
          phase = "done";
          punchLift = 12 * smooth(clamp((tt - T.holdEnd) / 0.4, 0, 1));
        }
        const wrinkleSev = clamp((34 - binder) / 34, 0, 1);
        const tearSev = clamp((binder - 70) / 30, 0, 1);
        const yBm = yFm + D;
        const xEdge = gd.blankHalf - D * 0.7;
        const drawingNow = phase === "draw";
        const Dfrac = D / dMax;

        // 模架导轨
        strokeLine(ctx, [[cx - 280, 20], [cx - 280, 520]], "rgba(244,236,217,0.08)", 2, 1, [6, 8]);
        strokeLine(ctx, [[cx + 280, 20], [cx + 280, 520]], "rgba(244,236,217,0.08)", 2, 1, [6, 8]);

        // 凹模（左右两块 + 模座）
        draw.roundRect(ctx, gd.xOuter, gd.shoeTop, gd.xOuter2 - gd.xOuter, gd.shoeBottom - gd.shoeTop, 5);
        ctx.fillStyle = "#22323a";
        ctx.fill();
        ctx.strokeStyle = "rgba(159,180,201,0.4)";
        ctx.lineWidth = 1.4;
        ctx.stroke();
        const dieBlock = (x0, x1) => {
          draw.roundRect(ctx, x0, gd.dieTop, x1 - x0, gd.dieBottom - gd.dieTop, 6);
          ctx.fillStyle = metalGrad(ctx, gd.dieTop, gd.dieBottom, "#3e5765", "#2f4551", "#22333d");
          ctx.fill();
          ctx.strokeStyle = "rgba(170,196,214,0.75)";
          ctx.lineWidth = 1.6;
          ctx.stroke();
        };
        dieBlock(gd.xOuter + 20, cx - gd.dieHalf);
        dieBlock(cx + gd.dieHalf, gd.xOuter2 - 20);
        hatch(ctx, gd.xOuter + 20, gd.dieTop, cx - gd.dieHalf - gd.xOuter - 20, gd.dieBottom - gd.dieTop, "#cfe2ee", 24, 0.12);
        hatch(ctx, cx + gd.dieHalf, gd.dieTop, gd.xOuter2 - 20 - cx - gd.dieHalf, gd.dieBottom - gd.dieTop, "#cfe2ee", 24, 0.12);

        // 压边圈（固定在法兰上方）
        const binderTop = gd.narrow ? yFm - ts / 2 - 1 - 22 : gd.binderTop;
        const binderBot = gd.narrow ? yFm - ts / 2 - 1 : gd.binderBottom;
        const bindX0L = cx - gd.binderOuter;
        const bindX1L = cx - (gd.punchHalf + ts + 4);
        [0, 1].forEach((i) => {
          const x0 = i === 0 ? bindX0L : cx + (gd.punchHalf + ts + 4);
          const x1 = i === 0 ? bindX1L : cx + gd.binderOuter;
          draw.roundRect(ctx, x0, binderTop, x1 - x0, binderBot - binderTop, 5);
          ctx.fillStyle = metalGrad(ctx, binderTop, binderBot, "#4d6470", "#3b4f5a", "#2e3f48");
          ctx.fill();
          ctx.strokeStyle = "rgba(186,207,224,0.7)";
          ctx.lineWidth = 1.6;
          ctx.stroke();
          hatch(ctx, x0, binderTop, x1 - x0, binderBot - binderTop, "#cfe2ee", 18, 0.13);
        });
        // 压边力箭头（压在压边圈上）
        [-1, 1].forEach((sgn) => {
          const bx = cx + sgn * ((gd.punchHalf + ts + 4 + gd.binderOuter) / 2);
          const len = binder > 2 ? 24 + (binder / 100) * 22 : 0;
          if (len > 0) {
            arrow(ctx, bx, binderTop - len - 6, bx, binderTop - 6, C.amber, 2.2, 6, 0.85);
          }
        });

        // 板料 / 杯形件（粗线沿中面）
        const sheetColor = util.mix(C.sheet, C.product, clamp((tt - 4.9) / 0.6, 0, 1) * 0.45);
        ctx.save();
        ctx.lineCap = "butt";
        ctx.lineJoin = "round";
        drawCupPath(ctx, gd, D);
        ctx.strokeStyle = "rgba(5,14,11,0.85)";
        ctx.lineWidth = ts + 2.6;
        ctx.stroke();
        drawCupPath(ctx, gd, D);
        ctx.strokeStyle = sheetColor;
        ctx.lineWidth = ts;
        ctx.stroke();
        drawCupPath(ctx, gd, D);
        ctx.strokeStyle = "rgba(244,236,217,0.26)";
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.restore();

        // 板料流动箭头（法兰上的材料向凹模口流动）
        if (drawingNow && D > 3) {
          const a = clamp(D / (dMax * 0.35), 0, 1) * clamp((dMax - D) / (dMax * 0.2) + 0.25, 0, 1);
          [-1, 1].forEach((sgn) => {
            const from = cx + sgn * (xEdge - 4);
            const to = cx + sgn * (gd.dieHalf - 6);
            ctx.save();
            ctx.globalAlpha = 0.85 * a;
            ctx.strokeStyle = "#8c5a22";
            ctx.lineWidth = 2.4;
            ctx.lineCap = "round";
            ctx.setLineDash([6, 7]);
            ctx.lineDashOffset = sgn * (tt * 34);
            ctx.beginPath();
            ctx.moveTo(from, yFm);
            ctx.lineTo(to, yFm);
            ctx.stroke();
            ctx.restore();
            arrowHead(ctx, to, yFm, sgn > 0 ? Math.PI : 0, 6.5, "#8c5a22", 0.9 * a);
          });
        }

        // 起皱（压边力过小）
        if (wrinkleSev > 0.05 && Dfrac > 0.26) {
          const amp = (3 + 6.2 * wrinkleSev) * clamp((Dfrac - 0.26) / 0.3, 0, 1);
          [-1, 1].forEach((sgn) => {
            // 只画在压边圈外侧露出的法兰上（法兰边缘尚未缩到压边圈下方时）
            const rA = gd.binderOuter + 3;
            const rB = xEdge - 3;
            if (rB < rA + 5) return;
            const xa = cx + sgn * rA;
            const xb = cx + sgn * rB;
            ctx.save();
            ctx.strokeStyle = "#ffcf7a";
            ctx.lineWidth = 2.2;
            ctx.lineCap = "round";
            ctx.shadowColor = "rgba(255,180,80,0.55)";
            ctx.shadowBlur = 5;
            const y0 = yFm - ts / 2 - 2;
            ctx.beginPath();
            let first = true;
            for (let x = Math.min(xa, xb); x <= Math.max(xa, xb); x += 3) {
              const u = (x - Math.min(xa, xb)) / Math.max(1, Math.abs(xb - xa));
              const y = y0 - Math.sin(u * Math.PI * (gd.narrow ? 3 : 4)) * amp * Math.sin(u * Math.PI);
              if (first) {
                ctx.moveTo(x, y);
                first = false;
              } else ctx.lineTo(x, y);
            }
            ctx.stroke();
            ctx.restore();
          });
        }

        // 拉裂（压边力过大）
        let tearShown = false;
        if (tearSev > 0.05 && Dfrac > 0.52) {
          const grow = clamp((Dfrac - 0.52) / 0.22, 0, 1);
          tearShown = true;
          [-1, 1].forEach((sgn) => {
            const x = cx + sgn * wallX;
            const yA = yBm - 4;
            const yB = yA - 34 * grow - 6;
            ctx.save();
            ctx.strokeStyle = C.red;
            ctx.lineWidth = 3;
            ctx.lineJoin = "round";
            ctx.shadowColor = "rgba(255,98,98,0.8)";
            ctx.shadowBlur = 7;
            ctx.beginPath();
            for (let i = 0; i <= 6; i++) {
              const u = i / 6;
              const yy = util.lerp(yA, yB, u);
              const xx = x + Math.sin(u * Math.PI * 4 + sgn) * (2.2 + 2 * tearSev);
              if (i === 0) ctx.moveTo(xx, yy);
              else ctx.lineTo(xx, yy);
            }
            ctx.stroke();
            ctx.restore();
          });
        }

        // 凸模 + 固定板
        const pBottom = yFm - ts / 2 + D - punchLift;
        const pTop = pBottom - gd.punchLen;
        ctx.save();
        draw.roundRect(ctx, cx - gd.punchHalf - 30, pTop - 30, (gd.punchHalf + 30) * 2, 32, 6);
        ctx.fillStyle = metalGrad(ctx, pTop - 30, pTop + 2, "#4f6272", "#3d4f5c", "#2f3e48");
        ctx.fill();
        ctx.strokeStyle = "rgba(180,205,225,0.6)";
        ctx.lineWidth = 1.5;
        ctx.stroke();
        draw.roundRect(ctx, cx - gd.punchHalf, pTop, gd.punchHalf * 2, gd.punchLen + 2, 6);
        const pg = ctx.createLinearGradient(cx - gd.punchHalf, 0, cx + gd.punchHalf, 0);
        pg.addColorStop(0, "#5c7c98");
        pg.addColorStop(0.28, "#a9c4dc");
        pg.addColorStop(0.55, "#cfe1f0");
        pg.addColorStop(0.8, "#8eafc9");
        pg.addColorStop(1, "#5a7994");
        ctx.fillStyle = pg;
        ctx.fill();
        ctx.strokeStyle = "rgba(226,240,252,0.85)";
        ctx.lineWidth = 1.6;
        ctx.stroke();
        ctx.restore();

        drawProgress(ctx, meta, clamp(tt / T.cycle, 0, 1), gd.barY, "", "");

        // ── 标注 ──
        addLabel(L, "凸模", cx - gd.punchHalf - (meta.narrow ? 8 : 14), pTop + 40, { align: "right", color: "#cfe0f3", font: FONT_S });
        addLeader(L, cx - gd.punchHalf - (meta.narrow ? 6 : 10), pTop + 40, cx - gd.punchHalf - 2, pTop + 48);
        const bindCxL = cx - (gd.punchHalf + ts + 4 + gd.binderOuter) / 2;
        const bindCxR = cx + (gd.punchHalf + ts + 4 + gd.binderOuter) / 2;
        addLabel(L, "压边圈", bindCxR, binderTop - 14, { align: "center", color: "#dfe9ef", font: FONT_S });
        addLabel(L, "凹模", cx - gd.dieHalf - (meta.narrow ? 18 : 64), (gd.dieTop + gd.dieBottom) / 2, { align: "center", color: "#bfd4e5", font: FONT_S });
        addLabel(L, "板料", cx - gd.dieHalf - (meta.narrow ? 30 : 42), yFm + ts / 2 + 22, {
          align: "center",
          color: "#e2ece7",
          font: FONT_S,
        });
        addLeader(L, cx - gd.dieHalf - (meta.narrow ? 24 : 32), yFm + ts / 2 + 10, cx - gd.dieHalf - 16, yFm + ts / 2 + 2);
        if (Dfrac > 0.45) {
          addLabel(L, "杯形件", cx, yBm + ts / 2 + (meta.narrow ? 18 : 22), { align: "center", color: "#9ff0d8", font: FONT_S, alpha: clamp((Dfrac - 0.45) / 0.25, 0, 1) });
        }
        if (wrinkleSev > 0.05 && Dfrac > 0.26) {
          if (meta.narrow) addLabel(L, "法兰起皱", cx - gd.binderOuter - 6, binderTop - 12, { align: "right", color: "#ffcf7a", font: FONT_S });
          else addLabel(L, "法兰起皱", cx - gd.blankHalf - 10, yFm - ts / 2 - 24, { align: "right", color: "#ffcf7a", font: FONT_S });
        }
        if (tearShown) {
          addLabel(L, "杯壁拉裂", cx + wallX + (meta.narrow ? 44 : 70), yBm - 30, { align: "left", color: "#ff9a8a", font: FONT_S });
        }
        if (binder > 0) {
          addLabel(L, "F压 = " + binder + "%", bindCxL, binderTop - (meta.narrow ? 28 : 32), { align: "center", color: "rgba(255,208,143,0.8)", font: FONT_S, bg: null });
        }
      }

      /* ══════════════════ 弯曲回弹 ══════════════════ */
      function bendFrame(tt) {
        const T = { appr: 0.6, bendEnd: 2.6, holdEnd: 3.1, unloadEnd: 4.3, cycle: 6.4 };
        // α 是模具内角；板料被弯转的角度（弯曲角）β = 180° − α。
        // 下面只是本演示的示意标定，不是普遍规律：Δα 随弯曲角 β、相对半径 r/t 增大；
        // 实际回弹须按材料（σs、E）、模具间隙、校正程度等条件由试验或工艺资料校准。
        const betaDeg = 180 - bendAngle;
        const alphaRad = util.rad(bendAngle);
        const phiF = (Math.PI - alphaRad) / 2;
        const dAlphaActual = (0.8 + 0.7 * ratio) * (betaDeg / 90);
        const dAlphaVis = dAlphaActual * 2; // 画面放大 2 倍显示
        const phiUn = Math.max(0.02, phiF - util.rad(dAlphaVis) / 2);
        let phi = 0;
        let stage = "approach";
        let lift = 0;
        if (tt < T.appr) {
          phi = 0;
          stage = "approach";
          lift = 70 * (1 - smooth(tt / T.appr));
        } else if (tt < T.bendEnd) {
          phi = phiF * easeInOut((tt - T.appr) / (T.bendEnd - T.appr));
          stage = "bend";
        } else if (tt < T.holdEnd) {
          phi = phiF;
          stage = "hold";
        } else if (tt < T.unloadEnd) {
          const u = easeInOut((tt - T.holdEnd) / (T.unloadEnd - T.holdEnd));
          phi = util.lerp(phiF, phiUn, u);
          lift = 170 * u;
          stage = "unload";
        } else {
          phi = phiUn;
          lift = 170;
          stage = "after";
        }
        return { T, phiF, phiUn, phi, stage, lift, dAlphaActual, dAlphaVis, alphaRad, betaDeg };
      }

      function bendSheetPath(ctx, gk, phi) {
        const cx = gk.cx;
        const S = gk.S;
        const ts = gk.ts;
        const ySm = gk.ySm;
        const half = gk.halfLen;
        const rFinal = gk.rFinal;
        ctx.beginPath();
        ctx.moveTo(cx - half, ySm);
        ctx.lineTo(cx - S, ySm);
        if (phi > 0.004 && rFinal > 0) {
          const rM = rFinal * (Math.sin(phi) / Math.sin(gk.phiF));
          const A = { x: cx, y: ySm + S * Math.tan(phi) };
          const O = { x: cx, y: A.y - rM / Math.cos(phi) };
          const tx = O.x - rM * Math.sin(phi);
          const ty = O.y + rM * Math.cos(phi);
          ctx.lineTo(tx, ty);
          if (rM > 0.5) ctx.arc(O.x, O.y, rM, Math.PI - phi, phi, true);
        }
        ctx.lineTo(cx + S, ySm);
        ctx.lineTo(cx + half, ySm);
      }

      function drawBend(ctx, meta, L, tt) {
        const gk = bendGeom(meta.narrow);
        const cx = gk.cx;
        const S = gk.S;
        const ts = gk.ts;
        gk.phiF = (Math.PI - util.rad(bendAngle)) / 2;
        gk.rFinal = ratio * ts + ts / 2;
        const fr = bendFrame(tt);
        const phi = fr.phi;
        const rI = Math.max(2, ratio * ts);
        const ySm = gk.ySm;

        // 凹模（带 V 形槽）
        const gap = 8;
        const rDie = gk.rFinal + gap;
        const AFinal = { x: cx, y: ySm + S * Math.tan(gk.phiF) };
        const O_die = { x: cx, y: AFinal.y + ts / 2 + gap - rDie / Math.cos(gk.phiF) };
        const tdx = rDie * Math.sin(gk.phiF);
        const tdy = rDie * Math.cos(gk.phiF);
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(cx - S - gk.dieOuter, gk.yS);
        ctx.lineTo(cx - S, gk.yS);
        ctx.lineTo(O_die.x - tdx, O_die.y + tdy);
        if (rDie > 0.5) ctx.arc(O_die.x, O_die.y, rDie, Math.PI - gk.phiF, gk.phiF, true);
        ctx.lineTo(cx + S, gk.yS);
        ctx.lineTo(cx + S + gk.dieOuter, gk.yS);
        ctx.lineTo(cx + S + gk.dieOuter, gk.dieBottom);
        ctx.lineTo(cx - S - gk.dieOuter, gk.dieBottom);
        ctx.closePath();
        ctx.fillStyle = metalGrad(ctx, gk.yS, gk.dieBottom, "#3e5765", "#2c404b", "#1f2f38");
        ctx.fill();
        ctx.strokeStyle = "rgba(170,196,214,0.75)";
        ctx.lineWidth = 1.6;
        ctx.stroke();
        ctx.restore();
        // 凹模阴影线（两侧肩部）
        hatch(ctx, cx - S - gk.dieOuter + 6, gk.yS + 34, gk.dieOuter - 20, gk.dieBottom - gk.yS - 40, "#cfe2ee", 22, 0.1);
        hatch(ctx, cx + S + 14, gk.yS + 34, gk.dieOuter - 20, gk.dieBottom - gk.yS - 40, "#cfe2ee", 22, 0.1);

        // 卸载时的贴模位置虚线（回弹对比）
        if (fr.stage === "unload" || fr.stage === "after") {
          ctx.save();
          ctx.setLineDash([7, 6]);
          ctx.strokeStyle = "rgba(244,236,217,0.5)";
          ctx.lineWidth = 1.6;
          bendSheetPath(ctx, gk, fr.phiF);
          ctx.stroke();
          ctx.restore();
        }

        // 板料（粗线沿中面）
        ctx.save();
        ctx.lineJoin = "round";
        ctx.lineCap = "butt";
        bendSheetPath(ctx, gk, phi);
        ctx.strokeStyle = "rgba(5,14,11,0.85)";
        ctx.lineWidth = ts + 2.6;
        ctx.stroke();
        bendSheetPath(ctx, gk, phi);
        ctx.strokeStyle = util.mix(C.sheet, C.product, fr.stage === "after" ? 0.3 : 0);
        ctx.lineWidth = ts;
        ctx.stroke();
        bendSheetPath(ctx, gk, phi);
        ctx.strokeStyle = "rgba(244,236,217,0.28)";
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.restore();

        // 凸模（V 形楔，圆角凸模头）
        const A = { x: cx, y: ySm + S * Math.tan(phi) };
        const tipLow = (fr.stage === "approach" ? ySm - ts / 2 : A.y - ts / 2) - fr.lift;
        const yc = tipLow - rI;
        const phiF = gk.phiF;
        const TL = { x: cx - rI * Math.sin(phiF), y: yc + rI * Math.cos(phiF) };
        const TR = { x: cx + rI * Math.sin(phiF), y: yc + rI * Math.cos(phiF) };
        const yShankBottom = Math.max(gk.yTop + 40, yc - (meta.narrow ? 46 : 90));
        const tanF = Math.tan(phiF);
        const xL = TL.x + (yShankBottom - TL.y) / tanF;
        const xR = TR.x + (TR.y - yShankBottom) / tanF;
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(xL, gk.yTop);
        ctx.lineTo(xL, yShankBottom);
        ctx.lineTo(TL.x, TL.y);
        ctx.arc(cx, yc, rI, Math.PI - phiF, phiF, true);
        ctx.lineTo(xR, yShankBottom);
        ctx.lineTo(xR, gk.yTop);
        ctx.closePath();
        const pg = ctx.createLinearGradient(xL, 0, xR, 0);
        pg.addColorStop(0, "#4f6d87");
        pg.addColorStop(0.3, "#9cbbd4");
        pg.addColorStop(0.55, "#cfe1f0");
        pg.addColorStop(0.8, "#8eafc9");
        pg.addColorStop(1, "#54748f");
        ctx.fillStyle = pg;
        ctx.fill();
        ctx.strokeStyle = "rgba(226,240,252,0.85)";
        ctx.lineWidth = 1.6;
        ctx.stroke();
        ctx.restore();

        // 内角圆弧标注（画在凸模之上）
        const arcR = meta.narrow ? 44 : 66;
        const apex = { x: cx, y: A.y };
        ctx.save();
        ctx.strokeStyle = C.amber;
        ctx.lineWidth = 2.2;
        ctx.lineCap = "round";
        const startA = Math.PI + phi;
        const endA = Math.PI * 2 - phi;
        if (endA - startA > 0.08) {
          ctx.beginPath();
          ctx.arc(apex.x, apex.y, arcR, startA, endA, false);
          ctx.stroke();
          // 两端小刻度（沿半径向外）
          [startA, endA].forEach((a) => {
            ctx.beginPath();
            ctx.moveTo(apex.x + Math.cos(a) * (arcR - 5), apex.y + Math.sin(a) * (arcR - 5));
            ctx.lineTo(apex.x + Math.cos(a) * (arcR + 5), apex.y + Math.sin(a) * (arcR + 5));
            ctx.stroke();
          });
        }
        ctx.restore();

        drawProgress(ctx, meta, clamp(tt / fr.T.cycle, 0, 1), gk.barY, "", "");

        // ── 标注 ──
        addLabel(L, "凸模", cx, gk.yTop + (meta.narrow ? 22 : 28), { align: "center", color: "#cfe0f3", font: FONT_S });
        addLabel(L, "凹模", cx - S - gk.dieOuter / 2, gk.dieBottom - (meta.narrow ? 34 : 42), { align: "center", color: "#bfd4e5", font: FONT_S });
        addLabel(L, "板料", cx - (meta.narrow ? gk.halfLen - 26 : gk.halfLen - 60), ySm - 24, { align: "center", color: "#e2ece7", font: FONT_S });
        // 角度文字
        const curInner = Math.round(180 - (2 * phi * 180) / Math.PI);
        let angText;
        if (fr.stage === "approach") angText = "板料平放 · 内角 180°";
        else if (fr.stage === "unload" || fr.stage === "after") angText = "回弹后（放大显示）";
        else if (fr.stage === "bend") angText = "内角 " + Math.round(curInner) + "°";
        else angText = "内角 α = " + bendAngle + "°";
        addLabel(L, angText, cx, apex.y - arcR - 14, { align: "center", color: "#ffd48a", font: FONT_S });
        if (fr.stage === "unload" || fr.stage === "after") {
          if (meta.narrow) {
            addLabel(L, "贴模位置（虚线）", cx + gk.halfLen - 6, ySm - 22, { align: "right", color: "rgba(244,236,217,0.65)", font: FONT_S, bg: null });
          } else {
            addLabel(L, "贴模位置（虚线）", cx + 196, ySm + 34, { align: "left", color: "rgba(244,236,217,0.65)", font: FONT_S, bg: null });
          }
        }
        if (fr.stage === "after") {
          addLabel(L, "Δα 放大显示", cx + (meta.narrow ? 60 : 150), apex.y + 46, { align: "center", color: "#ffd48a", font: FONT_S });
        }
      }

      /* ══════════════════ 读数 / 说明 / 字幕 ══════════════════ */
      const lastSet = {};
      function setReadout(key, handle, value, tone) {
        const sig = String(value) + "|" + (tone || "");
        if (lastSet[key] === sig) return;
        lastSet[key] = sig;
        handle.set(value, tone);
      }

      function applyModeVisibility() {
        const isBlank = mode === "blank" || mode === "pierce";
        wClearWrap.style.display = isBlank ? "" : "none";
        wBinderWrap.style.display = mode === "draw" ? "" : "none";
        wAngleWrap.style.display = mode === "bend" ? "" : "none";
        wRatioWrap.style.display = mode === "bend" ? "" : "none";
        roBlankWrap.style.display = isBlank ? "" : "none";
        roDrawWrap.style.display = mode === "draw" ? "" : "none";
        roBendWrap.style.display = mode === "bend" ? "" : "none";
        if (isBlank) paramNote.textContent = "以板厚 t = 2 mm 为例：单边间隙常取 (5%–10%)t ≈ 0.10–0.20 mm。图中间隙已放大显示。";
        else if (mode === "draw") paramNote.textContent = "拉深系数 m = d/D = 216/420 ≈ 0.51（凸模直径/毛坯直径，示意图）。压边力过小→起皱，过大→拉裂。";
        else
          paramNote.textContent =
            "α 是模具内角，弯曲角 β = 180° − α。本演示取 Δα = (0.8 + 0.7·r/t)·(β/90°)：这是便于对比的示意标定，不是普遍规律——回弹随弯曲角 β 增大（即内角 α 减小）而增大，实际还取决于材料、模具间隙与成形条件。图中回弹角放大 2 倍显示，读数按公式值。";
        noteEl.innerHTML =
          isBlank
            ? "<strong>观察：</strong>冲裁三阶段：弹性变形 → 塑性变形 → 断裂分离。间隙合适时，凸模刃口与凹模刃口产生的上下裂纹对正，形成平直断面；间隙过小或过大都会让裂纹错开，产生二次剪切、拉裂或较大毛刺。" +
              (mode === "pierce" ? " 冲孔时冲下的小块是废料，带孔的条料才是工件。" : " 落料时冲下的中间部分是工件，带孔条料是废料。")
            : mode === "draw"
              ? "<strong>观察：</strong>拉深把平板毛坯制成开口空心件，壁厚基本不变。压边圈压住法兰：压边力过小，法兰失稳起皱；压边力过大，板料在凸模圆角处被拉裂。拉深系数 m = d/D 越小，变形程度越大。"
              : "<strong>观察：</strong>回弹是卸载后弹性变形恢复引起的：弯曲角 β = 180° − α 变小、内角 α 变大。本演示中相对弯曲半径 r/t 越大、弯曲角 β 越大（即内角 α 越小），Δα 越大——这是示意设定，不是普遍规律；实际回弹取决于材料（σs、E）、模具间隙、校正程度等，需按试验或工艺资料校准，生产中常修正模具角度来补偿。";
      }

      function phaseInfo(tt, narrow) {
        if (mode === "blank" || mode === "pierce") {
          const fr = blankFrame(tt, narrow);
          const names = {
            approach: "凸模下行",
            elastic: "① 弹性变形",
            plastic: "② 塑性变形",
            fracture: "③ 断裂分离",
            done: mode === "pierce" ? "冲孔完成" : "落料完成",
          };
          return {
            name: names[fr.stageKey],
            tone: fr.stageKey === "done" ? "good" : "accent",
            note:
              fr.stageKey === "approach"
                ? "凸模下行，尚未接触板料。"
                : fr.stageKey === "elastic"
                  ? "凸模压下，板料产生弹性弯曲与轻微压入，尚未屈服；此时卸载尚可恢复。"
                  : fr.stageKey === "plastic"
                    ? "凸模刃口切入，材料在凸、凹模刃口附近屈服并剪切滑移，间隙处的材料被拉入凹模，形成光亮剪切面。"
                      : fr.stageKey === "fracture"
                      ? "裂纹从凹模刃口和凸模刃口同时产生，并向中间扩展；间隙合适时上下裂纹对正并相遇，板料分离。"
                      : mode === "pierce"
                        ? "冲下的小块是废料，带孔的条料是工件。"
                        : "冲下的中间部分是工件，带孔条料是废料。",
          };
        }
        if (mode === "draw") {
          const T = { appr: 0.7, drawEnd: 5.0, holdEnd: 5.6 };
          const wr = binder < 34;
          const tr = binder > 70;
          let name;
          let note;
          if (tt < T.appr) {
            name = "压边圈压紧板料";
            note = "压边圈压紧法兰，凸模下行靠近板料。压边力要适中：太小压不住法兰，太大板料难以流动。";
          } else if (tt < T.drawEnd) {
            name = "凸模下行 · 拉深中";
            note = "凸模下行，板料经凹模口被拉入，法兰区材料向凹模内流动，杯壁逐渐形成。压边圈防止法兰起皱；压边力过大则杯壁在凸模圆角处被拉裂。";
            if (wr) note += " 当前压边力偏小，法兰开始出现波浪——起皱风险。";
            if (tr) note += " 当前压边力偏大，杯壁出现拉裂风险。";
          } else if (tt < T.holdEnd) {
            name = "保压 · 成形完成";
            note = "保压结束：杯形件成形，壁厚基本不变。";
          } else {
            name = "成形完成";
            note = "拉深完成：平板毛坯变成开口空心件，壁厚基本不变。压边力过小→法兰起皱；过大→杯壁拉裂；压边力适中→成形良好。";
          }
          return { name, tone: wr || tr ? "warn" : "accent", note };
        }
        const fr = bendFrame(tt);
        const names = { approach: "凸模下行", bend: "弯曲（贴模成形）", hold: "保压（贴模）", unload: "卸载 · 回弹", after: "回弹后" };
        let note;
        if (fr.stage === "approach") note = "凸模下行靠近板料，板料仍平放在凹模肩部。";
        else if (fr.stage === "bend") note = "凸模下行，板料在凸模圆角与凹模肩部之间产生塑性弯曲，逐渐贴模成形。";
        else if (fr.stage === "hold") note = "凸模压到底：板料贴模，内角等于模具内角 α（弯曲角 β = 180° − α）。";
        else if (fr.stage === "unload") note = "凸模回程卸载：板料内部弹性变形恢复，弯曲角 β 变小、内角 α 变大，产生回弹。";
        else note = "卸载后内角增大到 α + Δα，弯曲角减小为 β − Δα。本演示中弯曲角 β 越大（内角 α 越小）、r/t 越大，Δα 越大；这是示意标定而非普遍规律，实际需按材料与工艺条件校准回弹并补偿模具角度。";
        return { name: names[fr.stage], tone: fr.stage === "after" ? "good" : "accent", note };
      }

      function updateReadouts(tt, narrow) {
        if (mode === "blank" || mode === "pierce") {
          const fr = blankFrame(tt, narrow);
          const names = { approach: "凸模下行", elastic: "弹性变形", plastic: "塑性变形", fracture: "断裂分离", done: "分离完成" };
          setReadout("bStage", ro.blankStage, names[fr.stageKey], fr.stageKey === "done" ? "good" : "accent");
          setReadout("bGap", ro.blankGap, clearance.toFixed(2));
          const small = clearance < 0.1;
          const large = clearance > 0.2;
          setReadout("bEval", ro.blankEval, small ? "偏小" : large ? "偏大" : "合适", small || large ? "warn" : "good");
          setReadout("bSheet", ro.blankSheet, "2.0", "blue");
          setReadout("bGood", ro.blankGood, mode === "blank" ? "中间落下的板料" : "带孔的条料", "good");
          setReadout("bScrap", ro.blankScrap, mode === "blank" ? "带孔条料" : "冲下的小块", "warn");
        } else if (mode === "draw") {
          const T = { appr: 0.7, drawEnd: 5.0, holdEnd: 5.6 };
          const wr = binder < 34;
          const tr = binder > 70;
          let stage = "压边定位";
          if (tt >= T.appr && tt < T.drawEnd) stage = "拉深中";
          else if (tt >= T.drawEnd) stage = "成形完成";
          const D = clamp((tt - T.appr) / (T.drawEnd - T.appr), 0, 1);
          const h = Math.round(60 * easeInOut(D));
          setReadout("dStage", ro.drawStage, stage, "accent");
          setReadout("dBinder", ro.drawBinder, String(binder), wr || tr ? "warn" : "good");
          setReadout("dDepth", ro.drawDepth, String(h));
          setReadout("dM", ro.drawM, "0.51", "blue");
          let judge;
          let tone;
          if (tt >= T.drawEnd) {
            judge = wr ? "法兰起皱" : tr ? "杯壁拉裂" : "成形良好";
            tone = wr || tr ? "red" : "good";
          } else if (tt >= T.appr) {
            judge = wr ? "起皱风险" : tr ? "拉裂风险" : "正常";
            tone = wr || tr ? "warn" : "good";
          } else {
            judge = "压边中";
            tone = undefined;
          }
          setReadout("dJudge", ro.drawJudge, judge, tone);
        } else {
          const fr = bendFrame(tt);
          const names = { approach: "凸模下行", bend: "弯曲", hold: "保压贴模", unload: "卸载回弹", after: "回弹后" };
          setReadout("kStage", ro.bendStage, names[fr.stage], "accent");
          setReadout("kAlpha", ro.bendAlpha, String(bendAngle));
          setReadout("kBeta", ro.bendBeta, String(fr.betaDeg), "blue");
          setReadout("kRatio", ro.bendRatio, ratio.toFixed(1), "blue");
          setReadout("kSpring", ro.bendSpring, fr.dAlphaActual.toFixed(2), "warn");
          setReadout("kAfter", ro.bendAfter, (bendAngle + fr.dAlphaActual).toFixed(2), "good");
        }
      }

      function renderAll() {
        if (!alive) return;
        const w = c.w;
        const h = c.h;
        if (!w || !h) return;
        const ctx = c.ctx;
        const meta = sceneMeta(w, h);
        c.begin();
        const L = makeLabelCollector();
        ctx.save();
        ctx.translate(meta.ox, meta.oy);
        ctx.scale(meta.s, meta.s);
        if (mode === "blank" || mode === "pierce") drawBlank(ctx, meta, L, t, mode === "pierce");
        else if (mode === "draw") drawDraw(ctx, meta, L, t);
        else drawBend(ctx, meta, L, t);
        ctx.restore();
        flushLabels(ctx, meta, L);
        updateReadouts(t, meta.narrow);
        const info = phaseInfo(t, meta.narrow);
        const key = mode + "|" + Math.round(t * 10) + "|" + clearance + "|" + binder + "|" + bendAngle + "|" + ratio;
        if (key !== lastCapKey) {
          lastCapKey = key;
          captionEl.innerHTML = "<strong>" + info.name + "：</strong>" + info.note;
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
          t += dt * playback.state.speed;
          if (t >= CYCLES[mode]) t = 0;
          renderAll();
        }
      }

      applyModeVisibility();
      c.onResize = () => {
        if (alive) renderAll();
      };
      renderAll();
      raf = requestAnimationFrame(frame);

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
