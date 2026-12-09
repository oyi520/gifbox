import { describe, expect, it } from "vitest";
import { buildGiphyUrl, buildKlipyUrl, normalizeGiphy, normalizeKlipy, runSearch } from "../src/search";

const giphyPayload = {
  data: [
    {
      id: "ok1",
      title: "猫眨眼",
      rating: "pg",
      url: "https://giphy.com/gifs/ok1",
      images: {
        original: { url: "https://media.giphy.com/media/ok1/giphy.gif", width: "200", height: "120" },
        fixed_width: { url: "https://media.giphy.com/media/ok1/200.gif", width: "200", height: "120" },
        fixed_width_still: { url: "https://media.giphy.com/media/ok1/200_s.gif", width: "200", height: "120" },
      },
    },
    {
      id: "r1",
      title: "restricted",
      rating: "r",
      url: "https://giphy.com/gifs/r1",
      images: { original: { url: "https://media.giphy.com/media/r1/giphy.gif", width: "10", height: "10" } },
    },
    {
      id: "bad",
      title: "nope",
      rating: "x",
      url: "http://insecure.example/a.gif",
      images: { original: { url: "http://insecure.example/a.gif", width: "10", height: "10" } },
    },
  ],
  pagination: { total_count: 60, count: 3, offset: 0 },
};

describe("search providers", () => {
  it("builds a GIPHY url that always carries the policy rating", () => {
    const url = new URL(buildGiphyUrl({ key: "abc", query: "猫", offset: 0, rating: "pg-13" }));
    expect(url.searchParams.get("rating")).toBe("pg-13");
    expect(url.searchParams.get("api_key")).toBe("abc");
    expect(url.searchParams.get("q")).toBe("猫");
    expect(() => buildGiphyUrl({ key: "abc", query: "猫", offset: 0, rating: "x" })).toThrow(/blocked rating/);
  });

  it("refuses to omit the KLIPY filter or to treat high as an explicit mode", () => {
    const url = new URL(buildKlipyUrl({ key: "abc", query: "cat", pos: "", contentFilter: "low" }));
    expect(url.searchParams.get("contentfilter")).toBe("low");
    expect(() => buildKlipyUrl({ key: "abc", query: "cat", pos: "", contentFilter: "high" })).toThrow(/blocked filter/);
    expect(() => buildKlipyUrl({ key: "abc", query: "cat", pos: "", contentFilter: "" })).toThrow(/blocked filter/);
  });

  it("keeps pg results and drops r and non-https items when the cap is pg-13", () => {
    const hits = normalizeGiphy(giphyPayload, "pg-13");
    expect(hits.map((hit) => hit.providerId)).toEqual(["ok1"]);
    expect(hits[0]?.posterUrl).toContain("200_s.gif");
    expect(normalizeGiphy(giphyPayload, "r").map((hit) => hit.providerId)).toEqual(["ok1", "r1"]);
  });

  it("lets KLIPY items through when they have no per-item rating, and drops an r rating under pg-13", () => {
    const payload = {
      results: [
        {
          id: "k1",
          content_description: "猫眨眼",
          itemurl: "https://klipy.com/gifs/k1",
          media_formats: { gif: { url: "https://cdn.klipy.com/a.gif", dims: [80, 60] }, tinygif: { url: "https://cdn.klipy.com/a-tiny.gif", dims: [40, 30] } },
        },
        {
          id: "k2",
          content_rating: "r",
          media_formats: { gif: { url: "https://cdn.klipy.com/r.gif", dims: [10, 10] } },
        },
      ],
      next: "20",
    };
    expect(normalizeKlipy(payload, "pg-13").map((hit) => hit.providerId)).toEqual(["k1"]);
    expect(normalizeKlipy(payload, "r")).toHaveLength(2);
  });

  it("calls GIPHY with pg-13 even though the caller cannot pass a rating override", async () => {
    const calls: string[] = [];
    const fetchImpl: typeof fetch = async (input) => {
      calls.push(String(input));
      return new Response(JSON.stringify(giphyPayload), { status: 200, headers: { "content-type": "application/json" } });
    };
    const result = await runSearch({
      provider: "giphy",
      query: "猫",
      cursor: "",
      mature: false,
      giphyKey: "super-secret-value",
      klipyKey: "",
      fetchImpl,
    });
    expect(calls[0]).toContain("rating=pg-13");
    expect(calls[0]).toContain("api_key=super-secret-value");
    expect(JSON.stringify(result)).not.toContain("super-secret-value");
    expect(result.results).toHaveLength(1);
    expect(result.rating).toBe("pg-13");
  });

  it("uses the R cap only when mature mode is on", async () => {
    const calls: string[] = [];
    const fetchImpl: typeof fetch = async (input) => {
      calls.push(String(input));
      return new Response(JSON.stringify(giphyPayload), { status: 200 });
    };
    const result = await runSearch({
      provider: "giphy",
      query: "cat",
      cursor: "",
      mature: true,
      giphyKey: "k",
      klipyKey: "",
      fetchImpl,
    });
    expect(new URL(calls[0] ?? "").searchParams.get("rating")).toBe("r");
    expect(result.results.map((hit) => hit.providerId)).toEqual(["ok1", "r1"]);
  });

  it("returns a configured:false payload without calling the network when the key is missing", async () => {
    let called = false;
    const fetchImpl: typeof fetch = async () => {
      called = true;
      return new Response("nope");
    };
    const result = await runSearch({
      provider: "klipy",
      query: "cat",
      cursor: "",
      mature: true,
      giphyKey: "",
      klipyKey: "   ",
      fetchImpl,
    });
    expect(called).toBe(false);
    expect(result.configured).toBe(false);
    expect(result.results).toEqual([]);
    expect(result.hint).toContain("KLIPY_API_KEY");
  });
});
