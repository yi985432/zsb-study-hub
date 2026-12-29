/*!
 * 机械工程基础 · 交互实验室 — 公共内核
 * 纯原生 JavaScript，无外部依赖，可离线通过 file:// 运行。
 */
(function () {
  "use strict";

  const Lab = (window.Lab = window.Lab || {});
  Lab.version = "1.0.0";
  Lab.modules = Object.create(null);
  Lab.moduleOrder = [];

  Lab.chapters = [
    {
      n: 1,
      title: "机械工程材料",
      desc: "从晶格、相图到热处理，把“组织决定性能”看清楚。",
      pages: "第 12–36 页",
      more: ["金属晶格", "结晶与过冷度", "热处理工艺曲线"],
    },
    {
      n: 2,
      title: "物体的受力分析与平衡",
      desc: "把约束、受力图、力矩和摩擦，一步一步画出来。",
      pages: "第 37–61 页",
      more: ["力矩与力臂", "摩擦角与自锁", "平面力系平衡"],
    },
    {
      n: 3,
      title: "杆件受力变形及其应力分析",
      desc: "拉压、扭转、弯曲——让内力图跟着载荷一起变。",
      pages: "第 62–101 页",
      more: ["截面法", "圆轴扭转", "弯曲正应力"],
    },
    {
      n: 4,
      title: "极限与配合",
      desc: "把公差带放进坐标，孔轴配合不再靠死记。",
      pages: "第 102–129 页",
      more: ["表面粗糙度 Ra / Rz", "基孔制与基轴制", "几何公差十四项"],
    },
    {
      n: 5,
      title: "常用机构",
      desc: "拖动杆长、转动曲柄，让机构类型与急回特性自己说话。",
      pages: "第 130–158 页",
      more: ["运动副", "自由度计算", "间歇运动机构"],
    },
    {
      n: 6,
      title: "机械传动",
      desc: "从渐开线到行星轮系，把传动比和转向看明白。",
      pages: "第 159–214 页",
      more: ["链传动多边形效应", "蜗杆传动", "定轴轮系"],
    },
    {
      n: 7,
      title: "轴系零部件和连接零件",
      desc: "拆开轴承、轴系和连接件，理解定位与承载。",
      pages: "第 215–254 页",
      more: ["平键与花键", "联轴器与离合器", "螺纹连接"],
    },
    {
      n: 8,
      title: "液压传动",
      desc: "让油液流起来，看懂压力、流量与阀芯动作。",
      pages: "第 255–296 页",
      more: ["液压泵", "换向阀中位机能", "节流调速回路"],
    },
    {
      n: 9,
      title: "铸造、塑性成形与焊接",
      desc: "看金属成形与凝固，把缺陷和工艺连起来。",
      pages: "第 297–324 页",
      more: ["冒口与冷铁", "自由锻", "焊接接头组织"],
    },
    {
      n: 10,
      title: "金属切削加工与机械装配",
      desc: "转动车刀与铣刀，把角度、运动和定位看清楚。",
      pages: "第 325–375 页",
      more: ["切削用量三要素", "积屑瘤", "装配方法"],
    },
  ];

  Lab.palette = {
    orange: "#ff7a45",
    amber: "#f2b84b",
    yellow: "#ffd166",
    mint: "#5dd6b0",
    cyan: "#6bc7e8",
    blue: "#7ea6ff",
    red: "#ff6262",
    pink: "#ff9ab5",
    purple: "#b69cff",
    green: "#7bd88f",
    cream: "#f4ecd9",
    muted: "#93a49c",
    steel: "#a9bbb4",
    line: "rgba(238,226,204,0.16)",
    grid: "rgba(238,226,204,0.055)",
    hot: "#ff8a5c",
    cold: "#6bc7e8",
    oil: "#e7b24f",
    ink: "#12201c",
  };

  Lab.register = function (def) {
    if (!def || !def.id || !def.title || typeof def.render !== "function") {
      throw new Error("Lab.register 需要 id、title 与 render(mount, ctx)。");
    }
    if (Lab.modules[def.id]) {
      Lab.moduleOrder = Lab.moduleOrder.filter((id) => id !== def.id);
    }
    Lab.modules[def.id] = def;
    Lab.moduleOrder.push(def.id);
  };

  Lab.getModule = function (id) {
    return Lab.modules[id] || null;
  };

  Lab.chapter = function (n) {
    return Lab.chapters.find((c) => c.n === Number(n)) || null;
  };

  Lab.modulesOfChapter = function (n) {
    return Lab.moduleOrder
      .map((id) => Lab.modules[id])
      .filter((m) => m.chapter === Number(n))
      .sort((a, b) => (a.priority || 99) - (b.priority || 99));
  };

  Lab.orderedModules = function () {
    return Lab.moduleOrder
      .map((id) => Lab.modules[id])
      .sort((a, b) => a.chapter - b.chapter || (a.priority || 99) - (b.priority || 99));
  };

  Lab.injectStyle = function (id, css) {
    if (document.getElementById("lab-style-" + id)) return;
    const style = document.createElement("style");
    style.id = "lab-style-" + id;
    style.textContent = css;
    document.head.appendChild(style);
  };

  /* ────────────────────────────── 工具函数 ────────────────────────────── */

  const util = {
    clamp(v, a, b) {
      return Math.max(a, Math.min(b, v));
    },
    lerp(a, b, t) {
      return a + (b - a) * t;
    },
    rad(d) {
      return (d * Math.PI) / 180;
    },
    deg(r) {
      return (r * 180) / Math.PI;
    },
    mod(a, m) {
      return ((a % m) + m) % m;
    },
    normDeg(a) {
      return ((a % 360) + 360) % 360;
    },
    fmt(v, digits = 1) {
      return Number.isFinite(Number(v)) ? Number(v).toFixed(digits) : "—";
    },
    signed(v, digits = 1) {
      const n = Number(v);
      if (!Number.isFinite(n)) return "—";
      return (n > 0 ? "+" : n < 0 ? "−" : "") + Math.abs(n).toFixed(digits);
    },
    esc(value) {
      return String(value == null ? "" : value).replace(
        /[&<>"']/g,
        (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]),
      );
    },
    shuffle(arr) {
      const a = arr.slice();
      for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
      }
      return a;
    },
    uid(prefix = "lab") {
      return prefix + "-" + Math.random().toString(36).slice(2, 9);
    },
    sum(arr) {
      return arr.reduce((a, b) => a + b, 0);
    },
    clamp01(t) {
      return Math.max(0, Math.min(1, t));
    },
    smooth(t) {
      return t * t * (3 - 2 * t);
    },
    easeInOut(t) {
      return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
    },
    point(cx, cy, r, angle) {
      return [cx + r * Math.cos(angle), cy + r * Math.sin(angle)];
    },
    dist(x1, y1, x2, y2) {
      return Math.hypot(x2 - x1, y2 - y1);
    },
    hexToRgb(hex) {
      let h = String(hex || "").replace("#", "").trim();
      if (h.length === 3) {
        h = h
          .split("")
          .map((c) => c + c)
          .join("");
      }
      if (!/^[0-9a-fA-F]{6}$/.test(h)) return [255, 255, 255];
      return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
    },
    rgba(hex, alpha = 1) {
      const [r, g, b] = util.hexToRgb(hex);
      return `rgba(${r},${g},${b},${alpha})`;
    },
    mix(hexA, hexB, t) {
      const a = util.hexToRgb(hexA);
      const b = util.hexToRgb(hexB);
      const m = a.map((v, i) => Math.round(util.lerp(v, b[i], t)));
      return `rgb(${m[0]},${m[1]},${m[2]})`;
    },
    shade(hex, factor) {
      // factor < 1 变暗，factor > 1 向白色混合。
      if (factor <= 1) return util.mix("#000000", hex, Math.max(0, factor));
      return util.mix(hex, "#ffffff", Math.min(1, (factor - 1) * 0.7));
    },
    // 二维向量
    v2: {
      add: (a, b) => [a[0] + b[0], a[1] + b[1]],
      sub: (a, b) => [a[0] - b[0], a[1] - b[1]],
      mul: (a, s) => [a[0] * s, a[1] * s],
      len: (a) => Math.hypot(a[0], a[1]),
      norm(a) {
        const l = Math.hypot(a[0], a[1]) || 1;
        return [a[0] / l, a[1] / l];
      },
      perp: (a) => [-a[1], a[0]],
      dot: (a, b) => a[0] * b[0] + a[1] * b[1],
    },
    // 三维向量
    v3: {
      add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
      sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
      mul: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
      dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
      cross: (a, b) => [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
      ],
      len: (a) => Math.hypot(a[0], a[1], a[2]),
      norm(a) {
        const l = Math.hypot(a[0], a[1], a[2]) || 1;
        return [a[0] / l, a[1] / l, a[2] / l];
      },
    },
  };
  Lab.util = util;

  /* ────────────────────────────── 2D 绘图助手 ────────────────────────────── */

  const draw = {
    grid(ctx, w, h, opts = {}) {
      const step = opts.step || 32;
      const color = opts.color || Lab.palette.grid;
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = 0.5; x < w; x += step) {
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
      }
      for (let y = 0.5; y < h; y += step) {
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
      }
      ctx.stroke();
      ctx.restore();
    },
    arrow(ctx, x1, y1, x2, y2, opts = {}) {
      const color = opts.color || Lab.palette.orange;
      const width = opts.width == null ? 2 : opts.width;
      const head = opts.head || Math.max(6, width * 3.2);
      const angle = Math.atan2(y2 - y1, x2 - x1);
      ctx.save();
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineWidth = width;
      ctx.lineCap = "round";
      if (opts.dash) ctx.setLineDash(opts.dash);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2 - Math.cos(angle) * head * 0.65, y2 - Math.sin(angle) * head * 0.65);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.moveTo(x2, y2);
      ctx.lineTo(x2 - head * Math.cos(angle - 0.42), y2 - head * Math.sin(angle - 0.42));
      ctx.lineTo(x2 - head * Math.cos(angle + 0.42), y2 - head * Math.sin(angle + 0.42));
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    },
    polyline(ctx, pts, opts = {}) {
      if (!pts || !pts.length) return;
      ctx.save();
      ctx.strokeStyle = opts.color || Lab.palette.cream;
      ctx.lineWidth = opts.width == null ? 2 : opts.width;
      if (opts.dash) ctx.setLineDash(opts.dash);
      if (opts.alpha != null) ctx.globalAlpha = opts.alpha;
      ctx.lineJoin = opts.lineJoin || "round";
      ctx.lineCap = opts.lineCap || "round";
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
      if (opts.close) ctx.closePath();
      if (opts.fill) {
        ctx.fillStyle = opts.fill;
        ctx.fill();
      }
      if (opts.stroke !== false) ctx.stroke();
      ctx.restore();
    },
    circle(ctx, x, y, r, opts = {}) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(x, y, Math.max(0.1, r), 0, Math.PI * 2);
      if (opts.fill) {
        ctx.fillStyle = opts.fill;
        ctx.fill();
      }
      if (opts.stroke !== false) {
        ctx.strokeStyle = opts.color || Lab.palette.cream;
        ctx.lineWidth = opts.width == null ? 2 : opts.width;
        if (opts.dash) ctx.setLineDash(opts.dash);
        ctx.stroke();
      }
      ctx.restore();
    },
    roundRect(ctx, x, y, w, h, r) {
      const rr = Math.max(0, Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2));
      ctx.beginPath();
      ctx.moveTo(x + rr, y);
      ctx.arcTo(x + w, y, x + w, y + h, rr);
      ctx.arcTo(x + w, y + h, x, y + h, rr);
      ctx.arcTo(x, y + h, x, y, rr);
      ctx.arcTo(x, y, x + w, y, rr);
      ctx.closePath();
    },
    box(ctx, x, y, w, h, opts = {}) {
      draw.roundRect(ctx, x, y, w, h, opts.radius == null ? 10 : opts.radius);
      if (opts.fill) {
        ctx.fillStyle = opts.fill;
        ctx.fill();
      }
      if (opts.stroke) {
        ctx.strokeStyle = opts.stroke;
        ctx.lineWidth = opts.width || 1;
        if (opts.dash) ctx.setLineDash(opts.dash);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    },
    label(ctx, text, x, y, opts = {}) {
      const font =
        opts.font ||
        '600 12px "Segoe UI", "Microsoft YaHei", "PingFang SC", sans-serif';
      ctx.save();
      ctx.font = font;
      ctx.textAlign = opts.align || "center";
      ctx.textBaseline = opts.baseline || "middle";
      const lines = String(text).split("\n");
      const lineH = opts.lineH || 16;
      const padX = opts.padX == null ? 7 : opts.padX;
      const padY = opts.padY == null ? 4 : opts.padY;
      const metrics = lines.map((line) => ctx.measureText(line).width);
      const bw = Math.max(...metrics) + padX * 2;
      const bh = lines.length * lineH + padY * 2 - (lineH - 14);
      let bx = x;
      if (ctx.textAlign === "center") bx = x - bw / 2;
      else if (ctx.textAlign === "right") bx = x - bw;
      const by = y - bh / 2;
      if (opts.bg) {
        draw.roundRect(ctx, bx, by, bw, bh, opts.radius == null ? 7 : opts.radius);
        ctx.fillStyle = opts.bg;
        ctx.fill();
        if (opts.border) {
          ctx.strokeStyle = opts.border;
          ctx.lineWidth = 1;
          ctx.stroke();
        }
      }
      ctx.fillStyle = opts.color || Lab.palette.cream;
      lines.forEach((line, i) => {
        ctx.fillText(line, x, y - ((lines.length - 1) * lineH) / 2 + i * lineH);
      });
      ctx.restore();
      return { x: bx, y: by, w: bw, h: bh };
    },
    dashed(ctx, x1, y1, x2, y2, opts = {}) {
      ctx.save();
      ctx.strokeStyle = opts.color || Lab.palette.muted;
      ctx.lineWidth = opts.width == null ? 1 : opts.width;
      ctx.setLineDash(opts.dash || [5, 5]);
      if (opts.alpha != null) ctx.globalAlpha = opts.alpha;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      ctx.restore();
    },
    dimension(ctx, x1, y1, x2, y2, label, opts = {}) {
      const color = opts.color || Lab.palette.amber;
      const off = opts.offset == null ? 18 : opts.offset;
      const dx = x2 - x1;
      const dy = y2 - y1;
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len;
      const ny = dx / len;
      const ax = x1 + nx * off;
      const ay = y1 + ny * off;
      const bx = x2 + nx * off;
      const by = y2 + ny * off;
      ctx.save();
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineWidth = opts.width || 1.2;
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.moveTo(x1 + nx * 3, y1 + ny * 3);
      ctx.lineTo(ax + nx * 4, ay + ny * 4);
      ctx.moveTo(x2 + nx * 3, y2 + ny * 3);
      ctx.lineTo(bx + nx * 4, by + ny * 4);
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.stroke();
      const ang = Math.atan2(by - ay, bx - ax);
      const h = 6;
      [[ax, ay, ang], [bx, by, ang + Math.PI]].forEach(([px, py, a]) => {
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(px + h * Math.cos(a + 0.42), py + h * Math.sin(a + 0.42));
        ctx.lineTo(px + h * Math.cos(a - 0.42), py + h * Math.sin(a - 0.42));
        ctx.closePath();
        ctx.fill();
      });
      ctx.restore();
      if (label) {
        draw.label(ctx, label, (ax + bx) / 2 + nx * (opts.labelOffset || 0), (ay + by) / 2 + ny * (opts.labelOffset || 0), {
          color,
          bg: opts.labelBg || "rgba(15,28,24,0.88)",
          font: opts.font,
        });
      }
    },
  };
  Lab.draw = draw;

  /* ────────────────────────────── Canvas 容器 ────────────────────────────── */

  function mountCanvas(parent, options = {}) {
    if (!parent) throw new Error("mountCanvas 需要一个父元素。");
    const canvas = document.createElement("canvas");
    canvas.className = options.className || "lab-canvas";
    canvas.setAttribute("role", "img");
    if (options.label) canvas.setAttribute("aria-label", options.label);
    parent.appendChild(canvas);
    const ctx = canvas.getContext("2d");
    const handle = {
      canvas,
      ctx,
      parent,
      w: 0,
      h: 0,
      dpr: 1,
      onResize: options.onResize || null,
      _ro: null,
      _win: null,
    };

    handle.resize = function () {
      const rect = canvas.getBoundingClientRect();
      const w = Math.max(1, Math.round(rect.width || parent.clientWidth || 600));
      const h = Math.max(1, Math.round(rect.height || parent.clientHeight || 400));
      handle.w = w;
      handle.h = h;
      handle.dpr = Math.min(window.devicePixelRatio || 1, 2);
      const pw = Math.round(w * handle.dpr);
      const ph = Math.round(h * handle.dpr);
      if (canvas.width !== pw || canvas.height !== ph) {
        canvas.width = pw;
        canvas.height = ph;
      }
      if (handle.onResize) handle.onResize();
    };
    handle.begin = function (bg) {
      ctx.setTransform(handle.dpr, 0, 0, handle.dpr, 0, 0);
      if (bg) {
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, handle.w, handle.h);
      } else {
        ctx.clearRect(0, 0, handle.w, handle.h);
      }
    };
    handle.clear = function (bg) {
      handle.begin(bg);
    };
    handle.getPos = function (event) {
      const rect = canvas.getBoundingClientRect();
      return {
        x: ((event.clientX - rect.left) / rect.width) * handle.w,
        y: ((event.clientY - rect.top) / rect.height) * handle.h,
      };
    };
    handle.destroy = function () {
      if (handle._ro) handle._ro.disconnect();
      if (handle._win) window.removeEventListener("resize", handle._win);
      canvas.remove();
    };

    handle._onResize = () => {
      handle.resize();
    };
    if (typeof ResizeObserver !== "undefined") {
      handle._ro = new ResizeObserver(handle._onResize);
      handle._ro.observe(parent);
    }
    handle._win = () => {
      handle.resize();
    };
    window.addEventListener("resize", handle._win);
    // 初次布局：等一帧再量尺寸，避免 display:none 或过渡期间量到 0。
    requestAnimationFrame(() => {
      handle.resize();
    });
    handle.resize();
    return handle;
  }

  /* ────────────────────────────── UI 小部件 ────────────────────────────── */

  const ui = {};

  ui.icon = {
    play:
      '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path fill="currentColor" d="M8 5.5a1 1 0 0 1 1.53-.85l10 6.5a1 1 0 0 1 0 1.7l-10 6.5A1 1 0 0 1 8 18.5z"/></svg>',
    pause:
      '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><rect x="6" y="5" width="4.2" height="14" rx="1.2" fill="currentColor"/><rect x="13.8" y="5" width="4.2" height="14" rx="1.2" fill="currentColor"/></svg>',
    reset:
      '<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" d="M4.5 10.2A8 8 0 1 1 6 16.2M4.5 5.8v4.7h4.7"/></svg>',
    eye:
      '<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.8" d="M2.7 12s3.4-6.2 9.3-6.2S21.3 12 21.3 12s-3.4 6.2-9.3 6.2S2.7 12 2.7 12Z"/><circle cx="12" cy="12" r="2.5" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>',
    eyeOff:
      '<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" d="M4 4l16 16M9.9 6.1A9.7 9.7 0 0 1 12 5.8c5.9 0 9.3 6.2 9.3 6.2a15.7 15.7 0 0 1-3.2 4M6.4 7.5A15 15 0 0 0 2.7 12s3.4 6.2 9.3 6.2c1.1 0 2.1-.2 3-.5"/><path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" d="M10.2 10.2a2.5 2.5 0 0 0 3.6 3.6"/></svg>',
    quiz:
      '<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.8"/><path fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" d="M9.3 9.3a2.8 2.8 0 1 1 4.5 2.2c-.9.6-1.6 1.1-1.6 2.2"/><circle cx="12.1" cy="17" r="1.1" fill="currentColor"/></svg>',
  };

  ui.slider = function (parent, opts) {
    const wrap = document.createElement("label");
    wrap.className = "range-field";
    const top = document.createElement("span");
    top.className = "range-top";
    const label = document.createElement("span");
    label.className = "range-label";
    label.textContent = opts.label || "";
    const valueBox = document.createElement("span");
    valueBox.className = "range-value";
    const out = document.createElement("output");
    out.className = "range-out";
    valueBox.appendChild(out);
    if (opts.unit) {
      const unit = document.createElement("span");
      unit.className = "range-unit";
      unit.textContent = opts.unit;
      valueBox.appendChild(unit);
    }
    top.append(label, valueBox);
    const input = document.createElement("input");
    input.type = "range";
    input.className = "range-input";
    input.min = opts.min;
    input.max = opts.max;
    input.step = opts.step;
    input.value = opts.value;
    input.setAttribute("aria-label", opts.label || "参数");
    const decimals = opts.decimals == null ? 0 : opts.decimals;
    const format = opts.format || ((v) => Number(v).toFixed(decimals));
    wrap.append(top, input);
    parent.appendChild(wrap);
    function sync(v, fire) {
      const n = Number(v);
      input.value = n;
      out.textContent = format(n);
      if (fire && typeof opts.onInput === "function") opts.onInput(n);
    }
    input.addEventListener("input", () => {
      const n = Number(input.value);
      out.textContent = format(n);
      if (typeof opts.onInput === "function") opts.onInput(n);
    });
    out.textContent = format(Number(opts.value));
    return {
      root: wrap,
      input,
      get() {
        return Number(input.value);
      },
      set(v, fire) {
        sync(v, fire);
      },
      setRange(min, max) {
        input.min = min;
        input.max = max;
      },
    };
  };

  ui.segmented = function (parent, opts) {
    const wrap = document.createElement("div");
    wrap.className = "seg-field";
    if (opts.label) {
      const lab = document.createElement("div");
      lab.className = "control-label";
      lab.textContent = opts.label;
      wrap.appendChild(lab);
    }
    const group = document.createElement("div");
    group.className = "segmented";
    group.setAttribute("role", "group");
    if (opts.label) group.setAttribute("aria-label", opts.label);
    let value = opts.value;
    const buttons = [];
    const choices = (opts.options || []).map((o) =>
      typeof o === "string" ? { label: o, value: o } : Array.isArray(o) ? { label: o[0], value: o[1] } : o,
    );
    choices.forEach((choice) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "seg-btn";
      b.dataset.value = choice.value;
      b.textContent = choice.label;
      if (choice.title) b.title = choice.title;
      b.addEventListener("click", () => {
        value = choice.value;
        buttons.forEach((x) => {
          const on = x.dataset.value === String(value);
          x.classList.toggle("is-active", on);
          x.setAttribute("aria-pressed", String(on));
        });
        if (typeof opts.onChange === "function") opts.onChange(value);
      });
      buttons.push(b);
      group.appendChild(b);
    });
    wrap.appendChild(group);
    parent.appendChild(wrap);
    return {
      root: wrap,
      get() {
        return value;
      },
      set(v, fire) {
        value = v;
        buttons.forEach((x) => {
          const on = x.dataset.value === String(value);
          x.classList.toggle("is-active", on);
          x.setAttribute("aria-pressed", String(on));
        });
        if (fire && typeof opts.onChange === "function") opts.onChange(value);
      },
    };
  };

  ui.button = function (parent, opts) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "btn " + (opts.className || "btn--ghost btn--sm");
    if (opts.html) b.innerHTML = opts.html;
    else b.textContent = opts.label || "";
    if (opts.ariaLabel) b.setAttribute("aria-label", opts.ariaLabel);
    if (opts.title) b.title = opts.title;
    b.addEventListener("click", (e) => {
      if (typeof opts.onClick === "function") opts.onClick(e, b);
    });
    if (parent) parent.appendChild(b);
    return b;
  };

  ui.readout = function (parent, opts) {
    const root = document.createElement("div");
    root.className = "readout";
    const label = document.createElement("div");
    label.className = "readout-label";
    label.textContent = opts.label || "";
    const val = document.createElement("div");
    val.className = "readout-value";
    const b = document.createElement("b");
    b.textContent = opts.value == null ? "—" : String(opts.value);
    val.appendChild(b);
    if (opts.unit) {
      const s = document.createElement("small");
      s.textContent = opts.unit;
      val.appendChild(s);
    }
    root.append(label, val);
    if (parent) parent.appendChild(root);
    return {
      root,
      set(value, tone) {
        b.textContent = value == null ? "—" : String(value);
        root.classList.remove("is-accent", "is-warn", "is-good", "is-blue");
        if (tone) root.classList.add("is-" + tone);
      },
    };
  };

  ui.legend = function (parent, items, opts = {}) {
    const root = document.createElement("div");
    root.className = "legend" + (opts.inline ? " is-inline" : "");
    items.forEach((it) => {
      const row = document.createElement("span");
      row.className = "legend-item";
      const dot = document.createElement("i");
      dot.style.background = it.color || "currentColor";
      if (it.dash) dot.classList.add("is-dash");
      const text = document.createElement("span");
      text.textContent = it.label;
      row.append(dot, text);
      root.appendChild(row);
    });
    if (parent) parent.appendChild(root);
    return root;
  };

  ui.playback = function (parent, opts = {}) {
    const state = { playing: opts.playing !== false, speed: opts.speed || 1 };
    const speeds = opts.speeds || [0.25, 0.5, 1, 2];
    const root = document.createElement("div");
    root.className = "playback";
    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "tool-btn play-toggle";
    toggle.setAttribute("aria-label", "暂停或继续动画");
    const speedGroup = document.createElement("div");
    speedGroup.className = "speed-group";
    speedGroup.setAttribute("role", "group");
    speedGroup.setAttribute("aria-label", "播放速度");
    const speedLabel = document.createElement("span");
    speedLabel.className = "speed-label";
    speedLabel.textContent = "速度";
    const speedButtons = [];
    speeds.forEach((sp) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "speed-btn";
      b.dataset.speed = sp;
      b.textContent = sp + "×";
      b.setAttribute("aria-pressed", String(sp === state.speed));
      b.addEventListener("click", () => {
        state.speed = sp;
        speedButtons.forEach((x) => x.classList.toggle("is-active", Number(x.dataset.speed) === sp));
        speedButtons.forEach((x) => x.setAttribute("aria-pressed", String(Number(x.dataset.speed) === sp)));
        notify();
      });
      speedButtons.push(b);
      speedGroup.appendChild(b);
    });
    function refresh() {
      toggle.innerHTML = state.playing
        ? ui.icon.pause + "<span>暂停</span>"
        : ui.icon.play + "<span>继续</span>";
      toggle.setAttribute("aria-pressed", String(!state.playing));
      speedButtons.forEach((x) => {
        const on = Number(x.dataset.speed) === state.speed;
        x.classList.toggle("is-active", on);
        x.setAttribute("aria-pressed", String(on));
      });
    }
    function notify() {
      refresh();
      if (typeof opts.onChange === "function") opts.onChange({ playing: state.playing, speed: state.speed });
    }
    toggle.addEventListener("click", () => {
      state.playing = !state.playing;
      notify();
    });
    root.append(toggle, speedLabel, speedGroup);
    if (parent) parent.appendChild(root);
    refresh();
    return {
      root,
      state,
      setPlaying(v) {
        state.playing = !!v;
        notify();
      },
      setSpeed(v) {
        state.speed = v;
        notify();
      },
      toggle() {
        state.playing = !state.playing;
        notify();
      },
    };
  };

  ui.toggle = function (parent, opts) {
    const state = { on: !!opts.value };
    const b = document.createElement("button");
    b.type = "button";
    b.className = "tool-btn toggle-btn";
    b.setAttribute("aria-pressed", String(state.on));
    function refresh() {
      b.innerHTML = (state.on ? ui.icon.eye : ui.icon.eyeOff) + "<span>" + (opts.label || "显示标注") + "</span>";
      b.classList.toggle("is-active", state.on);
      b.setAttribute("aria-pressed", String(state.on));
    }
    b.addEventListener("click", () => {
      state.on = !state.on;
      refresh();
      if (typeof opts.onChange === "function") opts.onChange(state.on);
    });
    if (parent) parent.appendChild(b);
    refresh();
    return {
      root: b,
      state,
      set(v, fire) {
        state.on = !!v;
        refresh();
        if (fire && typeof opts.onChange === "function") opts.onChange(state.on);
      },
    };
  };

  /**
   * 隐藏标注 · 自测。
   * items: [{ key, label, detail }]，label 将作为选项文字，detail 为答后说明。
   * onHighlight(item) 负责隐藏标注并高亮对应对象；onClear() 负责恢复。
   */
  ui.selfTest = function (opts) {
    const items = opts.items || [];
    if (!items.length) throw new Error("自测至少需要一项。");
    const title = opts.title || "隐藏标注 · 自测";
    const promptText = opts.prompt || "高亮的是哪一项？";
    const button = document.createElement("button");
    button.type = "button";
    button.className = "tool-btn self-test-btn";
    button.innerHTML = ui.icon.quiz + "<span>" + util.esc(title) + "</span>";
    if (opts.toolbar) opts.toolbar.appendChild(button);

    const panel = document.createElement("div");
    panel.className = "label-quiz";
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-label", title);
    panel.hidden = true;
    if (opts.stage) opts.stage.appendChild(panel);

    let active = false;
    let current = null;
    let answered = false;
    let total = 0;
    let correctCount = 0;
    let lastIndex = -1;

    function pickItem() {
      if (items.length === 1) return items[0];
      let idx = Math.floor(Math.random() * items.length);
      if (idx === lastIndex) idx = (idx + 1 + Math.floor(Math.random() * (items.length - 1))) % items.length;
      lastIndex = idx;
      return items[idx];
    }

    function optionsFor(item) {
      const others = util
        .shuffle(items.filter((x) => x !== item && x.label !== item.label))
        .slice(0, Math.min(3, items.length - 1));
      return util.shuffle([item, ...others]);
    }

    function close() {
      if (!active) return;
      active = false;
      panel.hidden = true;
      panel.innerHTML = "";
      button.classList.remove("is-active");
      button.setAttribute("aria-pressed", "false");
      current = null;
      if (typeof opts.onClear === "function") opts.onClear();
      if (typeof opts.onStop === "function") opts.onStop();
    }

    function next() {
      answered = false;
      current = pickItem();
      const qText = typeof promptText === "function" ? promptText(current) : promptText;
      const choices = optionsFor(current);
      panel.innerHTML = "";
      const head = document.createElement("div");
      head.className = "quiz-head";
      const h = document.createElement("div");
      h.className = "quiz-title";
      h.innerHTML = ui.icon.quiz + "<span>" + util.esc(title) + "</span>";
      const closeBtn = document.createElement("button");
      closeBtn.type = "button";
      closeBtn.className = "quiz-close";
      closeBtn.setAttribute("aria-label", "结束自测");
      closeBtn.textContent = "×";
      closeBtn.addEventListener("click", close);
      head.append(h, closeBtn);
      const meta = document.createElement("div");
      meta.className = "quiz-meta";
      meta.textContent = `第 ${total + 1} 题 · 已答对 ${correctCount}/${total}`;
      const q = document.createElement("div");
      q.className = "quiz-question";
      q.textContent = qText;
      const list = document.createElement("div");
      list.className = "quiz-options";
      choices.forEach((choice, i) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "quiz-option";
        const num = document.createElement("span");
        num.className = "quiz-option-num";
        num.textContent = String.fromCharCode(65 + i);
        const text = document.createElement("span");
        text.textContent = choice.label;
        b.append(num, text);
        b.addEventListener("click", () => {
          if (answered) return;
          answered = true;
          total += 1;
          const isRight = choice === current;
          if (isRight) correctCount += 1;
          Array.from(list.children).forEach((btn, j) => {
            btn.disabled = true;
            if (choices[j] === current) btn.classList.add("is-correct");
            if (choices[j] === choice && !isRight) btn.classList.add("is-wrong");
          });
          feedback.innerHTML =
            '<div class="quiz-result ' +
            (isRight ? "is-right" : "is-wrong") +
            '">' +
            (isRight ? "判断正确" : "再想一想") +
            " · 正确答案：" +
            util.esc(current.label) +
            "</div>" +
            (current.detail ? '<div class="quiz-detail">' + util.esc(current.detail) + "</div>" : "");
          meta.textContent = `第 ${total} 题 · 已答对 ${correctCount}/${total}`;
          nextBtn.hidden = false;
          nextBtn.focus();
        });
        list.appendChild(b);
      });
      const feedback = document.createElement("div");
      feedback.className = "quiz-feedback";
      const foot = document.createElement("div");
      foot.className = "quiz-foot";
      const stopBtn = document.createElement("button");
      stopBtn.type = "button";
      stopBtn.className = "btn btn--ghost btn--sm";
      stopBtn.textContent = "结束自测";
      stopBtn.addEventListener("click", close);
      const nextBtn = document.createElement("button");
      nextBtn.type = "button";
      nextBtn.className = "btn btn--primary btn--sm";
      nextBtn.textContent = "下一题";
      nextBtn.hidden = true;
      nextBtn.addEventListener("click", next);
      foot.append(stopBtn, nextBtn);
      panel.append(head, meta, q, list, feedback, foot);
      if (typeof opts.onHighlight === "function") opts.onHighlight(current);
    }

    button.addEventListener("click", () => {
      if (active) {
        close();
        return;
      }
      active = true;
      total = 0;
      correctCount = 0;
      lastIndex = -1;
      button.classList.add("is-active");
      button.setAttribute("aria-pressed", "true");
      panel.hidden = false;
      if (typeof opts.onStart === "function") opts.onStart();
      next();
    });
    button.setAttribute("aria-pressed", "false");

    return {
      button,
      panel,
      close,
      get active() {
        return active;
      },
    };
  };

  Lab.ui = ui;
  Lab.mountCanvas = mountCanvas;

  /* ────────────────────────────── 伪 3D 引擎 ────────────────────────────── */

  class Scene3D {
    constructor(handle, opts = {}) {
      this.h = handle;
      this.ctx = handle.ctx;
      this.items = [];
      this.yaw = opts.yaw == null ? -0.68 : opts.yaw;
      this.pitch = opts.pitch == null ? 0.38 : opts.pitch;
      this.zoom = opts.zoom == null ? 1 : opts.zoom;
      this.panX = 0;
      this.panY = 0;
      this.scale = opts.scale == null ? 1 : opts.scale;
      this.cameraDist = opts.cameraDist == null ? 7.2 : opts.cameraDist;
      this.focal = opts.focal == null ? 7.2 : opts.focal;
      this.light = util.v3.norm(opts.light || [0.35, 0.72, 0.62]);
      this.background = opts.background || null;
      this._initial = { yaw: this.yaw, pitch: this.pitch, zoom: this.zoom, panX: 0, panY: 0 };
      this.onChange = () => this.render();
      this._dragging = false;
      this._last = null;
      this._moved = false;
      this._bind();
      this.h.onResize = () => this.render();
    }

    _bind() {
      const canvas = this.h.canvas;
      canvas.style.touchAction = "none";
      canvas.style.cursor = "grab";
      canvas.addEventListener("pointerdown", (e) => {
        if (e.button != null && e.button !== 0) return;
        this._dragging = true;
        this._moved = false;
        this._last = { x: e.clientX, y: e.clientY };
        canvas.setPointerCapture?.(e.pointerId);
        canvas.style.cursor = "grabbing";
      });
      canvas.addEventListener("pointermove", (e) => {
        if (!this._dragging) return;
        const dx = e.clientX - this._last.x;
        const dy = e.clientY - this._last.y;
        this._last = { x: e.clientX, y: e.clientY };
        if (Math.abs(dx) + Math.abs(dy) > 1) this._moved = true;
        // “抓取模型”手感：模型表面跟随指针/手指移动方向。
        // 水平拖动已与屏幕方向一致；垂直方向原先使用轨道式反向（pitch − dy），
        // 在触屏上会表现为“手指向下、模型向上”。这里统一改为 pitch + dy：
        // 向下拖动（dy > 0）模型向下翻，向上拖动（dy < 0）模型向上翻。
        // 鼠标与单指触控共用同一 Pointer Events 逻辑。
        this.yaw += dx * 0.008;
        this.pitch = util.clamp(this.pitch + dy * 0.006, -1.25, 1.25);
        this.onChange();
      });
      const end = (e) => {
        if (!this._dragging) return;
        this._dragging = false;
        canvas.releasePointerCapture?.(e.pointerId);
        canvas.style.cursor = "grab";
      };
      canvas.addEventListener("pointerup", end);
      canvas.addEventListener("pointercancel", end);
      canvas.addEventListener(
        "wheel",
        (e) => {
          e.preventDefault();
          const factor = e.deltaY > 0 ? 0.92 : 1.08;
          this.zoom = util.clamp(this.zoom * factor, 0.45, 3.2);
          this.onChange();
        },
        { passive: false },
      );
      canvas.addEventListener("dblclick", () => this.resetView());
      canvas.addEventListener("contextmenu", (e) => e.preventDefault());
    }

    resetView() {
      Object.assign(this, this._initial);
      this.onChange();
    }

    clear() {
      this.items.length = 0;
    }

    project(p) {
      const cy = Math.cos(this.yaw);
      const sy = Math.sin(this.yaw);
      const cp = Math.cos(this.pitch);
      const sp = Math.sin(this.pitch);
      const x1 = p[0] * cy + p[2] * sy;
      const z1 = -p[0] * sy + p[2] * cy;
      const y2 = p[1] * cp - z1 * sp;
      const z2 = p[1] * sp + z1 * cp;
      const w = this.h.w || 600;
      const h = this.h.h || 420;
      const viewZ = this.cameraDist - z2;
      const f = this.focal / Math.max(0.4, viewZ);
      const base = Math.min(w, h) * 0.245 * this.zoom * this.scale;
      return {
        x: w / 2 + this.panX + x1 * base * f,
        y: h / 2 + this.panY - y2 * base * f,
        z: viewZ,
        f,
      };
    }

    _rotDir(v) {
      const cy = Math.cos(this.yaw);
      const sy = Math.sin(this.yaw);
      const cp = Math.cos(this.pitch);
      const sp = Math.sin(this.pitch);
      const x1 = v[0] * cy + v[2] * sy;
      const z1 = -v[0] * sy + v[2] * cy;
      const y2 = v[1] * cp - z1 * sp;
      const z2 = v[1] * sp + z1 * cp;
      return [x1, y2, z2];
    }

    addPolygon(points, opts = {}) {
      const fill = opts.fill || Lab.palette.steel;
      const item = {
        type: "poly",
        points,
        fill,
        stroke: opts.stroke == null ? "rgba(255,255,255,0.10)" : opts.stroke,
        lineWidth: opts.lineWidth == null ? 1 : opts.lineWidth,
        alpha: opts.alpha == null ? 1 : opts.alpha,
        shade: opts.shade !== false,
        dash: opts.dash || null,
        depthBias: opts.depthBias || 0,
        glow: opts.glow || null,
        id: opts.id || null,
      };
      this.items.push(item);
      return item;
    }

    addLine(a, b, opts = {}) {
      const item = {
        type: "line",
        a,
        b,
        color: opts.color || Lab.palette.cream,
        width: opts.width == null ? 1.5 : opts.width,
        alpha: opts.alpha == null ? 1 : opts.alpha,
        dash: opts.dash || null,
        arrow: !!opts.arrow,
        arrowHead: opts.arrowHead || 8,
        depthBias: opts.depthBias || 0,
        id: opts.id || null,
      };
      this.items.push(item);
      return item;
    }

    addArrow(a, b, opts = {}) {
      return this.addLine(a, b, { ...opts, arrow: true });
    }

    addPath(points, opts = {}) {
      const item = {
        type: "path",
        points,
        color: opts.color || Lab.palette.cream,
        width: opts.width == null ? 2 : opts.width,
        alpha: opts.alpha == null ? 1 : opts.alpha,
        dash: opts.dash || null,
        closed: !!opts.closed || !!opts.close,
        fill: opts.fill || null,
        depthBias: opts.depthBias || 0,
        id: opts.id || null,
      };
      this.items.push(item);
      return item;
    }

    addCircle(center, axis, radius, opts = {}) {
      const pts = g3.circlePoints(center, axis, radius, opts.segments || 48, opts.start || 0, opts.sweep == null ? Math.PI * 2 : opts.sweep);
      const p = this.addPath(pts, { ...opts, closed: opts.closed !== false, fill: opts.fill || null, depthBias: opts.depthBias || 0 });
      return p;
    }

    addLabel(pos, text, opts = {}) {
      const item = {
        type: "label",
        pos,
        text,
        color: opts.color || Lab.palette.cream,
        bg: opts.bg == null ? "rgba(10,23,19,0.82)" : opts.bg,
        border: opts.border || null,
        font: opts.font || null,
        align: opts.align || "center",
        offsetX: opts.offsetX || 0,
        offsetY: opts.offsetY || 0,
        padX: opts.padX,
        padY: opts.padY,
        alpha: opts.alpha == null ? 1 : opts.alpha,
        depthBias: opts.depthBias || 0,
        id: opts.id || null,
      };
      this.items.push(item);
      return item;
    }

    _shadeFor(points, base) {
      if (points.length < 3) return base;
      const [a, b, c] = points;
      const n = util.v3.norm(util.v3.cross(util.v3.sub(b, a), util.v3.sub(c, a)));
      const nr = util.v3.norm(this._rotDir(n));
      const d = Math.abs(util.v3.dot(nr, this.light));
      return util.shade(base, 0.58 + 0.5 * d);
    }

    render() {
      const ctx = this.ctx;
      const h = this.h;
      if (!h.w || !h.h) return;
      h.begin(this.background || undefined);
      const projected = [];
      for (const item of this.items) {
        if (item.type === "label") {
          const p = this.project(item.pos);
          projected.push({ item, depth: p.z + item.depthBias, x: p.x, y: p.y });
        } else if (item.type === "poly") {
          const pts = item.points.map((p) => this.project(p));
          const depth = pts.reduce((s, p) => s + p.z, 0) / Math.max(1, pts.length);
          projected.push({ item, pts, depth: depth + item.depthBias });
        } else if (item.type === "line") {
          const pa = this.project(item.a);
          const pb = this.project(item.b);
          projected.push({ item, pa, pb, depth: (pa.z + pb.z) / 2 + item.depthBias });
        } else if (item.type === "path") {
          const pts = item.points.map((p) => this.project(p));
          const depth = pts.reduce((s, p) => s + p.z, 0) / Math.max(1, pts.length);
          projected.push({ item, pts, depth: depth + item.depthBias });
        }
      }
      projected.sort((a, b) => b.depth - a.depth);

      for (const entry of projected) {
        const { item } = entry;
        if (item.type === "poly") {
          const pts = entry.pts;
          const fill = item.shade ? this._shadeFor(item.points, item.fill) : item.fill;
          ctx.save();
          ctx.globalAlpha = item.alpha;
          if (item.glow) {
            ctx.shadowColor = item.glow;
            ctx.shadowBlur = 18;
          }
          ctx.beginPath();
          ctx.moveTo(pts[0].x, pts[0].y);
          for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
          ctx.closePath();
          ctx.fillStyle = fill;
          ctx.fill();
          if (item.stroke) {
            ctx.strokeStyle = item.stroke;
            ctx.lineWidth = item.lineWidth;
            if (item.dash) ctx.setLineDash(item.dash);
            ctx.stroke();
          }
          ctx.restore();
        } else if (item.type === "line") {
          ctx.save();
          ctx.globalAlpha = item.alpha;
          ctx.strokeStyle = item.color;
          ctx.fillStyle = item.color;
          ctx.lineWidth = item.width;
          ctx.lineCap = "round";
          if (item.dash) ctx.setLineDash(item.dash);
          let x2 = entry.pb.x;
          let y2 = entry.pb.y;
          if (item.arrow) {
            const ang = Math.atan2(entry.pb.y - entry.pa.y, entry.pb.x - entry.pa.x);
            const hd = item.arrowHead;
            x2 -= Math.cos(ang) * hd * 0.6;
            y2 -= Math.sin(ang) * hd * 0.6;
            ctx.beginPath();
            ctx.moveTo(entry.pb.x, entry.pb.y);
            ctx.lineTo(entry.pb.x - hd * Math.cos(ang - 0.42), entry.pb.y - hd * Math.sin(ang - 0.42));
            ctx.lineTo(entry.pb.x - hd * Math.cos(ang + 0.42), entry.pb.y - hd * Math.sin(ang + 0.42));
            ctx.closePath();
            ctx.fill();
          }
          ctx.beginPath();
          ctx.moveTo(entry.pa.x, entry.pa.y);
          ctx.lineTo(x2, y2);
          ctx.stroke();
          ctx.restore();
        } else if (item.type === "path") {
          const pts = entry.pts;
          ctx.save();
          ctx.globalAlpha = item.alpha;
          ctx.strokeStyle = item.color;
          ctx.lineWidth = item.width;
          ctx.lineJoin = "round";
          ctx.lineCap = "round";
          if (item.dash) ctx.setLineDash(item.dash);
          ctx.beginPath();
          ctx.moveTo(pts[0].x, pts[0].y);
          for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
          if (item.closed) ctx.closePath();
          if (item.fill) {
            ctx.fillStyle = item.fill;
            ctx.fill();
          }
          ctx.stroke();
          ctx.restore();
        } else if (item.type === "label") {
          ctx.save();
          ctx.globalAlpha = item.alpha;
          draw.label(ctx, item.text, entry.x + item.offsetX, entry.y + item.offsetY, {
            color: item.color,
            bg: item.bg,
            border: item.border,
            font: item.font,
            align: item.align,
            padX: item.padX,
            padY: item.padY,
          });
          ctx.restore();
        }
      }
    }
  }

  const g3 = {
    /** 生成以 center 为中心、size 为边长的长方体 8 个顶点 */
    box(center, size) {
      const [cx, cy, cz] = center;
      const [sx, sy, sz] = size;
      const x0 = cx - sx / 2;
      const x1 = cx + sx / 2;
      const y0 = cy - sy / 2;
      const y1 = cy + sy / 2;
      const z0 = cz - sz / 2;
      const z1 = cz + sz / 2;
      return [
        [x0, y0, z0],
        [x1, y0, z0],
        [x1, y1, z0],
        [x0, y1, z0],
        [x0, y0, z1],
        [x1, y0, z1],
        [x1, y1, z1],
        [x0, y1, z1],
      ];
    },

    addBox(scene, opts) {
      const corners = g3.box(opts.center || [0, 0, 0], opts.size || [1, 1, 1]);
      const faces = {
        back: [0, 1, 2, 3],
        front: [4, 5, 6, 7],
        bottom: [0, 1, 5, 4],
        top: [3, 2, 6, 7],
        left: [0, 3, 7, 4],
        right: [1, 2, 6, 5],
      };
      const baseFill = opts.fill || Lab.palette.steel;
      const fills = opts.fills || {};
      const added = [];
      Object.keys(faces).forEach((name) => {
        const pts = faces[name].map((i) => corners[i]);
        const fill = fills[name] || baseFill;
        added.push(
          scene.addPolygon(pts, {
            fill,
            stroke: opts.stroke == null ? util.rgba("#f4ecd9", 0.16) : opts.stroke,
            alpha: opts.alpha == null ? 1 : opts.alpha,
            shade: opts.shade !== false,
            lineWidth: opts.lineWidth == null ? 1 : opts.lineWidth,
            depthBias: opts.depthBias || 0,
            glow: opts.glow || null,
            id: opts.id || null,
          }),
        );
      });
      return added;
    },

    /** 生成圆环点列：圆心 center，轴线 axis，半径 radius。 */
    circlePoints(center, axis = [0, 1, 0], radius = 1, segments = 48, start = 0, sweep = Math.PI * 2) {
      const a = util.v3.norm(axis);
      let u = util.v3.cross(a, Math.abs(a[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]);
      if (util.v3.len(u) < 0.01) u = util.v3.cross(a, [0, 0, 1]);
      u = util.v3.norm(u);
      const v = util.v3.norm(util.v3.cross(a, u));
      const pts = [];
      for (let i = 0; i <= segments; i++) {
        const t = start + (sweep * i) / segments;
        const c = Math.cos(t) * radius;
        const s = Math.sin(t) * radius;
        pts.push([
          center[0] + u[0] * c + v[0] * s,
          center[1] + u[1] * c + v[1] * s,
          center[2] + u[2] * c + v[2] * s,
        ]);
      }
      return pts;
    },

    /** 用四边形拼出圆柱/圆台侧面与两个端盖。 */
    addCylinder(scene, opts) {
      const a = opts.a || [0, -1, 0];
      const b = opts.b || [0, 1, 0];
      const axis = util.v3.sub(b, a);
      const len = util.v3.len(axis) || 1;
      const dir = util.v3.norm(axis);
      let u = util.v3.cross(dir, Math.abs(dir[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]);
      if (util.v3.len(u) < 0.01) u = util.v3.cross(dir, [0, 0, 1]);
      u = util.v3.norm(u);
      const v = util.v3.norm(util.v3.cross(dir, u));
      const seg = opts.segments || 28;
      const r1 = opts.radius == null ? 0.3 : opts.radius;
      const r2 = opts.radius2 == null ? r1 : opts.radius2;
      const ring = (center, r, i) => {
        const t = (i / seg) * Math.PI * 2;
        const c = Math.cos(t) * r;
        const s = Math.sin(t) * r;
        return [
          center[0] + u[0] * c + v[0] * s,
          center[1] + u[1] * c + v[1] * s,
          center[2] + u[2] * c + v[2] * s,
        ];
      };
      const fill = opts.fill || Lab.palette.steel;
      const stroke = opts.stroke == null ? "rgba(255,255,255,0.08)" : opts.stroke;
      const alpha = opts.alpha == null ? 1 : opts.alpha;
      const added = [];
      for (let i = 0; i < seg; i++) {
        const q = [ring(a, r1, i), ring(a, r1, i + 1), ring(b, r2, i + 1), ring(b, r2, i)];
        added.push(
          scene.addPolygon(q, {
            fill,
            stroke,
            alpha,
            lineWidth: opts.lineWidth == null ? 0.8 : opts.lineWidth,
            shade: opts.shade !== false,
            depthBias: opts.depthBias || 0,
            id: opts.id || null,
          }),
        );
      }
      if (opts.caps !== false) {
        const capA = [];
        const capB = [];
        for (let i = 0; i < seg; i++) {
          capA.push(ring(a, r1, i));
          capB.push(ring(b, r2, i));
        }
        added.push(
          scene.addPolygon(capA, {
            fill: opts.capFill || util.shade(fill, 0.8),
            stroke,
            alpha,
            lineWidth: opts.lineWidth == null ? 0.8 : opts.lineWidth,
            shade: false,
            depthBias: opts.depthBias || 0,
            id: opts.id || null,
          }),
        );
        added.push(
          scene.addPolygon(capB, {
            fill: opts.capFill || util.shade(fill, 1.08),
            stroke,
            alpha,
            lineWidth: opts.lineWidth == null ? 0.8 : opts.lineWidth,
            shade: false,
            depthBias: opts.depthBias || 0,
            id: opts.id || null,
          }),
        );
      }
      return added;
    },

    /** 用线段画出 3D 圆（例如轴承滚道）。 */
    addCircle(scene, center, axis, radius, opts = {}) {
      return scene.addCircle(center, axis, radius, opts);
    },

    /** 在 y 高度平面上添加地面网格。 */
    addGrid(scene, opts = {}) {
      const size = opts.size == null ? 2.4 : opts.size;
      const step = opts.step == null ? 0.4 : opts.step;
      const y = opts.y == null ? -1 : opts.y;
      const color = opts.color || "rgba(244,236,217,0.07)";
      let n = 0;
      for (let s = -size; s <= size + 1e-6; s += step) {
        scene.addLine([s, y, -size], [s, y, size], { color, width: 1, alpha: 1 });
        scene.addLine([-size, y, s], [size, y, s], { color, width: 1, alpha: 1 });
        n++;
      }
      return n;
    },
  };

  Lab.Three = Scene3D;
  Lab.g3 = g3;
})();
