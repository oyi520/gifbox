import type { SearchHit } from "./search";
import { normalizeGiphy, SearchError } from "./search";
import { listTrendingArchive, readTrendingDay, replaceTrendingDay, type TrendingDaySummary } from "./db";

export const TRENDING_LIMIT = 12;
const TRENDING_RATING = "pg-13";

export function shanghaiDay(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function isDay(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const check = new Date(Date.UTC(year, month - 1, day));
  return check.getUTCFullYear() === year && check.getUTCMonth() === month - 1 && check.getUTCDate() === day;
}

export function buildGiphyTrendingUrl(key: string): string {
  const url = new URL("https://api.giphy.com/v1/gifs/trending");
  url.searchParams.set("api_key", key);
  url.searchParams.set("limit", String(TRENDING_LIMIT));
  // pg-13 is the ceiling. GIPHY treats this as "no higher than pg-13".
  url.searchParams.set("rating", TRENDING_RATING);
  return url.toString();
}

export function selectTrending(payload: unknown): SearchHit[] {
  const seen = new Set<string>();
  const hits: SearchHit[] = [];
  for (const hit of normalizeGiphy(payload, TRENDING_RATING)) {
    if (hit.rating !== "g" && hit.rating !== "pg" && hit.rating !== "pg-13") continue;
    if (seen.has(hit.providerId)) continue;
    seen.add(hit.providerId);
    hits.push(hit);
    if (hits.length >= TRENDING_LIMIT) break;
  }
  return hits;
}

export async function fetchTrendingHits(key: string, fetchImpl: typeof fetch = fetch): Promise<SearchHit[]> {
  let response: Response;
  try {
    response = await fetchImpl(buildGiphyTrendingUrl(key), { signal: AbortSignal.timeout(8000) });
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
  return selectTrending(payload);
}

export type RefreshResult = {
  configured: boolean;
  day: string;
  count: number;
  saved: boolean;
  message: string;
};

export async function refreshTrending(
  db: D1Database,
  giphyKey: string | undefined,
  fetchImpl: typeof fetch = fetch,
  now = new Date(),
): Promise<RefreshResult> {
  const day = shanghaiDay(now);
  const key = (giphyKey ?? "").trim();
  if (!key) {
    return { configured: false, day, count: 0, saved: false, message: "还没有配置 GIPHY_API_KEY，今日热门先空着。" };
  }
  const hits = await fetchTrendingHits(key, fetchImpl);
  if (hits.length === 0) {
    return { configured: true, day, count: 0, saved: false, message: "图库这次没有给出可展示的 PG-13 热门，原来的记录还留着。" };
  }
  await replaceTrendingDay(db, day, hits, now.toISOString());
  console.log(JSON.stringify({ message: "trending_saved", day, count: hits.length, rating: TRENDING_RATING }));
  return { configured: true, day, count: hits.length, saved: true, message: `已更新 ${day} 的 ${hits.length} 张热门。` };
}

export type PublicTrending = {
  day: string | null;
  requestedDay: string | null;
  fallback: boolean;
  today: string;
  items: SearchHit[];
  archive: TrendingDaySummary[];
  hint?: string;
};

export async function readPublicTrending(db: D1Database, requestedDay: string | null, now = new Date()): Promise<PublicTrending> {
  const today = shanghaiDay(now);
  const archive = await listTrendingArchive(db);
  const wanted = requestedDay && archive.some((item) => item.day === requestedDay) ? requestedDay : null;
  const day = wanted ?? archive[0]?.day ?? null;
  if (!day) {
    return {
      day: null,
      requestedDay,
      fallback: Boolean(requestedDay),
      today,
      items: [],
      archive,
      hint: "今天的热门还没到。配好 GIPHY_API_KEY 后，每天北京时间 8 点会自动更新，管理员也可以立刻刷新。",
    };
  }
  const items = (await readTrendingDay(db, day)).map((item) => ({
    ...item,
    provider: item.provider === "klipy" ? ("klipy" as const) : ("giphy" as const),
  }));
  const fallback = day !== (requestedDay ?? today);
  return {
    day,
    requestedDay,
    fallback,
    today,
    items,
    archive,
    hint: fallback ? `这一天还没有热门，先看 ${day}。` : undefined,
  };
}
