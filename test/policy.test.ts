import { describe, expect, it } from "vitest";
import { providerStatus, ratingAllowed, resolveRating } from "../src/policy";

describe("rating policy", () => {
  it("defaults to pg-13 and low, which is the platform PG-13 cap", () => {
    expect(resolveRating(false)).toEqual({ label: "pg-13", giphy: "pg-13", klipy: "low" });
  });

  it("after 18+ stops at R and the Tenor-compatible off filter, which maps to R", () => {
    expect(resolveRating(true)).toEqual({ label: "r", giphy: "r", klipy: "off" });
  });

  it("drops unknown or stricter-than-cap ratings and does not treat high as more explicit", () => {
    expect(ratingAllowed("pg", "pg-13", true)).toBe(true);
    expect(ratingAllowed("r", "pg-13", true)).toBe(false);
    expect(ratingAllowed("r", "r", true)).toBe(true);
    expect(ratingAllowed("x", "r", true)).toBe(false);
    expect(ratingAllowed("nc-17", "r", true)).toBe(false);
    expect(ratingAllowed(undefined, "pg-13", true)).toBe(false);
    expect(ratingAllowed(undefined, "pg-13", false)).toBe(true);
  });

  it("does not put secret values into the public provider list", () => {
    const listed = providerStatus("super-secret-value", "");
    expect(JSON.stringify(listed)).not.toContain("super-secret-value");
    expect(listed.map((item) => item.configured)).toEqual([true, false]);
  });
});
