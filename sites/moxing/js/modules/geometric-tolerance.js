/*!
 * 十四项几何公差图谱
 * 教材《机械工程基础》（第 5 版）第 4 章 §4-5。
 * 公差带、特征符号按 GB/T 1182 的常用画法示意；误差按夸张比例显示，仅用于定性理解。
 */
(function () {
  "use strict";
  const Lab = window.Lab;
  const { util, draw } = Lab;

  const FONT = '"Segoe UI", "Microsoft YaHei", "PingFang SC", sans-serif';
  const MONO = '"Cascadia Mono", "Consolas", "SFMono-Regular", monospace';
  const CREAM = "#f4ecd9";
  const MINT = "#5dd6b0";
  const CYAN = "#6bc7e8";
  const AMBER = "#f2b84b";
  const PURPLE = "#b69cff";
  const RED = "#ff6262";
  const ORANGE = "#ff8a5c";
  const ZONE_BRIGHT = "#b6ffe9";
  const ZONE_STROKE = "rgba(93,214,176,0.9)";
  const ZONE_FILL = "rgba(93,214,176,0.13)";
  const ZONE_FILL_QZ = "rgba(93,214,176,0.28)";

  const GROUPS = {
    "形状": { label: "形状公差", short: "形状", color: MINT },
    "方向": { label: "方向公差", short: "方向", color: CYAN },
    "位置": { label: "位置公差", short: "位置", color: PURPLE },
    "跳动": { label: "跳动公差", short: "跳动", color: ORANGE },
  };

  /* ───────────── 基础绘制助手 ───────────── */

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

  function chipText(ctx, s, x, y, opts) {
    const o = opts || {};
    return draw.label(ctx, s, x, y, {
      color: o.color || CREAM,
      bg: o.bg || "rgba(9,22,18,0.86)",
      border: o.border || null,
      font: o.font || ("600 11px " + FONT),
      align: o.align || "center",
      padX: o.padX == null ? 6 : o.padX,
      padY: o.padY == null ? 3 : o.padY,
      radius: o.radius == null ? 6 : o.radius,
    });
  }

  function datumChip(ctx, letter, x, y) {
    ctx.save();
    draw.roundRect(ctx, x - 9, y - 9, 18, 18, 4);
    ctx.fillStyle = "rgba(30,24,46,0.92)";
    ctx.fill();
    ctx.strokeStyle = "rgba(182,156,255,0.85)";
    ctx.lineWidth = 1.3;
    ctx.stroke();
    ctx.restore();
    text(ctx, letter, x, y + 0.5, { color: "#ddd2ff", font: "700 12px " + FONT, align: "center" });
  }

  function lscale(sc) {
    return Math.max(0.72, Math.min(1.12, Math.min(sc.w / 640, sc.h / 320)));
  }
  function fpx(sc, base) {
    return Math.max(9, Math.round(base * lscale(sc)));
  }
  function zoneFill(qz) {
    return qz ? ZONE_FILL_QZ : ZONE_FILL;
  }
  function tracePath(ctx, pts, close) {
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    if (close) ctx.closePath();
  }
  /* 画一个带填充与描边的公差带多边形；qz 时高亮发光。 */
  function paintZone(ctx, pts, qz, opts) {
    const o = opts || {};
    const close = o.close !== false;
    ctx.save();
    tracePath(ctx, pts, close);
    if (o.fill !== false) {
      ctx.fillStyle = o.fillColor || zoneFill(qz);
      ctx.fill();
    }
    ctx.strokeStyle = o.color || (qz ? ZONE_BRIGHT : (o.strokeColor || ZONE_STROKE));
    ctx.lineWidth = o.width != null ? (qz ? Math.max(2.3, o.width) : o.width) : (qz ? 2.5 : 1.6);
    ctx.lineJoin = "round";
    if (o.dash !== false && !qz) ctx.setLineDash(o.dash || [5, 4]);
    if (qz) {
      ctx.shadowColor = "rgba(93,214,176,0.95)";
      ctx.shadowBlur = 20;
    }
    ctx.stroke();
    ctx.restore();
  }
  function paintZoneLine(ctx, pts, qz, opts) {
    paintZone(ctx, pts, qz, Object.assign({ fill: false }, opts || {}));
  }
  function fillShape(ctx, pts, fill, close) {
    ctx.save();
    tracePath(ctx, pts, close !== false);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.restore();
  }
  function ellipseStroke(ctx, x, y, rx, ry, color, width, dash) {
    ctx.save();
    ctx.strokeStyle = color || "rgba(244,236,217,0.4)";
    ctx.lineWidth = width || 1.4;
    if (dash) ctx.setLineDash(dash);
    ctx.beginPath();
    ctx.ellipse(x, y, Math.max(0.5, rx), Math.max(0.5, ry), 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
  function fillEllipse(ctx, x, y, rx, ry, fill) {
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(x, y, Math.max(0.5, rx), Math.max(0.5, ry), 0, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.restore();
  }
  /* 轴测投影：平面坐标 a,b ∈ [-1,1]，z 为屏幕向上的高度（px）。 */
  function isoMapper(sc, opts) {
    const o = opts || {};
    const cx = sc.x + sc.w * (o.cx == null ? 0.5 : o.cx);
    const cy = sc.y + sc.h * (o.cy == null ? 0.42 : o.cy);
    const s = Math.min(sc.w * (o.sx == null ? 0.2 : o.sx), sc.h * (o.sy == null ? 0.28 : o.sy));
    return {
      s: s, cx: cx, cy: cy,
      p: function (a, b, z) {
        return [cx + (a - b) * s * 0.86, cy + (a + b) * s * 0.38 - (z || 0)];
      },
    };
  }
  function arcArrow(ctx, cx, cy, r, a0, a1, color, width) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = width || 1.6;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.arc(cx, cy, r, a0, a1);
    ctx.stroke();
    const dir = a1 >= a0 ? 1 : -1;
    const ax = cx + Math.cos(a1) * r;
    const ay = cy + Math.sin(a1) * r;
    const tang = a1 + dir * Math.PI / 2;
    const head = Math.max(6, (width || 1.6) * 3.4);
    const bx = ax - Math.cos(tang) * head * 0.2;
    const by = ay - Math.sin(tang) * head * 0.2;
    ctx.beginPath();
    ctx.moveTo(ax + Math.cos(tang) * head, ay + Math.sin(tang) * head);
    ctx.lineTo(bx + Math.cos(tang + Math.PI / 2) * head * 0.62, by + Math.sin(tang + Math.PI / 2) * head * 0.62);
    ctx.lineTo(bx - Math.cos(tang + Math.PI / 2) * head * 0.62, by - Math.sin(tang + Math.PI / 2) * head * 0.62);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  function drawDial(ctx, x, tipY, k, color) {
    const stem = 26 * k;
    const r = 10 * k;
    ctx.save();
    ctx.strokeStyle = color || CREAM;
    ctx.fillStyle = color || CREAM;
    ctx.lineWidth = 1.6;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(x, tipY);
    ctx.lineTo(x, tipY - stem);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x, tipY - stem - r, r, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(9,22,18,0.92)";
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x, tipY - stem - r);
    ctx.lineTo(x + r * 0.55, tipY - stem - r - r * 0.55);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x, tipY);
    ctx.lineTo(x - 3.2 * k, tipY - 5 * k);
    ctx.lineTo(x + 3.2 * k, tipY - 5 * k);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  /* ───────────── 特征符号 ───────────── */

  function drawSymbol(ctx, key, cx, cy, size, color) {
    const h = size * 0.5;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = Math.max(1.5, size * 0.085);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    const line = function (x1, y1, x2, y2) {
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    };
    const arrow = function (x1, y1, x2, y2) {
      const a = Math.atan2(y2 - y1, x2 - x1);
      const hd = Math.max(5, size * 0.22);
      line(x1, y1, x2, y2);
      ctx.beginPath();
      ctx.moveTo(x2, y2);
      ctx.lineTo(x2 - hd * Math.cos(a - 0.46), y2 - hd * Math.sin(a - 0.46));
      ctx.lineTo(x2 - hd * Math.cos(a + 0.46), y2 - hd * Math.sin(a + 0.46));
      ctx.closePath();
      ctx.fill();
    };
    switch (key) {
      case "straightness":
        line(-h * 0.95, 0, h * 0.95, 0);
        break;
      case "flatness":
        ctx.beginPath();
        ctx.moveTo(-h * 0.9, h * 0.52);
        ctx.lineTo(-h * 0.2, -h * 0.52);
        ctx.lineTo(h * 0.9, -h * 0.52);
        ctx.lineTo(h * 0.2, h * 0.52);
        ctx.closePath();
        ctx.stroke();
        break;
      case "circularity":
        ctx.beginPath();
        ctx.arc(0, 0, h * 0.72, 0, Math.PI * 2);
        ctx.stroke();
        break;
      case "cylindricity":
        ctx.beginPath();
        ctx.arc(0, 0, h * 0.46, 0, Math.PI * 2);
        ctx.stroke();
        line(-h * 0.9, h * 0.5, -h * 0.42, -h * 0.62);
        line(h * 0.42, h * 0.62, h * 0.9, -h * 0.5);
        break;
      case "lineProfile":
        ctx.beginPath();
        ctx.arc(0, h * 0.34, h * 0.82, Math.PI * 1.12, Math.PI * 1.88);
        ctx.stroke();
        break;
      case "surfaceProfile":
        ctx.beginPath();
        ctx.arc(0, h * 0.22, h * 0.76, Math.PI, Math.PI * 2);
        ctx.closePath();
        ctx.stroke();
        break;
      case "parallelism":
        line(-h * 0.48, h * 0.82, -h * 0.16, -h * 0.82);
        line(h * 0.16, h * 0.82, h * 0.48, -h * 0.82);
        break;
      case "perpendicularity":
        line(-h * 0.82, h * 0.7, h * 0.82, h * 0.7);
        line(0, h * 0.7, 0, -h * 0.85);
        break;
      case "angularity":
        line(-h * 0.85, h * 0.66, h * 0.85, h * 0.66);
        line(-h * 0.85, h * 0.66, h * 0.55, -h * 0.8);
        break;
      case "position":
        ctx.beginPath();
        ctx.arc(0, 0, h * 0.48, 0, Math.PI * 2);
        ctx.stroke();
        line(-h * 0.95, 0, -h * 0.48, 0);
        line(h * 0.48, 0, h * 0.95, 0);
        line(0, -h * 0.95, 0, -h * 0.48);
        line(0, h * 0.48, 0, h * 0.95);
        break;
      case "coaxiality":
        ctx.beginPath();
        ctx.arc(0, 0, h * 0.42, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, 0, h * 0.86, 0, Math.PI * 2);
        ctx.stroke();
        break;
      case "symmetry":
        line(-h * 0.42, -h * 0.5, h * 0.42, -h * 0.5);
        line(-h * 0.88, 0, h * 0.88, 0);
        line(-h * 0.42, h * 0.5, h * 0.42, h * 0.5);
        break;
      case "runout":
        arrow(-h * 0.6, h * 0.6, h * 0.6, -h * 0.6);
        break;
      case "totalRunout":
        arrow(-h * 0.9, h * 0.1, h * 0.1, -h * 0.9);
        arrow(-h * 0.1, h * 0.9, h * 0.9, -h * 0.1);
        break;
      default:
        ctx.beginPath();
        ctx.arc(0, 0, h * 0.6, 0, Math.PI * 2);
        ctx.stroke();
    }
    ctx.restore();
  }

  /* ───────────── 14 项公差带的图示 ───────────── */

  /* 1. 直线度（给定平面内的素线） */
  function drawStraightness(ctx, sc, st, mode) {
    const qz = mode === "quiz-zone";
    const full = mode === "normal";
    const xL = sc.x + sc.w * 0.10;
    const xR = sc.x + sc.w * 0.86;
    const L = xR - xL;
    const cy = sc.y + sc.h * 0.5;
    const S = (sc.h * 0.30) / 0.10;
    const zoneH = Math.max(1.5, st.t * S);
    const amp = st.e * S;
    const yT = cy - zoneH / 2;
    const yB = cy + zoneH / 2;
    ctx.save();
    ctx.fillStyle = zoneFill(qz);
    ctx.fillRect(xL, yT, L, zoneH);
    ctx.restore();
    paintZoneLine(ctx, [[xL, yT], [xR, yT]], qz, { dash: false });
    paintZoneLine(ctx, [[xL, yB], [xR, yB]], qz, { dash: false });
    draw.dashed(ctx, xL, cy, xR, cy, { color: "rgba(244,236,217,0.24)", width: 1, dash: [6, 5] });
    const N = 110;
    const pts = [];
    let gmin = Infinity;
    let gmax = -Infinity;
    for (let i = 0; i <= N; i++) {
      const u = i / N;
      const g = 0.5 + 0.30 * Math.sin(u * Math.PI * 2 * 1.15 + 0.5) + 0.16 * Math.sin(u * Math.PI * 2 * 2.7 + 1.2) + 0.07 * Math.sin(u * Math.PI * 2 * 4.6);
      pts.push({ x: xL + u * L, g: g });
      gmin = Math.min(gmin, g);
      gmax = Math.max(gmax, g);
    }
    let ymin = Infinity;
    let ymax = -Infinity;
    pts.forEach(function (p) {
      p.y = cy + ((p.g - gmin) / (gmax - gmin) - 0.5) * amp;
      ymin = Math.min(ymin, p.y);
      ymax = Math.max(ymax, p.y);
    });
    const inside = function (y) { return y >= yT - 0.01 && y <= yB + 0.01; };
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1];
      const b = pts[i];
      const ok = inside(a.y) && inside(b.y);
      ctx.save();
      ctx.strokeStyle = ok ? AMBER : RED;
      ctx.lineWidth = qz ? 2.0 : 2.3;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      ctx.restore();
    }
    const f = fpx(sc, 11);
    if (full) {
      chipText(ctx, "公差带：两平行直线之间", sc.x + sc.w * 0.5, sc.y + fpx(sc, 13), {
        color: MINT, font: "600 " + f + "px " + FONT, border: "rgba(93,214,176,0.3)", padX: 8, padY: 2,
      });
      chipText(ctx, st.pass ? "实际素线" : "实际素线：局部超出公差带", xL, sc.y + sc.h - fpx(sc, 13), {
        color: st.pass ? AMBER : RED, font: "600 " + f + "px " + FONT, align: "left", padX: 5, padY: 2,
      });
      draw.arrow(ctx, xR + 8, ymax, xR + 8, ymin, { color: "rgba(244,236,217,0.5)", width: 1.2, head: 6 });
      text(ctx, "e", xR + 14, (ymin + ymax) / 2, { color: "rgba(244,236,217,0.65)", font: "700 " + f + "px " + MONO, align: "left" });
    }
  }

  /* 2. 平面度（两平行平面） */
  function drawFlatness(ctx, sc, st, mode) {
    const qz = mode === "quiz-zone";
    const full = mode === "normal";
    const iso = isoMapper(sc, { cy: 0.52, sx: 0.20, sy: 0.28 });
    const S = (sc.h * 0.16) / 0.10;
    const zt = st.t * S;
    const ze = st.e * S;
    const N = 8;
    const raw = [];
    let gmin = Infinity;
    let gmax = -Infinity;
    for (let i = 0; i <= N; i++) {
      raw[i] = [];
      for (let j = 0; j <= N; j++) {
        const a = -1 + (2 * i) / N;
        const b = -1 + (2 * j) / N;
        const v = Math.sin(a * 2.3 + b * 0.9 + 0.4) + 0.6 * Math.sin(b * 2.6 - 0.7) + 0.35 * Math.cos(a * 1.4 + b * 2.0);
        raw[i][j] = v;
        gmin = Math.min(gmin, v);
        gmax = Math.max(gmax, v);
      }
    }
    const zoff = [];
    for (let i = 0; i <= N; i++) {
      zoff[i] = [];
      for (let j = 0; j <= N; j++) zoff[i][j] = ((raw[i][j] - gmin) / (gmax - gmin) - 0.5) * ze;
    }
    const P = function (i, j, z) { return iso.p(-1 + (2 * i) / N, -1 + (2 * j) / N, z); };
    [-zt / 2, zt / 2].forEach(function (z) {
      paintZone(ctx, [P(0, 0, z), P(N, 0, z), P(N, N, z), P(0, N, z)], qz, { close: true });
    });
    ctx.save();
    ctx.strokeStyle = qz ? ZONE_BRIGHT : "rgba(93,214,176,0.45)";
    ctx.lineWidth = 1;
    if (!qz) ctx.setLineDash([3, 4]);
    else {
      ctx.shadowColor = "rgba(93,214,176,0.9)";
      ctx.shadowBlur = 14;
    }
    [[0, 0], [N, 0], [N, N], [0, N]].forEach(function (c) {
      const a = P(c[0], c[1], -zt / 2);
      const b = P(c[0], c[1], zt / 2);
      ctx.beginPath();
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(b[0], b[1]);
      ctx.stroke();
    });
    ctx.restore();
    const insideZ = function (z) { return z >= -zt / 2 - 1e-6 && z <= zt / 2 + 1e-6; };
    for (let i = 0; i <= N; i++) {
      for (let j = 0; j < N; j++) {
        const a = P(i, j, zoff[i][j]);
        const b = P(i, j + 1, zoff[i][j + 1]);
        const ok = insideZ(zoff[i][j]) && insideZ(zoff[i][j + 1]);
        ctx.save();
        ctx.strokeStyle = ok ? AMBER : RED;
        ctx.lineWidth = ok ? 1.7 : 2.2;
        ctx.beginPath();
        ctx.moveTo(a[0], a[1]);
        ctx.lineTo(b[0], b[1]);
        ctx.stroke();
        ctx.restore();
      }
    }
    for (let j = 0; j <= N; j++) {
      for (let i = 0; i < N; i++) {
        const a = P(i, j, zoff[i][j]);
        const b = P(i + 1, j, zoff[i + 1][j]);
        const ok = insideZ(zoff[i][j]) && insideZ(zoff[i + 1][j]);
        ctx.save();
        ctx.strokeStyle = ok ? AMBER : RED;
        ctx.lineWidth = ok ? 1.7 : 2.2;
        ctx.beginPath();
        ctx.moveTo(a[0], a[1]);
        ctx.lineTo(b[0], b[1]);
        ctx.stroke();
        ctx.restore();
      }
    }
    if (full) {
      const f = fpx(sc, 11);
      chipText(ctx, "公差带：两平行平面之间", sc.x + sc.w * 0.5, sc.y + fpx(sc, 13), {
        color: MINT, font: "600 " + f + "px " + FONT, border: "rgba(93,214,176,0.3)", padX: 8, padY: 2,
      });
      chipText(ctx, st.pass ? "实际表面" : "实际表面：局部超出公差带", sc.x + 6, sc.y + sc.h - fpx(sc, 13), {
        color: st.pass ? AMBER : RED, font: "600 " + f + "px " + FONT, align: "left", padX: 5, padY: 2,
      });
    }
  }

  /* 3. 圆度（同一正截面内两同心圆） */
  function drawCircularity(ctx, sc, st, mode) {
    const qz = mode === "quiz-zone";
    const full = mode === "normal";
    const cx = sc.x + sc.w * 0.48;
    const cy = sc.y + sc.h * 0.5;
    const R0 = Math.min(sc.w * 0.25, sc.h * 0.32);
    const S = (R0 * 0.30) / 0.10;
    const zt = st.t * S;
    const ze = st.e * S;
    const rIn = Math.max(2, R0 - zt / 2);
    const rOut = R0 + zt / 2;
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, rOut, 0, Math.PI * 2);
    ctx.arc(cx, cy, rIn, 0, Math.PI * 2, true);
    ctx.fillStyle = zoneFill(qz);
    ctx.fill("evenodd");
    ctx.restore();
    ctx.save();
    ctx.strokeStyle = qz ? ZONE_BRIGHT : ZONE_STROKE;
    ctx.lineWidth = qz ? 2.6 : 1.6;
    if (!qz) ctx.setLineDash([5, 4]);
    if (qz) {
      ctx.shadowColor = "rgba(93,214,176,0.95)";
      ctx.shadowBlur = 20;
    }
    ctx.beginPath();
    ctx.arc(cx, cy, rOut, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, rIn, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    ellipseStroke(ctx, cx, cy, R0, R0, "rgba(244,236,217,0.22)", 1, [4, 5]);
    const N = 140;
    const rr = [];
    let gmin = Infinity;
    let gmax = -Infinity;
    const gs = [];
    for (let i = 0; i < N; i++) {
      const th = (i / N) * Math.PI * 2;
      const g = 0.5 + 0.46 * Math.sin(2 * th + 0.5) + 0.22 * Math.cos(3 * th + 1.3) + 0.10 * Math.sin(5 * th + 0.2);
      gs.push(g);
      gmin = Math.min(gmin, g);
      gmax = Math.max(gmax, g);
    }
    for (let i = 0; i < N; i++) {
      rr.push(R0 + ((gs[i] - gmin) / (gmax - gmin) - 0.5) * ze);
    }
    for (let i = 0; i < N; i++) {
      const th1 = (i / N) * Math.PI * 2;
      const th2 = ((i + 1) / N) * Math.PI * 2;
      const r1 = rr[i];
      const r2 = rr[(i + 1) % N];
      const ok = r1 >= rIn - 0.01 && r1 <= rOut + 0.01 && r2 >= rIn - 0.01 && r2 <= rOut + 0.01;
      ctx.save();
      ctx.strokeStyle = ok ? AMBER : RED;
      ctx.lineWidth = qz ? 2.0 : 2.3;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(th1) * r1, cy + Math.sin(th1) * r1);
      ctx.lineTo(cx + Math.cos(th2) * r2, cy + Math.sin(th2) * r2);
      ctx.stroke();
      ctx.restore();
    }
    draw.circle(ctx, cx, cy, 2.2, { fill: "rgba(244,236,217,0.7)", stroke: false });
    if (full) {
      const f = fpx(sc, 11);
      chipText(ctx, "同一正截面：两同心圆之间（半径差 t）", sc.x + sc.w * 0.5, sc.y + fpx(sc, 13), {
        color: MINT, font: "600 " + f + "px " + FONT, border: "rgba(93,214,176,0.3)", padX: 8, padY: 2,
      });
      chipText(ctx, st.pass ? "实际圆" : "实际圆：局部超出公差带", sc.x + 6, sc.y + sc.h - fpx(sc, 13), {
        color: st.pass ? AMBER : RED, font: "600 " + f + "px " + FONT, align: "left", padX: 5, padY: 2,
      });
    }
  }

  /* 4. 圆柱度（两同轴圆柱面） */
  function drawCylindricity(ctx, sc, st, mode) {
    const qz = mode === "quiz-zone";
    const full = mode === "normal";
    const R = Math.max(10, Math.min(sc.h * 0.23, sc.w * 0.16));
    const len = sc.w * (full ? 0.55 : 0.62);
    const x0 = sc.x + sc.w * (full ? 0.10 : 0.09);
    const cy = sc.y + sc.h * 0.53;
    const S = (R * 0.34) / 0.10;
    const zt = st.t * S;
    const ze = st.e * S;
    const rIn = Math.max(3, R - zt / 2);
    const rOut = R + zt / 2;
    const depth = 0.32;
    const Ns = 8;
    const Nt = 56;
    const grid = [];
    let gmin = Infinity;
    let gmax = -Infinity;
    for (let si = 0; si <= Ns; si++) {
      grid[si] = [];
      const s = si / Ns;
      for (let ti = 0; ti <= Nt; ti++) {
        const th = (ti / Nt) * Math.PI * 2;
        const g = 0.55 * Math.sin(Math.PI * 2 * s * 0.8 + 0.7 + 0.45 * Math.cos(th)) + 0.35 * Math.cos(2 * th + 0.6 + s * 1.5) + 0.25 * Math.sin(Math.PI * 2 * s * 1.7 + th);
        grid[si][ti] = { g: g, th: th, s: s };
        gmin = Math.min(gmin, g);
        gmax = Math.max(gmax, g);
      }
    }
    for (let si = 0; si <= Ns; si++) {
      for (let ti = 0; ti <= Nt; ti++) {
        const p = grid[si][ti];
        p.r = R + ((p.g - gmin) / (gmax - gmin) - 0.5) * ze;
        p.x = x0 + p.s * len + Math.sin(p.th) * p.r * depth;
        p.y = cy - Math.cos(p.th) * p.r;
        p.front = Math.sin(p.th) >= 0;
      }
    }
    /* 公差带：上下两条带状区域 + 两端椭圆 */
    ctx.save();
    ctx.fillStyle = zoneFill(qz);
    ctx.fillRect(x0, cy - rOut, len, rOut - rIn);
    ctx.fillRect(x0, cy + rIn, len, rOut - rIn);
    ctx.restore();
    ctx.save();
    ctx.strokeStyle = qz ? ZONE_BRIGHT : ZONE_STROKE;
    ctx.lineWidth = qz ? 2.3 : 1.5;
    if (!qz) ctx.setLineDash([5, 4]);
    if (qz) {
      ctx.shadowColor = "rgba(93,214,176,0.95)";
      ctx.shadowBlur = 18;
    }
    [-rOut, -rIn, rIn, rOut].forEach(function (dy) {
      ctx.beginPath();
      ctx.moveTo(x0, cy + dy);
      ctx.lineTo(x0 + len, cy + dy);
      ctx.stroke();
    });
    ctx.restore();
    [0, 1].forEach(function (s) {
      const ex = x0 + s * len;
      [rOut, rIn].forEach(function (rr) {
        ellipseStroke(ctx, ex, cy, rr * depth, rr, qz ? ZONE_BRIGHT : ZONE_STROKE, qz ? 2.2 : 1.5, qz ? null : [5, 4]);
      });
    });
    /* 左端环形端面填充 */
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(x0, cy, Math.max(0.5, rOut * depth), Math.max(0.5, rOut), 0, 0, Math.PI * 2);
    ctx.ellipse(x0, cy, Math.max(0.5, rIn * depth), Math.max(0.5, rIn), 0, 0, Math.PI * 2, true);
    ctx.fillStyle = zoneFill(qz);
    ctx.fill("evenodd");
    ctx.restore();
    /* 实际圆柱面的环线，按前后与是否在带内着色 */
    for (let pass = 0; pass < 2; pass++) {
      const wantFront = pass === 1;
      for (let si = 0; si <= Ns; si++) {
        for (let ti = 0; ti < Nt; ti++) {
          const a = grid[si][ti];
          const b = grid[si][ti + 1];
          const mid = (a.th + b.th) / 2;
          const front = Math.sin(mid) >= 0;
          if (front !== wantFront) continue;
          const ok = a.r >= rIn - 0.01 && a.r <= rOut + 0.01 && b.r >= rIn - 0.01 && b.r <= rOut + 0.01;
          ctx.save();
          ctx.globalAlpha = front ? 1 : 0.34;
          ctx.strokeStyle = ok ? AMBER : RED;
          ctx.lineWidth = front ? (qz ? 1.8 : 2.0) : 1.2;
          ctx.lineCap = "round";
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
          ctx.restore();
        }
      }
      [0, Nt / 4, Nt / 2, (3 * Nt) / 4].forEach(function (ti) {
        const th = (ti / Nt) * Math.PI * 2;
        const front = Math.sin(th) > 0.01 || ti === 0 || ti === Nt / 2;
        if (front !== (wantFront || ti === 0 || ti === Nt / 2)) return;
        for (let si = 0; si < Ns; si++) {
          const a = grid[si][ti];
          const b = grid[si + 1][ti];
          const ok = a.r >= rIn - 0.01 && a.r <= rOut + 0.01 && b.r >= rIn - 0.01 && b.r <= rOut + 0.01;
          ctx.save();
          ctx.globalAlpha = front ? 1 : 0.34;
          ctx.strokeStyle = ok ? AMBER : RED;
          ctx.lineWidth = front ? (qz ? 1.8 : 2.0) : 1.2;
          ctx.lineCap = "round";
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
          ctx.restore();
        }
      });
    }
    /* 右侧正截面小图 */
    if (full) {
      const ix = sc.x + sc.w * 0.875;
      const rr = Math.max(4, Math.min(sc.w * 0.058, sc.h * 0.13));
      const Si = (rr * 0.30) / 0.10;
      const zi = st.t * Si;
      const zei = st.e * Si;
      const ri = rr - zi / 2;
      const ro = rr + zi / 2;
      ctx.save();
      ctx.beginPath();
      ctx.arc(ix, cy, ro, 0, Math.PI * 2);
      ctx.arc(ix, cy, Math.max(1, ri), 0, Math.PI * 2, true);
      ctx.fillStyle = ZONE_FILL;
      ctx.fill("evenodd");
      ctx.restore();
      [ro, ri].forEach(function (radius) {
        ellipseStroke(ctx, ix, cy, radius, radius, ZONE_STROKE, 1.4, [4, 3]);
      });
      let mi = Infinity;
      let ma = -Infinity;
      const g2 = [];
      for (let i = 0; i < 72; i++) {
        const th = (i / 72) * Math.PI * 2;
        const g = 0.5 + 0.46 * Math.sin(2 * th + 0.7) + 0.22 * Math.cos(3 * th + 0.3);
        g2.push(g);
        mi = Math.min(mi, g);
        ma = Math.max(ma, g);
      }
      for (let i = 0; i < 72; i++) {
        const th1 = (i / 72) * Math.PI * 2;
        const th2 = ((i + 1) / 72) * Math.PI * 2;
        const r1 = rr + ((g2[i] - mi) / (ma - mi) - 0.5) * zei;
        const r2 = rr + ((g2[(i + 1) % 72] - mi) / (ma - mi) - 0.5) * zei;
        const ok = r1 >= ri - 0.01 && r1 <= ro + 0.01 && r2 >= ri - 0.01 && r2 <= ro + 0.01;
        ctx.save();
        ctx.strokeStyle = ok ? AMBER : RED;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(ix + Math.cos(th1) * r1, cy + Math.sin(th1) * r1);
        ctx.lineTo(ix + Math.cos(th2) * r2, cy + Math.sin(th2) * r2);
        ctx.stroke();
        ctx.restore();
      }
      draw.circle(ctx, ix, cy, 1.6, { fill: "rgba(244,236,217,0.7)", stroke: false });
      const f = fpx(sc, 10);
      text(ctx, "正截面", ix, sc.y + sc.h - fpx(sc, 14), { color: "rgba(244,236,217,0.55)", font: "600 " + f + "px " + FONT, align: "center" });
    }
    if (full) {
      const f = fpx(sc, 11);
      chipText(ctx, "公差带：半径差为 t 的两同轴圆柱面之间", sc.x + sc.w * 0.5, sc.y + fpx(sc, 13), {
        color: MINT, font: "600 " + f + "px " + FONT, border: "rgba(93,214,176,0.3)", padX: 8, padY: 2,
      });
      chipText(ctx, st.pass ? "实际圆柱面" : "实际圆柱面：局部超出公差带", sc.x + 6, sc.y + sc.h - fpx(sc, 13), {
        color: st.pass ? AMBER : RED, font: "600 " + f + "px " + FONT, align: "left", padX: 5, padY: 2,
      });
    }
  }

  /* 5. 线轮廓度（无基准） */
  function drawLineProfile(ctx, sc, st, mode) {
    const qz = mode === "quiz-zone";
    const full = mode === "normal";
    const x0 = sc.x + sc.w * 0.12;
    const x1 = sc.x + sc.w * 0.88;
    const yb = sc.y + sc.h * 0.76;
    const H = sc.h * 0.4;
    const S = (sc.h * 0.22) / 0.10;
    const zt = st.t * S;
    const ze = st.e * S;
    const N = 100;
    const ideal = [];
    const normals = [];
    for (let i = 0; i <= N; i++) {
      const u = i / N;
      const x = x0 + (x1 - x0) * u;
      const y = yb - H * Math.pow(Math.sin(Math.PI * u), 1.35);
      ideal.push([x, y]);
    }
    for (let i = 0; i <= N; i++) {
      const a = ideal[Math.max(0, i - 1)];
      const b = ideal[Math.min(N, i + 1)];
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const l = Math.hypot(dx, dy) || 1;
      normals.push([-dy / l, dx / l]);
    }
    const plus = [];
    const minus = [];
    const sHalf = zt / 2;
    for (let i = 0; i <= N; i++) {
      plus.push([ideal[i][0] + normals[i][0] * sHalf, ideal[i][1] + normals[i][1] * sHalf]);
      minus.push([ideal[i][0] - normals[i][0] * sHalf, ideal[i][1] - normals[i][1] * sHalf]);
    }
    paintZone(ctx, plus.concat(minus.slice().reverse()), qz, { close: true });
    paintZoneLine(ctx, plus, qz);
    paintZoneLine(ctx, minus, qz);
    draw.polyline(ctx, ideal, { color: "rgba(244,236,217,0.4)", width: 1.2, dash: [5, 4], close: false });
    /* 包络圆（直径 t） */
    if (full && sHalf >= 3) {
      [0.2, 0.5, 0.8].forEach(function (u) {
        const i = Math.round(u * N);
        draw.circle(ctx, ideal[i][0] + normals[i][0] * 0, ideal[i][1], sHalf, { color: "rgba(93,214,176,0.55)", width: 1, dash: [3, 3] });
      });
    }
    const gs = [];
    let gmin = Infinity;
    let gmax = -Infinity;
    for (let i = 0; i <= N; i++) {
      const u = i / N;
      const g = 0.5 + 0.30 * Math.sin(Math.PI * 2 * u * 1.9 + 0.4) + 0.20 * Math.sin(Math.PI * 2 * u * 3.4 + 1.1) + 0.08 * Math.cos(Math.PI * 2 * u * 5.2);
      gs.push(g);
      gmin = Math.min(gmin, g);
      gmax = Math.max(gmax, g);
    }
    const devs = [];
    const act = [];
    for (let i = 0; i <= N; i++) {
      const dev = ((gs[i] - gmin) / (gmax - gmin) - 0.5) * ze;
      devs.push(dev);
      act.push([ideal[i][0] + normals[i][0] * dev, ideal[i][1] + normals[i][1] * dev]);
    }
    for (let i = 1; i <= N; i++) {
      const ok = Math.abs(devs[i - 1]) <= zt / 2 + 0.01 && Math.abs(devs[i]) <= zt / 2 + 0.01;
      ctx.save();
      ctx.strokeStyle = ok ? AMBER : RED;
      ctx.lineWidth = qz ? 2.0 : 2.3;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(act[i - 1][0], act[i - 1][1]);
      ctx.lineTo(act[i][0], act[i][1]);
      ctx.stroke();
      ctx.restore();
    }
    if (full) {
      const f = fpx(sc, 11);
      chipText(ctx, "无基准：公差带随理想轮廓浮动（两包络线之间）", sc.x + sc.w * 0.5, sc.y + fpx(sc, 13), {
        color: MINT, font: "600 " + f + "px " + FONT, border: "rgba(93,214,176,0.3)", padX: 8, padY: 2,
      });
      chipText(ctx, st.pass ? "实际轮廓" : "实际轮廓：局部超出公差带", x0, sc.y + sc.h - fpx(sc, 13), {
        color: st.pass ? AMBER : RED, font: "600 " + f + "px " + FONT, align: "left", padX: 5, padY: 2,
      });
      chipText(ctx, "理想轮廓（虚线）", x1, sc.y + sc.h - fpx(sc, 13), {
        color: "rgba(244,236,217,0.65)", font: "600 " + fpx(sc, 10) + "px " + FONT, align: "right", padX: 5, padY: 2,
      });
    }
  }

  /* 6. 面轮廓度（无基准） */
  function drawSurfaceProfile(ctx, sc, st, mode) {
    const qz = mode === "quiz-zone";
    const full = mode === "normal";
    const iso = isoMapper(sc, { cy: 0.56, sx: 0.175, sy: 0.23 });
    const S = (sc.h * 0.12) / 0.10;
    const zt = st.t * S;
    const ze = st.e * S;
    const dh = sc.h * 0.10;
    const N = 6;
    const raw = [];
    let gmin = Infinity;
    let gmax = -Infinity;
    for (let i = 0; i <= N; i++) {
      raw[i] = [];
      for (let j = 0; j <= N; j++) {
        const a = -1 + (2 * i) / N;
        const b = -1 + (2 * j) / N;
        const v = Math.sin(a * 2.1 + b * 0.8 + 0.6) + 0.55 * Math.cos(b * 2.2 - a * 0.7) + 0.3 * Math.sin(a * 1.3 - b * 1.7);
        raw[i][j] = v;
        gmin = Math.min(gmin, v);
        gmax = Math.max(gmax, v);
      }
    }
    const dom = function (i, j) {
      const a = -1 + (2 * i) / N;
      const b = -1 + (2 * j) / N;
      return dh * (1 - 0.42 * a * a - 0.30 * b * b + 0.06 * a * b);
    };
    const ZU = [];
    const ZL = [];
    const ZA = [];
    for (let i = 0; i <= N; i++) {
      ZU[i] = [];
      ZL[i] = [];
      ZA[i] = [];
      for (let j = 0; j <= N; j++) {
        const d = dom(i, j);
        ZU[i][j] = d + zt / 2;
        ZL[i][j] = d - zt / 2;
        const gn = (raw[i][j] - gmin) / (gmax - gmin);
        ZA[i][j] = d + (gn - 0.5) * ze;
      }
    }
    const A = function (i) { return -1 + (2 * i) / N; };
    const B = function (j) { return -1 + (2 * j) / N; };
    const pt = function (i, j, z) { return iso.p(A(i), B(j), z); };
    const drawSurface = function (Z, modeKind) {
      for (let i = 0; i < N; i++) {
        for (let j = 0; j < N; j++) {
          const pts = [pt(i, j, Z[i][j]), pt(i + 1, j, Z[i + 1][j]), pt(i + 1, j + 1, Z[i + 1][j + 1]), pt(i, j + 1, Z[i][j + 1])];
          let fill = zoneFill(qz);
          if (modeKind === "actual") {
            const ok = ZA[i][j] >= ZL[i][j] - 1e-6 && ZA[i][j] <= ZU[i][j] + 1e-6 && ZA[i + 1][j] >= ZL[i + 1][j] - 1e-6 && ZA[i + 1][j] <= ZU[i + 1][j] + 1e-6 && ZA[i + 1][j + 1] >= ZL[i + 1][j + 1] - 1e-6 && ZA[i + 1][j + 1] <= ZU[i + 1][j + 1] + 1e-6 && ZA[i][j + 1] >= ZL[i][j + 1] - 1e-6 && ZA[i][j + 1] <= ZU[i][j + 1] + 1e-6;
            fill = ok ? "rgba(242,184,75,0.13)" : "rgba(255,98,98,0.17)";
          }
          fillShape(ctx, pts, fill, true);
        }
      }
      const lineStyle = function () {
        if (modeKind === "actual") {
          ctx.strokeStyle = "rgba(242,184,75,0.7)";
          ctx.lineWidth = 1.3;
        } else {
          ctx.strokeStyle = qz ? ZONE_BRIGHT : ZONE_STROKE;
          ctx.lineWidth = qz ? 2.0 : 1.2;
          if (!qz) ctx.setLineDash([4, 4]);
          if (qz) {
            ctx.shadowColor = "rgba(93,214,176,0.9)";
            ctx.shadowBlur = 12;
          }
        }
      };
      ctx.save();
      lineStyle();
      for (let i = 0; i <= N; i++) {
        ctx.beginPath();
        for (let j = 0; j <= N; j++) {
          const p = pt(i, j, Z[i][j]);
          if (j === 0) ctx.moveTo(p[0], p[1]);
          else ctx.lineTo(p[0], p[1]);
        }
        ctx.stroke();
      }
      for (let j = 0; j <= N; j++) {
        ctx.beginPath();
        for (let i = 0; i <= N; i++) {
          const p = pt(i, j, Z[i][j]);
          if (i === 0) ctx.moveTo(p[0], p[1]);
          else ctx.lineTo(p[0], p[1]);
        }
        ctx.stroke();
      }
      ctx.restore();
    };
    drawSurface(ZL, "zone");
    drawSurface(ZU, "zone");
    drawSurface(ZA, "actual");
    /* 实际网格线覆盖为逐段着色 */
    const inBand = function (i, j) { return ZA[i][j] >= ZL[i][j] - 1e-6 && ZA[i][j] <= ZU[i][j] + 1e-6; };
    for (let i = 0; i <= N; i++) {
      for (let j = 0; j < N; j++) {
        const a = pt(i, j, ZA[i][j]);
        const b = pt(i, j + 1, ZA[i][j + 1]);
        const ok = inBand(i, j) && inBand(i, j + 1);
        ctx.save();
        ctx.strokeStyle = ok ? AMBER : RED;
        ctx.lineWidth = ok ? 1.7 : 2.2;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(a[0], a[1]);
        ctx.lineTo(b[0], b[1]);
        ctx.stroke();
        ctx.restore();
      }
    }
    for (let j = 0; j <= N; j++) {
      for (let i = 0; i < N; i++) {
        const a = pt(i, j, ZA[i][j]);
        const b = pt(i + 1, j, ZA[i + 1][j]);
        const ok = inBand(i, j) && inBand(i + 1, j);
        ctx.save();
        ctx.strokeStyle = ok ? AMBER : RED;
        ctx.lineWidth = ok ? 1.7 : 2.2;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(a[0], a[1]);
        ctx.lineTo(b[0], b[1]);
        ctx.stroke();
        ctx.restore();
      }
    }
    if (full) {
      const f = fpx(sc, 11);
      chipText(ctx, "无基准：公差带随理想轮廓面浮动（两包络面之间）", sc.x + sc.w * 0.5, sc.y + fpx(sc, 13), {
        color: MINT, font: "600 " + f + "px " + FONT, border: "rgba(93,214,176,0.3)", padX: 8, padY: 2,
      });
      chipText(ctx, st.pass ? "实际轮廓面" : "实际轮廓面：局部超出公差带", sc.x + 6, sc.y + sc.h - fpx(sc, 13), {
        color: st.pass ? AMBER : RED, font: "600 " + f + "px " + FONT, align: "left", padX: 5, padY: 2,
      });
    }
  }

  /* 7. 平行度（面对基准面） */
  function drawParallelism(ctx, sc, st, mode) {
    const qz = mode === "quiz-zone";
    const full = mode === "normal";
    const iso = isoMapper(sc, { cy: 0.70, sx: 0.18, sy: 0.25 });
    const S = (sc.h * 0.12) / 0.10;
    const zt = st.t * S;
    const ze = st.e * S;
    const z0 = sc.h * 0.24;
    const quad = function (z) { return [iso.p(-1, -1, z), iso.p(1, -1, z), iso.p(1, 1, z), iso.p(-1, 1, z)]; };
    /* 基准平面 A */
    fillShape(ctx, quad(0), "rgba(182,156,255,0.13)", true);
    paintZoneLine(ctx, quad(0), false, { close: true, color: "rgba(182,156,255,0.8)", width: 1.6, dash: [7, 4] });
    /* 公差带：两平行于基准的平面 */
    [-zt / 2, zt / 2].forEach(function (dz) { paintZone(ctx, quad(z0 + dz), qz, { close: true }); });
    ctx.save();
    ctx.strokeStyle = qz ? ZONE_BRIGHT : "rgba(93,214,176,0.5)";
    ctx.lineWidth = 1;
    if (!qz) ctx.setLineDash([3, 4]);
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(function (c) {
      const a = iso.p(c[0], c[1], z0 - zt / 2);
      const b = iso.p(c[0], c[1], z0 + zt / 2);
      ctx.beginPath();
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(b[0], b[1]);
      ctx.stroke();
    });
    ctx.restore();
    /* 实际被测平面：绕 b 方向倾斜，高低差 = e */
    const zAt = function (a) { return z0 + a * (ze / 2); };
    const actual = [iso.p(-1, -1, zAt(-1)), iso.p(1, -1, zAt(1)), iso.p(1, 1, zAt(1)), iso.p(-1, 1, zAt(-1))];
    fillShape(ctx, actual, "rgba(242,184,75,0.15)", true);
    const insideZ = function (z) { return z >= z0 - zt / 2 - 1e-6 && z <= z0 + zt / 2 + 1e-6; };
    const edge = function (p, q) {
      const ok = insideZ(p[2]) && insideZ(q[2]);
      ctx.save();
      ctx.strokeStyle = ok ? AMBER : RED;
      ctx.lineWidth = 2.2;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(p[0], p[1]);
      ctx.lineTo(q[0], q[1]);
      ctx.stroke();
      ctx.restore();
    };
    edge(iso.p(-1, -1, zAt(-1)), iso.p(1, -1, zAt(1)));
    edge(iso.p(1, -1, zAt(1)), iso.p(1, 1, zAt(1)));
    edge(iso.p(1, 1, zAt(1)), iso.p(-1, 1, zAt(-1)));
    edge(iso.p(-1, 1, zAt(-1)), iso.p(-1, -1, zAt(-1)));
    /* 基准标记 A */
    const lc = iso.p(-1, 1, 0);
    datumChip(ctx, "A", lc[0] - 15, lc[1]);
    if (full) {
      const f = fpx(sc, 11);
      chipText(ctx, "公差带：平行于基准平面 A 的两平行平面之间", sc.x + sc.w * 0.5, sc.y + fpx(sc, 13), {
        color: MINT, font: "600 " + f + "px " + FONT, border: "rgba(93,214,176,0.3)", padX: 8, padY: 2,
      });
      chipText(ctx, "基准平面 A", sc.x + 6, sc.y + sc.h - fpx(sc, 13), {
        color: PURPLE, font: "600 " + fpx(sc, 10.5) + "px " + FONT, align: "left", padX: 5, padY: 2,
      });
      chipText(ctx, st.pass ? "实际被测平面" : "实际被测平面：高低差超出公差带", sc.x + sc.w - 6, sc.y + sc.h - fpx(sc, 13), {
        color: st.pass ? AMBER : RED, font: "600 " + f + "px " + FONT, align: "right", padX: 5, padY: 2,
      });
    }
  }

  /* 8. 垂直度（面对基准面） */
  function drawPerpendicularity(ctx, sc, st, mode) {
    const qz = mode === "quiz-zone";
    const full = mode === "normal";
    const yD = sc.y + sc.h * 0.82;
    const xL = sc.x + sc.w * 0.14;
    const xR = sc.x + sc.w * 0.86;
    const x0 = sc.x + sc.w * 0.58;
    const yT = sc.y + sc.h * 0.16;
    // 位置度公差值 t 的量程到 0.30 mm，按此定标，使最大公差带仍落在图板内。
    const S = (sc.w * 0.16) / 0.30;
    const zt = st.t * S;
    const ze = st.e * S;
    /* 基准平面 A */
    ctx.save();
    ctx.strokeStyle = "rgba(182,156,255,0.9)";
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(xL, yD);
    ctx.lineTo(xR, yD);
    ctx.stroke();
    ctx.strokeStyle = "rgba(182,156,255,0.4)";
    ctx.lineWidth = 1.2;
    const hs = Math.max(8, sc.h * 0.045);
    for (let x = xL + 4; x < xR; x += hs * 1.5) {
      ctx.beginPath();
      ctx.moveTo(x, yD + 1);
      ctx.lineTo(x - hs * 0.7, yD + hs * 0.8);
      ctx.stroke();
    }
    ctx.restore();
    /* 公差带 */
    ctx.save();
    ctx.fillStyle = zoneFill(qz);
    ctx.fillRect(x0 - zt / 2, yT, Math.max(1, zt), yD - yT);
    ctx.restore();
    [-zt / 2, zt / 2].forEach(function (dz) {
      paintZoneLine(ctx, [[x0 + dz, yT], [x0 + dz, yD]], qz);
    });
    /* 实际被测面 */
    const N = 44;
    const raws = [];
    let rmin = Infinity;
    let rmax = -Infinity;
    for (let i = 0; i <= N; i++) {
      const u = i / N;
      const v = u + 0.08 * Math.sin(Math.PI * 2 * u + 0.4);
      raws.push(v);
      rmin = Math.min(rmin, v);
      rmax = Math.max(rmax, v);
    }
    const prev = { x: 0, y: 0, ok: true };
    for (let i = 0; i <= N; i++) {
      const u = i / N;
      const fx = (raws[i] - rmin) / (rmax - rmin) - 0.5;
      const x = x0 + fx * ze;
      const y = yD - u * (yD - yT);
      if (i > 0) {
        const ok = Math.abs(x - x0) <= zt / 2 + 0.01 && Math.abs(prev.x - x0) <= zt / 2 + 0.01;
        ctx.save();
        ctx.strokeStyle = ok ? AMBER : RED;
        ctx.lineWidth = qz ? 2.1 : 2.5;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(prev.x, prev.y);
        ctx.lineTo(x, y);
        ctx.stroke();
        ctx.restore();
      }
      prev.x = x;
      prev.y = y;
    }
    /* 直角标记 */
    const sq = Math.max(10, sc.h * 0.04);
    ctx.save();
    ctx.strokeStyle = qz ? ZONE_BRIGHT : "rgba(244,236,217,0.6)";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(x0 - sq, yD);
    ctx.lineTo(x0 - sq, yD - sq);
    ctx.lineTo(x0, yD - sq);
    ctx.stroke();
    ctx.restore();
    datumChip(ctx, "A", xL + 16, yD + 18);
    if (full) {
      const f = fpx(sc, 11);
      chipText(ctx, "公差带：垂直于基准平面 A 的两平行平面之间", sc.x + 6, sc.y + fpx(sc, 13), {
        color: MINT, font: "600 " + f + "px " + FONT, align: "left", border: "rgba(93,214,176,0.3)", padX: 8, padY: 2,
      });
      chipText(ctx, "基准平面 A", xL, sc.y + sc.h - fpx(sc, 13), {
        color: PURPLE, font: "600 " + fpx(sc, 10.5) + "px " + FONT, align: "left", padX: 5, padY: 2,
      });
      chipText(ctx, st.pass ? "实际被测平面" : "实际被测平面：局部超出公差带", xR, sc.y + sc.h - fpx(sc, 13), {
        color: st.pass ? AMBER : RED, font: "600 " + f + "px " + FONT, align: "right", padX: 5, padY: 2,
      });
    }
  }

  /* 9. 倾斜度（与基准成理论正确角度 45°） */
  function drawAngularity(ctx, sc, st, mode) {
    const qz = mode === "quiz-zone";
    const full = mode === "normal";
    const yD = sc.y + sc.h * 0.82;
    const xL = sc.x + sc.w * 0.10;
    const xR = sc.x + sc.w * 0.82;
    const ax = sc.x + sc.w * 0.30;
    const yT = sc.y + sc.h * 0.16;
    const S = (sc.h * 0.20) / 0.10;
    const zt = st.t * S;
    const ze = st.e * S;
    ctx.save();
    ctx.strokeStyle = "rgba(182,156,255,0.9)";
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(xL, yD);
    ctx.lineTo(xR, yD);
    ctx.stroke();
    ctx.strokeStyle = "rgba(182,156,255,0.4)";
    ctx.lineWidth = 1.2;
    const hs = Math.max(8, sc.h * 0.045);
    for (let x = xL + 4; x < xR; x += hs * 1.5) {
      ctx.beginPath();
      ctx.moveTo(x, yD + 1);
      ctx.lineTo(x - hs * 0.7, yD + hs * 0.8);
      ctx.stroke();
    }
    ctx.restore();
    const c45 = Math.SQRT1_2;
    const L = (yD - yT) / c45;
    const dir = [c45, -c45];
    const nor = [c45, c45];
    const at = function (u, off) {
      return [ax + dir[0] * L * u + nor[0] * off, yD + dir[1] * L * u + nor[1] * off];
    };
    const N = 50;
    const plus = [];
    const minus = [];
    for (let i = 0; i <= N; i++) {
      const u = i / N;
      plus.push(at(u, zt / 2));
      minus.push(at(u, -zt / 2));
    }
    paintZone(ctx, plus.concat(minus.slice().reverse()), qz, { close: true });
    paintZoneLine(ctx, plus, qz);
    paintZoneLine(ctx, minus, qz);
    draw.dashed(ctx, ax, yD, at(1, 0)[0], at(1, 0)[1], { color: "rgba(244,236,217,0.35)", width: 1.2, dash: [5, 4] });
    const gs = [];
    let gmin = Infinity;
    let gmax = -Infinity;
    for (let i = 0; i <= N; i++) {
      const u = i / N;
      const g = 0.5 + 0.34 * Math.sin(Math.PI * 2 * u * 1.1 + 0.4) + 0.18 * Math.sin(Math.PI * 2 * u * 2.8 + 1.0);
      gs.push(g);
      gmin = Math.min(gmin, g);
      gmax = Math.max(gmax, g);
    }
    const pts = [];
    for (let i = 0; i <= N; i++) {
      const off = ((gs[i] - gmin) / (gmax - gmin) - 0.5) * ze;
      pts.push({ p: at(i / N, off), off: off });
    }
    for (let i = 1; i <= N; i++) {
      const ok = Math.abs(pts[i - 1].off) <= zt / 2 + 0.01 && Math.abs(pts[i].off) <= zt / 2 + 0.01;
      ctx.save();
      ctx.strokeStyle = ok ? AMBER : RED;
      ctx.lineWidth = qz ? 2.0 : 2.4;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(pts[i - 1].p[0], pts[i - 1].p[1]);
      ctx.lineTo(pts[i].p[0], pts[i].p[1]);
      ctx.stroke();
      ctx.restore();
    }
    /* 45° 角度弧 */
    const ar = Math.max(24, sc.h * 0.11);
    ctx.save();
    ctx.strokeStyle = "rgba(244,236,217,0.55)";
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.arc(ax, yD, ar, -Math.PI / 4, 0);
    ctx.stroke();
    ctx.restore();
    text(ctx, "45°", ax + Math.cos(-Math.PI / 8) * (ar + 15), yD + Math.sin(-Math.PI / 8) * (ar + 15), {
      color: "rgba(244,236,217,0.8)", font: "700 " + fpx(sc, 11) + "px " + MONO, align: "center",
    });
    datumChip(ctx, "A", xL + 16, yD + 18);
    if (full) {
      const f = fpx(sc, 11);
      chipText(ctx, "公差带：与基准平面 A 成理论正确角度 45° 的两平行平面之间", sc.x + 6, sc.y + fpx(sc, 13), {
        color: MINT, font: "600 " + f + "px " + FONT, align: "left", border: "rgba(93,214,176,0.3)", padX: 8, padY: 2,
      });
      chipText(ctx, "基准平面 A", xL, sc.y + sc.h - fpx(sc, 13), {
        color: PURPLE, font: "600 " + fpx(sc, 10.5) + "px " + FONT, align: "left", padX: 5, padY: 2,
      });
      chipText(ctx, st.pass ? "实际被测斜面" : "实际被测斜面：局部超出公差带", xR, sc.y + sc.h - fpx(sc, 13), {
        color: st.pass ? AMBER : RED, font: "600 " + f + "px " + FONT, align: "right", padX: 5, padY: 2,
      });
    }
  }

  /* 10. 同轴度（被测轴线对基准轴线） */
  function drawCoaxiality(ctx, sc, st, mode) {
    const qz = mode === "quiz-zone";
    const full = mode === "normal";
    const cy = sc.y + sc.h * 0.5;
    const xL0 = sc.x + sc.w * 0.09;
    const xL1 = sc.x + sc.w * 0.40;
    const xM0 = xL1;
    const xM1 = sc.x + sc.w * 0.87;
    const Rd = Math.min(sc.h * 0.22, sc.w * 0.12);
    const Rm = Rd * 0.72;
    const depth = 0.28;
    const S = (sc.h * 0.18) / 0.10;
    const zt = st.t * S;
    const ze = st.e * S;
    /* 基准圆柱 */
    ctx.save();
    ctx.fillStyle = "rgba(169,187,180,0.16)";
    ctx.fillRect(xL0, cy - Rd, xL1 - xL0, Rd * 2);
    ctx.strokeStyle = "rgba(244,236,217,0.45)";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(xL0, cy - Rd);
    ctx.lineTo(xL1, cy - Rd);
    ctx.moveTo(xL0, cy + Rd);
    ctx.lineTo(xL1, cy + Rd);
    ctx.stroke();
    ctx.restore();
    ellipseStroke(ctx, xL0, cy, Rd * depth, Rd, "rgba(244,236,217,0.4)", 1.4);
    ellipseStroke(ctx, xL1, cy, Rd * depth, Rd, "rgba(244,236,217,0.4)", 1.4);
    /* 基准轴线 */
    draw.dashed(ctx, xL0 - 8, cy, xM1 + 8, cy, { color: "rgba(182,156,255,0.9)", width: 1.5, dash: [8, 4, 2, 4] });
    /* 公差带：直径 t、与基准轴线同轴的圆柱 */
    paintZone(ctx, [[xM0, cy - zt / 2], [xM1, cy - zt / 2], [xM1, cy + zt / 2], [xM0, cy + zt / 2]], qz, { close: true });
    ctx.save();
    ctx.strokeStyle = qz ? ZONE_BRIGHT : "rgba(93,214,176,0.85)";
    ctx.lineWidth = qz ? 2.4 : 1.4;
    if (!qz) ctx.setLineDash([4, 4]);
    if (qz) {
      ctx.shadowColor = "rgba(93,214,176,0.95)";
      ctx.shadowBlur = 18;
    }
    ctx.beginPath();
    ctx.moveTo(xM0, cy - zt / 2);
    ctx.lineTo(xM1, cy - zt / 2);
    ctx.moveTo(xM0, cy + zt / 2);
    ctx.lineTo(xM1, cy + zt / 2);
    ctx.stroke();
    ctx.restore();
    /* 被测轴线（弓形弯曲），最大偏移 = e/2 */
    const axisY = function (s) { return cy - (0.5 - 0.5 * Math.cos(Math.PI * 2 * s)) * (ze / 2); };
    const N = 40;
    const top = [];
    const bot = [];
    const axis = [];
    for (let i = 0; i <= N; i++) {
      const s = i / N;
      const x = xM0 + s * (xM1 - xM0);
      const ay = axisY(s);
      top.push([x, ay - Rm]);
      bot.push([x, ay + Rm]);
      axis.push([x, ay]);
    }
    fillShape(ctx, top.concat(bot.slice().reverse()), "rgba(255,209,102,0.08)", true);
    const drawLineByZone = function (pts, width) {
      for (let i = 1; i <= N; i++) {
        const ok = Math.abs(pts[i - 1][1] - cy) <= zt / 2 + 0.01 && Math.abs(pts[i][1] - cy) <= zt / 2 + 0.01 && Math.abs(axis[i - 1] - cy) <= zt / 2 + 0.01 && Math.abs(axis[i] - cy) <= zt / 2 + 0.01;
        ctx.save();
        ctx.strokeStyle = ok ? AMBER : RED;
        ctx.lineWidth = width;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(pts[i - 1][0], pts[i - 1][1]);
        ctx.lineTo(pts[i][0], pts[i][1]);
        ctx.stroke();
        ctx.restore();
      }
    };
    drawLineByZone(top, 2.0);
    drawLineByZone(bot, 2.0);
    drawLineByZone(axis, 2.6);
    ellipseStroke(ctx, xM1, cy, Rm * depth, Rm, "rgba(244,236,217,0.4)", 1.3);
    datumChip(ctx, "A", xL0 - 15, cy);
    if (full) {
      const f = fpx(sc, 11);
      chipText(ctx, "公差带：直径 t、与基准轴线同轴的圆柱", sc.x + sc.w * 0.5, sc.y + fpx(sc, 13), {
        color: MINT, font: "600 " + f + "px " + FONT, border: "rgba(93,214,176,0.3)", padX: 8, padY: 2,
      });
      chipText(ctx, "基准轴线 A", sc.x + 6, sc.y + sc.h - fpx(sc, 13), {
        color: PURPLE, font: "600 " + fpx(sc, 10.5) + "px " + FONT, align: "left", padX: 5, padY: 2,
      });
      chipText(ctx, st.pass ? "被测轴线（弓形弯曲）" : "被测轴线：局部超出公差带", sc.x + sc.w - 6, sc.y + sc.h - fpx(sc, 13), {
        color: st.pass ? AMBER : RED, font: "600 " + f + "px " + FONT, align: "right", padX: 5, padY: 2,
      });
    }
  }

  /* 11. 对称度（槽中心面对基准中心平面） */
  function drawSymmetry(ctx, sc, st, mode) {
    const qz = mode === "quiz-zone";
    const full = mode === "normal";
    const cx = sc.x + sc.w * 0.5;
    const bx0 = cx - sc.w * 0.21;
    const bx1 = cx + sc.w * 0.21;
    const by0 = sc.y + sc.h * 0.16;
    const by1 = sc.y + sc.h * 0.84;
    const S = (sc.w * 0.16) / 0.10;
    const zt = st.t * S;
    const ze = st.e * S;
    const delta = ze / 2;
    /* 被测件（带槽的块体） */
    draw.box(ctx, bx0, by0, bx1 - bx0, by1 - by0, { radius: 9, fill: "rgba(169,187,180,0.14)", stroke: "rgba(244,236,217,0.38)", width: 1.6 });
    /* 公差带：相对基准中心平面 A 对称 */
    ctx.save();
    ctx.fillStyle = zoneFill(qz);
    ctx.fillRect(cx - zt / 2, by0, Math.max(1, zt), by1 - by0);
    ctx.restore();
    paintZoneLine(ctx, [[cx - zt / 2, by0], [cx - zt / 2, by1]], qz);
    paintZoneLine(ctx, [[cx + zt / 2, by0], [cx + zt / 2, by1]], qz);
    /* 槽（通槽，中心面偏移 e/2） */
    const ws = Math.max(8, sc.w * 0.055);
    const sx0 = cx + delta - ws / 2;
    const sy0 = by0 + Math.min(26, (by1 - by0) * 0.12);
    const sy1 = by1 - Math.min(26, (by1 - by0) * 0.12);
    draw.box(ctx, sx0, sy0, ws, sy1 - sy0, { radius: ws / 2, fill: "rgba(9,22,18,0.92)", stroke: AMBER, width: st.pass ? 1.6 : 1.6 });
    /* 基准中心平面 A（紫色点画线）与 A 标记 */
    draw.dashed(ctx, cx, by0 - 12, cx, by1 + 8, { color: "rgba(182,156,255,0.95)", width: 1.5, dash: [9, 4, 2, 4] });
    datumChip(ctx, "A", cx, by0 - 14);
    /* 被测槽中心平面 */
    ctx.save();
    ctx.strokeStyle = st.pass ? AMBER : RED;
    ctx.lineWidth = 2.2;
    ctx.setLineDash([7, 4, 2, 4]);
    ctx.beginPath();
    ctx.moveTo(cx + delta, by0 - 4);
    ctx.lineTo(cx + delta, by1 + 4);
    ctx.stroke();
    ctx.restore();
    if (full) {
      const f = fpx(sc, 11);
      chipText(ctx, "公差带：相对基准中心平面 A 对称配置的两平行平面之间", sc.x + sc.w * 0.5, sc.y + fpx(sc, 13), {
        color: MINT, font: "600 " + f + "px " + FONT, border: "rgba(93,214,176,0.3)", padX: 8, padY: 2,
      });
      chipText(ctx, "基准中心平面 A", sc.x + 6, sc.y + sc.h - fpx(sc, 13), {
        color: PURPLE, font: "600 " + fpx(sc, 10.5) + "px " + FONT, align: "left", padX: 5, padY: 2,
      });
      chipText(ctx, st.pass ? "被测槽中心平面" : "被测槽中心平面：偏出公差带", sc.x + sc.w - 6, sc.y + sc.h - fpx(sc, 13), {
        color: st.pass ? AMBER : RED, font: "600 " + f + "px " + FONT, align: "right", padX: 5, padY: 2,
      });
    }
  }

  /* 12. 位置度（圆孔中心的理论正确位置） */
  function drawPosition(ctx, sc, st, mode) {
    const qz = mode === "quiz-zone";
    const full = mode === "normal";
    const px0 = sc.x + sc.w * 0.28;
    const px1 = sc.x + sc.w * 0.9;
    const py0 = sc.y + sc.h * 0.14;
    const py1 = sc.y + sc.h * 0.78;
    const Rh = Math.min(sc.w * 0.085, sc.h * 0.16);
    const hx = px0 + (px1 - px0) * 0.36;
    const hy = py0 + (py1 - py0) * 0.42;
    const S = (sc.w * 0.16) / 0.10;
    const zt = st.t * S;
    const ze = st.e * S;
    const delta = ze / 2;
    const ox = hx + delta * 0.8;
    const oy = hy - delta * 0.6;
    /* 板料 */
    draw.box(ctx, px0 + 5, py0 + 7, px1 - px0, py1 - py0, { radius: 10, fill: "rgba(0,0,0,0.22)", stroke: null });
    draw.box(ctx, px0, py0, px1 - px0, py1 - py0, { radius: 10, fill: "rgba(169,187,180,0.14)", stroke: "rgba(244,236,217,0.38)", width: 1.6 });
    /* 基准边 A（下边）、B（左边） */
    ctx.save();
    ctx.strokeStyle = "rgba(182,156,255,0.95)";
    ctx.lineWidth = 2.6;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(px0 + 8, py1);
    ctx.lineTo(px1 - 8, py1);
    ctx.moveTo(px0, py0 + 8);
    ctx.lineTo(px0, py1 - 8);
    ctx.stroke();
    ctx.restore();
    datumChip(ctx, "A", (px0 + px1) / 2, py1 + 16);
    datumChip(ctx, "B", px0 - 16, (py0 + py1) / 2);
    /* 理论正确尺寸（方框） */
    if (full) {
      const f = fpx(sc, 10);
      const bx = hx + Rh + 22;
      draw.dashed(ctx, bx, py1, bx, hy, { color: "rgba(244,236,217,0.4)", width: 1, dash: [3, 3] });
      draw.dashed(ctx, px0, hy - Rh - 20, hx, hy - Rh - 20, { color: "rgba(244,236,217,0.4)", width: 1, dash: [3, 3] });
      drawBoxed(ctx, "40", (px0 + hx) / 2, hy - Rh - 20, f);
      drawBoxed(ctx, "25", bx + 22, (hy + py1) / 2, f);
    }
    /* 公差带圆 + 理想孔 + 实际孔 */
    ctx.save();
    ctx.beginPath();
    ctx.arc(hx, hy, Math.max(2, zt / 2), 0, Math.PI * 2);
    ctx.fillStyle = zoneFill(qz);
    ctx.fill();
    ctx.restore();
    ellipseStroke(ctx, hx, hy, Math.max(2, zt / 2), Math.max(2, zt / 2), qz ? ZONE_BRIGHT : ZONE_STROKE, qz ? 2.6 : 1.7, qz ? null : [5, 4]);
    if (qz) {
      ctx.save();
      ctx.shadowColor = "rgba(93,214,176,0.95)";
      ctx.shadowBlur = 18;
      ellipseStroke(ctx, hx, hy, Math.max(2, zt / 2), Math.max(2, zt / 2), ZONE_BRIGHT, 2.4);
      ctx.restore();
    }
    ellipseStroke(ctx, hx, hy, Rh, Rh, "rgba(244,236,217,0.5)", 1.3, [5, 4]);
    draw.circle(ctx, ox, oy, Rh, { fill: "rgba(255,122,69,0.14)", color: st.pass ? AMBER : RED, width: 2.2 });
    draw.circle(ctx, hx, hy, 2.4, { fill: "rgba(244,236,217,0.85)", stroke: false });
    draw.circle(ctx, ox, oy, 2.6, { fill: st.pass ? AMBER : RED, stroke: false });
    draw.dashed(ctx, hx, hy, ox, oy, { color: "rgba(244,236,217,0.55)", width: 1.2, dash: [3, 3] });
    if (full) {
      const f = fpx(sc, 11);
      chipText(ctx, "公差带：以理论正确位置为圆心、直径 t 的圆", sc.x + 6, sc.y + fpx(sc, 13), {
        color: MINT, font: "600 " + f + "px " + FONT, align: "left", border: "rgba(93,214,176,0.3)", padX: 8, padY: 2,
      });
      chipText(ctx, st.pass ? "实际孔（中心在公差带内）" : "实际孔：中心偏出公差带", px1, sc.y + sc.h - fpx(sc, 13), {
        color: st.pass ? AMBER : RED, font: "600 " + f + "px " + FONT, align: "right", padX: 5, padY: 2,
      });
    }
  }

  function drawBoxed(ctx, s, x, y, fs) {
    ctx.save();
    ctx.font = "700 " + fs + "px " + MONO;
    const w = ctx.measureText(s).width + 10;
    ctx.strokeStyle = "rgba(244,236,217,0.6)";
    ctx.lineWidth = 1.2;
    ctx.strokeRect(x - w / 2, y - fs * 0.75, w, fs * 1.5);
    ctx.fillStyle = "rgba(244,236,217,0.85)";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(s, x, y + 0.5);
    ctx.restore();
  }

  /* 13. 径向圆跳动 */
  function drawRunout(ctx, sc, st, mode) {
    const qz = mode === "quiz-zone";
    const full = mode === "normal";
    const cx = sc.x + sc.w * 0.44;
    const cy = sc.y + sc.h * 0.54;
    const R0 = Math.min(sc.w * 0.22, sc.h * 0.28);
    const S = (R0 * 0.26) / 0.10;
    const zt = st.t * S;
    const ze = st.e * S;
    const rIn = Math.max(2, R0 - zt / 2);
    const rOut = R0 + zt / 2;
    const delta = ze / 2;
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, rOut, 0, Math.PI * 2);
    ctx.arc(cx, cy, rIn, 0, Math.PI * 2, true);
    ctx.fillStyle = zoneFill(qz);
    ctx.fill("evenodd");
    ctx.restore();
    [rOut, rIn].forEach(function (r) {
      ellipseStroke(ctx, cx, cy, r, r, qz ? ZONE_BRIGHT : ZONE_STROKE, qz ? 2.6 : 1.6, qz ? null : [5, 4]);
    });
    const ox = cx;
    const oy = cy - delta;
    /* 实际圆（圆心偏离 e/2） */
    ctx.save();
    ctx.beginPath();
    ctx.arc(ox, oy, R0, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(255,209,102,0.09)";
    ctx.fill();
    ctx.restore();
    const N = 120;
    for (let i = 0; i < N; i++) {
      const a1 = (i / N) * Math.PI * 2;
      const a2 = ((i + 1) / N) * Math.PI * 2;
      const x1 = ox + Math.cos(a1) * R0;
      const y1 = oy + Math.sin(a1) * R0;
      const x2 = ox + Math.cos(a2) * R0;
      const y2 = oy + Math.sin(a2) * R0;
      const d1 = Math.hypot(x1 - cx, y1 - cy);
      const d2 = Math.hypot(x2 - cx, y2 - cy);
      const ok = d1 >= rIn - 0.01 && d1 <= rOut + 0.01 && d2 >= rIn - 0.01 && d2 <= rOut + 0.01;
      ctx.save();
      ctx.strokeStyle = ok ? AMBER : RED;
      ctx.lineWidth = qz ? 2.0 : 2.4;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      ctx.restore();
    }
    /* 基准轴线中心标记 + A */
    draw.dashed(ctx, cx - R0 - 18, cy, cx + R0 + 18, cy, { color: "rgba(182,156,255,0.55)", width: 1, dash: [7, 4, 2, 4] });
    draw.dashed(ctx, cx, cy - R0 - 18, cx, cy + R0 + 18, { color: "rgba(182,156,255,0.55)", width: 1, dash: [7, 4, 2, 4] });
    datumChip(ctx, "A", cx - R0 - 30, cy);
    /* 指示表 */
    drawDial(ctx, ox, oy - R0, lscale(sc), CREAM);
    /* 回转箭头 */
    arcArrow(ctx, cx, cy, R0 + Math.min(36, sc.h * 0.09), Math.PI * 0.62, Math.PI * 0.42, "rgba(244,236,217,0.6)", 1.8);
    if (full) {
      const f = fpx(sc, 11);
      chipText(ctx, "任一测量平面内：两同心圆之间（测量若干截面取最大值）", sc.x + sc.w * 0.5, sc.y + fpx(sc, 13), {
        color: MINT, font: "600 " + f + "px " + FONT, border: "rgba(93,214,176,0.3)", padX: 8, padY: 2,
      });
      chipText(ctx, st.pass ? "实际圆（单个截面）" : "实际圆：局部超出公差带", sc.x + 6, sc.y + sc.h - fpx(sc, 13), {
        color: st.pass ? AMBER : RED, font: "600 " + f + "px " + FONT, align: "left", padX: 5, padY: 2,
      });
      chipText(ctx, "基准轴线 A", sc.x + sc.w - 6, sc.y + sc.h - fpx(sc, 13), {
        color: PURPLE, font: "600 " + fpx(sc, 10.5) + "px " + FONT, align: "right", padX: 5, padY: 2,
      });
    }
  }

  /* 14. 径向全跳动 */
  function drawTotalRunout(ctx, sc, st, mode) {
    const qz = mode === "quiz-zone";
    const full = mode === "normal";
    const cy = sc.y + sc.h * 0.52;
    const xL = sc.x + sc.w * 0.12;
    const xR = sc.x + sc.w * 0.84;
    const R0 = Math.min(sc.h * 0.2, sc.w * 0.16);
    const len = xR - xL;
    const S = (R0 * 0.26) / 0.10;
    const zt = st.t * S;
    const ze = st.e * S;
    const k = lscale(sc);
    /* 公差带：上下两条圆筒壁（侧视） */
    ctx.save();
    ctx.fillStyle = zoneFill(qz);
    ctx.fillRect(xL, cy - (R0 + zt / 2), len, zt);
    ctx.fillRect(xL, cy + (R0 - zt / 2), len, zt);
    ctx.restore();
    /* 实际轮廓数据 */
    const N = 80;
    const raw = [];
    let gmin = Infinity;
    let gmax = -Infinity;
    for (let i = 0; i <= N; i++) {
      const s = i / N;
      const v = 0.55 * Math.sin(Math.PI * 2 * s * 0.85 + 0.5) + 0.3 * Math.sin(Math.PI * 2 * s * 2.1 + 1.2) + 0.15 * Math.cos(Math.PI * 2 * s * 3.4);
      raw.push(v);
      gmin = Math.min(gmin, v);
      gmax = Math.max(gmax, v);
    }
    const top = [];
    const bot = [];
    const devArr = [];
    for (let i = 0; i <= N; i++) {
      const x = xL + (i / N) * len;
      const dev = ((raw[i] - gmin) / (gmax - gmin) - 0.5) * ze;
      devArr.push(dev);
      top.push([x, cy - (R0 + dev)]);
      bot.push([x, cy + (R0 + dev)]);
    }
    fillShape(ctx, top.concat(bot.slice().reverse()), "rgba(169,187,180,0.14)", true);
    /* 端部椭圆 */
    ellipseStroke(ctx, xL, cy, R0 * 0.26, R0, "rgba(244,236,217,0.35)", 1.3);
    ellipseStroke(ctx, xR, cy, R0 * 0.26, R0, "rgba(244,236,217,0.35)", 1.3);
    /* 公差带边界线 */
    ctx.save();
    ctx.strokeStyle = qz ? ZONE_BRIGHT : ZONE_STROKE;
    ctx.lineWidth = qz ? 2.3 : 1.5;
    if (!qz) ctx.setLineDash([5, 4]);
    if (qz) {
      ctx.shadowColor = "rgba(93,214,176,0.95)";
      ctx.shadowBlur = 18;
    }
    [-1, 1].forEach(function (sg) {
      [-zt / 2, zt / 2].forEach(function (dz) {
        ctx.beginPath();
        ctx.moveTo(xL, cy + sg * (R0 + dz));
        ctx.lineTo(xR, cy + sg * (R0 + dz));
        ctx.stroke();
      });
    });
    ctx.restore();
    /* 实际轮廓线 */
    for (let i = 1; i <= N; i++) {
      const ok = Math.abs(devArr[i - 1]) <= zt / 2 + 0.01 && Math.abs(devArr[i]) <= zt / 2 + 0.01;
      [top, bot].forEach(function (arr) {
        ctx.save();
        ctx.strokeStyle = ok ? AMBER : RED;
        ctx.lineWidth = qz ? 2.0 : 2.4;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(arr[i - 1][0], arr[i - 1][1]);
        ctx.lineTo(arr[i][0], arr[i][1]);
        ctx.stroke();
        ctx.restore();
      });
    }
    /* 基准轴线 + A */
    draw.dashed(ctx, xL - 10, cy, xR + 10, cy, { color: "rgba(182,156,255,0.85)", width: 1.4, dash: [8, 4, 2, 4] });
    datumChip(ctx, "A", xL - 18, cy);
    /* 指示表：置于 s = 0.62 处 */
    const si = Math.round(0.62 * N);
    drawDial(ctx, top[si][0], top[si][1], k, CREAM);
    /* 连续进给箭头 */
    if (full) {
      const yFeed = cy + R0 + zt / 2 + 28 * k;
      const fx0 = xL + len * 0.18;
      const fx1 = xL + len * 0.82;
      ctx.save();
      ctx.globalAlpha = 0.75;
      draw.arrow(ctx, fx0, yFeed, fx1, yFeed, { color: "rgba(244,236,217,0.7)", width: 1.5, head: 7 });
      draw.arrow(ctx, fx1, yFeed, fx0, yFeed, { color: "rgba(244,236,217,0.7)", width: 1.5, head: 7 });
      ctx.restore();
      text(ctx, "测头沿轴向连续进给（同时回转）", (fx0 + fx1) / 2, yFeed + 14 * k, { color: "rgba(244,236,217,0.65)", font: "600 " + fpx(sc, 10) + "px " + FONT, align: "center" });
      const f = fpx(sc, 11);
      chipText(ctx, "公差带：两同轴圆柱面之间（圆筒形）", sc.x + sc.w * 0.5, sc.y + fpx(sc, 13), {
        color: MINT, font: "600 " + f + "px " + FONT, border: "rgba(93,214,176,0.3)", padX: 8, padY: 2,
      });
      chipText(ctx, st.pass ? "实际表面" : "实际表面：局部超出公差带", sc.x + 6, sc.y + sc.h - fpx(sc, 13), {
        color: st.pass ? AMBER : RED, font: "600 " + f + "px " + FONT, align: "left", padX: 5, padY: 2,
      });
      chipText(ctx, "基准轴线 A", sc.x + sc.w - 6, sc.y + sc.h - fpx(sc, 13), {
        color: PURPLE, font: "600 " + fpx(sc, 10.5) + "px " + FONT, align: "right", padX: 5, padY: 2,
      });
    }
  }

  /* ───────────── 标注框与图例 ───────────── */

  function drawFrame(ctx, item, x, y, opts) {
    const o = opts || {};
    const h = o.h || 30;
    const valueText = o.valueText != null ? o.valueText : (o.value != null ? o.value.toFixed(3) : "0.050");
    ctx.save();
    ctx.font = "600 " + Math.round(h * 0.48) + "px " + MONO;
    const vw = Math.max(h * 1.55, ctx.measureText(valueText).width + h * 0.42);
    const cells = [{ type: "symbol", w: h }, { type: "value", w: vw, text: valueText }];
    (item.datum || []).forEach(function (d) { cells.push({ type: "datum", w: h * 0.9, text: d }); });
    const total = cells.reduce(function (s, c) { return s + c.w; }, 0);
    if (o.centerX != null) x = o.centerX - total / 2;
    if (o.centerY != null) y = o.centerY - h / 2;
    ctx.restore();
    const radius = Math.min(8, h * 0.18);
    ctx.save();
    draw.roundRect(ctx, x, y, total, h, radius);
    ctx.fillStyle = o.hlSymbol ? "rgba(20,34,28,0.94)" : "rgba(9,22,18,0.8)";
    ctx.fill();
    ctx.strokeStyle = o.hlSymbol ? "rgba(255,209,102,0.85)" : "rgba(244,236,217,0.55)";
    ctx.lineWidth = o.hlSymbol ? 2 : 1.4;
    if (o.hlSymbol) {
      ctx.shadowColor = "rgba(255,209,102,0.55)";
      ctx.shadowBlur = 16;
    }
    ctx.stroke();
    ctx.restore();
    let cx = x;
    cells.forEach(function (cell) {
      const ccx = cx + cell.w / 2;
      const ccy = y + h / 2;
      if (cell.type === "symbol") {
        ctx.save();
        if (o.hlSymbol) {
          draw.roundRect(ctx, cx + 2, y + 2, cell.w - 4, h - 4, Math.max(3, radius - 2));
          ctx.fillStyle = "rgba(255,209,102,0.16)";
          ctx.fill();
          ctx.shadowColor = "rgba(255,209,102,0.95)";
          ctx.shadowBlur = 24;
        }
        drawSymbol(ctx, item.symbol, ccx, ccy, cell.w * 0.66, o.hlSymbol ? "#ffe29a" : CREAM);
        ctx.restore();
      } else {
        ctx.save();
        ctx.font = cell.type === "value"
          ? "600 " + Math.round(h * 0.48) + "px " + MONO
          : "700 " + Math.round(h * 0.5) + "px " + FONT;
        ctx.fillStyle = o.hlSymbol ? "rgba(244,236,217,0.58)" : CREAM;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(cell.text, ccx, ccy + (cell.type === "value" ? 1 : 0));
        ctx.restore();
      }
      if (cell !== cells[cells.length - 1]) {
        ctx.save();
        ctx.strokeStyle = "rgba(244,236,217,0.35)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(cx + cell.w, y + 1);
        ctx.lineTo(cx + cell.w, y + h - 1);
        ctx.stroke();
        ctx.restore();
      }
      cx += cell.w;
    });
    return { x: x, y: y, w: total, h: h };
  }

  function drawLegendRow(ctx, item, x, y, compact) {
    const fs = compact ? 9.5 : 10.5;
    ctx.save();
    ctx.font = "600 " + fs + "px " + FONT;
    let cx = x;
    (item.legend || []).forEach(function (e) {
      ctx.save();
      ctx.strokeStyle = e.color;
      ctx.fillStyle = e.color;
      ctx.lineWidth = 2.2;
      ctx.lineCap = "round";
      if (e.fill) {
        ctx.fillRect(cx, y - 4, 14, 8);
      } else {
        if (e.dash) ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(cx, y);
        ctx.lineTo(cx + 16, y);
        ctx.stroke();
      }
      ctx.restore();
      cx += 21;
      ctx.fillStyle = "rgba(244,236,217,0.62)";
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(e.label, cx, y);
      cx += ctx.measureText(e.label).width + 16;
    });
    ctx.restore();
  }

  /* ───────────── 易混对比小图 ───────────── */

  function drawMini(ctx, w, h, kind) {
    ctx.clearRect(0, 0, w, h);
    if (w < 12 || h < 12) return;
    const cx = w / 2;
    const cy = h / 2;
    ctx.save();
    ctx.lineCap = "round";
    if (kind === "circularity") {
      const R = Math.min(w * 0.16, h * 0.27) + 2;
      ctx.fillStyle = "rgba(93,214,176,0.16)";
      ctx.beginPath();
      ctx.arc(cx, cy, R + 2.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(cx, cy, R - 2.4, 0, Math.PI * 2, true);
      ctx.fill("evenodd");
      ctx.strokeStyle = MINT;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.arc(cx, cy, R + 2.4, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy, R - 2.4, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = AMBER;
      ctx.lineWidth = 1.7;
      ctx.beginPath();
      for (let i = 0; i <= 72; i++) {
        const t = (i / 72) * Math.PI * 2;
        const rr = R + 2.0 * Math.sin(2 * t + 0.5);
        const x = cx + Math.cos(t) * rr;
        const y = cy + Math.sin(t) * rr;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    } else if (kind === "cylindricity") {
      const R = Math.max(3, h * 0.24);
      const x0 = w * 0.2;
      const x1 = w * 0.8;
      ctx.fillStyle = "rgba(169,187,180,0.14)";
      ctx.fillRect(x0, cy - R, x1 - x0, R * 2);
      ctx.strokeStyle = MINT;
      ctx.lineWidth = 1.1;
      ctx.setLineDash([3, 3]);
      [-1, 1].forEach(function (sg) {
        ctx.beginPath();
        ctx.moveTo(x0, cy + sg * (R + 2.2));
        ctx.lineTo(x1, cy + sg * (R + 2.2));
        ctx.moveTo(x0, cy + sg * (R - 0.4));
        ctx.lineTo(x1, cy + sg * (R - 0.4));
        ctx.stroke();
      });
      ctx.setLineDash([]);
      ctx.strokeStyle = AMBER;
      ctx.lineWidth = 1.6;
      [0, 0.5, 1].forEach(function (u) {
        const ex = x0 + (x1 - x0) * u;
        ctx.beginPath();
        ctx.ellipse(ex, cy, R * 0.28, R, 0, 0, Math.PI * 2);
        ctx.stroke();
      });
    } else if (kind === "runout") {
      const R = Math.min(w * 0.16, h * 0.27) + 1;
      ctx.strokeStyle = MINT;
      ctx.lineWidth = 1.2;
      ctx.setLineDash([3, 3]);
      [R + 2.4, R - 2.4].forEach(function (rr) {
        ctx.beginPath();
        ctx.arc(cx, cy, rr, 0, Math.PI * 2);
        ctx.stroke();
      });
      ctx.setLineDash([]);
      ctx.strokeStyle = AMBER;
      ctx.lineWidth = 1.7;
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = CREAM;
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(cx, cy - R);
      ctx.lineTo(cx, cy - R - h * 0.2);
      ctx.stroke();
      ctx.fillStyle = CREAM;
      ctx.beginPath();
      ctx.arc(cx, cy - R - h * 0.26, 2.2, 0, Math.PI * 2);
      ctx.fill();
      arcArrow(ctx, cx, cy, R + 6, Math.PI * 0.2, Math.PI * 0.52, "rgba(244,236,217,0.6)", 1.3);
    } else if (kind === "totalRunout") {
      const R = h * 0.22;
      const x0 = w * 0.16;
      const x1 = w * 0.84;
      ctx.strokeStyle = MINT;
      ctx.lineWidth = 1.1;
      ctx.setLineDash([3, 3]);
      [-1, 1].forEach(function (sg) {
        ctx.beginPath();
        ctx.moveTo(x0, cy + sg * (R + 2.4));
        ctx.lineTo(x1, cy + sg * (R + 2.4));
        ctx.stroke();
      });
      ctx.setLineDash([]);
      ctx.fillStyle = "rgba(169,187,180,0.14)";
      ctx.beginPath();
      ctx.moveTo(x0, cy - R);
      for (let i = 1; i <= 40; i++) {
        const u = i / 40;
        ctx.lineTo(x0 + u * (x1 - x0), cy - R - 1.6 * Math.sin(Math.PI * 2 * u * 0.85 + 0.5));
      }
      for (let i = 40; i >= 0; i--) {
        const u = i / 40;
        ctx.lineTo(x0 + u * (x1 - x0), cy + R + 1.6 * Math.sin(Math.PI * 2 * u * 0.85 + 0.5));
      }
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = AMBER;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      for (let i = 0; i <= 40; i++) {
        const u = i / 40;
        const x = x0 + u * (x1 - x0);
        const y = cy - R - 1.6 * Math.sin(Math.PI * 2 * u * 0.85 + 0.5);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.strokeStyle = CREAM;
      ctx.lineWidth = 1.2;
      const mx = x0 + (x1 - x0) * 0.6;
      ctx.beginPath();
      ctx.moveTo(mx, cy - R - 2);
      ctx.lineTo(mx, cy - R - h * 0.32);
      ctx.stroke();
      ctx.fillStyle = CREAM;
      ctx.beginPath();
      ctx.arc(mx, cy - R - h * 0.38, 2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  /* ───────────── 14 项数据 ───────────── */

  const ITEMS = [
    {
      key: "straightness",
      name: "直线度",
      group: "形状",
      symbol: "straightness",
      datum: [],
      qmode: "zone",
      t: 0.02,
      defaultE: 0.01,
      zone: "给定平面内：距离为公差值 t 的两平行直线之间的区域；任意方向上：直径为公差值 t 的圆柱面内的区域。",
      keyText: "只限制被测要素本身的形状，无基准。本图展示给定平面内的素线直线度：实际素线必须落在两条平行直线之间。",
      legend: [{ label: "实际素线", color: AMBER }, { label: "公差带", color: MINT, dash: true }],
      draw: drawStraightness,
    },
    {
      key: "flatness",
      name: "平面度",
      group: "形状",
      symbol: "flatness",
      datum: [],
      qmode: "zone",
      t: 0.03,
      defaultE: 0.02,
      zone: "距离为公差值 t 的两平行平面之间的区域。",
      keyText: "只控制被测平面的形状误差，不控制它相对其他要素的方向或位置；无基准。实际表面必须落在两平行平面之间。",
      legend: [{ label: "实际表面", color: AMBER }, { label: "公差带", color: MINT, dash: true }],
      draw: drawFlatness,
    },
    {
      key: "circularity",
      name: "圆度",
      group: "形状",
      symbol: "circularity",
      datum: [],
      qmode: "symbol",
      t: 0.02,
      defaultE: 0.01,
      zone: "同一正截面上半径差为公差值 t 的两同心圆之间的区域。",
      keyText: "只控制单个正截面内的形状误差；各截面分别评定，截面圆心的位置不受约束，也不要求各截面同心。",
      legend: [{ label: "实际圆", color: AMBER }, { label: "公差带", color: MINT, dash: true }],
      draw: drawCircularity,
    },
    {
      key: "cylindricity",
      name: "圆柱度",
      group: "形状",
      symbol: "cylindricity",
      datum: [],
      qmode: "zone",
      t: 0.03,
      defaultE: 0.02,
      zone: "半径差为公差值 t 的两同轴圆柱面之间的区域。",
      keyText: "控制整个圆柱面：同时限制各截面的圆度、素线的直线度和锥度等，是综合的形状公差；无基准。",
      legend: [{ label: "实际圆柱面", color: AMBER }, { label: "公差带", color: MINT, dash: true }],
      draw: drawCylindricity,
    },
    {
      key: "lineProfile",
      name: "线轮廓度",
      group: "形状",
      symbol: "lineProfile",
      datum: [],
      qmode: "symbol",
      t: 0.04,
      defaultE: 0.025,
      zone: "包络一系列直径为公差值 t 的圆的两包络线之间的区域，诸圆圆心位于理想轮廓线上。",
      keyText: "无基准时属形状公差，公差带的方向和位置是浮动的；若标注基准，则属于方向公差或位置公差。",
      legend: [{ label: "实际轮廓", color: AMBER }, { label: "公差带", color: MINT, dash: true }],
      draw: drawLineProfile,
    },
    {
      key: "surfaceProfile",
      name: "面轮廓度",
      group: "形状",
      symbol: "surfaceProfile",
      datum: [],
      qmode: "symbol",
      t: 0.02,
      defaultE: 0.01,
      zone: "包络一系列直径为公差值 t 的球的两包络面之间的区域，诸球球心位于理想轮廓面上。",
      keyText: "无基准时属形状公差，公差带随理想轮廓面浮动；若标注基准，则属于方向公差或位置公差。",
      legend: [{ label: "实际轮廓面", color: AMBER }, { label: "公差带", color: MINT, dash: true }],
      draw: drawSurfaceProfile,
    },
    {
      key: "parallelism",
      name: "平行度",
      group: "方向",
      symbol: "parallelism",
      datum: ["A"],
      qmode: "symbol",
      t: 0.05,
      defaultE: 0.03,
      zone: "距离为公差值 t、且平行于基准平面 A 的两平行平面之间的区域（面对面）。",
      keyText: "必须有基准。公差带的方向由基准 A 确定，但可沿垂直基准的方向浮动；被测表面的高低差不得超过 t。",
      legend: [{ label: "实际要素", color: AMBER }, { label: "公差带", color: MINT, dash: true }, { label: "基准", color: PURPLE, dash: true }],
      draw: drawParallelism,
    },
    {
      key: "perpendicularity",
      name: "垂直度",
      group: "方向",
      symbol: "perpendicularity",
      datum: ["A"],
      qmode: "zone",
      t: 0.05,
      defaultE: 0.03,
      zone: "距离为公差值 t、且垂直于基准平面 A 的两平行平面之间的区域（面对面）。",
      keyText: "必须有基准。被测面的公差带方向由基准 A 确定，与基准成 90°；图中直角符号表示被测方向垂直于基准。",
      legend: [{ label: "实际要素", color: AMBER }, { label: "公差带", color: MINT, dash: true }, { label: "基准", color: PURPLE, dash: true }],
      draw: drawPerpendicularity,
    },
    {
      key: "angularity",
      name: "倾斜度",
      group: "方向",
      symbol: "angularity",
      datum: ["A"],
      qmode: "symbol",
      t: 0.08,
      defaultE: 0.05,
      zone: "距离为公差值 t、且与基准平面 A 成理论正确角度（图中为 45°）的两平行平面之间的区域。",
      keyText: "必须有基准。公差带的方向由基准和理论正确角度确定，与角度公差无关；实际斜面必须落在与基准成 45° 的两平行平面之间。",
      legend: [{ label: "实际要素", color: AMBER }, { label: "公差带", color: MINT, dash: true }, { label: "基准", color: PURPLE, dash: true }],
      draw: drawAngularity,
    },
    {
      key: "coaxiality",
      name: "同轴度",
      group: "位置",
      symbol: "coaxiality",
      datum: ["A"],
      qmode: "symbol",
      t: 0.1,
      defaultE: 0.06,
      zone: "直径为公差值 t、且与基准轴线 A 同轴的圆柱面内的区域。",
      keyText: "必须有基准。公差带是以基准轴线为轴线的圆柱体（直径 t），被测轴线必须位于其中。",
      legend: [{ label: "被测轴线", color: AMBER }, { label: "公差带", color: MINT, dash: true }, { label: "基准轴线", color: PURPLE, dash: true }],
      draw: drawCoaxiality,
    },
    {
      key: "symmetry",
      name: "对称度",
      group: "位置",
      symbol: "symmetry",
      datum: ["A"],
      qmode: "zone",
      t: 0.1,
      defaultE: 0.06,
      zone: "距离为公差值 t、且相对于基准中心平面 A 对称配置的两平行平面之间的区域。",
      keyText: "必须有基准。公差带以基准中心平面 A 为对称中心；被测槽的中心平面必须位于宽度为 t 的对称带内。",
      legend: [{ label: "被测中心平面", color: AMBER }, { label: "公差带", color: MINT, dash: true }, { label: "基准中心平面", color: PURPLE, dash: true }],
      draw: drawSymmetry,
    },
    {
      key: "position",
      name: "位置度",
      group: "位置",
      symbol: "position",
      datum: ["A", "B"],
      qmode: "symbol",
      t: 0.3,
      defaultE: 0.18,
      zone: "本例为点的位置度，标注基准 A、B：直径为公差值 t、且以基准 A、B 所确定的理论正确位置（由理论正确尺寸 40、25 标注）为中心的圆内的区域。",
      keyText: "本例位置度标注了基准 A、B，公差带中心由基准确定的理论正确位置给出，理论正确位置由理论正确尺寸 40、25 确定；实际中心偏离理想中心的距离的两倍即为位置误差，必须不大于 t（e ≤ t）。位置度并非一律必须标注基准：是否标注基准取决于设计与标注，不标注基准时公差带相对基准浮动。",
      legend: [{ label: "实际孔", color: AMBER }, { label: "公差带", color: MINT, dash: true }, { label: "基准", color: PURPLE }],
      draw: drawPosition,
    },
    {
      key: "runout",
      name: "圆跳动",
      group: "跳动",
      symbol: "runout",
      datum: ["A"],
      qmode: "symbol",
      t: 0.05,
      defaultE: 0.03,
      zone: "任一垂直于基准轴线的测量平面内，半径差为公差值 t、且圆心在基准轴线上的两同心圆之间的区域（径向圆跳动）。",
      keyText: "必须有基准。在若干个截面分别测量，取各截面跳动量的最大值；公差带是单个测量平面内的圆环（平面圆环）。",
      legend: [{ label: "实际圆", color: AMBER }, { label: "公差带", color: MINT, dash: true }, { label: "基准轴线", color: PURPLE, dash: true }],
      draw: drawRunout,
    },
    {
      key: "totalRunout",
      name: "全跳动",
      group: "跳动",
      symbol: "totalRunout",
      datum: ["A"],
      qmode: "symbol",
      t: 0.05,
      defaultE: 0.03,
      zone: "半径差为公差值 t、且与基准轴线同轴的两同轴圆柱面之间的区域（径向全跳动）。",
      keyText: "必须有基准。测头沿被测表面连续移动（同时工件回转），整个表面都必须位于两同轴圆柱面之间；公差带呈圆筒形。",
      legend: [{ label: "实际表面", color: AMBER }, { label: "公差带", color: MINT, dash: true }, { label: "基准轴线", color: PURPLE, dash: true }],
      draw: drawTotalRunout,
    },
  ];
  const ITEM_BY_KEY = {};
  ITEMS.forEach(function (it) { ITEM_BY_KEY[it.key] = it; });

  Lab.register({
    id: "geometric-tolerance",
    chapter: 4,
    priority: 4,
    title: "十四项几何公差图谱",
    subtitle: "逐项观察公差带、实际要素与基准；拖动误差与公差值，超差即刻变色。",
    type: "3D 模型",
    stars: 5,
    page: "教材第 115–124 页",
    tags: ["形状公差", "方向公差", "位置公差", "跳动公差", "公差带", "基准"],
    render(mount, Lab) {
      let destroyed = false;
      let currentItem = ITEMS[0];
      let quiz = null;
      let quizKey = null;
      let quizItem = null;
      const state = { t: ITEMS[0].t, e: ITEMS[0].defaultE };

      const root = document.createElement("div");
      root.className = "workbench wb-geotol";
      root.innerHTML = [
        '<section class="stage-panel">',
        '  <div class="stage-topbar">',
        '    <div class="stage-heading">',
        '      <div class="stage-title">十四项几何公差 · 识别图谱</div>',
        '      <div class="stage-subtitle">按形状 / 方向 / 位置 / 跳动分组选择；拖动滑块改变实际误差与公差值</div>',
        "    </div>",
        '    <div class="stage-tools" data-tools></div>',
        "  </div>",
        '  <div class="geotol-picker" data-picker role="group" aria-label="几何公差项目分组选择"></div>',
        '  <div class="canvas-wrap" data-stage></div>',
        '  <div class="geotol-compare" data-compare>',
        '    <div class="gt-mini" data-mini="circularity">',
        '      <div class="gt-mini-head"><strong>圆度</strong><span>形状 · 无基准</span></div>',
        '      <div class="gt-mini-canvas" data-mini-canvas="circularity"></div>',
        "      <p>单个正截面：实际圆须在两同心圆之间；各截面分别评定。</p>",
        "    </div>",
        '    <div class="gt-mini" data-mini="cylindricity">',
        '      <div class="gt-mini-head"><strong>圆柱度</strong><span>形状 · 无基准</span></div>',
        '      <div class="gt-mini-canvas" data-mini-canvas="cylindricity"></div>',
        "      <p>整个圆柱面：两同轴圆柱面之间；兼控各截面圆度与素线直线度。</p>",
        "    </div>",
        '    <div class="gt-mini" data-mini="runout">',
        '      <div class="gt-mini-head"><strong>圆跳动</strong><span>跳动 · 有基准</span></div>',
        '      <div class="gt-mini-canvas" data-mini-canvas="runout"></div>',
        "      <p>若干截面分别测量，取最大值；公差带是测量平面内的圆环。</p>",
        "    </div>",
        '    <div class="gt-mini" data-mini="totalRunout">',
        '      <div class="gt-mini-head"><strong>全跳动</strong><span>跳动 · 有基准</span></div>',
        '      <div class="gt-mini-canvas" data-mini-canvas="totalRunout"></div>',
        "      <p>测头沿整个表面连续移动并回转；公差带呈圆筒形。</p>",
        "    </div>",
        "  </div>",
        '  <div class="stage-caption"><strong>说明：</strong>形状公差无基准；方向、跳动及本例位置度必须有基准；位置度是否标注基准取决于设计与标注（本例位置度标注 A、B）。图中误差为夸张示意，合格条件按实际误差 e 与公差值 t 比较，即 e ≤ t；读数单位 mm。自测会隐藏全部名称标注，只留下发光的符号或公差带。</div>',
        "</section>",
        '<aside class="control-panel">',
        '  <div class="panel-heading"><strong>控制台</strong><span>LIVE</span></div>',
        '  <div class="control-scroll">',
        '    <section class="control-section">',
        '      <h4 class="control-heading">误差与公差值</h4>',
        '      <div data-error></div>',
        '      <div data-tol></div>',
        '      <p class="gt-eq-note">合格条件：实际误差 e ≤ 公差值 t。两个滑块均按 0.005 mm 步进。</p>',
        "    </section>",
        '    <section class="control-section">',
        '      <h4 class="control-heading">实时判定</h4>',
        '      <div class="readout-grid" data-readouts></div>',
        "    </section>",
        '    <section class="control-section">',
        '      <h4 class="control-heading">公差带</h4>',
        '      <div class="gt-zone-box"><span>公差带形状（教材表述）</span><p data-zone></p></div>',
        "    </section>",
        '    <section class="control-section"><div class="callout is-teal" data-key></div></section>',
        "  </div>",
        "</aside>",
      ].join("\n");
      mount.appendChild(root);

      const stageEl = root.querySelector("[data-stage]");
      const toolsEl = root.querySelector("[data-tools]");
      const pickerEl = root.querySelector("[data-picker]");
      const errorHost = root.querySelector("[data-error]");
      const tolHost = root.querySelector("[data-tol]");
      const readoutHost = root.querySelector("[data-readouts]");
      const zoneEl = root.querySelector("[data-zone]");
      const keyEl = root.querySelector("[data-key]");
      const q = function (sel) { return root.querySelector(sel); };

      /* 14 项分组选择 */
      const itemButtons = {};
      ["形状", "方向", "位置", "跳动"].forEach(function (g) {
        const group = document.createElement("div");
        group.className = "geotol-group";
        const name = document.createElement("span");
        name.className = "geotol-group-name";
        name.innerHTML = '<i style="background:' + GROUPS[g].color + '"></i>' + GROUPS[g].short;
        const list = document.createElement("div");
        list.className = "geotol-items";
        ITEMS.filter(function (it) { return it.group === g; }).forEach(function (it) {
          const b = document.createElement("button");
          b.type = "button";
          b.className = "geotol-item";
          b.dataset.key = it.key;
          b.textContent = it.name;
          b.setAttribute("aria-pressed", "false");
          b.addEventListener("click", function () { selectItem(it.key); });
          itemButtons[it.key] = b;
          list.appendChild(b);
        });
        group.append(name, list);
        pickerEl.appendChild(group);
      });

      const miniCards = {};
      root.querySelectorAll("[data-mini]").forEach(function (el) { miniCards[el.dataset.mini] = el; });
      const miniHandles = [];
      ["circularity", "cylindricity", "runout", "totalRunout"].forEach(function (kind) {
        const wrap = root.querySelector('[data-mini-canvas="' + kind + '"]');
        if (!wrap) return;
        const holder = { handle: null };
        const handle = Lab.mountCanvas(wrap, {
          label: "易混对比小图：" + kind,
          onResize: function () {
            if (holder.handle) drawMini(holder.handle.ctx, holder.handle.w, holder.handle.h, kind);
          },
        });
        holder.handle = handle;
        miniHandles.push(handle);
        drawMini(handle.ctx, handle.w, handle.h, kind);
      });

      /* 画布 */
      const c = Lab.mountCanvas(stageEl, { label: "十四项几何公差示意图，可切换项目并拖动滑块" });

      function quizRegion() {
        if (destroyed) return { x: 0, y: 0, w: c.w, h: c.h };
        const cr = c.canvas.getBoundingClientRect();
        const pr = quiz.panel.getBoundingClientRect();
        const sx = c.w / Math.max(1, cr.width);
        const sy = c.h / Math.max(1, cr.height);
        if (window.innerWidth > 720) {
          const w = (pr.left - cr.left) * sx - 10;
          return { x: 0, y: 0, w: util.clamp(w, 240, c.w), h: c.h };
        }
        const top = (pr.bottom - cr.top) * sy + 10;
        return { x: 0, y: util.clamp(top, 0, c.h - 140), w: c.w, h: Math.max(140, c.h - Math.max(0, top)) };
      }

      function paint() {
        if (destroyed) return;
        const ctx = c.ctx;
        c.begin();
        // 首次布局、侧栏过渡或窗口缩放过程中，画布可能短暂只有几像素高。
        // 画布过小时直接跳过这一帧，等 ResizeObserver 给出稳定尺寸后再画，避免负半径。
        if (!c.w || !c.h || c.w < 160 || c.h < 160) return;
        const qk = quizKey;
        if (qk) {
          const item = quizItem || currentItem;
          const region = quizRegion();
          if (!region || region.w < 60 || region.h < 60) return;
          if (item.qmode === "zone") {
            const pad = Math.min(18, Math.min(region.w, region.h) * 0.07);
            const scene = { x: region.x + pad, y: region.y + pad, w: region.w - pad * 2, h: region.h - pad * 2 };
            if (scene.w < 60 || scene.h < 60) return;
            const stz = { t: item.t, e: item.defaultE, pass: item.defaultE <= item.t };
            item.draw(ctx, scene, stz, "quiz-zone");
          } else {
            const hh = util.clamp(Math.min(region.w * 0.15, region.h * 0.18), 46, 76);
            drawFrame(ctx, item, 0, 0, {
              h: hh,
              valueText: item.t.toFixed(3),
              hlSymbol: true,
              centerX: region.x + region.w / 2,
              centerY: region.y + region.h / 2,
            });
          }
          return;
        }
        const item = currentItem;
        const w = c.w;
        const h = c.h;
        const compact = w < 520;
        const f = function (px) { return Math.round(px * (compact ? 0.9 : 1)); };
        const pass = state.e <= state.t + 1e-9;
        const gm = GROUPS[item.group];
        /* 标题 + 分组标签 */
        const titleFont = "700 " + f(22) + "px " + FONT;
        text(ctx, item.name, 16, 23, { color: CREAM, font: titleFont });
        ctx.save();
        ctx.font = titleFont;
        const tw = ctx.measureText(item.name).width;
        ctx.restore();
        const chipX = 16 + tw + 11;
        if (compact) {
          chipText(ctx, gm.short, chipX, 23, {
            color: gm.color, bg: util.rgba(gm.color, 0.13), border: util.rgba(gm.color, 0.35),
            font: "600 " + f(10.5) + "px " + FONT, align: "left", padX: 7, padY: 2,
          });
        } else {
          chipText(ctx, gm.label + (item.datum.length ? " · 本例基准 " + item.datum.join("、") : " · 无基准"), chipX, 23, {
            color: gm.color, bg: util.rgba(gm.color, 0.13), border: util.rgba(gm.color, 0.35),
            font: "600 " + f(11) + "px " + FONT, align: "left", padX: 8, padY: 2,
          });
        }
        /* 合格 / 不合格 */
        const scCol = pass ? MINT : RED;
        chipText(ctx, pass ? "合格" : "不合格", w - 16, compact ? 23 : 22, {
          color: scCol, bg: util.rgba(scCol, 0.15), border: util.rgba(scCol, 0.5),
          font: "700 " + f(13) + "px " + FONT, align: "right", padX: 10, padY: 3, radius: 8,
        });
        if (!compact) {
          text(ctx, "e = " + state.e.toFixed(3) + " mm　t = " + state.t.toFixed(3) + " mm", w - 16, 46, {
            color: "rgba(244,236,217,0.5)", font: "10.5px " + MONO, align: "right",
          });
        }
        /* 标注框 */
        const frameH = compact ? 27 : 31;
        const frameY = compact ? 42 : 48;
        drawFrame(ctx, item, 16, frameY, { h: frameH, valueText: state.t.toFixed(3) });
        /* 图示 */
        const sceneTop = frameY + frameH + (compact ? 8 : 12);
        const scene = { x: 14, y: sceneTop, w: w - 28, h: h - sceneTop - (compact ? 22 : 26) };
        if (scene.w < 60 || scene.h < 60) return;
        item.draw(ctx, scene, { t: state.t, e: state.e, pass: pass }, "normal");
        /* 图例 */
        drawLegendRow(ctx, item, 16, h - (compact ? 11 : 14), compact);
      }

      function redrawAfterLayout() {
        if (destroyed) return;
        c.resize();
      }

      /* 控件：公差值量程按项目设置，位置度 t 默认 0.300 mm，因此其 t 上限与 e 上限相应放大 */
      function rangeFor(item) {
        // 取整到 0.001 mm，避免 max 属性出现 0.44999999999999996 之类浮点尾数导致滑块回夹。
        const tMax = Math.round(Math.max(0.1, item.t) * 1000) / 1000;
        const eMax = Math.round(Math.max(0.15, tMax * 1.5) * 1000) / 1000;
        return { tMin: 0.005, tMax: tMax, eMax: eMax };
      }
      const initialRange = rangeFor(ITEMS[0]);
      const eSlider = Lab.ui.slider(errorHost, {
        label: "实际误差 e",
        min: 0, max: initialRange.eMax, step: 0.005, value: state.e, unit: "mm", decimals: 3,
        format: function (v) { return Number(v).toFixed(3); },
        onInput: function (v) { state.e = v; update(); },
      });
      const tSlider = Lab.ui.slider(tolHost, {
        label: "公差值 t（公差带宽度）",
        min: initialRange.tMin, max: initialRange.tMax, step: 0.005, value: state.t, unit: "mm", decimals: 3,
        format: function (v) { return Number(v).toFixed(3); },
        onInput: function (v) { state.t = v; update(); },
      });

      function applyRange(item) {
        const r = rangeFor(item);
        tSlider.setRange(r.tMin, r.tMax);
        eSlider.setRange(0, r.eMax);
      }

      const rResult = Lab.ui.readout(readoutHost, { label: "合格判定", value: "—" });
      const rDatum = Lab.ui.readout(readoutHost, { label: "本例基准", value: "—" });
      const rE = Lab.ui.readout(readoutHost, { label: "实际误差 e", value: "—", unit: "mm" });
      const rT = Lab.ui.readout(readoutHost, { label: "公差值 t", value: "—", unit: "mm" });

      function buildQuizItems() {
        return ITEMS.map(function (it) {
          return { key: it.key, label: it.name, qmode: it.qmode, detail: it.zone + " " + it.keyText };
        });
      }

      quiz = Lab.ui.selfTest({
        toolbar: toolsEl,
        stage: stageEl,
        title: "隐藏标注 · 自测",
        prompt: function (item) {
          return item.qmode === "zone" ? "高亮的是哪一项几何公差的公差带？" : "高亮的是哪一项几何公差的特征符号？";
        },
        items: buildQuizItems(),
        onStart: function () {
          quizKey = null;
          quizItem = null;
          root.classList.add("is-quizzing");
          redrawAfterLayout();
        },
        onHighlight: function (item) {
          quizItem = ITEM_BY_KEY[item.key] || currentItem;
          quizKey = item.key;
          redrawAfterLayout();
        },
        onClear: function () {
          quizKey = null;
          quizItem = null;
          if (destroyed) return;
          root.classList.remove("is-quizzing");
          redrawAfterLayout();
        },
      });

      Lab.ui.button(toolsEl, { label: "合格示例", className: "btn--ghost btn--sm", onClick: function () { demo(false); } });
      Lab.ui.button(toolsEl, { label: "超差示例", className: "btn--ghost btn--sm", onClick: function () { demo(true); } });
      Lab.ui.button(toolsEl, { label: "重置", className: "btn--ghost btn--sm", onClick: function () { resetItem(); } });
      if (quiz && quiz.button && quiz.button.parentNode === toolsEl) {
        toolsEl.insertBefore(quiz.button, toolsEl.firstChild);
      }

      function demo(fail) {
        const r = rangeFor(currentItem);
        const raw = fail ? state.t * 1.5 : state.t * 0.6;
        const v = util.clamp(Math.round(raw / 0.005) * 0.005, 0, r.eMax);
        state.e = Math.round(v * 1000) / 1000;
        eSlider.set(state.e, true);
        if (fail && state.e <= state.t + 1e-9) {
          state.e = Math.min(r.eMax, Math.round((state.t + 0.005) / 0.005) * 0.005);
          state.e = Math.round(state.e * 1000) / 1000;
          eSlider.set(state.e, true);
        }
      }

      function resetItem() {
        applyRange(currentItem);
        state.t = currentItem.t;
        state.e = currentItem.defaultE;
        tSlider.set(state.t);
        eSlider.set(state.e);
        update();
      }

      function selectItem(key) {
        if (destroyed) return;
        if (quiz && quiz.active) return;
        const item = ITEM_BY_KEY[key];
        if (!item) return;
        currentItem = item;
        applyRange(item);
        state.t = item.t;
        state.e = item.defaultE;
        tSlider.set(state.t);
        eSlider.set(state.e);
        update();
      }

      function update() {
        if (destroyed) return;
        const item = currentItem;
        const pass = state.e <= state.t + 1e-9;
        rResult.set(pass ? "合格" : "不合格", pass ? "good" : "red");
        rResult.root.classList.toggle("is-red", !pass);
        rDatum.set(item.datum.length ? item.datum.join("、") : "无基准", item.datum.length ? "blue" : "accent");
        rE.set(state.e.toFixed(3));
        rT.set(state.t.toFixed(3));
        zoneEl.textContent = item.zone;
        keyEl.innerHTML = "<strong>要点：</strong>" + item.keyText;
        Object.keys(itemButtons).forEach(function (k) {
          const on = k === item.key;
          itemButtons[k].classList.toggle("is-active", on);
          itemButtons[k].setAttribute("aria-pressed", String(on));
        });
        Object.keys(miniCards).forEach(function (k) { miniCards[k].classList.toggle("is-active", k === item.key); });
        paint();
      }

      c.onResize = paint;
      c.canvas.style.touchAction = "pan-y";

      selectItem("cylindricity");
      // selectItem 在自测未激活时调用 update()，首帧即完成绘制。
      update();

      return {
        destroy: function () {
          if (destroyed) return;
          destroyed = true;
          try {
            if (quiz) quiz.close();
          } catch (err) {
            /* 忽略自测关闭异常 */
          }
          miniHandles.forEach(function (h) {
            try { h.destroy(); } catch (err) { /* 忽略 */ }
          });
          try { c.destroy(); } catch (err) { /* 忽略 */ }
          if (root.parentNode) root.parentNode.removeChild(root);
        },
      };
    },
  });
})();
