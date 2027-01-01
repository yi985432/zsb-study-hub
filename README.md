# zsb-study-hub · 专升本学习站源码

把几个自用的广东专升本（专插本）学习网页整理在一起的源码仓库：一个导航页 + 五个纯静态学习站点，外加一份 nginx 站点配置示例与几个一键发布脚本。

> 全部站点都是**纯前端静态文件**，不需要后端、不需要数据库、不需要构建步骤；依赖（题库、字体、公式渲染、图标）全部内联或随仓库自带，零外部 CDN。

## 站点一览

| 站点 | 目录 | 说明 |
|---|---|---|
| 导航选择页 | `sites/hub/` | 八个入口卡片，宽屏 4 列 / ≤1040px 2 列 / ≤560px 1 列，自适配深浅色 |
| 回炉 · 个人刷题记忆工作台 | `sites/huilu/` | 5995 题（机械工程基础 + 政治），记忆曲线、考频筛选、导出 PDF / 备份，IndexedDB 本地存进度 |
| 机械基础刷题（旧版） | `sites/jixie/index.html` | 早期单文件刷题器，保留入口 |
| 毛概与习概 · 知识脉络 | `sites/zhengzhi/index.html` | 两课对照通读、章节回查、检索收藏、单选/多选自测，单文件约 0.9 MB |
| 高等数学 · 第八版考点例题册 | `sites/gaoshu/index.html` | 同济第八版按上/下册章节编排的考点与例题册（复核增补版），KaTeX 内嵌、可离线打印，单文件约 7 MB |
| 机械工程基础 · 交互模型 | `sites/moxing/` | 按《机械工程基础》（第 5 版）十章编排的 20 个交互模型（3D / 运动仿真 / 参数交互 / 过程动画） |
| 机械工程基础 · 全书计算公式 | `sites/gongshi/index.html` | 《机械工程基础》（第 5 版）全书公式速查，按章节整理，搜索、收藏、打印，单文件约 0.8 MB |
| 毛概与新思想 · 离线刷题 | `sites/maogai/index.html` | 《毛概》与《习近平新时代中国特色社会主义思想概论》离线刷题，章节练习、单选/多选、错题本、进度记录，单文件约 0.9 MB |
| The Last Boring Slide | `sites/slide/index.html` | 整窗画面型演示幻灯片，键盘 / 点击翻页、全屏放映、带演讲备注，单文件约 4.8 MB |

## 仓库结构

```text
zsb-study-hub/
├── sites/                  # 各站点的静态源码，目录名即 URL 子路径
│   ├── hub/                # 导航选择页
│   ├── huilu/              # 回炉（app.js / engine.js / bank.js / store.js / styles.css / sw.js / vendor / icons）
│   ├── jixie/index.html    # 机械基础刷题（旧版单文件）
│   ├── zhengzhi/index.html # 毛概与习概知识脉络（单文件）
│   ├── gaoshu/index.html   # 高数考点例题册 复核增补版（单文件）
│   ├── moxing/             # 机械工程基础交互模型（index.html / js / assets / docs）
│   ├── gongshi/index.html  # 全书计算公式（单文件）
│   ├── maogai/index.html   # 毛概与新思想离线刷题（单文件）
│   └── slide/index.html    # The Last Boring Slide 演示幻灯片（单文件）
├── android/                # 回炉安卓 App 源码（Gradle 工程，仅源码，不含构建产物）
├── docs/                   # 回炉项目文档：项目说明 / 网页版部署教程 / 题库格式说明
├── deploy/
│   ├── nginx-site.conf     # nginx 站点配置示例（各静态站点的路径分发与缓存头）
│   └── deploy-*.sh         # 一键发布脚本（huilu / jixie / zhengzhi / gaoshu / moxing / gongshi / maogai / slide）
└── README.md
```

## 本地预览

任意静态服务器都可以，例如在仓库根目录：

```bash
python -m http.server 8000
# 导航页   http://localhost:8000/sites/hub/
# 回炉     http://localhost:8000/sites/huilu/
# 毛概     http://localhost:8000/sites/zhengzhi/
# 高数     http://localhost:8000/sites/gaoshu/
# 交互模型 http://localhost:8000/sites/moxing/
# 公式速查 http://localhost:8000/sites/gongshi/
# 毛概刷题 http://localhost:8000/sites/maogai/
# 幻灯片   http://localhost:8000/sites/slide/
```

也可以直接双击各目录的 `index.html`（`file://` 下大部分功能可用；回炉的 IndexedDB 建议走 HTTP 或 HTTPS）。

## 部署到你自己的服务器

仓库不包含任何服务器地址与密钥，部署前请自备一台 Linux 服务器（安装了 nginx）和 SSH 访问方式。

### 1. 放置站点文件

把 `sites/` 下各目录放到服务器 `/var/www/` 对应路径（路径可自定，同步改 nginx 配置即可）：

```text
/            -> /var/www/root/index.html     （来自 sites/hub/index.html）
/huilu/      -> /var/www/huilu/
/jixie/      -> /var/www/jixie/
/zhengzhi/   -> /var/www/zhengzhi/
/gaoshu/     -> /var/www/gaoshu/
/moxing/     -> /var/www/moxing/
/gongshi/    -> /var/www/gongshi/
/maogai/     -> /var/www/maogai/
/slide/      -> /var/www/slide/
```

### 2. nginx

参考 `deploy/nginx-site.conf`：启用了 gzip（JS/CSS/JSON/wasm/svg 等，`bank.js` 5.9–8.1 MB 可压到 0.6–0.95 MB）、补齐了 `webmanifest` MIME、入口 `index.html` 设为 `no-cache`。把 `root`、目录路径按你的实际部署位置调整后 `nginx -t && systemctl reload nginx`。

### 3. 一键更新脚本（可选）

`deploy/deploy-*.sh` 的流程：上传到临时文件 → 远端校验哈希 → 原子替换 → 本机回环自测 → 从公网回读比对 SHA256。使用前设置两个环境变量：

```bash
export STUDY_SERVER="http://你的服务器地址"   # 公网验收用，例如 http://1.2.3.4 或 https://study.example.com
export SSH_HOST="my-server"                  # 你 ~/.ssh/config 里的 Host 别名（默认 aliyun-ecs）
export SSH_CONFIG=""                         # 可选：自定义 ssh -F 配置文件路径

bash deploy/deploy-zhengzhi.sh      # 默认发布 sites/zhengzhi/index.html
bash deploy/deploy-gaoshu.sh        # 默认发布 sites/gaoshu/index.html
bash deploy/deploy-jixie.sh         # 默认发布 sites/jixie/index.html
bash deploy/deploy-huilu.sh         # 默认打包 sites/huilu/ 目录发布，也可传 zip 路径
bash deploy/deploy-moxing.sh        # 默认打包 sites/moxing/ 目录发布，也可传 zip 路径
bash deploy/deploy-gongshi.sh       # 默认发布 sites/gongshi/index.html
bash deploy/deploy-maogai.sh        # 默认发布 sites/maogai/index.html
bash deploy/deploy-slide.sh         # 默认发布 sites/slide/index.html
```

脚本里的远端目录默认是 `/var/www/<站点名>`，与上面的部署路径一致；需要不同路径时改脚本顶部变量即可。脚本假定远端 Web 用户为 `www-data`（Debian/Ubuntu），其他发行版请改成对应用户。

## 数据与存储

- 所有站点**无账号、无后端、无埋点**，数据都在浏览器本地：
  - 回炉：IndexedDB（`huilu-db`），题库 5995 题；安卓 App 用手机本地 SQLite，网页与 App、不同域名之间**不互通**。
  - 毛概知识脉络 / 高数例题册：收藏、进度等存各自页面的本地存储。
  - 机械工程基础交互模型：纯展示，无持久化数据。
- 换设备或清除站点数据会丢失本地进度，重要进度请用页面内导出/备份功能。

## 技术说明

- **回炉**：纯原生 HTML/CSS/JS，`bank.js` 为内置题库；v1.0.0 起已移除离线缓存（`sw.js` 仅做旧缓存清理与自注销，不再注册 fetch 拦截）。安卓端在 `android/`，WebView + 原生 SQLite。
- **机械工程基础交互模型**：原生 Canvas 2D + 轻量伪 3D 引擎，20 个模型各自独立注册/销毁，支持参数联动、运动仿真、3D 拖拽与自测；模型知识性修订记录见 `sites/moxing/docs/KNOWLEDGE_FIXES.md`。
- **毛概与习概知识脉络**：单文件、内联样式与脚本，支持两课对照、章节检索、收藏与单选/多选自测。
- **高数考点例题册**：单文件，KaTeX 字体与公式全部内嵌（因此体积约 7 MB，gzip 后约 5.3 MB），支持章节编排、筛选、搜索、打印。
- **导航页**：单个 `index.html`，无外链、自适配深浅色。

## 文档

- `docs/huilu-README.md` —— 回炉项目总说明（功能、题库、交互与实现等）
- `docs/网页版部署教程.md` —— 回炉网页版部署教程（静态托管 / 自建 nginx / 本机预览 / FAQ）
- `docs/题库格式说明.md` —— 题库数据格式与校验规则说明

## 第三方组件

- 回炉：`vendor/` 内为 html2canvas、jsPDF、JSZip、sql.js（含各自的开源许可，见 `vendor/NOTICE.txt`）。
- 高数例题册：内嵌 KaTeX 字体（SIL OFL / MIT，见页面内注释）。
- 其余站点无第三方库。

本仓库为个人学习用途整理，题目与教材内容版权归原出版方/作者所有。
