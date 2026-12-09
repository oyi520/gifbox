// @ts-nocheck
// Wrangler's dev fetch uses undici types that clash with the DOM lib in this repo's single tsconfig.
import { execSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { unstable_dev, type Unstable_DevWorker } from "wrangler";
import { GIFEncoder, applyPalette, quantize } from "gifenc";

const token = "test-admin-token";
let worker: Unstable_DevWorker;

function tinyGif(): Uint8Array {
  const width = 2;
  const height = 2;
  const rgba = new Uint8Array([255, 90, 54, 255, 231, 197, 106, 255, 20, 16, 12, 255, 197, 214, 161, 255]);
  const palette = quantize(rgba, 16);
  const index = applyPalette(rgba, palette);
  const encoder = GIFEncoder();
  encoder.writeFrame(index, width, height, { palette, delay: 100, repeat: 0 });
  encoder.finish();
  return encoder.bytes();
}

beforeAll(async () => {
  const persist = mkdtempSync(join(tmpdir(), "gifbox-state-"));
  execSync(`npx wrangler d1 migrations apply gifbox --local --persist-to ${persist}`, {
    stdio: "pipe",
    cwd: process.cwd(),
  });
  worker = await unstable_dev("src/index.ts", {
    config: "wrangler.toml",
    local: true,
    persistTo: persist,
    ip: "127.0.0.1",
    port: 0,
    inspect: false,
    logLevel: "error",
    vars: {
      ADMIN_TOKEN: token,
      GIPHY_API_KEY: "",
      KLIPY_API_KEY: "",
    },
    experimental: { disableExperimentalWarning: true, forceLocal: true },
  });
}, 60000);

afterAll(async () => {
  await worker?.stop();
});

function auth(extra?: HeadersInit): Headers {
  const headers = new Headers(extra);
  headers.set("authorization", `Bearer ${token}`);
  return headers;
}

describe("local worker API", () => {
  it("boots four categories and does not expose secrets", async () => {
    const response = await worker.fetch("http://gifbox.test/api/bootstrap");
    expect(response.status).toBe(200);
    const body = await response.json<{
      categories: Array<{ slug: string; name: string; sensitive: boolean }>;
      guestSave: boolean;
      adminConfigured: boolean;
      providers: Array<{ id: string; configured: boolean }>;
    }>();
    expect(body.guestSave).toBe(false);
    expect(body.adminConfigured).toBe(true);
    expect(body.categories.map((category) => [category.slug, category.name, category.sensitive])).toEqual([
      ["anime", "动漫", false],
      ["game", "游戏", false],
      ["mood", "性质", false],
      ["mild", "轻度色情", true],
    ]);
    expect(body.providers.every((provider) => provider.configured === false)).toBe(true);
    expect(JSON.stringify(body)).not.toContain(token);
  });

  it("explains a missing search key instead of failing", async () => {
    const response = await worker.fetch("http://gifbox.test/api/search?provider=giphy&q=cat&rating=x&contentfilter=off&mature=0");
    expect(response.status).toBe(200);
    const body = await response.json<{ configured: boolean; results: unknown[]; hint?: string }>();
    expect(body.configured).toBe(false);
    expect(body.results).toEqual([]);
    expect(body.hint).toContain("GIPHY_API_KEY");
  });

  it("requires the admin token to save, then hides mild items until mature=1", async () => {
    const denied = await worker.fetch("http://gifbox.test/api/gifs", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        title: "不该写入",
        categoryId: "cat_anime",
        provider: "giphy",
        providerId: "nope",
        gifUrl: "https://media.example/nope.gif",
      }),
    });
    expect(denied.status).toBe(401);

    const saved = await worker.fetch("http://gifbox.test/api/gifs", {
      method: "POST",
      headers: auth({ "content-type": "application/json" }),
      body: JSON.stringify({
        title: "片头红点",
        tags: "示例, 动漫",
        categoryId: "cat_anime",
        provider: "giphy",
        providerId: "demo-anime",
        gifUrl: "https://media.example/anime.gif",
        previewUrl: "https://media.example/anime-small.gif",
        posterUrl: "https://media.example/anime.jpg",
        pageUrl: "https://giphy.com/gifs/demo-anime",
        width: 120,
        height: 80,
        rating: "pg",
      }),
    });
    expect(saved.status).toBe(201);

    const mild = await worker.fetch("http://gifbox.test/api/gifs", {
      method: "POST",
      headers: auth({ "content-type": "application/json" }),
      body: JSON.stringify({
        title: "柔光",
        categoryId: "cat_mild",
        provider: "giphy",
        providerId: "demo-mild",
        gifUrl: "https://media.example/mild.gif",
        rating: "r",
      }),
    });
    expect(mild.status).toBe(201);
    const mildBody = await mild.json<{ gif: { id: string } }>();

    const duplicate = await worker.fetch("http://gifbox.test/api/gifs", {
      method: "POST",
      headers: auth({ "content-type": "application/json" }),
      body: JSON.stringify({
        title: "片头红点",
        categoryId: "cat_anime",
        provider: "giphy",
        providerId: "demo-anime",
        gifUrl: "https://media.example/anime.gif",
      }),
    });
    expect(duplicate.status).toBe(409);

    const safeList = await worker.fetch("http://gifbox.test/api/gifs");
    const safeJson = await safeList.json<{ gifs: Array<{ title: string }>; total: number }>();
    expect(safeJson.gifs.map((gif) => gif.title)).toEqual(["片头红点"]);
    expect(safeJson.total).toBe(1);

    const matureList = await worker.fetch("http://gifbox.test/api/gifs?mature=1&category=mild");
    const matureJson = await matureList.json<{ gifs: Array<{ title: string }> }>();
    expect(matureJson.gifs.map((gif) => gif.title)).toEqual(["柔光"]);

    const locked = await worker.fetch(`http://gifbox.test/api/gifs/${mildBody.gif.id}`);
    const lockedJson = await locked.json<{ gif: { locked: boolean; gifUrl: string; title: string } }>();
    expect(lockedJson.gif.locked).toBe(true);
    expect(lockedJson.gif.gifUrl).toBe("");
    expect(lockedJson.gif.title).toBe("柔光");

    const explicit = await worker.fetch("http://gifbox.test/api/gifs", {
      method: "POST",
      headers: auth({ "content-type": "application/json" }),
      body: JSON.stringify({
        title: "不行",
        categoryId: "cat_mild",
        provider: "giphy",
        providerId: "demo-x",
        gifUrl: "https://media.example/x.gif",
        rating: "x",
      }),
    });
    expect(explicit.status).toBe(400);
  });

  it("renames a category without changing its sensitive flag, stores an uploaded gif, and deletes it", async () => {
    const renamed = await worker.fetch("http://gifbox.test/api/categories/cat_mood", {
      method: "PATCH",
      headers: auth({ "content-type": "application/json" }),
      body: JSON.stringify({ name: "情绪", blurb: "表情和反应" }),
    });
    expect(renamed.status).toBe(200);
    const renamedBody = await renamed.json<{ category: { slug: string; name: string; sensitive: boolean } }>();
    expect(renamedBody.category).toMatchObject({ slug: "mood", name: "情绪", sensitive: false });

    const gifBytes = tinyGif();
    const boundary = "gifbox-test-boundary";
    const preface = new TextEncoder().encode(
      `--${boundary}\r\nContent-Disposition: form-data; name="title"\r\n\r\n本地循环\r\n` +
        `--${boundary}\r\nContent-Disposition: form-data; name="tags"\r\n\r\n上传\r\n` +
        `--${boundary}\r\nContent-Disposition: form-data; name="categoryId"\r\n\r\ncat_game\r\n` +
        `--${boundary}\r\nContent-Disposition: form-data; name="width"\r\n\r\n2\r\n` +
        `--${boundary}\r\nContent-Disposition: form-data; name="height"\r\n\r\n2\r\n` +
        `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="loop.gif"\r\nContent-Type: image/gif\r\n\r\n`,
    );
    const ending = new TextEncoder().encode(`\r\n--${boundary}--\r\n`);
    const payload = new Uint8Array(preface.length + gifBytes.length + ending.length);
    payload.set(preface, 0);
    payload.set(gifBytes, preface.length);
    payload.set(ending, preface.length + gifBytes.length);
    const uploaded = await worker.fetch("http://gifbox.test/api/gifs", {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": `multipart/form-data; boundary=${boundary}`,
      },
      body: payload,
    });
    const uploadedText = await uploaded.text();
    expect(uploaded.status, uploadedText).toBe(201);
    const uploadedBody = JSON.parse(uploadedText) as { gif: { id: string; source: string; gifUrl: string } };
    expect(uploadedBody.gif.source).toBe("upload");

    const media = await worker.fetch(`http://gifbox.test${uploadedBody.gif.gifUrl}`);
    expect(media.status).toBe(200);
    expect(media.headers.get("content-type")).toContain("image/gif");
    const bytes = new Uint8Array(await media.arrayBuffer());
    expect(String.fromCharCode(...bytes.slice(0, 6))).toBe("GIF89a");

    const removed = await worker.fetch(`http://gifbox.test/api/gifs/${uploadedBody.gif.id}`, { method: "DELETE", headers: auth() });
    expect(removed.status).toBe(200);
    const gone = await worker.fetch(`http://gifbox.test${uploadedBody.gif.gifUrl}`);
    expect(gone.status).toBe(404);
  });

  it("serves an empty trending shelf and refuses a refresh without the admin token", async () => {
    const empty = await worker.fetch("http://gifbox.test/api/trending");
    expect(empty.status).toBe(200);
    const body = await empty.json();
    expect(body.day).toBeNull();
    expect(body.items).toEqual([]);
    expect(body.hint).toContain("热门");

    const denied = await worker.fetch("http://gifbox.test/api/trending/refresh", { method: "POST" });
    expect(denied.status).toBe(401);

    const unconfigured = await worker.fetch("http://gifbox.test/api/trending/refresh", {
      method: "POST",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(unconfigured.status).toBe(200);
    const refreshBody = await unconfigured.json();
    expect(refreshBody.configured).toBe(false);
    expect(refreshBody.saved).toBe(false);
    expect(JSON.stringify(refreshBody)).not.toContain(token);

    const badDay = await worker.fetch("http://gifbox.test/api/trending?day=2026-02-31");
    expect(badDay.status).toBe(400);
  });

  it("holds guest GIF submissions for review and deletes rejected uploads", async () => {
    const gif = tinyGif();
    const postGif = (title: string, extra = "") => {
      const boundary = `sub-${title.length}-${extra.length}`;
      const preface = new TextEncoder().encode(
        `--${boundary}\r\nContent-Disposition: form-data; name="title"\r\n\r\n${title}\r\n` +
          `--${boundary}\r\nContent-Disposition: form-data; name="authorName"\r\n\r\n镇民甲\r\n` +
          `--${boundary}\r\nContent-Disposition: form-data; name="categoryId"\r\n\r\ncat_anime\r\n` +
          `--${boundary}\r\nContent-Disposition: form-data; name="tags"\r\n\r\n投稿\r\n` +
          (extra ? `--${boundary}\r\nContent-Disposition: form-data; name="company"\r\n\r\n${extra}\r\n` : "") +
          `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="loop.gif"\r\nContent-Type: image/gif\r\n\r\n`,
      );
      const ending = new TextEncoder().encode(`\r\n--${boundary}--\r\n`);
      const payload = new Uint8Array(preface.length + gif.length + ending.length);
      payload.set(preface, 0);
      payload.set(gif, preface.length);
      payload.set(ending, preface.length + gif.length);
      return worker.fetch("http://gifbox.test/api/submissions", {
        method: "POST",
        headers: {
          "content-type": `multipart/form-data; boundary=${boundary}`,
          "x-forwarded-for": "203.0.113.40",
        },
        body: payload,
      });
    };

    const honey = await postGif("蜜罐稿", "spam.example");
    expect(honey.status).toBe(200);
    const honeyBody = await honey.json();
    expect(honeyBody.accepted).toBe(false);

    const locked = await worker.fetch("http://gifbox.test/api/submissions");
    expect(locked.status).toBe(401);

    const queued = await postGif("待审的猫");
    expect(queued.status).toBe(201);
    const queuedBody = await queued.json();
    const pending = await worker.fetch("http://gifbox.test/api/submissions", { headers: auth() });
    const pendingBody = await pending.json();
    expect(pendingBody.submissions.map((item) => item.title)).toContain("待审的猫");
    expect(pendingBody.submissions.find((item) => item.title === "待审的猫").authorName).toBe("镇民甲");

    const hidden = await worker.fetch("http://gifbox.test/api/gifs");
    const hiddenBody = await hidden.json();
    expect(hiddenBody.gifs.map((item) => item.title)).not.toContain("待审的猫");

    const previewDenied = await worker.fetch(`http://gifbox.test/api/submissions/${queuedBody.id}/media`);
    expect(previewDenied.status).toBe(401);
    const preview = await worker.fetch(`http://gifbox.test/api/submissions/${queuedBody.id}/media`, { headers: auth() });
    expect(preview.status).toBe(200);
    expect(String.fromCharCode(...new Uint8Array(await preview.arrayBuffer()).slice(0, 6))).toBe("GIF89a");

    const notGif = await worker.fetch("http://gifbox.test/api/submissions", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": "203.0.113.40" },
      body: JSON.stringify({ title: "假的", categoryId: "cat_anime", remoteUrl: "http://example.com/a.gif" }),
    });
    expect(notGif.status).toBe(400);

    const approved = await worker.fetch(`http://gifbox.test/api/submissions/${queuedBody.id}/approve`, {
      method: "POST",
      headers: auth(),
    });
    expect(approved.status).toBe(200);
    const visible = await worker.fetch("http://gifbox.test/api/gifs");
    const visibleBody = await visible.json();
    const published = visibleBody.gifs.find((item) => item.title === "待审的猫");
    expect(published.submitted).toBe(true);
    expect(published.authorName).toBe("镇民甲");

    const doomed = await postGif("不要的稿");
    const doomedBody = await doomed.json();
    const rejected = await worker.fetch(`http://gifbox.test/api/submissions/${doomedBody.id}/reject`, {
      method: "POST",
      headers: auth(),
    });
    expect(rejected.status).toBe(200);
    const gone = await worker.fetch(`http://gifbox.test/api/submissions/${doomedBody.id}/media`, { headers: auth() });
    expect(gone.status).toBe(404);
  });

  it("lets visitors save only after the admin enables it", async () => {
    const opened = await worker.fetch("http://gifbox.test/api/settings", {
      method: "PATCH",
      headers: auth({ "content-type": "application/json" }),
      body: JSON.stringify({ allowGuestSave: true }),
    });
    expect(opened.status).toBe(200);
    const guest = await worker.fetch("http://gifbox.test/api/gifs", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        title: "访客的一张",
        categoryId: "cat_game",
        provider: "klipy",
        providerId: "guest-1",
        gifUrl: "https://cdn.example/guest.gif",
        rating: "g",
      }),
    });
    expect(guest.status).toBe(201);
    const wrong = await worker.fetch("http://gifbox.test/api/admin/session", {
      method: "POST",
      headers: { authorization: "Bearer wrong-token" },
    });
    expect(wrong.status).toBe(401);
  });
});
