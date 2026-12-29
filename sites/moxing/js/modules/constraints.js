/*!
 * 约束反力与受力图 · 交互模型
 * 第二章 §2-1：柔索、光滑接触面、活动铰支座、固定铰支座、固定端、二力杆。
 * 纯 2D Canvas 绘制，所有尺寸按画布 CSS 像素自适应。
 */
(function () {
  "use strict";
  const P = Lab.palette;

  const FONT_TXT = '600 12.5px "Segoe UI", "Microsoft YaHei", "PingFang SC", sans-serif';
  const FONT_TXT_S = '600 11px "Segoe UI", "Microsoft YaHei", "PingFang SC", sans-serif';
  const FONT_SYM = 'italic 600 17px "Cambria Math", "Times New Roman", "SimSun", serif';
  const FONT_SYM_S = 'italic 600 14.5px "Cambria Math", "Times New Roman", "SimSun", serif';
  const FONT_NOTE = '500 11px "Segoe UI", "Microsoft YaHei", sans-serif';

  const COLOR = {
    body: "rgba(232, 223, 203, 0.96)",
    bodyStroke: "rgba(255, 250, 236, 0.82)",
    bodyHi: "rgba(255, 255, 255, 0.38)",
    ghost: "rgba(244, 236, 217, 0.30)",
    ghostSoft: "rgba(244, 236, 217, 0.20)",
    line: "rgba(244, 236, 217, 0.72)",
    muted: "rgba(244, 236, 217, 0.42)",
    active: P.amber,
    react: P.orange,
    other: P.cyan,
    quiz: "#9df5d2",
    quizDim: "rgba(107, 199, 232, 0.38)",
  };

  const ICONS = {
    cable:
      '<svg viewBox="0 0 56 38" aria-hidden="true"><path d="M8 8H48M28 8V24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><rect x="19" y="24" width="18" height="10" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>',
    smooth:
      '<svg viewBox="0 0 56 38" aria-hidden="true"><path d="M5 28L51 16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/><path d="M12 29l-4 6M21 27l-4 6M30 25l-4 6M39 23l-4 6M48 21l-4 6" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" opacity=".7"/><rect x="21" y="6" width="15" height="11" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.8" transform="rotate(-13 28.5 11.5)"/></svg>',
    roller:
      '<svg viewBox="0 0 56 38" aria-hidden="true"><path d="M28 5L16 21H40Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><circle cx="19.5" cy="25.5" r="3.2" fill="none" stroke="currentColor" stroke-width="1.7"/><circle cx="36.5" cy="25.5" r="3.2" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M7 30H49M14 30l-4 5M25 30l-4 5M36 30l-4 5M47 30l-4 5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>',
    pin:
      '<svg viewBox="0 0 56 38" aria-hidden="true"><path d="M28 5L16 24H40Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M7 24H49M13 24l-4 7M23 24l-4 7M33 24l-4 7M43 24l-4 7" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>',
    fixed:
      '<svg viewBox="0 0 56 38" aria-hidden="true"><path d="M12 5V33M12 19H50" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/><path d="M12 9L5 14M12 16L5 21M12 23L5 28M12 30L5 35" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><path d="M38 13a7 7 0 1 1-2 9" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>',
    twoforce:
      '<svg viewBox="0 0 56 38" aria-hidden="true"><path d="M15 28L43 10" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><circle cx="15" cy="28" r="4" fill="none" stroke="currentColor" stroke-width="1.7"/><circle cx="43" cy="10" r="4" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M23 22H20M37 15H34" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>',
  };

  const SCEN = [
    {
      key: "cable",
      name: "柔索约束",
      short: "柔索",
      reaction: "FT（1 个）",
      count: "1 个",
      basis: "沿索背离物体",
      tilt: "沿索斜向上 38°",
      fbd: "梁 AB",
      detail: "绳、链条、带只能受拉：反力沿索的中心线、背离研究对象，作用在连接点 B 处。",
      pitfall: "柔索反力沿索背离梁，是斜向上的拉力；不能画成竖直向上，也不能画成指向梁的压力。",
      spot: "B 端的 FT 沿绳指向墙面，A 端仍由固定铰支座提供过铰心 A 的反力（图中用 FxA、FyA 两个正交分力表示）。",
    },
    {
      key: "smooth",
      name: "光滑接触面",
      short: "光滑面",
      reaction: "FN（1 个）",
      count: "1 个",
      basis: "沿公法线指向物体",
      tilt: "偏离铅垂 α",
      fbd: "梁 AB",
      detail: "光滑接触面只阻止物体沿接触面公法线方向压入：反力过接触点 K、沿公法线并指向研究对象，大小未知。",
      pitfall: "法向反力 FN 垂直于光滑支承面并指向梁，不是竖直向上；接触面倾斜时方向随之倾斜。",
      spot: "FN 作用在梁端与斜面的接触点 K 上，垂直斜面指向梁；B 处没有铰链。",
    },
    {
      key: "roller",
      name: "活动铰支座",
      short: "活动铰",
      reaction: "FB（1 个）",
      count: "1 个",
      basis: "垂直于支承面",
      tilt: "偏离铅垂 α",
      fbd: "梁 AB",
      detail: "活动铰支座（辊轴支座）只限制物体沿垂直于支承面方向的运动：反力过铰链中心 B、垂直于支承面，指向可假设。",
      pitfall: "活动铰支座的反力垂直于支承面，不是竖直的！只有支承面水平（α = 0°）时它才与铅垂线重合。",
      spot: "拖动“支承面倾角 α”：FB 始终垂直于斜放的支承面，与铅垂线成 α 角。",
    },
    {
      key: "pin",
      name: "固定铰支座",
      short: "固定铰",
      reaction: "FxA、FyA（2 个）",
      count: "2 个",
      basis: "过铰心，方向不定",
      tilt: "方向待定",
      fbd: "梁 AB",
      detail: "固定铰支座限制沿两个方向的移动、允许绕销转动：约束反力过铰链中心，大小和方向不能预先确定。列直角坐标平衡方程时通常采用两个正交分力 FxA、FyA（也可用通过铰心、大小和方向待定的合力表示）。",
      pitfall: "固定铰支座的反力不是方向已知的力，不要只凭直觉画成某个固定方向；列直角坐标平衡方程时通常采用两个正交分力 FxA、FyA（也可用通过铰心的合力表示）。",
      spot: "A 端固定铰的约束反力过铰心 A，图中按列直角坐标平衡方程的常用做法画成 FxA、FyA 两个正交分力（也可用通过铰心、大小和方向待定的合力表示）；B 端活动铰只提供垂直于支承面的 FB。",
    },
    {
      key: "fixed",
      name: "固定端约束",
      short: "固定端",
      reaction: "FxA、FyA、MA",
      count: "3 个",
      basis: "两正交反力 + 力偶",
      tilt: "含约束力偶 MA",
      fbd: "悬臂梁 AB",
      detail: "固定端既限制移动又限制转动：除两个正交反力 FxA、FyA 外，还有一个约束力偶 MA。",
      pitfall: "固定端比固定铰多一个约束力偶 MA，共 3 个未知量；MA 画成带箭头的圆弧，不要漏掉。",
      spot: "梁端 B 受向下的主动力 F；固定端 A 的反力偶 MA 设为逆时针，由平衡方程确定其大小与转向。",
    },
    {
      key: "twoforce",
      name: "二力杆",
      short: "二力杆",
      reaction: "FB、FC（一对）",
      count: "2 个（等值反向）",
      basis: "沿两铰心连线",
      tilt: "沿 BC 连线",
      fbd: "梁 AB 与杆 BC",
      detail: "只在两端受力的平衡杆件是二力杆：两端约束力必等值、反向、共线，作用线沿两铰中心的连线 BC。",
      pitfall: "二力杆的力沿两端铰心的连线，不沿杆的“外形中线”随意画；指向可先假设，再由平衡方程确定拉、压。",
      spot: "取杆 BC 为研究对象：FB 与 FC 等值、反向、共线，本图设为压力；梁 AB 在 B 处受到杆 BC 的反作用力 F′B。",
    },
  ];
  const BY_KEY = Object.create(null);
  SCEN.forEach((s) => {
    BY_KEY[s.key] = s;
  });

  const STEP_LABEL = {
    s1: "① 原结构与主动力",
    s2: "② 解除约束，画反力",
    s3: "③ 完整受力图",
  };

  function clamp(v, a, b) {
    return Math.max(a, Math.min(b, v));
  }

  function scaleFor(W, H) {
    return clamp(Math.min(W / 640, H / 470), 0.55, 1.22);
  }

  /* ───────────── 基础绘图助手 ───────────── */

  function drawArrow(ctx, from, to, color, width, o) {
    o = o || {};
    ctx.save();
    if (o.alpha != null) ctx.globalAlpha = o.alpha;
    if (o.glow) {
      ctx.shadowColor = color;
      ctx.shadowBlur = o.glow;
    }
    Lab.draw.arrow(ctx, from[0], from[1], to[0], to[1], {
      color,
      width,
      head: o.head || Math.max(8, width * 3.3),
      dash: o.dash || null,
    });
    ctx.restore();
  }

  function drawTag(ctx, text, x, y, o) {
    o = o || {};
    return Lab.draw.label(ctx, text, x, y, {
      color: o.color || P.cream,
      bg: o.bg === undefined ? "rgba(8, 20, 16, 0.88)" : o.bg,
      border: o.border || null,
      font: o.font || FONT_TXT,
      align: o.align || "center",
      padX: o.padX == null ? 6 : o.padX,
      padY: o.padY == null ? 3 : o.padY,
      radius: 6,
    });
  }

  function drawNote(ctx, text, x, y, o) {
    o = o || {};
    ctx.save();
    if (o.alpha != null) ctx.globalAlpha = o.alpha;
    Lab.draw.label(ctx, text, x, y, {
      color: o.color || "rgba(244, 236, 217, 0.62)",
      bg: null,
      font: o.font || FONT_NOTE,
      align: o.align || "center",
    });
    ctx.restore();
  }

  function hatch(ctx, x1, y1, x2, y2, nx, ny, o) {
    o = o || {};
    const total = Math.hypot(x2 - x1, y2 - y1);
    if (total < 2) return;
    const n = Math.max(2, Math.round(total / (o.gap || 10)));
    ctx.save();
    ctx.strokeStyle = o.color || COLOR.muted;
    ctx.lineWidth = o.width || 1.3;
    ctx.lineCap = "round";
    if (o.dash) ctx.setLineDash(o.dash);
    ctx.beginPath();
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const x = x1 + (x2 - x1) * t;
      const y = y1 + (y2 - y1) * t;
      ctx.moveTo(x, y);
      ctx.lineTo(x + nx * o.len, y + ny * o.len);
    }
    ctx.stroke();
    ctx.restore();
  }

  function drawMember(ctx, a, b, thick, o) {
    o = o || {};
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    const h = thick / 2;
    const pts = [
      [a[0] + nx * h, a[1] + ny * h],
      [b[0] + nx * h, b[1] + ny * h],
      [b[0] - nx * h, b[1] - ny * h],
      [a[0] - nx * h, a[1] - ny * h],
    ];
    ctx.save();
    if (o.alpha != null) ctx.globalAlpha = o.alpha;
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.closePath();
    ctx.fillStyle = o.fill || COLOR.body;
    ctx.fill();
    ctx.strokeStyle = o.stroke || COLOR.bodyStroke;
    ctx.lineWidth = 1.1;
    ctx.stroke();
    // 上缘高光
    ctx.strokeStyle = COLOR.bodyHi;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(pts[0][0] + nx * (h - 2.4), pts[0][1] + ny * (h - 2.4));
    ctx.lineTo(pts[1][0] + nx * (h - 2.4), pts[1][1] + ny * (h - 2.4));
    ctx.stroke();
    ctx.restore();
  }

  function drawPin(ctx, x, y, r) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = "#10211c";
    ctx.fill();
    ctx.strokeStyle = "rgba(244, 236, 217, 0.9)";
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.restore();
  }

  /* ───────────── 约束符号 ───────────── */

  function drawPinSupport(ctx, x, y, S, ghost) {
    const hw = 15 + 7 * S;
    const drop = 30 + 14 * S;
    ctx.save();
    ctx.globalAlpha = ghost ? 0.36 : 1;
    ctx.lineJoin = "round";
    if (ghost) ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x - hw, y + drop);
    ctx.lineTo(x + hw, y + drop);
    ctx.closePath();
    ctx.fillStyle = ghost ? "rgba(244,236,217,0.04)" : "rgba(244,236,217,0.13)";
    ctx.fill();
    ctx.strokeStyle = COLOR.line;
    ctx.lineWidth = ghost ? 1.3 : 1.8;
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(x - hw - 14, y + drop);
    ctx.lineTo(x + hw + 14, y + drop);
    ctx.lineWidth = 2;
    ctx.stroke();
    hatch(ctx, x - hw - 8, y + drop, x + hw + 8, y + drop, -6 / 10, 0.8, {
      len: 8,
      gap: 9,
      color: ghost ? COLOR.ghost : COLOR.muted,
      width: 1.3,
    });
    ctx.restore();
    if (!ghost) drawPin(ctx, x, y, 4.6);
  }

  function drawRollerSupport(ctx, x, y, a, S, ghost) {
    const tx = Math.cos(a);
    const ty = -Math.sin(a);
    const nx = Math.sin(a);
    const ny = Math.cos(a);
    const local = (T, N) => [x + tx * T + nx * N, y + ty * T + ny * N];
    const uHalf = 24 + 9 * S;
    const vTop = 11 + 6 * S;
    const vBot = vTop + 7 + 3 * S;
    const r = 5 + 2.6 * S;
    const vC = vBot + r;
    const vPlane = vC + r;
    const half = uHalf * 1.55 + 16;
    ctx.save();
    ctx.globalAlpha = ghost ? 0.36 : 1;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    const strokeStyle = COLOR.line;
    // 支承面（斜线）与地基影线
    const g1 = local(-half, vPlane);
    const g2 = local(half, vPlane);
    ctx.strokeStyle = strokeStyle;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(g1[0], g1[1]);
    ctx.lineTo(g2[0], g2[1]);
    ctx.stroke();
    hatch(ctx, g1[0], g1[1], g2[0], g2[1], nx, ny, {
      len: 7.5,
      gap: 9,
      color: ghost ? COLOR.ghost : COLOR.muted,
      width: 1.2,
    });
    if (ghost) ctx.setLineDash([4, 4]);
    // 支架
    const bracket = [local(-uHalf * 0.58, vTop), local(uHalf * 0.58, vTop), local(3.5, 1), local(-3.5, 1)];
    ctx.beginPath();
    ctx.moveTo(bracket[0][0], bracket[0][1]);
    for (let i = 1; i < bracket.length; i++) ctx.lineTo(bracket[i][0], bracket[i][1]);
    ctx.closePath();
    ctx.fillStyle = ghost ? "rgba(244,236,217,0.04)" : "rgba(244,236,217,0.15)";
    ctx.fill();
    ctx.strokeStyle = strokeStyle;
    ctx.lineWidth = 1.6;
    ctx.stroke();
    // 支承板
    const plate = [local(-uHalf, vTop), local(uHalf, vTop), local(uHalf, vBot), local(-uHalf, vBot)];
    ctx.beginPath();
    ctx.moveTo(plate[0][0], plate[0][1]);
    for (let i = 1; i < plate.length; i++) ctx.lineTo(plate[i][0], plate[i][1]);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // 辊轴
    [-0.62, 0, 0.62].forEach((f) => {
      const c = local(uHalf * f, vC);
      ctx.beginPath();
      ctx.arc(c[0], c[1], r, 0, Math.PI * 2);
      ctx.fillStyle = ghost ? "rgba(244,236,217,0.03)" : "rgba(18,34,29,0.9)";
      ctx.fill();
      ctx.strokeStyle = strokeStyle;
      ctx.lineWidth = 1.6;
      ctx.stroke();
    });
    ctx.restore();
    if (!ghost) drawPin(ctx, x, y, 4.6);
  }

  function drawSmoothPlane(ctx, x, y, a, S, W, ghost) {
    const tx = Math.cos(a);
    const ty = -Math.sin(a);
    const nx = Math.sin(a);
    const ny = Math.cos(a);
    const halfR = Math.min(60 * S + 30, Math.max(24, (W - x - 16) / Math.max(0.35, Math.cos(a))));
    const halfL = 50 * S + 24;
    const p1 = [x - tx * halfL, y - ty * halfL];
    const p2 = [x + tx * halfR, y + ty * halfR];
    ctx.save();
    ctx.globalAlpha = ghost ? 0.36 : 1;
    ctx.lineCap = "round";
    ctx.strokeStyle = COLOR.line;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(p1[0], p1[1]);
    ctx.lineTo(p2[0], p2[1]);
    ctx.stroke();
    hatch(ctx, p1[0], p1[1], p2[0], p2[1], nx, ny, {
      len: 8,
      gap: 10,
      color: ghost ? COLOR.ghost : COLOR.muted,
      width: 1.3,
    });
    ctx.restore();
  }

  function drawWall(ctx, x, yTop, yBot, S, side) {
    // side = -1：影线在左侧；side = +1：影线在右侧
    ctx.save();
    ctx.strokeStyle = COLOR.line;
    ctx.lineWidth = 2.6;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(x, yTop);
    ctx.lineTo(x, yBot);
    ctx.stroke();
    hatch(ctx, x, yTop + 4, x, yBot - 4, side, 0.36, {
      len: 9,
      gap: 10,
      color: COLOR.muted,
      width: 1.4,
    });
    ctx.restore();
  }

  function drawCableAnchor(ctx, x, y, S) {
    ctx.save();
    drawWall(ctx, x, y - (14 + 6 * S), y + (14 + 6 * S), S, 1);
    ctx.beginPath();
    ctx.arc(x, y, 3.6 + S, 0, Math.PI * 2);
    ctx.fillStyle = "#10211c";
    ctx.fill();
    ctx.strokeStyle = "rgba(244,236,217,0.9)";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
  }

  function drawArcArrow(ctx, cx, cy, r, a0, a1, anticlockwise, color, width, glow) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = "round";
    if (glow) {
      ctx.shadowColor = color;
      ctx.shadowBlur = glow;
    }
    ctx.beginPath();
    ctx.arc(cx, cy, r, a0, a1, anticlockwise);
    ctx.stroke();
    // 圆弧终点处的切向箭头
    const dir = anticlockwise ? -1 : 1;
    const ex = cx + r * Math.cos(a1);
    const ey = cy + r * Math.sin(a1);
    const tang = a1 + (dir * Math.PI) / 2;
    const hd = Math.max(8, width * 3);
    ctx.beginPath();
    ctx.moveTo(ex + Math.cos(tang) * hd * 0.9, ey + Math.sin(tang) * hd * 0.9);
    ctx.lineTo(ex + Math.cos(tang + 2.5) * hd, ey + Math.sin(tang + 2.5) * hd);
    ctx.lineTo(ex + Math.cos(tang - 2.5) * hd, ey + Math.sin(tang - 2.5) * hd);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  /* ───────────── 各约束场景的受力图 ───────────── */

  // 返回反力样式：{ color, width, glow, labelColor }
  function reactStyle(selected, quiz, isQuizTarget) {
    if (quiz) {
      if (isQuizTarget) return { color: COLOR.quiz, width: 4.2, glow: 16, label: COLOR.quiz };
      return { color: COLOR.quizDim, width: 2.2, glow: 0, label: "rgba(244,236,217,0.45)" };
    }
    if (selected) return { color: COLOR.react, width: 3.4, glow: 0, label: "#ffb18e" };
    return { color: COLOR.other, width: 2.6, glow: 0, label: "#a9e4f4" };
  }

  function drawPinReactions(ctx, A, o) {
    // A 端固定铰支座的两个正交分力
    const S = o.S;
    const st = o.style;
    const la = 62 * S + 12;
    const lf = 64 * S + 12;
    const R = o.R;
    const fxEnd = [A[0] + la, A[1]];
    const fyEnd = [A[0], A[1] - lf];
    drawArrow(ctx, A, fxEnd, st.color, st.width, { glow: st.glow });
    drawArrow(ctx, A, fyEnd, st.color, st.width, { glow: st.glow });
    if (o.labels) {
      const fs = o.wide ? FONT_SYM : FONT_SYM_S;
      drawTag(ctx, "FxA", A[0] + la * 0.66, A[1] - 17, { color: st.label, font: fs, padX: 4, padY: 2 });
      drawTag(ctx, "FyA", A[0] - 17, A[1] - lf * 0.82, { color: st.label, font: fs, align: "right", padX: 4, padY: 2 });
    }
    return { fxEnd, fyEnd };
  }

  function drawCableScenario(ctx, W, H, o) {
    const S = scaleFor(W, H);
    const wide = W >= 600;
    const yb = H * (wide ? 0.48 : 0.4);
    const x0 = W * (wide ? 0.15 : 0.19);
    const x1 = W * (wide ? 0.63 : 0.58);
    const A = [x0, yb];
    const B = [x1, yb];
    const ang = (38 * Math.PI) / 180;
    const dx = Math.cos(ang);
    const dy = -Math.sin(ang);
    const cableLen = 140 * S + 28;
    const C = [B[0] + dx * cableLen, B[1] + dy * cableLen];
    const barH = clamp(10 * S, 7, 11);
    const ghost = o.step !== "s1";

    // 约束（原始结构或虚影）
    if (ghost) {
      drawPinSupport(ctx, A[0], A[1] + barH / 2, S, true);
      ctx.save();
      ctx.globalAlpha = 0.36;
      ctx.strokeStyle = COLOR.line;
      ctx.lineWidth = 1.6;
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.moveTo(B[0] + dx * (barH / 2), B[1] + dy * (barH / 2));
      ctx.lineTo(C[0], C[1]);
      ctx.stroke();
      ctx.restore();
      ctx.save();
      ctx.globalAlpha = 0.36;
      drawCableAnchor(ctx, C[0], C[1], S);
      ctx.restore();
    } else {
      drawPinSupport(ctx, A[0], A[1] + barH / 2, S, false);
      drawCableAnchor(ctx, C[0], C[1], S);
      ctx.save();
      ctx.strokeStyle = "rgba(226, 216, 194, 0.92)";
      ctx.lineWidth = 2.2;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(B[0], B[1]);
      ctx.lineTo(C[0], C[1]);
      ctx.stroke();
      ctx.restore();
    }

    drawMember(ctx, A, B, barH, {});
    drawPin(ctx, B[0], B[1], 4.2);

    // 主动力 F
    const D = [x0 + 0.56 * (x1 - x0), yb];
    const lf = 58 * S + 18;
    drawArrow(ctx, D, [D[0], D[1] + lf], COLOR.active, 3.2, { head: 11 });
    if (!o.quiz) {
      drawTag(ctx, "F", D[0], D[1] + lf + 15, { color: COLOR.active, font: wide ? FONT_SYM : FONT_SYM_S, padX: 5, padY: 2 });
    }

    // 自测时只高亮被问到的约束反力；A 端固定铰属于“其他约束”
    const pinIsTarget = o.quiz && o.quizKey === "pin";
    const cableIsTarget = o.quiz && o.quizKey === "cable";
    const pinSt = o.quiz ? reactStyle(false, true, pinIsTarget) : reactStyle(false, false, false);
    const cableSt = o.quiz ? reactStyle(false, true, cableIsTarget) : reactStyle(true, false, false);

    if (o.step !== "s1") {
      drawPinReactions(ctx, A, { S, style: pinSt, labels: o.labels && !o.quiz, wide, labelBelow: 19 });
      const Lb = 66 * S + 26;
      const tip = [B[0] + dx * Lb, B[1] + dy * Lb];
      drawArrow(ctx, B, tip, cableSt.color, cableSt.width, { glow: cableSt.glow });
      if (o.labels && !o.quiz) {
        drawTag(ctx, "FT", tip[0] - 15, tip[1] - 15, { color: cableSt.label, font: wide ? FONT_SYM : FONT_SYM_S, padX: 4, padY: 2 });
      }
    }

    if (!o.quiz && wide && o.step === "s1") {
      drawNote(ctx, "柔索（只能受拉）", (B[0] + C[0]) / 2 - 22, (B[1] + C[1]) / 2 - 24, {});
      drawNote(ctx, "固定铰支座", A[0], yb + 86, {});
    }
  }

  function drawPinRollerSmooth(ctx, W, H, o) {
    const S = scaleFor(W, H);
    const wide = W >= 600;
    const key = o.key;
    const a = key === "pin" ? 0 : (o.alpha * Math.PI) / 180;
    const yb = H * (wide ? 0.43 : 0.4);
    const x0 = W * (wide ? 0.15 : 0.19);
    const x1 = W * (wide ? (key === "pin" ? 0.83 : 0.79) : key === "pin" ? 0.77 : 0.72);
    const A = [x0, yb];
    const B = [x1, yb];
    const barH = clamp(10 * S, 7, 11);
    const ghost = o.step !== "s1";
    const tx = Math.cos(a);
    const ty = -Math.sin(a);
    // 活动铰反力方向：垂直于支承面，指向物体
    const rx = -Math.sin(a);
    const ry = -Math.cos(a);
    // 光滑接触点：梁端下缘与斜面的接触点
    const K = [x1, yb + barH / 2];

    if (ghost) {
      drawPinSupport(ctx, A[0], yb + barH / 2, S, true);
      if (key === "smooth") drawSmoothPlane(ctx, K[0], K[1], a, S, W, true);
      else drawRollerSupport(ctx, B[0], B[1], a, S, true);
    } else {
      drawPinSupport(ctx, A[0], yb + barH / 2, S, false);
      if (key === "smooth") drawSmoothPlane(ctx, K[0], K[1], a, S, W, false);
      else drawRollerSupport(ctx, B[0], B[1], a, S, false);
    }

    drawMember(ctx, A, B, barH, {});

    // 主动力
    const D = [x0 + 0.56 * (x1 - x0), yb];
    const lf = 56 * S + 18;
    drawArrow(ctx, D, [D[0], D[1] + lf], COLOR.active, 3.2, { head: 11 });
    if (!o.quiz) {
      drawTag(ctx, "F", D[0], D[1] + lf + 15, { color: COLOR.active, font: wide ? FONT_SYM : FONT_SYM_S, padX: 5, padY: 2 });
    }

    // 固定铰反力（选中“固定铰支座”时高亮）
    const pinTarget = o.quiz ? o.quizKey === "pin" : key === "pin";
    const pinStyle = o.quiz ? reactStyle(false, true, pinTarget) : reactStyle(key === "pin", false, false);
    const bTarget = o.quiz ? o.quizKey === "roller" || o.quizKey === "smooth" : true;
    const bStyle = o.quiz ? reactStyle(false, true, bTarget) : reactStyle(true, false, false);

    if (o.step !== "s1") {
      drawPinReactions(ctx, A, { S, style: pinStyle, labels: o.labels && !o.quiz, wide, labelBelow: 19 });

      // B 端反力
      const Lb = 72 * S + 24;
      let origin = B;
      let tip;
      if (key === "smooth") {
        origin = K;
        tip = [K[0] + rx * Lb, K[1] + ry * Lb];
        drawArrow(ctx, origin, tip, bStyle.color, bStyle.width, { glow: bStyle.glow });
        if (o.labels && !o.quiz) {
          drawTag(ctx, "FN", tip[0] + rx * 17, tip[1] + ry * 17, { color: bStyle.label, font: wide ? FONT_SYM : FONT_SYM_S, padX: 4, padY: 2 });
        }
      } else if (key === "roller") {
        origin = B;
        tip = [B[0] + rx * Lb, B[1] + ry * Lb];
        drawArrow(ctx, origin, tip, bStyle.color, bStyle.width, { glow: bStyle.glow });
        if (o.labels && !o.quiz) {
          drawTag(ctx, "FB", tip[0] + rx * 17, tip[1] + ry * 17, { color: bStyle.label, font: wide ? FONT_SYM : FONT_SYM_S, padX: 4, padY: 2 });
        }
      } else {
        // 固定铰场景：B 端活动铰放在水平支承面上（α = 0），只提供竖直反力
        tip = [B[0], B[1] - Lb];
        drawArrow(ctx, origin, [B[0], tip[1]], bStyle.color, bStyle.width, { glow: bStyle.glow });
        if (o.labels && !o.quiz) {
          drawTag(ctx, "FB", B[0] + 24, tip[1] + Lb * 0.34, { color: bStyle.label, font: wide ? FONT_SYM : FONT_SYM_S, align: "left", padX: 4, padY: 2 });
        }
      }

      // 方向提示：与铅垂线的夹角 α（只在完整受力图中出现）
      if (o.labels && !o.quiz && key !== "pin") {
        const hintOrigin = key === "smooth" ? K : B;
        const vLen = Lb + 14;
        ctx.save();
        ctx.setLineDash([4, 5]);
        ctx.strokeStyle = "rgba(244,236,217,0.34)";
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(hintOrigin[0], hintOrigin[1]);
        ctx.lineTo(hintOrigin[0], hintOrigin[1] - vLen);
        ctx.stroke();
        ctx.restore();
        if (o.alpha > 0.2) {
          const ar = 30 * S + 10;
          ctx.save();
          ctx.strokeStyle = COLOR.active;
          ctx.lineWidth = 2;
          ctx.beginPath();
          // 从铅垂向上（-90°）逆时针转到反力方向
          ctx.arc(hintOrigin[0], hintOrigin[1], ar, -Math.PI / 2, -Math.PI / 2 - a, true);
          ctx.stroke();
          ctx.restore();
          const midAng = -Math.PI / 2 - a / 2;
          drawTag(ctx, "α", hintOrigin[0] + Math.cos(midAng) * (ar + 16), hintOrigin[1] + Math.sin(midAng) * (ar + 16), {
            color: COLOR.active,
            font: wide ? FONT_SYM : FONT_SYM_S,
            padX: 2,
            padY: 1,
            bg: null,
          });
        }
      }
    }

    if (!o.quiz && wide && o.step === "s1") {
      drawNote(ctx, "固定铰支座", A[0], yb + 88, {});
      if (key === "smooth") drawNote(ctx, "光滑接触面", K[0] - 20, K[1] + 62, {});
      else drawNote(ctx, "活动铰支座（滚动铰支座）", B[0] - 26, yb + 82, {});
    }
    void tx;
    void ty;
  }

  function drawFixedScenario(ctx, W, H, o) {
    const S = scaleFor(W, H);
    const wide = W >= 600;
    const yb = H * (wide ? 0.5 : 0.4);
    const wallX = W * (wide ? 0.12 : 0.09);
    const A = [wallX + 3, yb];
    const B = [W * (wide ? 0.86 : 0.84), yb];
    const barH = clamp(10 * S, 7, 11);
    const ghost = o.step !== "s1";

    // 墙面
    ctx.save();
    if (ghost) ctx.globalAlpha = 0.4;
    drawWall(ctx, A[0] - 3, yb - 60 * S - 18, yb + 60 * S + 18, S, -1);
    ctx.restore();

    // 固定端处的“嵌固”短块
    if (ghost) {
      ctx.save();
      ctx.globalAlpha = 0.42;
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = COLOR.line;
      ctx.lineWidth = 1.4;
      ctx.strokeRect(A[0], yb - barH / 2 - 4, 18 * S + 8, barH + 8);
      ctx.restore();
    }

    drawMember(ctx, A, B, barH, {});

    // 主动力 F 作用于自由端 B
    const lf = 58 * S + 18;
    drawArrow(ctx, B, [B[0], B[1] + lf], COLOR.active, 3.2, { head: 11 });
    if (!o.quiz) {
      drawTag(ctx, "F", B[0], B[1] + lf + 15, { color: COLOR.active, font: wide ? FONT_SYM : FONT_SYM_S, padX: 5, padY: 2 });
    }

    const isTarget = o.quiz ? o.quizKey === "fixed" : true;
    const st = o.quiz ? reactStyle(false, true, isTarget) : reactStyle(true, false, false);
    const labels = o.labels && !o.quiz;

    if (o.step !== "s1") {
      const la = 62 * S + 12;
      const lfA = 62 * S + 12;
      // FAx
      drawArrow(ctx, A, [A[0] + la, A[1]], st.color, st.width, { glow: st.glow });
      // FAy
      drawArrow(ctx, A, [A[0], A[1] - lfA], st.color, st.width, { glow: st.glow });
      // 约束力偶 MA（逆时针假定）
      const rm = 78 * S + 12;
      drawArcArrow(ctx, A[0], A[1], rm, (80 * Math.PI) / 180, (-112 * Math.PI) / 180, true, st.color, st.width, st.glow);
      if (labels) {
        const fs = wide ? FONT_SYM : FONT_SYM_S;
        drawTag(ctx, "FxA", A[0] + la * 0.64, A[1] + 20, { color: st.label, font: fs, padX: 4, padY: 2 });
        drawTag(ctx, "FyA", A[0] + 14, A[1] - 34, { color: st.label, font: fs, align: "left", padX: 4, padY: 2 });
        drawTag(ctx, "MA", A[0] + rm * 0.74 + 22, A[1] - rm * 0.72 - 4, { color: st.label, font: fs, padX: 5, padY: 2 });
      }
    }

    if (!o.quiz && wide && o.step === "s1") {
      drawNote(ctx, "固定端约束", A[0] + 20, yb + 82, {});
      drawNote(ctx, "悬臂梁 AB", (A[0] + B[0]) / 2, yb - 26, {});
    }
  }

  function drawTwoForceFBD(ctx, W, H, o) {
    const S = scaleFor(W, H);
    const wide = W >= 600;
    const barH = clamp(9 * S, 6, 10);
    const labels = o.labels && !o.quiz;
    const target = o.quiz && o.quizKey === "twoforce";
    const stStrut = o.quiz ? reactStyle(false, true, target) : reactStyle(true, false, false);
    const stBeamOther = o.quiz ? reactStyle(false, true, o.quizKey === "pin") : reactStyle(false, false, false);

    // 实际结构中的比例：AB 水平，BC 斜向下
    const ratioL = wide ? 0.44 : 0.5;
    const ratioH = wide ? 0.3 : 0.24;
    const L = W * ratioL;
    const Hh = H * ratioH;
    const len = Math.hypot(L, Hh) || 1;
    const ux = L / len;
    const uy = -Hh / len; // C → B 的方向（右上）

    if (wide) {
      /* —— 梁 AB 的受力图（上方） —— */
      const A1 = [W * 0.14, H * 0.27];
      const B1 = [A1[0] + L, A1[1]];
      drawMember(ctx, A1, B1, barH, {});
      drawPin(ctx, A1[0], A1[1], 4);
      drawPin(ctx, B1[0], B1[1], 4);
      // 主动力
      const D1 = [A1[0] + 0.55 * L, A1[1]];
      const lf = 46 * S + 16;
      drawArrow(ctx, D1, [D1[0], D1[1] + lf], COLOR.active, 3.2, { head: 11 });
      // A 端固定铰反力
      drawPinReactions(ctx, A1, { S, style: stBeamOther, labels, wide, labelBelow: 19 });
      // B 端二力杆对梁的作用力 F′B：沿 C→B 方向（设为压力，杆推梁）
      const Lb = 62 * S + 24;
      const tipB = [B1[0] + ux * Lb, B1[1] + uy * Lb];
      drawArrow(ctx, B1, tipB, stStrut.color, stStrut.width, { glow: stStrut.glow });
      if (labels) {
        const fs = FONT_SYM;
        drawTag(ctx, "F′B", tipB[0] + 14, tipB[1] - 2, { color: stStrut.label, font: fs, align: "left", padX: 4, padY: 2 });
        drawTag(ctx, "F", D1[0], D1[1] + lf + 15, { color: COLOR.active, font: fs, padX: 5, padY: 2 });
        drawTag(ctx, "梁 AB 的受力图", A1[0] - 4, H * 0.115, { color: P.mint, align: "left", font: FONT_TXT, padX: 0, padY: 0, bg: null });
      }
      /* —— 二力杆 BC 的受力图（右下方，移出放置） —— */
      const Ls = W * 0.3;
      const C2 = [W * 0.42, H * 0.86];
      const B2 = [C2[0] + ux * Ls, C2[1] + uy * Ls];
      drawMember(ctx, C2, B2, barH, { fill: "rgba(154, 196, 188, 0.9)" });
      drawPin(ctx, C2[0], C2[1], 4);
      drawPin(ctx, B2[0], B2[1], 4);
      const Lf = 58 * S + 16;
      const nx = -uy;
      const ny = ux;
      // 压力：B 端力指向 C（沿 -u），C 端力指向 B（沿 +u）
      drawArrow(ctx, B2, [B2[0] - ux * Lf, B2[1] - uy * Lf], stStrut.color, stStrut.width, { glow: stStrut.glow });
      drawArrow(ctx, C2, [C2[0] + ux * Lf, C2[1] + uy * Lf], stStrut.color, stStrut.width, { glow: stStrut.glow });
      if (labels) {
        const fs = FONT_SYM;
        drawTag(ctx, "FB", B2[0] + ux * 10 + nx * 18, B2[1] + uy * 10 + ny * 18, { color: stStrut.label, font: fs, padX: 4, padY: 2 });
        drawTag(ctx, "FC", C2[0] - ux * 10 + nx * 18, C2[1] - uy * 10 + ny * 18, { color: stStrut.label, font: fs, padX: 4, padY: 2 });
        drawTag(ctx, "二力杆 BC 的受力图", C2[0] - 6, H * 0.55, { color: P.mint, align: "left", font: FONT_TXT, padX: 0, padY: 0, bg: null });
        drawNote(ctx, "FB 与 FC 等值、反向、共线，沿 BC 连线", W * 0.54, H * 0.955, {
          color: "rgba(244,236,217,0.55)",
        });
      }
    } else {
      /* —— 窄屏：上下排布 —— */
      const A1 = [W * 0.15, H * 0.2];
      const B1 = [A1[0] + L, A1[1]];
      drawMember(ctx, A1, B1, barH, {});
      drawPin(ctx, A1[0], A1[1], 3.4);
      drawPin(ctx, B1[0], B1[1], 3.4);
      const D1 = [A1[0] + 0.55 * L, A1[1]];
      const lf = 36 * S + 12;
      drawArrow(ctx, D1, [D1[0], D1[1] + lf], COLOR.active, 2.8, { head: 9 });
      drawPinReactions(ctx, A1, { S, style: stBeamOther, labels, wide, labelBelow: 17 });
      const Lb = 42 * S + 18;
      const tipB = [B1[0] + ux * Lb, B1[1] + uy * Lb];
      drawArrow(ctx, B1, tipB, stStrut.color, stStrut.width, { glow: stStrut.glow });
      if (labels) {
        drawTag(ctx, "F′B", tipB[0] + 2, tipB[1] - 14, { color: stStrut.label, font: FONT_SYM_S, padX: 3, padY: 1 });
        drawTag(ctx, "F", D1[0], D1[1] + lf + 12, { color: COLOR.active, font: FONT_SYM_S, padX: 4, padY: 1 });
      }
      const Ls = W * 0.4;
      const C2 = [W * 0.3, H * 0.88];
      const B2 = [C2[0] + ux * Ls, C2[1] + uy * Ls];
      drawMember(ctx, C2, B2, barH, { fill: "rgba(154, 196, 188, 0.9)" });
      drawPin(ctx, C2[0], C2[1], 3.4);
      drawPin(ctx, B2[0], B2[1], 3.4);
      const Lf = 40 * S + 12;
      const nx2 = -uy;
      const ny2 = ux;
      drawArrow(ctx, B2, [B2[0] - ux * Lf, B2[1] - uy * Lf], stStrut.color, stStrut.width, { glow: stStrut.glow });
      drawArrow(ctx, C2, [C2[0] + ux * Lf, C2[1] + uy * Lf], stStrut.color, stStrut.width, { glow: stStrut.glow });
      if (labels) {
        drawTag(ctx, "FB", B2[0] + ux * 6 + nx2 * 14, B2[1] + uy * 6 + ny2 * 14, { color: stStrut.label, font: FONT_SYM_S, padX: 3, padY: 1 });
        drawTag(ctx, "FC", C2[0] - ux * 6 + nx2 * 14, C2[1] - uy * 6 + ny2 * 14, { color: stStrut.label, font: FONT_SYM_S, padX: 3, padY: 1 });
      }
    }
  }

  function drawTwoForceStructure(ctx, W, H, o) {
    const S = scaleFor(W, H);
    const wide = W >= 600;
    const barH = clamp(10 * S, 7, 11);
    const wallX = W * (wide ? 0.1 : 0.08);
    const ya = H * (wide ? 0.34 : 0.32);
    const A = [wallX + 3, ya];
    const L = W * (wide ? 0.46 : 0.5);
    const B = [A[0] + L, ya];
    const Hh = H * (wide ? 0.32 : 0.26);
    const C = [A[0], ya + Hh];
    drawWall(ctx, A[0] - 3, ya - 44 * S - 8, C[1] + 34 * S + 8, S, -1);
    drawMember(ctx, C, B, barH, { fill: "rgba(168, 200, 192, 0.94)" });
    drawMember(ctx, A, B, barH, {});
    drawPin(ctx, A[0], A[1], 5);
    drawPin(ctx, B[0], B[1], 5);
    drawPin(ctx, C[0], C[1], 5);
    // 主动力
    const D = [A[0] + 0.55 * L, ya];
    const lf = 58 * S + 18;
    drawArrow(ctx, D, [D[0], D[1] + lf], COLOR.active, 3.2, { head: 11 });
    if (!o.quiz) {
      drawTag(ctx, "F", D[0], ya + lf + 15, { color: COLOR.active, font: wide ? FONT_SYM : FONT_SYM_S, padX: 5, padY: 2 });
    }
    if (!o.quiz && wide) {
      drawNote(ctx, "固定铰支座", A[0] + 4, ya - 36 * S - 22, {});
      drawNote(ctx, "梁 AB（研究对象）", (A[0] + B[0]) / 2, ya - 28, {});
      drawNote(ctx, "二力杆 BC", C[0] + (B[0] - C[0]) * 0.58 + 34, C[1] + (B[1] - C[1]) * 0.58 + 16, { color: "rgba(154,214,200,0.85)" });
    }
  }

  // 自测时只画二力杆本身（与梁分开），高亮两端等值、反向、共线的力
  function drawTwoForceQuiz(ctx, W, H, o) {
    const S = scaleFor(W, H);
    const wide = W >= 600;
    const barH = clamp(10 * S, 7, 11);
    const L = W * (wide ? 0.44 : 0.5);
    const Hh = H * (wide ? 0.3 : 0.24);
    const len = Math.hypot(L, Hh) || 1;
    const ux = L / len;
    const uy = -Hh / len; // C → B
    const Ls = wide ? W * 0.34 : W * 0.42;
    const C = wide ? [W * 0.28, H * 0.72] : [W * 0.18, H * 0.58];
    const B = [C[0] + ux * Ls, C[1] + uy * Ls];
    drawMember(ctx, C, B, barH, { fill: "rgba(168, 200, 192, 0.94)" });
    drawPin(ctx, C[0], C[1], 4.6);
    drawPin(ctx, B[0], B[1], 4.6);
    const st = reactStyle(false, true, true);
    const Lf = 58 * S + 18;
    drawArrow(ctx, B, [B[0] - ux * Lf, B[1] - uy * Lf], st.color, st.width, { glow: st.glow });
    drawArrow(ctx, C, [C[0] + ux * Lf, C[1] + uy * Lf], st.color, st.width, { glow: st.glow });
  }

  /* ───────────── 场景总控 ───────────── */

  function drawScene(ctx, key, W, H, o) {
    if (key === "twoforce") {
      if (o.quiz) drawTwoForceQuiz(ctx, W, H, o);
      else if (o.step === "s1") drawTwoForceStructure(ctx, W, H, o);
      else drawTwoForceFBD(ctx, W, H, o);
    } else if (key === "cable") {
      drawCableScenario(ctx, W, H, o);
    } else if (key === "fixed") {
      drawFixedScenario(ctx, W, H, o);
    } else {
      drawPinRollerSmooth(ctx, W, H, o);
    }
  }

  /* ───────────── 注册模型 ───────────── */

  Lab.register({
    id: "constraints",
    chapter: 2,
    priority: 15,
    title: "约束反力与受力图",
    subtitle: "点选六种常见约束，从原结构一步步走到受力图：柔索沿索、光滑面沿公法线、活动铰垂直支承面、固定铰反力过铰心（列平衡方程时常用两个正交分力）、固定端两分力加力偶、二力杆沿两铰连线。",
    type: "参数交互",
    stars: 5,
    page: "教材第 35–40 页",
    tags: ["约束类型", "约束反力", "受力图", "二力杆", "隐藏标注自测"],
    render(mount, L) {
      const util = L.util;

      let activeKey = "roller";
      let alpha = 20;
      let step = "s3";
      let quizKey = null;

      const workbench = document.createElement("div");
      workbench.className = "workbench wb-constraints";
      workbench.innerHTML = [
        '<section class="stage-panel">',
        '  <div class="stage-topbar">',
        '    <div class="stage-heading">',
        '      <div class="stage-title">约束反力与受力图</div>',
        '      <div class="stage-subtitle">先判断反力个数与方向，再逐步显示验证</div>',
        "    </div>",
        '    <div class="stage-tools" data-tools></div>',
        "  </div>",
        '  <div class="canvas-wrap is-tall" data-stage>',
        '    <span class="stage-tag"><i></i>受力图工坊</span>',
        "  </div>",
        '  <div class="stage-caption" data-caption></div>',
        "</section>",
        '<aside class="control-panel">',
        '  <div class="panel-heading"><strong>控制台</strong><span>LIVE</span></div>',
        '  <div class="quiz-only-note">自测进行中：请在画布右上角浮层作答；结束自测后恢复控制台。</div>',
        '  <div class="control-scroll">',
        '    <section class="control-section">',
        '      <h4 class="control-heading">约束图鉴</h4>',
        '      <div class="constraint-gallery" role="group" aria-label="约束类型" data-gallery></div>',
        "    </section>",
        '    <section class="control-section">',
        '      <h4 class="control-heading">逐步显示 · 先判断再揭晓</h4>',
        '      <div class="constraint-step" data-step></div>',
        '      <div class="constraint-alpha" data-alpha></div>',
        "    </section>",
        '    <section class="control-section">',
        '      <h4 class="control-heading">实时读数</h4>',
        '      <div class="readout-grid constraint-readouts" data-readouts></div>',
        "    </section>",
        '    <section class="control-section">',
        '      <div class="callout constraint-callout" data-callout></div>',
        "    </section>",
        "  </div>",
        "</aside>",
      ].join("\n");
      mount.appendChild(workbench);

      const toolsEl = workbench.querySelector("[data-tools]");
      const stageEl = workbench.querySelector("[data-stage]");
      const captionEl = workbench.querySelector("[data-caption]");
      const galleryEl = workbench.querySelector("[data-gallery]");
      const stepHost = workbench.querySelector("[data-step]");
      const alphaHost = workbench.querySelector("[data-alpha]");
      const readoutHost = workbench.querySelector("[data-readouts]");
      const calloutEl = workbench.querySelector("[data-callout]");
      const controlScroll = workbench.querySelector(".control-scroll");

      const c = L.mountCanvas(stageEl, { label: "约束反力与受力图" });
      const ctx = c.ctx;

      /* —— 约束图鉴 —— */
      const cardBtns = {};
      SCEN.forEach((sc) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "constraint-card";
        b.dataset.key = sc.key;
        b.setAttribute("aria-pressed", "false");
        b.innerHTML =
          '<span class="constraint-ico">' + ICONS[sc.key] + '</span><span class="constraint-name">' + util.esc(sc.name) + "</span>";
        b.addEventListener("click", () => {
          select(sc.key);
        });
        cardBtns[sc.key] = b;
        galleryEl.appendChild(b);
      });

      /* —— 逐步显示 —— */
      const stepSeg = L.ui.segmented(stepHost, {
        label: "显示到哪一步（选 ① 先把反力藏起来自己判断）",
        options: [
          ["① 原结构", "s1"],
          ["② 画反力", "s2"],
          ["③ 完整受力图", "s3"],
        ],
        value: step,
        onChange(v) {
          step = v;
          draw();
          updateCaption();
        },
      });

      /* —— 支承面倾角（仅活动铰 / 光滑面场景有用） —— */
      const alphaSlider = L.ui.slider(alphaHost, {
        label: "支承面倾角 α",
        min: 0,
        max: 40,
        step: 1,
        value: alpha,
        unit: "°",
        decimals: 0,
        onInput(v) {
          alpha = v;
          draw();
          updateInfo();
        },
      });

      /* —— 读数 —— */
      const rReaction = L.ui.readout(readoutHost, { label: "约束反力" });
      const rCount = L.ui.readout(readoutHost, { label: "反力个数" });
      const rBasis = L.ui.readout(readoutHost, { label: "方向判据" });
      const rTilt = L.ui.readout(readoutHost, { label: "反力与铅垂线夹角" });
      const rBody = L.ui.readout(readoutHost, { label: "研究对象" });

      /* —— 自测 —— */
      let quiz = null;

      function maskQuiz(on) {
        workbench.classList.toggle("is-quizzing", !!on);
        if (controlScroll) controlScroll.setAttribute("aria-hidden", on ? "true" : "false");
      }

      quiz = L.ui.selfTest({
        toolbar: toolsEl,
        stage: stageEl,
        title: "隐藏标注 · 自测",
        prompt: "画布中高亮的约束反力来自哪种约束？",
        items: SCEN.map((sc) => ({ key: sc.key, label: sc.name, detail: sc.detail })),
        onStart() {
          quizKey = null;
          maskQuiz(true);
        },
        onHighlight(item) {
          quizKey = item.key;
          maskQuiz(true);
          draw();
        },
        onClear() {
          quizKey = null;
          maskQuiz(false);
          draw();
        },
      });

      function select(key) {
        if (quiz && quiz.active) quiz.close();
        activeKey = key;
        updateGallery();
        updateInfo();
        updateAlphaVisibility();
        updateCaption();
        draw();
      }

      function updateGallery() {
        SCEN.forEach((sc) => {
          const b = cardBtns[sc.key];
          const on = sc.key === activeKey;
          b.classList.toggle("is-active", on);
          b.setAttribute("aria-pressed", String(on));
        });
      }

      function updateAlphaVisibility() {
        const show = activeKey === "roller" || activeKey === "smooth";
        alphaSlider.root.hidden = !show;
        alphaHost.classList.toggle("is-off", !show);
        alphaHost.dataset.offNote = show ? "" : "当前约束的斜度不随滑杆变化";
      }

      function updateInfo() {
        const sc = BY_KEY[activeKey];
        rReaction.set(sc.reaction, "accent");
        rCount.set(sc.count);
        rBasis.set(sc.basis, "good");
        let tilt = sc.tilt;
        if (activeKey === "roller" || activeKey === "smooth") tilt = "偏离铅垂 " + alpha + "°";
        rTilt.set(tilt, "blue");
        rBody.set(sc.fbd);
        calloutEl.innerHTML =
          '<div class="constraint-callout-head"><strong>易错点：</strong>' +
          util.esc(sc.pitfall) +
          "</div>" +
          '<div class="constraint-callout-detail">' +
          util.esc(sc.spot) +
          "</div>";
      }

      function updateCaption() {
        const sc = BY_KEY[activeKey];
        let html = "";
        if (step === "s1") {
          html = "<strong>第 1 步 · 原结构：</strong>约束还没有解除。先判断：" + util.esc(sc.name) + " 提供几个反力？方向如何？再点“② 画反力”。";
        } else if (step === "s2") {
          html = "<strong>第 2 步 · 画反力：</strong>取分离体、解除约束，只画主动力与约束反力，暂不标注名称与方向依据。核对个数后点“③ 完整受力图”。";
        } else {
          html = "<strong>观察：</strong>" + util.esc(sc.detail);
        }
        captionEl.innerHTML = html;
      }

      function draw() {
        if (!c) return;
        c.begin();
        const W0 = c.w;
        const H0 = c.h;
        if (!W0 || !H0) return;
        const quiz = quizKey != null;
        const key = quiz ? quizKey : activeKey;
        const sc = BY_KEY[key];
        const effStep = quiz ? "s3" : step;

        // 自测时把画面让到左侧（宽屏）或上半区（窄屏），避免被浮层遮住
        let W = W0;
        let H = H0;
        ctx.save();
        if (quiz) {
          if (W0 >= 640) {
            W = W0 - 342;
          } else {
            H = H0 * 0.64;
          }
        }
        const wide = W >= 600;
        const S = scaleFor(W, H);
        const o = {
          key,
          alpha,
          step: effStep,
          labels: effStep === "s3" && !quiz,
          quiz,
          quizKey,
          wide,
          S,
        };
        drawScene(ctx, key, W, H, o);

        if (!quiz) {
          // 顶部标题条
          if (wide) {
            drawTag(ctx, sc.name + " · " + STEP_LABEL[effStep], W / 2, 20, {
              color: P.cream,
              bg: "rgba(8, 20, 16, 0.6)",
              font: FONT_TXT,
              padX: 12,
              padY: 4,
            });
          }
          // 底部提示
          let hint = "";
          if (effStep === "s1") hint = "先判断：该约束提供几个反力？方向如何？再点 ② 画反力";
          else if (effStep === "s2") hint = "反力已画出、名称已隐去：核对个数与方向，再点 ③ 完整受力图";
          if (hint) {
            drawNote(ctx, hint, W / 2, H - 17, {
              color: "rgba(244, 236, 217, 0.58)",
              font: wide ? FONT_TXT_S : FONT_NOTE,
            });
          }
        }
        ctx.restore();
      }

      c.onResize = function () {
        draw();
      };

      /* —— 初始化 —— */
      select(activeKey);
      // 初次布局后画一次（等一帧 resize 完成）
      let initialRaf = 0;
      initialRaf = requestAnimationFrame(() => {
        if (c) draw();
      });

      return {
        destroy() {
          if (initialRaf) cancelAnimationFrame(initialRaf);
          if (c) c.destroy();
        },
      };
    },
  });
})();
