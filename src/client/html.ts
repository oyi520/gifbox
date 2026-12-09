export function esc(value: string): string {
  return value.replace(/[&<>"']/g, (char) => {
    switch (char) {
      case "&":
        return "&amp;";
      case "<":
        return "&lt;";
      case ">":
        return "&gt;";
      case '"':
        return "&quot;";
      default:
        return "&#39;";
    }
  });
}

export function safeUrl(url: string): string {
  if (!url) return "";
  if (/^\/api\/gifs\/[0-9a-f-]{36}\/(media|poster)(\?mature=1)?$/.test(url)) return url;
  try {
    const parsed = new URL(url);
    if (parsed.protocol === "https:" && !parsed.username && !parsed.password) return parsed.toString();
  } catch {
    return "";
  }
  return "";
}

export function mediaSrc(url: string, sensitive: boolean, ageOk: boolean): string {
  const safe = safeUrl(url);
  if (!safe) return "";
  if (sensitive && ageOk && safe.startsWith("/api/")) return `${safe}${safe.includes("?") ? "&" : "?"}mature=1`;
  return safe;
}

export function fileName(title: string): string {
  const base = title.replace(/[^\w\u4e00-\u9fff-]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 40);
  return `${base || "gif-town"}.gif`;
}

export function ratingLabel(rating: string): string {
  switch (rating) {
    case "pg-13":
      return "PG-13";
    case "r":
      return "R";
    case "pg":
      return "PG";
    case "g":
      return "G";
    default:
      return "";
  }
}
