import { describe, expect, it } from "vitest";
import { buildGiphyTrendingUrl, isDay, selectTrending, shanghaiDay } from "../src/trending";

const payload = {
  data: [
    {
      id: "safe",
      title: "猫",
      rating: "pg",
      url: "https://giphy.com/gifs/safe",
      images: { original: { url: "https://media.giphy.com/media/safe/giphy.gif", width: "40", height: "40" } },
    },
    {
      id: "edge",
      title: "擦边不该出现在热门",
      rating: "r",
      url: "https://giphy.com/gifs/edge",
      images: { original: { url: "https://media.giphy.com/media/edge/giphy.gif", width: "40", height: "40" } },
    },
    {
      id: "safe",
      title: "重复",
      rating: "g",
      url: "https://giphy.com/gifs/safe",
      images: { original: { url: "https://media.giphy.com/media/safe/giphy.gif", width: "40", height: "40" } },
    },
    {
      id: "bad",
      title: "明文",
      rating: "pg-13",
      url: "http://insecure.example/a.gif",
      images: { original: { url: "http://insecure.example/a.gif", width: "10", height: "10" } },
    },
  ],
};

describe("daily trending", () => {
  it("uses Beijing time and only accepts real calendar days", () => {
    expect(shanghaiDay(new Date("2026-12-08T16:00:00.000Z"))).toBe("2026-12-09");
    expect(shanghaiDay(new Date("2026-12-08T15:59:00.000Z"))).toBe("2026-12-08");
    expect(isDay("2026-12-09")).toBe(true);
    expect(isDay("2026-02-31")).toBe(false);
    expect(isDay("09-12-2026")).toBe(false);
  });

  it("asks GIPHY trending for pg-13 and never a looser rating", () => {
    const url = new URL(buildGiphyTrendingUrl("super-secret"));
    expect(url.pathname).toBe("/v1/gifs/trending");
    expect(url.searchParams.get("rating")).toBe("pg-13");
    expect(url.searchParams.get("limit")).toBe("12");
    expect(url.searchParams.get("api_key")).toBe("super-secret");
    expect(url.toString()).not.toContain("rating=r");
  });

  it("keeps only pg-13 or stricter unique https items", () => {
    const hits = selectTrending(payload);
    expect(hits.map((hit) => hit.providerId)).toEqual(["safe"]);
    expect(hits.every((hit) => hit.rating === "g" || hit.rating === "pg" || hit.rating === "pg-13")).toBe(true);
  });
});
