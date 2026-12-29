/*!
 * 钢的热处理：温度—时间曲线与组织变化 · 交互模型
 * 依据《机械工程基础》（第 5 版）§1-4 钢的热处理（教材第 19–22 页）。
 * 以 45 钢（亚共析钢）为例；Ac1 ≈ 727 °C、Ac3 ≈ 780 °C 为近似值；
 * 马氏体转变开始温度 Ms 与成分、晶粒度、奥氏体化条件有关，本模型取 45 钢示例值
 * ≈350 °C，只作非定量示意（教材所举 230 °C 为示意值，不专指 45 钢）。
 * 硬度均为典型参考值，用于说明规律，不作设计依据。
 * 纯原生实现，可离线运行。
 */
(function () {
  "use strict";

  const A1 = 727; // 共析温度 A1
  const AC3 = 780; // 45 钢 Ac3 近似值
  const MS_EXAMPLE = 350; // 45 钢 Ms 示例值（材料相关，非固定常数；仅作非定量示意）
  const T_AMBIENT = 20;

  const MEDIA = {
    furnace: { name: "随炉冷却", short: "随炉", coolMin: 240, color: "#7ea6ff", rank: "最慢" },
    air: { name: "空冷", short: "空冷", coolMin: 40, color: "#6bc7e8", rank: "较慢" },
    oil: { name: "油冷", short: "油冷", coolMin: 8, color: "#e7b24f", rank: "较快" },
    water: { name: "水冷", short: "水冷", coolMin: 3, color: "#ff7a66", rank: "快" },
    brine: { name: "盐水冷", short: "盐水", coolMin: 2, color: "#ffb067", rank: "最快" },
  };

  const PROCESS = {
    anneal: {
      label: "退火",
      tempLabel: "加热温度",
      range: [600, 950],
      defT: 820,
      holdLabel: "保温时间",
      holdRange: [10, 120],
      defHold: 60,
      fixedMedium: "furnace",
      recT: "810–830 °C",
    },
    normalize: {
      label: "正火",
      tempLabel: "加热温度",
      range: [600, 950],
      defT: 845,
      holdLabel: "保温时间",
      holdRange: [10, 120],
      defHold: 40,
      fixedMedium: "air",
      recT: "830–860 °C",
    },
    quench: {
      label: "淬火",
      tempLabel: "加热温度",
      range: [600, 950],
      defT: 825,
      holdLabel: "保温时间",
      holdRange: [10, 120],
      defHold: 40,
      recT: "810–830 °C",
    },
    temper: {
      label: "回火",
      tempLabel: "回火温度",
      range: [150, 650],
      defT: 550,
      holdLabel: "回火保温时间",
      holdRange: [10, 180],
      defHold: 60,
      recT: "150–650 °C（低于 A1）",
    },
  };
  const PROCESS_ORDER = ["anneal", "normalize", "quench", "temper"];
  const QUENCH_T = 830;
  const QUENCH_HOLD = 40;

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

  /* ───────────────────────── 小画布可点击识别的组织 ───────────────────────── */
  const MICRO_INFO = {
    F: { name: "铁素体 F", desc: "碳溶于 α-Fe 中的固溶体，强度、硬度低，塑性、韧性好。" },
    Pc: { name: "珠光体 P（退火）", desc: "铁素体与渗碳体片层相间；退火随炉缓冷，片层较粗，硬度较低。" },
    Pf: { name: "珠光体 P（正火）", desc: "正火空冷较快，片层更细，强度、硬度比退火高。" },
    A: { name: "奥氏体 A", desc: "碳溶于 γ-Fe 中的固溶体，塑性好；加热到 Ac1 以上开始形成，Ac3 以上完全奥氏体化。" },
    M: { name: "马氏体 M", desc: "碳在 α-Fe 中的过饱和固溶体，针片状；硬度高、塑韧性低，内应力大，必须及时回火。" },
    Mt: { name: "回火马氏体", desc: "低温回火（150–250 °C）产物：保持高硬度和耐磨性，内应力减小、脆性降低。" },
    Tt: { name: "回火托氏体（屈氏体）", desc: "中温回火（350–500 °C）产物：弹性极限和屈服强度高，常用于弹簧和某些模具。" },
    St: { name: "回火索氏体", desc: "高温回火（500–650 °C）产物：淬火 + 高温回火称为调质，综合力学性能好，用于轴、齿轮等。" },
    To: { name: "托氏体（屈氏体）", desc: "极细的珠光体类组织；45 钢油淬时冷却较慢处可能出现，导致硬度不足。" },
  };
  const KIND_SHORT = {
    A: "A",
    F: "F",
    Pc: "P",
    Pf: "P",
    M: "M",
    Mt: "M回",
    Tt: "T回",
    St: "S回",
    To: "托氏体",
  };
  const KIND_ORDER = ["A", "F", "Pc", "Pf", "M", "To", "Mt", "Tt", "St"];

  /* ───────────────────────── 工艺评估 ───────────────────────── */
  function evalHold(proc, hold) {
    const isTemper = proc === "temper";
    const lo = 30;
    const hi = isTemper ? 120 : 90;
    if (hold < lo) return `${isTemper ? "回火保温" : "保温"}时间偏短（< ${lo} min）：工件可能未烧透，组织转变不充分。`;
    if (hold > hi) {
      return isTemper
        ? `回火保温时间偏长（> ${hi} min）：组织转变充分，但氧化、脱碳与能耗增加（示意）。`
        : `保温时间偏长（> ${hi} min）：奥氏体晶粒易粗化，氧化、脱碳倾向增大（示意）。`;
    }
    return "";
  }

  function evalQuenchMedium(medium) {
    if (medium === "brine") {
      return {
        short: "M（省略A残）",
        org: "马氏体 M（针片状）；盐水冷速最快，淬硬层较深。示意图省略少量残余奥氏体 A残",
        hard: "58–62 HRC",
        prop: "硬度高、淬硬层较深；变形和开裂倾向大，适用于形状简单、不易开裂的碳钢件。",
      };
    }
    if (medium === "oil") {
      return {
        short: "M + 托氏体",
        org: "马氏体 M 为主，冷却较慢处可能出现托氏体（屈氏体）；45 钢淬透性较低，油淬难以整体淬硬",
        hard: "40–48 HRC（示意）",
        prop: "冷速较慢，变形、开裂倾向小；但 45 钢油淬后硬度不足、淬硬层浅。",
      };
    }
    return {
      short: "M（省略A残）",
      org: "马氏体 M（针片状）。示意图省略少量残余奥氏体 A残",
      hard: "55–60 HRC",
      prop: "硬度高、耐磨，塑性和韧性低，内应力大；淬火后必须及时回火。",
    };
  }

  function evaluateProcess(proc, T, hold, medium) {
    const m = MEDIA[medium] || MEDIA.water;
    const holdMsg = evalHold(proc, hold);
    const out = {
      title: "推荐范围",
      tone: "good",
      msg: "",
      finalShort: "",
      orgDetail: "",
      hardness: "",
      cooling: "",
      purpose: "",
      property: "",
      tip: "",
    };
    if (proc === "anneal") {
      out.purpose = "降低硬度、改善切削加工性；细化晶粒、改善组织；消除内应力，防止变形或开裂并稳定尺寸。";
      out.cooling = "随炉冷却（最慢）";
      out.finalShort = "F + P";
      out.orgDetail = "铁素体 F + 珠光体 P（接近平衡组织，片层较粗）";
      out.hardness = "170–200 HBW（示意）";
      out.property = "硬度较低、塑性较好，切削加工性改善；为最终热处理做好组织准备。";
      out.tip = "退火：加热到适当温度保温后随炉冷却，冷速最慢，组织接近平衡状态。";
      if (T < A1) {
        out.title = "加热温度低于 A1";
        out.tone = "warn";
        out.finalShort = "F + P（原始组织）";
        out.orgDetail = "按本例 45 钢初始组织（F+P），低于 A1 未奥氏体化";
        out.msg = "加热温度低于 A1（727 °C）：按本例初始状态（F+P），未奥氏体化，达不到完全退火的目的；这种低温加热只能消除部分内应力，不能细化晶粒或改变组织。";
        out.property = "组织基本不变，只能消除部分内应力。";
      } else if (T < AC3) {
        out.title = "未完全奥氏体化";
        out.tone = "warn";
        out.finalShort = "F + P（不完全退火）";
        out.orgDetail = "奥氏体化不完全，先共析铁素体未全部溶入奥氏体，冷却后组织不均匀";
        out.hardness = "170–210 HBW（示意）";
        out.msg = "加热温度在 A1–Ac3 之间：奥氏体化不完全。45 钢完全退火应加热到 Ac3 以上。";
      } else if (T < 810) {
        out.title = "温度略低于推荐范围";
        out.tone = "warn";
        out.msg = "已超过 Ac3、可以完全奥氏体化，但略低于 45 钢完全退火的推荐范围（810–830 °C）。";
      } else if (T > 830) {
        out.title = "温度高于推荐范围";
        out.tone = "warn";
        if (T > 870) {
          out.msg = "加热温度过高：奥氏体晶粒粗大（过热倾向），退火后组织粗大、力学性能下降。";
          out.orgDetail = "奥氏体晶粒粗大，炉冷后得到粗大的 F + P";
        } else {
          out.msg = "温度略高于推荐范围，奥氏体晶粒开始粗化，冷却后珠光体较粗。";
          out.orgDetail = "铁素体 F + 较粗的珠光体 P";
        }
      }
    } else if (proc === "normalize") {
      out.purpose = "细化晶粒，提高强度、硬度（比退火高）；改善低碳钢的切削加工性；作为淬火前的预先热处理。";
      out.cooling = "空冷（较慢）";
      out.finalShort = "F + 细P";
      out.orgDetail = "铁素体 F + 更细的片状珠光体 P（比退火组织细）";
      out.hardness = "200–240 HBW（示意）";
      out.property = "强度、硬度比退火高，塑性、韧性略低；操作简便、生产周期短、比较经济。";
      out.tip = "正火：加热到 Ac3（或 Acm）以上保温后空冷，冷速比退火快，珠光体更细。";
      if (T < A1) {
        out.title = "加热温度低于 A1";
        out.tone = "warn";
        out.finalShort = "F + P（原始组织）";
        out.orgDetail = "未奥氏体化，空冷后组织基本不变";
        out.hardness = "170–200 HBW（变化不大）";
        out.msg = "加热温度低于 A1：不能奥氏体化，正火无法达到细化晶粒的目的。";
        out.property = "组织不变，正火目的无法实现。";
      } else if (T < AC3) {
        out.title = "未完全奥氏体化";
        out.tone = "warn";
        out.finalShort = "F + P（粗细不均）";
        out.orgDetail = "奥氏体化不完全，空冷后得到粗细不均的 F + P";
        out.hardness = "180–220 HBW（示意）";
        out.msg = "加热温度在 A1–Ac3 之间：奥氏体化不完全，不能获得均匀细小的正火组织。";
      } else if (T < 830) {
        out.title = "温度略低于推荐范围";
        out.tone = "warn";
        out.msg = "已完全奥氏体化，但略低于 45 钢正火的推荐范围（830–860 °C）。";
      } else if (T > 860) {
        out.title = "温度高于推荐范围";
        out.tone = "warn";
        if (T > 900) {
          out.msg = "加热温度过高：奥氏体晶粒粗大（过热倾向），正火后组织粗大、塑韧性下降。";
        } else {
          out.msg = "温度偏高：奥氏体晶粒较粗，正火后强度、硬度提高，但塑性和韧性下降。";
        }
      }
    } else if (proc === "quench") {
      const b = evalQuenchMedium(medium);
      out.purpose = "获得马氏体组织，提高硬度、耐磨性和强度；淬火后必须及时回火。";
      out.finalShort = b.short;
      out.orgDetail = b.org;
      out.hardness = b.hard;
      out.property = b.prop;
      out.cooling = `${MEDIA[medium].name}（${MEDIA[medium].rank}）`;
      out.tip = "淬火：亚共析钢加热到 Ac3 以上保温后急冷。冷速必须大于临界冷却速度才能得到马氏体。";
      if (T < A1) {
        out.title = "加热温度低于 A1";
        out.tone = "warn";
        out.finalShort = "F + P（未淬硬）";
        out.orgDetail = "未奥氏体化，冷却后仍为原始 F + P，淬火无效";
        out.hardness = "170–200 HBW（未淬硬）";
        out.msg = "加热温度低于 A1：没有奥氏体化，淬火不能获得马氏体，淬火无效。";
        out.property = "未发生马氏体转变，硬度和耐磨性没有提高。";
      } else if (T < AC3) {
        out.title = "加热不足（未完全奥氏体化）";
        out.tone = "warn";
        out.finalShort = "M + F（未溶铁素体）";
        out.orgDetail = "奥氏体化不完全，未溶铁素体保留到室温，组织不均匀";
        out.hardness = medium === "oil" ? "≤ 40 HRC（示意）" : medium === "brine" ? "48–55 HRC（示意）" : "45–52 HRC（示意）";
        out.msg = "加热温度在 A1–Ac3 之间：奥氏体化不完全，淬火后保留未溶铁素体，硬度不足。";
        out.property = "淬硬不足，未达到正常淬火效果。";
      } else if (T < 810) {
        out.title = "温度略低于推荐范围";
        out.tone = "warn";
        out.msg = "已完全奥氏体化，但略低于 45 钢淬火的推荐范围（810–830 °C）。";
      } else if (T > 830) {
        out.title = "温度高于推荐范围";
        out.tone = "warn";
        if (T > 880) {
          out.msg = "过热：奥氏体晶粒粗大，淬火后得到粗大的马氏体，脆性大、易变形开裂。";
          out.orgDetail = b.org + "；奥氏体晶粒粗大，马氏体较粗";
        } else {
          out.msg = "温度偏高：奥氏体晶粒较粗，淬火后马氏体较粗，变形、开裂倾向增大。";
        }
      }
    } else {
      /* 回火：曲线前段固定为淬火（830 °C 水冷），本段判断回火温度与时间 */
      out.purpose = "稳定淬火组织，消除或减小淬火内应力、稳定尺寸；调整强度、硬度，提高塑性和韧性，获得较好的综合力学性能。回火总是在淬火后进行。";
      out.cooling = "水冷（淬火）+ 空冷（回火）";
      out.tip = "回火温度越高，硬度和强度越低，塑性和韧性越好。";
      if (T < 150) {
        out.title = "回火温度偏低";
        out.tone = "warn";
        out.finalShort = "M（回火不足）";
        out.orgDetail = "低于低温回火下限，组织转变与应力消除不充分";
        out.hardness = "约 60–64 HRC（示意）";
        out.msg = "回火温度低于 150 °C：回火不充分，内应力消除有限，仍保持很高硬度与脆性。";
        out.property = "内应力大、脆性高，组织不稳定。";
      } else if (T <= 250) {
        out.title = "低温回火 · 推荐";
        out.finalShort = "M回（回火马氏体）";
        out.orgDetail = "回火马氏体：保持马氏体针状形态，析出极细的碳化物";
        out.hardness = "58–64 HRC";
        out.property = "减小淬火应力、降低脆性，保持高硬度、高耐磨性；用于刀具、模具、滚动轴承等。";
        out.msg = "低温回火（150–250 °C）：硬度、强度略降，内应力和脆性减小，保持高硬度和耐磨性。";
      } else if (T < 350) {
        out.title = "回火温度过渡区";
        out.tone = "warn";
        out.finalShort = "M回 → T回（过渡）";
        out.orgDetail = "回火马氏体 → 回火托氏体的过渡组织";
        out.hardness = "约 50–58 HRC（示意）";
        out.msg = "教材列出的是 150–250 °C（低温）与 350–500 °C（中温）回火；250–350 °C 为本模型插值的过渡区，不作为推荐工艺。";
        out.property = "硬度、韧性介于低温回火与中温回火之间。";
      } else if (T <= 500) {
        out.title = "中温回火 · 推荐";
        out.finalShort = "T回（回火托氏体）";
        out.orgDetail = "回火托氏体（屈氏体）：保持马氏体位向的极细碳化物与铁素体混合物";
        out.hardness = "35–50 HRC";
        out.property = "显著减小淬火应力，提高弹性极限和屈服强度；用于弹簧和某些模具。";
        out.msg = "中温回火（350–500 °C）：获得回火托氏体，弹性极限和屈服强度较高。";
      } else {
        out.title = "高温回火 · 推荐（调质）";
        out.finalShort = "S回（回火索氏体）";
        out.orgDetail = "回火索氏体：铁素体基体上分布着粒状碳化物";
        out.hardness = "200–350 HBW";
        out.property = "消除淬火应力，强度、塑性、韧性配合良好；淬火 + 高温回火称为调质，广泛用于轴、齿轮等重要中碳钢零件。";
        out.msg = "高温回火（500–650 °C）：获得回火索氏体；淬火 + 高温回火称为调质。";
      }
    }
    if (holdMsg) {
      const heldTitle = out.title.replace(" · 推荐（调质）", "").replace(" · 推荐", "");
      out.title = `${heldTitle} · ${holdMsg.includes("偏短") ? "保温不足" : "保温偏长"}`;
      out.tone = "warn";
      out.msg = (out.msg ? out.msg + " " : "") + holdMsg;
    }
    return out;
  }

  /* ───────────────────────── 温度—时间曲线模型 ───────────────────────── */
  function buildCurve(proc, temp, hold, medium) {
    const segs = [];
    let t = 0;
    function add(kind, group, T0, T1, dur, med, label) {
      if (dur <= 0) return;
      segs.push({ kind, group, T0, T1, t0: t, t1: t + dur, dur, medium: med || null, label: label || "" });
      t += dur;
    }
    const heatDur = 15;
    if (proc === "temper") {
      add("heat", 0, T_AMBIENT, QUENCH_T, heatDur, null, "淬火加热");
      add("hold", 0, QUENCH_T, QUENCH_T, QUENCH_HOLD, null, "淬火保温");
      add("cool", 0, QUENCH_T, T_AMBIENT, MEDIA.water.coolMin, "water", "水冷");
      add("heat", 1, T_AMBIENT, temp, 12, null, "回火加热");
      add("hold", 1, temp, temp, hold, null, "回火保温");
      add("cool", 1, temp, T_AMBIENT, MEDIA.air.coolMin, "air", "空冷");
    } else {
      const med = proc === "quench" ? medium : PROCESS[proc].fixedMedium;
      add("heat", 0, T_AMBIENT, temp, heatDur, null, "加热");
      add("hold", 0, temp, temp, hold, null, "保温");
      add("cool", 0, temp, T_AMBIENT, MEDIA[med].coolMin, med, "冷却");
    }
    return { segs, total: t };
  }

  function momentAt(curve, tt) {
    const total = curve.total;
    let t = clamp(tt, 0, total);
    let seg = curve.segs[curve.segs.length - 1];
    for (const s of curve.segs) {
      if (t <= s.t1 + 1e-9) {
        seg = s;
        break;
      }
    }
    const span = Math.max(1e-6, seg.t1 - seg.t0);
    const f = clamp((t - seg.t0) / span, 0, 1);
    const T = seg.T0 + (seg.T1 - seg.T0) * f;
    return { time: t, seg, T, f };
  }

  function stageText(proc, moment, u) {
    if (u >= 0.999) return "完成 · 已冷至室温";
    const s = moment.seg;
    if (s.kind === "heat") return s.label || "加热";
    if (s.kind === "hold") return s.label || "保温";
    return MEDIA[s.medium] ? MEDIA[s.medium].name : "冷却";
  }
  function curveSummary(proc, temp, hold, medium) {
    if (proc === "temper") {
      return `淬火：${QUENCH_T} °C × ${QUENCH_HOLD} min 水冷 → 回火：${temp} °C × ${hold} min 空冷`;
    }
    const med = proc === "quench" ? medium : PROCESS[proc].fixedMedium;
    return `45 钢 ｜ ${PROCESS[proc].tempLabel} ${temp} °C × ${hold} min ｜ ${MEDIA[med].name}`;
  }

  /* ───────────────────────── 注册模型 ───────────────────────── */
  Lab.register({
    id: "heat-treatment",
    chapter: 1,
    priority: 11,
    title: "钢的热处理：温度—时间曲线",
    subtitle: "切换退火、正火、淬火与回火，调温度、保温时间和冷却介质，看工艺曲线怎样决定组织与硬度。",
    type: "过程动画",
    stars: 5,
    page: "教材第 19–22 页",
    tags: ["退火", "正火", "淬火", "回火", "调质", "显微组织"],

    render(mount) {
      const { ui, draw, palette } = Lab;

      let proc = "quench";
      let tempVal = PROCESS.quench.defT;
      let holdVal = PROCESS.quench.defHold;
      let medium = "water";
      let u = 0;
      let quizKey = null;
      let inspected = null;
      let destroyed = false;
      let raf = 0;
      let lastTs = 0;
      let dragging = false;
      let view = { x0: 46, x1: 600, y0: 400, y1: 42, total: 100 };
      let microHits = [];
      let frameState = null;

      mount.innerHTML = `
        <div class="workbench wb-heat">
          <section class="stage-panel">
            <div class="stage-topbar">
              <div class="stage-heading">
                <div class="stage-title">热处理工艺曲线 · 组织演变</div>
                <div class="stage-subtitle">切换工艺并调整温度、保温时间或冷却介质；点击播放或暂停，看钢在加热、保温、冷却中怎样变化。</div>
              </div>
              <div class="stage-tools" data-tools></div>
            </div>
            <div class="canvas-wrap ht-stage" data-stage>
              <span class="stage-tag"><i></i>温度—时间曲线（示意）</span>
              <div class="ht-board">
                <div class="ht-main" data-main></div>
                <div class="ht-side">
                  <div class="ht-side-title" data-micro-title>显微组织 · 点击晶粒识别</div>
                  <div class="ht-micro" data-micro></div>
                  <div class="ht-micro-cap" data-micro-cap></div>
                </div>
              </div>
            </div>
            <div class="stage-caption">
              <div class="ht-legend-line" data-legend></div>
              <span class="ht-summary" data-summary></span>
              <span class="ht-hint-line">纵轴为温度 T / °C，横轴为时间 t / min（示意，冷却段已按介质压缩）。点击曲线可定位到某一时刻；点击右侧小画布中的晶粒可识别组织。回火曲线的前段（淡色）为淬火，后段为回火。亚共析钢（45 钢）缓冷经过 A+F 区：先析出铁素体，727 °C 左右剩余奥氏体再转变为珠光体。</span>
              <span class="ht-hint-line">示例材料 45 钢：Ac1 ≈ 727 °C、Ac3 ≈ 780 °C（近似值）；马氏体转变开始温度取示例值 M<sub>s</sub> ≈ 350 °C（随成分、晶粒度和奥氏体化条件而变，非定量示意；教材所举 230 °C 只是示意值，不专指 45 钢）。水冷、盐水冷的显微组织只画马氏体，省略少量残余奥氏体 A<sub>残</sub>。硬度均为典型参考值（示意）。</span>
            </div>
          </section>
          <aside class="control-panel">
            <div class="panel-heading"><strong>控制台</strong><span>LIVE</span></div>
            <div class="control-scroll">
              <section class="control-section">
                <h4 class="control-heading">热处理工艺</h4>
                <div data-process></div>
                <div data-temp></div>
                <div data-hold></div>
                <div data-medium></div>
              </section>
              <section class="control-section">
                <h4 class="control-heading">实时读数</h4>
                <div class="readout-grid ht-readouts" data-readouts></div>
              </section>
            </div>
          </aside>
          <div class="ht-explain">
            <div class="ht-explain-title">工艺要点 · 目的、组织与性能</div>
            <div class="ht-callout" data-note></div>
          </div>
        </div>`;

      const toolsEl = mount.querySelector("[data-tools]");
      const stageEl = mount.querySelector("[data-stage]");
      const mainEl = mount.querySelector("[data-main]");
      const microEl = mount.querySelector("[data-micro]");
      const microCap = mount.querySelector("[data-micro-cap]");
      const microTitleEl = mount.querySelector("[data-micro-title]");
      const processEl = mount.querySelector("[data-process]");
      const tempEl = mount.querySelector("[data-temp]");
      const holdEl = mount.querySelector("[data-hold]");
      const mediumEl = mount.querySelector("[data-medium]");
      const readoutsEl = mount.querySelector("[data-readouts]");
      const noteEl = mount.querySelector("[data-note]");
      const legendEl = mount.querySelector("[data-legend]");
      const summaryEl = mount.querySelector("[data-summary]");

      ui.legend(
        legendEl,
        [
          { label: "加热（升温）", color: "#ff8a5c" },
          { label: "保温", color: "#f2b84b" },
          { label: "冷却（颜色随介质变化）", color: "#6bc7e8" },
        ],
        { inline: true },
      );

      /* ── 播放控制 ── */
      const playLabel = document.createElement("span");
      playLabel.className = "ht-play-label";
      playLabel.textContent = "工艺动画";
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
      if (toggleBtn) toggleBtn.title = "工艺动画：开始 / 暂停";
      ui.button(toolsEl, {
        label: "重置",
        className: "btn--ghost btn--sm",
        title: "回到 45 钢水淬默认工艺并重新播放",
        onClick() {
          if (quiz.active) quiz.close();
          inspected = null;
          applyProcess("quench");
          u = 0;
          playback.setPlaying(true);
          refresh();
        },
      });

      /* ── 控件 ── */
      const processSeg = ui.segmented(processEl, {
        label: "工艺选择",
        options: PROCESS_ORDER.map((k) => [
          PROCESS[k].label,
          k,
          k === "temper" ? "淬火 + 回火（回火总在淬火后进行）" : PROCESS[k].label,
        ]),
        value: proc,
        onChange(key) {
          if (!PROCESS[key] || key === proc) return;
          if (quiz.active) quiz.close();
          inspected = null;
          applyProcess(key);
          afterParamChange();
        },
      });
      const tempSlider = ui.slider(tempEl, {
        label: PROCESS[proc].tempLabel,
        min: PROCESS[proc].range[0],
        max: PROCESS[proc].range[1],
        step: 5,
        value: tempVal,
        unit: "°C",
        decimals: 0,
        onInput(v) {
          tempVal = v;
          inspected = null;
          afterParamChange();
        },
      });
      const holdSlider = ui.slider(holdEl, {
        label: PROCESS[proc].holdLabel,
        min: PROCESS[proc].holdRange[0],
        max: PROCESS[proc].holdRange[1],
        step: 5,
        value: holdVal,
        unit: "min",
        decimals: 0,
        onInput(v) {
          holdVal = v;
          inspected = null;
          afterParamChange();
        },
      });
      const mediumSeg = ui.segmented(mediumEl, {
        label: "淬火冷却介质",
        options: [
          ["水冷", "water"],
          ["盐水冷", "brine"],
          ["油冷", "oil"],
        ],
        value: "water",
        onChange(v) {
          medium = v;
          inspected = null;
          afterParamChange();
        },
      });
      mediumSeg.root.classList.add("ht-medium");

      /* ── 读数 ── */
      const rStage = ui.readout(readoutsEl, { label: "当前阶段", value: "加热" });
      const rCurT = ui.readout(readoutsEl, { label: "当前温度", value: "20", unit: "°C" });
      const rCool = ui.readout(readoutsEl, { label: "冷却方式", value: "—" });
      const rHard = ui.readout(readoutsEl, { label: "硬度（典型值）", value: "—" });
      const rOrg = ui.readout(readoutsEl, { label: "最终组织（示意）", value: "—" });
      const rEval = ui.readout(readoutsEl, { label: "工艺评估", value: "—" });
      rOrg.root.classList.add("is-wide");
      rEval.root.classList.add("is-wide");

      /* ── 画布 ── */
      const main = Lab.mountCanvas(mainEl, { label: "钢的热处理温度—时间曲线，可点击或拖动定位到某一时刻" });
      const micro = Lab.mountCanvas(microEl, { label: "45 钢在热处理过程中的显微组织示意，可点击晶粒识别组织" });
      main.canvas.style.touchAction = "none";
      main.canvas.style.cursor = "crosshair";
      micro.canvas.style.touchAction = "manipulation";
      micro.canvas.style.cursor = "pointer";

      function applyProcess(key) {
        proc = key;
        const def = PROCESS[key];
        tempVal = def.defT;
        holdVal = def.defHold;
        if (key === "quench") medium = "water";
        const tl = tempSlider.root.querySelector(".range-label");
        if (tl) tl.textContent = def.tempLabel;
        tempSlider.setRange(def.range[0], def.range[1]);
        tempSlider.set(tempVal, false);
        const hl = holdSlider.root.querySelector(".range-label");
        if (hl) hl.textContent = def.holdLabel;
        holdSlider.setRange(def.holdRange[0], def.holdRange[1]);
        holdSlider.set(holdVal, false);
        mediumEl.hidden = key !== "quench";
        if (key === "quench") mediumSeg.set(medium, false);
        processSeg.set(key, false);
      }

      function afterParamChange() {
        inspected = null;
        u = playback.state.playing ? 0 : 1;
        refresh();
      }

      /* ───────────────────────── 通用绘制辅助 ───────────────────────── */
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
      function segColor(seg) {
        if (seg.kind === "heat") return "#ff8a5c";
        if (seg.kind === "hold") return "#f2b84b";
        return seg.medium && MEDIA[seg.medium] ? MEDIA[seg.medium].color : "#6bc7e8";
      }

      /* ───────────────────────── 温度—时间曲线 ───────────────────────── */
      function drawCurve() {
        if (destroyed || main.w < 20 || main.h < 20) return;
        const curve = buildCurve(proc, tempVal, holdVal, medium);
        const ctx = main.ctx;
        const W = main.w;
        const H = main.h;
        main.begin();
        const compact = W < 470;
        const padL = compact ? 36 : 48;
        const padR = compact ? 12 : 18;
        const padT = 48; // 让出顶部左上角"stage-tag"的位置，避免遮住 1000 °C 刻度
        const padB = compact ? 32 : 36;
        const x0 = padL;
        const x1 = W - padR;
        const y0 = H - padB;
        const y1 = padT;
        const total = Math.max(20, curve.total);
        view = { x0, x1, y0, y1, total };
        const X = (t) => x0 + (t / total) * (x1 - x0);
        const Y = (t) => y0 - (clamp(t, 0, 1000) / 1000) * (y0 - y1);
        const fam = '"Segoe UI", "Microsoft YaHei", "PingFang SC", sans-serif';
        const fs = Math.max(8, Math.min(10.5, W / 78));
        const moment = momentAt(curve, u * total);
        const tt = moment.time;

        ctx.save();
        ctx.fillStyle = "rgba(6,17,14,0.55)";
        ctx.fillRect(x0, y1, x1 - x0, y0 - y1);
        ctx.beginPath();
        ctx.rect(x0, y1, x1 - x0, y0 - y1);
        ctx.clip();
        /* 网格 */
        ctx.lineWidth = 1;
        ctx.strokeStyle = "rgba(244,236,217,0.055)";
        for (let t = 0; t <= 1000; t += 200) {
          ctx.beginPath();
          ctx.moveTo(x0, Math.round(Y(t)) + 0.5);
          ctx.lineTo(x1, Math.round(Y(t)) + 0.5);
          ctx.stroke();
        }
        const stepCandidates = [5, 10, 15, 20, 25, 30, 40, 50, 60, 80, 100];
        let step = 100;
        for (const s of stepCandidates) {
          if (s >= total / 5) {
            step = s;
            break;
          }
        }
        for (let t = 0; t <= total + 1e-6; t += step) {
          ctx.beginPath();
          ctx.moveTo(Math.round(X(t)) + 0.5, y1);
          ctx.lineTo(Math.round(X(t)) + 0.5, y0);
          ctx.stroke();
        }

        /* 临界温度参考线 A1 / Ac3 */
        ctx.setLineDash([5, 5]);
        ctx.strokeStyle = "rgba(242,184,75,0.5)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x0, Y(A1));
        ctx.lineTo(x1, Y(A1));
        ctx.stroke();
        ctx.strokeStyle = "rgba(93,214,176,0.42)";
        ctx.beginPath();
        ctx.moveTo(x0, Y(AC3));
        ctx.lineTo(x1, Y(AC3));
        ctx.stroke();
        ctx.setLineDash([]);

        /* 完整曲线（淡色预览） */
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        curve.segs.forEach((s) => {
          ctx.strokeStyle = segColor(s);
          ctx.globalAlpha = s.group === 0 && proc === "temper" ? 0.26 : 0.32;
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.moveTo(X(s.t0), Y(s.T0));
          ctx.lineTo(X(s.t1), Y(s.T1));
          ctx.stroke();
        });
        ctx.globalAlpha = 1;
        /* 已执行的曲线（高亮） */
        curve.segs.forEach((s) => {
          if (tt <= s.t0) return;
          const tEnd = Math.min(tt, s.t1);
          const fAbs = (tEnd - s.t0) / Math.max(1e-6, s.t1 - s.t0);
          const Te = s.T0 + (s.T1 - s.T0) * fAbs;
          ctx.strokeStyle = segColor(s);
          ctx.globalAlpha = s.group === 0 && proc === "temper" ? 0.6 : 1;
          ctx.lineWidth = Math.max(2.2, 2.8 + Math.min(1.6, W / 500));
          ctx.beginPath();
          ctx.moveTo(X(s.t0), Y(s.T0));
          ctx.lineTo(X(tEnd), Y(Te));
          ctx.stroke();
        });
        ctx.globalAlpha = 1;

        /* 阶段标注（自测时隐藏） */
        if (!quizKey) {
          ctx.save();
          ctx.font = `600 ${Math.max(7.5, fs - 0.5)}px ${fam}`;
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          const placed = [];
          const tryPlace = (label, cx, cy, color) => {
            const w = ctx.measureText(label).width + 10;
            const h = 16;
            let px = clamp(cx, x0 + w / 2 + 2, x1 - w / 2 - 2);
            let py = clamp(cy, y1 + h / 2 + 2, y0 - h / 2 - 6);
            const rect = { x: px - w / 2, y: py - h / 2, w, h };
            for (const r of placed) {
              if (rect.x < r.x + r.w + 3 && rect.x + rect.w + 3 > r.x && rect.y < r.y + r.h + 2 && rect.y + rect.h + 2 > r.y) return;
            }
            placed.push(rect);
            draw.label(ctx, label, px, py, {
              color,
              bg: "rgba(8,20,16,0.72)",
              font: `600 ${Math.max(7.5, fs - 0.5)}px ${fam}`,
              padX: 5,
              padY: 2.5,
            });
          };
          curve.segs.forEach((s) => {
            if (s.kind === "hold") {
              const label = s.label + " " + s.dur + " min";
              const midT = (s.t0 + s.t1) / 2;
              tryPlace(label, X(midT), Y(s.T0) - 14, "#ffd58a");
            } else if (s.kind === "cool") {
              const label = (MEDIA[s.medium] ? MEDIA[s.medium].short : "冷却");
              const midT = (s.t0 * 0.72 + s.t1 * 0.28);
              tryPlace(label, X(midT) + 2, Y(s.T0 + (s.T1 - s.T0) * 0.28) - 13, MEDIA[s.medium] ? MEDIA[s.medium].color : "#9fd6e8");
            }
          });
          ctx.restore();

          /* 临界线标注 */
          ctx.save();
          ctx.font = `600 ${Math.max(7.5, fs - 0.5)}px ${fam}`;
          ctx.textAlign = compact ? "left" : "right";
          ctx.textBaseline = "middle";
          const critX = compact ? x0 + 5 : x1 - 4;
          ctx.fillStyle = "rgba(242,184,75,0.86)";
          ctx.fillText("A1 727 °C", critX, Y(A1) + 9);
          ctx.fillStyle = "rgba(130,226,198,0.86)";
          ctx.fillText("Ac3 ≈ 780 °C", critX, Y(AC3) - 8);
          ctx.restore();

          /* 播放头 */
          ctx.save();
          const px = X(tt);
          const py = Y(moment.T);
          ctx.setLineDash([3, 4]);
          ctx.strokeStyle = "rgba(255,209,102,0.5)";
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(px, y1);
          ctx.lineTo(px, y0);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.beginPath();
          ctx.arc(px, py, 9, 0, Math.PI * 2);
          ctx.fillStyle = "rgba(255,209,102,0.2)";
          ctx.fill();
          ctx.beginPath();
          ctx.arc(px, py, 4.4, 0, Math.PI * 2);
          ctx.fillStyle = "#ffe1a1";
          ctx.fill();
          ctx.strokeStyle = "rgba(9,20,16,0.95)";
          ctx.lineWidth = 1.5;
          ctx.stroke();
          const tag = `${Math.round(moment.T)} °C`;
          ctx.font = `600 ${Math.max(8.5, fs)}px ${fam}`;
          const tw = ctx.measureText(tag).width + 14;
          const align = px + 12 + tw > x1 ? "right" : "left";
          const lx = align === "right" ? px - 12 : px + 12;
          let ly = py - 20;
          if (ly < y1 + 14) ly = py + 22;
          draw.label(ctx, tag, lx, ly, {
            align,
            color: "#ffe9c9",
            bg: "rgba(8,20,16,0.92)",
            border: "rgba(255,209,102,0.45)",
            font: `600 ${Math.max(8.5, fs)}px ${fam}`,
            padX: 6,
            padY: 3,
          });
          ctx.restore();
        }

        /* 自测高亮 */
        if (quizKey) {
          const item = QUIZ_ITEMS.find((q) => q.key === quizKey);
          ctx.fillStyle = "rgba(5,12,10,0.5)";
          ctx.fillRect(x0, y1, x1 - x0, y0 - y1);
          ctx.save();
          ctx.shadowColor = "rgba(255,196,90,0.9)";
          ctx.shadowBlur = 16;
          if (item && item.line != null) {
            ctx.strokeStyle = "#ffe1a1";
            ctx.lineWidth = 4.5;
            ctx.lineCap = "round";
            ctx.beginPath();
            ctx.moveTo(x0, Y(item.line));
            ctx.lineTo(x1, Y(item.line));
            ctx.stroke();
          } else if (item && item.stage) {
            curve.segs.forEach((s) => {
              if (s.kind !== item.stage) return;
              ctx.shadowBlur = 0;
              ctx.fillStyle = "rgba(255,209,102,0.2)";
              ctx.fillRect(X(s.t0), y1, Math.max(1, X(s.t1) - X(s.t0)), y0 - y1);
              ctx.shadowBlur = 14;
              ctx.strokeStyle = "#ffe1a1";
              ctx.lineWidth = 4.2;
              ctx.lineCap = "round";
              ctx.beginPath();
              ctx.moveTo(X(s.t0), Y(s.T0));
              ctx.lineTo(X(s.t1), Y(s.T1));
              ctx.stroke();
              ctx.setLineDash([3, 3]);
              ctx.lineWidth = 1;
              ctx.strokeStyle = "rgba(255,225,161,0.8)";
              ctx.beginPath();
              ctx.moveTo(X(s.t0), y1);
              ctx.lineTo(X(s.t0), y0);
              ctx.moveTo(X(s.t1), y1);
              ctx.lineTo(X(s.t1), y0);
              ctx.stroke();
              ctx.setLineDash([]);
            });
          }
          ctx.restore();
        }
        ctx.restore(); // clip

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
        for (let t = 0; t <= 1000; t += 200) {
          const py = Y(t);
          ctx.strokeStyle = "rgba(244,236,217,0.42)";
          ctx.beginPath();
          ctx.moveTo(x0 - 4, py);
          ctx.lineTo(x0, py);
          ctx.stroke();
          ctx.fillText(String(t), x0 - 6, py);
        }
        ctx.textAlign = "center";
        ctx.textBaseline = "top";
        for (let t = 0; t <= total + 1e-6; t += step) {
          ctx.strokeStyle = "rgba(244,236,217,0.42)";
          ctx.beginPath();
          ctx.moveTo(X(t), y0);
          ctx.lineTo(X(t), y0 + 4);
          ctx.stroke();
          ctx.fillStyle = "rgba(244,236,217,0.5)";
          ctx.fillText(String(Math.round(t)), clamp(X(t), x0 + 8, x1 - 8), y0 + 7);
        }
        ctx.fillStyle = "rgba(244,236,217,0.42)";
        ctx.textAlign = "right";
        ctx.textBaseline = "bottom";
        ctx.fillText("t / min（示意）", x1, H - 2);
        ctx.save();
        ctx.translate(10, (y0 + y1) / 2);
        ctx.rotate(-Math.PI / 2);
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("T / °C", 0, 0);
        ctx.restore();
        ctx.restore();
      }

      /* ───────────────────────── 显微组织 ───────────────────────── */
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
      function getLayout() {
        const W = micro.w;
        const H = micro.h;
        const cols = clamp(Math.round(W / 42), 4, 7);
        const rows = clamp(Math.round(H / 42), 4, 9);
        return grainLayout(W, H, cols, rows, 9);
      }

      /* 根据当前时刻推导每颗晶粒的组织类型（对任意晶粒数 N 都适用）。
       * 45 钢（w_C≈0.45%）缓冷时的组织变化顺序：
       *   加热：原始 F+P →（>A1）珠光体先奥氏体化、A+F →（≥Ac3）全部 A；
       *   缓冷：A →（<Ac3）A+F（先共析铁素体随降温增多）→（<A1）F+P（剩余奥氏体共析转变为珠光体）；
       *   淬火：A →（<Ms 示例值）M；油冷另有部分托氏体；回火：M → M回 / T回 / S回。 */
      function computeMicro(moment) {
        const grains = getLayout();
        const N = grains.length;
        const s = moment.seg;
        const Tcur = moment.T;
        const order = grains.map((g) => g.idx).sort((a, b) => hash(a * 9.13 + 4) - hash(b * 9.13 + 4));
        const nP0 = Math.round(0.572 * N); // 45 钢退火态：珠光体约 57%（质量分数示意）
        const nFmax = N - nP0;
        const origKind = (idx) => (order.indexOf(idx) < nP0 ? "Pc" : "F");
        const productP = proc === "normalize" ? "Pf" : "Pc";
        const kinds = new Array(N).fill("F");
        const group = s.group;
        const fFmax = clamp(nFmax / N, 0, 1);
        /* 45 钢（w_C=0.45%）在 A1–Ac3 之间的平衡先共析铁素体分数（示意，线性化杠杆估算）：
         * A3（≈780 °C）处为 0，A1（727 °C）处为 fFmax。 */
        const ferriteFrac = (Tc) => {
          if (Tc <= A1) return fFmax;
          if (Tc >= AC3) return 0;
          const cG = 0.45 + (0.77 - 0.45) * ((AC3 - Tc) / (AC3 - A1));
          const cA = 0.0218 * ((912 - Tc) / (912 - 727));
          const raw = (cG - 0.45) / Math.max(1e-6, cG - cA);
          const ref = (0.77 - 0.45) / (0.77 - 0.0218);
          return clamp(raw / ref, 0, 1) * fFmax;
        };
        const setOrig = () => order.forEach((idx) => (kinds[idx] = origKind(idx)));
        /* A + F：排序靠后的 nF 颗晶粒为先共析铁素体（与原始 F 组同一批晶粒），其余为奥氏体 */
        const setAF = (fF) => {
          const nF = Math.round(clamp(fF, 0, 1) * N);
          order.forEach((idx, r) => (kinds[idx] = r < N - nF ? "A" : "F"));
        };
        const setHeated = (Tc) => {
          if (Tc <= A1) setOrig();
          else setAF(ferriteFrac(Tc));
        };
        const A_END = proc === "temper" ? 1 : tempVal <= A1 ? 0 : 1 - ferriteFrac(tempVal);

        if (group === 1) {
          /* 回火阶段：淬火后全部为马氏体，再按回火温度转变（加热段取当前温度，保温/冷却段取设定回火温度） */
          const Teff = s.kind === "heat" ? Math.min(Tcur, tempVal) : tempVal;
          if (Teff < 150) {
            kinds.fill("M");
          } else if (Teff <= 250) {
            kinds.fill("Mt");
          } else if (Teff < 350) {
            const f = (Teff - 250) / 100;
            const nT = Math.round(f * N);
            order.forEach((idx, r) => (kinds[idx] = r < nT ? "Tt" : "Mt"));
          } else if (Teff <= 500) {
            kinds.fill("Tt");
          } else {
            kinds.fill("St");
          }
        } else if (s.kind === "heat") {
          setHeated(Tcur);
        } else if (s.kind === "hold") {
          if (proc === "temper") setAF(0); // 回火曲线的淬火前段：830 °C 水冷前全部奥氏体化
          else setHeated(tempVal);
        } else if (proc === "anneal" || proc === "normalize") {
          /* 冷却阶段：完全退火 / 正火缓冷 */
          if (tempVal <= A1) {
            setOrig(); // 加热温度低于 A1：本例初始组织未奥氏体化，冷下来也不变
          } else if (Tcur > A1) {
            /* A+F 区：先共析铁素体随温度降低而增多；此阶段不出现珠光体，也不能直接回到 F+P */
            setAF(ferriteFrac(Tcur));
          } else {
            /* 727 °C 以下：先共析铁素体保留，剩余奥氏体（排序靠前的 nP0 颗晶粒）共析转变为珠光体 */
            const prog = clamp((A1 - Tcur) / 6, 0, 1);
            const nDone = Math.round(prog * nP0);
            order.forEach((idx, r) => {
              if (r < nP0) kinds[idx] = r < nDone ? productP : "A";
              else kinds[idx] = "F";
            });
          }
        } else {
          /* 淬火冷却（含回火曲线的淬火前段）：已奥氏体化的晶粒在 Ms 示例值以下转变为马氏体（示意）；
           * 水冷、盐水冷及回火前段的水冷只画马氏体，省略少量残余奥氏体；
           * 油冷时约 30% 的已奥氏体化区域先生成托氏体（示意）。 */
          const nA = Math.round(clamp(A_END, 0, 1) * N);
          order.forEach((idx, r) => (kinds[idx] = r < nA ? "A" : origKind(idx)));
          if (nA > 0) {
            const medNow = proc === "quench" ? medium : "water";
            if (medNow === "oil") {
              const nTo = Math.round(0.3 * nA);
              const fTo = clamp((600 - Tcur) / 120, 0, 1);
              const nT = Math.round(fTo * nTo);
              for (let r = 0; r < nT; r++) kinds[order[r]] = "To";
              const rest = nA - nTo;
              const fM = clamp((MS_EXAMPLE - Tcur) / (MS_EXAMPLE - T_AMBIENT), 0, 1);
              const nM = Math.round(clamp(fM, 0, 1) * rest);
              for (let r = 0; r < nM; r++) kinds[order[nTo + r]] = "M";
            } else {
              const fM = clamp((MS_EXAMPLE - Tcur) / (MS_EXAMPLE - T_AMBIENT), 0, 1);
              const nM = Math.round(clamp(fM, 0, 1) * nA);
              for (let r = 0; r < nM; r++) kinds[order[r]] = "M";
            }
          }
        }
        const counts = {};
        kinds.forEach((k) => (counts[k] = (counts[k] || 0) + 1));
        const label = KIND_ORDER.filter((k) => counts[k]).map((k) => KIND_SHORT[k]).join(" + ") || "—";
        return { grains, kinds, counts, label };
      }

      function paintGrain(ctx, g, kind, W, H) {
        ctx.save();
        tracePoly(ctx, g.poly);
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
        const needles = (alpha, width, color) => {
          ctx.save();
          ctx.translate(g.cx, g.cy);
          ctx.rotate(rnd(2) * Math.PI);
          ctx.strokeStyle = color;
          ctx.globalAlpha = alpha;
          ctx.lineCap = "round";
          const R = Math.max(g.w, g.h) * 0.8;
          const gap = Math.max(3, Math.min(g.w, g.h) * 0.16);
          for (let i = -3; i <= 3; i++) {
            ctx.lineWidth = width * (0.7 + rnd(20 + i) * 0.6);
            ctx.beginPath();
            ctx.moveTo(i * gap, -R);
            ctx.quadraticCurveTo(i * gap + gap * 0.5, 0, i * gap + gap * 0.2, R);
            ctx.stroke();
          }
          ctx.restore();
        };
        const dots = (count, rMin, rMax, color, alpha) => {
          ctx.fillStyle = color;
          ctx.globalAlpha = alpha;
          for (let i = 0; i < count; i++) {
            const x = g.cx + (rnd(40 + i * 3.1) - 0.5) * g.w * 0.86;
            const y = g.cy + (rnd(70 + i * 2.7) - 0.5) * g.h * 0.86;
            const r = rMin + rnd(i * 1.3 + 5) * (rMax - rMin);
            ctx.beginPath();
            ctx.arc(x, y, r, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.globalAlpha = 1;
        };
        if (kind === "F") {
          fillBase("#ddd3bd");
          ctx.fillStyle = "rgba(90,80,60,0.10)";
          for (let i = 0; i < 5; i++) {
            ctx.beginPath();
            ctx.arc(g.cx + (rnd(10 + i) - 0.5) * g.w * 0.8, g.cy + (rnd(30 + i) - 0.5) * g.h * 0.8, 1 + rnd(i) * 1.4, 0, Math.PI * 2);
            ctx.fill();
          }
        } else if (kind === "A") {
          fillBase("#b6693c");
          const gr = ctx.createLinearGradient(g.cx - g.w / 2, g.cy - g.h / 2, g.cx + g.w / 2, g.cy + g.h / 2);
          gr.addColorStop(0, "rgba(255,182,130,0.30)");
          gr.addColorStop(1, "rgba(60,24,8,0.22)");
          ctx.fillStyle = gr;
          ctx.fillRect(bx, by, big, tall);
        } else if (kind === "Pc") {
          lamellae(5.6, "#efe3cb", 0.92, "#3b4a44", 1.7);
        } else if (kind === "Pf") {
          lamellae(3.0, "#efe3cb", 0.88, "#3b4a44", 1.1);
        } else if (kind === "To") {
          lamellae(2.2, "#efe3cb", 0.78, "#35443f", 0.85);
        } else if (kind === "M") {
          fillBase("#4a5560");
          needles(0.62, 1.8, "#e4edf0");
        } else if (kind === "Mt") {
          fillBase("#3d3b37");
          needles(0.35, 1.3, "#b9b7ad");
          dots(16, 0.8, 1.5, "#f1dfc0", 0.85);
        } else if (kind === "Tt") {
          fillBase("#3a332e");
          dots(34, 0.9, 1.8, "#f1ddbd", 0.85);
          dots(12, 0.6, 1.0, "#ffeccd", 0.7);
        } else if (kind === "St") {
          fillBase("#36302b");
          dots(16, 1.8, 3.0, "#f3e2c6", 0.9);
          dots(10, 0.7, 1.2, "#ffeccd", 0.6);
        } else {
          fillBase("#3b4a44");
        }
        ctx.restore();
      }

      function drawMicro(mic) {
        if (destroyed || micro.w < 20 || micro.h < 20) return;
        const ctx = micro.ctx;
        const W = micro.w;
        const H = micro.h;
        micro.begin();
        microHits = [];
        ctx.save();
        roundRect(ctx, 1, 1, W - 2, H - 2, 9);
        ctx.clip();
        const bg = ctx.createLinearGradient(0, 0, 0, H);
        bg.addColorStop(0, "#15241f");
        bg.addColorStop(1, "#0b1613");
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, W, H);
        const grains = mic.grains;
        grains.forEach((g) => paintGrain(ctx, g, mic.kinds[g.idx], W, H));
        ctx.strokeStyle = "rgba(4,11,9,0.55)";
        ctx.lineWidth = 1;
        grains.forEach((g) => {
          tracePoly(ctx, g.poly);
          ctx.stroke();
        });
        ctx.restore();
        roundRect(ctx, 1.5, 1.5, W - 3, H - 3, 8.5);
        ctx.strokeStyle = "rgba(244,236,217,0.16)";
        ctx.lineWidth = 1;
        ctx.stroke();
        microHits = grains.map((g) => ({ poly: g.poly, kind: mic.kinds[g.idx] }));
      }

      /* ───────────────────────── 刷新与读数 ───────────────────────── */
      function updateReadouts(curve, moment, ev, mic) {
        if (quizKey) {
          rStage.set("—");
          rCurT.set("—");
          rCool.set("—");
          rHard.set("—");
          rOrg.set("—");
          rEval.set("—");
          noteEl.innerHTML = "<strong>自测进行中：</strong>判断曲线中高亮的是哪条线或哪个阶段，选好后会给出说明。";
          microCap.textContent = "自测进行中：请判断曲线中高亮的部分。";
          microTitleEl.textContent = "显微组织 · 自测中";
          summaryEl.textContent = "自测进行中：标注与读数已隐藏。";
          return;
        }
        rStage.set(stageText(proc, moment, u), "accent");
        rCurT.set(String(Math.round(moment.T)));
        rCool.set(ev.cooling, "blue");
        rHard.set(ev.hardness, "warn");
        rOrg.set(ev.finalShort, "accent");
        rEval.set(ev.title, ev.tone);
        const msg = ev.msg || ev.tip;
        noteEl.innerHTML =
          "<strong>目的：</strong>" + ev.purpose + "<br><strong>组织与性能：</strong>" + ev.orgDetail + "；" + ev.property + "<br><strong>提示：</strong>" + msg;
        if (inspected && MICRO_INFO[inspected]) {
          microCap.textContent = "点击识别：" + MICRO_INFO[inspected].name + " — " + MICRO_INFO[inspected].desc;
        } else {
          microCap.textContent = "当前组织（示意）：" + mic.label + "　·　全过程时长约 " + Math.round(curve.total) + " min";
        }
        microTitleEl.textContent = "显微组织 · 点击晶粒识别";
        summaryEl.textContent = "当前工艺：" + curveSummary(proc, tempVal, holdVal, medium);
      }

      function refresh() {
        if (destroyed) return;
        const curve = buildCurve(proc, tempVal, holdVal, medium);
        const moment = momentAt(curve, u * curve.total);
        const ev = evaluateProcess(proc, tempVal, holdVal, medium);
        const mic = computeMicro(moment);
        frameState = { curve, moment, ev, mic };
        updateReadouts(curve, moment, ev, mic);
        drawCurve();
        drawMicro(mic);
      }
      main.onResize = () => refresh();
      micro.onResize = () => refresh();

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
        if (!lastTs) lastTs = ts;
        const dt = Math.min(0.08, Math.max(0, (ts - lastTs) / 1000));
        lastTs = ts;
        if (u >= 0.999) u = 0;
        u = Math.min(1, u + (dt / 17) * playback.state.speed);
        inspected = null;
        refresh();
        if (u >= 1) {
          playback.setPlaying(false);
          return;
        }
        if (playback.state.playing) raf = requestAnimationFrame(frame);
      }

      /* ───────────────────────── 画布交互 ───────────────────────── */
      function seekFromPointer(pos, pause) {
        const { x0, x1, total } = view;
        if (pos.x < x0 - 10 || pos.x > x1 + 10) return false;
        const tt = clamp((pos.x - x0) / (x1 - x0), 0, 1) * total;
        u = clamp(tt / total, 0, 1);
        inspected = null;
        if (pause && playback.state.playing) playback.setPlaying(false);
        refresh();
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
        seekFromPointer(main.getPos(e), true);
      });
      main.canvas.addEventListener("pointermove", (e) => {
        if (!dragging || quizKey) return;
        seekFromPointer(main.getPos(e), false);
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
        inspected = found;
        // 只更新文字，避免重新绘制时清掉高亮
        if (inspected && MICRO_INFO[inspected]) {
          microCap.textContent = "点击识别：" + MICRO_INFO[inspected].name + " — " + MICRO_INFO[inspected].desc;
        } else if (frameState) {
          microCap.textContent = "当前组织（示意）：" + frameState.mic.label + "　·　全过程时长约 " + Math.round(frameState.curve.total) + " min";
        }
      });

      /* ───────────────────────── 自测 ───────────────────────── */
      const QUIZ_ITEMS = [
        {
          key: "q_a1",
          label: `A1（Ac1）线：${A1} °C`,
          detail: "共析温度。回火加热必须低于 A1，否则又会重新奥氏体化，失去回火的意义。",
          line: A1,
        },
        {
          key: "q_ac3",
          label: `A3（Ac3）线：约 ${AC3} °C（45 钢）`,
          detail: "45 钢完全奥氏体化的临界温度（近似值）；完全退火、正火和淬火都要加热到 Ac3 以上。",
          line: AC3,
        },
        { key: "q_heat", label: "加热阶段", detail: "温度升到工艺温度。超过 Ac1 时奥氏体开始形成，超过 Ac3 后完全奥氏体化。", stage: "heat" },
        {
          key: "q_hold",
          label: "保温阶段",
          detail: "使工件烧透、组织均匀化；保温时间与工件尺寸、材质有关，过短烧不透，过长晶粒粗化。",
          stage: "hold",
        },
        {
          key: "q_cool",
          label: "冷却阶段",
          detail: "热处理最重要的工序。冷速不同得到不同组织：炉冷、空冷→铁素体+珠光体，水冷、盐水冷→马氏体（示意省略少量残余奥氏体），油冷→马氏体+托氏体（45 钢，示意）。",
          stage: "cool",
        },
      ];
      const quiz = ui.selfTest({
        toolbar: toolsEl,
        stage: stageEl,
        title: "隐藏标注 · 自测",
        prompt: "曲线中高亮的是哪条线或哪个阶段？",
        items: QUIZ_ITEMS,
        onStart() {
          inspected = null;
          dragging = false;
          if (playback.state.playing) playback.setPlaying(false);
        },
        onHighlight(item) {
          quizKey = item.key;
          refresh();
        },
        onClear() {
          quizKey = null;
          refresh();
        },
      });

      /* 初始化 */
      applyProcess("quench");
      u = 0;
      refresh();
      playback.setPlaying(true);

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
