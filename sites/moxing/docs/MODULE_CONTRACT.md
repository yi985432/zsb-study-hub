# 模块开发约定（v1 · 纯模型网页）

项目根目录：`mech-lab/`（当前工作区下的 `mech-lab`）。

目标：只做 **20 个可交互的教材模型**，以纯静态网页呈现。不要做题库、知识卡、学习进度、搜索、主题切换；模块页头部与章节导航由 `js/app.js` 统一负责，模块只渲染自己的工程台。

## 1. 文件范围

每个模型只改自己名下的文件：

- `js/modules/<id>.js`：注册模型并实现交互。
- `assets/modules/<id>.css`：模块专属样式（可留空，但不要写全局通配规则）。

不要修改 `index.html`、`js/core.js`、`js/app.js`、`assets/app.css` 或其他人的模块文件。不要联网、不要引入第三方库或字体。不要嵌入任何题库题目或“刷题”入口。`index.html` 已按 id 引好全部脚本与样式。

## 2. 模型注册

```js
(function () {
  "use strict";
  const { ui, util, draw, palette, Three, g3 } = Lab;

  Lab.register({
    id: "four-bar",
    chapter: 5,
    priority: 1,
    title: "铰链四杆机构综合模拟器",
    subtitle: "……",
    type: "运动仿真",       // 只能是：运动仿真 / 参数交互 / 3D 模型 / 过程动画
    stars: 5,
    page: "教材第 131–138 页",
    tags: ["杆长条件", "急回特性", "压力角", "死点"],
    render(mount, Lab) {
      // 构建工程台
      // 返回 { destroy() { ... } }
    },
  });
})();
```

`render(mount, Lab)` 收到一个空的 `<div class="model-mount">` 挂载点。所有 DOM 都建在它里面。**必须返回 `{ destroy() }`**：在路由切换时取消 `requestAnimationFrame`、调用 `handle.destroy()`、移除自己绑定的全局事件。

注意：因为参数名 `Lab` 会遮蔽外层，如果在外层用了 `Lab`，可以直接不解构，统一写 `Lab.util`、`Lab.ui` 等。

## 3. 页面骨架（请照此使用公共样式）

```html
<div class="workbench wb-<id>">
  <section class="stage-panel">
    <div class="stage-topbar">
      <div class="stage-heading">
        <div class="stage-title">模型视图的短标题</div>
        <div class="stage-subtitle">一句话操作提示</div>
      </div>
      <div class="stage-tools" data-tools></div>
    </div>
    <div class="canvas-wrap" data-stage>
      <span class="stage-tag"><i></i>实时仿真</span>
      <span class="stage-hint">拖动旋转 · 滚轮缩放</span>
    </div>
    <div class="stage-caption">图下注释，可省略。</div>
  </section>
  <aside class="control-panel">
    <div class="panel-heading"><strong>控制台</strong><span>LIVE</span></div>
    <div class="control-scroll">
      <section class="control-section">
        <h4 class="control-heading">参数</h4>
        <!-- 滑块 / 分段按钮 -->
      </section>
      <section class="control-section">
        <h4 class="control-heading">实时读数</h4>
        <div class="readout-grid">…</div>
      </section>
      <section class="control-section">
        <div class="callout"><strong>观察：</strong>…</div>
      </section>
    </div>
  </aside>
</div>
```

- 每个工程台加一个唯一类，如 `wb-fourbar`，专属 CSS 都写在这个作用域下。
- Canvas 不要自己写 `<canvas>`：先建好 `.canvas-wrap`，再调用 `Lab.mountCanvas(stageEl, { label: "画布说明" })`，它会自动添加 canvas 并处理 DPR、缩放。
- `.canvas-wrap` 默认高度 `clamp(340px, 52vh, 540px)`；可加 `is-tall` 或 `is-compact`。
- 工具按钮放在 `[data-tools]` 里。`stage-tag`、`stage-hint` 可选。
- 控制台尽量 2–5 个控件 + 3–6 个读数，不要做成说明书。主要靠模型本身把知识讲清楚。
- 需要更多内容时，可在 `.workbench` 下方再加一个 `.callout` 卡片，但不要加教材知识卡或题库。
- 文字全部简体中文。数字、公式、单位清楚。不要用 emoji。

## 4. 常用 API（完整源码见 `js/core.js`）

### 4.1 控件

```js
const s = Lab.ui.slider(parentEl, {
  label: "曲柄 AB",
  min: 20, max: 60, step: 1, value: 30, unit: "mm", decimals: 0,
  onInput(v) { ab = v; draw(); },
});
s.get(); s.set(40); s.input; s.root;

const seg = Lab.ui.segmented(parentEl, {
  label: "机架选择",
  options: [["AB", "AB"], ["BC", "BC"], ["CD", "CD"], ["AD", "AD"]],
  value: "AD",
  onChange(v) { frame = v; draw(); },
});
seg.get(); seg.set("AB");

const b = Lab.ui.button(parentEl, { label: "重置", className: "btn--ghost btn--sm", onClick() {} });
```

### 4.2 播放控制与显示开关

```js
const playback = Lab.ui.playback(toolsEl, {
  playing: true,
  speed: 1,
  speeds: [0.25, 0.5, 1, 2],
});
// 每一帧读：playback.state.playing、playback.state.speed
// 也可 playback.setPlaying(false) / playback.setSpeed(0.5)

const labels = Lab.ui.toggle(toolsEl, {
  value: true,
  label: "显示标注",
  onChange(on) { showLabels = on; draw(); },
});
labels.state.on;
```

只有纯静态 3D 模型可以不接 playback；仍建议提供“重置视角”按钮。

### 4.3 读数与图例

```js
const r1 = Lab.ui.readout(parentEl, { label: "机构类型", value: "—" });
r1.set("曲柄摇杆机构", "accent");  // 色调：accent / warn / good / blue / red，可省略
const r2 = Lab.ui.readout(parentEl, { label: "极位夹角 θ", unit: "°" });

Lab.ui.legend(parentEl, [
  { label: "压力油路", color: "#ff7a45" },
  { label: "回油油路", color: "#6bc7e8" },
], { inline: true });
```

### 4.4 Canvas

```js
const stageEl = mount.querySelector("[data-stage]");
const c = Lab.mountCanvas(stageEl, { label: "铰链四杆机构" });
const ctx = c.ctx;

function draw() {
  c.begin();                 // 重设 DPR 变换并清空，不填背景，CSS 网格会透出来
  Lab.draw.grid(ctx, c.w, c.h, { step: 32 });
  // 所有绘制使用 CSS 像素坐标，c.w / c.h 即可视尺寸
}
c.onResize = draw;           // 尺寸变化后重绘
```

流程：先调用 `c.begin()`，再用 `c.w`、`c.h` 画图。背景网格可自绘，也可直接透出 CSS 的蓝图底纹。

### 4.5 2D 绘图助手

```js
Lab.draw.arrow(ctx, x1, y1, x2, y2, { color: "#ff7a45", width: 2.5, head: 9, dash: [5,4] });
Lab.draw.polyline(ctx, [[x,y], ...], { color, width: 2, fill, close: true, dash, alpha });
Lab.draw.circle(ctx, x, y, r, { color, fill, width, dash });
Lab.draw.box(ctx, x, y, w, h, { radius: 10, fill: "rgba(...)", stroke, width, dash });
Lab.draw.label(ctx, "文字", x, y, {
  color: "#f4ecd9", bg: "rgba(10,23,19,0.82)", border: null,
  align: "center", font: '600 12px "Microsoft YaHei", sans-serif',
});
Lab.draw.dashed(ctx, x1, y1, x2, y2, { color, width: 1, dash: [5,5] });
Lab.draw.dimension(ctx, x1, y1, x2, y2, "30 mm", { color: "#f2b84b", offset: 18 });
```

常用颜色在 `Lab.palette`：`orange #ff7a45`、`amber #f2b84b`、`mint #5dd6b0`、`cyan #6bc7e8`、`blue #7ea6ff`、`cream #f4ecd9`、`muted #93a49c`、`red #ff6262`、`purple #b69cff`。数学工具：`Lab.util.rad/deg/clamp/lerp/fmt/signed/point/...`。

## 5. 隐藏标注 · 自测（模型内）

至少以下模型应做：`four-bar`、`lathe-tool`、`geometric-tolerance`、`tolerance-fit`、`involute-gear`、`six-point`、`rolling-bearing`、`constraints`。其他模型有合适对象也建议加。

```js
let quizKey = null;

const quiz = Lab.ui.selfTest({
  toolbar: toolsEl,
  stage: stageEl,
  title: "隐藏标注 · 自测",
  prompt: "高亮的是哪一项？",
  items: [
    { key: "rake", label: "前角 γ₀", detail: "在正交平面内测量，前刀面与基面的夹角。" },
    { key: "clearance", label: "后角 α₀", detail: "在正交平面内测量，后刀面与切削平面的夹角。" },
    // …至少 4 项，label 互不相同
  ],
  onHighlight(item) { quizKey = item.key; draw(); },
  onClear() { quizKey = null; draw(); },
});
```

实现要点：

- 自测激活时隐藏所有常规名称标注，只高亮被问到的几何对象/区域（用亮色描边、箭头或发光），不要泄露答案名称。
- 在 `draw()` 中判断 `quizKey`。`onClear()` 后恢复常规显示。
- 自测浮层由 `selfTest` 自动创建在 `stageEl` 内，无需自己写 UI。
- 如果自测激活时动画还在跑，可以继续；确保高亮对象稳定可见。

## 6. 3D 引擎 `Lab.Three`（用于 3D 模型）

```js
const c = Lab.mountCanvas(stageEl, { label: "车刀几何角度" });
const scene = new Lab.Three(c, { yaw: -0.75, pitch: 0.42, zoom: 1.05, scale: 1 });
// 拖拽旋转、滚轮缩放、双击复位已内置。
// 修改参数后：scene.clear(); 重新添加几何体；scene.render();
// 如果需要自定义绘制/动画循环，在 scene.render() 后叠加 2D 标注。

scene.addBox({ center: [0, 0, 0], size: [1.2, 0.7, 0.9], fill: "#9db6ad", alpha: 1, stroke: "rgba(255,255,255,0.16)" });
const box2 = Lab.g3.addBox(scene, {
  center: [0, -0.5, 0], size: [2, 0.3, 1.2], fill: "#9db6ad",
  fills: { top: "#c6d5cf" }, alpha: 0.92,
});
Lab.g3.addCylinder(scene, { a: [-1, 0, 0], b: [1, 0, 0], radius: 0.22, fill: "#a9bbb4", segments: 28, alpha: 1 });
scene.addLine([0, 0, 0], [1, 0.5, 0], { color: palette.orange, width: 2, arrow: true });
scene.addArrow([0, 0, 0], [0, 1, 0], { color: palette.cyan, width: 2.5 });
scene.addCircle([0, 0, 0], [0, 1, 0], 0.8, { color: palette.orange, width: 2, closed: true });
scene.addPath([[...], ...], { color: palette.mint, width: 2, closed: true });
scene.addLabel([0, 0.8, 0], "前刀面", { color: palette.cream });
scene.render();
```

坐标：x 向右、y 向上、z 朝向观察者；单位是“模型单位”，一般让主体落在 `[-1.5, 1.5]` 的盒子里，配合 `scale` 调整。`addLabel` 画在几何体之后。可用 `Lab.g3.addGrid(scene, { y: -1.1, size: 2.4, step: 0.4 })` 加地面网格。修改视角后需要 `scene.render()`。

`scene.clear()` 后重新添加对象；`scene.items` 可手动过滤（例如隐藏标注）。`scene.onChange` 默认重绘；如果需要与自己的 2D 覆盖层联动，可以赋值为 `draw`（在 `draw` 中调用 `scene.render()`）。`scene.resetView()` 复位视角。

**重要**：`addBox`、`addCylinder`、`addCircle` 等的 `fill` 使用十六进制颜色，引擎会做明暗；`stroke` 可用 `rgba(...)`。透明体（如公差带）可设 `alpha: 0.18` 并添加亮色边线。

## 7. 交互与质量清单

每个模型交付前自检：

- [ ] 打开 `index.html#/model/<id>` 能渲染，控制台无报错。
- [ ] 画布在首次加载和窗口缩放后尺寸正确；`devicePixelRatio` 高清屏不模糊。
- [ ] 所有滑块、分段按钮、播放/速度、重置都真实改变模型或读数。
- [ ] 动画用 `requestAnimationFrame`，并在 `destroy()` 中取消；路由切走再回来正常。
- [ ] 关键数值正确，符号与教材一致；错误提示不要出现“如图所示”这类空话。
- [ ] 视觉层级清楚：主体几何 > 辅助线 > 标注；文字不重叠、不出界。
- [ ] 在 390–430 px 宽度下，工程台改为上下布局后仍然可操作。
- [ ] 标注自测（若做了）关闭后能恢复标注；隐藏时不会泄露答案名称。
- [ ] 不包含题库、刷题、学习进度、知识卡等外围内容。

语法检查（Node 路径）：

```powershell
& 'C:\Users\<user>\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe' --check js/modules/<id>.js
```

浏览器实测可用本机 Edge（无头截图）：

```powershell
& 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe' --headless=new --disable-gpu --hide-scrollbars --window-size=1440,1200 --virtual-time-budget=2500 --screenshot="C:\...\shot.png" "file:///C:/Users/<user>/Documents/deepseek-harness/default-workspace/mech-lab/index.html#/model/<id>"
```

## 8. 模型清单（全部 20 个）

| id | 章 | P | 标题 | 类型 | 难点提示 |
|---|---|---:|---|---|---|
| four-bar | 5 | 1 | 铰链四杆机构综合模拟器 | 运动仿真 | 杆长条件、机架切换、急回、压力角、死点、轨迹；根代理实现 |
| beam | 3 | 9 | 梁的弯曲：剪力图与弯矩图 | 参数交互 | 集中力位置/大小、支反力、FQ/M 图、挠曲线、截面正应力；根代理实现 |
| tolerance-fit | 4 | 3 | 极限与配合：公差带模拟器 | 参数交互 | 孔轴公差带、偏差、配合类型、基孔制/基轴制 |
| geometric-tolerance | 4 | 4 | 十四项几何公差图谱 | 3D 模型 | 14 项公差、公差带、标注、合格判定、自测 |
| phase-diagram | 1 | 7 | 铁碳合金相图 | 参数交互 | 含碳量/温度游标、相区、显微组织、缓慢冷却 |
| heat-treatment | 1 | 11 | 钢的热处理：温度—时间曲线 | 过程动画 | 退火/正火/淬火/回火、温度曲线、组织与硬度 |
| lathe-tool | 10 | 8 | 车刀几何角度 3D 模型 | 3D 模型 | 三面两刃一尖、参考平面、γ₀/α₀/κr/λs、自测 |
| six-point | 10 | 10 | 六点定位与自由度 | 3D 模型 | 3-2-1 支承、六个自由度、欠/过定位、自测 |
| hydraulic | 8 | 2 | 液压元件与基本回路 | 过程动画 | 油路颜色、流向、换向/溢流/减压/顺序阀、差动连接 |
| involute-gear | 6 | 5 | 渐开线与齿轮啮合 | 参数交互 | 基圆展开、渐开线、啮合线、接触点、重合度、自测 |
| planetary | 6 | 6 | 行星轮系与转化轮系 | 运动仿真 | 固定不同构件、转速、一键转化轮系 |
| gear-forces | 6 | 14 | 齿轮与蜗杆的空间受力 | 3D 模型 | 直齿/斜齿/蜗杆，Ft/Fr/Fa，旋向与转向 |
| belt-drive | 6 | 13 | 带传动的弹性滑动与打滑 | 运动仿真 | 包角、紧边松边、应力分布、弹性滑动与打滑 |
| cam | 5 | 12 | 凸轮机构与从动件运动规律 | 运动仿真 | 位移/速度/加速度曲线、刚性/柔性冲击 |
| constraints | 2 | 15 | 约束反力与受力图 | 参数交互 | 约束类型、反力方向、受力图、自测 |
| shaft-assembly | 7 | 16 | 轴系零部件拆装 | 3D 模型 | 爆炸/装配、零件名称作用、轴肩/套筒/键/轴承/端盖 |
| rolling-bearing | 7 | 17 | 滚动轴承结构与承载方向 | 3D 模型 | 四元件爆炸、类型与承载方向、自测 |
| milling | 10 | 18 | 顺铣与逆铣 | 运动仿真 | 旋转/进给方向、切削厚度、受力与表面 |
| casting | 9 | 19 | 铸造凝固、补缩与缺陷 | 过程动画 | 冒口、冷铁、凝固顺序、缩孔缩松 |
| sheet-metal | 9 | 20 | 落料、冲孔与拉深 | 过程动画 | 冲裁三阶段、落料/冲孔、拉深、回弹 |

教材原文参考（只读，不修改）：

- `C:\Users\<user>\Desktop\机械工程基础（第5版）_分章\第XX章_*.txt`
- `C:\Users\<user>\Desktop\zsb\机械工程基础_OCR.txt`
- `C:\Users\<user>\Desktop\zsb\机械工程基础（第5版）_全文.txt`

页码请以教材分章文本的页码范围核对后填写；拿不准就写章节页码范围，不要编造精确到单页的引用。模型里的公式、定义和结论必须与教材一致；表现方式可简化，但不要出现概念性错误。
