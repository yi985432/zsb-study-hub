/*!
 * 机械工程基础 · 交互实验室 — 纯模型展示页
 * 首页按十章列出模型；模型页只保留标题信息与可交互工程台。
 */
(function () {
  "use strict";

  const Lab = window.Lab;
  const util = Lab.util;

  const TYPE_CLASS = {
    运动仿真: "type-sim",
    参数交互: "type-param",
    "3D 模型": "type-3d",
    过程动画: "type-process",
  };

  const ICON = {
    menu: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" d="M4 7h16M4 12h16M4 17h16"/></svg>',
    grid: '<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><rect x="4" y="4" width="6.5" height="6.5" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.7"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.7"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.7"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.7"/></svg>',
    arrow: '<svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" d="M5 12h14M13 6l6 6-6 6"/></svg>',
  };

  const state = {
    handle: null,
    pendingChapter: null,
    sidebarOpen: false,
  };

  let view;
  let sidebar;
  let scrim;
  let breadcrumb;
  let menuBtn;

  function stars(n) {
    const count = util.clamp(Number(n) || 5, 0, 5);
    return "★".repeat(count) + "☆".repeat(5 - count);
  }

  function chapterLabel(n) {
    const ch = Lab.chapter(n);
    return ch ? `第 ${ch.n} 章 · ${ch.title}` : `第 ${n} 章`;
  }

  /* ───────────────────────────── 侧栏 ───────────────────────────── */

  function buildSidebar() {
    const rows = Lab.chapters
      .map((ch) => {
        const mods = Lab.modulesOfChapter(ch.n);
        return `
          <button class="chapter-link" type="button" data-chapter="${ch.n}" aria-label="${util.esc(ch.title)}，${mods.length} 个模型">
            <span class="cl-no">${String(ch.n).padStart(2, "0")}</span>
            <span class="cl-body">
              <span class="cl-title">${util.esc(ch.title)}</span>
              <span class="cl-meta">${mods.length ? mods.length + " 个交互模型" : "模型整理中"}</span>
            </span>
            ${mods.length ? '<span class="cl-done" aria-hidden="true"></span>' : ""}
          </button>`;
      })
      .join("");

    sidebar.innerHTML = `
      <a class="brand" href="#/home" aria-label="返回模型总览">
        <span class="brand-mark">机</span>
        <span class="brand-text">
          <strong>机械工程基础</strong>
          <small>Interactive Models</small>
        </span>
      </a>
      <div class="sidebar-scroll">
        <div class="side-label">模型总览</div>
        <a class="side-link" href="#/home" data-side-home>
          <span class="side-ico">${ICON.grid}</span>
          <span>全部交互模型</span>
        </a>
        <div class="side-label">按教材章节</div>
        ${rows}
      </div>
      <div class="side-foot-note">
        <strong>点开即玩 · 离线可用</strong>
        共 ${Lab.orderedModules().length} 个交互模型，按教材十章顺序编排。
      </div>`;
  }

  function setSidebarState(chapterN, isHome) {
    sidebar.querySelectorAll(".chapter-link").forEach((el) => {
      const active = !isHome && Number(el.dataset.chapter) === Number(chapterN);
      el.classList.toggle("is-active", active);
      if (active) el.setAttribute("aria-current", "page");
      else el.removeAttribute("aria-current");
    });
    const home = sidebar.querySelector("[data-side-home]");
    if (home) {
      home.classList.toggle("is-active", !!isHome);
      if (isHome) home.setAttribute("aria-current", "page");
      else home.removeAttribute("aria-current");
    }
  }

  function openSidebar() {
    state.sidebarOpen = true;
    sidebar.classList.add("is-open");
    scrim.classList.add("is-show");
    menuBtn.setAttribute("aria-expanded", "true");
    document.body.style.overflow = "hidden";
  }

  function closeSidebar() {
    if (!state.sidebarOpen) return;
    state.sidebarOpen = false;
    sidebar.classList.remove("is-open");
    scrim.classList.remove("is-show");
    menuBtn.setAttribute("aria-expanded", "false");
    document.body.style.overflow = "";
  }

  function scrollToChapter(n) {
    const section = document.getElementById("chapter-" + n);
    if (section) section.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function goHomeChapter(n) {
    closeSidebar();
    state.pendingChapter = Number(n);
    const isHome = !/^#\/model\//.test(location.hash || "");
    if (isHome) {
      if (location.hash && location.hash !== "#/home" && location.hash !== "#/") {
        location.hash = "#/home";
        return;
      }
      renderRoute();
    } else {
      location.hash = "#/home";
    }
  }

  /* ───────────────────────────── 总览 ───────────────────────────── */

  function renderHome() {
    const mods = Lab.orderedModules();
    const chaptersHtml = Lab.chapters
      .map((ch) => {
        const items = Lab.modulesOfChapter(ch.n);
        const tiles = items
          .map((mod) => {
            const type = mod.type || "参数交互";
            const typeClass = TYPE_CLASS[type] || "type-param";
            const rank = String(mod.priority || 0).padStart(2, "0");
            return `
              <a class="model-tile" href="#/model/${encodeURIComponent(mod.id)}" data-model="${util.esc(mod.id)}" aria-label="${util.esc(mod.title)}，${util.esc(type)}">
                <span class="model-tile-top">
                  <span class="model-type ${typeClass}">${util.esc(type)}</span>
                  <span class="model-tile-rank">P${rank}</span>
                </span>
                <h3>${util.esc(mod.title)}</h3>
                <p>${util.esc(mod.subtitle || "")}</p>
                <span class="model-tile-foot">
                  <span class="tile-stars" aria-label="${Number(mod.stars) || 5} 星推荐度">${stars(mod.stars)}</span>
                  <span class="tile-go">打开模型 <span>${ICON.arrow}</span></span>
                </span>
              </a>`;
          })
          .join("");

        const body = items.length
          ? `<div class="gallery-grid">${tiles}</div>`
          : '<div class="empty-state">本章交互模型正在整理中。</div>';

        return `
          <section class="gallery-section" id="chapter-${ch.n}" aria-labelledby="chapter-title-${ch.n}">
            <div class="gallery-chapter-head">
              <div class="gallery-chapter-no">${String(ch.n).padStart(2, "0")}</div>
              <div class="gallery-chapter-title">
                <h2 id="chapter-title-${ch.n}">${util.esc(ch.title)}</h2>
                <p>${util.esc(ch.desc)}</p>
              </div>
              <div class="gallery-count">${items.length ? items.length + " 个模型" : "待更新"}</div>
            </div>
            ${body}
          </section>`;
      })
      .join("");

    view.innerHTML = `
      <section class="gallery-hero">
        <span class="eyebrow">机械工程基础 · 第 5 版</span>
        <h1>拖一拖，<em>就懂了。</em></h1>
        <p class="gallery-lead">把教材里最容易卡住的知识点，做成可以拖动、旋转和慢放的交互模型。按十章顺序排列，点开任意一个直接上手。</p>
        <div class="gallery-meta">
          <span>${mods.length} 个交互模型</span>
          <span>${Lab.chapters.length} 章教材脉络</span>
          <span>3D · 运动仿真 · 参数交互 · 过程动画</span>
          <span>纯静态网页 · 离线可用</span>
        </div>
      </section>
      ${chaptersHtml}
      <footer class="gallery-footer">
        模型按李铁成、孟逵《机械工程基础》（第 5 版）章节顺序编排，名词与符号尽量沿用教材。页面为纯静态离线网页，不依赖网络与外部资源。
      </footer>`;

    breadcrumb.innerHTML = '<span class="crumb-now">全部交互模型</span>';
    document.title = "机械工程基础 · 交互模型";
    setSidebarState(null, true);

    if (state.pendingChapter != null) {
      const target = state.pendingChapter;
      state.pendingChapter = null;
      requestAnimationFrame(() => {
        scrollToChapter(target);
      });
    } else {
      window.scrollTo({ top: 0, behavior: "auto" });
    }
  }

  /* ───────────────────────────── 模型页 ───────────────────────────── */

  function renderModel(id) {
    const mod = Lab.getModule(id);
    if (!mod) {
      breadcrumb.innerHTML =
        '<a class="crumb-root" href="#/home">模型总览</a><span class="crumb-sep">/</span><span class="crumb-now">未找到模型</span>';
      view.innerHTML =
        '<div class="empty-state">没有找到这个模型。<br><br><a class="btn btn--primary btn--sm" href="#/home">返回全部模型</a></div>';
      setSidebarState(null, true);
      window.scrollTo({ top: 0 });
      return;
    }

    const ch = Lab.chapter(mod.chapter);
    const ordered = Lab.orderedModules();
    const idx = ordered.findIndex((m) => m.id === mod.id);
    const prev = idx > 0 ? ordered[idx - 1] : null;
    const next = idx >= 0 && idx < ordered.length - 1 ? ordered[idx + 1] : null;
    const type = mod.type || "参数交互";
    const typeClass = TYPE_CLASS[type] || "type-param";

    breadcrumb.innerHTML = `
      <a class="crumb-root" href="#/home">模型总览</a>
      <span class="crumb-sep">/</span>
      <a href="#/home" data-goto-chapter="${mod.chapter}">第 ${mod.chapter} 章</a>
      <span class="crumb-sep">/</span>
      <span class="crumb-now">${util.esc(mod.title)}</span>`;

    const metaBits = [];
    if (mod.page) metaBits.push(`<span>${util.esc(mod.page)}</span>`);
    if (ch) metaBits.push(`<span>第 ${ch.n} 章 · ${util.esc(ch.title)}</span>`);
    if (mod.stars) metaBits.push(`<span class="stars" aria-hidden="true">${stars(mod.stars)}</span>`);

    const tags = (mod.tags || [])
      .map((t) => `<span class="tag">${util.esc(t)}</span>`)
      .join("");

    view.innerHTML = `
      <article class="module-page">
        <header class="module-head">
          <div class="module-kicker">
            <span class="kicker-chip ${TYPE_CLASS[type] ? "type-" + typeClass.replace("type-", "") : ""}">${util.esc(type)}</span>
            <span class="kicker-chip">优先级 P${String(mod.priority || 0).padStart(2, "0")}</span>
            ${ch ? `<span>${util.esc(ch.title)}</span>` : ""}
          </div>
          <div class="module-title-row">
            <div>
              <h1>${util.esc(mod.title)}</h1>
              <p class="module-subtitle">${util.esc(mod.subtitle || "")}</p>
            </div>
          </div>
          <div class="module-meta-row">
            ${metaBits.length ? metaBits.join('<span class="dot-sep">·</span>') : ""}
            ${tags ? `<span class="tag-row">${tags}</span>` : ""}
          </div>
        </header>
        <div class="model-mount" id="model-mount"></div>
        ${
          prev || next
            ? `<nav class="module-pager" aria-label="相邻模型">
                ${
                  prev
                    ? `<a class="pager-card" href="#/model/${encodeURIComponent(prev.id)}"><em>← 上一个模型</em><strong>${util.esc(prev.title)}</strong><small>${util.esc(prev.type || "")}</small></a>`
                    : "<span></span>"
                }
                ${
                  next
                    ? `<a class="pager-card is-next" href="#/model/${encodeURIComponent(next.id)}"><em>下一个模型 →</em><strong>${util.esc(next.title)}</strong><small>${util.esc(next.type || "")}</small></a>`
                    : "<span></span>"
                }
              </nav>`
            : ""
        }
        <a class="back-to-gallery" href="#/home">← 返回全部交互模型</a>
      </article>`;

    document.title = mod.title + " · 机械工程基础交互模型";
    setSidebarState(mod.chapter, false);
    window.scrollTo({ top: 0, behavior: "auto" });

    const mount = document.getElementById("model-mount");
    try {
      state.handle = mod.render(mount, Lab) || null;
    } catch (error) {
      console.error("模型渲染失败：" + mod.id, error);
      mount.innerHTML =
        '<div class="empty-state">这个模型暂时没有加载成功，请刷新页面重试。<br><br><a class="btn btn--ghost btn--sm" href="#/home">返回全部模型</a></div>';
    }
  }

  /* ───────────────────────────── 路由 ───────────────────────────── */

  function cleanupModel() {
    if (state.handle && typeof state.handle.destroy === "function") {
      try {
        state.handle.destroy();
      } catch (error) {
        console.warn("模型清理时出现警告", error);
      }
    }
    state.handle = null;
  }

  function renderRoute() {
    cleanupModel();
    closeSidebar();
    const hash = location.hash || "";
    const match = hash.match(/^#\/model\/(.+)$/);
    if (match) {
      renderModel(decodeURIComponent(match[1]));
    } else {
      renderHome();
    }
  }

  /* ───────────────────────────── 启动 ───────────────────────────── */

  function boot() {
    view = document.getElementById("view");
    sidebar = document.getElementById("sidebar");
    scrim = document.getElementById("scrim");
    breadcrumb = document.getElementById("breadcrumb");
    menuBtn = document.getElementById("menuBtn");
    if (!view || !sidebar || !scrim || !breadcrumb || !menuBtn) {
      console.error("页面结构不完整，无法启动。");
      return;
    }

    menuBtn.innerHTML = ICON.menu;
    buildSidebar();

    menuBtn.addEventListener("click", () => {
      if (state.sidebarOpen) closeSidebar();
      else openSidebar();
    });
    scrim.addEventListener("click", closeSidebar);

    sidebar.addEventListener("click", (event) => {
      const chapterBtn = event.target.closest("[data-chapter]");
      if (chapterBtn) {
        event.preventDefault();
        goHomeChapter(Number(chapterBtn.dataset.chapter));
        return;
      }
      const home = event.target.closest("a[href]");
      if (home) closeSidebar();
    });

    document.addEventListener("click", (event) => {
      const goChapter = event.target.closest("[data-goto-chapter]");
      if (!goChapter) return;
      event.preventDefault();
      goHomeChapter(Number(goChapter.dataset.gotoChapter));
    });

    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && state.sidebarOpen) closeSidebar();
    });

    window.addEventListener("hashchange", renderRoute);
    renderRoute();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
