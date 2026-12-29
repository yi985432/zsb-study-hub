/*!
 * 液压元件与基本回路
 * 定量泵 + 进油节流调速 + 三位四通换向阀（O 型中位）+ 单杆活塞式液压缸。
 * 支持换向、差动快进、负载 / 节流开度 / 阀口系数联动；附溢流阀 / 减压阀 / 顺序阀同步对照。
 */
(function () {
  "use strict";

  const util = Lab.util;
  const draw = Lab.draw;

  /* ── 液压参数 ── */
  const D = 80; // 缸筒内径 mm
  const d = 45; // 活塞杆直径 mm
  const STROKE = 160; // 行程 mm
  const A1 = (Math.PI * D * D) / 4; // 无杆腔面积 mm²
  const A2 = (Math.PI * (D * D - d * d)) / 4; // 有杆腔面积 mm²
  const A3 = (Math.PI * d * d) / 4; // 差动有效面积 = 杆截面 mm²
  const PSET = 4.0; // 溢流阀调定压力 MPa
  const P_RETURN = 0.8; // 回程阻力折算压力 MPa
  const PUMPS = 20; // 默认泵流量 L/min
  const KVALVE = 10.84; // 默认阀口系数 L/(min·√MPa)：薄壁孔 m=0.5，使全开、3 kN 时 q≈20 L/min

  const ROLE = {
    pressure: { color: "#ff7a45", light: "#ffd6c4", title: "压力油" },
    ret: { color: "#6bc7e8", light: "#d6f1fb", title: "回油" },
    suction: { color: "#7bd88f", light: "#d9f5de", title: "吸油" },
    control: { color: "#b69cff", light: "#e8e0ff", title: "控制油" },
    off: { color: "#93a49c", light: "#d2d9d5", title: "未接通" },
  };

  const FONT = '600 10.5px "Segoe UI", "Microsoft YaHei", "PingFang SC", sans-serif';
  const FONT_B = '700 11px "Segoe UI", "Microsoft YaHei", "PingFang SC", sans-serif';
  const FONT_S = '600 9.5px "Segoe UI", "Microsoft YaHei", "PingFang SC", sans-serif';

  function clamp(v, a, b) {
    return Math.max(a, Math.min(b, v));
  }

  /* ── 画线工具 ── */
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

  function pointOnPath(pts, frac) {
    let total = 0;
    const segs = [];
    for (let i = 1; i < pts.length; i++) {
      const l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
      segs.push(l);
      total += l;
    }
    let target = total * clamp(frac, 0, 1);
    for (let i = 0; i < segs.length; i++) {
      if (target <= segs[i] || i === segs.length - 1) {
        const t = segs[i] > 0 ? clamp(target / segs[i], 0, 1) : 0;
        const x = util.lerp(pts[i][0], pts[i + 1][0], t);
        const y = util.lerp(pts[i][1], pts[i + 1][1], t);
        const ang = Math.atan2(pts[i + 1][1] - pts[i][1], pts[i + 1][0] - pts[i][0]);
        return { x, y, ang };
      }
      target -= segs[i];
    }
    return { x: pts[0][0], y: pts[0][1], ang: 0 };
  }

  function arrowHead(ctx, x, y, ang, size, color) {
    ctx.save();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(ang) * size * 0.7, y + Math.sin(ang) * size * 0.7);
    ctx.lineTo(x - Math.cos(ang - 0.48) * size, y - Math.sin(ang - 0.48) * size);
    ctx.lineTo(x - Math.cos(ang + 0.48) * size, y - Math.sin(ang + 0.48) * size);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function arrowOnPath(ctx, pts, dir, color, size, frac) {
    const p = pointOnPath(pts, frac == null ? 0.55 : frac);
    arrowHead(ctx, p.x, p.y, p.ang + (dir < 0 ? Math.PI : 0), size, color);
  }

  /** 画一条油路：底色 + 流动虚线 + 方向箭头。flow 单位 L/min，0 时不流动。 */
  function pipe(ctx, pts, roleKey, flow, t, opts) {
    opts = opts || {};
    const role = ROLE[roleKey] || ROLE.off;
    const wdt = opts.width == null ? 6 : opts.width;
    const alpha = opts.alpha == null ? 1 : opts.alpha;
    const dir = opts.dir === -1 ? -1 : 1;
    const off = roleKey === "off";
    strokeLine(ctx, pts, "rgba(3,10,8,0.78)", wdt + 3.6, 0.85 * alpha);
    strokeLine(ctx, pts, role.color, wdt, (off ? 0.55 : 0.92) * alpha, off ? [5, 6] : null);
    if (!off && flow > 0.05) {
      const speed = 18 + Math.min(flow, 42) * 2.0;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = role.light;
      ctx.lineWidth = Math.max(1.8, wdt * 0.42);
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.setLineDash([Math.max(5, wdt * 1.05), Math.max(8, wdt * 1.9)]);
      ctx.lineDashOffset = -dir * t * speed;
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
      ctx.stroke();
      ctx.restore();
      if (opts.arrow !== false) {
        arrowOnPath(ctx, pts, dir, role.light, Math.max(5, wdt * 0.95), opts.arrowT == null ? 0.55 : opts.arrowT);
      }
    }
  }

  function tag(ctx, text, x, y, opts) {
    opts = opts || {};
    draw.label(ctx, text, x, y, {
      color: opts.color || "rgba(244,236,217,0.86)",
      bg: opts.bg === null ? null : opts.bg || "rgba(7,19,15,0.8)",
      border: opts.border || "rgba(244,236,217,0.08)",
      font: opts.font || FONT_S,
      align: opts.align || "center",
      padX: opts.padX == null ? 5 : opts.padX,
      padY: opts.padY == null ? 2.5 : opts.padY,
    });
  }

  /* ── 布置：宽屏经典回路 / 窄屏紧凑回路 ── */
  function makeLayout(w, h) {
    if (w >= 600) {
      const k = clamp(w / 760, 0.82, 1.22);
      const tank = { left: 0.045 * w, right: 0.36 * w, top: 0.86 * h, bottom: 0.94 * h };
      const pump = { x: 0.13 * w, y: 0.63 * h, r: 19 * k };
      const filter = { x: pump.x, y: 0.76 * h, r: 11 * k };
      const headerY = 0.24 * h;
      const rel = { x: 0.27 * w, y: 0.42 * h, w: 52 * k, h: 54 * k };
      const throttle = { x: 0.39 * w, y: headerY, w: 56 * k, h: 27 * k };
      const gauge = { x: pump.x, y: 0.115 * h, r: 13 * k };
      const cx = 0.56 * w;
      const cy = 0.48 * h;
      const bw = 46 * k;
      const bh = 64 * k;
      const gap = 3 * k;
      const top = cy - bh / 2;
      const bottom = cy + bh / 2;
      const off = 13 * k;
      const valve = {
        cx,
        cy,
        bw,
        bh,
        gap,
        top,
        bottom,
        left: cx - 1.5 * bw - gap,
        center: cx - bw / 2,
        right: cx + bw / 2 + gap,
        A: { x: cx - off, y: top },
        B: { x: cx + off, y: top },
        P: { x: cx - off, y: bottom },
        T: { x: cx + off, y: bottom },
      };
      const cyCyl = 0.3 * h;
      const barrel = { left: 0.605 * w, right: 0.795 * w, top: cyCyl - 33 * k, bottom: cyCyl + 33 * k };
      const pistonW = 10 * k;
      const strokePx = barrel.right - barrel.left - 26 * k;
      const pistonMin = barrel.left + 8 * k;
      const rodEndMin = barrel.right + 14 * k; // 缩回到位时杆端也在缸外
      const rodEndMax = rodEndMin + strokePx;
      const xA = barrel.left + 6 * k;
      const xB = barrel.right - 8 * k;
      const yA = 0.12 * h;
      const yB = 0.16 * h;
      const xPdown = 0.45 * w;
      const yPlow = 0.66 * h;
      const yTlow = 0.72 * h;
      const xT = 0.33 * w;
      const bridgeY = yB + 16 * k;
      const L = {
        wide: true,
        w,
        h,
        k,
        tank,
        pump,
        filter,
        headerY,
        rel,
        throttle,
        gauge,
        valve,
        barrel,
        cyCyl,
        pistonW,
        strokePx,
        pistonMin,
        rodEndMin,
        rodEndMax,
        xA,
        xB,
        yA,
        yB,
        xPdown,
        yPlow,
        yTlow,
        xT,
        bridge: {
          pts: [
            [valve.B.x, bridgeY],
            [valve.A.x, bridgeY],
          ],
          dir: -1,
          label: [(valve.A.x + valve.B.x) / 2, yA - 15],
          align: "center",
        },
        diffBox: {
          x: (valve.A.x + valve.B.x) / 2,
          y: bridgeY,
          w: Math.min(16 * k, 2 * off - 6),
          h: 13 * k,
        },
      };
      L.pipes = {
        suction: [
          [pump.x, tank.top],
          [pump.x, pump.y + pump.r],
        ],
        riserLow: [
          [pump.x, pump.y - pump.r],
          [pump.x, rel.y],
        ],
        riserHigh: [
          [pump.x, rel.y],
          [pump.x, headerY],
        ],
        reliefBranch: [
          [pump.x, rel.y],
          [rel.x - rel.w / 2, rel.y],
        ],
        reliefOut: [
          [rel.x, rel.y + rel.h / 2],
          [rel.x, tank.top],
        ],
        header: [
          [pump.x, headerY],
          [xPdown, headerY],
          [xPdown, yPlow],
          [valve.P.x, yPlow],
          [valve.P.x, valve.bottom],
        ],
        T: [
          [valve.T.x, valve.bottom],
          [valve.T.x, yTlow],
          [xT, yTlow],
          [xT, tank.top],
        ],
        A: [
          [valve.A.x, valve.top],
          [valve.A.x, yA],
          [xA, yA],
          [xA, barrel.top],
        ],
        B: [
          [valve.B.x, valve.top],
          [valve.B.x, yB],
          [xB, yB],
          [xB, barrel.top],
        ],
        gauge: [
          [pump.x, headerY],
          [pump.x, gauge.y + gauge.r],
        ],
      };
      return L;
    }

    // 窄屏：竖向紧凑布置
    const tank = { left: 14, right: 176, top: h - 50, bottom: h - 12 };
    const pump = { x: 52, y: tank.top - 80, r: 15 };
    const filter = { x: 52, y: tank.top - 41, r: 8.5 };
    const rel = { x: 106, y: tank.top - 150, w: 44, h: 40 };
    const headerY = 145;
    const throttle = { x: 92, y: headerY, w: 46, h: 22 };
    const cx = w * 0.69;
    const cy = 198;
    const bw = 42;
    const bh = 56;
    const gap = 2;
    const top = cy - bh / 2;
    const bottom = cy + bh / 2;
    const off = 9;
    const valve = {
      cx,
      cy,
      bw,
      bh,
      gap,
      top,
      bottom,
      left: cx - 1.5 * bw - gap,
      center: cx - bw / 2,
      right: cx + bw / 2 + gap,
      A: { x: cx - off, y: top },
      B: { x: cx + off, y: top },
      P: { x: cx - off, y: bottom },
      T: { x: cx + off, y: bottom },
    };
    const cyCyl = 76;
    const barrel = { left: 36, right: w - 80, top: 46, bottom: 106 };
    const pistonW = 8;
    const strokePx = 58;
    const pistonMin = barrel.left + 8;
    const rodEndMax = w - 16;
    const rodEndMin = rodEndMax - strokePx;
    const xA = barrel.left + 5;
    const xB = barrel.right - 10;
    const yA = 126;
    const yB = 112;
    const xPdown = 132;
    const yPlow = 262;
    const yTlow = 284;
    const xT = 160;
    const bridgeY = 148;
    const L = {
      wide: false,
      w,
      h,
      k: 1,
      tank,
      pump,
      filter,
      headerY,
      rel,
      throttle,
      gauge: null,
      valve,
      barrel,
      cyCyl,
      pistonW,
      strokePx,
      pistonMin,
      rodEndMin,
      rodEndMax,
      xA,
      xB,
      yA,
      yB,
      xPdown,
      yPlow,
      yTlow,
      xT,
      bridge: {
        pts: [
          [valve.B.x, bridgeY],
          [valve.A.x, bridgeY],
        ],
        dir: -1,
        label: [valve.B.x + 6, bridgeY + 1],
        align: "left",
      },
      diffBox: {
        x: (valve.A.x + valve.B.x) / 2,
        y: bridgeY,
        w: Math.min(11, 2 * off - 6),
        h: 10,
      },
    };
    L.pipes = {
      suction: [
        [pump.x, tank.top],
        [pump.x, pump.y + pump.r],
      ],
      riserLow: [
        [pump.x, pump.y - pump.r],
        [pump.x, rel.y],
      ],
      riserHigh: [
        [pump.x, rel.y],
        [pump.x, headerY],
      ],
      reliefBranch: [
        [pump.x, rel.y],
        [rel.x - rel.w / 2, rel.y],
      ],
      reliefOut: [
        [rel.x, rel.y + rel.h / 2],
        [rel.x, tank.top],
      ],
      header: [
        [pump.x, headerY],
        [xPdown, headerY],
        [xPdown, yPlow],
        [valve.P.x, yPlow],
        [valve.P.x, valve.bottom],
      ],
      T: [
        [valve.T.x, valve.bottom],
        [valve.T.x, yTlow],
        [xT, yTlow],
        [xT, tank.top],
      ],
      A: [
        [valve.A.x, valve.top],
        [valve.A.x, yA],
        [xA, yA],
        [xA, barrel.top],
      ],
      B: [
        [valve.B.x, valve.top],
        [valve.B.x, yB],
        [xB, yB],
        [xB, barrel.top],
      ],
      gauge: null,
    };
    return L;
  }

  /* ── 元件画法 ── */
  function drawTank(ctx, L, t) {
    const { tank } = L;
    const left = tank.left;
    const right = tank.right;
    const top = tank.top;
    const bottom = tank.bottom;
    const oilTop = top + (bottom - top) * 0.3;
    ctx.save();
    // 油液
    ctx.beginPath();
    ctx.moveTo(left + 5, oilTop);
    const n = 8;
    for (let i = 1; i <= n; i++) {
      const x = left + 5 + ((right - left - 10) * i) / n;
      const y = oilTop + Math.sin(t * 1.4 + i * 0.9) * 1.1;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(right - 5, bottom - 4);
    ctx.lineTo(left + 5, bottom - 4);
    ctx.closePath();
    ctx.fillStyle = "rgba(231,178,79,0.18)";
    ctx.fill();
    // U 形箱体
    strokeLine(
      ctx,
      [
        [left, top - 4],
        [left, bottom],
        [right, bottom],
        [right, top - 4],
      ],
      "#9fb3ab",
      3,
      0.95,
    );
    strokeLine(
      ctx,
      [
        [left, top - 4],
        [left - 7, top - 4],
      ],
      "#9fb3ab",
      3,
      0.95,
    );
    strokeLine(
      ctx,
      [
        [right, top - 4],
        [right + 7, top - 4],
      ],
      "#9fb3ab",
      3,
      0.95,
    );
    ctx.restore();
    tag(ctx, "油箱", (left + right) / 2, (top + bottom) / 2 + 2, {
      font: FONT,
      color: "#f4ecd9",
      bg: "rgba(7,19,15,0.62)",
      border: null,
    });
  }

  function drawFilter(ctx, L) {
    const { x, y, r } = L.filter;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(x, y - r);
    ctx.lineTo(x + r, y);
    ctx.lineTo(x, y + r);
    ctx.lineTo(x - r, y);
    ctx.closePath();
    ctx.fillStyle = "#12241d";
    ctx.fill();
    ctx.strokeStyle = ROLE.suction.color;
    ctx.lineWidth = 2.2;
    ctx.stroke();
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(x - r * 0.62, y);
    ctx.lineTo(x + r * 0.62, y);
    ctx.strokeStyle = ROLE.suction.light;
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.restore();
  }

  function drawPump(ctx, L, t) {
    const { x, y, r } = L.pump;
    ctx.save();
    draw.circle(ctx, x, y, r, { fill: "#13261f", color: ROLE.pressure.color, width: 2.6 });
    // 出油三角
    ctx.beginPath();
    ctx.moveTo(x, y - r + 4);
    ctx.lineTo(x - r * 0.42, y + r * 0.34);
    ctx.lineTo(x + r * 0.42, y + r * 0.34);
    ctx.closePath();
    ctx.fillStyle = ROLE.pressure.color;
    ctx.fill();
    // 转向小弧线
    ctx.strokeStyle = "rgba(244,236,217,0.55)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(x, y, r + 5, -0.9 + Math.sin(t * 1.2) * 0.12, 0.35);
    ctx.stroke();
    arrowHead(ctx, x + Math.cos(0.42) * (r + 5), y + Math.sin(0.42) * (r + 5), 0.42 + Math.PI / 2, 5, "rgba(244,236,217,0.65)");
    ctx.restore();
  }

  function drawGauge(ctx, L, p) {
    const g = L.gauge;
    if (!g) return;
    ctx.save();
    draw.circle(ctx, g.x, g.y, g.r, { fill: "#12241d", color: "#b8c7c1", width: 2 });
    // 刻度
    for (let i = 0; i <= 4; i++) {
      const a = -Math.PI * 0.75 + (i / 4) * Math.PI * 1.5;
      ctx.strokeStyle = "rgba(244,236,217,0.4)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(g.x + Math.cos(a) * g.r * 0.7, g.y + Math.sin(a) * g.r * 0.7);
      ctx.lineTo(g.x + Math.cos(a) * g.r * 0.88, g.y + Math.sin(a) * g.r * 0.88);
      ctx.stroke();
    }
    const ang = -Math.PI * 0.75 + clamp(p / 6, 0, 1) * Math.PI * 1.5;
    ctx.strokeStyle = "#ffb18e";
    ctx.lineWidth = 1.8;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(g.x, g.y);
    ctx.lineTo(g.x + Math.cos(ang) * g.r * 0.72, g.y + Math.sin(ang) * g.r * 0.72);
    ctx.stroke();
    ctx.fillStyle = "#f4ecd9";
    ctx.beginPath();
    ctx.arc(g.x, g.y, 1.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  /** 溢流阀：左进、下出，弹簧在上；内控油从进口引到阀芯底部（紫色虚线）。 */
  function drawRelief(ctx, L, s) {
    const { x, y, w, h } = L.rel;
    const left = x - w / 2;
    const top = y - h / 2;
    const bottom = y + h / 2;
    const lift = s.reliefOpen ? 1 : 0;
    ctx.save();
    if (s.reliefOpen) {
      ctx.shadowColor = "rgba(255,122,69,0.5)";
      ctx.shadowBlur = 10;
    }
    draw.box(ctx, left, top, w, h, {
      radius: 6,
      fill: "#12241d",
      stroke: s.reliefOpen ? ROLE.pressure.color : "rgba(169,187,180,0.65)",
      width: 1.8,
    });
    ctx.shadowBlur = 0;
    ctx.restore();
    const cx = x;
    // 弹簧（上）
    const springTop = top + 7;
    const springBot = top + h * 0.3;
    const coils = 4;
    const pts = [[cx, springBot]];
    for (let i = 0; i < coils; i++) {
      const y1 = springBot - ((i + 0.5) / coils) * (springBot - springTop);
      pts.push([cx - w * 0.12, y1]);
      const y2 = springBot - ((i + 1) / coils) * (springBot - springTop);
      pts.push([cx + w * 0.12, y2]);
    }
    pts.push([cx, springTop]);
    strokeLine(ctx, pts, "#c8b998", 1.6, 0.95);
    // 阀芯（球/锥）与阀座
    const ballY = y - 1 - lift * 4.5;
    const seatY = y + 5;
    strokeLine(ctx, [[cx - w * 0.26, seatY], [cx - w * 0.1, seatY]], "#b9c8c2", 2.2, 0.95);
    strokeLine(ctx, [[cx + w * 0.1, seatY], [cx + w * 0.26, seatY]], "#b9c8c2", 2.2, 0.95);
    draw.circle(ctx, cx, ballY, w * 0.13, {
      fill: s.reliefOpen ? ROLE.pressure.color : "#c9b48c",
      color: "#e7d8b8",
      width: 1.4,
    });
    // 出口竖线（球下方到阀底）
    strokeLine(ctx, [[cx, seatY + 2], [cx, bottom - 3]], ROLE.ret.color, 2.4, 0.9);
    // 进口箭头
    arrowHead(ctx, cx - w * 0.2, y - 2, 0, 5.2, ROLE.pressure.color);
    strokeLine(ctx, [[left + 3, y], [cx - w * 0.24, y - 2]], ROLE.pressure.color, 2.2, 0.9);
    // 紫色控制油：进口 → 阀芯底部
    ctx.save();
    ctx.setLineDash([3, 2.4]);
    ctx.strokeStyle = ROLE.control.color;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(left + 5, y + 5);
    ctx.quadraticCurveTo(cx - w * 0.3, y + 10, cx - w * 0.02, ballY + w * 0.13 + 2);
    ctx.stroke();
    ctx.restore();
  }

  /** 节流阀：两个相对圆弧 + 可调箭头，开度改变弧间间隙。 */
  function drawThrottle(ctx, L, open) {
    const { x, y, w, h } = L.throttle;
    const left = x - w / 2;
    const top = y - h / 2;
    ctx.save();
    draw.box(ctx, left, top, w, h, {
      radius: 6,
      fill: "#12241d",
      stroke: "rgba(255,122,69,0.75)",
      width: 1.8,
    });
    const gap = 1.2 + open * Math.min(7, w * 0.16);
    const topY = top + 4.5;
    const botY = top + h - 4.5;
    const bulge = Math.min(6, w * 0.14);
    ctx.strokeStyle = ROLE.pressure.light;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x - bulge - 1.5, topY);
    ctx.quadraticCurveTo(x - gap / 2, (topY + botY) / 2, x - bulge - 1.5, botY);
    ctx.moveTo(x + bulge + 1.5, topY);
    ctx.quadraticCurveTo(x + gap / 2, (topY + botY) / 2, x + bulge + 1.5, botY);
    ctx.stroke();
    // 可调斜箭头
    ctx.strokeStyle = "#f2b84b";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(x - w * 0.3, top + h - 3);
    ctx.lineTo(x + w * 0.3, top + 3);
    ctx.stroke();
    arrowHead(ctx, x + w * 0.3, top + 3, Math.atan2(3 - (top + h - 3), w * 0.6), 5, "#f2b84b");
    ctx.restore();
  }

  function drawValve(ctx, L, activeKey, s, diffMode) {
    const v = L.valve;
    const boxes = [
      { key: "left", x: v.left },
      { key: "mid", x: v.center },
      { key: "right", x: v.right },
    ];
    const dim = "rgba(147,164,156,0.55)";
    boxes.forEach((bx) => {
      const on = bx.key === activeKey;
      const x0 = bx.x;
      const top = v.top;
      const h = v.bh;
      const w = v.bw;
      ctx.save();
      if (on) {
        ctx.shadowColor = "rgba(255,122,69,0.55)";
        ctx.shadowBlur = 12;
      }
      draw.box(ctx, x0, top, w, h, {
        radius: 5,
        fill: on ? "rgba(255,122,69,0.14)" : "#10201a",
        stroke: on ? ROLE.pressure.color : "rgba(169,187,180,0.5)",
        width: on ? 2.2 : 1.4,
      });
      ctx.restore();
      const cxb = x0 + w / 2;
      const pad = h * 0.13;
      if (bx.key === "left") {
        const ax = cxb - w * 0.19;
        const bx2 = cxb + w * 0.19;
        arrowOnPath(ctx, [[ax, top + h - pad], [ax, top + pad]], 1, on ? ROLE.pressure.color : dim, 5.5, 0.5);
        if (on && diffMode) {
          // 差动：差动阀已切断 B→T，主阀左位只保留 P→A 通路；B 口在外部被引向 A
          const capY = top + pad + h * 0.2;
          strokeLine(ctx, [[bx2, top + pad], [bx2, capY]], ROLE.off.color, 2, 0.95);
          strokeLine(ctx, [[bx2 - w * 0.11, capY], [bx2 + w * 0.11, capY]], ROLE.off.color, 2, 0.95);
        } else {
          arrowOnPath(ctx, [[bx2, top + pad], [bx2, top + h - pad]], 1, on ? ROLE.ret.color : dim, 5.5, 0.5);
        }
      } else if (bx.key === "right") {
        arrowOnPath(ctx, [[cxb - w * 0.22, top + h - pad], [cxb + w * 0.22, top + pad]], 1, on ? ROLE.pressure.color : dim, 5.5, 0.5);
        arrowOnPath(ctx, [[cxb - w * 0.22, top + pad], [cxb + w * 0.22, top + h - pad]], 1, on ? ROLE.ret.color : dim, 5.5, 0.5);
      } else {
        // O 型中位：四个油口全部封闭
        const stubs = [
          [cxb - w * 0.2, top + 0.5, 1],
          [cxb + w * 0.2, top + 0.5, 1],
          [cxb - w * 0.2, top + h - 0.5, -1],
          [cxb + w * 0.2, top + h - 0.5, -1],
        ];
        stubs.forEach(([sx, sy, sign]) => {
          const len = h * 0.13;
          strokeLine(ctx, [[sx, sy], [sx, sy + sign * len]], dim, 2, 0.9);
          strokeLine(ctx, [[sx - w * 0.1, sy + sign * len], [sx + w * 0.1, sy + sign * len]], dim, 2, 0.9);
        });
      }
      if (on) {
        // 阀芯位置指示点
        ctx.fillStyle = ROLE.pressure.color;
        ctx.beginPath();
        ctx.arc(cxb, top + 5, 2, 0, Math.PI * 2);
        ctx.fill();
      }
    });
  }

  /** 二位三通差动阀（对照教材图 8-47）：装在 B、A 两条工作油路之间。
   *  未接通时灰色虚线；差动快进时接通 B→A，并让主换向阀的 B→T 被切断。 */
  function drawDiffValve(ctx, L, active, flow, t) {
    const b = L.diffBox;
    if (!b) return;
    const x0 = b.x - b.w / 2;
    const y0 = b.y - b.h / 2;
    ctx.save();
    if (active) {
      ctx.shadowColor = "rgba(255,122,69,0.5)";
      ctx.shadowBlur = 8;
    }
    draw.box(ctx, x0, y0, b.w, b.h, {
      radius: 3.5,
      fill: active ? "rgba(255,122,69,0.22)" : "#10201a",
      stroke: active ? ROLE.pressure.color : "rgba(147,164,156,0.7)",
      width: active ? 1.8 : 1.3,
      dash: active ? null : [3, 2.5],
    });
    ctx.restore();
    if (active) {
      // B（右）→ A（左）
      const y = b.y;
      const xr = b.x + b.w * 0.3;
      const xl = b.x - b.w * 0.3;
      arrowOnPath(ctx, [[xr, y], [xl, y]], 1, ROLE.pressure.light, 4.4, 0.55);
      if (flow > 0.05) {
        ctx.save();
        ctx.globalAlpha = 0.9;
        ctx.strokeStyle = ROLE.pressure.light;
        ctx.lineWidth = Math.max(1.4, b.h * 0.13);
        ctx.lineCap = "round";
        ctx.setLineDash([2.2, 3]);
        ctx.lineDashOffset = t * (14 + Math.min(flow, 30) * 0.9);
        ctx.beginPath();
        ctx.moveTo(xr, y);
        ctx.lineTo(xl, y);
        ctx.stroke();
        ctx.restore();
      }
    } else {
      // 未接通：中间画一小段封口
      strokeLine(ctx, [[b.x - b.w * 0.2, b.y], [b.x + b.w * 0.2, b.y]], "rgba(147,164,156,0.6)", 1.3, 0.9, [2, 2]);
    }
  }

  function drawLinkLines(ctx, L) {
    // 换向阀与液压缸之间的 A/B 口标注、P/T 口标注
    const v = L.valve;
    tag(ctx, "A", v.A.x - 8, v.top - 8, { align: "right", font: FONT_S, color: ROLE.pressure.light, bg: "rgba(7,19,15,0.72)", padX: 2, padY: 1 });
    tag(ctx, "B", v.B.x + 8, v.top - 8, { align: "left", font: FONT_S, color: ROLE.ret.light, bg: "rgba(7,19,15,0.72)", padX: 2, padY: 1 });
    tag(ctx, "P", v.P.x - 8, v.bottom + 9, { align: "right", font: FONT_S, color: ROLE.pressure.light, bg: "rgba(7,19,15,0.72)", padX: 2, padY: 1 });
    tag(ctx, "T", v.T.x + 8, v.bottom + 9, { align: "left", font: FONT_S, color: ROLE.ret.light, bg: "rgba(7,19,15,0.72)", padX: 2, padY: 1 });
  }

  function drawCylinder(ctx, L, pos, s, roles, loadKN) {
    const b = L.barrel;
    const left = b.left;
    const top = b.top;
    const right = b.right;
    const bottom = b.bottom;
    const hgt = bottom - top;
    const midY = (top + bottom) / 2;
    const frac = pos / STROKE;
    const pistonL = L.pistonMin + frac * L.strokePx;
    const pistonR = pistonL + L.pistonW;
    const rodEnd = L.rodEndMin + frac * L.strokePx;
    const pad = 3;

    // 缸体底色
    ctx.save();
    draw.roundRect(ctx, left, top, right - left, hgt, 8 * L.k);
    ctx.fillStyle = "#0d1c17";
    ctx.fill();
    // 两腔油液颜色
    const fillA = ROLE[roles.a].color;
    const fillB = ROLE[roles.b].color;
    ctx.save();
    ctx.beginPath();
    ctx.rect(left + pad, top + pad, pistonL - left - pad, hgt - pad * 2);
    ctx.fillStyle = roles.a === "off" ? "rgba(147,164,156,0.1)" : util.rgba(fillA, 0.24);
    ctx.fill();
    ctx.beginPath();
    ctx.rect(pistonR, top + pad, right - pad - pistonR, hgt - pad * 2);
    ctx.fillStyle = roles.b === "off" ? "rgba(147,164,156,0.1)" : util.rgba(fillB, 0.24);
    ctx.fill();
    ctx.restore();

    // 活塞杆（从活塞右侧到杆端）
    const rodH = hgt * 0.3;
    ctx.save();
    const grad = ctx.createLinearGradient(0, midY - rodH / 2, 0, midY + rodH / 2);
    grad.addColorStop(0, "#d9e4df");
    grad.addColorStop(0.5, "#93a79f");
    grad.addColorStop(1, "#5e716a");
    ctx.fillStyle = grad;
    ctx.fillRect(pistonR - 1, midY - rodH / 2, Math.max(4, rodEnd - pistonR + 1), rodH);
    ctx.restore();

    // 活塞
    ctx.save();
    draw.roundRect(ctx, pistonL, top + pad + 1, L.pistonW, hgt - (pad + 1) * 2, 2.5);
    ctx.fillStyle = "#c9d6d1";
    ctx.fill();
    ctx.strokeStyle = "rgba(20,35,29,0.7)";
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();

    // 端盖
    ctx.save();
    ctx.fillStyle = "#8fa39a";
    draw.roundRect(ctx, left, top - 3, 6, hgt + 6, 3);
    ctx.fill();
    draw.roundRect(ctx, right - 6, top - 3, 6, hgt + 6, 3);
    ctx.fill();
    ctx.restore();

    // 缸体轮廓
    ctx.save();
    draw.roundRect(ctx, left, top, right - left, hgt, 8 * L.k);
    ctx.strokeStyle = "#c3d1cc";
    ctx.lineWidth = 2.2;
    ctx.stroke();
    ctx.restore();

    // 负载板（随杆端移动）
    const plateX = rodEnd + 3;
    const plateH = hgt * 0.62;
    ctx.save();
    draw.roundRect(ctx, plateX, midY - plateH / 2, 6, plateH, 2.5);
    ctx.fillStyle = "#f2b84b";
    ctx.fill();
    ctx.strokeStyle = "rgba(70,45,10,0.6)";
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();

    // 负载阻力箭头（伸出时计入；回程空载时变暗）
    const arrowY = bottom + 16;
    const len = 24 + Math.min(18, (Number(loadKN) || 0) * 0.8);
    const loaded = !(s.dir === -1);
    ctx.save();
    ctx.globalAlpha = loaded ? 0.95 : 0.35;
    arrowHead(ctx, rodEnd + 4 - len, arrowY, Math.PI, 6, "#f2b84b");
    ctx.strokeStyle = "#f2b84b";
    ctx.lineWidth = 2.2;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(rodEnd + 4, arrowY);
    ctx.lineTo(rodEnd + 4 - len + 3, arrowY);
    ctx.stroke();
    ctx.restore();

    // 速度箭头
    if (s.v !== 0) {
      const dir = s.v > 0 ? 1 : -1;
      const ax = 0.5 * (left + right);
      const yArrow = top - 13;
      ctx.save();
      ctx.globalAlpha = 0.9;
      arrowOnPath(ctx, [[ax - dir * 16, yArrow], [ax + dir * 16, yArrow]], 1, "#f2b84b", 6, 0.98);
      ctx.restore();
    }

    // 杆端负荷文字放在活塞位置附近（由 labels 统一绘制）
    return { pistonL, pistonR, rodEnd, plateX, midY };
  }

  /* ── 压力阀对照卡片（独立小画布） ── */
  function drawValveCard(card, t) {
    const c = card.handle;
    const ctx = c.ctx;
    if (!c.w || !c.h) return;
    const w = c.w;
    const h = c.h;
    c.begin();
    const s = Math.min(w / 320, h / 180);
    const ox = (w - 320 * s) / 2;
    const oy = (h - 180 * s) / 2;
    ctx.save();
    ctx.translate(ox, oy);
    ctx.scale(s, s);
    draw.box(ctx, 3, 3, 314, 174, { radius: 12, fill: "rgba(255,255,255,0.018)", stroke: "rgba(244,236,217,0.06)" });
    const kind = card.kind;
    const isRel = kind === "relief";
    const isRed = kind === "reducer";
    const isSeq = kind === "sequence";
    const cyc = (Math.sin(t * 1.5 + (isSeq ? 1.2 : 0)) + 1) / 2;
    let lift = 0;
    let open = 0;
    let stateText = "";
    if (isRed) {
      // 常开：小开度并随出口压力反馈关小
      open = 0.35 + 0.4 * cyc;
      lift = 2.2 + 2.4 * cyc;
      stateText = "常态开启 · 出口压力升高 → 阀口关小";
    } else {
      open = Math.pow(cyc, 4);
      lift = open * 7;
      stateText = isRel ? "常态关闭 · 进口压力升高 → 开启溢流" : "常态关闭 · 进口压力达到调定值 → 开启";
    }

    // 管路
    const inPts = [
      [16, 112],
      [120, 112],
    ];
    const outPts = [
      [212, 84],
      isRel ? [286, 84] : [300, 84],
    ];
    const outRole = isRel ? "ret" : "pressure";
    pipe(ctx, inPts, "pressure", 10 + open * 14, t, { width: 6.2, arrowT: 0.5 });
    pipe(ctx, outPts, outRole, 8 + open * 12, t, { width: 6.2, arrowT: 0.55 });

    // 阀体
    draw.box(ctx, 120, 62, 92, 72, { radius: 9, fill: "#13261f", stroke: "rgba(169,187,180,0.7)", width: 1.6 });
    // 阀座
    strokeLine(ctx, [[132, 104], [155, 104]], "#c3d1cc", 2.6, 0.95);
    strokeLine(ctx, [[175, 104], [200, 104]], "#c3d1cc", 2.6, 0.95);
    // 阀芯（球）
    draw.circle(ctx, 165, 98.5 - lift, 7, {
      fill: open > 0.55 ? ROLE.pressure.color : "#c9b48c",
      color: "#f2e5c8",
      width: 1.4,
    });
    // 弹簧
    const springPts = [[165, 90 - lift]];
    for (let i = 0; i < 4; i++) {
      const y1 = 90 - lift - ((i + 0.5) / 4) * (90 - lift - 67);
      const y2 = 90 - lift - ((i + 1) / 4) * (90 - lift - 67);
      springPts.push([156, y1]);
      springPts.push([174, y2]);
    }
    springPts.push([165, 67]);
    strokeLine(ctx, springPts, "#d3c19a", 1.7, 0.95);
    // 阀内流动提示
    if (open > 0.2) {
      const path = [
        [122, 112],
        [160, 112],
        [165, 97],
        [165, 88],
        [180, 84],
        [212, 84],
      ];
      ctx.save();
      ctx.globalAlpha = 0.25 + open * 0.6;
      ctx.strokeStyle = ROLE.pressure.light;
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 5]);
      ctx.lineDashOffset = -t * 26;
      ctx.beginPath();
      ctx.moveTo(path[0][0], path[0][1]);
      // 用平滑曲线穿过阀口
      ctx.lineTo(154, 112);
      ctx.quadraticCurveTo(165, 110, 165, 98);
      ctx.lineTo(165, 90);
      ctx.quadraticCurveTo(168, 84, 180, 84);
      ctx.lineTo(212, 84);
      ctx.stroke();
      ctx.restore();
    }

    // 控制油（紫色虚线）：进口控制 vs 出口控制
    ctx.save();
    ctx.setLineDash([4, 3.4]);
    ctx.strokeStyle = ROLE.control.color;
    ctx.lineWidth = 1.7;
    ctx.beginPath();
    if (isRed) {
      // 出口 P2 反馈到弹簧腔
      ctx.moveTo(238, 84);
      ctx.lineTo(238, 48);
      ctx.lineTo(165, 48);
      ctx.lineTo(165, 63);
    } else {
      // 进口 P（或内控 K）引到弹簧腔
      ctx.moveTo(82, 112);
      ctx.lineTo(82, 48);
      ctx.lineTo(165, 48);
      ctx.lineTo(165, 63);
    }
    ctx.stroke();
    ctx.restore();
    arrowHead(ctx, 165, 64, Math.PI / 2, 5.5, ROLE.control.color);

    // 泄油：减压阀、顺序阀为外泄；溢流阀为内泄
    if (isRel) {
      tag(ctx, "内泄：弹簧腔经内部通道通 T", 128, 158, { align: "left", font: FONT_S, color: "rgba(147,164,156,0.85)", bg: null, border: null });
    } else {
      ctx.save();
      ctx.setLineDash([3, 3]);
      ctx.strokeStyle = ROLE.ret.color;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(132, 134);
      ctx.lineTo(132, 151);
      ctx.stroke();
      ctx.restore();
      arrowHead(ctx, 132, 153, Math.PI / 2, 4.6, ROLE.ret.color);
      tag(ctx, "L → 油箱（外泄）", 140, 154, { align: "left", font: FONT_S, color: ROLE.ret.light, bg: null, border: null });
    }

    // 出口去向
    if (isRel) {
      // 油箱符号
      const tx = 286;
      const ty = 96;
      strokeLine(
        ctx,
        [
          [tx - 15, ty],
          [tx - 15, ty + 16],
          [tx + 13, ty + 16],
          [tx + 13, ty],
        ],
        "#b9c8c2",
        2.2,
        0.95,
      );
      strokeLine(ctx, [[286, 84], [286, ty]], ROLE.ret.color, 3, 0.9);
      tag(ctx, "T → 油箱", 304, 70, { align: "right", font: FONT_S, color: ROLE.ret.light, bg: null, border: null });
      tag(ctx, "P", 104, 124, { font: FONT_S, color: ROLE.pressure.light, bg: null, border: null });
    } else if (isRed) {
      tag(ctx, "P₂ → 支路负载", 306, 99, { align: "right", font: FONT_S, color: ROLE.pressure.light, bg: null, border: null });
      tag(ctx, "P₁", 102, 124, { font: FONT_S, color: ROLE.pressure.light, bg: null, border: null });
    } else {
      // 执行元件（小液压缸）
      draw.box(ctx, 286, 75, 28, 18, { radius: 3, fill: "#13261f", stroke: "rgba(169,187,180,0.7)", width: 1.4 });
      ctx.fillStyle = "#a9bbb4";
      ctx.fillRect(296, 77, 6, 14);
      ctx.fillRect(302, 82, 14, 4);
      tag(ctx, "→ 执行元件 B", 306, 104, { align: "right", font: FONT_S, color: ROLE.pressure.light, bg: null, border: null });
      tag(ctx, "P", 104, 124, { font: FONT_S, color: ROLE.pressure.light, bg: null, border: null });
    }

    // 取压说明
    if (isRed) {
      tag(ctx, "出口 p₂ 反馈", 244, 34, { font: FONT_S, color: ROLE.control.light, bg: null, border: null });
    } else if (isSeq) {
      tag(ctx, "K ← P（内控）", 112, 34, { font: FONT_S, color: ROLE.control.light, bg: null, border: null });
    } else {
      tag(ctx, "进口 p 控制", 112, 34, { font: FONT_S, color: ROLE.control.light, bg: null, border: null });
    }
    tag(ctx, stateText, 16, 13, { align: "left", font: FONT_S, color: "rgba(244,236,217,0.62)", bg: null, border: null });
    ctx.restore();
  }

  /* ── 模型注册 ── */
  Lab.register({
    id: "hydraulic",
    chapter: 8,
    priority: 2,
    title: "液压元件与基本回路",
    subtitle: "切换换向阀、拖动负载与节流开度，看负载和节流口怎样改变进缸流量、速度与压力；对照溢流阀、减压阀、顺序阀的取压与控制方式。",
    type: "过程动画",
    stars: 5,
    page: "教材第 264、271–284、288 页",
    tags: ["三位四通换向阀", "进油节流调速", "差动连接", "溢流阀/减压阀/顺序阀"],

    render(mount, Lab) {
      let alive = true;
      let raf = 0;
      let lastTs = 0;
      let flowTime = 0;
      let pos = 0; // 活塞位移 mm（0 缩回到位，STROKE 伸出到位）
      let valvePos = "left";
      let mode = "normal";
      let loadNow = 3.0;
      const handles = [];

      mount.innerHTML = `
        <div class="workbench wb-hydraulic">
          <section class="stage-panel">
            <div class="stage-topbar">
              <div class="stage-heading">
                <div class="stage-title">液压基本回路 · 实时仿真</div>
                <div class="stage-subtitle">换向阀切换方向，拖动负载 / 节流开度 / 阀口系数，观察油路颜色、流量、压力与速度联动</div>
              </div>
              <div class="stage-tools" data-tools></div>
            </div>
            <div class="canvas-wrap is-tall" data-stage>
              <span class="stage-tag"><i></i>实时回路</span>
            </div>
            <div class="stage-caption" data-caption></div>
          </section>
          <aside class="control-panel">
            <div class="panel-heading"><strong>控制台</strong><span>HYDRAULIC</span></div>
            <div class="control-scroll">
              <section class="control-section">
                <h4 class="control-heading">换向与回路</h4>
                <div data-valve></div>
                <div data-mode style="margin-top:10px"></div>
                <p class="panel-note" style="margin-top:9px">左位 P→A、右位 P→B；中位 O 型四口封闭。差动：二位三通差动阀接通 B→A 并切断 B→T（教材图 8-47），两腔均为压力油，B 腔排油并入 A 腔。</p>
              </section>
              <section class="control-section">
                <h4 class="control-heading">负载、流量与阀口</h4>
                <div data-load></div>
                <div data-throttle style="margin-top:4px"></div>
                <div data-qp style="margin-top:4px"></div>
                <div data-k style="margin-top:4px"></div>
                <p class="panel-note" style="margin-top:9px">薄壁孔节流：q = K·(开度)·√Δp，Δp = p泵 − p工作；K 为可标定阀口系数（默认 10.84 L/(min·√MPa)，全开、3 kN 时 q≈20 L/min）。详见下方“观察”。</p>
              </section>
              <section class="control-section">
                <h4 class="control-heading">实时读数</h4>
                <div class="readout-grid" data-readouts></div>
                <div class="legend is-inline" data-legend></div>
              </section>
              <section class="control-section">
                <div class="callout"><strong>观察：</strong>开度一定时，负载增大 → 工作压力 F/A₁ 增大 → 节流阀压差 Δp = p泵 − F/A₁ 减小 → q = K·开度·√Δp 减小 → 活塞速度降低。节流口所需流量小于泵流量时，溢流阀开启稳压（p泵 = 4.0 MPa），多余流量溢流回油箱；所需流量超过泵流量时，溢流阀关闭，泵压由负载与节流口共同决定，q 等于泵流量。</div>
                <div class="callout is-teal"><strong>提示：</strong>负载 F 只在伸出（工作行程）计入，回程按空载（0.8 MPa 阻力）。回油流量按面积比：伸出 q回 = q·A₂/A₁，缩回 q回 = q·A₁/A₂（进油 14 L/min 时约 9.57 / 20.48 L/min），速度仍为 v = q/A工作。最大推力 p_s·A：伸出 20.1 kN、缩回 13.7 kN、差动仅 6.4 kN。</div>
              </section>
            </div>
          </aside>
          <section class="valve-board" aria-label="压力阀同步对照">
            <div class="valve-board-head">
              <div>
                <h3>压力阀同步对照</h3>
                <p>三种阀都靠“油压与弹簧力平衡”控制阀口，关键差别在<strong>取压位置、常态开闭、出口去向与泄油方式</strong>。</p>
              </div>
              <div class="valve-board-tags"><span>进口控制 2</span><span>出口控制 1</span><span>常闭 2</span><span>常开 1</span></div>
            </div>
            <div class="valve-cards">
              <article class="valve-card">
                <header><span class="vc-no">01</span><h4>溢流阀</h4><span class="vc-chip is-close">常闭</span></header>
                <div class="valve-figure" data-vc="relief"></div>
                <dl class="valve-facts">
                  <div><dt>取压</dt><dd>进口油压 p 与弹簧力平衡 → 控制<strong>进口</strong>压力</dd></div>
                  <div><dt>常态</dt><dd>阀口关闭；p 达到调定压力才开启</dd></div>
                  <div><dt>出口</dt><dd>直接通油箱；泄油可经内部通道回油</dd></div>
                  <div><dt>用途</dt><dd>稳压、限压（安全阀）、卸荷</dd></div>
                </dl>
              </article>
              <article class="valve-card">
                <header><span class="vc-no">02</span><h4>减压阀</h4><span class="vc-chip is-open">常开</span></header>
                <div class="valve-figure" data-vc="reducer"></div>
                <dl class="valve-facts">
                  <div><dt>取压</dt><dd>出口油压 p₂ 反馈到弹簧腔 → 控制<strong>出口</strong>压力</dd></div>
                  <div><dt>常态</dt><dd>进、出油口相通（常开），缝隙节流降压；p₂ 升高时阀口关小</dd></div>
                  <div><dt>出口</dt><dd>接支路负载（压力油，不是油箱）</dd></div>
                  <div><dt>泄油</dt><dd>弹簧腔泄油口 L 单独接回油箱（外泄）</dd></div>
                </dl>
              </article>
              <article class="valve-card">
                <header><span class="vc-no">03</span><h4>顺序阀</h4><span class="vc-chip is-close">常闭</span></header>
                <div class="valve-figure" data-vc="sequence"></div>
                <dl class="valve-facts">
                  <div><dt>取压</dt><dd>内控：K 与进口 P 相通；外控：K 通外部压力油</dd></div>
                  <div><dt>常态</dt><dd>阀口关闭；进口压力达到调定值后开启</dd></div>
                  <div><dt>出口</dt><dd>通另一执行元件的压力油路（不是油箱）</dd></div>
                  <div><dt>泄油</dt><dd>进、出油口均有压力，泄油口 L 必须单独接油箱（外泄）</dd></div>
                </dl>
              </article>
            </div>
            <p class="valve-board-note">记忆要点：<strong>溢流阀看进口、减压阀看出口</strong>；溢流阀出口接油箱，减压阀与顺序阀的出口都接压力油路，因此二者必须外泄。顺序阀用压力信号控制多个执行元件按先后顺序动作。</p>
          </section>
        </div>`;

      const toolsEl = mount.querySelector("[data-tools]");
      const stageEl = mount.querySelector("[data-stage]");
      const captionEl = mount.querySelector("[data-caption]");
      const valveWrap = mount.querySelector("[data-valve]");
      const modeWrap = mount.querySelector("[data-mode]");
      const loadWrap = mount.querySelector("[data-load]");
      const throttleWrap = mount.querySelector("[data-throttle]");
      const qpWrap = mount.querySelector("[data-qp]");
      const kWrap = mount.querySelector("[data-k]");
      const readoutWrap = mount.querySelector("[data-readouts]");
      const legendWrap = mount.querySelector("[data-legend]");

      const playback = Lab.ui.playback(toolsEl, {
        playing: true,
        speed: 1,
        speeds: [0.5, 1, 2, 4],
      });

      const valveSeg = Lab.ui.segmented(valveWrap, {
        label: "三位四通换向阀 · 阀芯位置",
        options: [
          ["左位", "left"],
          ["中位", "mid"],
          ["右位", "right"],
        ],
        value: valvePos,
        onChange(v) {
          if (mode === "diff" && v !== "left") {
            mode = "normal";
            modeSeg.set("normal");
          }
          valvePos = v;
          renderAll();
        },
      });

      const modeSeg = Lab.ui.segmented(modeWrap, {
        label: "回路连接方式",
        options: [
          ["正常回路", "normal"],
          ["差动快进", "diff"],
        ],
        value: mode,
        onChange(v) {
          mode = v;
          if (mode === "diff") {
            valvePos = "left";
            valveSeg.set("left");
            if (pos >= STROKE - 2) pos = 0;
          }
          renderAll();
        },
      });

      const loadSlider = Lab.ui.slider(loadWrap, {
        label: "负载阻力 F",
        min: 0,
        max: 25,
        step: 0.5,
        value: 3,
        unit: "kN",
        decimals: 1,
        onInput(v) {
          loadNow = v;
          renderAll();
        },
      });

      const throttleSlider = Lab.ui.slider(throttleWrap, {
        label: "节流阀开度（进油节流调速）",
        min: 15,
        max: 100,
        step: 5,
        value: 70,
        unit: "%",
        decimals: 0,
        onInput() {
          renderAll();
        },
      });

      const qpSlider = Lab.ui.slider(qpWrap, {
        label: "液压泵输出流量 q",
        min: 8,
        max: 30,
        step: 1,
        value: PUMPS,
        unit: "L/min",
        decimals: 0,
        onInput() {
          renderAll();
        },
      });

      const kSlider = Lab.ui.slider(kWrap, {
        label: "阀口系数 K（可标定）",
        min: 6,
        max: 18,
        step: 0.02,
        value: KVALVE,
        unit: "L/(min·√MPa)",
        decimals: 2,
        onInput() {
          renderAll();
        },
      });

      const ro = {
        valve: Lab.ui.readout(readoutWrap, { label: "阀芯位置 · 状态" }),
        pressure: Lab.ui.readout(readoutWrap, { label: "泵出口压力 p泵", unit: "MPa" }),
        dp: Lab.ui.readout(readoutWrap, { label: "节流口压差 Δp", unit: "MPa" }),
        flow: Lab.ui.readout(readoutWrap, { label: "进缸 / 回油箱流量", unit: "L/min" }),
        speed: Lab.ui.readout(readoutWrap, { label: "活塞速度 v", unit: "mm/s" }),
        qrel: Lab.ui.readout(readoutWrap, { label: "溢流阀溢流量", unit: "L/min" }),
      };
      ro.flow.root.classList.add("is-flow");

      Lab.ui.legend(
        legendWrap,
        [
          { label: "压力油", color: ROLE.pressure.color },
          { label: "回油", color: ROLE.ret.color },
          { label: "吸油", color: ROLE.suction.color },
          { label: "控制油", color: ROLE.control.color },
          { label: "未接通", color: ROLE.off.color },
        ],
        { inline: true },
      );

      const c = Lab.mountCanvas(stageEl, {
        label: "液压基本回路：油箱、滤油器、液压泵、压力表、溢流阀、节流阀、三位四通换向阀、二位三通差动阀、单杆活塞式液压缸和负载",
      });
      handles.push(c);

      const cards = ["relief", "reducer", "sequence"].map((kind) => {
        const el = mount.querySelector('[data-vc="' + kind + '"]');
        const handle = Lab.mountCanvas(el, {
          label:
            kind === "relief"
              ? "溢流阀原理示意：进口油压与弹簧力平衡，常闭，出口接油箱"
              : kind === "reducer"
                ? "减压阀原理示意：出口油压反馈，常开，出口接支路负载"
                : "顺序阀原理示意：进口或外控压力控制，常闭，出口接另一执行元件",
        });
        handles.push(handle);
        return { kind, handle };
      });

      function computeState() {
        const Qp = qpSlider.get(); // L/min
        const alpha = throttleSlider.get() / 100; // 相对开度（通流面积比）
        const K = kSlider.get(); // L/(min·√MPa)
        const diff = mode === "diff";
        const atMid = valvePos === "mid";
        let dir = 0;
        let Awork = null;
        if (diff || valvePos === "left") {
          dir = 1;
          Awork = diff ? A3 : A1;
        } else if (valvePos === "right") {
          dir = -1;
          Awork = A2;
        }
        const atEnd = dir === 1 ? pos >= STROKE - 1e-6 : dir === -1 ? pos <= 1e-6 : false;
        const commanded = dir !== 0 && !atEnd;
        let pLoad = 0;
        if (dir === 1) pLoad = (loadSlider.get() * 1000) / Awork;
        else if (dir === -1) pLoad = P_RETURN;
        const stalled = commanded && pLoad >= PSET - 1e-9;
        const blocked = atMid || atEnd || stalled;
        const G = K * alpha; // 阀口通流系数（相对开度×K），L/(min·√MPa)
        let qIn = 0;
        let qRel = 0;
        let pPump = PSET;
        let reliefOpen = true;
        let dp = 0;
        if (!blocked) {
          // 溢流阀稳压时可通过的最大流量（Δp = p_s − p_工作）
          const dpSet = PSET - pLoad;
          const qAtSet = G * Math.sqrt(Math.max(0, dpSet));
          if (qAtSet <= Qp) {
            // 溢流阀开启稳压：泵压 = 调定压力，多余流量溢流回油箱
            qIn = qAtSet;
            pPump = PSET;
            qRel = Math.max(0, Qp - qIn);
            reliefOpen = qRel > 1e-6;
            dp = dpSet;
          } else {
            // 泵流量上限：节流口所需流量超过泵流量 → 溢流阀关闭，泵压由负载与节流口共同决定
            qIn = Qp;
            pPump = pLoad + Math.pow(Qp / G, 2);
            qRel = 0;
            reliefOpen = false;
            dp = pPump - pLoad;
          }
        } else {
          // 中位封闭 / 到达行程终点 / 负载过大：泵被堵住，全部流量经溢流阀回油箱
          pPump = PSET;
          qIn = 0;
          qRel = Qp;
          reliefOpen = true;
          dp = 0;
        }
        const v = blocked ? 0 : (qIn * 1e6) / 60 / Awork;
        // 回油箱流量按面积比：伸出 A2/A1，缩回 A1/A2；差动时 T 口切断，回油箱为 0
        const qOut = blocked ? 0 : diff ? 0 : dir === 1 ? (qIn * A2) / A1 : (qIn * A1) / A2;
        // 差动时由 B 腔（有杆腔）并入 A 腔的内循环流量
        const qBtoA = diff && !blocked ? (qIn * A2) / A3 : 0;
        const Fcap = Awork ? (PSET * Awork) / 1000 : 0;
        return {
          Qp,
          alpha,
          K,
          G,
          diff,
          atMid,
          atEnd,
          stalled,
          blocked,
          dir,
          Awork,
          qIn,
          qRel,
          reliefOpen,
          pPump,
          v,
          qOut,
          qBtoA,
          Fcap,
          pLoad,
          dp,
        };
      }

      function step(sdt) {
        flowTime += sdt;
        const s = computeState();
        if (s.v === 0) return;
        pos += s.v * sdt;
        if (pos >= STROKE) {
          pos = STROKE;
          if (mode === "diff") {
            mode = "normal";
            modeSeg.set("normal");
            valvePos = "right";
            valveSeg.set("right");
          } else if (valvePos === "left") {
            valvePos = "right";
            valveSeg.set("right");
          }
        } else if (pos <= 0) {
          pos = 0;
          if (valvePos === "right") {
            valvePos = "left";
            valveSeg.set("left");
          }
        }
      }

      function statusText(s) {
        if (s.atMid) return "中位（O 型）：P、A、B、T 均封闭，活塞被锁住；泵的全部流量经溢流阀流回油箱，泵出口压力 4.0 MPa。";
        if (s.atEnd) {
          return s.dir === 1
            ? "活塞到达伸出终点：左位仍接通时泵被堵住，压力升至调定值，溢流阀全开、活塞停止；切换右位即可缩回。"
            : "活塞到达缩回终点：右位仍接通时泵被堵住，压力升至调定值，溢流阀全开、活塞停止；切换左位即可伸出。";
        }
        if (s.stalled) {
          if (s.diff) return "差动推力不足：差动有效面积 A₃ = πd²/4，p_s·A₃ = " + s.Fcap.toFixed(2) + " kN，小于负载 " + loadNow.toFixed(1) + " kN，活塞停住；溢流阀全开，泵出口压力 4.0 MPa。";
          return "负载过大：F ≥ p_s·A₁ = " + s.Fcap.toFixed(2) + " kN，所需压力达到或超过调定压力 4.0 MPa，活塞停住；溢流阀全开，泵出口压力 4.0 MPa。";
        }
        if (s.diff) {
          const feed = s.reliefOpen
            ? "溢流阀开启，多余 " + s.qRel.toFixed(2) + " L/min 溢流回油箱。"
            : "所需流量超过泵流量，溢流阀关闭：q = q_p = " + s.Qp.toFixed(2) + " L/min，p泵 = " + s.pPump.toFixed(2) + " MPa。";
          return (
            "差动快进：二位三通差动阀接通 B→A 并切断 B→T；两腔均为压力油，B 腔排油并入 A 腔而不回油箱。Δp = p泵 − F/A₃ = " +
            s.dp.toFixed(2) +
            " MPa → q = " +
            s.qIn.toFixed(2) +
            " L/min，v = q/A₃ = " +
            s.v.toFixed(1) +
            " mm/s；B→A 内循环 q·A₂/A₃ = " +
            s.qBtoA.toFixed(2) +
            " L/min，回油箱流量为 0。" +
            feed +
            "相同进缸流量下，速度是普通伸出的 A₁/A₃ ≈ 3.16 倍；但有效面积只有 A₃，最大推力仅 p_s·A₃。"
          );
        }
        if (s.dir === 1) {
          const head =
            "左位接入：P→A 进油、B→T 回油，活塞伸出。Δp = p泵 − F/A₁ = " +
            s.dp.toFixed(2) +
            " MPa → q = K·开度·√Δp = " +
            s.qIn.toFixed(2) +
            " L/min；回油 q回 = q·A₂/A₁ = " +
            s.qOut.toFixed(2) +
            " L/min。";
          return (
            head +
            (s.reliefOpen
              ? "溢流阀开启，泵出口压力稳定在 4.0 MPa，多余 " + s.qRel.toFixed(2) + " L/min 溢流回油箱。"
              : "节流口所需流量超过泵流量，溢流阀关闭：q = q_p = " +
                s.Qp.toFixed(2) +
                " L/min，泵出口压力由负载与节流口共同决定：p泵 = F/A₁ + (q/(K·开度))² = " +
                s.pPump.toFixed(2) +
                " MPa。")
          );
        }
        if (s.dir === -1) {
          const head =
            "右位接入：P→B 进油、A→T 回油，活塞缩回（回程按空载，0.8 MPa 阻力）。Δp = p泵 − 0.8 = " +
            s.dp.toFixed(2) +
            " MPa → q = " +
            s.qIn.toFixed(2) +
            " L/min；回油 q回 = q·A₁/A₂ = " +
            s.qOut.toFixed(2) +
            " L/min。";
          return (
            head +
            (s.reliefOpen
              ? "溢流阀开启，泵出口压力稳定在 4.0 MPa，多余 " + s.qRel.toFixed(2) + " L/min 溢流回油箱。"
              : "所需流量超过泵流量，溢流阀关闭：q = q_p = " +
                s.Qp.toFixed(2) +
                " L/min，泵出口压力由节流口与回程阻力共同决定：" +
                s.pPump.toFixed(2) +
                " MPa。")
          );
        }
        return "";
      }

      const lastSet = {};
      function setReadout(key, handle, value, tone) {
        const sig = String(value) + "|" + (tone || "");
        if (lastSet[key] === sig) return;
        lastSet[key] = sig;
        handle.set(value, tone);
      }

      function updateReadouts(s) {
        let vt = "左位 · P→A";
        if (mode === "diff") vt = "差动 · T 切断";
        else if (s.atMid) vt = "中位（O 型）";
        else if (valvePos === "right") vt = "右位 · P→B";
        setReadout("valve", ro.valve, vt, mode === "diff" ? "warn" : "accent");
        setReadout("pressure", ro.pressure, s.pPump.toFixed(2), s.reliefOpen ? "warn" : "accent");
        setReadout("dp", ro.dp, s.dp.toFixed(2), s.dp > 0.005 ? "accent" : undefined);
        setReadout("flow", ro.flow, s.qIn.toFixed(2) + " / " + s.qOut.toFixed(2), s.qIn > 0.005 ? "blue" : undefined);
        setReadout("speed", ro.speed, s.v.toFixed(1), s.v > 0.05 ? "good" : s.stalled ? "red" : undefined);
        setReadout("qrel", ro.qrel, s.qRel.toFixed(2), s.qRel > 0.005 ? "warn" : "good");
        const status = statusText(s);
        if (captionEl.dataset.last !== status) {
          captionEl.dataset.last = status;
          captionEl.innerHTML = "<strong>当前状态：</strong>" + status;
        }
      }

      function drawMain() {
        const w = c.w;
        const h = c.h;
        if (!w || !h) return;
        const ctx = c.ctx;
        c.begin();
        const L = makeLayout(w, h);
        const s = computeState();
        const t = flowTime;

        // 管道连接关系
        const a = { role: "off", flow: 0, dir: 1 };
        const b = { role: "off", flow: 0, dir: 1 };
        const tr = { role: "off", flow: 0, dir: 1 };
        if (mode === "diff") {
          a.role = "pressure";
          a.flow = s.qIn + s.qBtoA;
          a.dir = 1;
          b.role = "pressure";
          b.flow = s.qBtoA;
          b.dir = -1;
        } else if (valvePos === "left") {
          a.role = "pressure";
          a.flow = s.qIn;
          a.dir = 1;
          b.role = "ret";
          b.flow = s.qOut;
          b.dir = -1;
          tr.role = "ret";
          tr.flow = s.qOut;
          tr.dir = 1;
        } else if (valvePos === "right") {
          a.role = "ret";
          a.flow = s.qOut;
          a.dir = -1;
          b.role = "pressure";
          b.flow = s.qIn;
          b.dir = 1;
          tr.role = "ret";
          tr.flow = s.qOut;
          tr.dir = 1;
        }

        const P = L.pipes;
        // 吸油、泵、溢流支路
        pipe(ctx, P.suction, "suction", s.Qp, t, { arrowT: L.wide ? 0.62 : 0.86 });
        pipe(ctx, P.riserLow, "pressure", s.Qp, t, { arrowT: 0.5 });
        pipe(ctx, P.riserHigh, "pressure", s.qIn, t, { arrowT: 0.55 });
        pipe(ctx, P.reliefBranch, "pressure", s.qRel, t, { arrowT: 0.55 });
        pipe(ctx, P.reliefOut, "ret", s.qRel, t, { arrowT: 0.5 });
        pipe(ctx, P.header, "pressure", s.qIn, t, { arrowT: 0.8 });
        pipe(ctx, P.A, a.role, a.flow, t, { dir: a.dir, arrowT: 0.34 });
        pipe(ctx, P.B, b.role, b.flow, t, { dir: b.dir, arrowT: 0.3 });
        pipe(ctx, P.T, tr.role, tr.flow, t, { dir: tr.dir, arrowT: 0.6 });
        if (P.gauge) {
          strokeLine(ctx, P.gauge, ROLE.pressure.color, 3, 0.55);
        }
        // 差动阀：接通 B→A 时，两腔都是压力油；未接通时灰虚线
        const bridgeActive = mode === "diff";
        pipe(ctx, L.bridge.pts, bridgeActive ? "pressure" : "off", bridgeActive ? s.qBtoA : 0, t, {
          dir: L.bridge.dir,
          arrowT: 0.55,
          width: 5.4,
        });

        // 元件
        drawTank(ctx, L, t);
        drawFilter(ctx, L);
        drawPump(ctx, L, t);
        if (L.gauge) drawGauge(ctx, L, s.pPump);
        drawRelief(ctx, L, s);
        drawThrottle(ctx, L, s.alpha);
        const activeKey = mode === "diff" ? "left" : valvePos;
        drawValve(ctx, L, activeKey, s, mode === "diff");
        drawDiffValve(ctx, L, bridgeActive, s.qBtoA, t);
        const cg = drawCylinder(ctx, L, pos, s, { a: a.role, b: b.role }, loadNow);

        // 标注
        drawLinkLines(ctx, L);
        if (L.wide) {
          tag(ctx, "单杆活塞式液压缸", (L.barrel.left + L.barrel.right) / 2, 0.058 * h, { font: FONT_B, color: "#f4ecd9", bg: "rgba(7,19,15,0.6)", border: null });
          tag(ctx, "液压泵", L.pump.x - L.pump.r - 9, L.pump.y, { align: "right" });
          tag(ctx, "滤油器", L.filter.x - L.filter.r - 8, L.filter.y, { align: "right" });
          tag(ctx, "溢流阀 4.0 MPa", L.rel.x, L.rel.y - L.rel.h / 2 - 11, { font: FONT_S });
          tag(ctx, "节流阀 开度 " + Math.round(s.alpha * 100) + "%", L.throttle.x, L.throttle.y - L.throttle.h / 2 - 11, { font: FONT_S });
          tag(ctx, "三位四通换向阀", L.valve.left - 22 * L.k, L.valve.cy, { align: "right", font: FONT_S });
          if (L.gauge) tag(ctx, "压力表", L.gauge.x + L.gauge.r + 8, L.gauge.y, { align: "left", font: FONT_S });
          tag(ctx, "无杆腔", L.xA + 5, L.barrel.top - 9, { align: "left", font: FONT_S, color: ROLE[a.role].light, bg: "rgba(7,19,15,0.66)", border: null, padX: 3, padY: 1 });
          tag(ctx, "有杆腔", L.xB - 5, L.barrel.top - 9, { align: "right", font: FONT_S, color: ROLE[b.role].light, bg: "rgba(7,19,15,0.66)", border: null, padX: 3, padY: 1 });
          const lt = s.dir === -1 ? "回程空载（F 不计）" : "F = " + loadNow.toFixed(1) + " kN";
          tag(ctx, lt, Math.min(cg.rodEnd + 10, w - 10), L.barrel.bottom + 34, { align: "right", font: FONT_S, color: "#f6d08a", bg: "rgba(7,19,15,0.7)", border: null });
        } else {
          tag(ctx, "单杆液压缸", w / 2, 24, { font: FONT_B, color: "#f4ecd9", bg: "rgba(7,19,15,0.6)", border: null });
          tag(ctx, "泵", L.pump.x - L.pump.r - 6, L.pump.y, { align: "right", font: FONT_S });
          tag(ctx, "滤油器", L.filter.x - L.filter.r - 6, L.filter.y, { align: "right", font: FONT_S });
          tag(ctx, "溢流阀", L.rel.x, L.rel.y - L.rel.h / 2 - 10, { font: FONT_S });
          tag(ctx, "节流阀 " + Math.round(s.alpha * 100) + "%", L.throttle.x, L.throttle.y + L.throttle.h / 2 + 12, { font: FONT_S });
          tag(ctx, "换向阀", L.valve.left - 12, L.valve.cy, { align: "right", font: FONT_S });
          const lt = s.dir === -1 ? "空载回程" : "F=" + loadNow.toFixed(1) + "kN";
          tag(ctx, lt, w - 8, 24, { align: "right", font: FONT_S, color: "#f6d08a", bg: "rgba(7,19,15,0.6)", border: null });
        }
        const bridgeLabel = L.wide
          ? mode === "diff"
            ? "差动阀 B→A（切断 T）"
            : "差动阀（未接通）"
          : mode === "diff"
            ? "差动阀 B→A"
            : "差动阀（未接通）";
        tag(ctx, bridgeLabel, L.bridge.label[0], L.bridge.label[1], {
          align: L.bridge.align,
          font: FONT_S,
          color: mode === "diff" ? ROLE.pressure.light : "rgba(147,164,156,0.7)",
          bg: "rgba(7,19,15,0.72)",
          border: null,
          padX: 3,
          padY: 1,
        });

        updateReadouts(s);
      }

      function drawCards() {
        cards.forEach((card) => drawValveCard(card, flowTime));
      }

      function renderAll() {
        if (!alive) return;
        drawMain();
        drawCards();
      }

      // 初始绘制
      c.onResize = () => {
        if (alive) drawMain();
      };
      cards.forEach((card) => {
        card.handle.onResize = () => {
          if (alive) drawValveCard(card, flowTime);
        };
      });
      renderAll();

      function frame(ts) {
        if (!alive) return;
        raf = requestAnimationFrame(frame);
        if (!lastTs) lastTs = ts;
        let dt = (ts - lastTs) / 1000;
        lastTs = ts;
        if (dt > 0.06) dt = 0.06;
        if (dt < 0) dt = 0;
        if (playback.state.playing) {
          step(dt * playback.state.speed);
          drawMain();
          drawCards();
        }
      }
      raf = requestAnimationFrame(frame);

      return {
        destroy() {
          alive = false;
          cancelAnimationFrame(raf);
          handles.forEach((h) => {
            try {
              h.destroy();
            } catch (e) {
              /* 忽略清理异常 */
            }
          });
        },
      };
    },
  });
})();
