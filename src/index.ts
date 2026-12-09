import { adminStatus } from "./auth";
import {
  deleteGif,
  getCategory,
  getGif,
  guestSaveEnabled,
  insertGif,
  isMissingTable,
  isUniqueViolation,
  listCategories,
  listGifs,
  moveGif,
  renameCategory,
  setGuestSave,
} from "./db";
import { HttpError, json } from "./http";
import { LIMITS } from "./limits";
import { contentTypeFor, sniffImage } from "./media";
import { providerStatus } from "./policy";
import { presentCategory, presentGif } from "./present";
import { runSearch, SearchError } from "./search";
import { isDay, readPublicTrending, refreshTrending } from "./trending";
import {
  assertPublicGifUrl,
  clientIp,
  hashIp,
  honeypotTripped,
  pendingFull,
  rateLimited,
  submissionBlobKey,
  submissionPosterKey,
} from "./submissions";
import {
  countPendingSubmissions,
  countRecentSubmissions,
  getSubmission,
  insertSubmission,
  listPendingSubmissions,
  markSubmission,
  setSubmissionCategory,
} from "./db";
import {
  cleanBlurb,
  cleanDimension,
  cleanHttpUrl,
  cleanId,
  cleanName,
  cleanProviderId,
  cleanStoredRating,
  cleanTags,
  cleanText,
  cleanTitle,
} from "./validate";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function gifBlobKey(id: string): string {
  return `gif:${id}`;
}

function posterBlobKey(id: string): string {
  return `poster:${id}`;
}

async function readJson(request: Request): Promise<unknown> {
  const declared = Number(request.headers.get("content-length") || 0);
  if (declared > 1_000_000) throw new HttpError(413, "内容太大");
  const text = await request.text();
  if (text.length > 1_000_000) throw new HttpError(413, "内容太大");
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    throw new HttpError(400, "JSON 无法解析");
  }
}

function objectBody(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new HttpError(400, "需要一个 JSON 对象");
  return value as Record<string, unknown>;
}

async function requireAdmin(env: Env, request: Request): Promise<Response | null> {
  const status = await adminStatus(env.ADMIN_TOKEN, request);
  if (status === "ok") return null;
  if (status === "unset") return json({ error: "unconfigured", message: "还没有配置 ADMIN_TOKEN。" }, 503);
  return json({ error: "unauthorized", message: "管理口令不对。" }, 401);
}

async function requireSave(env: Env, request: Request): Promise<Response | null> {
  const status = await adminStatus(env.ADMIN_TOKEN, request);
  if (status === "ok") return null;
  if (await guestSaveEnabled(env.DB)) return null;
  if (status === "unset") {
    return json({ error: "unconfigured", message: "还不能收藏：没有管理口令，也没有打开访客收藏。" }, 503);
  }
  return json({ error: "unauthorized", message: "收藏需要管理口令。" }, 401);
}

function matureFlag(url: URL): boolean {
  return url.searchParams.get("mature") === "1";
}

async function saveRemote(env: Env, request: Request): Promise<Response> {
  const body = objectBody(await readJson(request));
  const provider = body.provider === "giphy" || body.provider === "klipy" ? body.provider : "";
  if (!provider) throw new HttpError(400, "搜索来源需要是 GIPHY 或 KLIPY");
  const category = await getCategory(env.DB, cleanId(String(body.categoryId ?? ""), "分类"));
  if (!category) throw new HttpError(400, "没有这个分类");
  const gifUrl = cleanHttpUrl(body.gifUrl);
  if (!gifUrl) throw new HttpError(400, "缺少动图地址");
  const id = crypto.randomUUID();
  try {
    await insertGif(env.DB, {
      id,
      title: cleanTitle(body.title),
      tags: cleanTags(body.tags),
      categoryId: category.id,
      source: "remote",
      provider,
      providerId: cleanProviderId(body.providerId),
      remoteUrl: gifUrl,
      previewUrl: cleanHttpUrl(body.previewUrl) || gifUrl,
      posterUrl: cleanHttpUrl(body.posterUrl),
      pageUrl: cleanHttpUrl(body.pageUrl),
      width: cleanDimension(body.width),
      height: cleanDimension(body.height),
      bytes: 0,
      rating: cleanStoredRating(body.rating),
      createdAt: new Date().toISOString(),
    });
  } catch (error) {
    if (isUniqueViolation(error)) return json({ error: "duplicate", message: "这张已经在镇上了。" }, 409);
    throw error;
  }
  const row = await getGif(env.DB, id);
  return json({ gif: row ? presentGif(row, false) : null }, 201);
}

async function saveUpload(env: Env, request: Request): Promise<Response> {
  const declared = Number(request.headers.get("content-length") || 0);
  if (declared > LIMITS.gifBytes + LIMITS.posterBytes + 100_000) throw new HttpError(413, "上传超过大小限制");
  const form = await request.formData();
  const category = await getCategory(env.DB, cleanId(String(form.get("categoryId") ?? ""), "分类"));
  if (!category) throw new HttpError(400, "没有这个分类");
  const file = form.get("file");
  if (!(file instanceof File)) throw new HttpError(400, "缺少 GIF 文件");
  if (file.size > LIMITS.gifBytes) throw new HttpError(413, "GIF 超过 8 MB");
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.byteLength > LIMITS.gifBytes) throw new HttpError(413, "GIF 超过 8 MB");
  if (sniffImage(bytes) !== "gif") throw new HttpError(400, "请上传 GIF 文件");

  let poster: Uint8Array | null = null;
  const posterFile = form.get("poster");
  if (posterFile instanceof File && posterFile.size > 0) {
    if (posterFile.size > LIMITS.posterBytes) throw new HttpError(413, "预览图超过 400 KB");
    poster = new Uint8Array(await posterFile.arrayBuffer());
    if (poster.byteLength > LIMITS.posterBytes) throw new HttpError(413, "预览图超过 400 KB");
    if (!sniffImage(poster)) throw new HttpError(400, "预览图需要是 GIF、JPEG 或 PNG");
  }

  const id = crypto.randomUUID();
  await env.GIF_BLOBS.put(gifBlobKey(id), bytes);
  if (poster) await env.GIF_BLOBS.put(posterBlobKey(id), poster);
  try {
    await insertGif(env.DB, {
      id,
      title: cleanTitle(form.get("title")),
      tags: cleanTags(form.get("tags")),
      categoryId: category.id,
      source: "upload",
      provider: "upload",
      providerId: null,
      remoteUrl: null,
      previewUrl: `/api/gifs/${id}/media`,
      posterUrl: poster ? `/api/gifs/${id}/poster` : null,
      pageUrl: null,
      width: cleanDimension(form.get("width")),
      height: cleanDimension(form.get("height")),
      bytes: bytes.byteLength,
      rating: cleanStoredRating(form.get("rating")),
      createdAt: new Date().toISOString(),
    });
  } catch (error) {
    await env.GIF_BLOBS.delete(gifBlobKey(id));
    await env.GIF_BLOBS.delete(posterBlobKey(id));
    throw error;
  }
  const row = await getGif(env.DB, id);
  return json({ gif: row ? presentGif(row, false) : { id } }, 201);
}

async function readBlob(env: Env, key: string): Promise<Response> {
  const body = await env.GIF_BLOBS.get(key, "arrayBuffer");
  if (!body) return json({ error: "missing", message: "文件不在了。" }, 404);
  const kind = sniffImage(new Uint8Array(body)) ?? "gif";
  return new Response(body, {
    headers: {
      "content-type": contentTypeFor(kind),
      "cache-control": "public, max-age=31536000, immutable",
      "x-content-type-options": "nosniff",
    },
  });
}

async function handleApi(request: Request, env: Env, ctx: ExecutionContext, url: URL): Promise<Response> {
  const path = url.pathname;
  const method = request.method;

  if (method === "GET" && path === "/api/health") return json({ ok: true });

  if (method === "GET" && path === "/api/bootstrap") {
    const [categories, guestSave] = await Promise.all([listCategories(env.DB), guestSaveEnabled(env.DB)]);
    return json({
      categories: categories.map(presentCategory),
      guestSave,
      adminConfigured: Boolean((env.ADMIN_TOKEN ?? "").trim()),
      providers: providerStatus(env.GIPHY_API_KEY ?? "", env.KLIPY_API_KEY ?? ""),
      limits: LIMITS,
      policy: {
        defaultRating: "pg-13",
        matureRating: "r",
        note: "搜索默认停在 PG-13。确认满 18 岁之后，可以另外把上限放到 R，不会关掉平台分级。",
      },
    });
  }

  if (method === "POST" && path === "/api/admin/session") {
    const denied = await requireAdmin(env, request);
    if (denied) return denied;
    return json({ ok: true });
  }

  if (method === "PATCH" && path === "/api/settings") {
    const denied = await requireAdmin(env, request);
    if (denied) return denied;
    const body = objectBody(await readJson(request));
    if (typeof body.allowGuestSave !== "boolean") throw new HttpError(400, "allowGuestSave 需要是布尔值");
    await setGuestSave(env.DB, body.allowGuestSave);
    return json({ guestSave: body.allowGuestSave });
  }

  const categoryPatch = path.match(/^\/api\/categories\/([a-z0-9_-]{1,40})$/);
  if (categoryPatch && method === "PATCH") {
    const denied = await requireAdmin(env, request);
    if (denied) return denied;
    const body = objectBody(await readJson(request));
    const updated = await renameCategory(env.DB, categoryPatch[1], cleanName(body.name), cleanBlurb(body.blurb));
    if (!updated) return json({ error: "missing", message: "没有这个分类。" }, 404);
    const row = await getCategory(env.DB, categoryPatch[1]);
    return json({ category: row ? presentCategory(row) : null });
  }

  if (path === "/api/submissions" || path.startsWith("/api/submissions/")) {
    return submissionResponse(request, env, method, path);
  }

  if (method === "GET" && path === "/api/search") {
    return searchResponse(request, env, ctx, url);
  }

  if (method === "GET" && path === "/api/trending") {
    const requested = url.searchParams.get("day");
    if (requested && !isDay(requested)) throw new HttpError(400, "日期格式要用 YYYY-MM-DD。");
    return json(await readPublicTrending(env.DB, requested));
  }

  if (method === "POST" && path === "/api/trending/refresh") {
    const denied = await requireAdmin(env, request);
    if (denied) return denied;
    try {
      const result = await refreshTrending(env.DB, env.GIPHY_API_KEY);
      return json(result, result.configured ? 200 : 200);
    } catch (error) {
      if (error instanceof SearchError) {
        console.error(JSON.stringify({ message: "trending_failed", code: error.code }));
        const message = error.code === "rate" ? "免费额度这次用完了，今日热门稍后再刷。" : "热门图库这次没有回应。";
        return json({ error: error.code, message, configured: true, saved: false }, 502);
      }
      throw error;
    }
  }

  if (method === "GET" && path === "/api/gifs") {
    const search = cleanText(url.searchParams.get("q") ?? "", 40);
    const offset = Number(url.searchParams.get("offset") ?? 0);
    const safeOffset = Number.isFinite(offset) && offset >= 0 && offset <= 5000 ? Math.floor(offset) : 0;
    const categorySlug = url.searchParams.get("category") ?? "";
    if (categorySlug && !/^[a-z0-9-]{1,40}$/.test(categorySlug)) throw new HttpError(400, "分类不对");
    const mature = matureFlag(url);
    const page = await listGifs(env.DB, {
      categorySlug,
      search,
      mature,
      offset: safeOffset,
      limit: LIMITS.pageSize,
    });
    const next = safeOffset + page.gifs.length < page.total ? safeOffset + page.gifs.length : null;
    return json({
      gifs: page.gifs.map((row) => presentGif(row, false)),
      total: page.total,
      nextOffset: next,
    });
  }

  const media = path.match(/^\/api\/gifs\/([0-9a-f-]{36})\/(media|poster)$/);
  if (media && method === "GET") {
    if (!UUID.test(media[1])) return json({ error: "missing", message: "没有这张动图。" }, 404);
    const row = await getGif(env.DB, media[1]);
    if (!row || row.source !== "upload") return json({ error: "missing", message: "没有这张动图。" }, 404);
    if (row.sensitive === 1 && !matureFlag(url)) {
      return json({ error: "locked", message: "这一类默认不公开预览。" }, 403);
    }
    return readBlob(env, media[2] === "poster" ? posterBlobKey(media[1]) : gifBlobKey(media[1]));
  }

  const one = path.match(/^\/api\/gifs\/([0-9a-f-]{36})$/);
  if (one && UUID.test(one[1])) {
    if (method === "GET") {
      const row = await getGif(env.DB, one[1]);
      if (!row) return json({ error: "missing", message: "没有这张动图。" }, 404);
      return json({ gif: presentGif(row, row.sensitive === 1 && !matureFlag(url)) });
    }
    if (method === "PATCH") {
      const denied = await requireAdmin(env, request);
      if (denied) return denied;
      const body = objectBody(await readJson(request));
      const category = await getCategory(env.DB, cleanId(String(body.categoryId ?? ""), "分类"));
      if (!category) throw new HttpError(400, "没有这个分类");
      const moved = await moveGif(env.DB, one[1], category.id);
      if (!moved) return json({ error: "missing", message: "没有这张动图。" }, 404);
      const row = await getGif(env.DB, one[1]);
      return json({ gif: row ? presentGif(row, false) : null });
    }
    if (method === "DELETE") {
      const denied = await requireAdmin(env, request);
      if (denied) return denied;
      const row = await getGif(env.DB, one[1]);
      if (!row) return json({ error: "missing", message: "没有这张动图。" }, 404);
      await deleteGif(env.DB, one[1]);
      if (row.source === "upload") {
        ctx.waitUntil(Promise.all([env.GIF_BLOBS.delete(gifBlobKey(one[1])), env.GIF_BLOBS.delete(posterBlobKey(one[1]))]));
      }
      return json({ ok: true });
    }
  }

  if (method === "POST" && path === "/api/gifs") {
    const denied = await requireSave(env, request);
    if (denied) return denied;
    const type = request.headers.get("content-type") ?? "";
    if (type.includes("multipart/form-data")) return saveUpload(env, request);
    return saveRemote(env, request);
  }

  return json({ error: "not_found", message: "没有这个接口。" }, 404);
}

function presentSubmission(row: Awaited<ReturnType<typeof getSubmission>>) {
  if (!row) return null;
  return {
    id: row.id,
    title: row.title,
    tags: row.tags,
    categoryId: row.category_id,
    categorySlug: row.slug,
    categoryName: row.category_name,
    sensitive: row.sensitive === 1,
    authorName: row.author_name,
    source: row.source,
    remoteUrl: row.source === "remote" ? row.remote_url || "" : "",
    width: row.width ?? 0,
    height: row.height ?? 0,
    bytes: row.bytes ?? 0,
    status: row.status,
    createdAt: row.created_at,
  };
}

async function submissionResponse(request: Request, env: Env, method: string, path: string): Promise<Response> {
  if (method === "GET" && path === "/api/submissions") {
    const denied = await requireAdmin(env, request);
    if (denied) return denied;
    const rows = await listPendingSubmissions(env.DB);
    return json({
      submissions: rows.map((row) => presentSubmission(row)),
      pendingCount: rows.length,
      pendingLimit: LIMITS.pendingSubmissions,
    });
  }

  const media = path.match(/^\/api\/submissions\/([0-9a-f-]{36})\/media$/);
  if (media && method === "GET") {
    const denied = await requireAdmin(env, request);
    if (denied) return denied;
    const row = await getSubmission(env.DB, media[1]);
    if (!row || row.source !== "upload" || row.status !== "pending") return json({ error: "missing", message: "没有这件待审稿。" }, 404);
    return readBlob(env, submissionBlobKey(row.id));
  }

  const one = path.match(/^\/api\/submissions\/([0-9a-f-]{36})$/);
  if (one && method === "PATCH") {
    const denied = await requireAdmin(env, request);
    if (denied) return denied;
    const body = objectBody(await readJson(request));
    const category = await getCategory(env.DB, cleanId(String(body.categoryId ?? ""), "分类"));
    if (!category) throw new HttpError(400, "没有这个分类");
    const updated = await setSubmissionCategory(env.DB, one[1], category.id);
    if (!updated) return json({ error: "missing", message: "没有这件待审稿。" }, 404);
    const row = await getSubmission(env.DB, one[1]);
    return json({ submission: presentSubmission(row) });
  }
  const approve = path.match(/^\/api\/submissions\/([0-9a-f-]{36})\/approve$/);
  if (approve && method === "POST") {
    const denied = await requireAdmin(env, request);
    if (denied) return denied;
    return approveSubmission(env, approve[1]);
  }
  const reject = path.match(/^\/api\/submissions\/([0-9a-f-]{36})\/reject$/);
  if (reject && method === "POST") {
    const denied = await requireAdmin(env, request);
    if (denied) return denied;
    return rejectSubmission(env, reject[1]);
  }

  if (method === "POST" && path === "/api/submissions") return acceptSubmission(request, env);
  return json({ error: "not_found", message: "没有这个接口。" }, 404);
}

async function acceptSubmission(request: Request, env: Env): Promise<Response> {
  const type = request.headers.get("content-type") ?? "";
  let title: unknown = "";
  let tags: unknown = "";
  let categoryId = "";
  let author: unknown = "";
  let honeypot: unknown = "";
  let remoteUrl = "";
  let width = 0;
  let height = 0;
  let file: File | null = null;
  let poster: File | null = null;
  if (type.includes("multipart/form-data")) {
    const declared = Number(request.headers.get("content-length") || 0);
    if (declared > LIMITS.gifBytes + LIMITS.posterBytes + 100_000) throw new HttpError(413, "上传超过大小限制");
    const form = await request.formData();
    honeypot = form.get("company");
    title = form.get("title");
    tags = form.get("tags");
    categoryId = String(form.get("categoryId") ?? "");
    author = form.get("authorName");
    remoteUrl = String(form.get("remoteUrl") ?? "");
    width = cleanDimension(form.get("width"));
    height = cleanDimension(form.get("height"));
    const uploaded = form.get("file");
    if (uploaded instanceof File && uploaded.size > 0) file = uploaded;
    const posterFile = form.get("poster");
    if (posterFile instanceof File && posterFile.size > 0) poster = posterFile;
  } else {
    const body = objectBody(await readJson(request));
    honeypot = body.company;
    title = body.title;
    tags = body.tags;
    categoryId = String(body.categoryId ?? "");
    author = body.authorName;
    remoteUrl = typeof body.remoteUrl === "string" ? body.remoteUrl : "";
    width = cleanDimension(body.width);
    height = cleanDimension(body.height);
  }
  if (honeypotTripped(honeypot)) return json({ ok: true, accepted: false }, 200);

  const ipHash = await hashIp(clientIp(request));
  const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  if (rateLimited(await countRecentSubmissions(env.DB, ipHash, since))) {
    return json({ error: "rate", message: "这个小时的投稿已经够多了，过会儿再来。" }, 429);
  }
  if (pendingFull(await countPendingSubmissions(env.DB))) {
    return json({ error: "full", message: "待审核的稿子满了，等管理员看完再投。" }, 429);
  }
  const category = await getCategory(env.DB, cleanId(categoryId, "分类"));
  if (!category) throw new HttpError(400, "没有这个分类");
  const authorName = cleanText(author, 24) || "匿名镇民";
  const id = crypto.randomUUID();
  const createdAt = new Date().toISOString();

  if (file) {
    if (file.size > LIMITS.gifBytes) throw new HttpError(413, "GIF 超过 8 MB");
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (bytes.byteLength > LIMITS.gifBytes) throw new HttpError(413, "GIF 超过 8 MB");
    if (sniffImage(bytes) !== "gif") throw new HttpError(400, "请上传 GIF 文件");
    let posterBytes: Uint8Array | null = null;
    if (poster) {
      if (poster.size > LIMITS.posterBytes) throw new HttpError(413, "预览图超过 400 KB");
      posterBytes = new Uint8Array(await poster.arrayBuffer());
      if (!sniffImage(posterBytes)) throw new HttpError(400, "预览图需要是 GIF、JPEG 或 PNG");
    }
    await env.GIF_BLOBS.put(submissionBlobKey(id), bytes);
    if (posterBytes) await env.GIF_BLOBS.put(submissionPosterKey(id), posterBytes);
    try {
      await insertSubmission(env.DB, {
        id,
        title: cleanTitle(title),
        tags: cleanTags(tags),
        categoryId: category.id,
        authorName,
        source: "upload",
        remoteUrl: null,
        previewUrl: null,
        posterUrl: posterBytes ? submissionPosterKey(id) : null,
        width,
        height,
        bytes: bytes.byteLength,
        ipHash,
        createdAt,
      });
    } catch (error) {
      await env.GIF_BLOBS.delete(submissionBlobKey(id));
      await env.GIF_BLOBS.delete(submissionPosterKey(id));
      throw error;
    }
    return json({ ok: true, accepted: true, id }, 201);
  }

  if (remoteUrl.trim()) {
    let finalUrl = "";
    try {
      finalUrl = await assertPublicGifUrl(remoteUrl.trim());
    } catch (error) {
      throw new HttpError(400, error instanceof Error ? error.message : "链接不对");
    }
    await insertSubmission(env.DB, {
      id,
      title: cleanTitle(title),
      tags: cleanTags(tags),
      categoryId: category.id,
      authorName,
      source: "remote",
      remoteUrl: finalUrl,
      previewUrl: finalUrl,
      posterUrl: null,
      width,
      height,
      bytes: 0,
      ipHash,
      createdAt,
    });
    return json({ ok: true, accepted: true, id }, 201);
  }
  throw new HttpError(400, "需要上传 GIF，或贴一个 https 的 GIF 链接。");
}

async function approveSubmission(env: Env, id: string): Promise<Response> {
  const row = await getSubmission(env.DB, id);
  if (!row || row.status !== "pending") return json({ error: "missing", message: "没有这件待审稿。" }, 404);
  const gifId = crypto.randomUUID();
  const createdAt = new Date().toISOString();
  if (row.source === "upload") {
    const bytes = await env.GIF_BLOBS.get(submissionBlobKey(id), "arrayBuffer");
    if (!bytes) return json({ error: "missing", message: "文件不在了。" }, 404);
    const poster = await env.GIF_BLOBS.get(submissionPosterKey(id), "arrayBuffer");
    await env.GIF_BLOBS.put(gifBlobKey(gifId), bytes);
    if (poster) await env.GIF_BLOBS.put(posterBlobKey(gifId), poster);
    try {
      await insertGif(env.DB, {
        id: gifId,
        title: row.title,
        tags: row.tags,
        categoryId: row.category_id,
        source: "upload",
        provider: "submission",
        providerId: row.id,
        remoteUrl: null,
        previewUrl: `/api/gifs/${gifId}/media`,
        posterUrl: poster ? `/api/gifs/${gifId}/poster` : null,
        pageUrl: null,
        width: row.width ?? 0,
        height: row.height ?? 0,
        bytes: bytes.byteLength,
        rating: "",
        createdAt,
        authorName: row.author_name,
        submitted: 1,
      });
    } catch (error) {
      await env.GIF_BLOBS.delete(gifBlobKey(gifId));
      await env.GIF_BLOBS.delete(posterBlobKey(gifId));
      throw error;
    }
    await env.GIF_BLOBS.delete(submissionBlobKey(id));
    await env.GIF_BLOBS.delete(submissionPosterKey(id));
  } else {
    await insertGif(env.DB, {
      id: gifId,
      title: row.title,
      tags: row.tags,
      categoryId: row.category_id,
      source: "remote",
      provider: "submission",
      providerId: row.id,
      remoteUrl: row.remote_url,
      previewUrl: row.preview_url || row.remote_url,
      posterUrl: null,
      pageUrl: row.remote_url,
      width: row.width ?? 0,
      height: row.height ?? 0,
      bytes: 0,
      rating: "",
      createdAt,
      authorName: row.author_name,
      submitted: 1,
    });
  }
  await markSubmission(env.DB, id, "approved", createdAt);
  const gif = await getGif(env.DB, gifId);
  return json({ ok: true, gif: gif ? presentGif(gif, false) : null });
}

async function rejectSubmission(env: Env, id: string): Promise<Response> {
  const row = await getSubmission(env.DB, id);
  if (!row || row.status !== "pending") return json({ error: "missing", message: "没有这件待审稿。" }, 404);
  const marked = await markSubmission(env.DB, id, "rejected", new Date().toISOString());
  if (!marked) return json({ error: "missing", message: "没有这件待审稿。" }, 404);
  if (row.source === "upload") {
    await env.GIF_BLOBS.delete(submissionBlobKey(id));
    await env.GIF_BLOBS.delete(submissionPosterKey(id));
  }
  return json({ ok: true });
}

async function searchResponse(request: Request, env: Env, ctx: ExecutionContext, url: URL): Promise<Response> {
  const cached = await matchCache(request);
  if (cached) return cached;
  try {
    const payload = await runSearch({
      provider: url.searchParams.get("provider") || "giphy",
      query: url.searchParams.get("q") || "",
      cursor: url.searchParams.get("cursor") || "",
      mature: matureFlag(url),
      giphyKey: env.GIPHY_API_KEY ?? "",
      klipyKey: env.KLIPY_API_KEY ?? "",
    });
    console.log(
      JSON.stringify({
        message: "search",
        provider: payload.provider,
        configured: payload.configured,
        rating: payload.rating,
        resultCount: payload.results.length,
      }),
    );
    const response = json(payload, 200, payload.configured && !payload.hint ? "public, max-age=60" : "no-store");
    if (payload.configured && !payload.hint) ctx.waitUntil(putCache(request, response.clone()));
    return response;
  } catch (error) {
    if (error instanceof SearchError) {
      console.error(JSON.stringify({ message: "search_failed", code: error.code }));
      const message =
        error.code === "rate" ? "免费搜索额度这次用完了，稍后再试。密钥还在服务端。" : "图库这次没有回应。密钥还在服务端，没有发到页面上。";
      return json({ error: error.code, message, configured: true, results: [] }, 502);
    }
    throw error;
  }
}

type EdgeCache = { match(request: Request): Promise<Response | undefined>; put(request: Request, response: Response): Promise<void> };

function edgeCache(): EdgeCache | null {
  const storage = caches as CacheStorage & { default?: EdgeCache };
  return storage.default ?? null;
}

async function matchCache(request: Request): Promise<Response | null> {
  try {
    const hit = await edgeCache()?.match(request);
    return hit ?? null;
  } catch {
    return null;
  }
}

async function putCache(request: Request, response: Response): Promise<void> {
  try {
    await edgeCache()?.put(request, response);
  } catch (error) {
    console.error(JSON.stringify({ message: "cache_put_failed", error: error instanceof Error ? error.message : String(error) }));
  }
}

export default {
  async scheduled(_controller: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(
      refreshTrending(env.DB, env.GIPHY_API_KEY).catch((error: unknown) => {
        console.error(
          JSON.stringify({
            message: "trending_cron_failed",
            error: error instanceof Error ? error.message : String(error),
          }),
        );
      }),
    );
  },
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    if (!url.pathname.startsWith("/api/")) return env.ASSETS.fetch(request);
    if (request.method === "OPTIONS") return new Response(null, { status: 204 });
    try {
      return await handleApi(request, env, ctx, url);
    } catch (error) {
      if (error instanceof HttpError) return json({ error: "bad_request", message: error.message }, error.status);
      if (isMissingTable(error)) {
        console.error(JSON.stringify({ message: "schema_missing" }));
        return json({ error: "schema", message: "数据库还没迁移。本地请运行 npm run db:migrate。" }, 500);
      }
      console.error(
        JSON.stringify({
          message: "api_error",
          path: url.pathname,
          error: error instanceof Error ? error.message : String(error),
        }),
      );
      return json({ error: "server", message: "服务器开了个小差。" }, 500);
    }
  },
} satisfies ExportedHandler<Env>;
