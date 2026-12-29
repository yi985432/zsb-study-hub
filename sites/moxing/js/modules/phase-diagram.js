/*!
 * 铁碳合金相图 · 交互模型
 * 依据《机械工程基础》（第 5 版）§1-3 铁碳合金及其相图（教材第 15–19 页，图 1-8 在第 16 页）。
 * 相图取简化后的 Fe–Fe3C 相图；包晶区按常用 Fe–Fe3C 相图补画（H、J、B 点）。
 * 纯原生实现，可离线运行。
 */
(function () {
  "use strict";

  /* ───────────────────────── 相图特性点（w_C / %，T / °C） ───────────────────────── */
  const PT = {
    A: [0, 1538],
    B: [0.53, 1495],
    H: [0.09, 1495],
    J: [0.17, 1495],
    N: [0, 1394],
    D: [6.69, 1227],
    E: [2.11, 1148],
    C: [4.3, 1148],
    F: [6.69, 1148],
    G: [0, 912],
    S: [0.77, 727],
    P: [0.0218, 727],
    K: [6.69, 727],
    Q: [0.0008, 20],
  };
  const C_MAX = 6.69;
  const T_MIN = 20;
  const T_MAX = 1600;
  const T_TOP = 1600;
  const T_A1 = 727;
  const T_EUT = 1148;
  const T_PERI = 1495;

  /* ───────────────────────── 相图区多边形 ───────────────────────── */
  const POLY = {
    L: [[0, T_TOP], PT.A, PT.B, PT.C, PT.D, [6.69, T_TOP]],
    Ldelta: [PT.A, PT.B, PT.H],
    delta: [PT.A, PT.H, PT.N],
    deltaGamma: [PT.H, PT.J, PT.N],
    Lgamma: [PT.B, PT.C, PT.E, PT.J],
    gamma: [PT.N, PT.J, PT.E, PT.S, PT.G],
    Lcem: [PT.C, PT.D, PT.F],
    gammaCem: [PT.E, PT.S, [2.11, T_A1]],
    alphaGamma: [PT.G, PT.P, PT.S],
    alpha: [PT.G, PT.P, PT.Q, [0, 20]],
    austCemLd: [PT.E, PT.C, [4.3, T_A1], [2.11, T_A1]],
    cemLd: [PT.C, PT.F, PT.K, [4.3, T_A1]],
    F: [[0, 20], [0.0218, 20], [0.0218, T_A1], [0, T_A1]],
    FP: [[0.0218, 20], [0.77, 20], [0.77, T_A1], [0.0218, T_A1]],
    PCem: [[0.77, 20], [2.11, 20], [2.11, T_A1], [0.77, T_A1]],
    PCemLdP: [[2.11, 20], [4.3, 20], [4.3, T_A1], [2.11, T_A1]],
    CemLdP: [[4.3, 20], [6.69, 20], [6.69, T_A1], [4.3, T_A1]],
  };

  const REGION_FILLS = [
    ["L", POLY.L, "rgba(107,199,232,0.10)"],
    ["Ldelta", POLY.Ldelta, "rgba(93,214,176,0.10)"],
    ["delta", POLY.delta, "rgba(93,214,176,0.18)"],
    ["deltaGamma", POLY.deltaGamma, "rgba(214,196,140,0.16)"],
    ["Lgamma", POLY.Lgamma, "rgba(255,166,110,0.12)"],
    ["gamma", POLY.gamma, "rgba(255,122,69,0.19)"],
    ["Lcem", POLY.Lcem, "rgba(255,209,102,0.09)"],
    ["gammaCem", POLY.gammaCem, "rgba(255,170,120,0.12)"],
    ["alphaGamma", POLY.alphaGamma, "rgba(233,223,200,0.13)"],
    ["alpha", POLY.alpha, "rgba(233,223,200,0.24)"],
    ["austCemLd", POLY.austCemLd, "rgba(255,138,140,0.10)"],
    ["cemLd", POLY.cemLd, "rgba(255,209,102,0.09)"],
    ["F", POLY.F, "rgba(233,223,200,0.20)"],
    ["FP", POLY.FP, "rgba(93,214,176,0.11)"],
    ["PCem", POLY.PCem, "rgba(182,156,255,0.14)"],
    ["PCemLdP", POLY.PCemLdP, "rgba(255,154,181,0.12)"],
    ["CemLdP", POLY.CemLdP, "rgba(255,209,102,0.09)"],
  ];

  /* ───────────────────────── 相区名称与说明 ─────────────────────────
   * kind 用于区分“相（区）”与“组织组成物（混合组织）”：
   *   phase = 单相或两相区（相）；org = 组织组成物（P、Ld、Ld′ 为混合组织）；
   *   mix = 按教材图示把相与组织组成物并列（A+Fe₃CⅡ+Ld、Fe₃CⅠ+Ld）；
   *   line = 特性线。
   * 所有文字都与 regionOf()/stateAt() 的判定以及冷却路径共用同一组相界。 */
  const INFO = {
    L: {
      short: "液相 L",
      kind: "phase",
      tone: "blue",
      note: "温度高于液相线，合金全部为液相。缓慢冷却到液相线时开始结晶。",
    },
    "L+delta": {
      short: "液相 + δ",
      kind: "phase",
      tone: "blue",
      note: "液相和高温铁素体 δ 共存。含碳量低于 0.09% 时，液相在 A–H 线上耗尽。只有在 H、B 两端点之间，冷至 1495 °C 时才同时有液相和 δ 参与包晶反应。",
    },
    delta: {
      short: "δ 铁素体",
      kind: "phase",
      tone: "blue",
      note: "碳溶于 δ-Fe 中的固溶体（高温铁素体），w_C≤0.09% 的合金在高温可呈单相 δ；继续冷却将发生 δ→A 同素异构转变。",
    },
    "delta+gamma": {
      short: "δ + 奥氏体",
      kind: "phase",
      tone: "accent",
      note: "δ 铁素体与奥氏体共存。含碳量低于 0.09% 的低碳合金可由单相 δ 区进入这里。含碳量在 0.09% 与 0.17% 之间的合金包晶后也进入这里。继续冷却，δ 在 N–J 线上转变完毕。",
    },
    "L+gamma": {
      short: "液相 + 奥氏体",
      kind: "phase",
      tone: "accent",
      note: "液相中结晶出奥氏体 A。本区中，含碳量大于 2.11% 且小于 4.30% 的合金冷至 1148 °C 时仍有液相，发生共晶反应。1.20%C 合金在 J–E 固相线上已耗尽液相，不形成莱氏体。",
    },
    gamma: {
      short: "奥氏体 A",
      kind: "phase",
      tone: "accent",
      note: "碳溶于 γ-Fe 中的固溶体，硬度较低（约 170–200 HBW）、塑性好，是锻造和淬火加热所需的组织。",
    },
    "L+Fe3C_I": {
      short: "液相 + Fe₃CⅠ",
      kind: "phase",
      tone: "warn",
      note: "在 4.30% 与 6.69% 之间，液相先析出一次渗碳体，冷到 1148 °C 时剩余液相发生共晶反应。6.69% 是 Fe₃C 化合物端点，按图示在 D 点凝固，无共晶组织。",
    },
    "gamma+Fe3C_II": {
      short: "奥氏体 + Fe₃CⅡ",
      kind: "phase",
      tone: "accent",
      note: "奥氏体冷却时沿晶界析出二次渗碳体 Fe₃CⅡ（w_C≈0.77%–2.11%）；降至 727 °C 时奥氏体发生共析反应生成珠光体。Fe₃CⅡ 是相，珠光体 P 是混合组织（组织组成物）。",
    },
    "alpha+gamma": {
      short: "铁素体 + 奥氏体",
      kind: "phase",
      tone: "good",
      note: "先共析铁素体 F 从奥氏体中析出并逐渐增多（w_C≈0.0218%–0.77%）；727 °C 时剩余奥氏体发生共析反应转变为珠光体 P。",
    },
    alpha: {
      short: "铁素体 F",
      kind: "phase",
      tone: "good",
      note: "碳溶于 α-Fe 中的固溶体。727 °C 时最大溶碳量为 0.0218%，强度、硬度低（约 80 HBW），塑性、韧性好。",
    },
    "A+Fe3C_II+Ld": {
      short: "奥氏体 + Fe₃CⅡ + Ld",
      kind: "mix",
      tone: "warn",
      note: "亚共晶白口铸铁（w_C≈2.11%–4.30%）：初生奥氏体 + 二次渗碳体 Fe₃CⅡ + 莱氏体 Ld。这里 A、Fe₃CⅡ 是相，Ld（奥氏体与渗碳体的共晶混合物）是组织组成物，不是单相；本模型按教材图示把相与组织组成物并列标出。",
    },
    Ld: {
      short: "莱氏体 Ld",
      kind: "org",
      tone: "warn",
      note: "莱氏体 Ld 是 1148 °C 共晶反应的产物，为奥氏体与渗碳体的共晶机械混合物（组织组成物，不是单相），平均含碳量 4.3%。",
    },
    "Fe3C_I+Ld": {
      short: "Fe₃CⅠ + 莱氏体 Ld",
      kind: "mix",
      tone: "warn",
      note: "过共晶白口铸铁（w_C≈4.30%–6.69%）：一次渗碳体 Fe₃CⅠ + 莱氏体 Ld。Fe₃CⅠ 是相，Ld 是共晶混合组织（组织组成物）。",
    },
    F: {
      short: "铁素体 F",
      kind: "phase",
      tone: "good",
      note: "w_C<0.0218% 时低于 727 °C 为铁素体 F（工业纯铁含极少量三次渗碳体 Fe₃CⅢ）；w_C=0 的纯铁端点是纯铁素体，不含渗碳体。",
    },
    "F+P": {
      short: "铁素体 + 珠光体",
      kind: "org",
      tone: "good",
      note: "亚共析钢（w_C≈0.0218%–0.77%）缓慢冷却后的室温组织组成物：先共析铁素体 F + 珠光体 P（珠光体是铁素体与渗碳体的片层状混合组织）。",
    },
    P: {
      short: "珠光体 P",
      kind: "org",
      tone: "good",
      note: "珠光体 P 是铁素体片与渗碳体片相间的机械混合物（组织组成物，不是单相），平均含碳量 0.77%，硬度约 180 HBW，存在于 727 °C 以下。",
    },
    "P+Fe3C_II": {
      short: "珠光体 + Fe₃CⅡ",
      kind: "org",
      tone: "good",
      note: "过共析钢（w_C≈0.77%–2.11%）缓慢冷却后的室温组织组成物：珠光体 P + 二次渗碳体 Fe₃CⅡ（常沿晶界呈网状分布）。",
    },
    "P+Fe3C_II+Ld_prime": {
      short: "珠光体 + Fe₃CⅡ + Ld′",
      kind: "org",
      tone: "good",
      note: "亚共晶白口铸铁的室温组织组成物：珠光体 P + 二次渗碳体 Fe₃CⅡ + 变态莱氏体 Ld′。",
    },
    Ld_prime: {
      short: "变态莱氏体 Ld′",
      kind: "org",
      tone: "warn",
      note: "变态莱氏体 Ld′ 是 727 °C 以下由珠光体与渗碳体组成的机械混合物（组织组成物），硬而脆（>60 HRC）。",
    },
    "Fe3C_I+Ld_prime": {
      short: "Fe₃CⅠ + 变态莱氏体 Ld′",
      kind: "org",
      tone: "warn",
      note: "过共晶白口铸铁（w_C≈4.30%–6.69%）的室温组织组成物：一次渗碳体 Fe₃CⅠ + 变态莱氏体 Ld′。",
    },
    Fe3C: {
      short: "渗碳体 Fe₃C",
      kind: "phase",
      tone: "warn",
      note: "铁与碳形成的化合物 Fe₃C（w_C=6.69%，Fe–Fe₃C 相图的化合物端点）；硬度约 64 HRC，塑性和韧性几乎为零。6.69% 端点处不形成莱氏体，也不属于过共晶白口铸铁组织。",
    },
    A1: {
      short: "共析线 A1（727 °C）",
      kind: "line",
      tone: "warn",
      note: "共析线 PSK（A1 线，727 °C）：奥氏体冷却到该线时发生共析反应 A(0.77%C)→F+Fe₃C，产物为珠光体 P（混合组织，组织组成物）。w_C=6.69% 的 Fe₃C 端点没有奥氏体，不经过共析反应。",
    },
    eutectic: {
      short: "共晶线（1148 °C）",
      kind: "line",
      tone: "warn",
      note: "共晶线 ECF（1148 °C）：只有冷却到该线时仍有剩余液相的合金（w_C 约 2.11%–6.69%，两个端点除外）才发生共晶反应 L(4.3%C)→A(2.11%C)+Fe₃C，产物为莱氏体 Ld（组织组成物，奥氏体与渗碳体的共晶混合物）。",
    },
    peritectic: {
      short: "包晶线（1495 °C）",
      kind: "line",
      tone: "warn",
      note: "包晶反应 L(0.53%C)＋δ(0.09%C) → A(0.17%C)。在 H、B 两端点之间，反应后随含碳量由低到高分别为 δ＋A、A（恰为 0.17%）、L＋A。H、B 端点各有一种反应物的量为零。",
    },
  };

  /* 组织组成物（混合组织）与“相 + 组织组成物并列”的区域，用于读数后缀 */
  const ORG_KEYS = new Set(["Ld", "Ld_prime", "F+P", "P", "P+Fe3C_II", "P+Fe3C_II+Ld_prime", "Fe3C_I+Ld_prime"]);
  const MIX_KEYS = new Set(["A+Fe3C_II+Ld", "Fe3C_I+Ld"]);
  function stateText(key) {
    const info = INFO[key];
    if (!info) return key;
    if (ORG_KEYS.has(key)) return info.short + "（组织）";
    if (MIX_KEYS.has(key)) return info.short + "（相+Ld）";
    return info.short;
  }

  /* 冷却路径上使用的简写 */
  const PATH_SYM = {
    L: "L",
    "L+delta": "L+δ",
    delta: "δ",
    "delta+gamma": "δ+A",
    "L+gamma": "L+A",
    gamma: "A",
    "L+Fe3C_I": "L+Fe₃CⅠ",
    "gamma+Fe3C_II": "A+Fe₃CⅡ",
    "alpha+gamma": "A+F",
    alpha: "F",
    "A+Fe3C_II+Ld": "A+Fe₃CⅡ+Ld",
    "Fe3C_I+Ld": "Fe₃CⅠ+Ld",
    F: "F",
    "F+P": "F+P",
    P: "P",
    "P+Fe3C_II": "P+Fe₃CⅡ",
    "P+Fe3C_II+Ld_prime": "P+Fe₃CⅡ+Ld′",
    Ld: "Ld",
    Ld_prime: "Ld′",
    "Fe3C_I+Ld_prime": "Fe₃CⅠ+Ld′",
    Fe3C: "Fe₃C",
  };

  /* 特性线（画线、自测高亮、文字路径共用同一组端点） */
  const LINE_SPECS = {
    A1: { T: T_A1, c0: PT.P[0], c1: PT.K[0] },
    eutectic: { T: T_EUT, c0: PT.E[0], c1: PT.F[0] },
    peritectic: { T: T_PERI, c0: PT.H[0], c1: PT.B[0] },
  };

  /* ───────────────────────── 基本计算 ───────────────────────── */
  function clamp(v, a, b) {
    return Math.max(a, Math.min(b, v));
  }
  function hash(n) {
    const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
    return x - Math.floor(x);
  }
  function pointInPoly(x, y, poly) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const xi = poly[i][0], yi = poly[i][1];
      const xj = poly[j][0], yj = poly[j][1];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  }
  function liq(c) {
    if (c <= PT.B[0]) return PT.A[1] + ((PT.B[1] - PT.A[1]) * c) / PT.B[0];
    if (c <= PT.C[0]) return PT.B[1] + ((PT.C[1] - PT.B[1]) * (c - PT.B[0])) / (PT.C[0] - PT.B[0]);
    return PT.C[1] + ((PT.D[1] - PT.C[1]) * (c - PT.C[0])) / (PT.D[0] - PT.C[0]);
  }
  function cA3(T) {
    return clamp((0.77 * (912 - T)) / (912 - 727), 0, 0.77);
  }
  function cAcm(T) {
    return 0.77 + (1.34 * (T - 727)) / (1148 - 727);
  }
  function cGP(T) {
    return (0.0218 * (912 - T)) / (912 - 727);
  }
  /* 按 (w_C, T) 判定相区 */
  function regionOf(c, T) {
    c = clamp(c, 0, C_MAX);
    // 端点按恒温转变完成后显示。
    if (c >= 6.6895) return T > PT.D[1] ? "L" : "Fe3C";
    if (Math.abs(T - T_PERI) < 1e-8) {
      if (Math.abs(c - PT.H[0]) < 1e-8) return "delta";
      if (Math.abs(c - PT.B[0]) < 1e-8) return "L";
    }
    if (Math.abs(T - T_EUT) < 1e-8 && Math.abs(c - PT.E[0]) < 1e-8) return "gamma";
    if (T > liq(c) + 1e-9) return "L";
    /* 727 °C 及以下：直接按含碳量给出室温（或 727 °C 以下）组织 */
    if (T <= 727 + 1e-9) {
      if (c < 0.0218 - 1e-9) return "alpha"; // 铁素体（α）；不能用另一个键，否则纯铁冷却路径会虚构出 727 °C 转变
      if (c < 0.77 - 0.0003) return "F+P";
      if (c < 0.77 + 0.0003) return "P";
      if (c <= 2.11 + 0.0003) return "P+Fe3C_II";
      if (c < 4.3 - 0.0004) return "P+Fe3C_II+Ld_prime";
      if (c < 4.3 + 0.0004) return "Ld_prime";
      return "Fe3C_I+Ld_prime";
    }
    if (c <= 0.0006) {
      if (T > 1394) return "delta";
      if (T > 912) return "gamma";
      return "alpha";
    }
    if (Math.abs(c - 4.3) < 0.0004) {
      return T > 1148 ? "L" : "Ld";
    }
    if (Math.abs(c - 2.11) < 0.0004) {
      // E 点（2.11%C）：1148 °C 以下为奥氏体 + 二次渗碳体，1148 °C 以上按常规相区判断
      if (T < 1148) return "gamma+Fe3C_II";
    }
    if (T > 1495) {
      if (pointInPoly(c, T, POLY.Ldelta)) return "L+delta";
    }
    if (pointInPoly(c, T, POLY.delta)) return "delta";
    if (pointInPoly(c, T, POLY.deltaGamma)) return "delta+gamma";
    if (pointInPoly(c, T, POLY.Lgamma)) return "L+gamma";
    if (pointInPoly(c, T, POLY.Lcem)) return "L+Fe3C_I";
    if (pointInPoly(c, T, POLY.gamma)) return "gamma";
    if (pointInPoly(c, T, POLY.gammaCem)) return "gamma+Fe3C_II";
    if (pointInPoly(c, T, POLY.alphaGamma)) return "alpha+gamma";
    if (pointInPoly(c, T, POLY.alpha)) return "alpha";
    if (pointInPoly(c, T, POLY.austCemLd)) return "A+Fe3C_II+Ld";
    if (pointInPoly(c, T, POLY.cemLd)) return "Fe3C_I+Ld";
    return "gamma";
  }

  /* 当前状态（在特性线上时返回特殊的"线"状态） */
  function stateAt(c, T) {
    T = clamp(T, T_MIN, T_MAX);
    if (c > PT.P[0] && c < 6.6895) {
      if (Math.abs(T - T_A1) < 0.75) return { key: "A1", info: INFO.A1 };
      if (c > PT.E[0] && Math.abs(T - T_EUT) < 0.75) return { key: "eutectic", info: INFO.eutectic };
      if (c > PT.H[0] && c < PT.B[0] && Math.abs(T - T_PERI) < 0.75) return { key: "peritectic", info: INFO.peritectic };
    }
    const key = regionOf(c, T);
    return { key, info: INFO[key] || INFO.gamma };
  }
  function microKey(C, T) {
    const st = stateAt(C, T);
    const shift = st.key === "A1" || st.key === "eutectic" || st.key === "peritectic" ? 1.6 : 0;
    return regionOf(C, Math.max(T_MIN, T - shift));
  }

  /* 铁碳合金分类 */
  function classOf(c) {
    if (c < 0.0005) return { name: "纯铁 Fe（w_C = 0 端点）", group: "endpoint" };
    if (c < 0.0218) return { name: "工业纯铁", group: "iron" };
    if (Math.abs(c - 0.77) < 0.0004) return { name: "共析钢", group: "steel" };
    if (c < 0.77) return { name: "亚共析钢", group: "steel" };
    if (c <= 2.11 + 0.0004) return { name: "过共析钢", group: "steel" };
    if (Math.abs(c - 4.3) < 0.0004) return { name: "共晶白口铸铁", group: "cast" };
    if (c < 4.3) return { name: "亚共晶白口铸铁", group: "cast" };
    if (c >= 6.6895) return { name: "渗碳体 Fe₃C（w_C = 6.69% 端点）", group: "endpoint" };
    return { name: "过共晶白口铸铁", group: "cast" };
  }

  /* 缓慢冷却到室温后的组织（室温状态由 regionOf(c, 20) 判定，与相图同一套规则；
   * 质量分数按杠杆定律估算，取整，仅作示意） */
  function rtInfo(c) {
    const key = regionOf(c, T_MIN);
    if (key === "Fe3C") {
      return {
        key,
        short: "Fe₃C",
        detail: "渗碳体 Fe₃C（100%）；Fe–Fe₃C 图的化合物端点，不属于过共晶白口铸铁组织，也不含莱氏体",
      };
    }
    if (key === "F" || key === "alpha") {
      return c < 0.0005
        ? { key, short: "F", detail: "纯铁素体 F（w_C = 0；纯铁端点，不含渗碳体）" }
        : { key, short: "F", detail: "铁素体 F（工业纯铁，含极少量三次渗碳体 Fe₃CⅢ）" };
    }
    if (key === "F+P") {
      const p = ((c - 0.0218) / (0.77 - 0.0218)) * 100;
      return { key, short: "F + P", p, detail: `铁素体约 ${Math.round(100 - p)}% · 珠光体约 ${Math.round(p)}%` };
    }
    if (key === "P") return { key, short: "P", detail: "珠光体 P（100%，混合组织）" };
    if (key === "P+Fe3C_II") {
      const f = ((c - 0.77) / (6.69 - 0.77)) * 100;
      return { key, short: "P + Fe₃CⅡ", detail: `珠光体约 ${Math.round(100 - f)}% · 二次渗碳体约 ${Math.round(f)}%` };
    }
    if (key === "Ld_prime") return { key, short: "Ld′", detail: "变态莱氏体 Ld′（100%，混合组织）" };
    if (key === "P+Fe3C_II+Ld_prime") {
      const ld = (c - 2.11) / (4.3 - 2.11);
      const prim = 1 - ld;
      const p = prim * 0.774 * 100;
      const f = prim * 0.226 * 100;
      return {
        key,
        short: "P + Fe₃CⅡ + Ld′",
        detail: `珠光体约 ${Math.round(p)}% · 二次渗碳体约 ${Math.round(f)}% · 变态莱氏体约 ${Math.round(ld * 100)}%`,
      };
    }
    if (key === "Fe3C_I+Ld_prime") {
      const fi = ((c - 4.3) / (6.69 - 4.3)) * 100;
      return { key, short: "Fe₃CⅠ + Ld′", detail: `一次渗碳体约 ${Math.round(fi)}% · 变态莱氏体约 ${Math.round(100 - fi)}%` };
    }
    return { key, short: INFO[key] ? INFO[key].short : key, detail: "" };
  }

  function coolStart(c) {
    return Math.min(T_MAX, Math.ceil((liq(c) + 50) / 10) * 10);
  }

  /* 取成分竖线与各相界的交点，在相邻交点之间判定相区。
   * 逐度取样会漏掉共晶点或包晶点附近宽度不足 1 °C 的两相区。 */
  function coolingTrail(c) {
    c = Math.round(clamp(c, 0, C_MAX) * 100) / 100;
    const levels = new Set([T_TOP, T_MIN, T_PERI, T_EUT, T_A1]);
    for (const poly of Object.values(POLY)) {
      poly.forEach(([x, y], i) => {
        const [u, v] = poly[(i + 1) % poly.length];
        if (x === u || c < Math.min(x, u) || c > Math.max(x, u)) return;
        levels.add(+(y + (c - x) * (v - y) / (u - x)).toFixed(8));
      });
    }
    const temps = [...levels].sort((a, b) => b - a), out = [];
    function add(key, T) {
      if (!out.length || out[out.length - 1].key !== key) out.push({key, T});
    }
    for (let i = 0; i + 1 < temps.length; i++) {
      const t = temps[i];
      if (t === T_PERI || t === T_EUT || t === T_A1) {
        const key = stateAt(c, t).key;
        if (["peritectic", "eutectic", "A1"].includes(key) || (t === T_PERI && c === PT.H[0]) || (t === T_EUT && c === PT.E[0])) add(key, t);
      }
      add(regionOf(c, (t + temps[i + 1]) / 2), t);
    }
    return out;
  }
  const TRAIL_CACHE = new Map();
  function trailOf(c) {
    const key = Math.round(clamp(c, 0, C_MAX) * 100) / 100;
    if (!TRAIL_CACHE.has(key)) TRAIL_CACHE.set(key, coolingTrail(key));
    return TRAIL_CACHE.get(key);
  }
  function stepText(key) {
    if (key === "peritectic") return "包晶线（1495 °C）";
    if (key === "eutectic") return "共晶线（1148 °C）";
    if (key === "A1") return "共析线 A1（727 °C）";
    return PATH_SYM[key] || (INFO[key] ? INFO[key].short : key);
  }
  function coolingPath(c) {
    const cc = Math.round(c * 100) / 100;
    let text = trailOf(cc).map((s) => stepText(s.key)).join(" → ");
    if (cc < 0.0005) {
      text += "（纯铁：912 °C 发生 γ→α 同素异构转变；室温为纯铁素体，不含渗碳体）";
    } else if (cc >= 6.6895) {
      text += "（按本图 D 点，1227 °C 凝固为 Fe₃C，不生成莱氏体或珠光体）";
    } else if (cc < 0.0218) {
      text += "（工业纯铁：室温为铁素体，含极少量三次渗碳体 Fe₃CⅢ，不含珠光体）";
    }
    return text;
  }
  /* 相图上的空心交点：与路径同源，仅合并相差 ≤1.5 °C 的“特性线 + 下一相区”两步 */
  function crossingDots(c) {
    const dots = [];
    trailOf(c).forEach((s, i) => {
      if (i === 0) return;
      if (dots.length && Math.abs(dots[dots.length - 1] - s.T) <= 1e-7) return;
      dots.push(s.T);
    });
    return dots;
  }

  /* ───────────────────────── 自测条目 ─────────────────────────
   * 高亮区域取自与相区填色相同的 POLY；高亮线取自 LINE_SPECS；
   * 答案说明取自 INFO 的同一段 note（与读数、相区说明同一套判定）。 */
  const QUIZ_REGION_POLY = {
    gamma: POLY.gamma,
    "alpha+gamma": POLY.alphaGamma,
    "gamma+Fe3C_II": POLY.gammaCem,
    "L+gamma": POLY.Lgamma,
    "F+P": POLY.FP,
  };
  const QUIZ_DEFS = [
    { key: "q_gamma", region: "gamma", label: "奥氏体单相区 A（相区）" },
    { key: "q_ag", region: "alpha+gamma", label: "铁素体 + 奥氏体两相区 F + A" },
    { key: "q_gcem", region: "gamma+Fe3C_II", label: "奥氏体 + 二次渗碳体两相区 A + Fe₃CⅡ" },
    { key: "q_lg", region: "L+gamma", label: "液相 + 奥氏体两相区 L + A" },
    { key: "q_fp", region: "F+P", label: "铁素体 + 珠光体（亚共析钢缓冷室温组织组成物）" },
    { key: "q_a1", line: "A1", label: "共析线 PSK（A1，727 °C）" },
    { key: "q_eut", line: "eutectic", label: "共晶线 ECF（1148 °C）" },
    { key: "q_peri", line: "peritectic", label: "包晶线 HJB（1495 °C）" },
  ];
  const QUIZ_ITEMS = QUIZ_DEFS.map((d) =>
    d.region
      ? { key: d.key, label: d.label, detail: INFO[d.region].note, poly: QUIZ_REGION_POLY[d.region] }
      : { key: d.key, label: d.label, detail: INFO[d.line].note, line: LINE_SPECS[d.line] },
  );

  /* 小画布中可点击识别的组织 */
  const MICRO_INFO = {
    L: { name: "液相 L", desc: "合金处于液态。" },
    A: { name: "奥氏体 A", desc: "碳溶于 γ-Fe 的固溶体；塑性好，硬度约 170–200 HBW。" },
    F: { name: "铁素体 F", desc: "碳溶于 α-Fe 的固溶体；强度、硬度低（约 80 HBW），塑性、韧性好。" },
    P: { name: "珠光体 P", desc: "铁素体片与渗碳体片相间的机械混合物，平均含碳量 0.77%，硬度约 180 HBW。" },
    Fe3C: { name: "渗碳体 Fe₃C", desc: "含碳量 6.69%，硬度高（约 64 HRC），塑性和韧性几乎为零；常呈网状或片状分布。" },
    Ld: { name: "莱氏体 Ld", desc: "1148 °C 共晶产物：奥氏体与渗碳体的机械混合物，平均含碳量 4.3%。" },
    LdP: { name: "变态莱氏体 Ld′", desc: "727 °C 以下由珠光体与渗碳体组成的机械混合物，硬而脆（> 60 HRC）。" },
    delta: { name: "δ 铁素体", desc: "高温铁素体，碳在 δ-Fe 中的固溶体，仅存在于高温。" },
  };

  /* ───────────────────────── 注册模型 ───────────────────────── */
  Lab.register({
    id: "phase-diagram",
    chapter: 1,
    priority: 7,
    title: "铁碳合金相图",
    subtitle: "拖动含碳量与温度，看相区、相变与显微组织如何随缓慢冷却一步步变化。",
    type: "参数交互",
    stars: 5,
    page: "教材第 15–19 页（图 1-8 在第 16 页）",
    tags: ["Fe–Fe₃C 相图", "共析反应", "共晶反应", "缓慢冷却", "显微组织"],

    render(mount) {
      const { ui, draw, palette } = Lab;

      const PRESETS = [
        { key: "pure", label: "工业纯铁", c: 0.01, T: 1000, title: "w_C = 0.01%" },
        { key: "hypo", label: "亚共析钢", c: 0.45, T: 1000, title: "w_C = 0.45%" },
        { key: "eut", label: "共析钢", c: 0.77, T: 1000, title: "w_C = 0.77%" },
        { key: "hyper", label: "过共析钢", c: 1.2, T: 1000, title: "w_C = 1.20%" },
        { key: "hypoeut", label: "亚共晶铸铁", c: 3.0, T: 1400, title: "w_C = 3.00%" },
        { key: "eutectic", label: "共晶铸铁", c: 4.3, T: 1400, title: "w_C = 4.30%" },
        { key: "hypereut", label: "过共晶铸铁", c: 5.0, T: 1400, title: "w_C = 5.00%" },
      ];
      const INIT = { c: 0.45, T: 1000 };

      let C = INIT.c;
      let T = INIT.T;
      let quizKey = null;
      let inspected = null;
      let destroyed = false;
      let raf = 0;
      let lastTs = 0;
      let dragging = false;
      let view = { x0: 44, x1: 600, y0: 400, y1: 40 };
      let microHits = [];
      let trailC = null;
      let trailDots = [];

      mount.innerHTML = `
        <div class="workbench wb-phase">
          <section class="stage-panel">
            <div class="stage-topbar">
              <div class="stage-heading">
                <div class="stage-title">Fe–Fe₃C 相图 · 缓冷路径</div>
                <div class="stage-subtitle">拖动相图上的游标，或使用右侧滑块改变含碳量与温度；点击播放观察缓慢冷却时的组织演变。</div>
              </div>
              <div class="stage-tools" data-tools></div>
            </div>
            <div class="canvas-wrap pd-stage" data-stage>
              <span class="stage-tag"><i></i>Fe–Fe₃C 相图（示意）</span>
              <div class="pd-board">
                <div class="pd-main" data-main></div>
                <div class="pd-side">
                  <div class="pd-side-title" data-micro-title>显微组织 · 点击晶粒识别</div>
                  <div class="pd-micro" data-micro></div>
                  <div class="pd-micro-cap" data-micro-cap></div>
                </div>
              </div>
            </div>
            <div class="stage-caption">
              <div class="pd-legend-line" data-legend></div>
              <span class="pd-hint-line">纵轴为温度 T / °C，横轴为碳的质量分数 w<sub>C</sub> / %。空心小圆点为所选成分的缓冷路径与相界（含特性线）的交点。F 铁素体、A 奥氏体、Fe₃C 渗碳体、L 液相、δ 高温铁素体是相；P 珠光体、Ld 莱氏体、Ld′ 变态莱氏体是混合组织（组织组成物）。图中 A+Fe₃CⅡ+Ld、Fe₃CⅠ+Ld 沿用教材写法，把相与组织组成物并列标出，读数中已加注。</span>
              <span class="pd-hint-line">沿成分竖线缓冷，只有在水平线上仍有相应反应物才发生转变。例如 1.20%C 在 J–E 线上已耗尽液相，不发生共晶。包晶反应的成分范围为 0.09% &lt; w<sub>C</sub> &lt; 0.53%。本图补画了教材简图省略的 δ 区，显微图为示意。</span>
            </div>
          </section>
          <aside class="control-panel">
            <div class="panel-heading"><strong>控制台</strong><span>LIVE</span></div>
            <div class="control-scroll">
              <section class="control-section">
                <h4 class="control-heading">成分与温度</h4>
                <div data-sliders></div>
              </section>
              <section class="control-section">
                <h4 class="control-heading">快捷成分预设</h4>
                <div data-presets></div>
                <p class="pd-preset-note">选一个典型成分：钢取 1000 °C（奥氏体区），铸铁取 1400 °C（液相区），再点播放观察缓慢冷却。</p>
              </section>
              <section class="control-section">
                <h4 class="control-heading">实时读数</h4>
                <div class="readout-grid pd-readouts" data-readouts></div>
                <p class="pd-rt-note" data-rt-note></p>
              </section>
            </div>
          </aside>
          <div class="pd-explain">
            <div class="pd-explain-title">相区 / 组织说明 · 缓冷路径</div>
            <div class="pd-callout" data-note></div>
          </div>
        </div>`;

      const toolsEl = mount.querySelector("[data-tools]");
      const stageEl = mount.querySelector("[data-stage]");
      const mainEl = mount.querySelector("[data-main]");
      const microEl = mount.querySelector("[data-micro]");
      const microCap = mount.querySelector("[data-micro-cap]");
      const microTitleEl = mount.querySelector("[data-micro-title]");
      const slidersEl = mount.querySelector("[data-sliders]");
      const presetsEl = mount.querySelector("[data-presets]");
      const readoutsEl = mount.querySelector("[data-readouts]");
      const rtNote = mount.querySelector("[data-rt-note]");
      const noteEl = mount.querySelector("[data-note]");
      const legendEl = mount.querySelector("[data-legend]");

      ui.legend(
        legendEl,
        [
          { label: "A1 共析线 727 °C · 共晶线 1148 °C", color: "#f2b84b" },
          { label: "A3 / Acm 线", color: "#5dd6b0" },
          { label: "包晶线 1495 °C", color: "#b69cff" },
        ],
        { inline: true },
      );

      /* ── 播放控制 ── */
      const playLabel = document.createElement("span");
      playLabel.className = "pd-play-label";
      playLabel.textContent = "缓慢冷却";
      toolsEl.appendChild(playLabel);
      const playback = ui.playback(toolsEl, {
        playing: false,
        speed: 1,
        speeds: [0.5, 1, 2, 4],
        onChange(state) {
          if (state.playing) ensureLoop();
          else lastTs = 0;
        },
      });
      const toggleBtn = playback.root.querySelector(".play-toggle");
      if (toggleBtn) toggleBtn.title = "缓慢冷却：开始 / 暂停";
      ui.button(toolsEl, {
        label: "重置",
        className: "btn--ghost btn--sm",
        title: "回到 0.45%C、1000 °C",
        onClick() {
          if (quiz.active) quiz.close();
          C = INIT.c;
          T = INIT.T;
          inspected = null;
          playback.setPlaying(false);
          carbonSlider.set(C, false);
          tempSlider.set(T, false);
          syncPreset();
          updateUI();
          renderAll();
        },
      });

      /* ── 滑块 ── */
      const carbonSlider = ui.slider(slidersEl, {
        label: "碳的质量分数 w_C",
        min: 0,
        max: C_MAX,
        step: 0.01,
        value: C,
        unit: "%",
        decimals: 2,
        onInput(v) {
          C = clamp(v, 0, C_MAX);
          inspected = null;
          if (playback.state.playing) playback.setPlaying(false);
          syncPreset();
          updateUI();
          renderAll();
        },
      });
      const tempSlider = ui.slider(slidersEl, {
        label: "温度 T",
        min: T_MIN,
        max: T_MAX,
        step: 1,
        value: T,
        unit: "°C",
        decimals: 0,
        onInput(v) {
          T = clamp(v, T_MIN, T_MAX);
          inspected = null;
          if (playback.state.playing) playback.setPlaying(false);
          updateUI();
          renderAll();
        },
      });

      /* ── 预设 ── */
      const presetSeg = ui.segmented(presetsEl, {
        options: PRESETS.map((p) => ({ label: p.label, value: p.key, title: p.title })),
        value: "hypo",
        onChange(key) {
          const p = PRESETS.find((x) => x.key === key);
          if (!p) return;
          if (quiz.active) quiz.close();
          C = p.c;
          T = p.T;
          inspected = null;
          playback.setPlaying(false);
          carbonSlider.set(C, false);
          tempSlider.set(T, false);
          updateUI();
          renderAll();
        },
      });
      presetSeg.root.classList.add("pd-presets");

      /* ── 读数 ── */
      const rClass = ui.readout(readoutsEl, { label: "材料类别", value: "—" });
      const rState = ui.readout(readoutsEl, { label: "当前相区 / 组织", value: "—" });
      const rOrg = ui.readout(readoutsEl, { label: "室温组织（缓冷）", value: "—" });
      rOrg.root.classList.add("is-wide");
      rState.root.classList.add("pd-state");

      /* ── 画布 ── */
      const main = Lab.mountCanvas(mainEl, { label: "Fe–Fe3C 相图，可拖动游标改变含碳量与温度" });
      const micro = Lab.mountCanvas(microEl, { label: "当前成分与温度下的显微组织示意" });
      main.canvas.style.touchAction = "none";
      main.canvas.style.cursor = "crosshair";
      micro.canvas.style.touchAction = "manipulation";
      micro.canvas.style.cursor = "pointer";

      /* ───────────────────────── 辅助绘制 ───────────────────────── */
      function tracePoly(ctx, pts) {
        ctx.beginPath();
        ctx.moveTo(pts[0][0], pts[0][1]);
        for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
        ctx.closePath();
      }
      function roundRect(ctx, x, y, w, h, r) {
        const rr = Math.max(0, Math.min(r, w / 2, h / 2));
        ctx.beginPath();
        ctx.moveTo(x + rr, y);
        ctx.arcTo(x + w, y, x + w, y + h, rr);
        ctx.arcTo(x + w, y + h, x, y + h, rr);
        ctx.arcTo(x, y + h, x, y, rr);
        ctx.arcTo(x, y, x + w, y, rr);
        ctx.closePath();
      }
      function txt(ctx, text, x, y, o) {
        return draw.label(ctx, text, x, y, Object.assign({ padX: 5, padY: 3 }, o || {}));
      }

      /* ───────────────────────── 主相图 ───────────────────────── */
      function drawMain() {
        if (destroyed || main.w < 20 || main.h < 20) return;
        const ctx = main.ctx;
        const W = main.w;
        const H = main.h;
        main.begin();
        const compact = W < 470;
        const tiny = W < 430;
        const padL = compact ? 34 : 46;
        const padR = compact ? 10 : 16;
        const padT = 46; // 让出顶部左上角"stage-tag"的位置，避免遮住最高温度刻度
        const padB = compact ? 32 : 36;
        const x0 = padL;
        const x1 = W - padR;
        const y0 = H - padB;
        const y1 = padT;
        view = { x0, x1, y0, y1 };
        const X = (c) => x0 + (c / C_MAX) * (x1 - x0);
        const Y = (t) => y0 - (t / T_TOP) * (y0 - y1);
        const P2 = (pts) => pts.map(([c, t]) => [X(c), Y(t)]);
        const fs = Math.max(8, Math.min(10.5, W / 78));
        const fam = '"Segoe UI", "Microsoft YaHei", "PingFang SC", sans-serif';

        /* 绘图区底色与网格 */
        ctx.save();
        ctx.fillStyle = "rgba(6,17,14,0.55)";
        ctx.fillRect(x0, y1, x1 - x0, y0 - y1);
        ctx.beginPath();
        ctx.rect(x0, y1, x1 - x0, y0 - y1);
        ctx.clip();
        ctx.lineWidth = 1;
        ctx.strokeStyle = "rgba(244,236,217,0.055)";
        for (let t = 0; t <= T_TOP; t += 200) {
          ctx.beginPath();
          ctx.moveTo(x0, Math.round(Y(t)) + 0.5);
          ctx.lineTo(x1, Math.round(Y(t)) + 0.5);
          ctx.stroke();
        }
        for (let c = 0; c <= 6; c += 1) {
          ctx.beginPath();
          ctx.moveTo(Math.round(X(c)) + 0.5, y1);
          ctx.lineTo(Math.round(X(c)) + 0.5, y0);
          ctx.stroke();
        }

        /* 相区填色 */
        REGION_FILLS.forEach(([, poly, color]) => {
          tracePoly(ctx, P2(poly));
          ctx.fillStyle = color;
          ctx.fill();
        });

        /* 单相组织成分线（0.77、4.30） */
        ctx.setLineDash([3, 4]);
        ctx.strokeStyle = "rgba(244,236,217,0.24)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(X(0.77), Y(20));
        ctx.lineTo(X(0.77), Y(727));
        ctx.moveTo(X(4.3), Y(20));
        ctx.lineTo(X(4.3), Y(727));
        ctx.stroke();
        ctx.setLineDash([]);

        /* 所选成分的冷却路径（在标注之下绘制） */
        if (!quizKey) {
          const cx = X(C);
          ctx.lineWidth = 1.6;
          ctx.strokeStyle = "rgba(255,122,69,0.58)";
          if (T < T_MAX) {
            ctx.beginPath();
            ctx.moveTo(cx, Y(T_TOP));
            ctx.lineTo(cx, Y(T));
            ctx.stroke();
          }
          ctx.setLineDash([4, 5]);
          ctx.strokeStyle = "rgba(255,122,69,0.26)";
          ctx.beginPath();
          ctx.moveTo(cx, Y(T));
          ctx.lineTo(cx, Y(20));
          ctx.stroke();
          ctx.setLineDash([]);

          /* 冷却路径与相界（含特性线）的交点：与缓冷路径文字同源 */
          if (trailC !== C) {
            trailC = C;
            trailDots = crossingDots(C);
          }
          trailDots.forEach((tc) => {
            const py = Y(tc);
            if (py < y1 + 1 || py > y0 - 1) return;
            ctx.beginPath();
            ctx.arc(cx, py, 2.6, 0, Math.PI * 2);
            ctx.fillStyle = "rgba(9,22,18,0.95)";
            ctx.fill();
            ctx.strokeStyle = "rgba(255,209,102,0.9)";
            ctx.lineWidth = 1.2;
            ctx.stroke();
          });
        }

        /* 相界线 */
        const stroke = (pts, color, width, dash) => {
          ctx.save();
          ctx.strokeStyle = color;
          ctx.lineWidth = width;
          ctx.lineJoin = "round";
          ctx.lineCap = "round";
          if (dash) ctx.setLineDash(dash);
          ctx.beginPath();
          const pp = P2(pts);
          ctx.moveTo(pp[0][0], pp[0][1]);
          for (let i = 1; i < pp.length; i++) ctx.lineTo(pp[i][0], pp[i][1]);
          ctx.stroke();
          ctx.restore();
        };
        const mainLine = "rgba(226,238,231,0.86)";
        const subLine = "rgba(226,238,231,0.5)";
        stroke([PT.A, PT.B, PT.C, PT.D], mainLine, 1.5); // 液相线
        stroke([PT.A, PT.H], mainLine, 1.3); // δ 固相线
        stroke([PT.H, PT.J, PT.B], "#b69cff", 1.9); // 包晶线
        stroke([PT.J, PT.E], mainLine, 1.3); // 奥氏体固相线
        stroke([PT.H, PT.N], subLine, 1.1);
        stroke([PT.N, PT.J], subLine, 1.1);
        stroke([PT.G, PT.P], mainLine, 1.2);
        stroke([PT.P, PT.Q], subLine, 1.1, [3, 3]);
        stroke([PT.G, PT.S], "#7bd88f", 1.8); // A3
        stroke([PT.S, PT.E], "#5dd6b0", 1.8); // Acm
        stroke([PT.P, PT.S, PT.K], "#f2b84b", 2.3); // A1
        stroke([PT.E, PT.C, PT.F], "#ffb067", 2.3); // 共晶线
        stroke([[6.69, 20], PT.D], mainLine, 1.4); // Fe3C 竖线

        /* 相区标注（自测时隐藏） */
        if (!quizKey) {
          const labels = [
            { t: "L", c: 3.25, T: 1462, size: 15, color: "#9fd6e8", weight: 700 },
            { t: "L+A", c: 2.1, T: 1285, size: 11, color: "#ffc6a3" },
            { t: "A", c: 0.62, T: 990, size: 16, color: "#ffb18e", weight: 700 },
            { t: "F+A", c: 0.3, T: 798, size: 9, color: "#e9dfc8" },
            { t: "A+Fe₃CⅡ", c: 1.64, T: 885, size: 9, color: "#ffc09a" },
            { t: "L+Fe₃CⅠ", c: 6.1, T: 1188, size: 8.5, color: "#ffe0a3" },
            { t: "A+Fe₃CⅡ+Ld", c: 3.02, T: 935, size: 9, color: "#ffb7c0" },
            { t: "Fe₃CⅠ+Ld", c: 5.42, T: 935, size: 9, color: "#ffe0a3" },
            { t: "F+P", c: 0.41, T: 430, size: 9.5, color: "#a6e8d5" },
            { t: "P+Fe₃CⅡ", c: 1.42, T: 430, size: 9, color: "#cdbdf7" },
            { t: "P+Fe₃CⅡ+Ld′", c: 3.1, T: 430, size: 9, color: "#ffb9c9" },
            { t: "Fe₃CⅠ+Ld′", c: 5.42, T: 430, size: 9, color: "#ffe0a3" },
          ];
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          labels.forEach((l) => {
            const px = X(l.c);
            const py = Y(l.T);
            if (px < x0 - 4 || px > x1 + 4 || py < y1 || py > y0) return;
            ctx.font = `${l.weight || 600} ${Math.max(7.5, l.size * Math.min(1.05, Math.max(0.82, W / 760)))}px ${fam}`;
            ctx.fillStyle = l.color;
            ctx.fillText(l.t, px, py);
          });

          /* 窄带（单相组织）标注 */
          const bands = [
            { t: "P", c: 0.77, T: 560, color: "#a6e8d5" },
            { t: "Ld", c: 4.3, T: 1018, color: "#ffb7c0" },
            { t: "Ld′", c: 4.3, T: 300, color: "#ffb9c9" },
          ];
          bands.forEach((b) => {
            txt(ctx, b.t, X(b.c), Y(b.T), {
              color: b.color,
              bg: "rgba(8,20,16,0.8)",
              font: `600 ${Math.max(7.5, fs - 1)}px ${fam}`,
              padX: 3,
              padY: 2,
            });
          });

          /* 特性线标注 */
          const lineTags = [
            { t: "A1 727 °C", c: 1.55, T: 752, color: "#f2b84b" },
            { t: "共晶线 1148 °C", c: 3.4, T: 1178, color: "#f2b84b" },
            { t: "包晶线 1495 °C", c: 1.72, T: 1546, color: "#c9b5ff" },
          ];
          ctx.font = `600 ${Math.max(7.5, fs - 0.5)}px ${fam}`;
          const chipFont = ctx.font;
          lineTags.forEach((l) => {
            const px = X(l.c);
            const py = Y(l.T);
            const est = ctx.measureText(l.t).width + 10;
            const tx = clamp(px, x0 + est / 2 + 2, x1 - est / 2 - 2);
            txt(ctx, l.t, tx, py, {
              color: l.color,
              bg: "rgba(8,20,16,0.82)",
              border: "rgba(244,236,217,0.1)",
              font: chipFont,
              padX: 5,
              padY: 2.5,
            });
          });
          if (!tiny) {
            txt(ctx, "A3", X(0.35), Y(862), { color: "#7bd88f", font: `600 ${fs}px ${fam}` });
            txt(ctx, "Acm", X(1.11), Y(984), { color: "#5dd6b0", font: `600 ${fs}px ${fam}` });
          }

          /* 特性点 */
          const points = [
            ["A", 0, 1538, 0.13, 1552],
            ["B", 0.53, 1495, 0.63, 1508],
            ["C", 4.3, 1148, 4.4, 1162],
            ["D", 6.69, 1227, 6.48, 1242],
            ["E", 2.11, 1148, 2.0, 1163],
            ["F", 6.69, 1148, 6.46, 1128],
            ["G", 0, 912, 0.13, 898],
            ["K", 6.69, 727, 6.47, 706],
            ["N", 0, 1394, 0.13, 1378],
            ["P", 0.0218, 727, 0.14, 708],
            ["S", 0.77, 727, 0.86, 742],
          ];
          ctx.font = `700 ${Math.max(7.5, fs - 0.5)}px ${fam}`;
          points.forEach(([ch, c, t, lc, lt]) => {
            ctx.beginPath();
            ctx.arc(X(c), Y(t), 2.3, 0, Math.PI * 2);
            ctx.fillStyle = "rgba(244,236,217,0.92)";
            ctx.fill();
            if (!tiny) {
              ctx.fillStyle = "rgba(244,236,217,0.7)";
              ctx.textAlign = "center";
              ctx.fillText(ch, X(lc), Y(lt));
            }
          });
        }

        /* 游标 */
        if (!quizKey) {
          const px = X(C);
          const py = Y(T);
          ctx.beginPath();
          ctx.arc(px, py, 9, 0, Math.PI * 2);
          ctx.fillStyle = "rgba(255,122,69,0.2)";
          ctx.fill();
          ctx.beginPath();
          ctx.arc(px, py, 4.6, 0, Math.PI * 2);
          ctx.fillStyle = palette.orange;
          ctx.fill();
          ctx.strokeStyle = "rgba(9,20,16,0.95)";
          ctx.lineWidth = 1.6;
          ctx.stroke();
          if (!tiny) {
            const tag = `${C.toFixed(2)}% C · ${Math.round(T)} °C`;
            ctx.font = `600 ${Math.max(8.5, fs)}px ${fam}`;
            const tw = ctx.measureText(tag).width + 14;
            let align = "left";
            let lx = px + 11;
            if (px + 11 + tw > x1) {
              align = "right";
              lx = px - 11;
            }
            let ly = py - 20;
            if (py - 20 < y1 + 14) ly = py + 22;
            txt(ctx, tag, lx, ly, {
              align,
              color: "#ffe0cf",
              bg: "rgba(8,20,16,0.92)",
              border: "rgba(255,122,69,0.45)",
              font: `600 ${Math.max(8.5, fs)}px ${fam}`,
              padX: 6,
              padY: 3,
            });
          }
        }

        /* 自测高亮 */
        if (quizKey) {
          const item = QUIZ_ITEMS.find((q) => q.key === quizKey);
          ctx.fillStyle = "rgba(5,12,10,0.5)";
          ctx.fillRect(x0, y1, x1 - x0, y0 - y1);
          if (item && item.poly) {
            ctx.save();
            tracePoly(ctx, P2(item.poly));
            ctx.fillStyle = "rgba(255,209,102,0.42)";
            ctx.fill();
            ctx.shadowColor = "rgba(255,196,90,0.85)";
            ctx.shadowBlur = 14;
            ctx.strokeStyle = "#ffe1a1";
            ctx.lineWidth = 2.6;
            ctx.lineJoin = "round";
            ctx.stroke();
            ctx.restore();
          } else if (item && item.line) {
            ctx.save();
            ctx.shadowColor = "rgba(255,196,90,0.95)";
            ctx.shadowBlur = 16;
            ctx.strokeStyle = "#ffe1a1";
            ctx.lineWidth = 4.5;
            ctx.lineCap = "round";
            ctx.beginPath();
            ctx.moveTo(X(item.line.c0), Y(item.line.T));
            ctx.lineTo(X(item.line.c1), Y(item.line.T));
            ctx.stroke();
            ctx.restore();
          }
        }
        ctx.restore(); // 结束绘图区裁剪

        /* 坐标轴 */
        ctx.save();
        ctx.strokeStyle = "rgba(244,236,217,0.42)";
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(x0, y1 - 8);
        ctx.lineTo(x0, y0);
        ctx.lineTo(x1 + 6, y0);
        ctx.stroke();
        ctx.font = `500 ${Math.max(8, fs - 1)}px ${fam}`;
        ctx.fillStyle = "rgba(244,236,217,0.5)";
        ctx.textAlign = "right";
        ctx.textBaseline = "middle";
        for (let t = 0; t <= T_TOP; t += 200) {
          const py = Y(t);
          ctx.strokeStyle = "rgba(244,236,217,0.42)";
          ctx.beginPath();
          ctx.moveTo(x0 - 4, py);
          ctx.lineTo(x0, py);
          ctx.stroke();
          ctx.fillText(String(t), x0 - 6, py);
        }
        /* 特殊温度刻度（彩色短线） */
        [
          [727, "#f2b84b"],
          [912, "#7bd88f"],
          [1148, "#ffb067"],
          [1227, "#f2b84b"],
          [1495, "#b69cff"],
          [1538, "#e9dfc8"],
        ].forEach(([t, color]) => {
          ctx.strokeStyle = color;
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(x0 - 6, Y(t));
          ctx.lineTo(x0, Y(t));
          ctx.stroke();
        });
        /* 横轴：标出关键成分，其余为短刻度 */
        const major = [0, 0.77, 2.11, 4.3, 6.69];
        const majorColor = ["rgba(244,236,217,0.55)", "#f2b84b", "#ffb067", "#ff9ab5", "rgba(244,236,217,0.55)"];
        const majorText = ["0", "0.77", "2.11", "4.30", "6.69"];
        for (let c = 1; c <= 6; c += 1) {
          ctx.strokeStyle = "rgba(244,236,217,0.3)";
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(X(c), y0);
          ctx.lineTo(X(c), y0 + 3.5);
          ctx.stroke();
        }
        major.forEach((c, i) => {
          ctx.strokeStyle = majorColor[i];
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(X(c), y0);
          ctx.lineTo(X(c), y0 + 5);
          ctx.stroke();
          ctx.fillStyle = majorColor[i];
          ctx.textAlign = c === 6.69 ? "right" : "center";
          ctx.textBaseline = "top";
          ctx.fillText(majorText[i], c === 6.69 ? X(c) + 2 : X(c), y0 + 8);
        });
        ctx.fillStyle = "rgba(244,236,217,0.42)";
        ctx.textAlign = "right";
        ctx.textBaseline = "bottom";
        ctx.fillText("w_C / %", x1, H - 2);
        ctx.save();
        ctx.translate(10, (y0 + y1) / 2);
        ctx.rotate(-Math.PI / 2);
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("T / °C", 0, 0);
        ctx.restore();
        ctx.restore();
      }

      /* ───────────────────────── 显微组织小画布 ───────────────────────── */
      function grainLayout(W, H, cols, rows, seed) {
        const m = 7;
        const gw = W - 2 * m;
        const gh = H - 2 * m;
        const nodes = [];
        for (let j = 0; j <= rows; j++) {
          for (let i = 0; i <= cols; i++) {
            let x = m + (i / cols) * gw;
            let y = m + (j / rows) * gh;
            if (i > 0 && i < cols) x += (hash(seed * 3.1 + i * 17 + j * 131) - 0.5) * (gw / cols) * 0.5;
            if (j > 0 && j < rows) y += (hash(seed * 5.3 + i * 53 + j * 29 + 7) - 0.5) * (gh / rows) * 0.5;
            nodes.push([x, y]);
          }
        }
        const grains = [];
        for (let j = 0; j < rows; j++) {
          for (let i = 0; i < cols; i++) {
            const a = nodes[j * (cols + 1) + i];
            const b = nodes[j * (cols + 1) + i + 1];
            const c = nodes[(j + 1) * (cols + 1) + i + 1];
            const d = nodes[(j + 1) * (cols + 1) + i];
            grains.push({
              idx: j * cols + i,
              poly: [a, b, c, d],
              cx: (a[0] + b[0] + c[0] + d[0]) / 4,
              cy: (a[1] + b[1] + c[1] + d[1]) / 4,
              w: Math.max(b[0], c[0]) - Math.min(a[0], d[0]),
              h: Math.max(c[1], d[1]) - Math.min(a[1], b[1]),
            });
          }
        }
        return grains;
      }

      function paintGrain(ctx, g, kind, W, H) {
        const poly = g.poly;
        ctx.save();
        tracePoly(ctx, poly);
        ctx.clip();
        const bx = g.cx - W;
        const by = g.cy - H;
        const big = W * 2 + 20;
        const tall = H * 2 + 20;
        const rnd = (n) => hash(g.idx * 37.7 + n * 11.3 + 1.7);
        const fillBase = (color) => {
          ctx.fillStyle = color;
          ctx.fillRect(bx, by, big, tall);
        };
        const lamellae = (spacing, light, alpha, base, lw) => {
          fillBase(base);
          ctx.save();
          ctx.translate(g.cx, g.cy);
          ctx.rotate((rnd(1) - 0.5) * 2.2 + (g.idx % 2 ? 0.5 : -0.3));
          ctx.strokeStyle = light;
          ctx.globalAlpha = alpha;
          ctx.lineWidth = lw;
          const R = Math.max(W, H) * 0.75;
          for (let k = -R; k <= R; k += spacing) {
            ctx.beginPath();
            ctx.moveTo(-R * 1.4, k);
            ctx.lineTo(R * 1.4, k);
            ctx.stroke();
          }
          ctx.restore();
        };

        if (kind === "A") {
          fillBase("#b6693c");
          const gr = ctx.createLinearGradient(g.cx - g.w / 2, g.cy - g.h / 2, g.cx + g.w / 2, g.cy + g.h / 2);
          gr.addColorStop(0, "rgba(255,182,130,0.30)");
          gr.addColorStop(1, "rgba(60,24,8,0.22)");
          ctx.fillStyle = gr;
          ctx.fillRect(bx, by, big, tall);
        } else if (kind === "delta") {
          fillBase("#4f9c8d");
          ctx.fillStyle = "rgba(190,240,225,0.14)";
          ctx.fillRect(bx, by, big, tall);
        } else if (kind === "F") {
          fillBase("#ddd3bd");
          ctx.fillStyle = "rgba(90,80,60,0.10)";
          for (let i = 0; i < 6; i++) {
            ctx.beginPath();
            ctx.arc(g.cx + (rnd(10 + i) - 0.5) * g.w * 0.8, g.cy + (rnd(30 + i) - 0.5) * g.h * 0.8, 1 + rnd(i) * 1.4, 0, Math.PI * 2);
            ctx.fill();
          }
        } else if (kind === "P") {
          lamellae(4.6, "#efe3cb", 0.92, "#3b4a44", 1.5);
        } else if (kind === "Ld") {
          lamellae(6.2, "#f0e1c2", 0.9, "#293a35", 2.2);
        } else if (kind === "LdP") {
          fillBase("#20302c");
          for (let i = 0; i < 11; i++) {
            const x = g.cx + (rnd(40 + i) - 0.5) * g.w * 0.82;
            const y = g.cy + (rnd(70 + i) - 0.5) * g.h * 0.82;
            const a = rnd(90 + i) * Math.PI;
            const len = 3.5 + rnd(110 + i) * 4;
            ctx.strokeStyle = "rgba(238,224,197,0.86)";
            ctx.lineWidth = 2;
            ctx.lineCap = "round";
            ctx.beginPath();
            ctx.moveTo(x - Math.cos(a) * len, y - Math.sin(a) * len);
            ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
            ctx.stroke();
          }
        } else if (kind === "Fe3C") {
          fillBase("#f3e7cc");
          ctx.strokeStyle = "rgba(120,95,45,0.25)";
          ctx.lineWidth = 1;
          for (let k = -g.h; k < g.w + g.h; k += 6) {
            ctx.beginPath();
            ctx.moveTo(g.cx - g.w / 2 + k, g.cy - g.h);
            ctx.lineTo(g.cx - g.w / 2 + k - g.h * 1.2, g.cy + g.h);
            ctx.stroke();
          }
        } else {
          fillBase("#3a4a44");
        }
        ctx.restore();
      }

      function drawPlates(ctx, W, H, count, seed) {
        const m = 8;
        const full = Math.floor(count);
        const frac = count - full;
        const total = Math.max(0, Math.ceil(count));
        const maxPlates = 24;
        const items = [];
        for (let i = 0; i < maxPlates; i++) {
          const x0 = m + hash(seed + i * 7.31) * (W - 2 * m);
          const y0 = m + hash(seed + i * 13.17 + 3) * (H - 2 * m);
          const ang = (hash(seed + i * 3.77 + 9) - 0.5) * 2.0 + (i % 2 ? 0.55 : -0.35);
          const len = (0.22 + hash(seed + i * 5.1 + 2) * 0.34) * W;
          items.push([x0, y0, ang, len]);
        }
        ctx.save();
        ctx.lineCap = "round";
        ctx.strokeStyle = "rgba(255,244,218,0.95)";
        for (let i = 0; i < Math.min(total, maxPlates); i++) {
          const f = i < full ? 1 : i === full ? frac : 0;
          if (f <= 0) break;
          const [x0, y0, ang, len] = items[i];
          ctx.lineWidth = 1.6 + hash(seed + i * 2.3) * 1.8;
          ctx.beginPath();
          ctx.moveTo(x0 - (Math.cos(ang) * len * f) / 2, y0 - (Math.sin(ang) * len * f) / 2);
          ctx.lineTo(x0 + (Math.cos(ang) * len * f) / 2, y0 + (Math.sin(ang) * len * f) / 2);
          ctx.stroke();
        }
        ctx.restore();
      }

      function drawMicro() {
        if (destroyed || micro.w < 20 || micro.h < 20) return;
        const ctx = micro.ctx;
        const W = micro.w;
        const H = micro.h;
        micro.begin();
        microHits = [];
        ctx.save();
        roundRect(ctx, 1, 1, W - 2, H - 2, 9);
        ctx.clip();
        /* 液相底色 */
        const bg = ctx.createLinearGradient(0, 0, 0, H);
        bg.addColorStop(0, "#0e2a26");
        bg.addColorStop(1, "#081a16");
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, W, H);
        ctx.strokeStyle = "rgba(107,199,232,0.09)";
        ctx.lineWidth = 1;
        for (let i = 0; i < 5; i++) {
          const yy = H * (0.14 + 0.18 * i);
          ctx.beginPath();
          for (let x = 0; x <= W; x += 6) {
            const y = yy + Math.sin(x * 0.05 + i * 1.7) * 3;
            if (x === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.stroke();
        }

        const cols = clamp(Math.round(W / 42), 4, 7);
        const rows = clamp(Math.round(H / 42), 4, 9);
        const grains = grainLayout(W, H, cols, rows, 5);
        const N = grains.length;
        const kinds = new Array(N).fill("L");
        let network = 0;
        let plates = 0;

        const st = stateAt(C, T);
        const mk = microKey(C, T);
        const F_ORDER = grains.map((g) => g.idx).sort((a, b) => hash(a * 9.13 + 4) - hash(b * 9.13 + 4));
        const C_ORDER = grains.map((g) => g.idx).sort((a, b) => hash(a * 5.7 + 11) - hash(b * 5.7 + 11));

        switch (mk) {
          case "L":
            break;
          case "L+delta": {
            const cL = (0.53 * (1538 - T)) / 43;
            const cd = (0.09 * (1538 - T)) / 43;
            const f = cL - cd > 1e-4 ? clamp((cL - C) / (cL - cd), 0, 1) : 0;
            F_ORDER.forEach((idx, r) => (kinds[idx] = r < Math.round(f * N) ? "delta" : "L"));
            break;
          }
          case "delta":
            kinds.fill("delta");
            break;
          case "delta+gamma": {
            const cd = (0.09 * (T - 1394)) / 101;
            const cg = (0.17 * (T - 1394)) / 101;
            const f = cg - cd > 1e-4 ? clamp((cg - C) / (cg - cd), 0, 1) : 0;
            F_ORDER.forEach((idx, r) => (kinds[idx] = r < Math.round(f * N) ? "delta" : "A"));
            break;
          }
          case "gamma":
            kinds.fill("A");
            break;
          case "L+gamma": {
            const cL = 0.53 + (3.77 * (1495 - T)) / 347;
            const cs = 0.17 + (1.94 * (1495 - T)) / 347;
            const f = cL - cs > 1e-4 ? clamp((cL - C) / (cL - cs), 0, 1) : 0;
            F_ORDER.forEach((idx, r) => (kinds[idx] = r < Math.round(f * N) ? "A" : "L"));
            break;
          }
          case "L+Fe3C_I": {
            const cL = 4.3 + (2.39 * (T - 1148)) / 79;
            const fC = clamp((C - cL) / Math.max(0.05, 6.69 - cL), 0, 1);
            plates = 24 * fC;
            break;
          }
          case "gamma+Fe3C_II": {
            kinds.fill("A");
            const cg = cAcm(T);
            network = clamp((C - cg) / (6.69 - cg) / 0.226, 0, 1);
            break;
          }
          case "alpha+gamma": {
            const cg = cA3(T);
            const ca = cGP(T);
            const fF = clamp((cg - C) / Math.max(1e-5, cg - ca), 0, 1);
            const nA = Math.round((1 - fF) * N);
            F_ORDER.forEach((idx, r) => (kinds[idx] = r < nA ? "A" : "F"));
            break;
          }
          case "alpha":
            kinds.fill("F");
            break;
          case "A+Fe3C_II+Ld": {
            const ldF = clamp((C - 2.11) / 2.19, 0, 1);
            const nPrim = Math.round((1 - ldF) * N);
            C_ORDER.forEach((idx, r) => (kinds[idx] = r < nPrim ? "A" : "Ld"));
            const cg = cAcm(T);
            network = clamp((2.11 - cg) / (6.69 - cg) / 0.226, 0, 1);
            break;
          }
          case "Ld":
            kinds.fill("Ld");
            break;
          case "Fe3C_I+Ld": {
            kinds.fill("Ld");
            const fI = clamp((C - 4.3) / 2.39, 0, 1);
            plates = 24 * fI;
            break;
          }
          case "F":
            kinds.fill("F");
            break;
          case "F+P": {
            const fP = clamp((C - 0.0218) / (0.77 - 0.0218), 0, 1);
            const nP = Math.round(fP * N);
            F_ORDER.forEach((idx, r) => (kinds[idx] = r < nP ? "P" : "F"));
            break;
          }
          case "P":
            kinds.fill("P");
            break;
          case "P+Fe3C_II": {
            kinds.fill("P");
            network = clamp((C - 0.77) / (6.69 - 0.77) / 0.226, 0, 1);
            break;
          }
          case "P+Fe3C_II+Ld_prime": {
            const ldF = clamp((C - 2.11) / 2.19, 0, 1);
            const nPrim = Math.round((1 - ldF) * N);
            C_ORDER.forEach((idx, r) => (kinds[idx] = r < nPrim ? "P" : "LdP"));
            network = 1;
            break;
          }
          case "Ld_prime":
            kinds.fill("LdP");
            break;
          case "Fe3C_I+Ld_prime": {
            kinds.fill("LdP");
            const fI = clamp((C - 4.3) / 2.39, 0, 1);
            plates = 24 * fI;
            break;
          }
          case "Fe3C":
            kinds.fill("Fe3C");
            break;
          default:
            kinds.fill("A");
        }

        /* 晶粒 */
        grains.forEach((g) => {
          const kind = kinds[g.idx];
          if (kind !== "L") paintGrain(ctx, g, kind, W, H);
        });
        /* 晶界 */
        ctx.strokeStyle = "rgba(4,11,9,0.55)";
        ctx.lineWidth = 1;
        grains.forEach((g) => {
          if (kinds[g.idx] === "L") return;
          tracePoly(ctx, g.poly);
          ctx.stroke();
        });
        /* 二次渗碳体网 */
        if (network > 0.02) {
          ctx.save();
          ctx.lineJoin = "round";
          ctx.lineCap = "round";
          ctx.strokeStyle = "rgba(252,242,218,0.95)";
          ctx.lineWidth = 0.7 + 3.2 * network;
          grains.forEach((g) => {
            const k = kinds[g.idx];
            if (k !== "A" && k !== "P") return;
            tracePoly(ctx, g.poly);
            ctx.stroke();
          });
          ctx.restore();
        }
        /* 一次渗碳体片 */
        if (plates > 0.05) drawPlates(ctx, W, H, plates, 17);

        ctx.restore();
        /* 内描边 */
        roundRect(ctx, 1.5, 1.5, W - 3, H - 3, 8.5);
        ctx.strokeStyle = "rgba(244,236,217,0.16)";
        ctx.lineWidth = 1;
        ctx.stroke();

        microHits = grains.map((g) => ({ poly: g.poly, kind: kinds[g.idx] }));
      }

      function renderAll() {
        if (destroyed) return;
        drawMain();
        drawMicro();
      }
      main.onResize = () => drawMain();
      micro.onResize = () => drawMicro();

      /* ───────────────────────── 读数与说明 ───────────────────────── */
      function syncPreset() {
        const hit = PRESETS.find((p) => Math.abs(p.c - C) < 0.0045);
        presetSeg.set(hit ? hit.key : "", false);
      }
      function updateUI() {
        if (quizKey) {
          rClass.set("—");
          rState.set("—");
          rOrg.set("—");
          rtNote.textContent = "自测进行中：读数和标注已隐藏，请观察相图中高亮的区域或线。";
          noteEl.innerHTML = "<strong>自测进行中：</strong>判断高亮部分对应的相区或特性线，选好后会给出说明。";
          microCap.textContent = "自测进行中：请判断相图中高亮的部分。";
          microTitleEl.textContent = "显微组织 · 自测中";
          return;
        }
        const cls = classOf(C);
        const st = stateAt(C, T);
        const rt = rtInfo(C);
        const mk = microKey(C, T);
        rClass.set(cls.name, cls.group === "steel" ? "accent" : cls.group === "cast" ? "warn" : "blue");
        rState.set(stateText(st.key), st.info.tone);
        rOrg.set(rt.short, "accent");
        rtNote.textContent = "室温组织组成物（质量分数示意）：" + rt.detail;
        noteEl.innerHTML =
          "<strong>当前：</strong>" + st.info.note + "<br><strong>缓冷路径（按相界交点）：</strong>" + coolingPath(C);
        if (inspected && MICRO_INFO[inspected]) {
          microCap.textContent = "点击识别：" + MICRO_INFO[inspected].name + " — " + MICRO_INFO[inspected].desc;
        } else {
          microCap.textContent = "当前显微组织（示意）：" + stateText(mk);
        }
        microTitleEl.textContent = "显微组织 · 点击晶粒识别";
      }

      /* ───────────────────────── 动画 ───────────────────────── */
      function ensureLoop() {
        if (destroyed || raf) return;
        lastTs = 0;
        raf = requestAnimationFrame(frame);
      }
      function frame(ts) {
        raf = 0;
        if (destroyed || !playback.state.playing) {
          lastTs = 0;
          return;
        }
        if (!lastTs) {
          lastTs = ts;
          /* 冷到室温后再次播放：从液相线以上重新开始 */
          if (T <= T_MIN + 0.6) {
            T = coolStart(C);
            tempSlider.set(T, false);
          }
        }
        const dt = Math.min(0.08, Math.max(0, (ts - lastTs) / 1000));
        lastTs = ts;
        T = Math.max(T_MIN, T - 85 * playback.state.speed * dt);
        tempSlider.set(T, false);
        inspected = null;
        updateUI();
        renderAll();
        if (T <= T_MIN) {
          T = T_MIN;
          playback.setPlaying(false);
          return;
        }
        if (playback.state.playing) raf = requestAnimationFrame(frame);
      }

      /* ───────────────────────── 画布交互 ───────────────────────── */
      function applyCanvasPoint(pos, pause) {
        const { x0, x1, y0, y1 } = view;
        if (pos.x < x0 - 8 || pos.x > x1 + 8 || pos.y < y1 - 8 || pos.y > y0 + 8) return false;
        const c = clamp(((pos.x - x0) / (x1 - x0)) * C_MAX, 0, C_MAX);
        const t = clamp(((y0 - pos.y) / (y0 - y1)) * T_TOP, T_MIN, T_MAX);
        C = Math.round(c * 100) / 100;
        T = Math.round(t);
        inspected = null;
        if (pause && playback.state.playing) playback.setPlaying(false);
        carbonSlider.set(C, false);
        tempSlider.set(T, false);
        syncPreset();
        updateUI();
        renderAll();
        return true;
      }
      main.canvas.addEventListener("pointerdown", (e) => {
        if (quizKey) return;
        if (e.button != null && e.button !== 0) return;
        dragging = true;
        try {
          if (main.canvas.setPointerCapture) main.canvas.setPointerCapture(e.pointerId);
        } catch (err) {
          /* 某些环境下指针捕获不可用，不影响拖动 */
        }
        applyCanvasPoint(main.getPos(e), true);
      });
      main.canvas.addEventListener("pointermove", (e) => {
        if (!dragging || quizKey) return;
        applyCanvasPoint(main.getPos(e), false);
      });
      const endDrag = (e) => {
        dragging = false;
        if (main.canvas.releasePointerCapture) {
          try {
            main.canvas.releasePointerCapture(e.pointerId);
          } catch (err) {
            /* 指针可能已释放 */
          }
        }
      };
      main.canvas.addEventListener("pointerup", endDrag);
      main.canvas.addEventListener("pointercancel", endDrag);

      micro.canvas.addEventListener("click", (e) => {
        if (quizKey) return;
        const p = micro.getPos(e);
        let found = null;
        for (const h of microHits) {
          if (pointInPoly(p.x, p.y, h.poly)) {
            found = h.kind;
            break;
          }
        }
        if (found) {
          inspected = found;
        } else {
          inspected = null;
        }
        updateUI();
      });

      /* ───────────────────────── 自测 ───────────────────────── */
      const quiz = ui.selfTest({
        toolbar: toolsEl,
        stage: stageEl,
        title: "隐藏标注 · 自测",
        prompt: "相图中高亮的是哪个相区或哪条特性线？",
        items: QUIZ_ITEMS,
        onStart() {
          inspected = null;
          if (playback.state.playing) playback.setPlaying(false);
        },
        onHighlight(item) {
          quizKey = item.key;
          dragging = false;
          updateUI();
          renderAll();
        },
        onClear() {
          quizKey = null;
          updateUI();
          renderAll();
        },
      });

      /* 初始化 */
      syncPreset();
      updateUI();
      drawMain();
      drawMicro();

      return {
        destroy() {
          destroyed = true;
          if (raf) cancelAnimationFrame(raf);
          raf = 0;
          try {
            if (quiz.active) quiz.close();
          } catch (err) {
            /* 忽略卸载过程中的清理错误 */
          }
          main.destroy();
          micro.destroy();
        },
      };
    },
  });
})();
