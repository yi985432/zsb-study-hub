/*!
 * 轴系零部件拆装 · 交互模型
 * 第七章 §7-1 轴和轴毂连接 / §7-3 滚动轴承组合设计（示意）
 * 用 Lab.Three 画阶梯轴、齿轮、平键、套筒、两端深沟球轴承、闷盖/透盖与座孔示意环。
 * 轴沿 X 轴放置。拆装左侧优先：左端盖 → 左轴承 → 套筒 → 齿轮（向左移出）→ 平键（向上取出）；
 * 右端盖、右轴承最后从右端拆出；装回严格按拆出顺序的逆序。
 */
(function () {
  "use strict";
  const P = Lab.palette;

  const FONT = '600 12px "Segoe UI", "Microsoft YaHei", "PingFang SC", sans-serif';
  const FONT_S = '600 11px "Segoe UI", "Microsoft YaHei", "PingFang SC", sans-serif';

  /* ───────── 轴系几何（世界单位） ───────── */
  const SHAFT_SEGS = [
    [-1.66, -1.22, 0.215],
    [-1.22, -0.90, 0.245],
    [-0.90, -0.22, 0.28],
    [-0.22, 0.24, 0.3],
    [0.24, 0.31, 0.36],
    [0.31, 0.38, 0.3],
    [0.38, 0.68, 0.245],
    [0.68, 1.5, 0.215],
  ];
  // 定位关系（半径）：
  //  左轴伸 0.215 < 左轴颈 0.245 < 套筒座 0.28 < 齿轮座 0.30；
  //  齿轮右侧轴环 0.36 挡齿轮；轴环右侧轴肩 0.30 挡右轴承内圈（内圈外半径 0.32，轴肩应低于内圈厚度）；
  //  左轴承内圈仅抵套筒。轮毂宽 0.48，齿轮座长 0.46，套筒可顶住轮毂。
  const BEARING_L_X = -1.07;
  const BEARING_R_X = 0.53;
  const BEARING_HALF = 0.15;

  // 拆卸阶段（装回为逆序）：左端盖 → 左轴承 → 套筒 → 齿轮（向左）→ 平键（向上）→ 右端盖 → 右轴承
  const PHASES = ["leftCap", "leftBearing", "sleeve", "gear", "key", "rightCap", "rightBearing"];
  const EXPLODE = {
    leftCap: [-0.85, 0, 0],
    leftBearing: [-0.78, 0, 0],
    sleeve: [-0.62, 0, 0],
    gear: [-0.52, 0, 0],
    key: [0, 0.42, 0],
    rightCap: [1.3, 0, 0],
    rightBearing: [1.15, 0, 0],
    shaft: [0, 0, 0],
    housing: [0, 0, 0],
  };
  const PHASE_NAME = {
    leftCap: "左端盖（闷盖）及螺栓",
    leftBearing: "左轴承",
    sleeve: "套筒",
    gear: "齿轮",
    key: "平键",
    rightCap: "右端盖（透盖）",
    rightBearing: "右轴承",
  };

  const PART_LIST = [
    {
      key: "shaft",
      name: "阶梯轴",
      short: "阶梯轴",
      color: "#b7c1c0",
      tag: "转轴",
      role: "支承齿轮和轴承，传递运动与转矩。各轴段直径不同，便于零件装拆、定位和紧固。",
      axial:
        "轴环左端面挡住齿轮，右侧轴肩定位右轴承内圈。左轴承内圈靠套筒定位。两端轴伸较细，为装拆让位。",
      circum: "与齿轮用平键连接；与轴承内圈靠过盈配合。",
      load: "既承受弯矩又传递转矩，是转轴。",
    },
    {
      key: "gear",
      name: "齿轮",
      short: "齿轮",
      color: "#7fa6c6",
      tag: "传动零件",
      role: "与另一齿轮啮合传递运动和动力；轮毂装在轴的齿轮座（轴头）上。",
      axial: "左侧由套筒顶紧，右侧由轴环端面（半径 0.36）限位，双向固定。向右被轴环挡住，装拆时只能向左移出。",
      circum: "通过平键与轴连接，靠键的两侧面挤压传递转矩。",
      load: "本图为直齿圆柱齿轮，忽略摩擦时啮合力分为圆周力和径向力，轴向分力为零。圆周力传递转矩。",
    },
    {
      key: "key",
      name: "平键",
      short: "平键",
      color: "#e6aa4a",
      tag: "周向固定件 · 普通平键（方头 B 型）",
      role: "放在轴与轮毂的键槽内，工作时靠键与键槽侧面的挤压传递转矩。",
      axial: "不能作轴向固定，也不能承受轴向力——普通平键只用于周向固定；齿轮移开后，从键槽中向上取出。",
      circum: "本身就是周向固定件；键的两侧面为工作面，键顶与轮毂键槽底留有间隙。",
      load: "两侧面受挤压，传递转矩。",
    },
    {
      key: "sleeve",
      name: "套筒",
      short: "套筒",
      color: "#66b89e",
      tag: "轴向定位件",
      role: "套在轴上顶住齿轮左端面，使齿轮被夹紧在套筒与轴环之间。",
      axial:
        "右端顶紧齿轮轮毂左端面，左端顶紧左轴承内圈右端面；内孔（半径 0.285）与轴上套筒座（半径 0.28）为间隙配合，可越过轴肩从左端装拆。",
      circum: "不传递转矩（内孔与套筒座为间隙配合），只起轴向定位作用。",
      load: "用于轴向定位，承受装配压紧力。本例直齿轮正常啮合不产生轴向分力。",
    },
    {
      key: "leftBearing",
      name: "左轴承",
      short: "左轴承",
      color: "#9db3d2",
      tag: "滚动轴承 · 深沟球轴承",
      role: "支承轴颈，把滑动摩擦变为滚动摩擦；内圈随轴转动，外圈固定在箱体座孔中。",
      axial:
        "内圈右端由套筒左端定位，轴颈右侧台阶与内圈端面留有轴向间隙。外圈由闷盖止口定位。",
      circum: "内圈与轴颈过盈配合；外圈与箱体座孔配合。",
      load: "以径向载荷为主，也能承受少量双向轴向载荷。",
    },
    {
      key: "rightBearing",
      name: "右轴承",
      short: "右轴承",
      color: "#9db3d2",
      tag: "滚动轴承 · 深沟球轴承",
      role: "支承轴颈，把滑动摩擦变为滚动摩擦；内圈随轴转动，外圈固定在箱体座孔中。",
      axial:
        "内圈左侧（靠箱体内侧）由轴环右侧的轴肩（半径 0.30，低于内圈外半径 0.32）定位；右侧轴伸较细，不设轴肩，便于从右端装拆。外圈由右端盖（透盖）的止口压紧。",
      circum: "内圈与轴颈过盈配合；外圈与箱体座孔配合。",
      load: "以径向载荷为主，也能承受少量双向轴向载荷。",
    },
    {
      key: "leftCap",
      name: "左端盖（闷盖）",
      short: "左端盖",
      color: "#93a5ad",
      tag: "轴承端盖 · 闷盖",
      role: "封闭左端轴承孔并压紧左轴承外圈；闷盖没有通孔，但内侧做成有足够内腔的杯形，罩住左轴端。",
      axial:
        "止口（半径 0.443～0.52）顶住左轴承外圈端面，法兰用 6 个螺栓固定在箱体上；杯形内腔半径 0.26，与半径 0.215 的左轴端留有径向间隙，杯底与轴端之间留有轴向间隙，装配时不接触。",
      circum: "不参与周向固定（与箱体用螺栓连接）。",
      load: "承受轴承外圈传来的轴向力。",
    },
    {
      key: "rightCap",
      name: "右端盖（透盖）",
      short: "右端盖",
      color: "#93a5ad",
      tag: "轴承端盖 · 透盖",
      role: "压紧右轴承外圈，同时开有通孔让轴伸（输出端）伸出；孔内可装密封件。",
      axial:
        "止口顶住右轴承外圈端面，法兰用螺栓固定在箱体上；通孔（半径 0.243）与右轴伸（半径 0.215）之间留有间隙，不接触轴。",
      circum: "不参与周向固定（与箱体用螺栓连接）。",
      load: "承受轴承外圈传来的轴向力。",
    },
  ];
  const PART_BY = Object.create(null);
  PART_LIST.forEach((p) => {
    PART_BY[p.key] = p;
  });

  const OVERVIEW =
    '<div class="shaft-part-empty">' +
    '<strong>点击模型中的零件，或点上方零件按钮</strong>' +
    "<span>查看它的名称、作用、轴向/周向定位方式与受力。再次点击可取消选择。</span>" +
    "</div>" +
    '<div class="shaft-note"><b>轴向定位小注</b>本例中，左轴承内圈靠套筒，右轴承内圈靠轴肩。套筒内孔能越过轴上台阶，齿轮座长度 L＝0.46 小于轮毂宽度 B＝0.48，因此套筒能顶住轮毂。普通平键用于周向固定。图示尺寸只用于说明相对位置，配合公差、键槽和轴承游隙从略。</div>';

  const ORDER = [
    ["右轴承", "从右端装到右轴颈，内圈左端面抵住轴环右侧的轴肩"],
    ["右端盖", "透盖止口压紧右轴承外圈，右轴伸从通孔穿出"],
    ["平键", "把平键放入轴上的键槽，作周向固定"],
    ["齿轮", "从左侧沿轴装入，右端面抵住轴环"],
    ["套筒", "从左侧套入，右端顶紧齿轮左端面，装好后左端与左轴承内圈右端面贴合"],
    ["左轴承", "从左端压到轴颈，内圈右端面抵住套筒，避免先碰到轴肩"],
    ["左端盖", "拧紧 6 个螺栓：闷盖止口压紧左轴承外圈，杯形内腔罩住左轴端并留隙"],
  ];

  function clamp(v, a, b) {
    return Math.max(a, Math.min(b, v));
  }
  function smooth(t) {
    return t * t * (3 - 2 * t);
  }

  /* ───────── 3D 基础构件 ───────── */

  function tag(items, part, alpha) {
    for (let i = 0; i < items.length; i++) {
      items[i].part = part;
      if (alpha != null) {
        items[i].alpha = alpha;
        items[i]._baseAlpha = alpha;
      }
    }
    return items;
  }

  function addCyl(scene, o) {
    const items = Lab.g3.addCylinder(scene, {
      a: o.a,
      b: o.b,
      radius: o.r,
      radius2: o.r2 == null ? o.r : o.r2,
      fill: o.fill,
      capFill: o.capFill || Lab.util.shade(o.fill, 1.08),
      segments: o.seg || 26,
      stroke: o.stroke == null ? "rgba(255,255,255,0.10)" : o.stroke,
      lineWidth: o.lineWidth == null ? 0.7 : o.lineWidth,
      alpha: o.alpha == null ? 1 : o.alpha,
    });
    return tag(items, o.part, o.alpha);
  }

  function addBox(scene, o) {
    const items = Lab.g3.addBox(scene, {
      center: o.center,
      size: o.size,
      fill: o.fill,
      stroke: o.stroke == null ? "rgba(255,255,255,0.12)" : o.stroke,
      lineWidth: o.lineWidth == null ? 0.7 : o.lineWidth,
      alpha: o.alpha == null ? 1 : o.alpha,
    });
    return tag(items, o.part, o.alpha);
  }

  // 任意朝向的长方体：u、v、w 为三个正交单位方向，size 为沿 u、v、w 的边长
  function addOBox(scene, o) {
    const [cx, cy, cz] = o.center;
    const [ux, uy, uz] = o.u;
    const [vx, vy, vz] = o.v;
    const [wx, wy, wz] = o.w;
    const su = o.size[0] / 2;
    const sv = o.size[1] / 2;
    const sw = o.size[2] / 2;
    const pt = (i, j, k) => [
      cx + ux * su * i + vx * sv * j + wx * sw * k,
      cy + uy * su * i + vy * sv * j + wy * sw * k,
      cz + uz * su * i + vz * sv * j + wz * sw * k,
    ];
    const faces = [
      [pt(-1, -1, -1), pt(1, -1, -1), pt(1, 1, -1), pt(-1, 1, -1)],
      [pt(-1, -1, 1), pt(-1, 1, 1), pt(1, 1, 1), pt(1, -1, 1)],
      [pt(-1, -1, -1), pt(-1, -1, 1), pt(1, -1, 1), pt(1, -1, -1)],
      [pt(-1, 1, -1), pt(1, 1, -1), pt(1, 1, 1), pt(-1, 1, 1)],
      [pt(-1, -1, -1), pt(-1, 1, -1), pt(-1, 1, 1), pt(-1, -1, 1)],
      [pt(1, -1, -1), pt(1, -1, 1), pt(1, 1, 1), pt(1, 1, -1)],
    ];
    const items = faces.map((f) =>
      scene.addPolygon(f, {
        fill: o.fill,
        stroke: o.stroke == null ? "rgba(255,255,255,0.12)" : o.stroke,
        lineWidth: o.lineWidth == null ? 0.7 : o.lineWidth,
        alpha: o.alpha == null ? 1 : o.alpha,
      }),
    );
    return tag(items, o.part, o.alpha);
  }

  // 空心圆环（沿 X 轴）：外圆柱面 + 内孔面 + 两端环面
  function addTube(scene, o) {
    const seg = o.seg || 24;
    const rIn = o.rIn;
    const rOut = o.rOut;
    const x0 = o.x0;
    const x1 = o.x1;
    const stroke = o.stroke == null ? "rgba(255,255,255,0.10)" : o.stroke;
    const lw = o.lineWidth == null ? 0.7 : o.lineWidth;
    const items = [];
    const ring = [];
    for (let i = 0; i < seg; i++) {
      const t = (i / seg) * Math.PI * 2;
      ring.push([Math.cos(t), Math.sin(t)]);
    }
    const P3 = (x, r, k) => [x, r * ring[k % seg][0], r * ring[k % seg][1]];
    // 外表面
    for (let i = 0; i < seg; i++) {
      items.push(
        scene.addPolygon([P3(x0, rOut, i), P3(x0, rOut, i + 1), P3(x1, rOut, i + 1), P3(x1, rOut, i)], {
          fill: o.fill,
          stroke,
          lineWidth: lw,
          alpha: o.alpha == null ? 1 : o.alpha,
          shade: true,
        }),
      );
    }
    // 内孔面（略暗）
    for (let i = 0; i < seg; i++) {
      items.push(
        scene.addPolygon([P3(x0, rIn, i), P3(x0, rIn, i + 1), P3(x1, rIn, i + 1), P3(x1, rIn, i)], {
          fill: Lab.util.shade(o.fill, 0.72),
          stroke,
          lineWidth: lw,
          alpha: o.alpha == null ? 1 : o.alpha,
          shade: true,
        }),
      );
    }
    // 两端环面
    const capFill = o.capFill || Lab.util.shade(o.fill, 1.12);
    for (let i = 0; i < seg; i++) {
      items.push(
        scene.addPolygon([P3(x0, rOut, i), P3(x0, rOut, i + 1), P3(x0, rIn, i + 1), P3(x0, rIn, i)], {
          fill: capFill,
          stroke,
          lineWidth: lw,
          alpha: o.alpha == null ? 1 : o.alpha,
          shade: false,
        }),
      );
      items.push(
        scene.addPolygon([P3(x1, rOut, i), P3(x1, rOut, i + 1), P3(x1, rIn, i + 1), P3(x1, rIn, i)], {
          fill: capFill,
          stroke,
          lineWidth: lw,
          alpha: o.alpha == null ? 1 : o.alpha,
          shade: false,
        }),
      );
    }
    return tag(items, o.part, o.alpha);
  }

  function addSphere(scene, o) {
    const lat = o.lat || 5;
    const lon = o.lon || 8;
    const r = o.r;
    const [cx, cy, cz] = o.c;
    const items = [];
    const pt = (yy, rr, a) => [cx + rr * Math.cos(a), cy + yy, cz + rr * Math.sin(a)];
    for (let i = 0; i < lat; i++) {
      const t0 = -Math.PI / 2 + (Math.PI * i) / lat;
      const t1 = -Math.PI / 2 + (Math.PI * (i + 1)) / lat;
      const y0 = Math.sin(t0) * r;
      const q0 = Math.cos(t0) * r;
      const y1 = Math.sin(t1) * r;
      const q1 = Math.cos(t1) * r;
      for (let j = 0; j < lon; j++) {
        const a0 = (Math.PI * 2 * j) / lon;
        const a1 = (Math.PI * 2 * (j + 1)) / lon;
        let pts;
        if (i === 0) pts = [pt(y0, 0, a0), pt(y1, q1, a1), pt(y1, q1, a0)];
        else if (i === lat - 1) pts = [pt(y0, q0, a0), pt(y0, q0, a1), pt(y1, 0, a1)];
        else pts = [pt(y0, q0, a0), pt(y0, q0, a1), pt(y1, q1, a1), pt(y1, q1, a0)];
        items.push(
          scene.addPolygon(pts, {
            fill: o.fill,
            stroke: o.stroke == null ? "rgba(60,40,10,0.22)" : o.stroke,
            lineWidth: o.lineWidth == null ? 0.5 : o.lineWidth,
            alpha: o.alpha == null ? 1 : o.alpha,
            shade: true,
          }),
        );
      }
    }
    return tag(items, o.part, o.alpha);
  }

  /* ───────── 注册模型 ───────── */

  Lab.register({
    id: "shaft-assembly",
    chapter: 7,
    priority: 16,
    title: "轴系零部件拆装",
    subtitle: "拖动爆炸滑杆或分步拆装：先拆左端盖、左轴承、套筒，让齿轮从左侧移出；再取平键、右端盖与右轴承。点击零件，看它靠什么实现轴向与周向定位。",
    type: "3D 模型",
    stars: 5,
    page: "教材第 211–224、238–241 页",
    tags: ["阶梯轴", "平键", "套筒", "滚动轴承", "端盖", "轴向固定"],
    render(mount, L) {
      const util = L.util;
      let explode = 1;
      let selected = null;
      let labelsOn = true;

      const workbench = document.createElement("div");
      workbench.className = "workbench wb-shaft";
      workbench.innerHTML = [
        '<section class="stage-panel">',
        '  <div class="stage-topbar">',
        '    <div class="stage-heading">',
        '      <div class="stage-title">轴系爆炸视图</div>',
        '      <div class="stage-subtitle">拖动旋转 · 滚轮缩放 · 点击零件查看说明</div>',
        "    </div>",
        '    <div class="stage-tools" data-tools></div>',
        "  </div>",
        '  <div class="canvas-wrap is-tall" data-stage>',
        '    <span class="stage-tag"><i></i>3D 拆装</span>',
        '    <span class="stage-hint">拖动旋转 · 滚轮缩放 · 双击复位</span>',
        "  </div>",
        '  <div class="stage-caption"><strong>读图：</strong>爆炸图分步移开零件，轴向距离已压缩。拆出顺序：左端盖（闷盖，先拧下 6 个螺栓）→ 左轴承 → 套筒 → 齿轮向左移出 → 平键向上取出 → 右端盖（透盖）→ 右轴承；装回严格按逆序。齿轮向右会被轴环挡住，所以只能向左移出；淡色圆环是箱体座孔示意。</div>',
        "</section>",
        '<aside class="control-panel">',
        '  <div class="panel-heading"><strong>控制台</strong><span>LIVE</span></div>',
        '  <div class="control-scroll">',
        '    <section class="control-section">',
        '      <h4 class="control-heading">拆装控制</h4>',
        '      <div data-explode></div>',
        '      <div class="shaft-step-btns">',
        '        <div data-prev></div>',
        '        <div data-next></div>',
        "      </div>",
        '      <div class="shaft-next" data-next-step aria-live="polite"></div>',
        '      <div class="readout-grid shaft-readouts" data-readouts></div>',
        "    </section>",
        '    <section class="control-section">',
        '      <h4 class="control-heading">零件（点击高亮）</h4>',
        '      <div class="shaft-parts" role="group" aria-label="轴系零件" data-parts></div>',
        "    </section>",
        '    <section class="control-section">',
        '      <h4 class="control-heading">零件说明</h4>',
        '      <div class="shaft-part" data-part></div>',
        "    </section>",
        '    <section class="control-section">',
        '      <h4 class="control-heading">装回顺序（拆出的逆序）</h4>',
        '      <ol class="shaft-order" data-order></ol>',
        '      <div class="callout is-teal shaft-callout"><strong>易错：</strong>端盖止口压紧的是轴承<em>外圈</em>，不是内圈或滚动体；平键只作周向固定，不能承受轴向力；闷盖的杯形内腔罩住左轴端，不能碰轴。</div>',
        "    </section>",
        "  </div>",
        "</aside>",
      ].join("\n");
      mount.appendChild(workbench);

      const toolsEl = workbench.querySelector("[data-tools]");
      const stageEl = workbench.querySelector("[data-stage]");
      const explodeHost = workbench.querySelector("[data-explode]");
      const prevHost = workbench.querySelector("[data-prev]");
      const nextHost = workbench.querySelector("[data-next]");
      const nextHintEl = workbench.querySelector("[data-next-step]");
      const readoutHost = workbench.querySelector("[data-readouts]");
      const partsHost = workbench.querySelector("[data-parts]");
      const partCard = workbench.querySelector("[data-part]");
      const orderEl = workbench.querySelector("[data-order]");

      const c = L.mountCanvas(stageEl, { label: "轴系零部件拆装三维模型" });
      let baseZoom = c.w < 560 ? 0.77 : 1;
      const scene = new L.Three(c, { yaw: -0.62, pitch: 0.33, zoom: baseZoom, scale: 1 });

      /* ───── 控制台 ───── */
      const explodeSlider = L.ui.slider(explodeHost, {
        label: "爆炸程度（合拢 ↔ 全部拆开）",
        min: 0,
        max: 100,
        step: 1,
        value: Math.round(explode * 100),
        unit: "%",
        decimals: 0,
        onInput(v) {
          explode = v / 100;
          rebuild();
        },
      });
      const prevBtn = L.ui.button(prevHost, {
        label: "装回一步",
        className: "btn--ghost btn--sm shaft-step-btn",
        onClick() {
          const k = Math.round(explode * PHASES.length);
          const target = clamp(Math.ceil(explode * PHASES.length - 0.001) - 1, 0, PHASES.length) / PHASES.length;
          explode = Math.min(target, k / PHASES.length);
          if (explode < 0) explode = 0;
          explodeSlider.set(explode * 100);
          rebuild();
        },
      });
      const nextBtn = L.ui.button(nextHost, {
        label: "拆下一步",
        className: "btn--primary btn--sm shaft-step-btn",
        onClick() {
          const target = clamp(Math.floor(explode * PHASES.length + 0.001) + 1, 0, PHASES.length) / PHASES.length;
          explode = target;
          explodeSlider.set(explode * 100);
          rebuild();
        },
      });

      const rExplode = L.ui.readout(readoutHost, { label: "爆炸程度", unit: "%" });
      const rStage = L.ui.readout(readoutHost, { label: "已拆出阶段", unit: "/ " + PHASES.length });
      const rPart = L.ui.readout(readoutHost, { label: "当前零件" });

      const labelsToggle = L.ui.toggle(toolsEl, {
        value: true,
        label: "显示标注",
        onChange(on) {
          labelsOn = on;
          rebuild();
        },
      });
      L.ui.button(toolsEl, {
        label: "重置视角",
        className: "btn--ghost btn--sm",
        title: "恢复默认观察角度与缩放（也可双击画布）",
        onClick() {
          scene.resetView();
        },
      });

      // 零件按钮
      const partBtns = {};
      PART_LIST.forEach((p) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "shaft-part-btn";
        b.dataset.key = p.key;
        b.innerHTML = '<i style="background:' + p.color + '"></i><span>' + util.esc(p.name) + "</span>";
        b.addEventListener("click", () => {
          selectPart(selected === p.key ? null : p.key);
        });
        partBtns[p.key] = b;
        partsHost.appendChild(b);
      });

      // 装配顺序
      ORDER.forEach((step, i) => {
        const li = document.createElement("li");
        li.innerHTML =
          '<span class="shaft-order-no">' + (i + 1) + '</span><span class="shaft-order-key">' + util.esc(step[0]) + '</span><span class="shaft-order-text">' + util.esc(step[1]) + "</span>";
        orderEl.appendChild(li);
      });

      /* ───── 几何构建 ───── */
      function progressOf(key) {
        const idx = PHASES.indexOf(key);
        if (idx < 0) return 0;
        return clamp(explode * PHASES.length - idx, 0, 1);
      }
      function shiftOf(key) {
        const idx = PHASES.indexOf(key);
        const v = EXPLODE[key];
        if (idx < 0 || !v) return [0, 0, 0];
        const t = smooth(clamp(explode * PHASES.length - idx, 0, 1));
        return [v[0] * t, v[1] * t, v[2] * t];
      }

      function addBearing(cx, partKey) {
        const half = BEARING_HALF;
        // 内圈
        addTube(scene, {
          x0: cx - half,
          x1: cx + half,
          rIn: 0.245,
          rOut: 0.32,
          fill: "#cfd8e6",
          capFill: "#e8edf5",
          part: partKey,
          seg: 28,
        });
        // 外圈
        addTube(scene, {
          x0: cx - half,
          x1: cx + half,
          rIn: 0.43,
          rOut: 0.52,
          fill: "#8ea4c3",
          capFill: "#aabdd8",
          part: partKey,
          seg: 28,
        });
        // 滚动体（球）
        const nBall = 10;
        for (let k = 0; k < nBall; k++) {
          const th = (Math.PI * 2 * k) / nBall + 0.2;
          addSphere(scene, {
            c: [cx, 0.375 * Math.cos(th), 0.375 * Math.sin(th)],
            r: 0.062,
            fill: "#f0b45c",
            part: partKey,
            lat: 5,
            lon: 8,
          });
        }
        // 保持架：两片薄环 + 间隔桥
        [-0.082, 0.082].forEach((dx) => {
          addTube(scene, {
            x0: cx + dx - 0.016,
            x1: cx + dx + 0.016,
            rIn: 0.35,
            rOut: 0.388,
            fill: "#c59a55",
            capFill: "#dcb672",
            part: partKey,
            seg: 24,
          });
        });
        for (let k = 0; k < nBall; k++) {
          const th = (Math.PI * 2 * (k + 0.5)) / nBall + 0.2;
          addOBox(scene, {
            center: [cx, 0.369 * Math.cos(th), 0.369 * Math.sin(th)],
            u: [0, Math.cos(th), Math.sin(th)],
            v: [0, -Math.sin(th), Math.cos(th)],
            w: [1, 0, 0],
            size: [0.032, 0.036, 0.13],
            fill: "#c59a55",
            part: partKey,
          });
        }
      }

      function buildGeometry() {
        scene.clear();

        // 轴线
        const axisItem = scene.addLine([-2.95, 0, 0], [2.35, 0, 0], {
          color: "rgba(244,236,217,0.24)",
          width: 1,
          dash: [5, 6],
          depthBias: 4,
        });
        axisItem.part = "line";

        // 箱体座孔（示意，始终不动）
        [ [ -1.28, -0.86 ], [ 0.34, 0.72 ] ].forEach((seg) => {
          addTube(scene, {
            x0: seg[0],
            x1: seg[1],
            rIn: 0.523,
            rOut: 0.61,
            fill: "#5f7b82",
            capFill: "#6b8890",
            part: "housing",
            alpha: 0.25,
            seg: 24,
          });
        });

        // 阶梯轴
        SHAFT_SEGS.forEach((s) => {
          addCyl(scene, {
            a: [s[0], 0, 0],
            b: [s[1], 0, 0],
            r: s[2],
            fill: "#aeb9b8",
            capFill: "#c3cdcb",
            part: "shaft",
            seg: 26,
          });
        });

        // 套筒
        const sl = shiftOf("sleeve");
        addTube(scene, {
          x0: -0.92 + sl[0],
          x1: -0.24 + sl[0],
          rIn: 0.285,
          rOut: 0.316,
          fill: "#66b89e",
          capFill: "#9adcc5",
          part: "sleeve",
          seg: 28,
        });

        // 齿轮
        const gx = shiftOf("gear")[0];
        addTube(scene, {
          x0: -0.19 + gx,
          x1: 0.19 + gx,
          rIn: 0.4, rOut: 0.55,
          fill: "#7ea7c8",
          capFill: "#98bacf",
          part: "gear",
          seg: 40,
        });
        addTube(scene, {
          x0: -0.24 + gx,
          x1: 0.24 + gx,
          rIn: 0.3, rOut: 0.4,
          fill: "#93b4cf",
          capFill: "#a9c5da",
          part: "gear",
          seg: 36,
        });
        const nTeeth = 20;
        for (let k = 0; k < nTeeth; k++) {
          const th = (Math.PI * 2 * k) / nTeeth;
          addOBox(scene, {
            center: [gx, 0.615 * Math.cos(th), 0.615 * Math.sin(th)],
            u: [0, Math.cos(th), Math.sin(th)],
            v: [0, -Math.sin(th), Math.cos(th)],
            w: [1, 0, 0],
            size: [0.135, 0.14, 0.38],
            fill: "#84aecb",
            part: "gear",
          });
        }

        // 平键：齿轮移出后，再沿 +Y 从键槽中向上取出
        const kv = shiftOf("key");
        addBox(scene, {
          center: [kv[0], 0.318 + kv[1], kv[2]],
          size: [0.36, 0.095, 0.13],
          fill: "#e6aa4a",
          stroke: "rgba(60, 36, 8, 0.4)",
          part: "key",
        });

        // 两端轴承
        const lb = shiftOf("leftBearing");
        const rb = shiftOf("rightBearing");
        addBearing(BEARING_L_X + lb[0], "leftBearing");
        addBearing(BEARING_R_X + rb[0], "rightBearing");

        // 左端盖（闷盖）：杯形带内腔，法兰/杯壁/杯底围成 r=0.26 的内腔，
        // 装配时罩住伸至 x=-1.66、半径 0.215 的左轴端；杯底内表面在 x=-1.78，轴向留 0.12 间隙。
        const lc = shiftOf("leftCap");
        const lcx = lc[0];
        addTube(scene, {
          x0: -1.36 + lcx,
          x1: -1.28 + lcx,
          rIn: 0.26,
          rOut: 0.62,
          fill: "#8d9fa7",
          capFill: "#a9b8be",
          part: "leftCap",
          seg: 40,
        });
        addTube(scene, {
          x0: -1.78 + lcx,
          x1: -1.36 + lcx,
          rIn: 0.26,
          rOut: 0.34,
          fill: "#8d9fa7",
          capFill: "#a9b8be",
          part: "leftCap",
          seg: 36,
        });
        addCyl(scene, {
          a: [-1.86 + lcx, 0, 0],
          b: [-1.78 + lcx, 0, 0],
          r: 0.34,
          fill: "#9babb2",
          capFill: "#aebbc0",
          part: "leftCap",
          seg: 36,
        });
        addTube(scene, {
          x0: -1.28 + lcx,
          x1: -1.22 + lcx,
          rIn: 0.443,
          rOut: 0.52,
          fill: "#a7b5bc",
          capFill: "#bcc7cc",
          part: "leftCap",
          seg: 32,
        });
        for (let k = 0; k < 6; k++) {
          const th = (Math.PI * 2 * k) / 6 + Math.PI / 6;
          addCyl(scene, {
            a: [-1.398 + lcx, 0.565 * Math.cos(th), 0.565 * Math.sin(th)],
            b: [-1.36 + lcx, 0.565 * Math.cos(th), 0.565 * Math.sin(th)],
            r: 0.036,
            fill: "#d9dfe1",
            capFill: "#e8ecee",
            part: "leftCap",
            seg: 8,
          });
        }

        // 右端盖（透盖）
        const rc = shiftOf("rightCap");
        const rcx = rc[0];
        addTube(scene, {
          x0: 0.72 + rcx,
          x1: 0.8 + rcx,
          rIn: 0.243,
          rOut: 0.62,
          fill: "#8d9fa7",
          capFill: "#a9b8be",
          part: "rightCap",
          seg: 40,
        });
        addTube(scene, {
          x0: 0.68 + rcx,
          x1: 0.72 + rcx,
          rIn: 0.443,
          rOut: 0.52,
          fill: "#a7b5bc",
          capFill: "#bcc7cc",
          part: "rightCap",
          seg: 32,
        });
        for (let k = 0; k < 6; k++) {
          const th = (Math.PI * 2 * k) / 6 + Math.PI / 6;
          addCyl(scene, {
            a: [0.8 + rcx, 0.565 * Math.cos(th), 0.565 * Math.sin(th)],
            b: [0.838 + rcx, 0.565 * Math.cos(th), 0.565 * Math.sin(th)],
            r: 0.036,
            fill: "#d9dfe1",
            capFill: "#e8ecee",
            part: "rightCap",
            seg: 8,
          });
        }

        // 标注
        if (labelsOn) {
          const compact = c.w < 560;
          const choices = [];
          PART_LIST.forEach((p) => {
            const isStatic = p.key === "shaft";
            const extracted = progressOf(p.key) >= 0.999;
            let show = selected === p.key || (explode >= 0.4 && (extracted || isStatic));
            // 窄屏上文字尺寸不变，隐藏两端端盖的常驻标注以免拥挤（仍可用零件按钮查看）
            if (compact && (p.key === "leftCap" || p.key === "rightCap") && selected !== p.key) show = false;
            if (show) choices.push(p);
          });
          const LABEL_POS = {
            shaft: [-0.55, -0.8, 0],
            gear: [0, 0.86, 0],
            key: [0.26, 0.62, 0],
            sleeve: [-0.58, 0.5, 0],
            leftBearing: [BEARING_L_X, 0.68, 0],
            rightBearing: [BEARING_R_X, 0.68, 0],
            leftCap: [-1.48, 0.78, 0],
            rightCap: [0.8, 0.78, 0],
          };
          if (compact) LABEL_POS.gear = [0, 1.05, 0];
          choices.forEach((p) => {
            const base = LABEL_POS[p.key];
            const sh = shiftOf(p.key);
            const item = scene.addLabel([base[0] + sh[0], base[1] + sh[1], base[2] + sh[2]], p.short, {
              color: "#f4ecd9",
              bg: "rgba(8, 20, 16, 0.86)",
              border: "rgba(244, 236, 217, 0.14)",
              font: compact ? FONT_S : FONT,
              padX: 7,
              padY: 3,
              depthBias: -14,
            });
            item.part = p.key;
            item._baseAlpha = 1;
            item._label = true;
          });
        }
      }

      /* ───── 高亮 / 渲染 ───── */
      function applyEmphasis() {
        const sel = selected;
        for (let i = 0; i < scene.items.length; i++) {
          const it = scene.items[i];
          if (!it.part || it.part === "line") continue;
          if (it.part === "housing") {
            it.alpha = sel ? 0.14 : 0.25;
            continue;
          }
          if (it.type === "label") {
            it.alpha = sel ? (it.part === sel ? 1 : 0.2) : it._baseAlpha == null ? 1 : it._baseAlpha;
            continue;
          }
          if (!sel) {
            it.glow = null;
            it.alpha = it._baseAlpha == null ? 1 : it._baseAlpha;
          } else if (it.part === sel) {
            it.alpha = 1;
            if (it.type === "poly") it.glow = "rgba(255, 176, 102, 0.9)";
          } else {
            it.glow = null;
            it.alpha = 0.3;
          }
        }
      }

      function rebuild() {
        buildGeometry();
        applyEmphasis();
        scene.render();
        updateReadouts();
        updatePartButtons();
      }

      /* ───── 读数与说明 ───── */
      function updateReadouts() {
        rExplode.set(String(Math.round(explode * 100)), "accent");
        const done = Math.round(explode * PHASES.length);
        rStage.set(String(done), "blue");
        rPart.set(selected ? PART_BY[selected].name : "未选择");
        explodeSlider.set(explode * 100);
        prevBtn.disabled = explode <= 0.0001;
        nextBtn.disabled = explode >= 0.9999;
        const last = PHASES[PHASES.length - 1];
        if (done <= 0) {
          nextHintEl.textContent = "下一拆出：" + PHASE_NAME[PHASES[0]] + "；下一装回：无。";
          prevBtn.title = "已完全合拢";
          nextBtn.title = "拆下一步：拆出" + PHASE_NAME[PHASES[0]];
        } else if (done >= PHASES.length) {
          nextHintEl.textContent = "下一拆出：无；下一装回：" + PHASE_NAME[last] + "。";
          prevBtn.title = "装回一步：装回" + PHASE_NAME[last];
          nextBtn.title = "已全部拆开";
        } else {
          nextHintEl.textContent = "下一拆出：" + PHASE_NAME[PHASES[done]] + "；下一装回：" + PHASE_NAME[PHASES[done - 1]] + "。";
          prevBtn.title = "装回一步：装回" + PHASE_NAME[PHASES[done - 1]];
          nextBtn.title = "拆下一步：拆出" + PHASE_NAME[PHASES[done]];
        }
      }

      function updatePartButtons() {
        PART_LIST.forEach((p) => {
          const b = partBtns[p.key];
          const on = p.key === selected;
          b.classList.toggle("is-active", on);
          b.setAttribute("aria-pressed", String(on));
        });
      }

      function pctOf(key) {
        return Math.round(progressOf(key) * 100);
      }

      function updatePartCard() {
        if (!selected) {
          partCard.innerHTML = OVERVIEW;
          return;
        }
        const p = PART_BY[selected];
        partCard.innerHTML =
          '<div class="shaft-part-head"><i style="background:' +
          p.color +
          '"></i><strong>' +
          util.esc(p.name) +
          '</strong><span class="shaft-part-tag">' +
          util.esc(p.tag) +
          "</span></div>" +
          '<div class="shaft-part-progress">已拆出 ' +
          (PHASES.indexOf(selected) >= 0 ? pctOf(selected) + "%" : "—（留在轴上）") +
          "</div>" +
          '<dl class="shaft-part-rows">' +
          "<dt>作用</dt><dd>" +
          util.esc(p.role) +
          "</dd>" +
          "<dt>轴向定位</dt><dd>" +
          util.esc(p.axial) +
          "</dd>" +
          "<dt>周向固定</dt><dd>" +
          util.esc(p.circum) +
          "</dd>" +
          "<dt>受力</dt><dd>" +
          util.esc(p.load) +
          "</dd>" +
          "</dl>";
      }

      function selectPart(key) {
        selected = key && PART_BY[key] ? key : null;
        rebuild();
        updatePartCard();
      }

      /* ───── 画布拾取 ───── */
      function pickPart(x, y) {
        let best = null;
        let bestD = Infinity;
        const parts = new Set(PART_LIST.map((p) => p.key));
        for (let i = 0; i < scene.items.length; i++) {
          const it = scene.items[i];
          if (!it.part || !parts.has(it.part)) continue;
          let pts = null;
          if (it.type === "poly" || it.type === "path") pts = it.points;
          else if (it.type === "line") pts = [it.a, it.b];
          if (!pts || !pts.length) continue;
          // 质心 + 若干顶点作为命中样本
          let sx = 0;
          let sy = 0;
          let sz = 0;
          const n = Math.min(pts.length, 16);
          for (let k = 0; k < n; k++) {
            sx += pts[k][0];
            sy += pts[k][1];
            sz += pts[k][2];
          }
          const samples = [[sx / n, sy / n, sz / n]];
          const step = Math.max(1, Math.ceil(pts.length / 4));
          for (let k = 0; k < pts.length; k += step) samples.push(pts[k]);
          for (let k = 0; k < samples.length; k++) {
            const pr = scene.project(samples[k]);
            const d = Math.hypot(pr.x - x, pr.y - y);
            if (d < bestD) {
              bestD = d;
              best = it.part;
            }
          }
        }
        return bestD <= 30 ? best : null;
      }

      function onCanvasClick(e) {
        if (scene._moved) return;
        if (e.detail > 1) return;
        const pos = c.getPos(e);
        const hit = pickPart(pos.x, pos.y);
        if (hit) selectPart(hit === selected ? null : hit);
        else if (selected) selectPart(null);
      }
      c.canvas.addEventListener("click", onCanvasClick);

      // 窄屏 ↔ 宽屏切换时重建标注并恢复合适缩放
      let lastCompact = c.w < 560;
      c.onResize = function () {
        const compact = c.w < 560;
        if (compact !== lastCompact) {
          lastCompact = compact;
          baseZoom = compact ? 0.77 : 1;
          scene.zoom = baseZoom;
          scene._initial.zoom = baseZoom;
          rebuild();
        } else {
          scene.render();
        }
      };

      /* ───── 初始化 ───── */
      updatePartCard();
      rebuild();
      // 初次布局（等一帧 resize 完成后再画一次，保证尺寸正确）
      let initialRaf = 0;
      initialRaf = requestAnimationFrame(() => {
        if (!scene || !scene.h) return;
        applyEmphasis();
        scene.render();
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
