import { describe, expect, it } from "vitest";
import { blockedGifHost, hashIp, honeypotTripped, pendingFull, rateLimited } from "../src/submissions";
import { sniffImage } from "../src/media";

describe("submission guards", () => {
  it("hashes an IP without keeping the raw address", async () => {
    const hashed = await hashIp("203.0.113.8");
    expect(hashed).toHaveLength(64);
    expect(hashed).not.toContain("203.0.113.8");
    expect(await hashIp("203.0.113.8")).toBe(hashed);
    expect(await hashIp("203.0.113.9")).not.toBe(hashed);
  });

  it("trips the honeypot only when the hidden field has text", () => {
    expect(honeypotTripped("")).toBe(false);
    expect(honeypotTripped("   ")).toBe(false);
    expect(honeypotTripped(null)).toBe(false);
    expect(honeypotTripped("https://spam.example")).toBe(true);
  });

  it("limits hourly posts and the pending queue", () => {
    expect(rateLimited(9)).toBe(false);
    expect(rateLimited(10)).toBe(true);
    expect(pendingFull(79)).toBe(false);
    expect(pendingFull(80)).toBe(true);
  });

  it("blocks local and private hosts and accepts a public name", () => {
    expect(blockedGifHost("localhost")).toBe(true);
    expect(blockedGifHost("127.0.0.1")).toBe(true);
    expect(blockedGifHost("10.1.2.3")).toBe(true);
    expect(blockedGifHost("192.168.1.9")).toBe(true);
    expect(blockedGifHost("169.254.169.254")).toBe(true);
    expect(blockedGifHost("media.giphy.com")).toBe(false);
  });

  it("recognizes GIF87a and GIF89a and rejects other images", () => {
    expect(sniffImage(new TextEncoder().encode("GIF87aXXXX"))).toBe("gif");
    expect(sniffImage(new TextEncoder().encode("GIF89aXXXX"))).toBe("gif");
    expect(sniffImage(new TextEncoder().encode("<html>"))).toBeNull();
  });
});
