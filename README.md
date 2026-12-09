# GIF小镇

一个中文 GIF 收藏站。可以搜索公开图库、在浏览器里把视频收成 GIF，再按四个分类放进小镇。首页每天展示一批不超过 PG-13 的热门 GIF。

分类是：**动漫**、**游戏**、**性质**（表情、情绪、反应，名字可以在管理页改）、**轻度色情**。轻度这一档只准备收擦边内容，例如泳装和性感造型，不收露骨画面。它默认藏着，第一次进入要在浏览器里确认满 18 岁；缩略图先是糊的，点一下才显示。

网上搜到的 GIF 只保存外链和标题、标签、分类。自己转出来的 GIF 存在 Cloudflare KV。服务器不做转码。

## 本地运行

需要 Node.js 22+。

```bash
npm install
cp .dev.vars.example .dev.vars
npm run db:migrate
npm run dev
```

打开 Wrangler 打印的本地地址（一般是 `http://127.0.0.1:8787`）。

`.dev.vars` 不会进仓库。搜索密钥可以留空，搜索页会说明怎么申请，而不是报一堆错误。要能收藏、删除、改分类，需要填 `ADMIN_TOKEN`。

跑测试和类型检查：

```bash
npm test
npm run typecheck
```

可选：本地塞几张生成的示例动图，方便看瀑布流。先开着 `npm run dev`，再在另一个终端执行：

```bash
node scripts/seed-demo.mjs
```

脚本只读取本机 `.dev.vars` 里的 `ADMIN_TOKEN`，不会把它打出来。

## 要配置的 secret

| 名称 | 作用 | 不填会怎样 |
| --- | --- | --- |
| `GIPHY_API_KEY` | GIPHY 搜索 | 搜索页这个来源显示申请说明 |
| `KLIPY_API_KEY` | KLIPY 搜索 | 同上，两个来源可以切换 |
| `ADMIN_TOKEN` | 删除、改分类、开关访客收藏，以及默认情况下的收藏 | 写入接口返回「还没有配置」，浏览和本地转 GIF 仍可用 |

本地写在 `.dev.vars`。部署后用下面的命令，从终端输入，不要写进命令参数，也不要提交：

```bash
npx wrangler secret put GIPHY_API_KEY
npx wrangler secret put KLIPY_API_KEY
npx wrangler secret put ADMIN_TOKEN
```

## 免费搜索密钥

Tenor API 已于 **2026-06-30** 关闭，新客户在 2026 年 1 月起就不能注册了，所以这里不接 Tenor。

### GIPHY

1. 打开 [GIPHY Developers](https://developers.giphy.com/dashboard/) 并登录。
2. 选 Create an API Key，平台选 Web。
3. 新 key 是 beta key，免费，大约 **每小时 100 次**。生产额度要另外申请，那是付费的，这个项目用不到。
4. 把 key 放到 `GIPHY_API_KEY`。

搜索走 `https://api.giphy.com/v1/gifs/search`。GIPHY 文档希望浏览器直接调用；本站改由 Worker 代理，是为了不把 key 放进页面。如果对方拒绝数据中心 IP，这是已知限制。

### KLIPY

1. 打开 [KLIPY Partner Panel](https://partner.klipy.com/) 注册。
2. Add Platform，再生成测试 key。测试档大约 **每小时 100 次**。
3. 把 key 放到 `KLIPY_API_KEY`。

搜索走 Tenor 兼容的 `https://api.klipy.com/v2/search`。页面上会保留 “Powered by GIPHY / KLIPY” 的署名。

## 分级

搜索**不会**关掉平台自己的过滤，也没有“全部放开”的开关。

| 状态 | GIPHY `rating` | KLIPY `contentfilter` |
| --- | --- | --- |
| 默认 | `pg-13` | `low`（G / PG / PG-13） |
| 确认 18+ 并打开「放到 R 级」 | `r` | `off`（按官方对照，最高到 R） |

KLIPY 的 `high` 是最严的 G 级，不是更露骨。代码里写死了只允许上表这两个值，调用方带 `rating` 或 `contentfilter` 会被忽略。返回结果里如果带了超过上限的分级（例如 `x`），会被丢掉。收藏接口也不接受 `x` 这类分级。

「轻度色情」分类 `slug` 固定为 `mild`，敏感标记不能从管理页关掉。年龄确认存在这台浏览器的 `localStorage`（`gifbox.age`），可以在侧栏退出。这是界面上的门槛，不是账号系统：直接请求接口时，`mature=1` 最多仍停在 R。

## 部署到 Cloudflare 免费档

只用 Workers、静态资源和 D1、KV。不用 R2（R2 需要绑卡）。`wrangler.toml` 里的 `database_id` 和 KV `id` 是占位符，部署前换成你自己创建出来的 id，不要提交真实密钥。

```bash
npm install
npx wrangler login
npx wrangler d1 create gifbox
npx wrangler kv namespace create GIF_BLOBS
```

把返回的 id 填进 `wrangler.toml` 的 `database_id` 和 KV `id`。然后：

```bash
npm run db:migrate:remote
npx wrangler secret put ADMIN_TOKEN
npx wrangler secret put GIPHY_API_KEY
npx wrangler secret put KLIPY_API_KEY
npm run deploy
```

还没准备好的搜索 key 可以先不设置。`npm run deploy` 会先打包前端再发布。密钥只放在 `.dev.vars` 或 `wrangler secret`，不要写进 git。Worker 名称保持 `gifbox`，不要改，免得发布成另一个 Worker。

已经在线上的站点要再跑一次远程迁移，Cron 会跟着这次 deploy 生效：

```bash
npm run db:migrate:remote
npm run deploy
```

首次上线后如果不想等到第二天早上，用管理口令调用：

```bash
curl -X POST -H "Authorization: Bearer <ADMIN_TOKEN>" https://<你的域名>/api/trending/refresh
```

也可以在管理页点「立即刷新」。

## 今日热门

`wrangler.toml` 里的 Cron 是 `0 0 * * *`，也就是每天 **00:00 UTC / 北京时间 08:00**。到点后 Worker 用 **一次** GIPHY trending 请求，只要 `rating=pg-13`（不超过 PG-13），丢掉更高分级和重复项，把外链和元数据写进 D1 的 `trending_days` / `trending_items`。不会写进「轻度色情」，也不转存文件。

当天还没有记录时，首页显示最近一天，并说明正在回退。接口：

- `GET /api/trending` 最近一天，或今天（如果已经有）
- `GET /api/trending?day=YYYY-MM-DD` 往日归档
- `POST /api/trending/refresh` 需要 `ADMIN_TOKEN`

访客能不能收藏：默认不能。解锁管理页后可以打开「访客收藏」。打开之后，别人也能往 KV 里写 GIF，请只在你信得过的范围里开。

## 限制

- 自己转的 GIF 最大 **8 MB**（KV 单值上限是 25 MiB，留出余量）。预览图最大 400 KB。原视频最大 **40 MB**，最长截 **10 秒**，最多 **120 帧**，宽度最多 **480**。转码在浏览器里用 canvas 和 [gifenc](https://github.com/mattdesl/gifenc) 完成，不使用 ffmpeg.wasm。
- 浏览器解不了的编码（一部分 mov）会提示换 mp4 或 webm。
- KV 免费档大约每天 **1000 次写**、**10 万次读**、**1 GB** 存储。每次上传是 GIF 加一张预览，算两次写。
- GIPHY / KLIPY 的免费测试 key 大约每小时 100 次。搜索结果在边缘缓存约 60 秒。每日热门固定只打 1 次 trending，每次最多 12 张。
- 外链 GIF 依赖对方 CDN。对方防盗链或删文件时，收藏页会裂图；本站没有把文件再存一份。
- 年龄确认只在浏览器本地。不要把这个站当成内容审核系统。露骨内容不要往里放，管理员可以删。

## 目录

- `src/index.ts`：Worker API
- `src/client`：界面，构建到 `public/app.js`（不提交）
- `migrations/0001_init.sql`：D1 表和四个默认分类
- `migrations/0002_trending.sql`：每日热门
- `migrations/0003_submissions.sql`：投稿审核队列，以及收藏上的投稿人昵称

## 投稿

访客不用登录就能投稿：上传 GIF（最大 8 MB，存 KV）、粘贴 https GIF 链接（只存外链），或在视频转 GIF 页把结果送审。要填标题和分类，标签和昵称可选。轻度色情同样进审核，页面写明禁止露骨色情和未成年人内容。

稿子默认不公开。管理页「投稿审核」可以预览、改分类、通过或拒绝。通过后才进收藏库，卡片带「投稿」和昵称。拒绝会删掉 KV 里的文件。

防滥用：按 IP 的哈希每小时最多 10 条，待审核最多 80 条，上传要有 GIF 魔数（GIF87a / GIF89a），表单里有一个蜜罐字段 `company`。

待审核列表给以后做通知用，要管理口令：

```bash
curl -H "Authorization: Bearer <ADMIN_TOKEN>" https://<你的域名>/api/submissions
```

已经在线上的话，再迁移一次再部署：

```bash
npm run db:migrate:remote
npm run deploy
```
- `public`：HTML、样式、安全响应头
