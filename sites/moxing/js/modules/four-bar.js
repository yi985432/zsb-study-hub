/*!
 * 铰链四杆机构综合模拟器
 * 杆长条件、机架切换、急回特性、压力角/传动角、死点与连杆点轨迹。
 */
(function () {
  "use strict";

  const ui = Lab.ui;
  const util = Lab.util;
  const draw = Lab.draw;
  const P = Lab.palette;

  const DEFAULTS = { AB: 30, BC: 70, CD: 50, AD: 80 };
  const LINK_NAMES = ["AB", "BC", "CD", "AD"];

  // 每种机架对应两种主动件取法。g1 为主动件铰点，g2 为从动件固定铰点，
  // p 为主动件活动铰点，q 为从动件活动铰点。
  const FRAMES = {
    AD: {
      left: { driver: "AB", g1: "A", g2: "D", p: "B", q: "C", coupler: "BC", follower: "CD" },
      right: { driver: "CD", g1: "D", g2: "A", p: "C", q: "B", coupler: "BC", follower: "AB" },
      candidates: ["AB", "CD"],
    },
    AB: {
      left: { driver: "AD", g1: "A", g2: "B", p: "D", q: "C", coupler: "CD", follower: "BC" },
      right: { driver: "BC", g1: "B", g2: "A", p: "C", q: "D", coupler: "CD", follower: "AD" },
      candidates: ["AD", "BC"],
    },
    BC: {
      left: { driver: "AB", g1: "B", g2: "C", p: "A", q: "D", coupler: "AD", follower: "CD" },
      right: { driver: "CD", g1: "C", g2: "B", p: "D", q: "A", coupler: "AD", follower: "AB" },
      candidates: ["AB", "CD"],
    },
    CD: {
      left: { driver: "BC", g1: "C", g2: "D", p: "B", q: "A", coupler: "AB", follower: "AD" },
      right: { driver: "AD", g1: "D", g2: "C", p: "A", q: "B", coupler: "AB", follower: "BC" },
      candidates: ["AD", "BC"],
    },
  };

  function circleIntersect(c1, r1, c2, r2, sign) {
    const dx = c2.x - c1.x;
    const dy = c2.y - c1.y;
    const d = Math.hypot(dx, dy);
    if (d < 1e-9) return null;
    // 允许两圆相切（共线极位）的构型；相切时 h = 0，仍是一个有效装配位置。
    // 特别地，Grashof 等号情形（如 30+80=70+40、平行双曲柄）必须把相切解计入。
    if (d > r1 + r2 + 1e-7 || d < Math.abs(r1 - r2) - 1e-7) return null;
    const a = (r1 * r1 - r2 * r2 + d * d) / (2 * d);
    const h2 = r1 * r1 - a * a;
    if (h2 < -1e-5) return null;
    const h = Math.sqrt(Math.max(0, h2));
    const mx = c1.x + (a * dx) / d;
    const my = c1.y + (a * dy) / d;
    return { x: mx + (sign * -dy * h) / d, y: my + (sign * dx * h) / d };
  }

  Lab.register({
    id: "four-bar",
    chapter: 5,
    priority: 1,
    title: "铰链四杆机构综合模拟器",
    subtitle: "拖动四根杆的长度，切换机架与主动件，实时判断机构类型、急回特性、压力角与死点，并观察连杆点轨迹。",
    type: "运动仿真",
    stars: 5,
    page: "教材第 131–138 页",
    tags: ["杆长条件", "急回特性", "压力角", "死点"],

    render(mount, Lab) {
      const lengths = { ...DEFAULTS };
      let frame = "AD";
      let driver = "AB";
      let driverSide = "left";
      let cfg = null;
      let range = { full: true, start: 0, end: Math.PI * 2 };
      let lr = null;
      let typeText = "—";
      let branchSign = 1; // +1：同向装配；−1：交叉装配（两套装配分支）
      let assemblyMode = "parallel"; // parallel：同向/平行装配；cross：交叉/反向装配
      let critical = false; // 杆长条件取等号 → 共线位置运动不确定
      let closureState = "ok"; // ok / flat / open
      let qr = null;
      let deadPoint = null;
      let ghost = null;
      let trace = [];
      let traceOn = true;
      let pointT = 0.5;
      let view = { scale: 1, ox: 0, oy: 0, ready: false };
      let phi = 0.9;
      let oscPhase = Math.PI / 2;
      let showLabels = true;
      let quizKey = null;
      let destroyed = false;
      let raf = 0;
      let last = performance.now();

      mount.innerHTML = `
        <div class="workbench wb-fourbar">
          <section class="stage-panel">
            <div class="stage-topbar">
              <div class="stage-heading">
                <div class="stage-title">四杆机构 · 实时运动</div>
                <div class="stage-subtitle">改杆长、换机架、换主动件或装配方式，右侧判断同步更新</div>
              </div>
              <div class="stage-tools" data-tools></div>
            </div>
            <div class="canvas-wrap" data-stage>
              <span class="stage-tag"><i></i>单自由度 · 实时求解</span>
            </div>
            <div class="stage-caption">
              <strong>看什么：</strong>暖色是主动件，绿色是连杆，青色是从动件，灰色带支座的是机架；细虚线是连杆上 E 点的运动轨迹。
              曲柄摇杆机构以摇杆为主动件时，连杆与从动曲柄共线的极位是死点。双曲柄机构没有往复行程，行程速比系数不适用。
            </div>
          </section>
          <aside class="control-panel">
            <div class="panel-heading"><strong>控制台</strong><span>FOUR-BAR</span></div>
            <div class="control-scroll">
              <section class="control-section">
                <h4 class="control-heading">四杆长度</h4>
                <div data-lengths></div>
                <div class="fb-inline-tools">
                  <button class="tool-btn" type="button" data-reset-lengths>恢复默认杆长</button>
                </div>
              </section>
              <section class="control-section">
                <h4 class="control-heading">机架与主动件</h4>
                <div data-frame></div>
                <div data-driver></div>
                <div data-assembly></div>
                <p class="panel-note fb-driver-note" data-driver-note></p>
              </section>
              <section class="control-section">
                <h4 class="control-heading">连杆点 E</h4>
                <div data-e-slider></div>
              </section>
              <section class="control-section">
                <h4 class="control-heading">实时读数</h4>
                <div class="readout-grid" data-readouts></div>
              </section>
              <section class="control-section">
                <button class="btn btn--ghost btn--sm fb-dead-btn" type="button" data-dead disabled>停在死点</button>
                <p class="panel-note fb-dead-note" data-dead-note></p>
              </section>
            </div>
          </aside>
        </div>`;

      const stageEl = mount.querySelector("[data-stage]");
      const toolsEl = mount.querySelector("[data-tools]");
      const lengthsHost = mount.querySelector("[data-lengths]");
      const frameHost = mount.querySelector("[data-frame]");
      const driverHost = mount.querySelector("[data-driver]");
      const assemblyHost = mount.querySelector("[data-assembly]");
      const eHost = mount.querySelector("[data-e-slider]");
      const readoutHost = mount.querySelector("[data-readouts]");
      const driverNote = mount.querySelector("[data-driver-note]");
      const deadBtn = mount.querySelector("[data-dead]");
      const deadNote = mount.querySelector("[data-dead-note]");
      const c = Lab.mountCanvas(stageEl, { label: "铰链四杆机构运动画布" });
      const ctx = c.ctx;

      /* ── 控件 ── */

      const lengthSliders = {};
      LINK_NAMES.forEach((name) => {
        const handle = ui.slider(lengthsHost, {
          label: `${name} 杆长${name === "AD" ? "（默认机架）" : name === "BC" ? "（默认连杆）" : ""}`,
          min: 20,
          max: 100,
          step: 1,
          value: lengths[name],
          unit: "mm",
          decimals: 0,
          onInput(v) {
            lengths[name] = v;
            rebuildKinematics(true);
            rebuildDriverOptions();
            updateReadouts();
            drawScene();
          },
        });
        lengthSliders[name] = handle;
      });

      mount.querySelector("[data-reset-lengths]").addEventListener("click", () => {
        LINK_NAMES.forEach((name) => {
          lengths[name] = DEFAULTS[name];
          lengthSliders[name].set(DEFAULTS[name]);
        });
        branchSign = 1;
        assemblyMode = "parallel";
        if (assemblySeg) assemblySeg.set("1");
        rebuildKinematics(true);
        rebuildDriverOptions();
        updateReadouts();
        drawScene();
      });

      let assemblySeg = null;
      let driverSeg = null;

      const frameSeg = ui.segmented(frameHost, {
        label: "机架选择",
        options: ["AD", "AB", "BC", "CD"],
        value: frame,
        onChange(v) {
          frame = v;
          driver = FRAMES[frame].candidates[0];
          branchSign = 1;
          assemblyMode = "parallel";
          if (assemblySeg) assemblySeg.set("1");
          rebuildKinematics(true);
          rebuildDriverOptions();
          updateReadouts();
          drawScene();
        },
      });

      assemblySeg = ui.segmented(assemblyHost, {
        label: "装配方式",
        options: [
          ["同向装配", "1"],
          ["交叉装配", "-1"],
        ],
        value: "1",
        onChange(v) {
          assemblyMode = String(v) === "-1" ? "cross" : "parallel";
          branchSign = assemblyMode === "cross" ? -1 : 1;
          rebuildKinematics(true);
          rebuildDriverOptions();
          updateReadouts();
          drawScene();
        },
      });

      ui.slider(eHost, {
        label: "E 点在连杆上的位置（由 P 到 Q）",
        min: 0,
        max: 100,
        step: 1,
        value: pointT * 100,
        unit: "%",
        decimals: 0,
        onInput(v) {
          pointT = util.clamp(v / 100, 0, 1);
          rebuildTrace();
          rebuildView();
          drawScene();
        },
      });

      const traceToggle = ui.toggle(eHost, {
        value: true,
        label: "连杆点轨迹",
        onChange(on) {
          traceOn = on;
          drawScene();
        },
      });
      traceToggle.root.classList.add("fb-trace-toggle");

      const playback = ui.playback(toolsEl, { playing: true, speed: 1 });
      const labelsToggle = ui.toggle(toolsEl, {
        value: true,
        label: "显示标注",
        onChange(on) {
          showLabels = on;
          drawScene();
        },
      });

      const quizItems = [
        { key: "AB", label: "AB 杆", detail: "AB 杆的一端与机架铰接于 A，另一端与连杆铰接于 B；它的长度参与杆长条件与机构类型判断。" },
        { key: "BC", label: "BC 杆", detail: "BC 是连杆，连接两根连架杆；曲柄摇杆机构中常用其上一点作连杆曲线。" },
        { key: "CD", label: "CD 杆", detail: "CD 杆绕 D 点摆动或整周回转，具体取决于机架与杆长条件。" },
        { key: "AD", label: "AD 杆", detail: "AD 是机架（固定构件），在图中用支座和灰色带斜线的机架线表示。" },
        { key: "alpha", label: "压力角 α", detail: "压力角是连杆对从动件的驱动力方向与其作用点速度方向所夹的锐角，α = 90° − γ。" },
        { key: "gamma", label: "传动角 γ", detail: "传动角是连杆与从动件所夹的锐角；γ 越大传力性能越好，γ = 0 时出现死点。" },
        { key: "E", label: "连杆点 E", detail: "E 点在连杆上，随连杆作平面运动，其轨迹称为连杆曲线。" },
      ];
      const quiz = ui.selfTest({
        toolbar: toolsEl,
        stage: stageEl,
        title: "隐藏标注 · 自测",
        prompt: "高亮的是哪一项？",
        items: quizItems,
        onHighlight(item) {
          quizKey = item.key;
          drawScene();
        },
        onClear() {
          quizKey = null;
          drawScene();
        },
      });

      // 自测讲解随当前机架、主动件与连杆实时更新；
      // 例如取 AB 为机架时，CD 才是连杆，不能沿用默认 AD 机架下的角色。
      function updateQuizItems() {
        if (!cfg) return;
        LINK_NAMES.forEach((name) => {
          const item = quizItems.find((it) => it.key === name);
          if (!item) return;
          let role = "构件";
          if (name === frame) role = "机架（固定构件）";
          else if (name === cfg.coupler) role = "连杆";
          else if (name === driver) role = "主动件（连架杆）";
          else if (name === cfg.follower) role = "从动件（连架杆）";
          item.detail = `${name} 杆当前是${role}，连接 ${name[0]}、${name[1]} 两铰点；它的长度参与杆长条件和机构类型判断。`;
        });
        const eItem = quizItems.find((it) => it.key === "E");
        if (eItem) {
          eItem.detail = `E 点位于当前连杆 ${cfg.coupler} 上，随连杆作平面运动，其轨迹称为连杆曲线。`;
        }
      }

      /* ── 读数 ── */

      const ro = {};
      function makeReadout(key, label, unit) {
        ro[key] = ui.readout(readoutHost, { label, unit });
      }
      makeReadout("type", "机构类型");
      makeReadout("driver", "主动件");
      makeReadout("theta", "极位夹角 θ", "°");
      makeReadout("k", "行程速比系数 K");
      makeReadout("gamma", "当前传动角 γ", "°");
      makeReadout("alpha", "当前压力角 α", "°");
      makeReadout("condition", "杆长条件");
      makeReadout("extreme", "最短杆 / 最长杆");
      makeReadout("e", "连杆点 E");

      /* ── 运动学 ── */

      function solve(theta, config) {
        const g1 = config.g1;
        const g2 = config.g2;
        const p = config.p;
        const q = config.q;
        const Lf = lengths[frame];
        const R1 = lengths[config.driver];
        const R2 = lengths[config.coupler];
        const R3 = lengths[config.follower];
        const G1 = { x: 0, y: 0 };
        const G2 = { x: Lf, y: 0 };
        const Pb = { x: R1 * Math.cos(theta), y: R1 * Math.sin(theta) };
        let Q = null;
        let singular = false;
        if (approxLen(lengths.AB, lengths.CD) && approxLen(lengths.BC, lengths.AD)) {
          // 交叉支路是平行支路的活动铰点关于两圆心连线的镜像。
          const px = Pb.x, py = Pb.y;
          if (assemblyMode === "parallel") {
            Q = {x: Lf + px, y: py};
          } else {
            const dx = px - Lf, dy = py, d2 = dx * dx + dy * dy;
            if (approxLen(R1, Lf)) return {ok:false, G1, G2, P:Pb, Q:null, singular:true};
            const k = 2 * (px * dx + py * dy) / d2;
            Q = {x: Lf + k * dx - px, y: k * dy - py};
          }
          singular = Math.abs(py) < 1e-8;
        } else {
          Q = circleIntersect(Pb, R2, G2, R3, branchSign);
        }
        if (!Q) {
          const d = Math.hypot(Pb.x - G2.x, Pb.y - G2.y);
          // 两圆重合（P 与 G2 重合且 R2 = R3）：从动件位置不唯一，
          // 取一个确定的分支方向继续计算；此时属于共线/奇异位置。
          if (d < 1e-7 && Math.abs(R2 - R3) < 1e-7) {
            const ang = theta + branchSign * Math.PI * 0.5;
            Q = { x: G2.x + R3 * Math.cos(ang), y: G2.y + R3 * Math.sin(ang) };
            singular = true;
          } else {
            return { ok: false, G1, G2, P: Pb, Q: null, singular: false };
          }
        }
        return { ok: true, G1, G2, P: Pb, Q, singular };
      }

      function configFor(side) {
        return FRAMES[frame][side];
      }

      function getFeasibleRange(config) {
        const N = 720;
        const step = (Math.PI * 2) / N;
        const valid = [];
        for (let i = 0; i < N; i++) valid.push(!!solve(i * step, config).Q);
        const count = valid.reduce((a, b) => a + (b ? 1 : 0), 0);
        if (count === 0) return { full: false, empty: true, start: 0, end: 0, fraction: 0 };
        if (count === N) return { full: true, empty: false, start: 0, end: Math.PI * 2, fraction: 1 };

        // 在 0..6π 上寻找最长可行区间，避免跨 0 的区间被切断。
        let best = { start: 0, end: 0, length: -1 };
        let i = 0;
        const M = N * 3;
        while (i < M) {
          if (!valid[i % N]) {
            i += 1;
            continue;
          }
          let j = i;
          while (j + 1 < M && valid[(j + 1) % N]) j += 1;
          const a = i * step;
          const b = (j + 1) * step;
          if (b - a > best.length) best = { start: a, end: b, length: b - a };
          i = j + 1;
        }
        // 把区间端点用二分法收紧到真正的装配极限位置；否则离散采样会漏掉
        // γ = 0 的极位（死点），也会让摇杆端点看起来“差一点”。
        let start = best.start;
        let end = best.end;
        let lo = start - step;
        let hi = start;
        for (let k = 0; k < 45; k++) {
          const mid = (lo + hi) / 2;
          if (solve(mid, config).Q) hi = mid;
          else lo = mid;
        }
        start = hi;
        lo = end - step;
        hi = end;
        for (let k = 0; k < 45; k++) {
          const mid = (lo + hi) / 2;
          if (solve(mid, config).Q) lo = mid;
          else hi = mid;
        }
        end = lo;
        return { full: false, empty: false, start, end, fraction: (end - start) / (Math.PI * 2) };
      }

      function acuteAngle(u, v) {
        const dot = Math.abs(u.x * v.x + u.y * v.y);
        const len = Math.hypot(u.x, u.y) * Math.hypot(v.x, v.y) || 1;
        return Math.acos(util.clamp(dot / len, -1, 1));
      }

      function readAngles(s) {
        if (!s.ok) return { gamma: 0, alpha: 0 };
        const u = { x: s.P.x - s.Q.x, y: s.P.y - s.Q.y };
        const v = { x: s.G2.x - s.Q.x, y: s.G2.y - s.Q.y };
        const gamma = acuteAngle(u, v);
        return { gamma, alpha: Math.PI / 2 - gamma };
      }

      function analyzeQuickReturn(config) {
        const N = 1440;
        const step = (Math.PI * 2) / N;
        const samples = [];
        let prev = null;
        let offset = 0;
        let min = { a: Infinity, i: 0 };
        let max = { a: -Infinity, i: 0 };
        for (let i = 0; i < N; i++) {
          const theta = i * step;
          const s = solve(theta, config);
          if (!s.ok) return null;
          let a = Math.atan2(s.Q.y - s.G2.y, s.Q.x - s.G2.x);
          if (prev != null) {
            while (a + offset - prev > Math.PI) offset -= Math.PI * 2;
            while (a + offset - prev < -Math.PI) offset += Math.PI * 2;
          }
          const unwrapped = a + offset;
          prev = unwrapped;
          samples.push({ theta, Q: s.Q, a: unwrapped });
          if (unwrapped < min.a) min = { a: unwrapped, i };
          if (unwrapped > max.a) max = { a: unwrapped, i };
        }
        let diff = Math.abs((max.i - min.i) * step) % (Math.PI * 2);
        if (diff > Math.PI * 2) diff = Math.PI * 2;
        const theta = Math.abs(Math.PI - diff);
        const K = theta < Math.PI - 1e-4 ? (Math.PI + theta) / (Math.PI - theta) : NaN;
        return {
          theta,
          K: Number.isFinite(K) ? K : 1,
          iMin: min.i,
          iMax: max.i,
          phiMin: min.i * step,
          phiMax: max.i * step,
          samples,
          config,
        };
      }

      function findDeadPoint(config, rg) {
        if (!rg || rg.empty) return null;
        const N = rg.full ? 720 : 420;
        let best = { gamma: Infinity, phi: 0 };
        for (let i = 0; i <= N; i++) {
          const theta = rg.full ? (i / N) * Math.PI * 2 : util.lerp(rg.start, rg.end, i / N);
          const s = solve(theta, config);
          if (!s.ok) continue;
          const g = readAngles(s).gamma;
          if (g < best.gamma) best = { gamma: g, phi: theta };
        }
        return best.gamma < util.rad(0.9) ? { phi: best.phi, gamma: best.gamma } : null;
      }

      function approxLen(a, b) {
        return Math.abs(a - b) < 0.5;
      }

      function emptyRange() {
        return { full: false, empty: true, start: 0, end: 0, fraction: 0 };
      }

      function fullRange() {
        return { full: true, empty: false, start: 0, end: Math.PI * 2, fraction: 1 };
      }

      // 交叉支路 dφ/dθ = (R1² − Lf²) / |P−G2|²。仅当连架杆短于机架时反向。
      function classify() {
        const items = LINK_NAMES.map((n) => ({ n, v: lengths[n] })).sort((a, b) => a.v - b.v);
        const minV = items[0].v;
        const maxV = items[3].v;
        const minNames = items.filter((x) => Math.abs(x.v - minV) < 1e-9).map((x) => x.n);
        const otherSum = items[1].v + items[2].v;
        const total = items.reduce((sum, x) => sum + x.v, 0);
        const sumOthers = total - maxV;
        const cond = minV + maxV <= otherSum + 0.5;
        const tol = 0.5;
        let leftFull = false;
        let rightFull = false;
        let text = "双摇杆机构";
        let fL = emptyRange();
        let fR = emptyRange();
        critical = false;
        closureState = "ok";

        // 1) 先按杆长判断能否闭合。最长杆大于其余三杆之和时，
        //    四边形根本不存在；仅换机架不能解决。等号则是共线退化。
        if (assemblyMode === "cross" && maxV === minV) {
          closureState = "overlap";
          text = "交叉支路退化";
        } else if (maxV > sumOthers + tol) {
          closureState = "open";
          text = "不能组成闭合机构";
        } else if (Math.abs(maxV - sumOthers) <= tol) {
          closureState = "flat";
          text = "共线奇异机构";
        } else if (!cond) {
          // 2) 非 Grashof：任何取法都没有曲柄，只能是双摇杆；
          //    但两连架杆仍有各自的可行摆动区间。
          fL = getFeasibleRange(configFor("left"));
          fR = getFeasibleRange(configFor("right"));
          text = "双摇杆机构";
        } else {
          // 3) Grashof：区分曲柄摇杆、双曲柄、双摇杆。先识别等长/对边相等
          //    的特殊情形，再用数值可行区间判断哪根连架杆能整周回转。
          critical = Math.abs(minV + maxV - otherSum) <= tol;
          const fLnum = getFeasibleRange(configFor("left"));
          const fRnum = getFeasibleRange(configFor("right"));
          const oppEq = approxLen(lengths.AB, lengths.CD) && approxLen(lengths.BC, lengths.AD);
          const dLeft = configFor("left").driver;
          const dRight = configFor("right").driver;
          if (oppEq) {
            // 转向由装配支路和杆长比共同决定。
            leftFull = true;
            rightFull = true;
          } else if (minNames.length === 1) {
            const shortest = minNames[0];
            if (shortest === frame) {
              leftFull = true;
              rightFull = true;
            } else if (shortest === dLeft) {
              leftFull = true;
              rightFull = false;
            } else if (shortest === dRight) {
              leftFull = false;
              rightFull = true;
            } else {
              // 最短杆是连杆 → 两连架杆均为摇杆。
              leftFull = false;
              rightFull = false;
            }
          } else {
            leftFull = !!fLnum.full;
            rightFull = !!fRnum.full;
          }
          fL = leftFull ? fullRange() : fLnum.empty ? emptyRange() : fLnum;
          fR = rightFull ? fullRange() : fRnum.empty ? emptyRange() : fRnum;
          if (leftFull && rightFull) {
            if (oppEq) text = assemblyMode === "parallel" ? "平行双曲柄机构" :
              lengths[dLeft] < lengths[frame] ? "反向双曲柄机构" : "双曲柄机构（交叉装配）";
            else text = "双曲柄机构";
          } else if (leftFull || rightFull) {
            text = "曲柄摇杆机构";
          } else {
            text = "双摇杆机构";
          }
        }

        lr = { leftFull, rightFull, leftRange: fL, rightRange: fR };
        return text;
      }

      function rebuildTrace() {
        trace = [];
        if (!cfg || !range || range.empty) return;
        const N = 260;
        for (let i = 0; i <= N; i++) {
          const theta = range.full ? (i / N) * Math.PI * 2 : util.lerp(range.start, range.end, i / N);
          const s = solve(theta, cfg);
          if (!s.ok) continue;
          trace.push({
            x: s.P.x + (s.Q.x - s.P.x) * pointT,
            y: s.P.y + (s.Q.y - s.P.y) * pointT,
          });
        }
      }

      function ghostForCurrentDriver() {
        ghost = null;
        if (!lr) return;
        const isCrankDriver = driverSide === "left" ? lr.leftFull : lr.rightFull;
        if (typeText === "曲柄摇杆机构" && isCrankDriver && qr) {
          const s1 = solve(qr.phiMin, cfg);
          const s2 = solve(qr.phiMax, cfg);
          if (s1.ok && s2.ok) {
            ghost = { center: s1.G1, points: [s1.P, s2.P], isCrankDriver: true };
          }
        } else if (typeText === "曲柄摇杆机构" && !isCrankDriver) {
          const s1 = solve(range.start, cfg);
          const s2 = solve(range.end, cfg);
          if (s1.ok && s2.ok) {
            ghost = { center: s1.G2, points: [s1.Q, s2.Q], isCrankDriver: false };
          }
        }
      }

      function rebuildKinematics(resetPhase) {
        driverSide = FRAMES[frame].left.driver === driver ? "left" : "right";
        cfg = configFor(driverSide);
        const paired = lengths.AB === lengths.CD && lengths.AD === lengths.BC;
        assemblySeg.root.querySelectorAll(".seg-btn").forEach((button, i) => {
          button.textContent = paired ? (i ? "交叉装配" : "平行装配") : (i ? "装配支路二" : "装配支路一");
        });
        typeText = classify();
        updateQuizItems();
        range = driverSide === "left" ? lr.leftRange : lr.rightRange;
        if (range.empty) {
          qr = null;
          deadPoint = null;
          ghost = null;
          trace = [];
          view.ready = false;
          return;
        }
        qr = null;
        // analyzeQuickReturn 需要“曲柄为主动件”的求解坐标。若当前主动件是摇杆，
        // 单独用曲柄侧配置算 θ/K，只用于读数。
        if (typeText === "曲柄摇杆机构") {
          const crankSide = lr.leftFull ? "left" : "right";
          qr = analyzeQuickReturn(configFor(crankSide));
        }
        deadPoint = range.full && !critical ? null : findDeadPoint(cfg, range);
        rebuildTrace();
        if (resetPhase) {
          if (range.full) phi = 0.9;
          else {
            oscPhase = Math.PI / 2;
            phi = (range.start + range.end) / 2;
          }
        }
        ghostForCurrentDriver();
        rebuildView();
      }

      function rebuildView() {
        if (!cfg || !range || range.empty || c.w < 20 || c.h < 20) {
          view.ready = false;
          return;
        }
        let minX = Infinity;
        let maxX = -Infinity;
        let minY = Infinity;
        let maxY = -Infinity;
        const add = (p) => {
          if (!p) return;
          minX = Math.min(minX, p.x);
          maxX = Math.max(maxX, p.x);
          minY = Math.min(minY, p.y);
          maxY = Math.max(maxY, p.y);
        };
        const N = 160;
        for (let i = 0; i <= N; i++) {
          const theta = range.full ? (i / N) * Math.PI * 2 : util.lerp(range.start, range.end, i / N);
          const s = solve(theta, cfg);
          if (!s.ok) continue;
          add(s.G1);
          add(s.G2);
          add(s.P);
          add(s.Q);
          add({ x: s.P.x + (s.Q.x - s.P.x) * pointT, y: s.P.y + (s.Q.y - s.P.y) * pointT });
        }
        trace.forEach(add);
        if (!Number.isFinite(minX)) {
          view.ready = false;
          return;
        }
        // 给地面支座和文字留出空间。
        const marginX = 56;
        const marginTop = 44;
        const marginBottom = 58;
        const spanX = Math.max(1, maxX - minX);
        const spanY = Math.max(1, maxY - minY);
        const scale = Math.min((c.w - marginX * 2) / spanX, (c.h - marginTop - marginBottom) / spanY);
        view.scale = Math.max(0.35, scale);
        view.ox = c.w / 2 - ((minX + maxX) / 2) * view.scale;
        view.oy = marginTop + (c.h - marginTop - marginBottom) / 2 + ((minY + maxY) / 2) * view.scale;
        view.ready = true;
      }

      function toScreen(p) {
        return [view.ox + p.x * view.scale, view.oy - p.y * view.scale];
      }

      /* ── 读数更新 ── */

      function updateReadouts() {
        const sorted = LINK_NAMES.map((n) => ({ n, v: lengths[n] })).sort((a, b) => a.v - b.v);
        const minV = sorted[0].v;
        const maxV = sorted[sorted.length - 1].v;
        const minNames = sorted.filter((x) => Math.abs(x.v - minV) < 0.5).map((x) => x.n);
        const maxNames = sorted.filter((x) => Math.abs(x.v - maxV) < 0.5).map((x) => x.n);
        const otherSum = sorted
          .slice(1, 3)
          .reduce((sum, x) => sum + x.v, 0);
        const condMet = minV + maxV <= otherSum + 0.5;
        const sumLeft = minV + maxV;
        const sumOthers = sorted.reduce((sum, x) => sum + x.v, 0) - maxV;

        const typeTone =
          closureState !== "ok" ? "red" : critical || typeText === "双摇杆机构" ? "warn" : "accent";
        ro.type.set(typeText, typeTone);
        ro.driver.set(`${driver}`);
        ro.condition.set(`${Math.round(sumLeft)} ${condMet ? "≤" : ">"} ${Math.round(otherSum)} ${condMet ? "✓" : "✗"}`, condMet ? "good" : "red");
        ro.extreme.set(`${minNames.join("/")} / ${maxNames.join("/")}`);

        const isCrank = driverSide === "left" ? lr.leftFull : lr.rightFull;
        if (closureState === "overlap") {
          driverNote.textContent = "四杆等长时交叉支路有两铰点重合，不能按反向双曲柄演示。请选择平行装配或改变杆长。";
        } else if (closureState === "open") {
          driverNote.textContent = `最长杆 ${maxNames.join("/")} = ${Math.round(maxV)} mm 大于其余三杆之和 ${Math.round(sumOthers)} mm，不能组成闭合四杆机构；请调整杆长，换机架无效。`;
        } else if (closureState === "flat") {
          driverNote.textContent = `最长杆 ${maxNames.join("/")} = ${Math.round(maxV)} mm 等于其余三杆之和：只能共线，不能形成正常运动的四杆机构。`;
        } else {
          const crankNote = isCrank ? "整周回转（曲柄）" : "往复摆动（摇杆）";
          let note = `当前主动件 ${driver}：${crankNote}。${isCrank ? "橙色曲柄匀速转动。" : "在可行区间内来回摆动，两端为极位。"}`;
          if (typeText === "平行双曲柄机构") note += " 同向装配时，两连架杆平行且同向转动。";
          if (typeText === "反向双曲柄机构") note += " 交叉装配，连架杆短于机架，两连架杆反向转动。";
          if (typeText === "双曲柄机构（交叉装配）") note += " 交叉装配，连架杆长于机架，两连架杆同向但不等速转动。";
          if (critical) note += " 杆长条件取等号：经过共线位置时运动方向不确定。";
          driverNote.textContent = note;
        }

        if (typeText === "曲柄摇杆机构" && qr) {
          ro.theta.set(util.fmt(util.deg(qr.theta), 1), "accent");
          ro.k.set(util.fmt(qr.K, 2), "accent");
        } else {
          ro.theta.set("—");
          ro.k.set("—");
        }

        const s = range.empty ? { ok: false } : solve(phi, cfg);
        if (s.ok) {
          const a = readAngles(s);
          ro.gamma.set(util.fmt(util.deg(a.gamma), 1), a.gamma < util.rad(40) ? "warn" : "good");
          ro.alpha.set(util.fmt(util.deg(a.alpha), 1));
          const e = { x: s.P.x + (s.Q.x - s.P.x) * pointT, y: s.P.y + (s.Q.y - s.P.y) * pointT };
          ro.e.set(`${Math.round(e.x)}, ${Math.round(e.y)}`, "blue");
        } else {
          ro.gamma.set("—");
          ro.alpha.set("—");
          ro.e.set("—");
        }

        if (deadPoint) {
          deadBtn.disabled = false;
          deadNote.innerHTML = `当前机构存在死点：传动角 <strong>γ ≈ 0°</strong>。点击按钮停在死点并暂停。`;
        } else {
          deadBtn.disabled = true;
          if (closureState !== "ok") {
            deadNote.textContent = "当前杆长不能形成正常四杆机构，没有可停留的死点。";
          } else {
            deadNote.innerHTML =
              typeText === "曲柄摇杆机构" && isCrank
                ? `曲柄主动时没有死点。把主动件切换为 <strong>${FRAMES[frame].candidates.find((n) => n !== driver) || FRAMES[frame].candidates[1]}</strong> 摇杆，再点“停在死点”。`
                : "当前机构类型或主动件下没有可停留的死点位置。";
          }
        }
      }

      /* ── 绘制 ── */

      function angleBetweenRays(a, b) {
        return Math.atan2(b.y - a.y, b.x - a.x);
      }

      function drawArc(ctx, center, a1, a2, radius, color, width, alpha) {
        let diff = a2 - a1;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        const ccw = diff < 0;
        ctx.save();
        ctx.strokeStyle = color;
        ctx.lineWidth = width || 1.7;
        ctx.globalAlpha = alpha == null ? 1 : alpha;
        ctx.beginPath();
        ctx.arc(center[0], center[1], radius, a1, a1 + diff, ccw);
        ctx.stroke();
        ctx.restore();
      }

      function linkPoints(coords, name) {
        return [coords[name[0]], coords[name[1]]];
      }

      function drawScene() {
        if (destroyed) return;
        c.begin();
        if (!cfg || !range || range.empty) {
          if (closureState === "overlap") {
            drawMessage("交叉支路退化", "四杆等长，请切换至平行装配。");
          } else if (closureState === "open") {
            drawMessage("最长杆大于其余三杆之和", "不能组成闭合四杆机构；请调整杆长，换机架无效。");
          } else if (closureState === "flat") {
            drawMessage("最长杆等于其余三杆之和", "只能共线，不能形成正常运动的四杆机构。");
          } else {
            drawMessage("当前杆长无法装配成四杆机构", "请调整杆长，或换一根机架再试。");
          }
          return;
        }
        if (!view.ready) {
          rebuildView();
          if (!view.ready) return;
        }
        const s = solve(phi, cfg);
        if (!s.ok) {
          drawMessage("当前位置无法求解", "请调整参数或切换主动件。");
          return;
        }
        const coords = {};
        coords[cfg.g1] = s.G1;
        coords[cfg.g2] = s.G2;
        coords[cfg.p] = s.P;
        coords[cfg.q] = s.Q;
        const screen = {};
        Object.keys(coords).forEach((name) => {
          screen[name] = toScreen(coords[name]);
        });
        const eWorld = { x: s.P.x + (s.Q.x - s.P.x) * pointT, y: s.P.y + (s.Q.y - s.P.y) * pointT };
        const eScreen = toScreen(eWorld);
        const g1s = screen[cfg.g1];
        const g2s = screen[cfg.g2];
        const ps = screen[cfg.p];
        const qs = screen[cfg.q];
        const role = { [driver]: "driver", [cfg.coupler]: "coupler", [cfg.follower]: "follower" };
        const roleColor = { driver: P.orange, coupler: P.mint, follower: P.cyan };
        const quizOn = quizKey != null;
        const hideText = !showLabels || quizOn;

        // 极位辅助线（欠在连杆后面）
        if (ghost && showLabels && !quizOn) {
          const gc = toScreen(ghost.center);
          ghost.points.forEach((pt, i) => {
            const gs = toScreen(pt);
            draw.dashed(ctx, gc[0], gc[1], gs[0], gs[1], {
              color: i === 0 ? "rgba(255,122,69,0.58)" : "rgba(255,209,102,0.62)",
              width: 1.6,
              dash: [5, 5],
            });
          });
          if (qr) {
            const [p1, p2] = ghost.points.map(toScreen);
            const a1 = Math.atan2(p1[1] - gc[1], p1[0] - gc[0]);
            const a2 = Math.atan2(p2[1] - gc[1], p2[0] - gc[0]);
            drawArc(ctx, gc, a1, a2, 33, P.amber, 1.8, 0.95);
            const mid = a1 + (a2 - a1) / 2;
            const labelPos = [gc[0] + Math.cos(mid) * 57, gc[1] + Math.sin(mid) * 57];
            draw.label(ctx, `极位夹角 θ`, labelPos[0], labelPos[1], {
              color: P.cream,
              bg: "rgba(10,23,19,0.86)",
              border: "rgba(242,184,75,0.35)",
              font: '600 10.5px "Microsoft YaHei", sans-serif',
            });
          }
        }

        // 连杆点轨迹
        if (traceOn && trace.length > 1 && showLabels && !quizOn) {
          draw.polyline(
            ctx,
            trace.map(toScreen),
            { color: "rgba(255,122,69,0.58)", width: 1.5, dash: [4, 5], alpha: 1 },
          );
        }

        // 机架底纹（连接两个固定铰点）
        ctx.save();
        ctx.strokeStyle = "rgba(147,164,156,0.72)";
        ctx.lineWidth = 2.5;
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.moveTo(g1s[0], g1s[1]);
        ctx.lineTo(g2s[0], g2s[1]);
        ctx.stroke();
        // 地面斜线
        const dx = g2s[0] - g1s[0];
        const dy = g2s[1] - g1s[1];
        const len = Math.hypot(dx, dy) || 1;
        const nx = -dy / len;
        const ny = dx / len;
        ctx.strokeStyle = "rgba(147,164,156,0.28)";
        ctx.lineWidth = 1;
        const count = Math.max(5, Math.round(len / 20));
        for (let i = 0; i <= count; i++) {
          const t = i / count;
          const bx = g1s[0] + dx * t;
          const by = g1s[1] + dy * t;
          ctx.beginPath();
          ctx.moveTo(bx + nx * 2, by + ny * 2);
          ctx.lineTo(bx + nx * 10, by + ny * 10);
          ctx.stroke();
        }
        ctx.restore();

        // 四根杆
        LINK_NAMES.forEach((name) => {
          const pts = linkPoints(screen, name);
          const isFrame = name === frame;
          const col = roleColor[role[name]] || P.muted;
          const dim = quizOn && quizKey !== name;
          if (isFrame) return;
          ctx.save();
          ctx.globalAlpha = dim ? 0.28 : 1;
          ctx.strokeStyle = col;
          ctx.lineWidth = role[name] === "driver" ? 5.2 : 4.4;
          ctx.lineCap = "round";
          if (quizKey === name) {
            ctx.shadowColor = col;
            ctx.shadowBlur = 22;
            ctx.lineWidth = 8;
          }
          ctx.beginPath();
          ctx.moveTo(pts[0][0], pts[0][1]);
          ctx.lineTo(pts[1][0], pts[1][1]);
          ctx.stroke();
          ctx.restore();
        });
        // 高亮机架
        if (quizKey === "AD" || quizKey === "AB" || quizKey === "BC" || quizKey === "CD") {
          if (quizKey === frame) {
            const pts = linkPoints(screen, frame);
            ctx.save();
            ctx.strokeStyle = P.yellow;
            ctx.shadowColor = P.yellow;
            ctx.shadowBlur = 22;
            ctx.lineWidth = 7;
            ctx.lineCap = "round";
            ctx.beginPath();
            ctx.moveTo(pts[0][0], pts[0][1]);
            ctx.lineTo(pts[1][0], pts[1][1]);
            ctx.stroke();
            ctx.restore();
          }
        }

        // 固定铰支座三角形
        [g1s, g2s].forEach((gs) => {
          const side = gs === g1s ? -1 : 1;
          ctx.save();
          ctx.fillStyle = "rgba(244,236,217,0.07)";
          ctx.strokeStyle = "rgba(244,236,217,0.55)";
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(gs[0], gs[1]);
          ctx.lineTo(gs[0] - 12, gs[1] + 18);
          ctx.lineTo(gs[0] + 12, gs[1] + 18);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.strokeStyle = "rgba(244,236,217,0.32)";
          for (let i = -2; i <= 2; i++) {
            ctx.beginPath();
            ctx.moveTo(gs[0] + i * 5 - 4, gs[1] + 18);
            ctx.lineTo(gs[0] + i * 5, gs[1] + 26);
            ctx.stroke();
          }
          // 地面短横线
          ctx.strokeStyle = "rgba(244,236,217,0.35)";
          ctx.beginPath();
          ctx.moveTo(gs[0] - 22, gs[1] + 26);
          ctx.lineTo(gs[0] + 22, gs[1] + 26);
          ctx.stroke();
          ctx.restore();
        });

        // 铰点
        function joint(pt, label, ground, dim) {
          ctx.save();
          ctx.globalAlpha = dim ? 0.32 : 1;
          if (ground) {
            ctx.fillStyle = "#0d1b17";
            ctx.strokeStyle = P.cream;
            ctx.lineWidth = 2.4;
            ctx.beginPath();
            ctx.arc(pt[0], pt[1], 6.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          } else {
            ctx.fillStyle = "#f4ecd9";
            ctx.strokeStyle = "#0d1b17";
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(pt[0], pt[1], 5.2, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          }
          ctx.restore();
          if (!hideText) {
            // 向外偏移，避免压住杆件
            const cent = [(ps[0] + qs[0] + g1s[0] + g2s[0]) / 4, (ps[1] + qs[1] + g1s[1] + g2s[1]) / 4];
            let ox = pt[0] - cent[0];
            let oy = pt[1] - cent[1];
            const l = Math.hypot(ox, oy) || 1;
            ox = (ox / l) * 16;
            oy = (oy / l) * 16;
            draw.label(ctx, label, pt[0] + ox, pt[1] + oy, {
              color: quizKey === label ? P.yellow : P.cream,
              bg: "rgba(10,23,19,0.78)",
              font: '700 11px "Cascadia Code", Consolas, monospace',
              padX: 5,
              padY: 2,
            });
          }
        }
        joint(g1s, cfg.g1, true, false);
        joint(g2s, cfg.g2, true, false);
        joint(ps, cfg.p, false, false);
        joint(qs, cfg.q, false, false);

        // 杆件名称
        if (!hideText) {
          const cent = [(ps[0] + qs[0] + g1s[0] + g2s[0]) / 4, (ps[1] + qs[1] + g1s[1] + g2s[1]) / 4];
          LINK_NAMES.forEach((name) => {
            if (name === frame) return;
            const pts = linkPoints(screen, name);
            const mx = (pts[0][0] + pts[1][0]) / 2;
            const my = (pts[0][1] + pts[1][1]) / 2;
            const dx = pts[1][0] - pts[0][0];
            const dy = pts[1][1] - pts[0][1];
            const l = Math.hypot(dx, dy) || 1;
            let nx = -dy / l;
            let ny = dx / l;
            if ((mx - cent[0]) * nx + (my - cent[1]) * ny < 0) {
              nx = -nx;
              ny = -ny;
            }
            const rr = role[name];
            const col = rr === "driver" ? "#ffb18e" : rr === "coupler" ? "#8ee7cc" : "#93d9ef";
            draw.label(ctx, `${rr === "driver" ? "主动件 " : rr === "follower" ? "从动件 " : "连杆 "}${name}`, mx + nx * 22, my + ny * 22, {
              color: col,
              bg: "rgba(9,22,18,0.80)",
              font: '600 10.5px "Microsoft YaHei", sans-serif',
              padX: 6,
              padY: 2,
            });
          });
        }

        // 角度标注与受力/速度辅助线
        const angles = readAngles(s);
        const gammaDeg = util.deg(angles.gamma);
        const alphaDeg = util.deg(angles.alpha);
        if (angles.gamma > 1e-4) {
          // 世界方向 -> 屏幕单位向量（注意 y 轴翻转）
          let u = { x: s.P.x - s.Q.x, y: s.P.y - s.Q.y };
          let v = { x: s.G2.x - s.Q.x, y: s.G2.y - s.Q.y };
          const dot = u.x * v.x + u.y * v.y;
          if (dot < 0) v = { x: -v.x, y: -v.y };
          u = util.v2.norm([u.x, -u.y]);
          v = util.v2.norm([v.x, -v.y]);
          const aU = Math.atan2(u[1], u[0]);
          const aV = Math.atan2(v[1], v[0]);
          const cross = u[0] * v[1] - u[1] * v[0];
          const sign = cross >= 0 ? 1 : -1;
          const w = [v[0] * Math.cos((-sign * Math.PI) / 2) - v[1] * Math.sin((-sign * Math.PI) / 2), v[0] * Math.sin((-sign * Math.PI) / 2) + v[1] * Math.cos((-sign * Math.PI) / 2)];
          const aW = Math.atan2(w[1], w[0]);
          const alphaHighlight = quizKey === "alpha";
          const gammaHighlight = quizKey === "gamma";

          // 作用点速度方向
          if (showLabels && !quizOn) {
            ctx.save();
            ctx.setLineDash([4, 4]);
            ctx.strokeStyle = "rgba(244,236,217,0.42)";
            ctx.lineWidth = 1.25;
            ctx.beginPath();
            ctx.moveTo(qs[0], qs[1]);
            ctx.lineTo(qs[0] + w[0] * 76, qs[1] + w[1] * 76);
            ctx.stroke();
            ctx.restore();
            draw.arrow(ctx, qs[0] + w[0] * 38, qs[1] + w[1] * 38, qs[0] + w[0] * 76, qs[1] + w[1] * 76, {
              color: "rgba(244,236,217,0.72)",
              width: 1.6,
              head: 7,
            });
            draw.label(ctx, "v", qs[0] + w[0] * 86, qs[1] + w[1] * 86, {
              color: P.cream,
              bg: null,
              font: 'italic 600 11px Georgia, serif',
              padX: 0,
              padY: 0,
            });
          }

          // 传动角 γ：连杆与从动件之间的锐角
          drawArc(ctx, qs, aU, aV, 31, gammaHighlight ? P.yellow : P.amber, gammaHighlight ? 4.5 : 1.8, gammaHighlight ? 1 : 0.95);
          // 压力角 α：连杆方向与速度方向之间的锐角（在速度一侧）
          drawArc(ctx, qs, aU, aW, 48, alphaHighlight ? P.yellow : P.orange, alphaHighlight ? 4.5 : 1.8, alphaHighlight ? 1 : 0.88);

          if (showLabels && !quizOn) {
            const gMid = aU + (aV - aU) / 2;
            const aMid = aU + (aW - aU) / 2;
            draw.label(ctx, `γ ${util.fmt(gammaDeg, 0)}°`, qs[0] + Math.cos(gMid) * 40, qs[1] + Math.sin(gMid) * 40, {
              color: P.amber,
              bg: "rgba(9,22,18,0.82)",
              font: '600 10px "Microsoft YaHei", sans-serif',
              padX: 4,
              padY: 1,
            });
            draw.label(ctx, `α ${util.fmt(alphaDeg, 0)}°`, qs[0] + Math.cos(aMid) * 62, qs[1] + Math.sin(aMid) * 62, {
              color: "#ffb18e",
              bg: "rgba(9,22,18,0.82)",
              font: '600 10px "Microsoft YaHei", sans-serif',
              padX: 4,
              padY: 1,
            });
          }
        }

        // 连杆点 E
        if (traceOn && showLabels && !quizOn) {
          ctx.save();
          ctx.fillStyle = "rgba(255,122,69,0.9)";
          ctx.strokeStyle = "#0b1a15";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(eScreen[0], eScreen[1], quizKey === "E" ? 7.5 : 4.6, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.restore();
          draw.label(ctx, "E", eScreen[0] + 15, eScreen[1] - 12, {
            color: "#ffb18e",
            bg: "rgba(9,22,18,0.82)",
            font: 'italic 700 11px Georgia, serif',
            padX: 4,
            padY: 1,
          });
        }
        if (quizKey === "E") {
          ctx.save();
          ctx.strokeStyle = P.yellow;
          ctx.shadowColor = P.yellow;
          ctx.shadowBlur = 22;
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.arc(eScreen[0], eScreen[1], 13, 0, Math.PI * 2);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(eScreen[0] - 19, eScreen[1]);
          ctx.lineTo(eScreen[0] + 19, eScreen[1]);
          ctx.moveTo(eScreen[0], eScreen[1] - 19);
          ctx.lineTo(eScreen[0], eScreen[1] + 19);
          ctx.stroke();
          ctx.restore();
        }

        // 死点提示
        if (deadPoint && gammaDeg < 1.2) {
          ctx.save();
          ctx.strokeStyle = P.yellow;
          ctx.shadowColor = P.yellow;
          ctx.shadowBlur = 26;
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.arc(qs[0], qs[1], 15, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
          if (showLabels) {
            draw.label(ctx, "死点位置", qs[0], qs[1] - 38, {
              color: P.yellow,
              bg: "rgba(9,22,18,0.88)",
              border: "rgba(255,209,102,0.42)",
              font: '600 10.5px "Microsoft YaHei", sans-serif',
            });
          }
        }

        // 小角标
        if (showLabels && !quizOn) {
          draw.label(ctx, "拖动旋转不分心 · 只改参数看机构", c.w - 12, c.h - 12, {
            color: "rgba(244,236,217,0.3)",
            bg: null,
            font: '500 9.5px "Microsoft YaHei", sans-serif',
            align: "right",
            padX: 0,
            padY: 0,
          });
        }
      }

      function drawMessage(title, sub) {
        draw.box(ctx, c.w / 2 - 180, c.h / 2 - 56, 360, 112, {
          radius: 14,
          fill: "rgba(8,21,17,0.82)",
          stroke: "rgba(255,122,69,0.25)",
        });
        draw.label(ctx, title, c.w / 2, c.h / 2 - 12, {
          color: P.orange,
          bg: null,
          font: '700 15px "Microsoft YaHei", sans-serif',
        });
        draw.label(ctx, sub, c.w / 2, c.h / 2 + 17, {
          color: "rgba(244,236,217,0.55)",
          bg: null,
          font: '500 11px "Microsoft YaHei", sans-serif',
        });
      }

      /* ── 控件刷新与驱动 ── */

      function rebuildDriverOptions() {
        const names = FRAMES[frame].candidates;
        if (!names.includes(driver)) driver = names[0];
        driverSide = FRAMES[frame].left.driver === driver ? "left" : "right";
        if (driverSeg) driverHost.innerHTML = "";
        const optLabel = (name) => {
          if (closureState !== "ok") return `${name} · —`;
          const isCrank = name === names[0] ? lr.leftFull : lr.rightFull;
          return `${name} · ${isCrank ? "曲柄" : "摇杆"}`;
        };
        // 此时 driverSide 已按当前 driver 设置；如果改变了 active，同步重建运动学。
        driverSeg = ui.segmented(driverHost, {
          label: "主动件",
          options: names.map((name) => ({ label: optLabel(name), value: name })),
          value: driver,
          onChange(v) {
            driver = v;
            driverSide = FRAMES[frame].left.driver === driver ? "left" : "right";
            rebuildKinematics(true);
            updateReadouts();
            drawScene();
          },
        });
      }

      /* ── 初始化 ── */

      rebuildKinematics(true);
      rebuildDriverOptions();
      updateReadouts();
      c.onResize = () => {
        rebuildView();
        drawScene();
      };
      drawScene();

      function frameLoop(now) {
        if (destroyed) return;
        const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
        last = now;
        if (playback.state.playing && cfg && range && !range.empty) {
          const speed = playback.state.speed || 1;
          if (range.full) {
            phi = (phi + 1.18 * speed * dt) % (Math.PI * 2);
          } else {
            oscPhase += 1.18 * speed * dt;
            const mid = (range.start + range.end) / 2;
            const half = (range.end - range.start) / 2;
            phi = mid - half * Math.cos(oscPhase);
          }
          drawScene();
          updateReadouts();
        }
        raf = requestAnimationFrame(frameLoop);
      }
      raf = requestAnimationFrame(frameLoop);

      deadBtn.addEventListener("click", () => {
        if (!deadPoint) return;
        playback.setPlaying(false);
        if (range.full) {
          phi = deadPoint.phi;
        } else {
          const mid = (range.start + range.end) / 2;
          const half = (range.end - range.start) / 2;
          const cval = util.clamp((mid - deadPoint.phi) / (half || 1), -1, 1);
          oscPhase = Math.acos(cval);
          phi = deadPoint.phi;
        }
        drawScene();
        updateReadouts();
      });

      return {
        destroy() {
          destroyed = true;
          cancelAnimationFrame(raf);
          c.destroy();
        },
      };
    },
  });
})();
