import { HttpError } from "./http";
import { ratingAllowed, resolveRating, type SafetyCap } from "./policy";

export class SearchError extends Error {
  constructor(readonly code: "rate" | "upstream") {
    super(code);
  }
}

export type SearchHit = {
  provider: "giphy" | "klipy";
  providerId: string;
  title: string;
  pageUrl: string;
  gifUrl: string;
  previewUrl: string;
  posterUrl: string;
  width: number;
  height: number;
  rating: string;
};

export type SearchResponse = {
  configured: boolean;
  provider: "giphy" | "klipy";
  rating: SafetyCap | null;
  query: string;
  results: SearchHit[];
  nextCursor: string | null;
  attribution: string;
  hint?: string;
};

const GIPHY_RATINGS = new Set(["pg-13", "r"]);
const KLIPY_FILTERS = new Set(["low", "off"]);

export function buildGiphyUrl(options: {
  key: string;
  query: string;
  offset: number;
  rating: string;
}): string {
  if (!GIPHY_RATINGS.has(options.rating)) throw new Error("blocked rating");
  const url = new URL("https://api.giphy.com/v1/gifs/search");
  url.searchParams.set("api_key", options.key);
  url.searchParams.set("q", options.query.slice(0, 50));
  url.searchParams.set("limit", "20");
  url.searchParams.set("offset", String(Math.max(0, Math.min(4999, Math.floor(options.offset)))));
  url.searchParams.set("rating", options.rating);
  url.searchParams.set("lang", "zh-CN");
  return url.toString();
}

export function buildKlipyUrl(options: {
  key: string;
  query: string;
  pos: string;
  contentFilter: string;
}): string {
  if (!KLIPY_FILTERS.has(options.contentFilter)) throw new Error("blocked filter");
  const url = new URL("https://api.klipy.com/v2/search");
  url.searchParams.set("key", options.key);
  url.searchParams.set("q", options.query.slice(0, 50));
  url.searchParams.set("limit", "20");
  url.searchParams.set("contentfilter", options.contentFilter);
  url.searchParams.set("client_key", "giftown");
  url.searchParams.set("locale", "zh_CN");
  url.searchParams.set("country", "CN");
  if (options.pos) url.searchParams.set("pos", options.pos);
  return url.toString();
}

function httpsUrl(value: unknown): string {
  if (typeof value !== "string" || value.length > 2000) return "";
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password) return "";
    return url.toString();
  } catch {
    return "";
  }
}

function asNumber(value: unknown): number {
  const number = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(number) || number <= 0) return 0;
  return Math.round(number);
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

export function normalizeGiphy(payload: unknown, cap: SafetyCap): SearchHit[] {
  const data = record(payload).data;
  if (!Array.isArray(data)) return [];
  const hits: SearchHit[] = [];
  for (const item of data) {
    const row = record(item);
    const rating = typeof row.rating === "string" ? row.rating : "";
    if (!ratingAllowed(rating, cap, true)) continue;
    const images = record(row.images);
    const original = record(images.original);
    const fixed = record(images.fixed_width);
    const still = record(images.fixed_width_still);
    const downsized = record(images.downsized);
    const gifUrl = httpsUrl(original.url) || httpsUrl(downsized.url);
    const previewUrl = httpsUrl(fixed.url) || httpsUrl(downsized.url) || gifUrl;
    if (!gifUrl) continue;
    const id = typeof row.id === "string" ? row.id.trim() : "";
    if (!id) continue;
    hits.push({
      provider: "giphy",
      providerId: id.slice(0, 120),
      title: (typeof row.title === "string" && row.title.trim()) || "未命名动图",
      pageUrl: httpsUrl(row.url),
      gifUrl,
      previewUrl,
      posterUrl: httpsUrl(still.url),
      width: asNumber(original.width) || asNumber(fixed.width),
      height: asNumber(original.height) || asNumber(fixed.height),
      rating: rating.toLowerCase(),
    });
  }
  return hits;
}

export function normalizeKlipy(payload: unknown, cap: SafetyCap): SearchHit[] {
  const results = record(payload).results;
  if (!Array.isArray(results)) return [];
  const hits: SearchHit[] = [];
  for (const item of results) {
    const row = record(item);
    const rating = typeof row.content_rating === "string" ? row.content_rating : typeof row.rating === "string" ? row.rating : "";
    if (!ratingAllowed(rating || undefined, cap, false)) continue;
    const formats = record(row.media_formats);
    const full = record(formats.gif);
    const medium = record(formats.mediumgif);
    const tiny = record(formats.tinygif);
    const gifUrl = httpsUrl(full.url) || httpsUrl(medium.url) || httpsUrl(tiny.url);
    const previewUrl = httpsUrl(tiny.url) || httpsUrl(medium.url) || gifUrl;
    if (!gifUrl) continue;
    const id = typeof row.id === "string" ? row.id.trim() : "";
    if (!id) continue;
    const dims = Array.isArray(full.dims) ? full.dims : Array.isArray(tiny.dims) ? tiny.dims : [];
    const title =
      (typeof row.content_description === "string" && row.content_description.trim()) ||
      (typeof row.title === "string" && row.title.trim()) ||
      "未命名动图";
    hits.push({
      provider: "klipy",
      providerId: id.slice(0, 120),
      title,
      pageUrl: httpsUrl(row.itemurl) || httpsUrl(row.url),
      gifUrl,
      previewUrl,
      posterUrl: "",
      width: asNumber(dims[0]),
      height: asNumber(dims[1]),
      rating: rating.toLowerCase(),
    });
  }
  return hits;
}

function giphyNext(payload: unknown, offset: number): string | null {
  const page = record(record(payload).pagination);
  const count = asNumber(page.count);
  const total = page.total_count;
  const step = count || 20;
  if (typeof total === "number") return offset + step < total ? String(offset + step) : null;
  return count >= 20 ? String(offset + count) : null;
}

export async function runSearch(options: {
  provider: string;
  query: string;
  cursor: string;
  mature: boolean;
  giphyKey: string;
  klipyKey: string;
  fetchImpl?: typeof fetch;
}): Promise<SearchResponse> {
  if (options.provider !== "giphy" && options.provider !== "klipy") {
    throw new HttpError(400, "没有这个搜索源");
  }
  const provider = options.provider;
  const query = options.query.replace(/[\u0000-\u001f]/g, "").trim().slice(0, 50);
  const rating = resolveRating(options.mature);
  const attribution = provider === "giphy" ? "Powered by GIPHY" : "Powered by KLIPY";
  const key = (provider === "giphy" ? options.giphyKey : options.klipyKey).trim();
  if (!key) {
    return {
      configured: false,
      provider,
      rating: null,
      query,
      results: [],
      nextCursor: null,
      attribution,
      hint: provider === "giphy" ? "还没有配置 GIPHY_API_KEY。" : "还没有配置 KLIPY_API_KEY。",
    };
  }
  if (!query) {
    return {
      configured: true,
      provider,
      rating: rating.label,
      query,
      results: [],
      nextCursor: null,
      attribution,
      hint: "先输入关键词。",
    };
  }

  const fetchImpl = options.fetchImpl ?? fetch;
  let target = "";
  if (provider === "giphy") {
    const offset = options.cursor ? Number(options.cursor) : 0;
    if (options.cursor && !/^\d{1,5}$/.test(options.cursor)) throw new HttpError(400, "分页参数不对");
    target = buildGiphyUrl({ key, query, offset: Number.isFinite(offset) ? offset : 0, rating: rating.giphy });
  } else {
    if (options.cursor && (options.cursor.length > 800 || /[\u0000-\u001f]/.test(options.cursor))) {
      throw new HttpError(400, "分页参数不对");
    }
    target = buildKlipyUrl({ key, query, pos: options.cursor, contentFilter: rating.klipy });
  }

  let response: Response;
  try {
    response = await fetchImpl(target, { signal: AbortSignal.timeout(8000) });
  } catch {
    throw new SearchError("upstream");
  }
  if (response.status === 429) {
    await response.body?.cancel();
    throw new SearchError("rate");
  }
  if (!response.ok) {
    await response.body?.cancel();
    throw new SearchError("upstream");
  }
  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new SearchError("upstream");
  }

  if (provider === "giphy") {
    const offset = options.cursor ? Number(options.cursor) : 0;
    return {
      configured: true,
      provider,
      rating: rating.label,
      query,
      results: normalizeGiphy(payload, rating.label),
      nextCursor: giphyNext(payload, offset),
      attribution,
    };
  }
  const next = recordNext(payload);
  return {
    configured: true,
    provider,
    rating: rating.label,
    query,
    results: normalizeKlipy(payload, rating.label),
    nextCursor: next,
    attribution,
  };
}

function recordNext(payload: unknown): string | null {
  const next = record(payload).next;
  if (typeof next !== "string") return null;
  const value = next.trim();
  if (!value || value.length > 800 || /[\u0000-\u001f]/.test(value)) return null;
  return value;
}
