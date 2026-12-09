import { esc, mediaSrc, ratingLabel, safeUrl } from "./html";
import { icon } from "./icons";
import type { AppState, Category, PublicGif, SearchHit } from "./model";

function currentPath(state: AppState): string {
  const route = state.route;
  if (route.name === "library") {
    if (route.hot) return `/hot/${route.hot}`;
    return route.slug ? `/c/${route.slug}` : "/";
  }
  if (route.name === "search") return "/search";
  if (route.name === "convert") return "/convert";
  if (route.name === "admin") return "/admin";
  if (route.name === "submit") return "/submit";
  if (route.name === "detail") return `/g/${route.id}`;
  return "/";
}

function categoryOf(state: AppState, slug: string): Category | undefined {
  return state.bootstrap?.categories.find((category) => category.slug === slug);
}

export function blockedCategory(state: AppState): boolean {
  if (state.route.name !== "library" || !state.route.slug || !state.bootstrap) return false;
  const category = categoryOf(state, state.route.slug);
  return Boolean(category?.sensitive && !state.ageOk);
}

function navLink(href: string, label: string, glyph: string, current: boolean): string {
  return `<a class="nav-link" href="${href}" data-link ${current ? 'aria-current="page"' : ""}>${icon(glyph)}<span>${label}</span></a>`;
}

function sideCategories(state: AppState): string {
  const categories = state.bootstrap?.categories ?? [];
  const slug = state.route.name === "library" ? state.route.slug : "";
  return categories
    .map((category) => {
      const current = slug === category.slug;
      if (category.sensitive && !state.ageOk) {
        return `<button type="button" class="nav-link" data-action="open-age" data-next="/c/${category.slug}">${icon("lock")}<span>${esc(category.name)}</span></button>`;
      }
      return `<a class="nav-link cat-link" href="/c/${category.slug}" data-link data-slug="${esc(category.slug)}" ${current ? 'aria-current="page"' : ""}><i class="dot" data-slug="${esc(category.slug)}"></i><span>${esc(category.name)}</span></a>`;
    })
    .join("");
}

function shell(state: AppState, view: string, modal: string): string {
  const path = currentPath(state);
  const libraryCurrent = path === "/" || state.route.name === "detail";
  return `<div class="shell">
    <aside class="side">
      <a class="brand" href="/" data-link>
        <img class="brand-mark" src="/brand/avatar.jpg" alt="" width="64" height="64" />
        <span class="brand-type">
          <span class="brand-zh">GIF小镇</span>
          <span class="brand-en">GIF TOWN</span>
        </span>
      </a>
      <p class="brand-note">把动图带回镇上。</p>
      <nav class="side-nav" aria-label="页面">
        ${navLink("/", "小镇", "image", libraryCurrent)}
        <a class="nav-link nav-submit" href="/submit" data-link ${path === "/submit" ? 'aria-current="page"' : ""}>${icon("plus")}<span>投稿</span></a>
        ${navLink("/search", "网上搜", "search", path === "/search")}
        ${navLink("/convert", "视频转 GIF", "film", path === "/convert")}
      </nav>
      <div class="side-cats">
        <p class="side-label">分类</p>
        ${sideCategories(state)}
      </div>
      <div class="side-foot">
        ${state.ageOk ? `<button type="button" class="text-btn" data-action="revoke-age">退出 18+ 浏览</button>` : `<button type="button" class="text-btn" data-action="open-age">18+ 入口</button>`}
        <a class="nav-link foot-admin" href="/admin" data-link ${path === "/admin" ? 'aria-current="page"' : ""}>${icon("lock")}<span>${state.token ? "管理中" : "管理"}</span></a>
      </div>
    </aside>
    <main class="main"><div class="main-inner">${view}</div></main>
    <nav class="tabbar" aria-label="移动导航">
      ${navLink("/", "小镇", "image", libraryCurrent)}
      <a class="nav-link nav-submit" href="/submit" data-link ${path === "/submit" ? 'aria-current="page"' : ""}>${icon("plus")}<span>投稿</span></a>
      ${navLink("/search", "搜索", "search", path === "/search")}
      ${navLink("/convert", "转 GIF", "film", path === "/convert")}
      ${navLink("/admin", "管理", "lock", path === "/admin")}
    </nav>
    <div class="toasts" id="toasts" aria-live="polite"></div>
    ${modal}
  </div>`;
}

function skeletons(): string {
  return ["h-a", "h-b", "h-c", "h-d", "h-b", "h-a", "h-d", "h-c"].map((name) => `<div class="skel ${name}"></div>`).join("");
}

function dims(width: number, height: number): string {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return "";
  return `width="${Math.round(width)}" height="${Math.round(height)}"`;
}

function frameHtml(options: {
  poster: string;
  gif: string;
  title: string;
  width: number;
  height: number;
  sensitive: boolean;
}): string {
  const still = options.poster || options.gif;
  const gif = options.gif || still;
  if (!still && !gif) return `<div class="frame frame-empty">没有画面</div>`;
  const veil = options.sensitive
    ? `<button type="button" class="veil" data-action="reveal">点击显示</button>`
    : `<span class="play-hint">GIF</span>`;
  return `<div class="frame${options.sensitive ? " is-sensitive" : ""}" data-sensitive="${options.sensitive ? "1" : "0"}">
    <img class="js-gif" src="${esc(still)}" data-still="${esc(still)}" data-gif="${esc(gif)}" alt="${esc(options.title)}" ${dims(options.width, options.height)} decoding="async" loading="lazy" />
    ${veil}
  </div>`;
}

function libraryCard(gif: PublicGif, state: AppState): string {
  const poster = mediaSrc(gif.posterUrl, gif.sensitive, state.ageOk);
  const moving = mediaSrc(gif.previewUrl || gif.gifUrl, gif.sensitive, state.ageOk);
  const full = mediaSrc(gif.gifUrl || gif.previewUrl, gif.sensitive, state.ageOk);
  const admin = state.token
    ? `<button type="button" class="icon-btn" data-action="open-recat" data-id="${esc(gif.id)}" aria-label="改分类">${icon("spark")}</button>
       <button type="button" class="icon-btn danger" data-action="open-delete" data-id="${esc(gif.id)}" aria-label="删除">${icon("trash")}</button>`
    : "";
  return `<article class="card" data-slug="${esc(gif.categorySlug)}">
    <i class="sprocket" aria-hidden="true"></i>
    ${frameHtml({ poster, gif: moving, title: gif.title, width: gif.width, height: gif.height, sensitive: gif.sensitive })}
    <div class="card-body">
      <div class="card-kicker"><span class="pill" data-slug="${esc(gif.categorySlug)}">${esc(gif.categoryName)}</span>${gif.submitted ? `<span class="badge-sub">投稿</span>` : ""}${ratingLabel(gif.rating) ? `<span class="rate">${ratingLabel(gif.rating)}</span>` : ""}</div>
      <h3>${esc(gif.title)}</h3>
      ${gif.submitted && gif.authorName ? `<p class="tags">来自 ${esc(gif.authorName)}</p>` : ""}
      ${gif.tags ? `<p class="tags">${esc(gif.tags)}</p>` : ""}
      <div class="card-actions">
        <button type="button" class="icon-btn" data-action="copy" data-path="/g/${esc(gif.id)}" aria-label="复制链接">${icon("link")}</button>
        <button type="button" class="icon-btn" data-action="download" data-url="${esc(full)}" data-name="${esc(gif.title)}" aria-label="下载">${icon("download")}</button>
        <a class="icon-btn" href="/g/${esc(gif.id)}" data-link aria-label="打开">看</a>
        ${admin}
      </div>
    </div>
  </article>`;
}

function searchCard(hit: SearchHit): string {
  const poster = safeUrl(hit.posterUrl);
  const preview = safeUrl(hit.previewUrl || hit.gifUrl);
  const full = safeUrl(hit.gifUrl);
  const page = safeUrl(hit.pageUrl);
  return `<article class="card search-card">
    <i class="sprocket" aria-hidden="true"></i>
    ${frameHtml({ poster, gif: preview, title: hit.title, width: hit.width, height: hit.height, sensitive: false })}
    <div class="card-body">
      <div class="card-kicker">${ratingLabel(hit.rating) ? `<span class="rate">${ratingLabel(hit.rating)}</span>` : "<span></span>"}</div>
      <h3>${esc(hit.title)}</h3>
      <div class="card-actions">
        <button type="button" class="btn small" data-action="save-hit" data-provider-id="${esc(hit.providerId)}">收藏</button>
        <button type="button" class="icon-btn" data-action="download" data-url="${esc(full)}" data-name="${esc(hit.title)}" aria-label="下载">${icon("download")}</button>
        ${page ? `<a class="icon-btn" href="${esc(page)}" target="_blank" rel="noreferrer" aria-label="打开原页">原</a>` : ""}
      </div>
    </div>
  </article>`;
}

function chips(state: AppState): string {
  const slug = state.route.name === "library" ? state.route.slug : "";
  const all = `<a class="chip" href="/" data-link ${slug === "" ? 'aria-current="page"' : ""}>全部</a>`;
  const rest = (state.bootstrap?.categories ?? [])
    .map((category) => {
      if (category.sensitive && !state.ageOk) {
        return `<button type="button" class="chip" data-action="open-age" data-next="/c/${category.slug}">${icon("lock")}${esc(category.name)}</button>`;
      }
      return `<a class="chip" href="/c/${category.slug}" data-link data-slug="${esc(category.slug)}" ${slug === category.slug ? 'aria-current="page"' : ""}>${esc(category.name)}</a>`;
    })
    .join("");
  return `<div class="chips">${all}${rest}</div>`;
}

function formatDay(day: string): string {
  const [year, month, date] = day.split("-");
  if (!year || !month || !date) return day;
  return `${year}年${Number(month)}月${Number(date)}日`;
}

function homeTop(state: AppState): string {
  const hot = state.route.name === "library" ? state.route.hot : "";
  const data = state.trending;
  const archive = (data?.archive ?? [])
    .map((item) => {
      const href = item.day === data?.today ? "/" : `/hot/${item.day}`;
      const current = data?.day === item.day;
      return `<a class="chip" href="${href}" data-link ${current ? 'aria-current="page"' : ""}>${esc(formatDay(item.day))}</a>`;
    })
    .join("");
  let body = `<div class="search-grid">${skeletons()}</div>`;
  if (state.trendingStatus === "error") {
    body = `<div class="empty"><h2>热门没有送到</h2><p>${esc(state.trendingError)}</p></div>`;
  } else if (state.trendingStatus === "ready" && (!data || data.items.length === 0)) {
    body = `<div class="empty"><h2>热门还在路上</h2><p>${esc(data?.hint || "今天还没拉到。每天北京时间早上 8 点会自动更新。")}</p></div>`;
  } else if (data && data.items.length > 0 && state.trendingStatus === "ready") {
    body = `<div class="search-grid">${data.items.map((hit) => searchCard(hit)).join("")}</div><p class="endcap">Powered by GIPHY</p>`;
  }
  const label = data?.day ? formatDay(data.day) : hot ? formatDay(hot) : "今天";
  const note = data?.fallback ? esc(data.hint || "先看最近一天。") : "来自 GIPHY 热门，分级不超过 PG-13，不放进轻度色情。";
  return `<section class="hero">
      <img class="hero-banner" src="/brand/banner.jpg" alt="" />
      <div class="hero-shade"></div>
      <div class="hero-dots"></div>
      <div class="hero-copy">
        <img class="hero-avatar" src="/brand/avatar.jpg" alt="GIF小镇招牌" width="256" height="256" />
        <div>
          <p class="kicker">GIF TOWN</p>
          <h1>GIF小镇</h1>
          <p>把喜欢的动图带回镇上。外链记在街口，自己转的才住下来。</p>
        </div>
      </div>
    </section>
    <section class="hot">
      <header class="hot-head">
        <div>
          <p class="kicker">${hot ? "往日热门" : "今日热门"}</p>
          <h2>${esc(label)}</h2>
          <p class="fine">${note}</p>
        </div>
      </header>
      ${archive ? `<div class="chips">${archive}</div>` : ""}
      ${body}
    </section>`;
}

function libraryView(state: AppState): string {
  const slug = state.route.name === "library" ? state.route.slug : "";
  const category = slug ? categoryOf(state, slug) : undefined;
  if (slug && state.bootstrap && !category) {
    return `<header class="mast"><p class="kicker">分类</p><h1>没有这条街</h1><p class="lede">分类可能被改过地址。回小镇看看。</p><a class="btn" href="/" data-link>回小镇</a></header>`;
  }
  if (blockedCategory(state) && category) {
    return `<header class="mast"><p class="kicker">18+</p><h1>${esc(category.name)}</h1><p class="lede">${esc(category.blurb)}</p></header>
      <section class="locked-panel">
        <span class="brand-mark lock-mark" aria-hidden="true">${icon("lock")}</span>
        <h2>这条街默认锁着</h2>
        <p>缩略图在确认年龄之后才会加载，而且先是糊的。这里不收露骨内容。</p>
      </section>`;
  }
  const title = category ? category.name : "镇上的收藏";
  const lede = category
    ? category.blurb
    : "动漫、游戏、性质、轻度内容，分街收着。网上的只记外链，自己转的才住进这座小镇。";
  const count = state.libraryStatus === "ready" ? `<p class="count">共 ${state.libraryTotal} 张</p>` : "";
  let body = skeletons();
  let footer = "";
  if (state.libraryStatus === "error") {
    body = `<div class="empty"><h2>没有翻开</h2><p>${esc(state.libraryError)}</p><button type="button" class="btn" data-action="retry-library">再试一次</button></div>`;
  } else if (state.libraryStatus === "ready" && state.libraryItems.length === 0) {
    body = `<div class="empty">
      <svg class="empty-art" viewBox="0 0 160 110" aria-hidden="true"><rect x="28" y="24" width="104" height="68" rx="10" fill="none" stroke="currentColor" stroke-width="2"/><rect x="42" y="36" width="76" height="44" rx="6" fill="currentColor" opacity=".12"/><circle cx="80" cy="58" r="8" fill="#ff4d8d"/></svg>
      <h2>${state.libraryApplied ? "镇上没有这个词" : "镇上还是空的"}</h2>
      <p>${state.libraryApplied ? "换个标题或标签试试。" : "去网上捡一张，或把一段视频收成 GIF。收藏默认要管理口令。"}</p>
      <div class="row-actions"><a class="btn" href="/search" data-link>网上搜</a><a class="btn ghost" href="/convert" data-link>视频转 GIF</a></div>
    </div>`;
  } else if (state.libraryStatus === "ready" || state.libraryItems.length > 0) {
    body = state.libraryItems.map((gif) => libraryCard(gif, state)).join("");
    footer = state.libraryNext != null ? `<div id="sentinel" class="sentinel">继续往下</div>` : `<p class="endcap">今天就逛到这</p>`;
  }
    const home = !slug;
    return `${home ? homeTop(state) : ""}<header class="mast">
      <div>
        <p class="kicker">${category ? (category.sensitive ? "18+" : "分类") : "收藏"}</p>
        <h1>${esc(title)}</h1>
        <p class="lede">${esc(lede)}</p>
        ${count}
      </div>
      <form class="finder" data-action="library-search">
        <label class="sr" for="library-q">搜索收藏</label>
        <input id="library-q" name="q" value="${esc(state.libraryQ)}" placeholder="搜标题或标签" maxlength="40" autocomplete="off" />
        <button class="btn" type="submit">筛选</button>
      </form>
    </header>
    ${chips(state)}
    <div class="${state.libraryStatus === "ready" && state.libraryItems.length === 0 ? "" : "masonry"}">${body}</div>
    ${footer}`;
}

function ticket(title: string, steps: string[]): string {
  return `<article class="ticket">
    <div class="ticket-top"><span class="stamp">FREE TIER</span><h3>${title}</h3></div>
    <ol>${steps.map((step) => `<li>${step}</li>`).join("")}</ol>
  </article>`;
}

function searchView(state: AppState): string {
  const provider = state.bootstrap?.providers.find((item) => item.id === state.searchProvider);
  const configured = Boolean(provider?.configured);
  const tabs = (state.bootstrap?.providers ?? [])
    .map((item) => {
      const selected = item.id === state.searchProvider;
      return `<button type="button" class="seg-btn" role="tab" aria-selected="${selected ? "true" : "false"}" data-action="provider" data-provider="${item.id}">${esc(item.label)}${item.configured ? "" : `<small>未配置</small>`}</button>`;
    })
    .join("");
  const mature = state.searchMature && state.ageOk;
  const toolbar = `<div class="search-tools">
      <div class="seg" role="tablist">${tabs}</div>
      ${
        configured
          ? `<button type="button" class="switch" role="switch" aria-checked="${mature ? "true" : "false"}" data-action="toggle-r"><span class="switch-track"><span class="switch-thumb"></span></span><span>放到 R 级</span></button>`
          : ""
      }
    </div>
    ${configured ? `<p class="fine">${mature ? "当前上限是 R。平台过滤仍然开着。" : "当前上限是 PG-13。确认 18+ 后才能放到 R。"}</p>` : ""}`;

  let body = "";
  if (!configured) {
    body = `<section class="key-hero">
      <p class="kicker">钥匙</p>
      <h2>搜索钥匙还在抽屉里</h2>
      <p class="lede">密钥只放在服务端，页面和仓库里都不会出现。两把可以切换，配一把就能用。Tenor 已在 2026-06-30 关闭，这里不再接入。</p>
      <div class="tickets">
        ${ticket("GIPHY", ["打开 developers.giphy.com 并登录", "Create an API Key，拿到 beta key", "写入 GIPHY_API_KEY。免费档大约每小时 100 次"])}
        ${ticket("KLIPY", ["打开 partner.klipy.com 注册", "Add Platform，生成测试 key", "写入 KLIPY_API_KEY。测试档大约每小时 100 次"])}
      </div>
    </section>`;
  } else if (state.searchStatus === "error") {
    body = `<div class="empty"><h2>图库没有接上</h2><p>${esc(state.searchError)}</p><button type="button" class="btn" data-action="retry-search">再试一次</button></div>`;
  } else if (!state.searchApplied && state.searchHits.length === 0) {
    const ideas = ["猫", "鼓掌", "下雨", "游戏", "无语", "加油"];
    body = `<div class="suggest">
      <h2>想捡哪一张？</h2>
      <p>悬停会动。看上了就收藏，外链留在原站，不转存。</p>
      <div class="chips">${ideas.map((word) => `<button type="button" class="chip" data-action="suggest" data-q="${esc(word)}">${esc(word)}</button>`).join("")}</div>
    </div>`;
  } else if (state.searchStatus === "loading" && state.searchHits.length === 0) {
    body = `<div class="search-grid">${skeletons()}</div>`;
  } else if (state.searchHits.length === 0) {
    body = `<div class="empty"><h2>没有「${esc(state.searchApplied)}」</h2><p>换个词，或切到另一个图库。</p></div>`;
  } else {
    const more = state.searchNext ? `<div id="search-sentinel" class="sentinel">继续搜</div>` : `<p class="endcap">${esc(state.searchAttribution)}</p>`;
    body = `<div class="search-grid">${state.searchHits.map((hit) => searchCard(hit)).join("")}</div>${more}`;
  }

  return `<header class="mast">
      <div>
        <p class="kicker">网上搜</p>
        <h1>去图库里捡</h1>
        <p class="lede">${esc(state.bootstrap?.policy.note ?? "")}</p>
      </div>
      <form class="finder" data-action="web-search">
        <label class="sr" for="web-q">关键词</label>
        <input id="web-q" name="q" value="${esc(state.searchQ)}" placeholder="试试：猫、加油、游戏" maxlength="50" autocomplete="off" />
        <button class="btn" type="submit">搜索</button>
      </form>
    </header>
    ${toolbar}
    ${body}`;
}

function detailView(state: AppState): string {
  if (state.detailStatus === "loading" || state.detailStatus === "idle") return `<div class="masonry">${skeletons()}</div>`;
  if (state.detailStatus === "error" || !state.detail) {
    return `<div class="empty"><h2>找不到这张</h2><p>${esc(state.detailError || "它可能已经被请出小镇。")}</p><a class="btn" href="/" data-link>回小镇</a></div>`;
  }
  const gif = state.detail;
  if (gif.locked) {
    return `<section class="locked-panel">
      <h2>这张在锁着的分类里</h2>
      <p>${esc(gif.categoryName)} 需要先确认满 18 岁。确认后缩略图仍然默认模糊。</p>
      <button type="button" class="btn" data-action="open-age">确认年龄</button>
    </section>`;
  }
  const moving = mediaSrc(gif.gifUrl || gif.previewUrl, gif.sensitive, state.ageOk);
  const poster = mediaSrc(gif.posterUrl, gif.sensitive, state.ageOk);
  return `<header class="mast"><div><p class="kicker">${esc(gif.categoryName)}</p><h1>${esc(gif.title)}</h1><p class="lede">${gif.tags ? esc(gif.tags) : "没有标签"}</p></div></header>
    <article class="stage detail-stage" data-slug="${esc(gif.categorySlug)}">
      ${frameHtml({ poster, gif: moving, title: gif.title, width: gif.width, height: gif.height, sensitive: gif.sensitive })}
    </article>
    <div class="row-actions detail-actions">
      <button type="button" class="btn" data-action="copy" data-path="/g/${esc(gif.id)}">复制链接</button>
      <button type="button" class="btn ghost" data-action="download" data-url="${esc(moving)}" data-name="${esc(gif.title)}">下载</button>
      ${state.token ? `<button type="button" class="btn ghost" data-action="open-recat" data-id="${esc(gif.id)}">改分类</button><button type="button" class="btn ghost danger-text" data-action="open-delete" data-id="${esc(gif.id)}">删除</button>` : ""}
      ${safeUrl(gif.pageUrl) ? `<a class="btn ghost" href="${esc(safeUrl(gif.pageUrl))}" target="_blank" rel="noreferrer">原页面</a>` : ""}
    </div>`;
}

function categoryChoices(state: AppState, name: string, selectedId = ""): string {
  const categories = state.bootstrap?.categories ?? [];
  const selected = categories.some((category) => category.id === selectedId) ? selectedId : categories[0]?.id;
  return categories
    .map((category) => {
      const note = category.sensitive ? `<small>仅限轻度，需满 18 岁</small>` : `<small>${esc(category.blurb)}</small>`;
      return `<label class="choice" data-slug="${esc(category.slug)}">
        <input type="radio" name="${name}" value="${esc(category.id)}" ${category.id === selected ? "checked" : ""} />
        <span><strong>${esc(category.name)}</strong>${note}</span>
      </label>`;
    })
    .join("");
}

function ageModal(): string {
  return `<div class="modal-back" role="presentation">
    <div class="modal age-modal" role="dialog" aria-modal="true" aria-labelledby="age-title">
      <p class="kicker">AGE CHECK</p>
      <h2 id="age-title">满十八岁再进</h2>
      <p>「轻度色情」只准备收擦边内容，比如泳装和性感造型，不收露骨画面。确认后这一类才会出现，缩略图默认是糊的，点一下才看清。</p>
      <p>网上搜索默认停在 PG-13。确认之后可以另外把上限放到 R，不会关掉平台自己的分级。</p>
      <p class="fine">只记在这台浏览器里，可以随时退出。</p>
      <div class="row-actions">
        <button type="button" class="btn" data-action="confirm-age">我已满 18 岁</button>
        <button type="button" class="btn ghost" data-action="close-modal">先不看</button>
      </div>
    </div>
  </div>`;
}

function saveModal(state: AppState): string {
  const hit = state.saveHit;
  if (!hit) return "";
  const canSave = Boolean(state.token) || Boolean(state.bootstrap?.guestSave);
  return `<div class="modal-back"><form class="modal" role="dialog" aria-modal="true" aria-labelledby="save-title" data-action="save-remote">
    <p class="kicker">收藏</p>
    <h2 id="save-title">收进哪一条街？</h2>
    <label class="field">标题<input name="title" maxlength="80" value="${esc(hit.title)}" /></label>
    <label class="field">标签<input name="tags" maxlength="100" placeholder="用逗号分开" /></label>
    <div class="choices">${categoryChoices(state, "categoryId")}</div>
    ${canSave ? "" : `<p class="warn">现在只有管理员能收藏。<a href="/admin" data-link>去输入口令</a></p>`}
    <div class="row-actions">
      <button class="btn" type="submit" ${canSave ? "" : "disabled"}>收藏</button>
      <button class="btn ghost" type="button" data-action="close-modal">取消</button>
    </div>
  </form></div>`;
}

function recatModal(state: AppState): string {
  if (state.modal?.type !== "recat") return "";
  const gif = findListed(state, state.modal.id);
  return `<div class="modal-back"><form class="modal" role="dialog" aria-modal="true" data-action="save-recat" data-id="${esc(state.modal.id)}">
    <p class="kicker">改分类</p>
    <h2>${esc(gif?.title || "这张动图")}</h2>
    <div class="choices">${categoryChoices(state, "categoryId", gif?.categoryId)}</div>
    <div class="row-actions"><button class="btn" type="submit">保存</button><button class="btn ghost" type="button" data-action="close-modal">取消</button></div>
  </form></div>`;
}

function deleteModal(state: AppState): string {
  if (state.modal?.type !== "delete") return "";
  const gif = findListed(state, state.modal.id);
  return `<div class="modal-back"><div class="modal" role="dialog" aria-modal="true">
    <p class="kicker">删除</p>
    <h2>请出小镇？</h2>
    <p>${esc(gif?.title || "这张动图")} 会从收藏里消失。外链本来就不在这台服务器上；自己转的文件会一并删掉。</p>
    <div class="row-actions">
      <button type="button" class="btn danger-btn" data-action="confirm-delete" data-id="${esc(state.modal.id)}">删除</button>
      <button type="button" class="btn ghost" data-action="close-modal">留下</button>
    </div>
  </div></div>`;
}

function findListed(state: AppState, id: string): PublicGif | null {
  return state.libraryItems.find((gif) => gif.id === id) ?? (state.detail?.id === id ? state.detail : null);
}

function submitView(state: AppState): string {
  return `<header class="mast">
      <div>
        <p class="kicker">投稿</p>
        <h1>把一张 GIF 送到镇上</h1>
        <p class="lede">不用登录。稿子先进入审核，通过后才会出现在收藏里，并标上「投稿」和你的昵称。禁止露骨色情，也禁止任何未成年人内容。</p>
      </div>
    </header>
    <form class="panel submit-form" data-action="submit-gif">
      <label class="sr">不要填写<input name="company" tabindex="-1" autocomplete="off" /></label>
      <label class="field">标题<input name="title" maxlength="80" required placeholder="给这张动图起个名" /></label>
      <label class="field">昵称<input name="authorName" maxlength="24" placeholder="不填就是匿名镇民" /></label>
      <label class="field">标签<input name="tags" maxlength="100" placeholder="用逗号分开，可不填" /></label>
      <p class="fine">选一条街。轻度色情同样要审核，只收擦边，不收露骨画面。</p>
      <div class="choices">${categoryChoices(state, "categoryId")}</div>
      <div class="split">
        <label class="field">上传 GIF<input name="file" type="file" accept="image/gif,.gif" /></label>
        <label class="field">或粘贴 GIF 链接<input name="remoteUrl" type="url" placeholder="https://…" /></label>
      </div>
      <p class="fine">文件最大 8 MB，而且必须真的是 GIF。链接只记外链，必须是 https，并且直接指向 GIF。</p>
      <button class="btn" type="submit">送去审核</button>
    </form>`;
}

function reviewQueue(state: AppState): string {
  if (state.submissionStatus !== "ready" && state.submissionStatus !== "error") {
    return `<section class="panel"><h2>投稿审核</h2><p class="fine">正在把稿子拿出来…</p></section>`;
  }
  if (state.submissionStatus === "error") {
    return `<section class="panel"><h2>投稿审核</h2><p class="warn">审核列表没有加载出来。</p></section>`;
  }
  if (state.submissions.length === 0) {
    return `<section class="panel"><h2>投稿审核</h2><p class="fine">现在没有待审核的稿子。</p></section>`;
  }
  const cards = state.submissions
    .map((item) => {
      const preview = item.source === "remote" && safeUrl(item.remoteUrl)
        ? `<img class="review-img" src="${esc(safeUrl(item.remoteUrl))}" alt="" />`
        : `<img class="review-img js-review" data-id="${esc(item.id)}" alt="" />`;
      const options = (state.bootstrap?.categories ?? [])
        .map((category) => `<option value="${esc(category.id)}" ${category.id === item.categoryId ? "selected" : ""}>${esc(category.name)}</option>`)
        .join("");
      return `<article class="review-card" data-slug="${esc(item.categorySlug)}">
        ${preview}
        <div>
          <p class="kicker">${esc(item.authorName)} · ${item.source === "upload" ? "文件" : "外链"}</p>
          <h3>${esc(item.title)}</h3>
          ${item.tags ? `<p class="tags">${esc(item.tags)}</p>` : ""}
          ${item.sensitive ? `<p class="warn">轻度色情。确认没有露骨内容和未成年人。</p>` : ""}
          <label class="field">分类<select data-action="review-category" data-id="${esc(item.id)}">${options}</select></label>
          <div class="row-actions">
            <button type="button" class="btn small" data-action="approve-submission" data-id="${esc(item.id)}">通过</button>
            <button type="button" class="btn small danger-btn" data-action="reject-submission" data-id="${esc(item.id)}">拒绝</button>
          </div>
        </div>
      </article>`;
    })
    .join("");
  return `<section class="panel review-list"><h2>投稿审核</h2><p class="fine">待审 ${state.submissions.length} 件。通过后才进收藏库。拒绝会删掉上传的文件。</p>${cards}</section>`;
}

function adminView(state: AppState): string {
  const boot = state.bootstrap;
  if (!boot) return "";
  if (!state.token) {
    return `<header class="mast"><div><p class="kicker">管理</p><h1>钥匙孔在这边</h1><p class="lede">删除、改分类、是否允许访客收藏，都要管理口令。访客仍然可以浏览、搜索，也可以在自己的浏览器里转 GIF。</p></div></header>
      <form class="panel" data-action="admin-login">
        ${boot.adminConfigured ? "" : `<p class="warn">服务端还没有 ADMIN_TOKEN。本地写在 .dev.vars，部署用 wrangler secret put。</p>`}
        <label class="field">管理口令<input type="password" name="token" autocomplete="current-password" required /></label>
        <button class="btn" type="submit">解锁</button>
        <p class="fine">口令只留在这个标签页的 sessionStorage，刷新还在，关掉就没了。</p>
      </form>`;
  }
  const rows = boot.categories
    .map((category) => {
      return `<form class="admin-row" data-action="rename" data-id="${esc(category.id)}">
        <i class="dot" data-slug="${esc(category.slug)}"></i>
        <label class="sr">分类名<input name="name" value="${esc(category.name)}" maxlength="16" required /></label>
        <label class="sr">说明<input name="blurb" value="${esc(category.blurb)}" maxlength="80" /></label>
        ${category.sensitive ? `<span class="rate">默认隐藏</span>` : `<span class="slug">/${esc(category.slug)}</span>`}
        <button class="btn small" type="submit">保存</button>
      </form>`;
    })
    .join("");
  return `<header class="mast"><div><p class="kicker">管理</p><h1>小镇的账本</h1><p class="lede">分类名字可以改，地址不变。轻度那一档始终默认隐藏，不能从这里关掉年龄确认。</p></div></header>
    ${reviewQueue(state)}
    <section class="panel">
      <div class="switch-row">
        <div><h2>今日热门</h2><p>立刻向 GIPHY 要一批不超过 PG-13 的热门。每天北京时间 8 点也会自动更新，不会放进轻度色情。</p></div>
        <button type="button" class="btn" data-action="refresh-trending">立即刷新</button>
      </div>
    </section>
    <section class="panel">
      <div class="switch-row">
        <div><h2>访客收藏</h2><p>关掉时，只有管理口令能保存。搜索和本地转 GIF 不受影响。</p></div>
        <button type="button" class="switch" role="switch" aria-checked="${boot.guestSave ? "true" : "false"}" data-action="toggle-guest"><span class="switch-track"><span class="switch-thumb"></span></span><span>${boot.guestSave ? "已允许" : "仅管理员"}</span></button>
      </div>
    </section>
    <section class="panel stack">${rows}</section>
    <button type="button" class="text-btn" data-action="admin-logout">锁上管理</button>`;
}

function missingView(): string {
  return `<div class="empty"><h2>这条路不在镇上</h2><a class="btn" href="/" data-link>回小镇</a></div>`;
}

function bootError(state: AppState): string {
  return `<div class="splash"><img class="brand-mark" src="/brand/avatar.jpg" alt="" width="96" height="96" /><h1>小镇的门没开</h1><p>${esc(state.bootError)}</p><button type="button" class="btn" data-action="retry-boot">再试一次</button></div>`;
}

function modalFor(state: AppState): string {
  if (blockedCategory(state) || state.modal?.type === "age") return ageModal();
  if (state.modal?.type === "save") return saveModal(state);
  if (state.modal?.type === "recat") return recatModal(state);
  if (state.modal?.type === "delete") return deleteModal(state);
  return "";
}

export function renderApp(state: AppState): string {
  if (state.bootError && !state.bootstrap) return bootError(state);
  if (!state.bootstrap) return `<div class="splash"><img class="brand-mark" src="/brand/avatar.jpg" alt="" width="96" height="96" /><p class="splash-name">GIF小镇</p><p class="splash-en">GIF TOWN</p></div>`;
  let view = "";
  if (state.route.name === "library") view = libraryView(state);
  else if (state.route.name === "search") view = searchView(state);
  else if (state.route.name === "convert") view = `<div id="convert-root"></div>`;
  else if (state.route.name === "detail") view = detailView(state);
  else if (state.route.name === "admin") view = adminView(state);
  else if (state.route.name === "submit") view = submitView(state);
  else view = missingView();
  return shell(state, view, modalFor(state));
}

export function documentTitle(state: AppState): string {
  if (state.route.name === "search") return "网上搜 · GIF小镇";
  if (state.route.name === "convert") return "视频转 GIF · GIF小镇";
  if (state.route.name === "admin") return "管理 · GIF小镇";
  if (state.route.name === "submit") return "投稿 · GIF小镇";
  if (state.route.name === "detail") return state.detail ? `${state.detail.title} · GIF小镇` : "动图 · GIF小镇";
  if (state.route.name === "library" && state.route.slug) {
    const category = categoryOf(state, state.route.slug);
    return category ? `${category.name} · GIF小镇` : "分类 · GIF小镇";
  }
  return "GIF小镇";
}
