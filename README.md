# Team Chat

> 自己搭、自己管、自己玩。给个人、家庭、朋友、学习搭子和小团队准备的自托管聊天室。

![Version](https://img.shields.io/github/package-json/v/ttmanthatman/tm3?label=version&color=5f8d4e)
![Node](https://img.shields.io/badge/Node.js-22%2B-339933)
![License](https://img.shields.io/badge/license-GPL--3.0--only-blue)

![Team Chat：自己的聊天室，自己做主](docs/images/posters/self-host-desktop.png)

Team Chat 不是“只能发两句话”的聊天 Demo。它有公开频道、私密频道、一对一私聊、图片、文件、语音、视频、回复、收藏、置顶、浏览器通知、消息特效、音乐曲库、歌谱、同步歌词、主题和完整管理后台，而且手机和电脑都能舒服地用。

最重要的是：服务、账号和数据都在你自己的服务器上。几个人可以用，几十人的小团体也可以用；不需要先学会一堆运维黑话。

## 在线演示

访问 [demo.xiaogushi.us](https://demo.xiaogushi.us) 可以直接体验当前版本。演示站使用 20 个虚构用户和专门制作的示例内容，不包含正式站的用户资料或聊天记录；登录凭据由维护者单独提供，不写入公开仓库。

建议先进入“功能问答”频道：里面用一问一答的方式介绍了消息撤回与点赞、代祷卡片、推送通知、音乐与歌谱、良友节目、圣经阅读和查找、动态背景、置顶消息、AI 助手、私聊与小群等功能。其他频道还准备了图片、文件、语音、视频、歌曲引用、经文展开、回复、置顶以及全部消息特效，方便按真实聊天流程逐项体验。

## 先看一眼

以下界面来自运行最新 `main` 版本的 Demo 环境，展示数据均为专门制作的示例内容。

![桌面端总览：频道、聊天区和成员](docs/images/screenshots/annotated/desktop-overview.png)

1. 左边是公开频道、私密频道、私聊和收藏夹。
2. 中间是消息流，文字、媒体、回复和卡片都待在一起。
3. 右边能看到频道成员、在线状态和虚拟角色。
4. 顶部入口可打开曲库、歌谱、持续跟进卡片和频道设置。

手机端没有把桌面版硬塞进窄屏，而是把频道、聊天和成员拆成顺手的单列操作：

<p align="center">
  <img src="docs/images/screenshots/annotated/mobile-overview.png" alt="手机端聊天室总览与标注" width="390">
</p>

## 它到底能干什么

### 频道和私聊：该热闹时热闹，该安静时安静

- 公开频道适合大厅、公告和随手聊。
- 私密频道只让指定成员进入，历史消息也按权限保护。
- 一对一私聊不会混进公共频道；从列表关闭只影响自己，不会顺手删掉历史。
- 支持频道图标、说明、成员管理、置顶消息和按频道静音。
- 在线状态、输入中提示、未读提醒和浏览器推送都是实时的。

### 消息：能打字，也能整活

文字支持安全的 Markdown 和链接预览，还可以发送图片、普通文件、音频、视频和语音。语音会显示波形、时长、进度和未收听状态；上传失败也能直接重试。

![图片、文件、语音、视频与回复](docs/images/screenshots/annotated/desktop-media.png)

1. 图片可直接预览，点开后能缩放和拖动。
2. PDF、Office、文本等常见文件会显示对应图标。
3. 语音带波形、进度、时长和已读状态。
4. 视频和音频可以留在聊天流里直接打开。
5. 点按或长按消息即可回复，引用关系一眼能看懂。

日常操作也没少：

- 输入 `@` 选择成员，被点名的人会收到可定位的提醒。
- 点赞和收藏可以把重要内容从滚滚消息里捞回来。
- 自己的消息在允许时间内可以撤回，管理员也能批量整理记录。
- 接龙消息适合报名、值班、拼单和清单，不用再手工复制上一条。
- 管理员可以从多条消息整理出频道置顶，普通成员也可以被单独授权维护置顶。

### 11 种消息特效

在输入框敲 `/` 就能看到命令，不用死记。特效会跟着消息一起保存，别人看到的不是“你本地自嗨”。

![斜杠命令与消息特效](docs/images/screenshots/annotated/desktop-effects.png)

1. `/闪动`、`/流光`、`/震动`：让重点消息真的有重点。
2. `/飞机`、`/跑马灯`、`/光芒万丈`：适合庆祝、提醒和气氛组。
3. `/水波`、`/水滴`：手机倾斜或桌面鼠标划过时还能互动。
4. `/下雨`：整个聊天区下一场 15 秒的大雨。
5. `/哎呀`：文字会掉下来、碰撞、堆叠，再点一下还能归位。

### 曲库、歌谱和同步歌词

音乐不是聊天框边上的一个孤零零播放键。频道可以维护完整播放列表，支持搜索、排序、循环和热度；歌曲可以配多页歌谱，并用 LRC 或 SRT 显示同步歌词。

![音乐播放列表与频道播放器](docs/images/screenshots/annotated/desktop-music.png)

1. 频道顶部可以播放上一首、下一首并切换循环方式。
2. 播放列表支持搜索和手动排序。
3. 当前歌曲会高亮，曲目也可以直接提到聊天里。
4. 有歌谱的歌曲可打开多页图片谱。
5. 增强歌词会跟随播放进度显示，不挡住正常聊天。

<p align="center">
  <img src="docs/images/screenshots/annotated/mobile-music.png" alt="手机端曲库与标注" width="390">
</p>

### 持续跟进卡片

有些事情不是发完一句话就结束。内置的 `/代祷` 卡片可以记录状态、参与者、次数和最新动态；更新后会重新回到消息流顶部，同时保留原有统计。频道里也有单独的集中视图，适合长期事项。需要时还可以开启 AI，只推荐相关出处并使用内置文本库展开原文；AI 密钥只保存在服务端。

<p align="center">
  <img src="docs/images/screenshots/annotated/mobile-cards.png" alt="手机端持续跟进卡片与标注" width="390">
</p>

### 外观：别让自己的站看起来像租来的

- 内置多套明暗主题，管理员还能调整按钮、面板、文字和消息气泡颜色。
- 聊天壁纸支持填满、适合、拉伸和平铺。
- 多层卷轴背景会随着消息滚动，速度、顺序和位置都能调。
- 登录页的图标、标题、副标题、背景和表单位置可以独立设置。
- 手机安全区、软键盘、Safari 底栏和“添加到主屏幕”都做了适配。

![主题与外观设置](docs/images/screenshots/annotated/desktop-settings.png)

1. 普通成员可设置主题、通知和自己的使用偏好。
2. 管理员可进入外观编辑器调整整站视觉。
3. 图片和主题先预览、后保存，不会点一下就把全站改花。

### 后台：管理员不需要直接改数据库

![管理后台总览](docs/images/screenshots/annotated/desktop-admin.png)

1. 创建用户、改显示名、重置密码和分配管理员权限。
2. 创建公开或私密频道，管理成员、图标和历史可见范围。
3. 搜索、删除或清空消息，整理置顶和附件资源。
4. 查看登录记录，导入导出数据，下载用户附件。
5. 识别丢失文件、压缩图片、批量清理不再需要的资源。
6. 查看当前版本和更新记录，并按部署配置执行更新。

## 五分钟上手

### 1. 建账号和频道

用管理员账号登录，打开右上角设置进入管理后台。先创建成员，再创建频道；私密频道记得把成员加入进去。大厅一类的公共频道可以留给所有人。

### 2. 发消息

- 直接输入文字并回车发送。
- 点输入框旁的 `+` 发送图片、文件、音频或视频。
- 点麦克风录语音。
- 输入 `@` 找人，输入 `/` 看全部命令。
- 点按手机消息、长按桌面消息可以回复；消息菜单里还能点赞、收藏、撤回或管理。

### 3. 开启通知

点顶部铃铛或进入个人设置，允许浏览器通知，然后发一条测试通知。每台设备都要单独授权；不想被某个频道吵到，可以只静音那个频道。

### 4. 加音乐和歌谱

进入目标频道，打开顶部音乐入口。管理员上传音频后可以调整顺序、补充歌谱图片和同步歌词。普通成员可播放、切歌、查看歌谱并把歌曲带进聊天。

### 5. 先做一次备份

账号、频道和消息在数据库里，上传文件在 `STORAGE_ROOT` 指向的目录里。真正能恢复的备份必须同时包含数据库、存储目录和 `.env`；只复制源码不算备份。

## 一键部署到 VPS

建议准备一台全新的 Ubuntu 或 Debian VPS。要使用 HTTPS，先把自己的域名解析到服务器。

```bash
curl -fsSL https://raw.githubusercontent.com/ttmanthatman/tm3/main/scripts/deploy-vps.sh -o deploy-vps.sh
sudo env DOMAIN=chat.example.com EMAIL=you@example.com bash deploy-vps.sh
```

脚本会自动安装 Node.js 22、MySQL、Nginx、PM2、ffmpeg 和编译工具，创建数据库与密钥，构建应用，启动服务并配置 HTTPS。最后会输出初始管理员信息，请立刻保存并修改密码。

暂时没有域名，也可以先用服务器 IP 和 HTTP：

```bash
curl -fsSL https://raw.githubusercontent.com/ttmanthatman/tm3/main/scripts/deploy-vps.sh -o deploy-vps.sh
sudo bash deploy-vps.sh
```

常用命令：

```bash
pm2 status team-chat
pm2 logs team-chat
pm2 restart team-chat --update-env
```

### 部署后别漏掉这几件事

- 修改管理员密码，关闭不需要的公开注册。
- 确认 `.env`、数据库和存储目录不会被 Web 服务器直接访问。
- 为数据库与存储目录安排定时备份，并实际试恢复一次。
- 开启 HTTPS 后再启用浏览器推送通知。
- 更新前先备份；更新后检查登录、发消息、上传和通知。

### 专用演示站

演示模式内置在主程序中，但默认完全关闭：普通部署不会请求 GitHub、下载演示数据或加载演示管理界面。新建专用演示站时，在部署命令中增加 `DEMO_MODE=1`：

```bash
sudo env DOMAIN=demo.example.com EMAIL=you@example.com DEMO_MODE=1 bash deploy-vps.sh
```

已经部署好的服务器，在项目目录中运行一次下面的命令即可写入服务器设置，并在使用 PM2 时自动重启正确的应用：

```bash
npm run demo:enable
```

启用后，管理员可在“数据与系统 → 演示模式”中检查 GitHub 演示数据、首次载入或一键复位。演示包按需下载，包含演示账号、频道、消息、互动、媒体、聊天壁纸、卷轴素材和登录背景；数据库密码、JWT、推送密钥与 AI API Key 不会从 GitHub 导入。关闭入口可运行 `npm run demo:disable`。制作演示包、发布和维护触发条件见 [演示模式维护文档](docs/demo-mode.md)。

## 手动安装与开发

环境要求：Node.js 22+、MySQL 兼容数据库，以及用于语音转码的 `ffmpeg`。

```bash
git clone https://github.com/ttmanthatman/tm3.git
cd tm3
npm install
cp .env.example .env
```

编辑 `.env`，至少设置数据库连接、JWT 密钥、管理员初始密码和存储目录，然后初始化并启动：

```bash
npm run prisma:generate
npm run prisma:migrate
npm run build
npm start
```

开发模式：

```bash
npm run dev
```

Codex、Zcode 跨设备开发共用仓库内的 `AGENTS.md` 和[开发流程](docs/development-workflow.md#codex-与-zcode-跨设备协作)。`npm run dev:status` 查看当前分支及本地缓存的同步状态；新任务开工或接收另一端的代码时，在干净且已配置上游的分支运行 `npm run dev:sync`，只允许安全快进。交接时附分支、提交号、远端状态与验证结果；提交、推送和部署仍分别按授权执行。

### 数据库迁移

`prisma/migrations/0_init/migration.sql` 是当前完整 schema 的初始基线。修改 `prisma/schema.prisma` 时，在一次性开发数据库上同时创建新迁移：

```bash
npx prisma migrate dev --name <change-name>
```

不要修改或删除已经提交的 migration。长期保存数据的测试站和正式站只运行 `npm run prisma:migrate`（即 `prisma migrate deploy`），不要使用 `prisma db push` 更新。

既有数据库首次接入 Prisma Migrate 前，必须先完成数据库与存储备份，并用 `prisma migrate diff` 确认数据库结构与当前 baseline 完全一致。确认没有 schema 差异后，才可以执行：

```bash
npx prisma migrate resolve --applied 0_init
npm run prisma:migrate
```

迁移本身可在全新的本机临时库中验证。脚本只接受 localhost 上精确命名为 `tm3_migration_verify` 的空 MySQL 数据库：

```bash
MIGRATION_VERIFY_RUN=1 \
DATABASE_URL='mysql://<user>:<password>@127.0.0.1:3306/tm3_migration_verify' \
npm run test:migrations
```

开发过程中可按当前 Git 改动选择快速检查；需要覆盖相对远端主分支的全部改动时可指定基线：

```bash
npm run verify:changed
npm run verify:changed -- --base origin/main
# 只预览检查计划，不运行检查
npm run verify:changed -- --dry-run --quiet
# 已显式暂存本次完整改动时，排除无关未跟踪文件的影响
npm run verify:changed -- --staged --quiet
```

该命令会列出检测到的文件、领域和将运行的命令；遇到验证基础设施、依赖、锁文件、TypeScript/构建配置、工作流或无法安全分类的关键文件时，会自动回退到完整验证。`--staged` 要求已跟踪文件与暂存区一致，且不能与 `--base` 同用；检查仍在当前工作目录执行。没有选中检查时不会报告通过。完整日志保留在系统临时目录，失败只打印相关尾部。

普通低风险本地提交按[开发流程](docs/development-workflow.md)完成相关检查和必要构建即可。高风险改动、推送、发布准备和 CI 运行：

```bash
npm run verify:full
```

需要只运行一类测试时，可使用 `npm run test:client`、`npm run test:server`、`npm run test:shared`、`npm run test:scripts` 或 `npm run test:service-worker`。`npm run test:all` 会验证分类后恰好运行每个测试文件一次；旧的 `test:ui-logic` 和 `test:security` 命令保留为兼容入口。

关键浏览器流程使用独立 MySQL 和 Chromium 运行。推荐用 Docker 启动、等待并自动清理专用数据库容器：

```bash
npx playwright install chromium
npm run test:e2e:local
```

该命令每次都会强制重建名为 `tm3_e2e` 的一次性测试数据库，seed 固定的测试管理员与频道，测试结束后关闭数据库、服务端和前端进程并删除容器卷。此处的 `db push --force-reset` 只允许用于该受保护的一次性 E2E 数据库，绝不能用于测试站、正式站或其他长期数据库。测试脚本只接受本机 MySQL 和精确的 `tm3_e2e` 数据库名，不读取 `.env` 或生产 Secret。已有本地 MySQL 时，也可以自行创建专用数据库和账号后运行：

```bash
E2E_DATABASE_URL='mysql://<user>:<password>@127.0.0.1:3306/tm3_e2e' npm run test:e2e
```

失败时才保留截图、trace 和视频，连同 HTML 报告写入忽略的 `output/e2e/`。重复运行会先重置数据库，不受上一次遗留数据影响。

测试站的非破坏性浏览器检查与本地 E2E 完全分开：凭证只可放在被 Git 忽略且权限为 `600` 的 `.env.remote-e2e.local`，并且只允许专用账号、专用频道和精确批准的测试站域名。运行 `npm run test:e2e:remote` 前，脚本会拒绝任何其他 hostname、账号或频道；它不会 reset、seed 或直接清理数据库。失败产物仅写入忽略的 `output/e2e-remote/`。

更详细的模块地图和回归检查见 [开发索引](docs/development-index.md)。

## 发布维护

普通功能 PR 只把用户可见说明添加到 `CHANGELOG.md` 顶部的 `Unreleased`，不要修改版本号或正式版本记录。随时可运行以下命令检查 package、应用元数据、正式变更记录、README 徽章和 Service Worker 缓存版本源是否一致：

```bash
npm run check:release
```

正式发布需要核对上次版本以来的每个提交。先确认 `Unreleased` 已整理好，并在干净工作区按[开发流程](docs/development-workflow.md#验证选择)生成核对模板。将示例版本替换为高于当前版本的合法 SemVer。

```bash
release_version=2.17.3
npm run release:prepare -- "$release_version" --review-template output/release-review.json
```

在核对文件中为每个提交填写匹配的 `Unreleased` 条目或具体的省略理由，然后用同一文件预览和准备发布。

```bash
npm run release:prepare -- "$release_version" --dry-run --review output/release-review.json
npm run release:prepare -- "$release_version" --review output/release-review.json
```

正式命令同步 npm 版本文件、应用发布元数据和 Changelog，再运行一致性检查。核对 diff 并运行 `npm run verify:full` 后，由维护者另行执行已授权的提交、打 tag、推送、部署或创建 GitHub Release。

## 配置速查

| 变量 | 用途 |
| --- | --- |
| `DATABASE_URL` | MySQL 连接地址 |
| `JWT_SECRET` | 登录令牌签名密钥，务必使用长随机值 |
| `DEFAULT_ADMIN_PASSWORD` | 首次初始化管理员密码 |
| `STORAGE_ROOT` | 上传、头像、歌谱和外观资源的存储目录 |
| `CORS_ORIGINS` | 允许访问 API 的站点来源 |
| `WECHAT_RELAY_NAS_ACCESS_URL` | 可选的 NAS 微信虚拟机访问页；只在管理员微信转发页面显示，用于检查和操作官方微信 |
| `PUSH_NOTIFICATIONS_ENABLED` | 是否允许发送 Web Push |
| `VAPID_SUBJECT` / `VAPID_*_KEY` | 浏览器推送配置 |
| `AI_SETTINGS_SECRET` | 可选 AI 配置的加密密钥 |
| `UPDATE_REPO_URL` / `UPDATE_BRANCH` | 应用内更新来源 |
| `UPDATE_RESTART_MODE` | 更新后使用 `pm2`、自定义命令或不自动重启 |
| `DEMO_MODE` | 是否在服务器端开放按需演示数据载入与复位，默认关闭 |
| `DEMO_MANIFEST_URL` | 可选的 GitHub 演示数据清单地址；通常无需设置 |

完整示例见 [.env.example](.env.example)。生产环境不要把 `.env`、数据库、上传文件、服务器地址或内部部署说明提交到仓库。

## 海报素材

仓库附带 3 个主题，每个主题都有桌面横屏 `1920×1080` 和手机竖屏 `1080×1920` 两种版本，没有方形裁切。

| 自己的聊天室，自己做主 | 消息，不必一本正经 | 聊天、曲库、后台，一套就够 |
| --- | --- | --- |
| [横屏](docs/images/posters/self-host-desktop.png) · [竖屏](docs/images/posters/self-host-mobile.png) | [横屏](docs/images/posters/expressive-chat-desktop.png) · [竖屏](docs/images/posters/expressive-chat-mobile.png) | [横屏](docs/images/posters/music-control-desktop.png) · [竖屏](docs/images/posters/music-control-mobile.png) |

![消息玩法横屏海报](docs/images/posters/expressive-chat-desktop.png)

![音乐与后台横屏海报](docs/images/posters/music-control-desktop.png)

## 数据、安全和开源许可

- 密码使用哈希保存；管理员看不到成员原密码，只能重置。
- 文本内容会在服务端清洗，上传路径和资源访问都有权限检查。
- AI、推送和更新相关密钥只应保存在服务端环境变量或加密设置中。
- 运行时数据不要进 Git；发布前可运行 `npm run check:public-tree` 自检。
- 本项目以 [GPL-3.0-only](LICENSE) 发布。修改并向他人提供服务前，请先了解许可证义务。

想要一个只属于自己那群人的聊天地方？把它搭起来，然后慢慢折腾成你们喜欢的样子。
