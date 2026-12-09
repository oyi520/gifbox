import { api, ApiError } from "./api";
import { mountConvert, type ConvertHost } from "./convert";
import { fileName, safeUrl } from "./html";
import type { AppState, Bootstrap, PublicGif, SearchHit, SubmissionItem, TrendingPayload } from "./model";
import { parseRoute } from "./route";
import { blockedCategory, documentTitle, renderApp } from "./view";

const state: AppState = {
  route: parseRoute(location.pathname),
  bootstrap: null,
  bootError: "",
  token: "",
  ageOk: false,
  searchMature: false,
  armMature: false,
  modal: null,
  libraryQ: "",
  libraryApplied: "",
  libraryItems: [],
  libraryTotal: 0,
  libraryNext: null,
  libraryKey: "",
  libraryStatus: "idle",
  libraryError: "",
  searchProvider: "giphy",
  searchQ: "",
  searchApplied: "",
  searchHits: [],
  searchNext: null,
  searchKey: "",
  searchStatus: "idle",
  searchError: "",
  searchAttribution: "",
  searchRating: "",
  detail: null,
  detailStatus: "idle",
  detailError: "",
  detailKey: "",
  saveHit: null,
  trending: null,
  trendingKey: "",
  trendingStatus: "idle",
  trendingError: "",
  submissions: [],
  submissionStatus: "idle",
};

let listObserver: IntersectionObserver | null = null;
let searchObserver: IntersectionObserver | null = null;
let librarySeq = 0;
let searchSeq = 0;

function storageGet(area: Storage, key: string): string {
  try {
    return area.getItem(key) ?? "";
  } catch {
    return "";
  }
}

function storageSet(area: Storage, key: string, value: string): void {
  try {
    if (value) area.setItem(key, value);
    else area.removeItem(key);
  } catch {
    /* private mode */
  }
}

function toast(message: string): void {
  const stack = document.querySelector("#toasts");
  if (!stack) return;
  const node = document.createElement("div");
  node.className = "toast";
  node.textContent = message;
  stack.appendChild(node);
  window.setTimeout(() => node.remove(), 2800);
}

function messageOf(error: unknown): string {
  return error instanceof ApiError ? error.message : "请求失败";
}

function isTownHome(): boolean {
  return state.route.name === "library" && state.route.slug === "";
}

function trendingDesired(): string {
  const hot = state.route.name === "library" ? state.route.hot : "";
  return hot || "latest";
}

function libraryDesired(): string {
  const slug = state.route.name === "library" ? state.route.slug : "";
  return JSON.stringify([slug, state.libraryApplied, state.ageOk]);
}

function searchDesired(): string {
  return JSON.stringify([state.searchProvider, state.searchApplied, state.searchMature && state.ageOk]);
}

function libraryUrl(offset: number): string {
  const params = new URLSearchParams();
  if (state.route.name === "library" && state.route.slug) params.set("category", state.route.slug);
  if (state.libraryApplied) params.set("q", state.libraryApplied);
  if (state.ageOk) params.set("mature", "1");
  if (offset) params.set("offset", String(offset));
  const query = params.toString();
  return `/api/gifs${query ? `?${query}` : ""}`;
}

function paint(scroll: "top" | "keep"): void {
  const app = document.querySelector("#app");
  if (!app) return;
  const y = scroll === "top" ? 0 : window.scrollY;
  app.innerHTML = renderApp(state);
  document.title = documentTitle(state);
  window.scrollTo(0, y);
  afterPaint();
}

function afterPaint(): void {
  const dialog = document.querySelector<HTMLElement>(".modal button, .modal input");
  if (state.modal || blockedCategory(state)) dialog?.focus();
  const convertRoot = document.querySelector<HTMLElement>("#convert-root");
  if (convertRoot) mountConvert(convertRoot, host);
  if (!state.bootstrap) return;
  if (blockedCategory(state)) return;
  if (state.route.name === "library" && state.libraryKey !== libraryDesired()) void loadLibrary();
  if (state.route.name === "search") {
    const provider = state.bootstrap.providers.find((item) => item.id === state.searchProvider);
    if (provider?.configured && state.searchApplied && state.searchKey !== searchDesired()) void loadSearch();
  }
  if (state.route.name === "detail" && state.detailKey !== state.route.id) void loadDetail();
  if (isTownHome() && state.trendingKey !== trendingDesired()) void loadTrending();
  if (state.route.name === "admin" && state.token && state.submissionStatus === "idle") void loadSubmissions();
  observeMore();
  bindFrames();
  loadReviewImages();
}

function observeMore(): void {
  listObserver?.disconnect();
  searchObserver?.disconnect();
  const sentinel = document.querySelector("#sentinel");
  if (sentinel && state.libraryNext != null) {
    listObserver = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) void loadMoreLibrary();
      },
      { rootMargin: "280px" },
    );
    listObserver.observe(sentinel);
  }
  const searchSentinel = document.querySelector("#search-sentinel");
  if (searchSentinel && state.searchNext) {
    searchObserver = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) void loadMoreSearch();
      },
      { rootMargin: "280px" },
    );
    searchObserver.observe(searchSentinel);
  }
}

function bindFrames(): void {
  document.querySelectorAll<HTMLElement>(".frame").forEach((frame) => {
    const image = frame.querySelector<HTMLImageElement>("img.js-gif");
    if (!image) return;
    frame.addEventListener("pointerenter", (event) => {
      if (!(event instanceof PointerEvent) || event.pointerType === "touch") return;
      if (!canPlay(frame)) return;
      play(image);
    });
    frame.addEventListener("pointerleave", () => stop(image));
    frame.addEventListener("click", (event) => {
      const target = event.target;
      if (!(target instanceof Element) || target.closest("button, a")) return;
      if (window.matchMedia("(hover: hover) and (pointer: fine)").matches && canPlay(frame)) return;
      if (!canPlay(frame)) frame.classList.add("is-revealed");
      if (image.dataset.playing === "1") stop(image);
      else play(image);
    });
  });
}

function canPlay(frame: HTMLElement): boolean {
  return frame.dataset.sensitive !== "1" || frame.classList.contains("is-revealed");
}

function play(image: HTMLImageElement): void {
  const gif = image.dataset.gif ?? "";
  if (gif) image.src = gif;
  image.dataset.playing = "1";
  image.closest(".frame")?.classList.add("is-playing");
}

function stop(image: HTMLImageElement): void {
  const still = image.dataset.still ?? "";
  if (still) image.src = still;
  image.dataset.playing = "";
  image.closest(".frame")?.classList.remove("is-playing");
}

async function loadBootstrap(): Promise<void> {
  state.bootstrap = await api<Bootstrap>("/api/bootstrap", state.token);
  if (!state.bootstrap.providers.some((item) => item.id === state.searchProvider && item.configured)) {
    state.searchProvider = state.bootstrap.providers.find((item) => item.configured)?.id ?? state.searchProvider;
  }
}

async function boot(): Promise<void> {
  state.token = storageGet(sessionStorage, "gifbox.admin");
  state.ageOk = storageGet(localStorage, "gifbox.age") === "ok";
  state.searchMature = state.ageOk && storageGet(localStorage, "gifbox.r") === "1";
  state.route = parseRoute(location.pathname);
  try {
    await loadBootstrap();
    state.bootError = "";
  } catch (error) {
    state.bootError = messageOf(error);
  }
  paint("top");
}

async function loadLibrary(): Promise<void> {
  if (state.route.name !== "library" || blockedCategory(state)) return;
  const key = libraryDesired();
  const seq = ++librarySeq;
  state.libraryKey = key;
  state.libraryStatus = "loading";
  state.libraryError = "";
  state.libraryItems = [];
  state.libraryNext = null;
  paint("keep");
  try {
    const data = await api<{ gifs: PublicGif[]; total: number; nextOffset: number | null }>(libraryUrl(0), state.token);
    if (seq !== librarySeq) return;
    state.libraryItems = data.gifs;
    state.libraryTotal = data.total;
    state.libraryNext = data.nextOffset;
    state.libraryStatus = "ready";
  } catch (error) {
    if (seq !== librarySeq) return;
    state.libraryStatus = "error";
    state.libraryError = messageOf(error);
  }
  paint("keep");
}

async function loadMoreLibrary(): Promise<void> {
  if (state.libraryStatus === "loading" || state.libraryNext == null) return;
  const key = state.libraryKey;
  const offset = state.libraryNext;
  state.libraryStatus = "loading";
  const sentinel = document.querySelector("#sentinel");
  if (sentinel) sentinel.textContent = "再翻一页…";
  try {
    const data = await api<{ gifs: PublicGif[]; total: number; nextOffset: number | null }>(libraryUrl(offset), state.token);
    if (state.libraryKey !== key) return;
    state.libraryItems.push(...data.gifs);
    state.libraryTotal = data.total;
    state.libraryNext = data.nextOffset;
    state.libraryStatus = "ready";
    paint("keep");
  } catch (error) {
    state.libraryStatus = "ready";
    toast(messageOf(error));
  }
}

async function loadSearch(): Promise<void> {
  if (state.route.name !== "search" || !state.searchApplied) return;
  const key = searchDesired();
  const seq = ++searchSeq;
  state.searchKey = key;
  state.searchStatus = "loading";
  state.searchError = "";
  state.searchHits = [];
  state.searchNext = null;
  paint("keep");
  try {
    const data = await fetchSearch("");
    if (seq !== searchSeq) return;
    state.searchHits = data.results;
    state.searchNext = data.nextCursor;
    state.searchAttribution = data.attribution;
    state.searchRating = data.rating ?? "";
    state.searchStatus = "ready";
    if (!data.configured) state.searchStatus = "idle";
  } catch (error) {
    if (seq !== searchSeq) return;
    state.searchStatus = "error";
    state.searchError = messageOf(error);
  }
  paint("keep");
}

async function fetchSearch(cursor: string): Promise<{
  configured: boolean;
  results: SearchHit[];
  nextCursor: string | null;
  attribution: string;
  rating: string | null;
}> {
  const params = new URLSearchParams({
    provider: state.searchProvider,
    q: state.searchApplied,
    mature: state.searchMature && state.ageOk ? "1" : "0",
  });
  if (cursor) params.set("cursor", cursor);
  return api(`/api/search?${params.toString()}`, state.token);
}

async function loadMoreSearch(): Promise<void> {
  if (state.searchStatus === "loading" || !state.searchNext) return;
  const key = state.searchKey;
  const cursor = state.searchNext;
  state.searchStatus = "loading";
  try {
    const data = await fetchSearch(cursor);
    if (state.searchKey !== key) return;
    state.searchHits.push(...data.results);
    state.searchNext = data.nextCursor;
    state.searchStatus = "ready";
    paint("keep");
  } catch (error) {
    state.searchStatus = "ready";
    toast(messageOf(error));
  }
}

function loadReviewImages(): void {
  if (!state.token) return;
  document.querySelectorAll<HTMLImageElement>("img.js-review").forEach((image) => {
    const id = image.dataset.id;
    if (!id || image.src.startsWith("blob:")) return;
    void fetch(`/api/submissions/${id}/media`, { headers: { authorization: `Bearer ${state.token}` } })
      .then((response) => (response.ok ? response.blob() : null))
      .then((blob) => {
        if (blob) image.src = URL.createObjectURL(blob);
      })
      .catch(() => undefined);
  });
}

async function loadSubmissions(): Promise<void> {
  state.submissionStatus = "loading";
  try {
    const data = await api<{ submissions: SubmissionItem[] }>("/api/submissions", state.token);
    state.submissions = data.submissions;
    state.submissionStatus = "ready";
  } catch {
    state.submissionStatus = "error";
  }
  if (state.route.name === "admin") paint("keep");
}

async function loadTrending(): Promise<void> {
  if (!isTownHome()) return;
  const key = trendingDesired();
  state.trendingKey = key;
  state.trendingStatus = "loading";
  state.trendingError = "";
  paint("keep");
  try {
    const hot = state.route.name === "library" ? state.route.hot : "";
    const data = await api<TrendingPayload>(hot ? `/api/trending?day=${hot}` : "/api/trending", state.token);
    if (state.trendingKey !== key) return;
    state.trending = data;
    state.trendingStatus = "ready";
  } catch (error) {
    if (state.trendingKey !== key) return;
    state.trendingStatus = "error";
    state.trendingError = messageOf(error);
  }
  paint("keep");
}

async function loadDetail(): Promise<void> {
  if (state.route.name !== "detail") return;
  const id = state.route.id;
  state.detailKey = id;
  state.detailStatus = "loading";
  state.detail = null;
  paint("keep");
  try {
    const data = await api<{ gif: PublicGif }>(`/api/gifs/${id}${state.ageOk ? "?mature=1" : ""}`, state.token);
    if (state.detailKey !== id) return;
    state.detail = data.gif;
    state.detailStatus = "ready";
    if (data.gif.locked) state.modal = { type: "age" };
  } catch (error) {
    if (state.detailKey !== id) return;
    state.detailStatus = "error";
    state.detailError = messageOf(error);
  }
  paint("top");
}

function go(path: string): void {
  if (location.pathname !== path) history.pushState(null, "", path);
  state.route = parseRoute(location.pathname);
  state.modal = null;
  paint("top");
}

function confirmAge(): void {
  const reopenSave = Boolean(state.saveHit);
  state.ageOk = true;
  storageSet(localStorage, "gifbox.age", "ok");
  if (state.armMature) {
    state.searchMature = true;
    storageSet(localStorage, "gifbox.r", "1");
    state.armMature = false;
    state.searchKey = "";
  }
  state.modal = reopenSave ? { type: "save" } : null;
  state.libraryKey = "";
  state.detailKey = "";
  paint("keep");
}

function revokeAge(): void {
  state.ageOk = false;
  state.searchMature = false;
  state.armMature = false;
  storageSet(localStorage, "gifbox.age", "");
  storageSet(localStorage, "gifbox.r", "");
  state.libraryKey = "";
  state.searchKey = "";
  state.detailKey = "";
  const slug = state.route.name === "library" ? state.route.slug : "";
  const sensitive = state.bootstrap?.categories.some((category) => category.slug === slug && category.sensitive);
  if (sensitive || (state.route.name === "detail" && state.detail?.sensitive)) go("/");
  else paint("keep");
}

async function copyText(value: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(value);
    toast("链接已复制");
  } catch {
    toast("没有复制成功");
  }
}

async function download(url: string, title: string): Promise<void> {
  const safe = safeUrl(url);
  if (!safe) {
    toast("没有可下载的地址");
    return;
  }
  try {
    const response = await fetch(safe);
    if (!response.ok) throw new Error("status");
    const blob = await response.blob();
    const objectUrl = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = objectUrl;
    anchor.download = fileName(title);
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 2000);
  } catch {
    window.open(safe, "_blank", "noopener");
    toast("浏览器拦了直接下载，已打开原文件");
  }
}

function onClick(event: Event): void {
  const target = event.target;
  if (!(target instanceof Element)) return;
  const link = target.closest("a[data-link]");
  if (link instanceof HTMLAnchorElement) {
    if (event instanceof MouseEvent && (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0)) return;
    const href = link.getAttribute("href") ?? "";
    if (href.startsWith("/")) {
      event.preventDefault();
      go(href);
    }
    return;
  }
  const button = target.closest<HTMLElement>("[data-action]");
  if (!button) return;
  const action = button.dataset.action;
  if (action === "retry-boot") void boot();
  if (action === "retry-library") {
    state.libraryKey = "";
    paint("keep");
  }
  if (action === "retry-search") {
    state.searchKey = "";
    paint("keep");
  }
  if (action === "open-age") {
    state.modal = { type: "age" };
    const next = button.dataset.next;
    if (next) {
      state.modal = { type: "age" };
      button.dataset.next = next;
      state.armMature = false;
      if (location.pathname !== next) {
        history.pushState(null, "", next);
        state.route = parseRoute(location.pathname);
      }
    }
    paint("keep");
  }
  if (action === "confirm-age") confirmAge();
  if (action === "close-modal") {
    state.armMature = false;
    state.saveHit = null;
    const wasAge = state.modal?.type === "age" || blockedCategory(state);
    state.modal = null;
    if (wasAge && (blockedCategory(state) || (state.route.name === "detail" && state.detail?.locked))) go("/");
    else paint("keep");
  }
  if (action === "revoke-age") revokeAge();
  if (action === "toggle-r") {
    if (state.searchMature && state.ageOk) {
      state.searchMature = false;
      storageSet(localStorage, "gifbox.r", "");
      state.searchKey = "";
      paint("keep");
    } else if (!state.ageOk) {
      state.armMature = true;
      state.modal = { type: "age" };
      paint("keep");
    } else {
      state.searchMature = true;
      storageSet(localStorage, "gifbox.r", "1");
      state.searchKey = "";
      paint("keep");
    }
  }
  if (action === "provider") {
    const provider = button.dataset.provider === "klipy" ? "klipy" : "giphy";
    state.searchProvider = provider;
    state.searchKey = "";
    state.searchHits = [];
    state.searchStatus = "idle";
    paint("keep");
  }
  if (action === "suggest") {
    state.searchQ = button.dataset.q ?? "";
    state.searchApplied = state.searchQ;
    state.searchKey = "";
    paint("keep");
  }
  if (action === "save-hit") {
    const id = button.dataset.providerId ?? "";
    state.saveHit =
      state.searchHits.find((hit) => hit.providerId === id && hit.provider === state.searchProvider) ??
      state.trending?.items.find((hit) => hit.providerId === id) ??
      null;
    if (state.saveHit) {
      state.modal = { type: "save" };
      paint("keep");
    }
  }
  if (action === "open-recat") {
    state.modal = { type: "recat", id: button.dataset.id ?? "" };
    paint("keep");
  }
  if (action === "open-delete") {
    state.modal = { type: "delete", id: button.dataset.id ?? "" };
    paint("keep");
  }
  if (action === "confirm-delete") void removeGif(button.dataset.id ?? "");
  if (action === "copy") {
    const path = button.dataset.path;
    const url = button.dataset.url;
    void copyText(path ? new URL(path, location.origin).toString() : (url ?? ""));
  }
  if (action === "download") void download(button.dataset.url ?? "", button.dataset.name ?? "gif-town");
  if (action === "reveal") {
    const frame = button.closest<HTMLElement>(".frame");
    frame?.classList.add("is-revealed");
    const image = frame?.querySelector<HTMLImageElement>("img.js-gif");
    if (image) play(image);
  }
  if (action === "admin-logout") {
    state.token = "";
    state.submissions = [];
    state.submissionStatus = "idle";
    storageSet(sessionStorage, "gifbox.admin", "");
    toast("已锁上");
    paint("keep");
  }
  if (action === "toggle-guest") void toggleGuest();
  if (action === "refresh-trending") void refreshTrendingNow();
  if (action === "approve-submission") void decideSubmission(button.dataset.id ?? "", "approve");
  if (action === "reject-submission") void decideSubmission(button.dataset.id ?? "", "reject");
  if (action === "convert-pick") {
    document.querySelector<HTMLInputElement>("#video-file")?.click();
  }
}

function onSubmit(event: Event): void {
  const form = event.target;
  if (!(form instanceof HTMLFormElement)) return;
  const action = form.dataset.action;
  if (!action || action.startsWith("convert-")) return;
  event.preventDefault();
  if (action === "library-search") {
    const data = new FormData(form);
    state.libraryQ = String(data.get("q") ?? "");
    state.libraryApplied = state.libraryQ.trim();
    state.libraryKey = "";
    paint("keep");
  }
  if (action === "web-search") {
    const data = new FormData(form);
    state.searchQ = String(data.get("q") ?? "");
    state.searchApplied = state.searchQ.trim();
    state.searchKey = "";
    paint("keep");
  }
  if (action === "admin-login") void adminLogin(form);
  if (action === "submit-gif") void submitGif(form);
  if (action === "rename") void renameCategory(form);
  if (action === "save-remote") void saveRemote(form);
  if (action === "save-recat") void saveRecat(form);
}

function onInput(event: Event): void {
  const input = event.target;
  if (!(input instanceof HTMLInputElement)) return;
  if (input.id === "library-q") state.libraryQ = input.value;
  if (input.id === "web-q") state.searchQ = input.value;
}

async function adminLogin(form: HTMLFormElement): Promise<void> {
  const token = String(new FormData(form).get("token") ?? "").trim();
  try {
    await api("/api/admin/session", token, { method: "POST" });
    state.token = token;
    storageSet(sessionStorage, "gifbox.admin", token);
    state.submissionStatus = "idle";
    toast("已解锁管理");
    paint("keep");
  } catch (error) {
    toast(messageOf(error));
  }
}

async function submitGif(form: HTMLFormElement): Promise<void> {
  const data = new FormData(form);
  const file = data.get("file");
  const remote = String(data.get("remoteUrl") ?? "").trim();
  if (!(file instanceof File && file.size > 0) && !remote) {
    toast("要上传 GIF，或贴一个链接");
    return;
  }
  try {
    await api("/api/submissions", "", { method: "POST", body: data });
    toast("已送去审核，通过后才会公开");
    form.reset();
  } catch (error) {
    toast(messageOf(error));
  }
}

async function decideSubmission(id: string, kind: "approve" | "reject"): Promise<void> {
  try {
    await api(`/api/submissions/${id}/${kind}`, state.token, { method: "POST" });
    toast(kind === "approve" ? "已通过，进了收藏库" : "已拒绝，上传的文件已删掉");
    state.submissionStatus = "idle";
    state.libraryKey = "";
    paint("keep");
  } catch (error) {
    toast(messageOf(error));
  }
}

async function recatSubmission(id: string, categoryId: string): Promise<void> {
  try {
    await api(`/api/submissions/${id}`, state.token, { method: "PATCH", body: JSON.stringify({ categoryId }) });
    const item = state.submissions.find((entry) => entry.id === id);
    const category = state.bootstrap?.categories.find((entry) => entry.id === categoryId);
    if (item && category) {
      item.categoryId = category.id;
      item.categorySlug = category.slug;
      item.categoryName = category.name;
      item.sensitive = category.sensitive;
    }
    toast("分类已改");
    paint("keep");
  } catch (error) {
    toast(messageOf(error));
  }
}

async function refreshTrendingNow(): Promise<void> {
  try {
    const result = await api<{ message: string }>("/api/trending/refresh", state.token, { method: "POST" });
    state.trendingKey = "";
    toast(result.message);
    paint("keep");
  } catch (error) {
    toast(messageOf(error));
  }
}

async function toggleGuest(): Promise<void> {
  if (!state.bootstrap) return;
  const next = !state.bootstrap.guestSave;
  try {
    await api("/api/settings", state.token, { method: "PATCH", body: JSON.stringify({ allowGuestSave: next }) });
    state.bootstrap.guestSave = next;
    toast(next ? "访客现在可以收藏" : "已改回仅管理员收藏");
    paint("keep");
  } catch (error) {
    toast(messageOf(error));
  }
}

async function renameCategory(form: HTMLFormElement): Promise<void> {
  const id = form.dataset.id ?? "";
  const data = new FormData(form);
  try {
    await api(`/api/categories/${id}`, state.token, {
      method: "PATCH",
      body: JSON.stringify({ name: data.get("name"), blurb: data.get("blurb") }),
    });
    await loadBootstrap();
    toast("分类已更新");
    paint("keep");
  } catch (error) {
    toast(messageOf(error));
  }
}

async function saveRemote(form: HTMLFormElement): Promise<void> {
  const hit = state.saveHit;
  if (!hit) return;
  const data = new FormData(form);
  const categoryId = String(data.get("categoryId") ?? "");
  const category = state.bootstrap?.categories.find((item) => item.id === categoryId);
  if (category?.sensitive && !state.ageOk) {
    state.modal = { type: "age" };
    paint("keep");
    return;
  }
  try {
    await api("/api/gifs", state.token, {
      method: "POST",
      body: JSON.stringify({
        title: data.get("title"),
        tags: data.get("tags"),
        categoryId,
        provider: hit.provider,
        providerId: hit.providerId,
        gifUrl: hit.gifUrl,
        previewUrl: hit.previewUrl,
        posterUrl: hit.posterUrl,
        pageUrl: hit.pageUrl,
        width: hit.width,
        height: hit.height,
        rating: hit.rating,
      }),
    });
    state.modal = null;
    state.libraryKey = "";
    toast("已住进小镇");
    paint("keep");
  } catch (error) {
    toast(messageOf(error));
  }
}

async function saveRecat(form: HTMLFormElement): Promise<void> {
  const id = form.dataset.id ?? "";
  const categoryId = String(new FormData(form).get("categoryId") ?? "");
  const category = state.bootstrap?.categories.find((item) => item.id === categoryId);
  if (category?.sensitive && !state.ageOk) {
    state.modal = { type: "age" };
    paint("keep");
    return;
  }
  try {
    await api(`/api/gifs/${id}`, state.token, { method: "PATCH", body: JSON.stringify({ categoryId }) });
    state.modal = null;
    state.libraryKey = "";
    state.detailKey = "";
    toast("分类已改");
    paint("keep");
  } catch (error) {
    toast(messageOf(error));
  }
}

async function removeGif(id: string): Promise<void> {
  try {
    await api(`/api/gifs/${id}`, state.token, { method: "DELETE" });
    state.modal = null;
    state.libraryKey = "";
    toast("已请出小镇");
    if (state.route.name === "detail") go("/");
    else paint("keep");
  } catch (error) {
    toast(messageOf(error));
  }
}

const host: ConvertHost = {
  categories: () => state.bootstrap?.categories ?? [],
  canSave: () => Boolean(state.token) || Boolean(state.bootstrap?.guestSave),
  ageOk: () => state.ageOk,
  askAge: () => {
    state.modal = { type: "age" };
    paint("keep");
  },
  toast,
  token: () => state.token,
  limits: () => state.bootstrap?.limits ?? hostLimits(),
  onSaved: () => {
    state.libraryKey = "";
  },
};

function hostLimits() {
  return {
    videoBytes: 40 * 1024 * 1024,
    gifBytes: 8 * 1024 * 1024,
    posterBytes: 400 * 1024,
    maxDurationSec: 10,
    maxFps: 15,
    maxWidth: 480,
    maxFrames: 120,
    pageSize: 24,
  };
}

document.addEventListener("click", onClick);
document.addEventListener("submit", onSubmit);
document.addEventListener("input", onInput);
document.addEventListener("change", (event) => {
  const select = event.target;
  if (!(select instanceof HTMLSelectElement) || select.dataset.action !== "review-category") return;
  void recatSubmission(select.dataset.id ?? "", select.value);
});
window.addEventListener("popstate", () => {
  state.route = parseRoute(location.pathname);
  state.modal = null;
  paint("top");
});
window.addEventListener("keydown", (event) => {
  const target = event.target;
  const typing = target instanceof HTMLElement && target.closest("input, textarea, select");
  if (event.key === "Escape" && (state.modal || blockedCategory(state))) {
    state.armMature = false;
    state.saveHit = null;
    const locked = blockedCategory(state) || (state.route.name === "detail" && state.detail?.locked);
    state.modal = null;
    if (locked) go("/");
    else paint("keep");
  }
  if (event.key === "/" && !typing) {
    event.preventDefault();
    if (state.route.name !== "search") go("/search");
    document.querySelector<HTMLInputElement>("#web-q")?.focus();
  }
});

void boot();
