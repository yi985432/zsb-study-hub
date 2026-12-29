/*!
 * 六点定位与自由度
 * 3D 长方体工件 + 3-2-1 支承点 + 六个自由度实时判定（完全定位 / 欠定位 / 过定位）
 * 纯原生 JavaScript，依赖 core.js 的 Lab.Three 伪 3D 引擎。
 */
(function () {
  "use strict";

  const V = {
    add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
    sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
    mul: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
    dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
    cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
    len: (a) => Math.hypot(a[0], a[1], a[2]),
    norm(a) {
      const l = Math.hypot(a[0], a[1], a[2]) || 1;
      return [a[0] / l, a[1] / l, a[2] / l];
    },
  };

  /* ────────────────────────────────────────────────────────────────
   * 坐标约定（右手系）
   *   教材坐标：xOy 面为底面，z 轴竖直向上，x×y=z；x 向右、y 向屏幕内、z 向上。
   *   画面坐标（Lab.Three）：x 向右、y 向上、z 朝向观察者，本身也是右手系。
   *   映射：教材 x → 画面 x；教材 z → 画面 y（竖直）；教材 y → 画面 −z（向屏幕内）。
   *   因此内部画面向量的 z 分量对应教材的 −y；界面读数与标签全部用教材符号。
   *   正方向：平移 Tx / Ty / Tz 沿 +x / +y / +z；转动 Rx / Ry / Rz 按右手定则绕 +x / +y / +z。
   * ──────────────────────────────────────────────────────────────── */
  const A = 2.15; // 教材 x 方向长度
  const B = 1.55; // 教材 y 方向宽度
  const H = 1.25; // 教材 z 方向高度
  const OFFY = -0.78; // 画面竖直平移，让工件与自由度箭头居中
  const PIN = 0.48; // 支承钉伸出长度
  const CW = { x: A / 2, y: B / 2 }; // 工件在教材 x、y 方向的半宽（画面 z 用 CW.y）

  const GROUPS = {
    bottom: { label: "底面", color: "#f2b84b" },
    side: { label: "侧面", color: "#6bc7e8" },
    end: { label: "端面", color: "#ff9ab5" },
  };
  const COL = {
    trans: "#e8e2d0",
    rot: "#b69cff",
    quiz: "#ffe7a3",
    redundant: "#ff6262",
    ink: "rgba(8,20,16,0.86)",
  };

  /* 支承点：r = 工件上的接触点（画面坐标）；n = 指向工件内部的法线（支承力的方向） */
  const SUPPORTS = [
    {
      id: 1,
      group: "bottom",
      r: [-0.78, 0, -0.52],
      n: [0, 1, 0],
      tip: "底面支承点 1：与 2、3 不共线，共同限制沿 z 移动、绕 x 转动、绕 y 转动。",
    },
    {
      id: 2,
      group: "bottom",
      r: [0.8, 0, -0.48],
      n: [0, 1, 0],
      tip: "底面支承点 2：与 1、3 不共线，三点应尽量分散。",
    },
    {
      id: 3,
      group: "bottom",
      r: [-0.12, 0, 0.55],
      n: [0, 1, 0],
      tip: "底面支承点 3：与 1、2 组成底面 3 点支承（xOy 面）。",
    },
    {
      id: 4,
      group: "side",
      r: [A / 2, H / 2, -0.44],
      n: [-1, 0, 0],
      tip: "侧面支承点 4：与 5 沿 y 方向错开，共同限制沿 x 移动、绕 z 转动。",
    },
    {
      id: 5,
      group: "side",
      r: [A / 2, H / 2, 0.44],
      n: [-1, 0, 0],
      tip: "侧面支承点 5：与 4 沿 y 方向错开，两点间距离尽量大。",
    },
    {
      id: 6,
      group: "end",
      r: [-0.55, H / 2, B / 2],
      n: [0, 0, -1],
      tip: "端面支承点 6：限制沿 y 移动（xOz 面上的一个支承点）。",
    },
    {
      id: 7,
      group: "bottom",
      r: [0.72, 0, 0.58],
      n: [0, 1, 0],
      extra: true,
      tip: "底面附加支承点 7（第 4 个底面支承）：不新增独立约束，用来演示过定位。",
    },
    {
      id: 8,
      group: "side",
      r: [A / 2, 0.35, 0],
      n: [-1, 0, 0],
      extra: true,
      tip: "侧面附加支承点 8（第 3 个侧面支承）：沿 x 移动、绕 z 转动的约束已被 4、5 限制，8 是重复约束。",
    },
    {
      id: 9,
      group: "end",
      r: [0.48, H / 2, B / 2],
      n: [0, 0, -1],
      extra: true,
      tip: "端面附加支承点 9（同一端面上的第 2 个支承）：沿 y 移动的约束被重复限制。",
    },
  ];
  const SUPPORT_MAP = Object.create(null);
  SUPPORTS.forEach((s) => {
    SUPPORT_MAP[s.id] = s;
  });

  const PRESETS = [
    { key: "standard", label: "标准 3-2-1", ids: [1, 2, 3, 4, 5, 6] },
    { key: "noEnd", label: "缺端面", ids: [1, 2, 3, 4, 5] },
    { key: "bottom4", label: "底面 4 点", ids: [1, 2, 3, 4, 5, 6, 7] },
    { key: "end2", label: "端面 2 点", ids: [1, 2, 3, 4, 5, 6, 9] },
    { key: "mix", label: "底面 4 点 · 缺端面", ids: [1, 2, 3, 4, 5, 7] },
  ];
  const PRESET_MAP = Object.create(null);
  PRESETS.forEach((p) => {
    PRESET_MAP[p.key] = p;
  });
  const PRESET_NOTES = {
    standard:
      "按限制全部六个自由度的判定：底面 3 点 + 侧面 2 点 + 端面 1 点，六个自由度各被限制一次，完全定位。",
    noEnd:
      "按限制全部六个自由度的判定为欠定位：拿掉端面支承 6，只剩 5 个独立约束，沿 y 移动没有被限制。若具体工序只要求限制其余 5 个自由度，这 5 个支承已满足要求，则属于不完全定位，不是欠定位。",
    bottom4:
      "过定位：底面多加第 4 个支承点 7；底面只提供 3 个独立约束，第 4 点多余（与工序要求多少无关，重复约束本身即过定位）。",
    end2:
      "过定位：同一端面上布置 2 个支承点 6、9，沿 y 移动被重复限制；两个相对端面同时定位（教材图 10-40）同理。",
    mix:
      "按限制全部六个自由度的判定为欠定位 + 过定位：底面第 7 点多余（过定位），同时又缺端面支承，沿 y 移动仍然自由（欠定位）。若具体工序只要求限制这 5 个自由度，则“缺 y”不再算欠定位，但第 7 点仍是过定位。",
    custom:
      "自定义方案：点击下方带编号的支承点自由增删，判定与读数实时更新。判定前提：以下按限制全部六个自由度判定；若按具体工序要求，少于6个且满足要求时为不完全定位。",
  };

  /* 自由度：用教材名称；idx 是“画面坐标”六维运动向量 [tx,ty,tz,ωx,ωy,ωz] 中的位置。
     教材 Tx/Ty/Tz = 画面 tx / −tz / ty；教材 Rx/Ry/Rz = 画面 ωx / −ωz / ωy。
     这里只判断对应分量是否被约束为零，正负号不影响已限制/自由/耦合的结论。 */
  const DOF_META = [
    {
      key: "Tx",
      name: "沿 x 移动",
      idx: 0,
      detail:
        "沿 x 移动 Tx：正方向为 +x（画面向右）。由侧面（yOz 面，x = A/2）上的 2 个支承点 4、5 限制；两点沿 y 方向错开，因此还同时限制绕 z 转动 Rz。",
    },
    {
      key: "Ty",
      name: "沿 y 移动",
      idx: 2,
      detail:
        "沿 y 移动 Ty：正方向为 +y（向屏幕内，远离观察者）。由端面（xOz 面，y = ±B/2）上的支承点 6 限制；本图的支承点 6 位于朝向观察者的端面 y = −B/2。",
    },
    {
      key: "Tz",
      name: "沿 z 移动",
      idx: 1,
      detail:
        "沿 z 移动 Tz：正方向为 +z（画面向上）。由底面（xOy 面，z = 0）上的 3 个支承点 1、2、3 限制。三点不共线，因此还同时限制绕 x 转动 Rx 和绕 y 转动 Ry。",
    },
    {
      key: "Rx",
      name: "绕 x 转动",
      idx: 3,
      detail:
        "绕 x 转动 Rx：正方向按右手定则绕 +x——右手拇指指向 +x（画面向右），四指从 +y 弯向 +z。由底面 3 个支承点 1、2、3 限制——支承点沿 y 方向拉开距离，阻止工件绕 x 轴翻转。",
    },
    {
      key: "Ry",
      name: "绕 y 转动",
      idx: 5,
      detail:
        "绕 y 转动 Ry：正方向按右手定则绕 +y——右手拇指指向 +y（向屏幕内），四指从 +z 弯向 +x。由底面 3 个支承点 1、2、3 限制——支承点沿 x 方向拉开距离，阻止工件绕 y 轴翻转。",
    },
    {
      key: "Rz",
      name: "绕 z 转动",
      idx: 4,
      detail:
        "绕 z 转动 Rz：正方向按右手定则绕 +z——右手拇指指向 +z（画面向上），四指从 +x 弯向 +y。由侧面 2 个支承点 4、5 限制——两点沿 y 方向错开，阻止工件绕 z 轴转动（另还伴随限制沿 x 移动 Tx）。",
    },
  ];

  const QUIZ_GROUP_SUPPORTS = { bottom: [1, 2, 3], side: [4, 5], end: [6], extra: [7] };
  const QUIZ_GROUP_FACE = { bottom: "bottom", side: "side", end: "end", extra: "bottom" };
  const QUIZ_GROUP_ITEMS = [
    {
      key: "bottom",
      label: "限制沿 z 移动、绕 x 转动和绕 y 转动",
      detail:
        "底面 3 个支承点 1、2、3（xOy 面）不共线：限制沿 z 移动、绕 x 转动、绕 y 转动。三点距离尽量大，定位更稳定。",
    },
    {
      key: "side",
      label: "限制沿 x 移动和绕 z 转动",
      detail: "侧面 2 个支承点 4、5（yOz 面）沿 y 方向错开：限制沿 x 移动、绕 z 转动。",
    },
    {
      key: "end",
      label: "限制沿 y 移动",
      detail: "端面 1 个支承点 6（xOz 面）：限制沿 y 移动。",
    },
    {
      key: "extra",
      label: "不新增自由度，只重复已有约束",
      detail:
        "底面第 4 个支承点 7：底面这一平面只提供 3 个独立约束（沿 z 移动、绕 x 和绕 y 转动），第 4 点与 1、2、3 重复，不新增独立约束，属于过定位。",
    },
  ];
  const QUIZ_DOF_ITEMS = DOF_META.map((d) => ({
    key: d.key,
    label: `${d.name} ${d.key}`,
    detail: d.detail,
  }));

  /* 自由度箭头的几何（画面坐标） */
  const O = [-0.65, H + 0.18, B / 2 + 0.26];
  const TRANS = {
    Tx: {
      from: O,
      to: [O[0] + 1.2, O[1], O[2]],
      labelAt: [O[0] + 1.36, O[1] + 0.02, O[2]],
      text: "x · Tx",
    },
    Ty: {
      from: O,
      // 教材 +y 向屏幕内，画面中为 −z 方向
      to: [O[0], O[1], O[2] - 1.2],
      labelAt: [O[0], O[1] + 0.02, O[2] - 1.36],
      text: "y · Ty",
    },
    Tz: {
      from: O,
      to: [O[0], O[1] + 0.6, O[2]],
      labelAt: [O[0], O[1] + 0.74, O[2]],
      text: "z · Tz",
    },
  };
  const ROT = {
    Rx: {
      center: [A / 2 + 0.62, H * 0.55, 0.05],
      axis: [1, 0, 0],
      radius: 0.33,
      start: 0.2,
      sweep: Math.PI * 1.6,
      labelAt: [A / 2 + 0.62, H * 0.55 + 0.46, 0.05],
      text: "Rx",
    },
    Ry: {
      center: [0.05, H * 0.58, B / 2 + 0.62],
      // 教材 +y 向屏幕内 = 画面 −z；绕 +y 的正转方向按右手定则
      axis: [0, 0, -1],
      radius: 0.33,
      start: 0.3,
      sweep: Math.PI * 1.6,
      labelAt: [0.05, H * 0.58 + 0.44, B / 2 + 0.62],
      text: "Ry",
    },
    Rz: {
      center: [0.75, H + 0.38, 0.15],
      axis: [0, 1, 0],
      radius: 0.38,
      start: 0.3,
      sweep: Math.PI * 1.6,
      labelAt: [0.75, H + 0.4, 0.15],
      text: "Rz",
    },
  };

  /* ───────────── 线性代数：约束矩阵的秩、零空间、冗余判定 ───────────── */

  /* 一条支承对刚体瞬时运动的约束向量（画面坐标）：
     接触点法向位移 = n·t + (r×n)·ω = 0（法向不能压入支承）。 */
  function supportRow(s) {
    const r = s.r;
    const n = s.n;
    const rxn = [r[1] * n[2] - r[2] * n[1], r[2] * n[0] - r[0] * n[2], r[0] * n[1] - r[1] * n[0]];
    return [n[0], n[1], n[2], rxn[0], rxn[1], rxn[2]];
  }

  /* 行最简形：返回 { m, pivots, rank }，列数固定为 6 */
  function rref(rows) {
    const m = rows.map((r) => r.slice());
    let row = 0;
    const pivots = [];
    for (let col = 0; col < 6 && row < m.length; col++) {
      let sel = -1;
      let best = 1e-7;
      for (let i = row; i < m.length; i++) {
        const v = Math.abs(m[i][col]);
        if (v > best) {
          best = v;
          sel = i;
        }
      }
      if (sel < 0) continue;
      const tmp = m[row];
      m[row] = m[sel];
      m[sel] = tmp;
      const p = m[row][col];
      for (let j = 0; j < 6; j++) m[row][j] /= p;
      for (let i = 0; i < m.length; i++) {
        if (i === row) continue;
        const f = m[i][col];
        if (Math.abs(f) > 1e-12) {
          for (let j = 0; j < 6; j++) m[i][j] -= f * m[row][j];
        }
      }
      pivots.push(col);
      row += 1;
    }
    for (const r of m) {
      for (let j = 0; j < 6; j++) if (Math.abs(r[j]) < 1e-9) r[j] = 0;
    }
    return { m, pivots, rank: row };
  }

  function rankOf(rows) {
    return rref(rows).rank;
  }

  function nullspaceOf(rr) {
    const free = [];
    for (let c = 0; c < 6; c++) if (!rr.pivots.includes(c)) free.push(c);
    return free.map((f) => {
      const v = [0, 0, 0, 0, 0, 0];
      v[f] = 1;
      for (let i = 0; i < rr.rank; i++) v[rr.pivots[i]] = -rr.m[i][f];
      return v.map((x) => (Math.abs(x) < 1e-9 ? 0 : x));
    });
  }

  function duplicateDetail(id) {
    if (id === 7) return "底面共面 4 点：底面只提供 3 个独立约束（沿 z 移动、绕 x 转动、绕 y 转动），第 4 点与其余底面点重复。";
    if (id === 8) return "侧面 3 点：4、5 已经限制沿 x 移动与绕 z 转动，第 3 点重复。";
    if (id === 9) return "端面 2 点：沿 y 移动的约束被重复限制（教材图 10-40 中两端面同时定位也是同样的过定位）。";
    return "";
  }

  /**
   * 对当前起作用的一组支承点做自由度分析。
   *  - 每个支承的法向约束是一行 6 维向量；行空间的维数 = 独立约束数（已限制自由度数）。
   *  - 零空间维数 = 6 − 秩 = 剩余自由度数。
   *  - 逐一加入支承时，若加入前后秩不变，则该支承是多余约束（过定位来源）。
   */
  function analyze(activeSet) {
    const active = SUPPORTS.filter((s) => activeSet.has(s.id)).sort((a, b) => a.id - b.id);
    const rows = active.map(supportRow);
    const rr = rref(rows);
    const rank = rr.rank;
    const ns = nullspaceOf(rr);

    const redundant = new Set();
    const seen = [];
    for (const s of active) {
      const before = rankOf(seen);
      seen.push(supportRow(s));
      if (rankOf(seen) === before) redundant.add(s.id);
    }

    const dofs = DOF_META.map((d) => {
      const free = rows.every((row) => Math.abs(row[d.idx]) < 1e-8); // 可以单独沿/绕该轴运动
      const fixed = ns.every((v) => Math.abs(v[d.idx]) < 1e-7); // 该坐标被独立约束（与零空间正交）
      const state = fixed ? "fixed" : free ? "free" : "coupled";
      return { ...d, state };
    });

    const remaining = 6 - rank;
    const redundancy = active.length - rank;
    const freeNames = dofs.filter((d) => d.state === "free").map((d) => d.key);
    const coupledNames = dofs.filter((d) => d.state === "coupled").map((d) => d.key);

    let status = "欠定位 *";
    let tone = "warn";
    if (rank === 6 && redundancy === 0) {
      status = "完全定位";
      tone = "good";
    } else if (rank === 6) {
      status = "过定位";
      tone = "warn";
    } else if (redundancy > 0) {
      status = "欠定位 + 过定位 *";
      tone = "red";
    }

    return {
      active,
      activeIds: active.map((s) => s.id),
      activeCount: active.length,
      rank,
      remaining,
      redundancy,
      redundant,
      dofs,
      freeNames,
      coupledNames,
      status,
      tone,
    };
  }

  function analysisText(a) {
    if (a.activeCount === 0) {
      return "还没有放置任何支承点：工件是自由体，6 个自由度全部未限制；按限制全部六个自由度的判定为欠定位。点击“自动播放”或“下一步”，逐个放置支承点。";
    }
    const parts = [];
    if (a.rank === 6 && a.redundancy === 0) {
      parts.push("6 个自由度全部被独立限制，没有重复约束 → 完全定位。");
    } else {
      if (a.rank < 6) {
        const free = a.freeNames.length ? a.freeNames.join("、") : "无纯方向";
        let s = `按限制全部六个自由度的判定：独立约束只有 ${a.rank} 个，还剩 ${a.remaining} 个自由度未被限制（纯自由方向：${free}`;
        if (a.coupledNames.length) s += `；${a.coupledNames.join("、")} 只能与其他方向组合运动，属于耦合`;
        s += "）→ 欠定位。若具体工序只要求限制部分自由度，少于6个且现有约束已满足要求时，属于不完全定位，不能判为欠定位。";
        parts.push(s);
      }
      if (a.redundancy > 0) {
        const ids = [...a.redundant].sort((x, y) => x - y);
        parts.push(
          `共 ${a.activeCount} 个支承点，却只有 ${a.rank} 个独立约束：支承点 ${ids.join("、")} 是多余约束 → 过定位。` +
            ids.map(duplicateDetail).join(""),
        );
      }
    }
    return parts.join(" ");
  }

  /* ───────────────────────────── 注册模型 ───────────────────────────── */

  Lab.register({
    id: "six-point",
    chapter: 10,
    priority: 10,
    title: "六点定位与自由度",
    subtitle:
      "把长方体工件放上 3-2-1 支承：底面 3 点、侧面 2 点、端面 1 点，各自限制哪些自由度？多放一点、少放一点又会怎样？",
    type: "3D 模型",
    stars: 5,
    page: "教材第 351–353 页",
    tags: ["六点定位规则", "3-2-1 支承", "自由度", "欠定位与过定位", "隐藏标注自测"],

    render(mount, Lab) {
      const { util, ui, Three, g3 } = Lab;
      const state = {
        active: new Set([1, 2, 3, 4, 5, 6]),
        preset: "standard",
        showArrows: true,
        quizKind: null, // null | "group" | "dof"
        quizKey: null, // 支承组题当前高亮的组
        quizDof: null, // 自由度题当前高亮的自由度
        lastPlaced: null,
      };

      mount.innerHTML = `
        <div class="workbench wb-sixpoint">
          <section class="stage-panel">
            <div class="stage-topbar">
              <div class="stage-heading">
                <div class="stage-title">六点定位 · 3-2-1 与六个自由度</div>
                <div class="stage-subtitle">默认从下方看，便于看清底面 3 个支承点 · 拖动可旋转</div>
              </div>
              <div class="stage-tools" data-tools></div>
            </div>
            <div class="canvas-wrap is-tall" data-stage>
              <span class="stage-tag is-cyan"><i></i>3D 模型 · 3-2-1</span>
              <span class="stage-hint">拖动旋转 · 滚轮缩放 · 双击复位</span>
            </div>
            <div class="sp-legend" data-legend></div>
            <div class="stage-caption">
              <strong>看什么：</strong>工件是长方体，彩色小圆柱是支承钉，钉端压在工件表面上的圆点就是支承点。
              米色直线箭头是 3 个平移自由度（沿 +x、+y、+z 正向），紫色弧形箭头是 3 个绕轴转动自由度（按右手定则绕 +x、+y、+z 的正转方向）。
              坐标系为右手系：x 向右、y 向屏幕内、z 向上（x×y=z）；画面左下角的三轴是坐标参考。
              单击右侧的支承点编号可以增删支承；点“自动播放”或“下一步”，看六个自由度怎样一个个被限制住。
            </div>
          </section>
          <aside class="control-panel">
            <div class="panel-heading"><strong>控制台</strong><span>SIX-POINT</span></div>
            <div class="control-scroll">
              <section class="control-section sp-lock">
                <h4 class="control-heading">典型定位方案</h4>
                <div data-presets class="sp-presets"></div>
                <p class="panel-note sp-preset-note" data-preset-note></p>
              </section>
              <section class="control-section sp-lock">
                <h4 class="control-heading">支承点开关（可自由增删）</h4>
                <div class="sp-support-groups" data-supports></div>
                <p class="panel-note sp-hint">
                  标准 3-2-1：底面 1、2、3 → 沿 z 移动、绕 x/y 转动；侧面 4、5 → 沿 x 移动、绕 z 转动；端面 6 → 沿 y 移动。
                  带 + 号的 7、8、9 是附加点，用来演示过定位。
                </p>
              </section>
              <section class="control-section sp-readout-section">
                <h4 class="control-heading">自由度与判定</h4>
                <p class="sp-premise" data-premise>
                  <strong>前提：</strong>以下按限制全部六个自由度判定；若按具体工序要求，少于6个且满足要求时为不完全定位。
                </p>
                <div class="readout-grid" data-readouts></div>
                <div class="sp-dof-grid" data-dofs></div>
                <p class="panel-note sp-analysis" data-analysis></p>
                <p class="readout-note">
                  已限制 = 独立约束；自由 = 可单独运动；耦合 = 只能与其他方向组合运动。已限制数 = 约束矩阵的秩，剩余 = 6 − 秩。定位状态带 * 者，按上面“限制全部六个自由度”的前提判定。
                </p>
              </section>
              <section class="control-section sp-lock">
                <h4 class="control-heading">逐个放置动画</h4>
                <div class="sp-step-row">
                  <button type="button" class="tool-btn sp-auto-btn" data-auto aria-pressed="false">自动播放</button>
                  <button type="button" class="tool-btn sp-next-btn" data-next>下一步</button>
                </div>
                <p class="panel-note sp-step-note" data-step-note></p>
              </section>
              <section class="control-section sp-callout-section">
                <div class="callout is-teal sp-callout">
                  <strong>判定口径：</strong>以下按限制全部六个自由度判定；若按具体工序要求，少于6个且满足要求时为不完全定位。完全定位：6 个自由度全部被独立限制；过定位：某个自由度被两个或两个以上支承点重复限制；欠定位：实际限制的自由度数少于按上述判定（或按具体工序要求）要限制的自由度数。
                </div>
                <p class="panel-note sp-coord">
                  <strong>坐标约定（右手系）：</strong>教材以 xOy 面为底面、z 轴竖直向上，x×y=z。本页 3D 视图：x 沿工件长度方向向右，y 向屏幕内（远离观察者），z 竖直向上；朝向观察者的端面位于 y = −B/2。平移箭头沿 +x、+y、+z 正向；转动箭头按右手定则绕 +x、+y、+z 绘制（右手拇指指向轴的正向，四指弯曲方向为正向）。
                </p>
              </section>
            </div>
          </aside>
        </div>`;

      const root = mount.querySelector(".wb-sixpoint");
      const stageEl = mount.querySelector("[data-stage]");
      const toolsEl = mount.querySelector("[data-tools]");
      const legendHost = mount.querySelector("[data-legend]");
      const presetHost = mount.querySelector("[data-presets]");
      const presetNoteEl = mount.querySelector("[data-preset-note]");
      const supportHost = mount.querySelector("[data-supports]");
      const stepNoteEl = mount.querySelector("[data-step-note]");
      const readoutHost = mount.querySelector("[data-readouts]");
      const dofHost = mount.querySelector("[data-dofs]");
      const analysisEl = mount.querySelector("[data-analysis]");
      const autoBtn = mount.querySelector("[data-auto]");
      const nextBtn = mount.querySelector("[data-next]");

      const c = Lab.mountCanvas(stageEl, { label: "六点定位与自由度三维模型，可拖动旋转与滚轮缩放" });
      const scene = new Three(c, {
        yaw: -0.62,
        pitch: -0.28,
        zoom: 1.08,
        scale: 1,
        cameraDist: 7.2,
        focal: 7.2,
      });

      const W = (p) => [p[0], p[1] + OFFY, p[2]];
      const line3 = (a, b, opts) => scene.addLine(W(a), W(b), opts);
      const arrow3 = (a, b, opts) => scene.addArrow(W(a), W(b), opts);
      const label3 = (p, text, opts) => scene.addLabel(W(p), text, opts);
      const poly3 = (pts, opts) => scene.addPolygon(pts.map(W), opts);
      const FONT_BODY = '600 11.5px "Segoe UI", "Microsoft YaHei", "PingFang SC", sans-serif';
      const FONT_SMALL = '600 10.5px "Segoe UI", "Microsoft YaHei", "PingFang SC", sans-serif';
      const FONT_KEY = '700 12px "Segoe UI", "Microsoft YaHei", "PingFang SC", sans-serif';
      const BG = COL.ink;

      ui.legend(
        legendHost,
        [
          { label: "底面支承 1、2、3（+7）", color: GROUPS.bottom.color },
          { label: "侧面支承 4、5（+8）", color: GROUPS.side.color },
          { label: "端面支承 6（+9）", color: GROUPS.end.color },
          { label: "平移 Tx / Ty / Tz（沿 +x / +y / +z）", color: COL.trans },
          { label: "转动 Rx / Ry / Rz（右手定则绕 +轴）", color: COL.rot },
          { label: "重复约束（过定位）", color: COL.redundant },
        ],
        { inline: true },
      );

      /* ───────────── 控件 ───────────── */

      const presetSeg = ui.segmented(presetHost, {
        options: PRESETS.map((p) => [p.label, p.key]),
        value: state.preset,
        onChange(v) {
          cancelSequence();
          applyPreset(v);
        },
      });

      const chipBtns = {};
      ["bottom", "side", "end"].forEach((group) => {
        const row = document.createElement("div");
        row.className = "sp-support-row";
        const name = document.createElement("span");
        name.className = "sp-group-name";
        name.textContent = GROUPS[group].label;
        row.appendChild(name);
        const holder = document.createElement("span");
        holder.className = "sp-chips";
        SUPPORTS.filter((s) => s.group === group)
          .sort((a, b) => a.id - b.id)
          .forEach((s) => {
            const b = document.createElement("button");
            b.type = "button";
            b.className = "sp-chip" + (s.extra ? " is-extra" : "");
            b.textContent = s.extra ? "+" + s.id : String(s.id);
            b.title = s.tip;
            b.setAttribute("aria-label", `支承点 ${s.id}：${s.tip}`);
            b.setAttribute("aria-pressed", "false");
            b.style.setProperty("--sp-c", GROUPS[group].color);
            b.addEventListener("click", () => {
              cancelSequence();
              state.lastPlaced = null;
              if (state.active.has(s.id)) state.active.delete(s.id);
              else state.active.add(s.id);
              state.preset = matchPreset(state.active) || "custom";
              syncAll();
            });
            chipBtns[s.id] = b;
            holder.appendChild(b);
          });
        row.appendChild(holder);
        supportHost.appendChild(row);
      });

      const rState = ui.readout(readoutHost, { label: "定位状态" });
      const rLimited = ui.readout(readoutHost, { label: "已限制自由度" });
      const rRemain = ui.readout(readoutHost, { label: "剩余自由度" });
      const rRedundant = ui.readout(readoutHost, { label: "多余约束" });

      dofHost.innerHTML = DOF_META.map(
        (d) =>
          `<div class="sp-dof" data-dof="${d.key}" title="${util.esc(d.detail)}"><div class="sp-dof-key">${d.key}<span>${util.esc(d.name)}</span></div><div class="sp-dof-state"></div></div>`,
      ).join("");
      const dofEls = {};
      Array.from(dofHost.children).forEach((el) => {
        dofEls[el.getAttribute("data-dof")] = el;
      });

      ui.toggle(toolsEl, {
        value: true,
        label: "自由度箭头",
        onChange(on) {
          state.showArrows = on;
          build();
        },
      });

      const resetBtn = document.createElement("button");
      resetBtn.type = "button";
      resetBtn.className = "tool-btn";
      resetBtn.textContent = "重置视角";
      resetBtn.setAttribute("aria-label", "重置三维视角");
      resetBtn.addEventListener("click", () => scene.resetView());
      toolsEl.appendChild(resetBtn);

      /* ───────────── 自测（两组：支承组 / 自由度方向） ───────────── */

      let quizGroup = null;
      let quizDof = null;

      function enterQuiz(kind, presetKey, self) {
        cancelSequence();
        state.lastPlaced = null;
        if (quizGroup && quizGroup !== self && quizGroup.active) quizGroup.close();
        if (quizDof && quizDof !== self && quizDof.active) quizDof.close();
        state.quizKind = kind;
        state.quizKey = null;
        state.quizDof = null;
        root.classList.add("is-quizzing");
        applyPreset(presetKey);
      }

      function leaveQuiz() {
        state.quizKind = null;
        state.quizKey = null;
        state.quizDof = null;
        root.classList.remove("is-quizzing");
        syncAll();
      }

      quizGroup = ui.selfTest({
        toolbar: toolsEl,
        stage: stageEl,
        title: "隐藏标注 · 自测",
        prompt:
          "高亮的一组支承限制（或新增限制）了哪些自由度？判定前提：以下按限制全部六个自由度判定；若按具体工序要求，少于6个且满足要求时为不完全定位。",
        items: QUIZ_GROUP_ITEMS,
        onStart() {
          enterQuiz("group", "bottom4", quizGroup);
        },
        onHighlight(item) {
          state.quizKey = item.key;
          build();
        },
        onClear() {
          leaveQuiz();
        },
        onStop() {
          root.classList.remove("is-quizzing");
        },
      });

      quizDof = ui.selfTest({
        toolbar: toolsEl,
        stage: stageEl,
        title: "自由度 · 自测",
        prompt:
          "高亮的方向是哪一个自由度？坐标轴为右手系：x 向右、y 向屏幕内、z 向上；平移箭头沿 +x / +y / +z，转动箭头按右手定则绕 +轴正转。",
        items: QUIZ_DOF_ITEMS,
        onStart() {
          enterQuiz("dof", "standard", quizDof);
        },
        onHighlight(item) {
          state.quizDof = item.key;
          build();
        },
        onClear() {
          leaveQuiz();
        },
        onStop() {
          root.classList.remove("is-quizzing");
        },
      });

      /* ───────────── 动画状态 ───────────── */

      let queue = null; // 待放置的支承点编号；null 表示未在播放序列中
      let placedCount = 0;
      let autoOn = false;
      let rafId = 0;
      let lastAutoAt = 0;
      let destroyed = false;
      const STEP_MS = 720;

      function cancelSequence() {
        queue = null;
        placedCount = 0;
        autoOn = false;
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
        updateStepNote();
        updateAutoBtn();
      }

      function startSequence() {
        let target = null;
        if (state.preset !== "custom" && PRESET_MAP[state.preset]) target = PRESET_MAP[state.preset].ids.slice();
        else target = [...state.active];
        if (!target.length) target = PRESET_MAP.standard.ids.slice();
        // 逐点放置按“先基准确认点 1–6，再附加点 7–9”的编号顺序进行
        target = target.slice().sort((a, b) => a - b);
        queue = target;
        placedCount = 0;
        state.active = new Set();
        state.lastPlaced = null;
      }

      function nextStep() {
        if (!queue || queue.length === 0) startSequence();
        if (!queue || queue.length === 0) return;
        const id = queue.shift();
        state.active.add(id);
        state.lastPlaced = id;
        placedCount += 1;
        lastAutoAt = performance.now();
        syncAll();
      }

      function tick(now) {
        rafId = 0;
        if (!autoOn || destroyed) return;
        if (now - lastAutoAt >= STEP_MS) {
          nextStep();
          if (queue && queue.length === 0) {
            autoOn = false;
          }
        }
        if (autoOn && !destroyed) rafId = requestAnimationFrame(tick);
        updateAutoBtn();
        updateStepNote();
      }

      nextBtn.addEventListener("click", () => {
        if (autoOn) {
          autoOn = false;
          if (rafId) {
            cancelAnimationFrame(rafId);
            rafId = 0;
          }
        }
        nextStep();
        updateAutoBtn();
        updateStepNote();
      });

      autoBtn.addEventListener("click", () => {
        if (autoOn) {
          autoOn = false;
          if (rafId) {
            cancelAnimationFrame(rafId);
            rafId = 0;
          }
          updateAutoBtn();
          updateStepNote();
          return;
        }
        if (!queue || queue.length === 0) startSequence();
        autoOn = true;
        lastAutoAt = 0;
        if (!rafId) rafId = requestAnimationFrame(tick);
        updateAutoBtn();
        updateStepNote();
      });

      /* ───────────── 界面同步 ───────────── */

      function matchPreset(activeSet) {
        const key = [...activeSet].sort((a, b) => a - b).join(",");
        const hit = PRESETS.find((p) => p.ids.slice().sort((a, b) => a - b).join(",") === key);
        return hit ? hit.key : null;
      }

      function applyPreset(key) {
        const p = PRESET_MAP[key];
        if (!p) return;
        state.preset = p.key;
        state.active = new Set(p.ids);
        state.lastPlaced = null;
        presetSeg.set(p.key);
        syncAll();
      }

      function updateAutoBtn() {
        autoBtn.textContent = autoOn ? "暂停播放" : "自动播放";
        autoBtn.classList.toggle("is-active", autoOn);
        autoBtn.setAttribute("aria-pressed", String(autoOn));
      }

      function updateStepNote() {
        if (!queue) {
          stepNoteEl.textContent = autoOn
            ? "自动播放中…"
            : "点“自动播放”或“下一步”，从空夹具开始，把当前方案里的支承点逐个放上去。";
          return;
        }
        const total = placedCount + queue.length;
        let s = `已放置 ${placedCount} / ${total} 个支承点`;
        if (queue.length === 0) s += "，放置完成";
        else if (autoOn) s += "，自动播放中…";
        else s += `，下一个是支承点 ${queue[0]}`;
        stepNoteEl.textContent = s + "。";
      }

      function syncAll() {
        SUPPORTS.forEach((s) => {
          const b = chipBtns[s.id];
          const on = state.active.has(s.id);
          b.classList.toggle("is-on", on);
          b.setAttribute("aria-pressed", String(on));
        });
        presetSeg.set(state.preset);
        const a = analyze(state.active);
        rState.set(a.status, a.tone);
        rLimited.set(`${a.rank} / 6`, a.rank === 6 ? "good" : "warn");
        rRemain.set(`${a.remaining} 项`, a.remaining === 0 ? "good" : "warn");
        rRedundant.set(a.redundancy > 0 ? `${a.redundancy} 个` : "无", a.redundancy > 0 ? "warn" : "good");
        a.dofs.forEach((d) => {
          const el = dofEls[d.key];
          el.classList.remove("is-fixed", "is-free", "is-coupled");
          el.classList.add("is-" + d.state);
          el.querySelector(".sp-dof-state").textContent =
            d.state === "fixed" ? "已限制" : d.state === "free" ? "自由" : "耦合";
        });
        analysisEl.textContent = analysisText(a);
        presetNoteEl.textContent = PRESET_NOTES[state.preset] || PRESET_NOTES.custom;
        updateStepNote();
        updateAutoBtn();
        build();
      }

      /* ───────────── 3D 绘制 ───────────── */

      function addSupportPin(s, mode) {
        const g = GROUPS[s.group];
        const out = V.sub(s.r, V.mul(s.n, PIN));
        let color = g.color;
        let alpha = 1;
        let ringR = 0.086;
        let ringW = 1.8;
        let pinR = 0.05;
        let bright = false;
        let glowColor = g.color;

        if (mode === "dim") alpha = 0.26;
        if (mode === "redundant") color = COL.redundant;
        if (mode === "highlight") {
          color = COL.quiz;
          bright = true;
          pinR = 0.062;
          ringR = 0.108;
          ringW = 2.4;
          glowColor = COL.quiz;
        }
        if (mode === "placed") {
          bright = true;
          pinR = 0.056;
          ringR = 0.1;
          ringW = 2.3;
        }

        if (bright) {
          scene.addCircle(W(s.r), s.n, ringR + 0.055, {
            color: glowColor,
            width: 5,
            alpha: 0.24,
            closed: true,
            segments: 22,
            depthBias: -2.8,
          });
        }
        g3.addCylinder(scene, {
          a: W(out),
          b: W(s.r),
          radius: pinR,
          fill: color,
          segments: 16,
          alpha,
          stroke: mode === "dim" ? "rgba(255,255,255,0.05)" : "rgba(255,255,255,0.14)",
          lineWidth: 0.8,
        });
        scene.addCircle(W(s.r), s.n, ringR, {
          color: bright ? "#fff6d6" : color,
          width: ringW,
          fill: util.rgba(color, dimFill(alpha)),
          alpha,
          closed: true,
          segments: 20,
          depthBias: -2.5,
        });

        if (mode === "redundant") {
          // 重复约束：在支承点外再套一个红色虚线环
          scene.addCircle(W(s.r), s.n, 0.135, {
            color: COL.redundant,
            width: 2,
            alpha: 0.9,
            dash: [4, 3],
            closed: true,
            segments: 24,
            depthBias: -2.7,
          });
        }
      }

      function dimFill(alpha) {
        return alpha < 1 ? 0.5 : 0.95;
      }

      function addSupportNumber(s, mode) {
        const g = GROUPS[s.group];
        const out = V.sub(s.r, V.mul(s.n, PIN));
        const lp = V.add(V.sub(out, V.mul(s.n, 0.14)), [0, 0.02, 0]);
        label3(lp, String(s.id), {
          color: mode === "redundant" ? COL.redundant : g.color,
          bg: BG,
          border: util.rgba(mode === "redundant" ? COL.redundant : g.color, 0.3),
          font: FONT_KEY,
          depthBias: -9,
          padX: 6,
          padY: 3,
        });
      }

      function addFaceOutline(face, strong) {
        let pts;
        let color = COL.quiz;
        if (face === "bottom") {
          pts = [
            [-A / 2, 0, -B / 2],
            [A / 2, 0, -B / 2],
            [A / 2, 0, B / 2],
            [-A / 2, 0, B / 2],
          ];
        } else if (face === "side") {
          pts = [
            [A / 2 + 0.006, 0, -B / 2],
            [A / 2 + 0.006, 0, B / 2],
            [A / 2 + 0.006, H, B / 2],
            [A / 2 + 0.006, H, -B / 2],
          ];
        } else {
          pts = [
            [-A / 2, 0, B / 2 + 0.006],
            [A / 2, 0, B / 2 + 0.006],
            [A / 2, H, B / 2 + 0.006],
            [-A / 2, H, B / 2 + 0.006],
          ];
        }
        for (let i = 0; i < pts.length; i++) {
          const a = pts[i];
          const b = pts[(i + 1) % pts.length];
          if (strong) {
            line3(a, b, { color, width: 11, alpha: 0.2, depthBias: -4.6 });
            line3(a, b, { color: "#fff6d6", width: 3.2, alpha: 0.95, depthBias: -5 });
            line3(a, b, { color, width: 5.6, alpha: 0.25, depthBias: -4.8 });
          } else {
            line3(a, b, { color, width: 1.6, alpha: 0.6, depthBias: -1.5 });
          }
        }
      }

      function drawTranslation(def, highlight, withLabel) {
        const color = highlight ? COL.quiz : COL.trans;
        if (highlight) {
          arrow3(def.from, def.to, { color: "#ffe7a3", width: 12, alpha: 0.2, depthBias: -8.2 });
          arrow3(def.from, def.to, { color, width: 4.2, arrowHead: 12, depthBias: -8.6 });
        } else {
          arrow3(def.from, def.to, { color, width: 2.5, arrowHead: 10, alpha: 0.95, depthBias: -6 });
        }
        if (withLabel) {
          label3(def.labelAt, def.text, {
            color: highlight ? COL.quiz : COL.trans,
            bg: BG,
            border: util.rgba(COL.trans, 0.3),
            font: FONT_KEY,
            depthBias: -9,
            padX: 6,
            padY: 3,
          });
        }
      }

      function drawRotation(def, highlight, withLabel) {
        const color = highlight ? COL.quiz : COL.rot;
        const pts = g3.circlePoints(W(def.center), def.axis, def.radius, 36, def.start, def.sweep);
        if (highlight) {
          scene.addPath(pts, { color: "#ffe7a3", width: 13, alpha: 0.22, depthBias: -8.2 });
          scene.addPath(pts, { color, width: 4.4, alpha: 1, depthBias: -8.6 });
        } else {
          scene.addPath(pts, { color, width: 2.5, alpha: 0.95, depthBias: -6 });
        }
        // 弧末端的箭头
        const a = pts[pts.length - 2];
        const b = pts[pts.length - 1];
        const t = V.norm(V.sub(b, a));
        scene.addArrow(V.sub(b, V.mul(t, 0.05)), V.add(b, V.mul(t, 0.17)), {
          color,
          width: highlight ? 4.2 : 2.5,
          arrowHead: highlight ? 12 : 10,
          depthBias: highlight ? -8.8 : -6.2,
        });
        if (withLabel) {
          label3(def.labelAt, def.text, {
            color: highlight ? COL.quiz : COL.rot,
            bg: BG,
            border: util.rgba(COL.rot, 0.3),
            font: FONT_KEY,
            depthBias: -9,
            padX: 6,
            padY: 3,
          });
        }
      }

      /* 左下角右手系坐标三轴参考（随视角旋转）：
         x = 画面 +x（右），y = 画面 −z（向屏幕内），z = 画面 +y（上）。 */
      function drawAxes() {
        const o = [-1.52, -0.34, 1.0]; // 画面坐标；位于工件左下方的空白处
        const L = 0.46;
        const axisColor = "#f4ecd9";
        const axes = [
          { d: [1, 0, 0], text: "x" },
          { d: [0, 0, -1], text: "y" }, // 教材 +y = 画面 −z，向屏幕内
          { d: [0, 1, 0], text: "z" }, // 教材 +z = 画面 +y，向上
        ];
        axes.forEach((ax) => {
          arrow3(o, V.add(o, V.mul(ax.d, L)), {
            color: axisColor,
            width: 2.2,
            arrowHead: 9,
            alpha: 0.88,
            depthBias: -6.4,
          });
          label3(V.add(o, V.mul(ax.d, L + 0.13)), ax.text, {
            color: axisColor,
            bg: BG,
            border: "rgba(244,236,217,0.22)",
            font: FONT_KEY,
            depthBias: -9,
            padX: 5,
            padY: 2,
          });
        });
        label3(V.add(o, [-0.27, 0.04, 0]), "右手系", {
          color: "rgba(244,236,217,0.72)",
          bg: BG,
          border: "rgba(244,236,217,0.16)",
          font: FONT_SMALL,
          depthBias: -9,
          padX: 5,
          padY: 2,
        });
      }

      function build() {
        scene.clear();
        const a = analyze(state.active);
        const kind = state.quizKind;
        const gKey = kind === "group" ? state.quizKey : null;
        const dKey = kind === "dof" ? state.quizDof : null;
        const labelsOn = !kind;
        const hiSupports = gKey ? QUIZ_GROUP_SUPPORTS[gKey] || [] : [];

        /* 工件（长方体） */
        g3.addBox(scene, {
          center: W([0, H / 2, 0]),
          size: [A, H, B],
          fill: "#8fa39b",
          fills: {
            top: "#b9cbc4",
            bottom: "#7f938c",
            front: "#a9bbb3",
            back: "#6f827c",
            left: "#8b9e97",
            right: "#b3c5bd",
          },
          stroke: "rgba(244,236,217,0.24)",
          lineWidth: 1.2,
          alpha: 1,
          shade: false,
        });

        /* 支承钉与支承点 */
        SUPPORTS.forEach((s) => {
          if (!state.active.has(s.id)) return;
          let mode = "normal";
          if (kind === "group") mode = hiSupports.includes(s.id) ? "highlight" : "dim";
          else if (a.redundant.has(s.id)) mode = "redundant";
          else if (state.lastPlaced === s.id) mode = "placed";
          addSupportPin(s, mode);
          if (labelsOn) addSupportNumber(s, mode);
        });

        /* 支承组自测：高亮所在定位面 */
        if (kind === "group" && gKey) {
          const face = QUIZ_GROUP_FACE[gKey];
          if (face) addFaceOutline(face, true);
        }

        /* 自由度箭头 */
        if (kind === "dof") {
          if (dKey && TRANS[dKey]) drawTranslation(TRANS[dKey], true, false);
          if (dKey && ROT[dKey]) drawRotation(ROT[dKey], true, false);
        } else if (!kind) {
          // 组自测时不画自由度箭头，避免抢走注意力
          if (state.showArrows) {
            ["Tx", "Ty", "Tz"].forEach((k) => drawTranslation(TRANS[k], false, true));
            ["Rx", "Ry", "Rz"].forEach((k) => drawRotation(ROT[k], false, true));
          }
        }

        /* 右手系坐标三轴参考 */
        drawAxes();

        /* 普通标注（自测时全部隐藏） */
        if (labelsOn) {
          label3([0.22, 0.012, 0.1], "底面 xOy", {
            color: GROUPS.bottom.color,
            bg: BG,
            border: util.rgba(GROUPS.bottom.color, 0.32),
            font: FONT_BODY,
            depthBias: -9,
          });
          label3([A / 2 + 0.02, H * 0.82, 0], "侧面 yOz", {
            color: GROUPS.side.color,
            bg: BG,
            border: util.rgba(GROUPS.side.color, 0.32),
            font: FONT_BODY,
            depthBias: -9,
          });
          // 放在端面偏右下处，给上方指向屏幕内的 y·Ty 箭头与标签让位
          label3([A / 2 - 0.25, H * 0.55, B / 2 + 0.02], "端面 xOz", {
            color: GROUPS.end.color,
            bg: BG,
            border: util.rgba(GROUPS.end.color, 0.32),
            font: FONT_BODY,
            depthBias: -9,
          });
          label3([0, H * 0.28, B / 2 + 0.015], "工件", {
            color: "#eef5f2",
            bg: BG,
            border: "rgba(238,245,242,0.2)",
            font: FONT_BODY,
            depthBias: -9,
          });
        }

        scene.render();
      }

      /* ───────────── 启动与销毁 ───────────── */

      syncAll();

      return {
        destroy() {
          destroyed = true;
          autoOn = false;
          if (rafId) {
            cancelAnimationFrame(rafId);
            rafId = 0;
          }
          try {
            if (quizGroup && typeof quizGroup.close === "function") quizGroup.close();
            if (quizDof && typeof quizDof.close === "function") quizDof.close();
          } catch (err) {
            /* 忽略清理异常 */
          }
          try {
            c.destroy();
          } catch (err) {
            /* 忽略清理异常 */
          }
        },
      };
    },
  });
})();
