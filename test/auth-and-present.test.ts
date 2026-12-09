import { describe, expect, it } from "vitest";
import { adminStatus, tokensMatch } from "../src/auth";
import type { GifRow } from "../src/db";
import { sniffImage } from "../src/media";
import { presentGif } from "../src/present";
import { cleanStoredRating, cleanTitle, likePattern } from "../src/validate";
import { HttpError } from "../src/http";
import { parseRoute } from "../src/client/route";

describe("admin token", () => {
  it("matches equal secrets and rejects different lengths without a direct string compare", async () => {
    expect(await tokensMatch("correct horse", "correct horse")).toBe(true);
    expect(await tokensMatch("correct horse", "correct horses")).toBe(false);
    expect(await tokensMatch("", "secret")).toBe(false);
  });

  it("reports unset, bad, and ok without treating an empty token as access", async () => {
    const request = (token: string) => new Request("https://gifbox.test/api/admin/session", { headers: token ? { authorization: `Bearer ${token}` } : {} });
    expect(await adminStatus("", request("anything"))).toBe("unset");
    expect(await adminStatus("secret", request(""))).toBe("bad");
    expect(await adminStatus("secret", request("nope"))).toBe("bad");
    expect(await adminStatus("secret", request("secret"))).toBe("ok");
  });
});

describe("present and validate", () => {
  it("strips media urls from a sensitive gif until mature mode is requested", () => {
    const row: GifRow = {
      id: "11111111-1111-4111-8111-111111111111",
      title: "柔光",
      tags: "示例",
      category_id: "cat_mild",
      source: "remote",
      provider: "giphy",
      provider_id: "abc",
      remote_url: "https://media.example/a.gif",
      preview_url: "https://media.example/a-small.gif",
      poster_url: "https://media.example/a.jpg",
      page_url: "https://giphy.com/gifs/abc",
      width: 20,
      height: 10,
      bytes: 0,
      rating: "r",
      created_at: "2026-12-09T00:00:00.000Z",
      author_name: "",
      submitted: 0,
      slug: "mild",
      category_name: "轻度色情",
      sensitive: 1,
      blurb: "轻度",
    };
    const locked = presentGif(row, true);
    expect(locked.locked).toBe(true);
    expect(locked.gifUrl).toBe("");
    expect(locked.previewUrl).toBe("");
    expect(locked.posterUrl).toBe("");
    expect(locked.pageUrl).toBe("");
    expect(presentGif(row, false).gifUrl).toBe("https://media.example/a.gif");
  });

  it("rejects explicit stored ratings and escapes like wildcards", () => {
    expect(cleanStoredRating("pg-13")).toBe("pg-13");
    expect(() => cleanStoredRating("x")).toThrow(HttpError);
    expect(cleanTitle("  晚霞  ")).toBe("晚霞");
    expect(likePattern("100%_a")).toBe("%100\\%\\_a%");
  });

  it("recognizes gif, jpeg, and png magic bytes", () => {
    expect(sniffImage(new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61]))).toBe("gif");
    expect(sniffImage(new Uint8Array([0xff, 0xd8, 0xff, 0xdb]))).toBe("jpeg");
    expect(sniffImage(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe("png");
    expect(sniffImage(new Uint8Array([0x3c, 0x73, 0x63, 0x72, 0x69, 0x70, 0x74]))).toBeNull();
  });
});

describe("routes", () => {
  it("parses the collection, category, detail, and unknown paths", () => {
    expect(parseRoute("/")).toEqual({ name: "library", slug: "", hot: "" });
    expect(parseRoute("/c/mood/")).toEqual({ name: "library", slug: "mood", hot: "" });
    expect(parseRoute("/hot/2026-12-09")).toEqual({ name: "library", slug: "", hot: "2026-12-09" });
    expect(parseRoute("/search")).toEqual({ name: "search" });
    expect(parseRoute("/submit")).toEqual({ name: "submit" });
    expect(parseRoute("/convert")).toEqual({ name: "convert" });
    expect(parseRoute("/g/11111111-1111-4111-8111-111111111111")).toEqual({
      name: "detail",
      id: "11111111-1111-4111-8111-111111111111",
    });
    expect(parseRoute("/nope")).toEqual({ name: "missing" });
  });
});
