import { likePattern } from "./validate";

export type CategoryRow = {
  id: string;
  slug: string;
  name: string;
  blurb: string;
  sensitive: number;
  sort_order: number;
};

export type GifRow = {
  id: string;
  title: string;
  tags: string;
  category_id: string;
  source: "remote" | "upload";
  provider: string | null;
  provider_id: string | null;
  remote_url: string | null;
  preview_url: string | null;
  poster_url: string | null;
  page_url: string | null;
  width: number | null;
  height: number | null;
  bytes: number | null;
  rating: string | null;
  created_at: string;
  author_name: string;
  submitted: number;
  slug: string;
  category_name: string;
  sensitive: number;
  blurb: string;
};

const GIF_SELECT = `
  SELECT g.id, g.title, g.tags, g.category_id, g.source, g.provider, g.provider_id,
         g.remote_url, g.preview_url, g.poster_url, g.page_url, g.width, g.height,
         g.bytes, g.rating, g.created_at, g.author_name, g.submitted, c.slug, c.name AS category_name,
         c.sensitive, c.blurb
  FROM gifs g
  JOIN categories c ON c.id = g.category_id
`;

export async function listCategories(db: D1Database): Promise<CategoryRow[]> {
  const result = await db
    .prepare("SELECT id, slug, name, blurb, sensitive, sort_order FROM categories ORDER BY sort_order ASC")
    .all<CategoryRow>();
  return result.results ?? [];
}

export async function getCategory(db: D1Database, id: string): Promise<CategoryRow | null> {
  return db
    .prepare("SELECT id, slug, name, blurb, sensitive, sort_order FROM categories WHERE id = ?")
    .bind(id)
    .first<CategoryRow>();
}

export async function renameCategory(db: D1Database, id: string, name: string, blurb: string): Promise<boolean> {
  const result = await db.prepare("UPDATE categories SET name = ?, blurb = ? WHERE id = ?").bind(name, blurb, id).run();
  return (result.meta.changes ?? 0) > 0;
}

export async function guestSaveEnabled(db: D1Database): Promise<boolean> {
  const row = await db.prepare("SELECT value FROM settings WHERE key = ?").bind("allow_guest_save").first<{ value: string }>();
  return row?.value === "1";
}

export async function setGuestSave(db: D1Database, enabled: boolean): Promise<void> {
  await db
    .prepare("INSERT INTO settings (key, value) VALUES ('allow_guest_save', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
    .bind(enabled ? "1" : "0")
    .run();
}

function filters(options: { categorySlug: string; search: string; mature: boolean }): { where: string; binds: Array<string | number> } {
  const where: string[] = [];
  const binds: Array<string | number> = [];
  if (options.categorySlug) {
    where.push("c.slug = ?");
    binds.push(options.categorySlug);
  }
  if (!options.mature) where.push("c.sensitive = 0");
  if (options.search) {
    where.push("(g.title LIKE ? ESCAPE '\\' OR g.tags LIKE ? ESCAPE '\\')");
    const pattern = likePattern(options.search);
    binds.push(pattern, pattern);
  }
  return { where: where.length ? `WHERE ${where.join(" AND ")}` : "", binds };
}

export async function listGifs(
  db: D1Database,
  options: { categorySlug: string; search: string; mature: boolean; offset: number; limit: number },
): Promise<{ gifs: GifRow[]; total: number }> {
  const { where, binds } = filters(options);
  const countRow = await db
    .prepare(`SELECT COUNT(*) AS n FROM gifs g JOIN categories c ON c.id = g.category_id ${where}`)
    .bind(...binds)
    .first<{ n: number }>();
  const listed = await db
    .prepare(`${GIF_SELECT} ${where} ORDER BY g.created_at DESC, g.id DESC LIMIT ? OFFSET ?`)
    .bind(...binds, options.limit, options.offset)
    .all<GifRow>();
  return { gifs: listed.results ?? [], total: countRow?.n ?? 0 };
}

export async function getGif(db: D1Database, id: string): Promise<GifRow | null> {
  return db.prepare(`${GIF_SELECT} WHERE g.id = ?`).bind(id).first<GifRow>();
}

export type NewGif = {
  id: string;
  title: string;
  tags: string;
  categoryId: string;
  source: "remote" | "upload";
  provider: string | null;
  providerId: string | null;
  remoteUrl: string | null;
  previewUrl: string | null;
  posterUrl: string | null;
  pageUrl: string | null;
  width: number;
  height: number;
  bytes: number;
  rating: string;
  createdAt: string;
  authorName?: string;
  submitted?: number;
};

export async function insertGif(db: D1Database, gif: NewGif): Promise<void> {
  await db
    .prepare(
      `INSERT INTO gifs (
        id, title, tags, category_id, source, provider, provider_id,
        remote_url, preview_url, poster_url, page_url, width, height, bytes, rating, created_at,
        author_name, submitted
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      gif.id,
      gif.title,
      gif.tags,
      gif.categoryId,
      gif.source,
      gif.provider,
      gif.providerId,
      gif.remoteUrl,
      gif.previewUrl,
      gif.posterUrl,
      gif.pageUrl,
      gif.width,
      gif.height,
      gif.bytes,
      gif.rating,
      gif.createdAt,
      gif.authorName ?? "",
      gif.submitted ?? 0,
    )
    .run();
}

export async function moveGif(db: D1Database, id: string, categoryId: string): Promise<boolean> {
  const result = await db.prepare("UPDATE gifs SET category_id = ? WHERE id = ?").bind(categoryId, id).run();
  return (result.meta.changes ?? 0) > 0;
}

export async function deleteGif(db: D1Database, id: string): Promise<boolean> {
  const result = await db.prepare("DELETE FROM gifs WHERE id = ?").bind(id).run();
  return (result.meta.changes ?? 0) > 0;
}

export type SubmissionRow = {
  id: string;
  title: string;
  tags: string;
  category_id: string;
  author_name: string;
  source: "remote" | "upload";
  remote_url: string | null;
  preview_url: string | null;
  poster_url: string | null;
  width: number | null;
  height: number | null;
  bytes: number | null;
  status: "pending" | "approved" | "rejected";
  created_at: string;
  slug: string;
  category_name: string;
  sensitive: number;
};

const SUBMISSION_SELECT = `
  SELECT s.id, s.title, s.tags, s.category_id, s.author_name, s.source, s.remote_url,
         s.preview_url, s.poster_url, s.width, s.height, s.bytes, s.status, s.created_at,
         c.slug, c.name AS category_name, c.sensitive
  FROM submissions s
  JOIN categories c ON c.id = s.category_id
`;

export async function countRecentSubmissions(db: D1Database, ipHash: string, since: string): Promise<number> {
  const row = await db
    .prepare("SELECT COUNT(*) AS n FROM submissions WHERE ip_hash = ? AND created_at >= ?")
    .bind(ipHash, since)
    .first<{ n: number }>();
  return row?.n ?? 0;
}

export async function countPendingSubmissions(db: D1Database): Promise<number> {
  const row = await db.prepare("SELECT COUNT(*) AS n FROM submissions WHERE status = 'pending'").first<{ n: number }>();
  return row?.n ?? 0;
}

export async function insertSubmission(
  db: D1Database,
  row: {
    id: string;
    title: string;
    tags: string;
    categoryId: string;
    authorName: string;
    source: "remote" | "upload";
    remoteUrl: string | null;
    previewUrl: string | null;
    posterUrl: string | null;
    width: number;
    height: number;
    bytes: number;
    ipHash: string;
    createdAt: string;
  },
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO submissions (
        id, title, tags, category_id, author_name, source, remote_url, preview_url, poster_url,
        width, height, bytes, status, ip_hash, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)`,
    )
    .bind(
      row.id,
      row.title,
      row.tags,
      row.categoryId,
      row.authorName,
      row.source,
      row.remoteUrl,
      row.previewUrl,
      row.posterUrl,
      row.width,
      row.height,
      row.bytes,
      row.ipHash,
      row.createdAt,
    )
    .run();
}

export async function listPendingSubmissions(db: D1Database): Promise<SubmissionRow[]> {
  const result = await db.prepare(`${SUBMISSION_SELECT} WHERE s.status = 'pending' ORDER BY s.created_at ASC`).all<SubmissionRow>();
  return result.results ?? [];
}

export async function getSubmission(db: D1Database, id: string): Promise<SubmissionRow | null> {
  return db.prepare(`${SUBMISSION_SELECT} WHERE s.id = ?`).bind(id).first<SubmissionRow>();
}

export async function setSubmissionCategory(db: D1Database, id: string, categoryId: string): Promise<boolean> {
  const result = await db
    .prepare("UPDATE submissions SET category_id = ? WHERE id = ? AND status = 'pending'")
    .bind(categoryId, id)
    .run();
  return (result.meta.changes ?? 0) > 0;
}

export async function markSubmission(db: D1Database, id: string, status: "approved" | "rejected", reviewedAt: string): Promise<boolean> {
  const result = await db
    .prepare("UPDATE submissions SET status = ?, reviewed_at = ? WHERE id = ? AND status = 'pending'")
    .bind(status, reviewedAt, id)
    .run();
  return (result.meta.changes ?? 0) > 0;
}

export type TrendingInput = {
  provider: string;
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

export type TrendingDaySummary = { day: string; count: number };

export async function replaceTrendingDay(db: D1Database, day: string, hits: TrendingInput[], fetchedAt: string): Promise<void> {
  const statements = [
    db.prepare("DELETE FROM trending_items WHERE day = ?").bind(day),
    db
      .prepare(
        "INSERT INTO trending_days (day, fetched_at, source) VALUES (?, ?, 'giphy') ON CONFLICT(day) DO UPDATE SET fetched_at = excluded.fetched_at, source = excluded.source",
      )
      .bind(day, fetchedAt),
    ...hits.map((hit, index) =>
      db
        .prepare(
          `INSERT INTO trending_items (
            id, day, position, provider, provider_id, title, page_url, gif_url, preview_url, poster_url, width, height, rating
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          crypto.randomUUID(),
          day,
          index,
          hit.provider,
          hit.providerId,
          hit.title,
          hit.pageUrl || null,
          hit.gifUrl,
          hit.previewUrl || null,
          hit.posterUrl || null,
          hit.width,
          hit.height,
          hit.rating,
        ),
    ),
  ];
  await db.batch(statements);
}

export async function listTrendingArchive(db: D1Database): Promise<TrendingDaySummary[]> {
  const result = await db
    .prepare(
      `SELECT d.day AS day, COUNT(i.id) AS count
       FROM trending_days d
       LEFT JOIN trending_items i ON i.day = d.day
       GROUP BY d.day
       HAVING COUNT(i.id) > 0
       ORDER BY d.day DESC
       LIMIT 30`,
    )
    .all<TrendingDaySummary>();
  return result.results ?? [];
}

export async function readTrendingDay(db: D1Database, day: string): Promise<TrendingInput[]> {
  const result = await db
    .prepare(
      `SELECT provider, provider_id, title, page_url, gif_url, preview_url, poster_url, width, height, rating
       FROM trending_items WHERE day = ? ORDER BY position ASC`,
    )
    .bind(day)
    .all<{
      provider: string;
      provider_id: string;
      title: string;
      page_url: string | null;
      gif_url: string;
      preview_url: string | null;
      poster_url: string | null;
      width: number | null;
      height: number | null;
      rating: string;
    }>();
  return (result.results ?? []).map((row) => ({
    provider: row.provider,
    providerId: row.provider_id,
    title: row.title,
    pageUrl: row.page_url ?? "",
    gifUrl: row.gif_url,
    previewUrl: row.preview_url ?? "",
    posterUrl: row.poster_url ?? "",
    width: row.width ?? 0,
    height: row.height ?? 0,
    rating: row.rating,
  }));
}

export function isMissingTable(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return message.includes("no such table");
}

export function isUniqueViolation(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return message.toLowerCase().includes("unique");
}
