/*!
 * 滚动轴承结构与承载方向 · 交互模型
 * 第七章 §7-3 滚动轴承：内圈、外圈、滚动体、保持架；类型与承载方向；公称接触角。
 * 用 Lab.Three 画 3D 爆炸视图 + 承载箭头 + 接触角示意，并带隐藏标注自测。
 */
(function () {
  "use strict";
  const P = Lab.palette;
  const FONT = '600 12px "Segoe UI", "Microsoft YaHei", "PingFang SC", sans-serif';
  const FONT_S = '600 11px "Segoe UI", "Microsoft YaHei", "PingFang SC", sans-serif';

  const C_IN = "#cfd8e6";
  const C_IN_CAP = "#e8edf5";
  const C_OUT = "#8ea4c3";
  const C_OUT_CAP = "#aabdd8";
  const C_ROLL = "#f0b45c";
  const C_CAGE = "#c59a55";
  const C_CAGE_CAP = "#dcb672";
  const C_ANGLE = "#7de8c6";
  const C_ANGLE_HI = "#ffe27a";

  const TYPES = [
    {
      key: "deep",
      name: "深沟球轴承",
      short: "深沟球",
      code: "6 类",
      alpha: 0,
      alphaText: "0°",
      roller: "ball",
      n: 10,
      loadShort: "径向为主 + 少量双向轴向",
      radial: true,
      axialType: "smallBoth",
      table: ["深沟球", "主要", "少量双向", "0°"],
      rollingText: "钢球 × 10",
      detail:
        "摩擦阻力小、极限转速高、结构简单、价格较低，应用最广；承受冲击载荷的能力较差。主要承受径向载荷，也可同时承受少量的双向轴向载荷。",
    },
    {
      key: "angular",
      name: "角接触球轴承",
      short: "角接触",
      code: "7 类",
      alpha: 25,
      alphaText: "25°（AC）",
      roller: "ball",
      n: 10,
      loadShort: "径向 + 单向轴向（联合）",
      radial: true,
      axialType: "one",
      table: ["角接触球", "可", "单向", "15°~40°"],
      rollingText: "钢球 × 10",
      detail:
        "能同时承受径向载荷与单向轴向载荷，公称接触角有 15°、25°、40° 三种，α 越大轴向承载能力越大。单个轴承只能承受一个方向的轴向载荷，通常成对使用、对称安装；极限转速较高。",
    },
    {
      key: "taper",
      name: "圆锥滚子轴承",
      short: "圆锥滚子",
      code: "3 类",
      alpha: 15,
      alphaText: "≈15°（示意）",
      roller: "taper",
      n: 12,
      loadShort: "较大的径向 + 单向轴向",
      radial: true,
      axialType: "one",
      table: ["圆锥滚子", "较大", "单向", "示意 15°"],
      rollingText: "圆锥滚子 × 12",
      detail:
        "线接触，能承受较大的径向载荷和单向轴向载荷，极限转速较低。内、外圈可分离，游隙可在安装时调整，通常成对使用、对称安装；适用于转速不太高、轴刚性较好的场合。",
    },
    {
      key: "cylindrical",
      name: "圆柱滚子轴承（本图 N 型）",
      short: "圆柱滚子",
      code: "N 类",
      alpha: 0,
      alphaText: "0°",
      roller: "roller",
      n: 12,
      loadShort: "仅径向（本图 N 型）",
      radial: true,
      axialType: "none",
      table: ["N 型圆柱滚子", "可（大）", "不可", "0°"],
      rollingText: "圆柱滚子 × 12",
      detail:
        "线接触，径向承载能力大、抗冲击，极限转速较高。本图所示 N 型圆柱滚子轴承的外圈无挡边，只能承受径向载荷，不能承受轴向载荷；不能据此推广到所有圆柱滚子轴承——如 NJ、NUP 型等其他挡边结构可承受一定轴向载荷。对轴的刚度和座孔对中要求较高。",
    },
    {
      key: "thrust",
      name: "单向推力球轴承",
      short: "推力球",
      code: "5 类",
      alpha: 90,
      alphaText: "90°",
      alphaNote: "轴向接触",
      roller: "ball",
      n: 10,
      loadShort: "仅单向轴向",
      radial: false,
      axialType: "one",
      table: ["单向推力球轴承", "不可", "单向", "90°"],
      rollingText: "钢球 × 10",
      detail:
        "本图所示为单向推力球轴承，属轴向接触推力轴承（α = 90°）：只能承受单向轴向载荷，不能承受径向载荷，极限转速较低；没有径向限位能力，不能单独组成支承，一般要与向心轴承组合使用。图中与轴配合的圈是轴圈（紧圈），与座孔配合的圈是座圈（松圈）。推力轴承的公称接触角范围为 45°<α≤90°：其中轴向接触轴承 α = 90°，角接触推力轴承 45°<α<90°。",
    },
  ];
  const TYPE_BY = Object.create(null);
  TYPES.forEach((t) => {
    TYPE_BY[t.key] = t;
  });

  const QUIZ_ITEMS = [
    {
      key: "inner",
      label: "内圈",
      detail: "内圈与轴颈配合并随轴转动；推力球轴承中与轴配合的圈称为轴圈（紧圈）。",
    },
    {
      key: "outer",
      label: "外圈",
      detail: "外圈装在箱体座孔中，通常不转动；推力球轴承中与座孔配合的圈称为座圈（松圈）。",
    },
    {
      key: "rolling",
      label: "滚动体",
      detail: "滚动体是滚动轴承的核心零件：钢球或滚子，在内、外圈滚道间滚动，把滑动摩擦变为滚动摩擦。",
    },
    {
      key: "cage",
      label: "保持架",
      detail: "保持架把相邻滚动体隔开，减少滚动体之间的摩擦和磨损。",
    },
    {
      key: "angle",
      label: "接触角 α",
      detail:
        "滚动体与套圈接触处的公法线与轴承径向平面的夹角，称为公称接触角。α 越大，承受轴向载荷的能力越大。推力轴承的公称接触角范围为 45°<α≤90°：其中轴向接触轴承 α = 90°，角接触推力轴承 45°<α<90°；本图的单向推力球轴承属轴向接触，α = 90°。",
    },
    {
      key: "load",
      label: "承载方向箭头",
      detail: "实线箭头表示当前所选类型能够承受的载荷方向；红色虚线并打叉表示该类型不能承受该方向的载荷。例如本图 N 型圆柱滚子轴承只能承受径向载荷，单向推力球轴承只能承受单向轴向载荷。",
    },
  ];

  function clamp(v, a, b) {
    return Math.max(a, Math.min(b, v));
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

  function addTube(scene, o, part, alpha) {
    const seg = o.seg || 30;
    const rIn = o.rIn;
    const rOut = o.rOut;
    const x0 = o.x0;
    const x1 = o.x1;
    const stroke = o.stroke == null ? "rgba(12, 24, 32, 0.28)" : o.stroke;
    const lw = o.lineWidth == null ? 0.6 : o.lineWidth;
    const items = [];
    const ring = [];
    for (let i = 0; i < seg; i++) {
      const t = (i / seg) * Math.PI * 2;
      ring.push([Math.cos(t), Math.sin(t)]);
    }
    const P3 = (x, r, k) => [x, r * ring[k % seg][0], r * ring[k % seg][1]];
    for (let i = 0; i < seg; i++) {
      items.push(
        scene.addPolygon([P3(x0, rOut, i), P3(x0, rOut, i + 1), P3(x1, rOut, i + 1), P3(x1, rOut, i)], {
          fill: o.fill,
          stroke,
          lineWidth: lw,
          alpha: alpha == null ? 1 : alpha,
          shade: true,
        }),
      );
    }
    for (let i = 0; i < seg; i++) {
      items.push(
        scene.addPolygon([P3(x0, rIn, i), P3(x0, rIn, i + 1), P3(x1, rIn, i + 1), P3(x1, rIn, i)], {
          fill: Lab.util.shade(o.fill, 0.72),
          stroke,
          lineWidth: lw,
          alpha: alpha == null ? 1 : alpha,
          shade: true,
        }),
      );
    }
    const capFill = o.capFill || Lab.util.shade(o.fill, 1.14);
    for (let i = 0; i < seg; i++) {
      items.push(
        scene.addPolygon([P3(x0, rOut, i), P3(x0, rOut, i + 1), P3(x0, rIn, i + 1), P3(x0, rIn, i)], {
          fill: capFill,
          stroke,
          lineWidth: lw,
          alpha: alpha == null ? 1 : alpha,
          shade: false,
        }),
      );
      items.push(
        scene.addPolygon([P3(x1, rOut, i), P3(x1, rOut, i + 1), P3(x1, rIn, i + 1), P3(x1, rIn, i)], {
          fill: capFill,
          stroke,
          lineWidth: lw,
          alpha: alpha == null ? 1 : alpha,
          shade: false,
        }),
      );
    }
    return tag(items, part, alpha);
  }

  function addSphere(scene, o, part, alpha) {
    const lat = o.lat || 6;
    const lon = o.lon || 9;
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
            stroke: "rgba(60, 40, 10, 0.22)",
            lineWidth: 0.45,
            alpha: alpha == null ? 1 : alpha,
            shade: true,
          }),
        );
      }
    }
    return tag(items, part, alpha);
  }

  // 任意朝向长方体（保持架间隔桥）
  function addOBox(scene, o, part, alpha) {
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
        stroke: o.stroke == null ? "rgba(50, 32, 8, 0.3)" : o.stroke,
        lineWidth: 0.55,
        alpha: alpha == null ? 1 : alpha,
        shade: true,
      }),
    );
    return tag(items, part, alpha);
  }

  function addCyl(scene, o, part, alpha) {
    const items = Lab.g3.addCylinder(scene, {
      a: o.a,
      b: o.b,
      radius: o.r,
      radius2: o.r2 == null ? o.r : o.r2,
      fill: o.fill,
      capFill: o.capFill || Lab.util.shade(o.fill, 1.1),
      segments: o.seg || 14,
      stroke: "rgba(60, 40, 10, 0.28)",
      lineWidth: 0.5,
      alpha: alpha == null ? 1 : alpha,
    });
    return tag(items, part, alpha);
  }

  /* ───────── 注册模型 ───────── */

  Lab.register({
    id: "rolling-bearing",
    chapter: 7,
    priority: 17,
    title: "滚动轴承结构与承载方向",
    subtitle: "把内圈、外圈、滚动体与保持架沿轴线炸开；切换五种常用轴承，看公称接触角 α 和承载箭头怎样随类型改变。",
    type: "3D 模型",
    stars: 5,
    page: "教材第 227–234 页",
    tags: ["内圈/外圈", "滚动体", "保持架", "接触角", "承载方向", "隐藏标注自测"],
    render(mount, L) {
      const util = L.util;
      let typeKey = "deep";
      let type = TYPE_BY[typeKey];
      let explode = 0.7;
      let labelsOn = true;
      let quizItem = null;
      let quiz = null;

      const workbench = document.createElement("div");
      workbench.className = "workbench wb-bearing";
      workbench.innerHTML = [
        '<section class="stage-panel">',
        '  <div class="stage-topbar">',
        '    <div class="stage-heading">',
        '      <div class="stage-title">滚动轴承爆炸视图</div>',
        '      <div class="stage-subtitle">拖动旋转 · 滚轮缩放 · 切换类型看承载方向</div>',
        "    </div>",
        '    <div class="stage-tools" data-tools></div>',
        "  </div>",
        '  <div class="canvas-wrap is-tall" data-stage>',
        '    <span class="stage-tag is-cyan"><i></i>3D 爆炸视图</span>',
        '    <span class="stage-hint">拖动旋转 · 滚轮缩放 · 双击复位</span>',
        "  </div>",
        '  <div class="stage-caption"><strong>读图：</strong>琥珀色实线箭头 = 可承受的载荷方向；红色虚线打叉 = 不能承受。青色虚线与圆弧标出公称接触角 α。红色虚线箭头是“不能承受”的提示，不是载荷。</div>',
        "</section>",
        '<aside class="control-panel">',
        '  <div class="panel-heading"><strong>控制台</strong><span>LIVE</span></div>',
        '  <div class="control-scroll">',
        '    <section class="control-section">',
        '      <h4 class="control-heading">轴承类型</h4>',
        '      <div data-type></div>',
        '      <div data-explode></div>',
        "    </section>",
        '    <section class="control-section">',
        '      <h4 class="control-heading">实时读数</h4>',
        '      <div class="readout-grid bearing-readouts" data-readouts></div>',
        '      <div data-legend></div>',
        "    </section>",
        '    <section class="control-section">',
        '      <h4 class="control-heading">类型对比</h4>',
        '      <div class="bearing-table-wrap" data-table></div>',
        "    </section>",
        '    <section class="control-section">',
        '      <h4 class="control-heading">类型特点</h4>',
        '      <div class="callout bearing-callout" data-note></div>',
        "    </section>",
        "  </div>",
        "</aside>",
      ].join("\n");
      mount.appendChild(workbench);

      const toolsEl = workbench.querySelector("[data-tools]");
      const stageEl = workbench.querySelector("[data-stage]");
      const typeHost = workbench.querySelector("[data-type]");
      const explodeHost = workbench.querySelector("[data-explode]");
      const readoutHost = workbench.querySelector("[data-readouts]");
      const legendHost = workbench.querySelector("[data-legend]");
      const tableHost = workbench.querySelector("[data-table]");
      const noteEl = workbench.querySelector("[data-note]");

      const c = L.mountCanvas(stageEl, { label: "滚动轴承结构与承载方向三维模型" });
      let baseZoom = c.w < 560 ? 1.5 : 1.6;
      const scene = new L.Three(c, { yaw: -0.62, pitch: 0.34, zoom: baseZoom, scale: 1 });

      /* ───── 控件 ───── */
      const typeSeg = L.ui.segmented(typeHost, {
        label: "选择轴承类型（5 种常用类型）",
        options: TYPES.map((t) => [t.short, t.key]),
        value: typeKey,
        onChange(v) {
          if (quiz && quiz.active) quiz.close();
          typeKey = v;
          type = TYPE_BY[v];
          rebuild();
          updateInfo();
        },
      });

      const explodeSlider = L.ui.slider(explodeHost, {
        label: "爆炸程度（合拢 ↔ 炸开）",
        min: 0,
        max: 100,
        step: 1,
        value: Math.round(explode * 100),
        unit: "%",
        decimals: 0,
        onInput(v) {
          if (quiz && quiz.active) quiz.close();
          explode = v / 100;
          rebuild();
        },
      });

      const rType = L.ui.readout(readoutHost, { label: "轴承类型" });
      const rAlpha = L.ui.readout(readoutHost, { label: "公称接触角 α" });
      const rLoad = L.ui.readout(readoutHost, { label: "可承受载荷" });
      const rRoll = L.ui.readout(readoutHost, { label: "滚动体" });
      rType.root.classList.add("is-wide");
      rLoad.root.classList.add("is-wide");

      L.ui.legend(
        legendHost,
        [
          { label: "内圈（轴圈）", color: C_IN },
          { label: "外圈（座圈）", color: C_OUT },
          { label: "滚动体", color: C_ROLL },
          { label: "保持架", color: C_CAGE },
          { label: "可承载方向", color: P.amber },
          { label: "不可承载", color: "#ff8a8a" },
        ],
        { inline: true },
      );

      // 类型对比表
      const table = document.createElement("table");
      table.className = "mini-table bearing-table";
      const thead = document.createElement("thead");
      thead.innerHTML = "<tr><th>类型</th><th>径向</th><th>轴向</th><th>接触角</th></tr>";
      table.appendChild(thead);
      const tbody = document.createElement("tbody");
      TYPES.forEach((t) => {
        const tr = document.createElement("tr");
        tr.dataset.type = t.key;
        const cells = t.table.map((v, i) => (i === 0 ? "<td><strong>" + util.esc(v) + "</strong></td>" : "<td>" + util.esc(v) + "</td>"));
        tr.innerHTML = cells.join("");
        tr.addEventListener("click", () => {
          typeSeg.set(t.key, true);
        });
        tbody.appendChild(tr);
      });
      table.appendChild(tbody);
      tableHost.appendChild(table);
      const tableNote = document.createElement("div");
      tableNote.className = "bearing-table-note";
      tableNote.textContent =
        "注：推力轴承公称接触角范围为 45°<α≤90°（轴向接触 α = 90°，角接触推力 45°<α<90°）；表中 90° 仅指本图的单向推力球轴承。圆柱滚子一行的“轴向不可”仅指本图 N 型（外圈无挡边）结构。";
      tableHost.appendChild(tableNote);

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

      /* ───── 3D 构件 ───── */
      const R_IN = 0.25;
      const R_IN_OUT = 0.33;
      const R_OUT_IN = 0.44;
      const R_OUT_OUT = 0.55;
      const HALF = 0.17;
      const BALL_R = 0.065;
      const BALL_PITCH = 0.385;

      function addBallSet(count, pitch, r, part) {
        for (let k = 0; k < count; k++) {
          const th = Math.PI / 2 + (Math.PI * 2 * k) / count;
          addSphere(scene, { c: [0, pitch * Math.cos(th), pitch * Math.sin(th)], r, fill: C_ROLL, lat: 6, lon: 9 }, part);
        }
      }

      function addCageBall(count, pitch) {
        // 两片薄环 + 间隔桥（夹在两片环之间）
        [-0.088, 0.088].forEach((dx) => {
          addTube(
            scene,
            {
              x0: dx - 0.013,
              x1: dx + 0.013,
              rIn: 0.345,
              rOut: 0.39,
              fill: C_CAGE,
              capFill: C_CAGE_CAP,
              seg: 26,
            },
            "cage",
          );
        });
        for (let k = 0; k < count; k++) {
          const th = Math.PI / 2 + (Math.PI * 2 * (k + 0.5)) / count;
          addOBox(
            scene,
            {
              center: [0, 0.368 * Math.cos(th), 0.368 * Math.sin(th)],
              u: [0, Math.cos(th), Math.sin(th)],
              v: [0, -Math.sin(th), Math.cos(th)],
              w: [1, 0, 0],
              size: [0.04, 0.034, 0.15],
              fill: C_CAGE,
            },
            "cage",
          );
        }
      }

      function addTaperRollers(count) {
        const aRad = (type.alpha * Math.PI) / 180;
        const ca = Math.cos(aRad);
        const sa = Math.sin(aRad);
        for (let k = 0; k < count; k++) {
          const th = Math.PI / 2 + (Math.PI * 2 * k) / count;
          const c0 = [0, 0.4 * Math.cos(th), 0.4 * Math.sin(th)];
          const dir = [ca, sa * Math.cos(th), sa * Math.sin(th)];
          const h = 0.102;
          addCyl(
            scene,
            {
              a: [c0[0] - dir[0] * h, c0[1] - dir[1] * h, c0[2] - dir[2] * h],
              b: [c0[0] + dir[0] * h, c0[1] + dir[1] * h, c0[2] + dir[2] * h],
              r: 0.042,
              r2: 0.052,
              fill: C_ROLL,
              capFill: "#ffd28c",
              seg: 14,
            },
            "rolling",
          );
        }
      }

      function addCylRollers(count) {
        for (let k = 0; k < count; k++) {
          const th = Math.PI / 2 + (Math.PI * 2 * k) / count;
          const y = 0.385 * Math.cos(th);
          const z = 0.385 * Math.sin(th);
          addCyl(scene, { a: [-0.11, y, z], b: [0.11, y, z], r: 0.06, fill: C_ROLL, capFill: "#ffd28c", seg: 14 }, "rolling");
        }
      }

      function addCageRoller(count) {
        [-0.132, 0.132].forEach((dx) => {
          addTube(
            scene,
            {
              x0: dx - 0.012,
              x1: dx + 0.012,
              rIn: 0.352,
              rOut: 0.405,
              fill: C_CAGE,
              capFill: C_CAGE_CAP,
              seg: 26,
            },
            "cage",
          );
        });
        for (let k = 0; k < count; k++) {
          const th = Math.PI / 2 + (Math.PI * 2 * (k + 0.5)) / count;
          addOBox(
            scene,
            {
              center: [0, 0.38 * Math.cos(th), 0.38 * Math.sin(th)],
              u: [0, Math.cos(th), Math.sin(th)],
              v: [0, -Math.sin(th), Math.cos(th)],
              w: [1, 0, 0],
              size: [0.05, 0.04, 0.25],
              fill: C_CAGE,
            },
            "cage",
          );
        }
      }

      function addRadialRings(innerX, outerX, outerIn, pattern) {
        // 内圈
        addTube(
          scene,
          { x0: innerX - HALF, x1: innerX + HALF, rIn: R_IN, rOut: R_IN_OUT, fill: C_IN, capFill: C_IN_CAP, seg: 36 },
          "inner",
        );
        // 外圈
        addTube(
          scene,
          {
            x0: outerX - HALF,
            x1: outerX + HALF,
            rIn: outerIn,
            rOut: R_OUT_OUT,
            fill: C_OUT,
            capFill: C_OUT_CAP,
            seg: 36,
          },
          "outer",
        );
        if (pattern === "angular") {
          // 角接触：一侧挡肩较高，示意不对称滚道
          addTube(
            scene,
            { x0: outerX - HALF, x1: outerX - 0.10, rIn: 0.405, rOut: outerIn, fill: C_OUT, capFill: C_OUT_CAP, seg: 36 },
            "outer",
          );
          addTube(
            scene,
            { x0: innerX + 0.10, x1: innerX + HALF, rIn: R_IN_OUT, rOut: 0.362, fill: C_IN, capFill: C_IN_CAP, seg: 36 },
            "inner",
          );
        }
      }

      function addThrust(innerX, outerX) {
        // 轴圈（紧圈）：与轴配合，内孔小
        addTube(
          scene,
          { x0: innerX - 0.14, x1: innerX - 0.075, rIn: 0.24, rOut: 0.5, fill: C_IN, capFill: C_IN_CAP, seg: 36 },
          "inner",
        );
        addTube(
          scene,
          { x0: innerX - 0.075, x1: innerX - 0.055, rIn: 0.3, rOut: 0.47, fill: "#dde5f0", capFill: C_IN_CAP, seg: 36 },
          "inner",
        );
        // 座圈（松圈）：与座孔配合，内孔大
        addTube(
          scene,
          { x0: outerX + 0.075, x1: outerX + 0.14, rIn: 0.3, rOut: 0.55, fill: C_OUT, capFill: C_OUT_CAP, seg: 36 },
          "outer",
        );
        addTube(
          scene,
          { x0: outerX + 0.055, x1: outerX + 0.075, rIn: 0.3, rOut: 0.475, fill: "#a4b8d2", capFill: C_OUT_CAP, seg: 36 },
          "outer",
        );
        addBallSet(type.n, BALL_PITCH, BALL_R, "rolling");
        // 保持架：位于滚动体外侧的薄环 + 间隔桥
        addTube(scene, { x0: -0.035, x1: 0.035, rIn: 0.452, rOut: 0.484, fill: C_CAGE, capFill: C_CAGE_CAP, seg: 28 }, "cage");
        for (let k = 0; k < type.n; k++) {
          const th = Math.PI / 2 + (Math.PI * 2 * (k + 0.5)) / type.n;
          addOBox(
            scene,
            {
              center: [0, 0.436 * Math.cos(th), 0.436 * Math.sin(th)],
              u: [0, Math.cos(th), Math.sin(th)],
              v: [0, -Math.sin(th), Math.cos(th)],
              w: [1, 0, 0],
              size: [0.075, 0.038, 0.062],
              fill: C_CAGE,
            },
            "cage",
          );
        }
      }

      /* ───── 标注/箭头 ───── */
      function addLabel(pos, text, part, o) {
        o = o || {};
        const it = scene.addLabel(pos, text, {
          color: o.color || "#f4ecd9",
          bg: o.bg === undefined ? "rgba(8, 20, 16, 0.86)" : o.bg,
          border: o.border || "rgba(244, 236, 217, 0.14)",
          font: o.font || FONT,
          padX: 6,
          padY: 3,
          depthBias: -18,
        });
        it.part = part;
        it._baseAlpha = 1;
        it._label = true;
        return it;
      }

      function addMintLine(a, b, width, dash) {
        const it = scene.addLine(a, b, {
          color: C_ANGLE,
          width: width || 1.8,
          dash: dash || [5, 4],
          depthBias: -9,
        });
        it.part = "angle";
        return it;
      }

      function addMintPath(pts, width) {
        const it = scene.addPath(pts, { color: C_ANGLE, width: width || 2, closed: false, depthBias: -9 });
        it.part = "angle";
        return it;
      }

      function addLoadArrow(a, b, color, width, head, dash) {
        const it = scene.addArrow(a, b, {
          color,
          width,
          arrowHead: head || 11,
          dash: dash || null,
          depthBias: -11,
        });
        it.part = "load";
        return it;
      }

      function addCross(center, h) {
        const [x, y, z] = center;
        [
          [[x - h, y - h, z], [x + h, y + h, z]],
          [[x - h, y + h, z], [x + h, y - h, z]],
        ].forEach((seg) => {
          const it = scene.addLine(seg[0], seg[1], { color: "#ff8a8a", width: 2.8, depthBias: -12 });
          it.part = "load";
        });
      }

      function addLoads(showLabels) {
        // 径向
        if (type.radial) {
          addLoadArrow([0, 0.99, 0], [0, 0.6, 0], P.amber, 3.6, 12);
        } else {
          addLoadArrow([0, 0.99, 0], [0, 0.6, 0], "#ff8a8a", 2.4, 11, [5, 4]);
          addCross([0, 0.8, 0], 0.065);
        }
        // 轴向
        if (type.axialType === "one") {
          addLoadArrow([1.0, 0.84, 0], [0.6, 0.84, 0], P.amber, 3.4, 11);
        } else if (type.axialType === "smallBoth") {
          addLoadArrow([1.0, 0.88, 0], [0.64, 0.88, 0], P.amber, 2.4, 9);
          addLoadArrow([0.64, 0.76, 0], [1.0, 0.76, 0], P.amber, 2.4, 9);
        } else {
          addLoadArrow([0.62, 0.84, 0], [1.0, 0.84, 0], "#ff8a8a", 2.4, 11, [5, 4]);
          addCross([0.81, 0.84, 0], 0.06);
        }
        if (showLabels) {
          addLabel([0, 1.1, 0], type.radial ? "Fr 径向" : "径向：不可", "load", {
            color: type.radial ? "#ffd08a" : "#ff9a9a",
            font: FONT,
          });
          if (type.axialType === "one") {
            addLabel([0.8, 1.0, 0], "Fa 轴向", "load", { color: "#ffd08a", font: FONT });
          } else if (type.axialType === "smallBoth") {
            addLabel([0.84, 1.02, 0], "Fa 少量、双向", "load", { color: "#ffd08a", font: FONT_S });
          } else {
            addLabel([0.84, 1.0, 0], "轴向：不可", "load", { color: "#ff9a9a", font: FONT });
          }
        }
      }

      function addContactAngle(showLabel) {
        const aDeg = type.alpha;
        const C = [0, type.roller === "taper" ? 0.4 : BALL_PITCH, 0];
        if (aDeg >= 89.5) {
          // α = 90°：接触线沿轴承轴线方向
          addMintLine([-0.25, C[1], 0], [0.25, C[1], 0], 2, [5, 4]);
          addMintLine([0, C[1] - 0.1, 0], [0, 0.62, 0], 1.5, [3, 4]);
          const arc = [];
          const rA = 0.14;
          for (let i = 0; i <= 12; i++) {
            const t = (Math.PI / 2) * (i / 12);
            arc.push([C[0] + Math.sin(t) * rA, C[1] + Math.cos(t) * rA, 0]);
          }
          addMintPath(arc, 2.2);
        } else if (aDeg > 0.5) {
          const ar = (aDeg * Math.PI) / 180;
          const sa = Math.sin(ar);
          const ca = Math.cos(ar);
          // 接触线（过顶部滚动体中心，与径向平面成 α 角）
          addMintLine([C[0] + sa * 0.19, C[1] - ca * 0.18, 0], [C[0] - sa * 0.2, C[1] + ca * 0.2, 0], 2, [5, 4]);
          // 径向参考线
          addMintLine([C[0], C[1], 0], [C[0], C[1] + 0.21, 0], 1.5, [3, 4]);
          const arc = [];
          const rA = 0.13;
          for (let i = 0; i <= 12; i++) {
            const t = ar * (i / 12);
            arc.push([C[0] - Math.sin(t) * rA, C[1] + Math.cos(t) * rA, 0]);
          }
          addMintPath(arc, 2.2);
        } else {
          // α = 0°：接触线沿径向
          addMintLine([C[0], C[1] - 0.13, 0], [C[0], C[1] + 0.18, 0], 2, [5, 4]);
        }
        if (showLabel) {
          const compact = c.w < 560;
          addLabel(compact ? [-0.04, -0.68, 0] : [0.22, 0.56, 0], "α = " + (type.alphaText || aDeg + "°"), "angle", {
            color: "#8cead2",
            font: FONT,
          });
        }
      }

      /* ───── 构建场景 ───── */
      function buildGeometry() {
        scene.clear();
        const quiz = !!quizItem;
        const e = explode;
        // 内圈（较小）拆向靠近观察者的一侧，避免大外圈挡住滚动体与保持架
        const innerX = 0.52 * e;
        const outerX = -0.52 * e;
        const showPartLabels = labelsOn && !quiz && e >= 0.4;
        const showLabels = labelsOn && !quiz;

        // 轴线（参考）
        const axis = scene.addLine([-0.95, 0, 0], [0.95, 0, 0], {
          color: "rgba(244,236,217,0.26)",
          width: 1,
          dash: [5, 6],
          depthBias: 4,
        });
        axis.part = "ref";

        if (type.key === "thrust") {
          addThrust(innerX, outerX);
        } else {
          const outerIn = type.roller === "taper" ? 0.47 : R_OUT_IN;
          addRadialRings(innerX, outerX, outerIn, type.key === "angular" ? "angular" : "");
          if (type.roller === "ball") {
            addBallSet(type.n, BALL_PITCH, BALL_R, "rolling");
            addCageBall(type.n, BALL_PITCH);
          } else {
            if (type.roller === "taper") addTaperRollers(type.n);
            else addCylRollers(type.n);
            addCageRoller(type.n);
          }
        }

        addContactAngle(showLabels);
        addLoads(showLabels);

        if (showPartLabels) {
          const compact = c.w < 560;
          addLabel([innerX + 0.03, 0.72, 0], type.key === "thrust" ? "轴圈" : "内圈", "inner");
          addLabel([outerX - 0.03, 0.72, 0], type.key === "thrust" ? "座圈" : "外圈", "outer");
          if (!compact) {
            addLabel([-0.32, -0.72, 0], "保持架", "cage");
            addLabel([-0.01, -0.6, 0], "滚动体", "rolling");
          }
        }
      }

      /* ───── 高亮 ───── */
      function applyEmphasis() {
        const target = quizItem;
        for (let i = 0; i < scene.items.length; i++) {
          const it = scene.items[i];
          if (!it.part || it.part === "ref") {
            if (it.part === "ref") it.alpha = target ? 0.12 : 0.26;
            continue;
          }
          if (it.type === "label") continue;
          const hit = target && it.part === target;
          if (target) {
            if (hit) {
              it.alpha = 1;
              if (it.type === "poly") {
                it.glow = "rgba(255, 226, 122, 0.95)";
              } else {
                if (it._origColor == null) {
                  it._origColor = it.color;
                  it._origWidth = it.width;
                }
                it.color = C_ANGLE_HI;
                it.width = it._origWidth * 1.7 + 0.8;
              }
            } else {
              it.alpha = 0.2;
              it.glow = null;
              if (it._origColor != null) {
                it.color = it._origColor;
                it.width = it._origWidth;
              }
            }
          } else {
            it.glow = null;
            it.alpha = it._baseAlpha == null ? 1 : it._baseAlpha;
            if (it._origColor != null) {
              it.color = it._origColor;
              it.width = it._origWidth;
            }
          }
        }
      }

      /* ───── 视角（自测时把模型移到浮层之外） ───── */
      function syncQuizView() {
        const W = c.w || 600;
        const H = c.h || 420;
        if (quizItem) {
          if (W >= 620) {
            scene.panX = -Math.min(180, W * 0.26);
            scene.panY = 0;
            scene.zoom = baseZoom * 0.8;
          } else {
            scene.panX = 0;
            scene.panY = -H * 0.21;
            scene.zoom = baseZoom * 0.68;
          }
        } else {
          scene.panX = 0;
          scene.panY = 0;
          scene.zoom = baseZoom;
        }
        scene._initial.panX = scene.panX;
        scene._initial.panY = scene.panY;
        scene._initial.zoom = scene.zoom;
      }

      function rebuild() {
        buildGeometry();
        applyEmphasis();
        syncQuizView();
        scene.render();
        updateReadouts();
      }

      /* ───── 读数/说明 ───── */
      function updateReadouts() {
        rType.set(type.name, "accent");
        rAlpha.set((type.alphaText || type.alpha + "°") + (type.alphaNote ? "（" + type.alphaNote + "）" : ""), "good");
        rLoad.set(type.loadShort, "blue");
        rRoll.set(type.rollingText);
        explodeSlider.set(explode * 100);
        Array.prototype.forEach.call(tbody.children, (tr) => {
          tr.classList.toggle("is-active", tr.dataset.type === type.key);
        });
      }

      function updateInfo() {
        const alphaStr =
          type.key === "taper" ? "α ≈ 15°（示意）" : "α = " + type.alphaText + (type.alphaNote ? "（" + type.alphaNote + "）" : "");
        noteEl.innerHTML =
          '<div class="bearing-callout-head"><strong>' +
          util.esc(type.name) +
          "</strong><span>" +
          util.esc(type.code) +
          " · 公称接触角 " +
          util.esc(alphaStr) +
          "</span></div>" +
          '<div class="bearing-callout-body">' +
          util.esc(type.detail) +
          "</div>";
      }

      /* ───── 自测 ───── */
      quiz = L.ui.selfTest({
        toolbar: toolsEl,
        stage: stageEl,
        title: "隐藏标注 · 自测",
        prompt: "高亮的是滚动轴承的哪一部分？",
        items: QUIZ_ITEMS,
        onStart() {
          quizItem = null;
          workbench.classList.add("is-quizzing");
          if (explode < 0.55) {
            explode = 0.7;
            explodeSlider.set(70);
          }
        },
        onHighlight(item) {
          quizItem = item.key;
          rebuild();
        },
        onClear() {
          quizItem = null;
          workbench.classList.remove("is-quizzing");
          rebuild();
        },
      });

      let lastCompact = c.w < 560;
      c.onResize = function () {
        const compact = c.w < 560;
        if (compact !== lastCompact) {
          lastCompact = compact;
          baseZoom = compact ? 1.5 : 1.6;
          rebuild();
        } else {
          if (quizItem) syncQuizView();
          scene.render();
        }
      };

      /* ───── 初始化 ───── */
      updateInfo();
      rebuild();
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
