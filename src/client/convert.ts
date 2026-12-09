import { GIFEncoder, applyPalette, quantize } from "gifenc";
import { api, ApiError } from "./api";
import { esc, fileName } from "./html";
import { icon } from "./icons";
import { FALLBACK_LIMITS, type Category, type Limits } from "./model";

export type ConvertHost = {
  categories: () => Category[];
  canSave: () => boolean;
  ageOk: () => boolean;
  askAge: () => void;
  toast: (message: string) => void;
  token: () => string;
  limits: () => Limits;
  onSaved: () => void;
};

type Session = {
  file: File | null;
  url: string;
  duration: number;
  start: number;
  end: number;
  fps: number;
  width: number;
  running: boolean;
  progress: number;
  progressText: string;
  error: string;
  resultUrl: string;
  resultBlob: Blob | null;
  posterBlob: Blob | null;
  resultWidth: number;
  resultHeight: number;
  title: string;
  tags: string;
  categoryId: string;
};

const session: Session = {
  file: null,
  url: "",
  duration: 0,
  start: 0,
  end: 0,
  fps: 10,
  width: 320,
  running: false,
  progress: 0,
  progressText: "",
  error: "",
  resultUrl: "",
  resultBlob: null,
  posterBlob: null,
  resultWidth: 0,
  resultHeight: 0,
  title: "",
  tags: "",
  categoryId: "",
};

let job = 0;

function even(value: number): number {
  const rounded = Math.max(2, Math.round(value));
  return rounded % 2 === 0 ? rounded : rounded - 1;
}

function mb(bytes: number): string {
  if (bytes < 100 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${Math.round((bytes / (1024 * 1024)) * 10) / 10} MB`;
}

function estimate(limits: Limits): string {
  const span = Math.max(0, session.end - session.start);
  const frames = Math.min(limits.maxFrames, Math.max(2, Math.round(span * session.fps)));
  const clipped = span > limits.maxDurationSec;
  return `截取 ${Math.min(span, limits.maxDurationSec).toFixed(1)} 秒 · 约 ${frames} 帧 · 宽 ${session.width}px${clipped ? " · 最长 10 秒" : ""}`;
}

function render(host: ConvertHost): string {
  const limits = host.limits() ?? FALLBACK_LIMITS;
  const categories = host.categories();
  const selected = categories.some((category) => category.id === session.categoryId) ? session.categoryId : categories[0]?.id ?? "";
  const choices = categories
    .map((category) => {
      return `<label class="choice" data-slug="${esc(category.slug)}"><input type="radio" name="categoryId" value="${esc(category.id)}" ${category.id === selected ? "checked" : ""} /><span><strong>${esc(category.name)}</strong><small>${category.sensitive ? "仅限轻度，需满 18 岁" : esc(category.blurb)}</small></span></label>`;
    })
    .join("");
  const fileLine = session.file ? `<p class="file-line"><strong>${esc(session.file.name)}</strong> · ${mb(session.file.size)}</p>` : "";
  const controls = session.file
    ? `<video class="source-video" src="${esc(session.url)}" controls playsinline></video>
      ${fileLine}
      <label class="field">开始 <span data-readout="start">${session.start.toFixed(1)}s</span>
        <input type="range" name="start" min="0" max="${Math.max(session.duration, 0.1)}" step="0.1" value="${session.start}" />
      </label>
      <label class="field">结束 <span data-readout="end">${session.end.toFixed(1)}s</span>
        <input type="range" name="end" min="0" max="${Math.max(session.duration, 0.1)}" step="0.1" value="${session.end}" />
      </label>
      <div class="split">
        <label class="field">帧率
          <select name="fps">${[8, 10, 12, 15].map((fps) => `<option value="${fps}" ${fps === session.fps ? "selected" : ""}>${fps} fps</option>`).join("")}</select>
        </label>
        <label class="field">宽度
          <select name="width">${[240, 320, 400, 480].map((width) => `<option value="${width}" ${width === session.width ? "selected" : ""}>${width}px</option>`).join("")}</select>
        </label>
      </div>
      <p class="fine" id="estimate">${estimate(limits)}</p>
      <div class="row-actions">
        <button type="button" class="btn" data-action="convert-run" ${session.running ? "disabled" : ""}>开始转换</button>
        ${session.running ? `<button type="button" class="btn ghost" data-action="convert-cancel">停止</button>` : `<button type="button" class="btn ghost" data-action="convert-clear">换一个</button>`}
      </div>`
    : `<button type="button" class="dropzone" data-action="convert-pick">
        ${icon("film")}
        <strong>把视频拖到这里</strong>
        <span>mp4 / webm / mov · 最大 ${mb(limits.videoBytes)}</span>
        <span>只在这台浏览器里转换</span>
      </button>
      <input id="video-file" class="sr-input" type="file" accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov" />`;

  const result = session.resultUrl
    ? `<img class="result-gif" src="${esc(session.resultUrl)}" alt="转换结果" />
      <div class="result-tools">
        <p class="fine">${session.resultWidth} × ${session.resultHeight} · ${session.resultBlob ? mb(session.resultBlob.size) : ""}</p>
        <button type="button" class="btn" data-action="convert-download">下载 GIF</button>
        <form data-action="convert-save">
          <label class="field">标题<input name="title" maxlength="80" value="${esc(session.title)}" /></label>
          <label class="sr">不要填写<input name="company" tabindex="-1" autocomplete="off" /></label>
          <label class="field">标签<input name="tags" maxlength="100" value="${esc(session.tags)}" placeholder="用逗号分开" /></label>
          <label class="field">昵称<input name="authorName" maxlength="24" placeholder="投稿时用，不填就是匿名镇民" /></label>
          <div class="choices">${choices}</div>
          <p class="fine">投稿会先审核。禁止露骨色情和未成年人内容。保存到收藏库仍然要管理口令。</p>
          ${host.canSave() ? "" : `<p class="warn">直接保存需要管理口令。<a href="/admin" data-link>去解锁</a></p>`}
          <div class="row-actions">
            <button class="btn ghost" type="button" data-action="convert-submit">投稿审核</button>
            <button class="btn" type="submit" ${host.canSave() ? "" : "disabled"}>保存到小镇</button>
          </div>
        </form>
      </div>`
    : `<div class="stage-empty">${session.running ? esc(session.progressText || "正在准备胶片…") : "循环会停在这格胶片里"}</div>`;

  return `<header class="mast">
      <div>
        <p class="kicker">视频转 GIF</p>
        <h1>把一段画面收成循环</h1>
        <p class="lede">截取、帧率和宽度都在浏览器里完成。服务器只接收已经压好、不超过 8 MB 的 GIF。</p>
      </div>
    </header>
    ${session.error ? `<p class="warn">${esc(session.error)}</p>` : ""}
    <div class="convert-layout">
      <section class="panel convert-controls">${controls}<div class="progress" ${session.running ? "" : "hidden"}><span class="p-${Math.round(session.progress / 5) * 5}"></span></div></section>
      <section class="stage">${result}</section>
    </div>`;
}

function seek(video: HTMLVideoElement, time: number): Promise<void> {
  if (Math.abs(video.currentTime - time) < 0.03) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => finish(new Error("跳到这一帧超时了")), 5000);
    const onSeeked = () => finish(null);
    const onError = () => finish(new Error("这段视频解码失败"));
    function finish(error: Error | null) {
      window.clearTimeout(timer);
      video.removeEventListener("seeked", onSeeked);
      video.removeEventListener("error", onError);
      if (error) reject(error);
      else resolve();
    }
    video.addEventListener("seeked", onSeeked);
    video.addEventListener("error", onError);
    video.currentTime = Math.max(0, time);
  });
}

async function waitMeta(video: HTMLVideoElement): Promise<void> {
  if (video.videoWidth > 0) return;
  await new Promise<void>((resolve, reject) => {
    const ok = () => {
      cleanup();
      resolve();
    };
    const bad = () => {
      cleanup();
      reject(new Error("浏览器解不了这个视频，请换 H.264 的 mp4 或 webm"));
    };
    const cleanup = () => {
      video.removeEventListener("loadedmetadata", ok);
      video.removeEventListener("error", bad);
    };
    video.addEventListener("loadedmetadata", ok);
    video.addEventListener("error", bad);
  });
}

function clearResult(): void {
  if (session.resultUrl) URL.revokeObjectURL(session.resultUrl);
  session.resultUrl = "";
  session.resultBlob = null;
  session.posterBlob = null;
}

export function mountConvert(root: HTMLElement, host: ConvertHost): void {
  root.innerHTML = render(host);
  const limits = host.limits() ?? FALLBACK_LIMITS;
  const video = root.querySelector<HTMLVideoElement>("video");
  if (video && session.url) {
    video.src = session.url;
    void waitMeta(video)
      .then(() => {
        session.duration = Number.isFinite(video.duration) ? video.duration : 0;
        if (!session.end) session.end = Math.min(session.duration, 3);
        const start = root.querySelector<HTMLInputElement>('input[name="start"]');
        const end = root.querySelector<HTMLInputElement>('input[name="end"]');
        if (start && end && session.duration) {
          start.max = String(session.duration);
          end.max = String(session.duration);
          end.value = String(session.end);
        }
        const estimateNode = root.querySelector("#estimate");
        if (estimateNode) estimateNode.textContent = estimate(limits);
      })
      .catch((error: unknown) => {
        session.error = error instanceof Error ? error.message : "视频读不出来";
        root.innerHTML = render(host);
        bind(root, host);
      });
  }
  bind(root, host);
}

function syncDuration(root: HTMLElement, host: ConvertHost): void {
  const video = root.querySelector<HTMLVideoElement>("video");
  if (!video) return;
  const apply = () => {
    if (!Number.isFinite(video.duration) || video.duration <= 0) return;
    session.duration = video.duration;
    if (session.end <= 0 || session.end > video.duration) session.end = Math.min(video.duration, host.limits().maxDurationSec, 3);
    const start = root.querySelector<HTMLInputElement>('input[name="start"]');
    const end = root.querySelector<HTMLInputElement>('input[name="end"]');
    if (start && end) {
      start.max = String(video.duration);
      end.max = String(video.duration);
      start.value = String(session.start);
      end.value = String(session.end);
    }
    const startRead = root.querySelector('[data-readout="start"]');
    const endRead = root.querySelector('[data-readout="end"]');
    if (startRead) startRead.textContent = `${session.start.toFixed(1)}s`;
    if (endRead) endRead.textContent = `${session.end.toFixed(1)}s`;
    const estimateNode = root.querySelector("#estimate");
    if (estimateNode) estimateNode.textContent = estimate(host.limits());
  };
  if (video.readyState >= 1) apply();
  else video.addEventListener("loadedmetadata", apply, { once: true });
}

function bind(root: HTMLElement, host: ConvertHost): void {
  const limits = host.limits() ?? FALLBACK_LIMITS;
  const input = root.querySelector<HTMLInputElement>("#video-file");
  const drop = root.querySelector<HTMLElement>(".dropzone");
  input?.addEventListener("change", () => {
    const file = input.files?.[0];
    if (file) void takeFile(root, host, file);
  });
  drop?.addEventListener("dragover", (event) => {
    event.preventDefault();
    drop.classList.add("is-drag");
  });
  drop?.addEventListener("dragleave", () => drop.classList.remove("is-drag"));
  drop?.addEventListener("drop", (event: DragEvent) => {
    event.preventDefault();
    drop.classList.remove("is-drag");
    const file = event.dataTransfer?.files?.[0];
    if (file) void takeFile(root, host, file);
  });

  root.querySelectorAll<HTMLInputElement>('input[type="range"], select').forEach((control) => {
    control.addEventListener("input", () => {
      if (control.name === "start") session.start = Number(control.value);
      if (control.name === "end") session.end = Number(control.value);
      if (control.name === "fps") session.fps = Number(control.value);
      if (control.name === "width") session.width = Number(control.value);
      if (session.start > session.end) {
        const swap = session.start;
        session.start = session.end;
        session.end = swap;
      }
      const readout = root.querySelector(`[data-readout="${control.name}"]`);
      if (readout && (control.name === "start" || control.name === "end")) readout.textContent = `${Number(control.value).toFixed(1)}s`;
      const estimateNode = root.querySelector("#estimate");
      if (estimateNode) estimateNode.textContent = estimate(limits);
    });
  });

  syncDuration(root, host);
  root.querySelector('[data-action="convert-run"]')?.addEventListener("click", () => void run(root, host));
  root.querySelector('[data-action="convert-cancel"]')?.addEventListener("click", () => {
    job += 1;
    session.running = false;
    session.progressText = "已停止";
    root.innerHTML = render(host);
    bind(root, host);
  });
  root.querySelector('[data-action="convert-clear"]')?.addEventListener("click", () => {
    job += 1;
    if (session.url) URL.revokeObjectURL(session.url);
    clearResult();
    session.file = null;
    session.url = "";
    session.duration = 0;
    session.error = "";
    root.innerHTML = render(host);
    bind(root, host);
  });
  root.querySelector('[data-action="convert-submit"]')?.addEventListener("click", () => {
    const form = root.querySelector("form");
    if (form) void submitConverted(form, host);
  });
  root.querySelector('[data-action="convert-download"]')?.addEventListener("click", () => {
    if (!session.resultUrl) return;
    const anchor = document.createElement("a");
    anchor.href = session.resultUrl;
    anchor.download = fileName(session.title || "gif-town");
    anchor.click();
  });
  root.querySelector("form")?.addEventListener("submit", (event) => {
    event.preventDefault();
    void save(root, host, event.currentTarget as HTMLFormElement);
  });
}

async function takeFile(root: HTMLElement, host: ConvertHost, file: File): Promise<void> {
  const limits = host.limits() ?? FALLBACK_LIMITS;
  const extensionOk = /\.(mp4|webm|mov)$/i.test(file.name);
  const typeOk = file.type === "" || ["video/mp4", "video/webm", "video/quicktime"].includes(file.type);
  if (!extensionOk && !typeOk) {
    session.error = "只接收 mp4、webm 或 mov。";
    root.innerHTML = render(host);
    bind(root, host);
    return;
  }
  if (file.size > limits.videoBytes) {
    session.error = `视频超过 ${mb(limits.videoBytes)}。`;
    root.innerHTML = render(host);
    bind(root, host);
    return;
  }
  if (session.url) URL.revokeObjectURL(session.url);
  clearResult();
  session.file = file;
  session.url = URL.createObjectURL(file);
  session.duration = 0;
  session.start = 0;
  session.end = 0;
  session.error = "";
  session.title = file.name.replace(/\.[^.]+$/, "").slice(0, 80);
  session.running = false;
  session.progress = 0;
  root.innerHTML = render(host);
  bind(root, host);
}

async function run(root: HTMLElement, host: ConvertHost): Promise<void> {
  const limits = host.limits() ?? FALLBACK_LIMITS;
  const video = root.querySelector<HTMLVideoElement>("video");
  if (!video || !session.file) return;
  const mine = ++job;
  session.running = true;
  session.error = "";
  session.progress = 0;
  clearResult();
  root.innerHTML = render(host);
  bind(root, host);
  const liveVideo = root.querySelector<HTMLVideoElement>("video");
  if (!liveVideo) return;
  try {
    await waitMeta(liveVideo);
    if (!Number.isFinite(liveVideo.duration) || liveVideo.videoWidth < 2) throw new Error("这段视频读不出时长或尺寸");
    let start = Math.max(0, Math.min(session.start, liveVideo.duration));
    let end = Math.max(start, Math.min(session.end || liveVideo.duration, liveVideo.duration));
    if (end - start > limits.maxDurationSec) end = start + limits.maxDurationSec;
    if (end - start < 0.2) throw new Error("至少截 0.2 秒");
    session.start = start;
    session.end = end;
    const fps = Math.min(limits.maxFps, Math.max(5, session.fps));
    let width = even(Math.min(session.width, limits.maxWidth, liveVideo.videoWidth));
    let height = even(width * (liveVideo.videoHeight / liveVideo.videoWidth));
    if (height > limits.maxWidth) {
      height = limits.maxWidth;
      width = even(height * (liveVideo.videoWidth / liveVideo.videoHeight));
    }
    const span = end - start;
    const total = Math.min(limits.maxFrames, Math.max(2, Math.round(span * fps)));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) throw new Error("画布不可用");
    const encoder = GIFEncoder();
    const delay = Math.max(20, Math.round(1000 / fps));
    let poster: Blob | null = null;
    for (let index = 0; index < total; index += 1) {
      if (mine !== job) return;
      const time = Math.min(end - 0.001, start + (span * index) / total);
      await seek(liveVideo, time);
      if (mine !== job) return;
      context.fillStyle = "#000";
      context.fillRect(0, 0, width, height);
      context.drawImage(liveVideo, 0, 0, width, height);
      const rgba = new Uint8Array(context.getImageData(0, 0, width, height).data);
      const palette = quantize(rgba, 256);
      const indexed = applyPalette(rgba, palette);
      encoder.writeFrame(indexed, width, height, { palette, delay, repeat: 0 });
      if (index === 0) {
        poster = await new Promise((resolve) => canvas.toBlob((blob) => resolve(blob), "image/jpeg", 0.82));
      }
      session.progress = Math.round(((index + 1) / total) * 100);
      session.progressText = `正在画第 ${index + 1} / ${total} 帧`;
      const bar = root.querySelector<HTMLElement>(".progress span");
      const empty = root.querySelector(".stage-empty");
      if (bar) bar.className = `p-${Math.round(session.progress / 5) * 5}`;
      if (empty) empty.textContent = session.progressText;
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    if (mine !== job) return;
    encoder.finish();
    const bytes = encoder.bytes();
    if (bytes.byteLength > limits.gifBytes) {
      throw new Error(`生成的 GIF 有 ${mb(bytes.byteLength)}，超过 8 MB。请缩短时长或把宽度调小。`);
    }
    const gif = new Blob([Uint8Array.from(bytes)], { type: "image/gif" });
    session.resultBlob = gif;
    session.posterBlob = poster;
    session.resultUrl = URL.createObjectURL(gif);
    session.resultWidth = width;
    session.resultHeight = height;
    session.running = false;
    session.progressText = "";
    root.innerHTML = render(host);
    bind(root, host);
  } catch (error) {
    if (mine !== job) return;
    session.running = false;
    session.error = error instanceof Error ? error.message : "转换失败";
    root.innerHTML = render(host);
    bind(root, host);
  }
}

async function submitConverted(form: HTMLFormElement, host: ConvertHost): Promise<void> {
  if (!session.resultBlob) return;
  const data = new FormData(form);
  const categoryId = String(data.get("categoryId") ?? "");
  session.categoryId = categoryId;
  session.title = String(data.get("title") ?? session.title);
  session.tags = String(data.get("tags") ?? "");
  const body = new FormData();
  body.set("title", session.title);
  body.set("tags", session.tags);
  body.set("authorName", String(data.get("authorName") ?? ""));
  body.set("categoryId", categoryId);
  body.set("company", String(data.get("company") ?? ""));
  body.set("width", String(session.resultWidth));
  body.set("height", String(session.resultHeight));
  body.set("file", session.resultBlob, "loop.gif");
  if (session.posterBlob) body.set("poster", session.posterBlob, "poster.jpg");
  try {
    await api("/api/submissions", "", { method: "POST", body });
    host.toast("已送去审核，通过后才会公开");
  } catch (error) {
    host.toast(error instanceof ApiError ? error.message : "投稿没有送出");
  }
}

async function save(root: HTMLElement, host: ConvertHost, form: HTMLFormElement): Promise<void> {
  if (!session.resultBlob) return;
  if (!host.canSave()) {
    host.toast("保存需要管理口令");
    return;
  }
  const data = new FormData(form);
  const categoryId = String(data.get("categoryId") ?? "");
  const category = host.categories().find((item) => item.id === categoryId);
  session.categoryId = categoryId;
  session.title = String(data.get("title") ?? session.title);
  session.tags = String(data.get("tags") ?? "");
  if (category?.sensitive && !host.ageOk()) {
    host.askAge();
    return;
  }
  const body = new FormData();
  body.set("title", session.title);
  body.set("tags", session.tags);
  body.set("categoryId", categoryId);
  body.set("width", String(session.resultWidth));
  body.set("height", String(session.resultHeight));
  body.set("file", session.resultBlob, "loop.gif");
  if (session.posterBlob) body.set("poster", session.posterBlob, "poster.jpg");
  try {
    await api("/api/gifs", host.token(), { method: "POST", body });
    host.toast("已住进小镇");
    host.onSaved();
  } catch (error) {
    host.toast(error instanceof ApiError ? error.message : "没有保存成功");
  }
  root.innerHTML = render(host);
  bind(root, host);
}
