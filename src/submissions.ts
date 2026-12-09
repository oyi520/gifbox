import { LIMITS } from "./limits";
import { sniffImage } from "./media";

const HOP_LIMIT = 3;

export function clientIp(request: Request): string {
  const cf = request.headers.get("cf-connecting-ip")?.trim();
  if (cf) return cf;
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || "0.0.0.0";
}

export async function hashIp(ip: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`giftown|${ip}`));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function honeypotTripped(value: unknown): boolean {
  return typeof value === "string" && value.trim().length > 0;
}

export function rateLimited(recentCount: number): boolean {
  return recentCount >= LIMITS.submissionsPerHour;
}

export function pendingFull(pendingCount: number): boolean {
  return pendingCount >= LIMITS.pendingSubmissions;
}

export function blockedGifHost(hostname: string): boolean {
  const host = hostname.replace(/\.+$/, "").toLowerCase();
  if (!host || host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local")) return true;
  if (host === "metadata.google.internal" || host.endsWith(".internal")) return true;
  const bare = host.startsWith("[") && host.endsWith("]") ? host.slice(1, -1) : host;
  if (bare === "::1" || bare === "0.0.0.0" || bare === "::") return true;
  const parts = bare.split(".");
  if (parts.length === 4 && parts.every((part) => /^\d+$/.test(part))) {
    const [a, b] = parts.map(Number);
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  }
  return false;
}

export function submissionBlobKey(id: string): string {
  return `sub:${id}`;
}

export function submissionPosterKey(id: string): string {
  return `sub:${id}:poster`;
}

async function readPrefix(response: Response, size = 16): Promise<Uint8Array> {
  const reader = response.body?.getReader();
  if (!reader) return new Uint8Array();
  const chunks: Uint8Array[] = [];
  let got = 0;
  while (got < size) {
    const step = await reader.read();
    if (step.done) break;
    chunks.push(step.value);
    got += step.value.byteLength;
  }
  await reader.cancel();
  const merged = new Uint8Array(got);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return merged.subarray(0, Math.min(size, merged.byteLength));
}

export async function assertPublicGifUrl(raw: string, fetchImpl: typeof fetch = fetch): Promise<string> {
  let current = raw;
  for (let hop = 0; hop <= HOP_LIMIT; hop += 1) {
    let url: URL;
    try {
      url = new URL(current);
    } catch {
      throw new Error("链接需要是 https 地址");
    }
    if (url.protocol !== "https:" || url.username || url.password) throw new Error("链接需要是不带账号的 https 地址");
    if (blockedGifHost(url.hostname)) throw new Error("这个地址不能用");
    const response = await fetchImpl(url.toString(), {
      method: "GET",
      redirect: "manual",
      signal: AbortSignal.timeout(8000),
    });
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      await response.body?.cancel();
      if (!location || hop === HOP_LIMIT) throw new Error("链接跳转太多次");
      current = new URL(location, url).toString();
      continue;
    }
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error("这个链接打不开");
    }
    const prefix = await readPrefix(response);
    if (sniffImage(prefix) !== "gif") throw new Error("链接需要直接指向 GIF 文件");
    return url.toString();
  }
  throw new Error("链接跳转太多次");
}
