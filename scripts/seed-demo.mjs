import { readFileSync } from "node:fs";
import gifenc from "gifenc";

const { GIFEncoder, applyPalette, quantize } = gifenc;

const base = process.argv[2] ?? "http://127.0.0.1:8787";

function adminToken() {
  if (process.env.ADMIN_TOKEN) return process.env.ADMIN_TOKEN.trim();
  const text = readFileSync(new URL("../.dev.vars", import.meta.url), "utf8");
  const line = text.split("\n").find((item) => item.startsWith("ADMIN_TOKEN="));
  return (line ?? "").slice("ADMIN_TOKEN=".length).trim().replace(/^"|"$/g, "");
}

function frame(width, height, paint) {
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const [r, g, b] = paint(x, y);
      const index = (y * width + x) * 4;
      data[index] = r;
      data[index + 1] = g;
      data[index + 2] = b;
      data[index + 3] = 255;
    }
  }
  return data;
}

function encode(width, height, frames, painter) {
  const encoder = GIFEncoder();
  let poster = null;
  frames.forEach((tick, index) => {
    const rgba = frame(width, height, (x, y) => painter(x, y, tick));
    const palette = quantize(rgba, 32);
    const indexed = applyPalette(rgba, palette);
    encoder.writeFrame(indexed, width, height, { palette, delay: 90, repeat: 0 });
    if (index === 0) poster = rgba;
  });
  encoder.finish();
  const still = GIFEncoder();
  const palette = quantize(poster, 32);
  still.writeFrame(applyPalette(poster, palette), width, height, { palette, delay: 100, repeat: 0 });
  still.finish();
  return { gif: encoder.bytes(), poster: still.bytes(), width, height };
}

const clips = [
  {
    category: "cat_anime",
    title: "片头红点",
    tags: "示例, 动漫",
    width: 280,
    height: 180,
    paint: (x, y, t) => {
      const cx = 70 + t * 18;
      const cy = 90 + Math.sin(t) * 36;
      const d = Math.hypot(x - cx, y - cy);
      if (d < 22) return [255, 90, 54];
      return [18 + y / 8, 14, 12];
    },
  },
  {
    category: "cat_anime",
    title: "扫描线",
    tags: "示例, 动漫",
    width: 320,
    height: 160,
    paint: (x, y, t) => {
      const scan = (t * 28) % 160;
      if (Math.abs(y - scan) < 3) return [255, 90, 54];
      return [22, 18 + (x % 40), 16];
    },
  },
  {
    category: "cat_game",
    title: "金色方块",
    tags: "示例, 游戏",
    width: 220,
    height: 280,
    paint: (x, y, t) => {
      const px = 40 + (t % 8) * 18;
      const py = 30 + t * 16;
      if (x > px && x < px + 36 && y > py && y < py + 36) return [231, 197, 106];
      return [12, 14, 16];
    },
  },
  {
    category: "cat_game",
    title: "掉落块",
    tags: "示例, 游戏",
    width: 200,
    height: 240,
    paint: (x, y, t) => {
      const col = x % 40 < 16 && (y + t * 12) % 50 < 14;
      return col ? [231, 197, 106] : [20, 16, 14];
    },
  },
  {
    category: "cat_mood",
    title: "情绪条",
    tags: "示例, 表情",
    width: 300,
    height: 170,
    paint: (x, y, t) => {
      const band = Math.floor(x / 30);
      const h = 40 + Math.abs(Math.sin(t / 2 + band)) * 90;
      if (y > 150 - h && x % 30 < 18) return [197, 214, 161];
      return [16, 18, 14];
    },
  },
  {
    category: "cat_mood",
    title: "呼吸",
    tags: "示例, 情绪",
    width: 240,
    height: 200,
    paint: (x, y, t) => {
      const radius = 28 + Math.sin(t) * 16;
      const d = Math.hypot(x - 120, y - 100);
      if (d < radius) return [197, 214, 161];
      return [14, 16, 12];
    },
  },
  {
    category: "cat_mild",
    title: "柔光",
    tags: "示例, 抽象",
    width: 220,
    height: 300,
    paint: (x, y, t) => {
      const d = Math.hypot(x - 110, y - 120 - Math.sin(t) * 20);
      if (d < 48) return [240, 176, 190];
      return [28, 16, 18];
    },
  },
  {
    category: "cat_mild",
    title: "暖色",
    tags: "示例, 抽象",
    width: 300,
    height: 190,
    paint: (x, y, t) => {
      const wave = Math.sin((x + t * 16) / 18) * 16;
      if (Math.abs(y - 95 - wave) < 10) return [240, 176, 190];
      return [24 + t, 14, 16];
    },
  },
];

const token = adminToken();
if (!token) {
  console.error("缺少 ADMIN_TOKEN。请先写进 .dev.vars。");
  process.exit(1);
}

const ticks = [0, 1, 2, 3, 4, 5, 6, 7];
for (const clip of clips) {
  const encoded = encode(clip.width, clip.height, ticks, clip.paint);
  const form = new FormData();
  form.set("title", clip.title);
  form.set("tags", clip.tags);
  form.set("categoryId", clip.category);
  form.set("width", String(encoded.width));
  form.set("height", String(encoded.height));
  form.set("file", new Blob([encoded.gif], { type: "image/gif" }), "loop.gif");
  form.set("poster", new Blob([encoded.poster], { type: "image/gif" }), "poster.gif");
  const response = await fetch(`${base}/api/gifs`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}` },
    body: form,
  });
  if (!response.ok) {
    console.error(clip.title, response.status, await response.text());
    process.exit(1);
  }
  console.log("已收入", clip.title);
}
