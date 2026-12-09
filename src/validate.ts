import { HttpError } from "./http";

export function cleanText(input: unknown, max: number): string {
  if (typeof input !== "string") return "";
  return input.replace(/[\u0000-\u001f]/g, "").trim().slice(0, max);
}

export function cleanTitle(input: unknown): string {
  const title = cleanText(input, 80);
  return title || "未命名动图";
}

export function cleanTags(input: unknown): string {
  const text = cleanText(input, 100).replace(/，/g, ",");
  return text
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean)
    .join(", ")
    .slice(0, 100);
}

export function cleanName(input: unknown): string {
  const name = cleanText(input, 16).replace(/\s+/g, " ");
  if (name.length < 1) throw new HttpError(400, "分类名不能为空");
  return name;
}

export function cleanBlurb(input: unknown): string {
  return cleanText(input, 80);
}

export function cleanHttpUrl(input: unknown, max = 2000): string {
  if (typeof input !== "string") return "";
  const value = input.trim();
  if (!value) return "";
  if (value.length > max) throw new HttpError(400, "链接太长");
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new HttpError(400, "链接需要是 https 地址");
  }
  if (url.protocol !== "https:" || url.username || url.password) {
    throw new HttpError(400, "链接需要是不带账号的 https 地址");
  }
  return url.toString();
}

export function cleanProviderId(input: unknown): string {
  const value = cleanText(input, 120);
  if (!value) throw new HttpError(400, "缺少图库里的编号");
  return value;
}

export function cleanDimension(input: unknown): number {
  const value = typeof input === "number" ? input : Number(input);
  if (!Number.isFinite(value) || value <= 0 || value > 4000) return 0;
  return Math.round(value);
}

const STORED_RATINGS = new Set(["", "g", "pg", "pg-13", "r"]);

export function cleanStoredRating(input: unknown): string {
  if (typeof input !== "string") return "";
  const value = input.trim().toLowerCase();
  if (!STORED_RATINGS.has(value)) {
    throw new HttpError(400, "这个分级不能收进小镇");
  }
  return value;
}

export function likePattern(query: string): string {
  return `%${query.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
}

export function cleanId(input: string, label: string): string {
  if (!/^[a-z0-9_-]{1,40}$/.test(input)) throw new HttpError(400, `${label}不对`);
  return input;
}
