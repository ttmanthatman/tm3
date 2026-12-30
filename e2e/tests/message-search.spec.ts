import { PrismaClient } from "@prisma/client";
import { devices, expect, test, type BrowserContext, type Page } from "@playwright/test";
import { prepareChatLogin } from "../helpers/chat.js";
import { launchWebKitServer } from "../helpers/webkit.js";
import { E2E_ADMIN, E2E_CHANNELS } from "../seed-data.js";

test.use({ serviceWorkers: "block", timezoneId: "UTC" });

async function openSearch(page: Page) {
  await page.getByRole("button", { name: "更多管理功能", exact: true }).click();
  await page.getByRole("menuitem", { name: "查找", exact: true }).click();
  return page.getByRole("dialog", { name: "查找", exact: true });
}

async function stayLocal(page: Page) {
  await page.route("**/*", route => ["127.0.0.1", "localhost"].includes(new URL(route.request().url()).hostname)
    ? route.continue()
    : route.abort());
}

test("filters authorized chat history by date, type and favorites, and opens a result or channel", async ({ page }) => {
  const prisma = new PrismaClient();
  await page.setViewportSize({ width: 1280, height: 900 });
  const reader = { username: "message-search-reader", displayName: "查找测试成员", password: "ReadMsgTest123!" };
  const admin = await page.request.post("/api/auth/login", { data: E2E_ADMIN });
  await expect(admin).toBeOK();
  const { token } = await admin.json();
  await expect(await page.request.post("/api/admin/accounts", {
    headers: { Authorization: "Bearer " + token }, data: reader
  })).toBeOK();
  await prepareChatLogin(page, reader);
  await stayLocal(page);

  let apkId: number;
  try {
    const channel = await prisma.channel.findFirstOrThrow({ where: { isDefault: true } });
    const author = await prisma.actor.findUniqueOrThrow({ where: { username: E2E_ADMIN.username } });
    const account = await prisma.account.findUniqueOrThrow({ where: { username: reader.username } });
    const privateChannel = await prisma.channel.create({ data: { name: "查找测试私密频道", isPrivate: true } });
    const senderActorId = author.id;
    const channelId = channel.id;
    const apk = await prisma.message.create({
      data: { channelId, senderActorId, type: "file", fileName: "畅聊吧-查找验收.apk", fileSize: 22858957 }
    });
    apkId = apk.id;
    const favorite = await prisma.message.create({
      data: { channelId, senderActorId, content: "我的查找收藏", createdAt: new Date("2026-03-08T23:59:59Z") }
    });
    await prisma.messageFavorite.create({ data: { accountId: account.id, messageId: favorite.id } });
    await prisma.messageFavorite.create({ data: { accountId: author.accountId!, messageId: apk.id } });
    await prisma.message.createMany({ data: [
      { channelId, senderActorId, type: "image", fileName: "查找验收照片.png" },
      { channelId, senderActorId, type: "file", fileName: "查找验收视频.mp4" },
      { channelId, senderActorId, type: "file", fileName: "查找验收音乐.mp3", payload: { kind: "audio" } },
      { channelId, senderActorId, type: "file", fileName: "查找验收语音.m4a", payload: { kind: "voice" } },
      { channelId, senderActorId, content: "查找验收链接 https://example.test/find-link" },
      { channelId, senderActorId, content: "下一天查找验收内容", createdAt: new Date("2026-03-09T00:00:00Z") },
      { channelId: privateChannel.id, senderActorId, type: "file", fileName: "查找验收私密文件.apk" }
    ] });
  } finally {
    await prisma.$disconnect();
  }

  await page.goto("/");
  await expect(page.getByTestId("active-channel-name")).toHaveText(E2E_CHANNELS.default);
  const dialog = await openSearch(page);
  await expect(dialog.locator(".modal-head button")).toHaveCount(1);

  await dialog.getByRole("button", { name: "视频和图片", exact: true }).click();
  await expect(dialog.getByText("查找验收视频.mp4")).toBeVisible();
  await expect(dialog.getByText("查找验收照片.png")).toBeVisible();
  await expect(dialog.getByText("畅聊吧-查找验收.apk")).toHaveCount(0);

  await dialog.getByRole("button", { name: "音乐", exact: true }).click();
  await expect(dialog.getByText("查找验收音乐.mp3")).toBeVisible();
  await expect(dialog.getByText("查找验收语音.m4a")).toHaveCount(0);

  await dialog.getByRole("button", { name: "链接", exact: true }).click();
  await expect(dialog.getByText(/查找验收链接 https:/)).toBeVisible();
  await dialog.getByRole("button", { name: "收藏", exact: true }).click();
  await expect(dialog.getByText("我的查找收藏")).toBeVisible();
  await expect(dialog.getByText("畅聊吧-查找验收.apk")).toHaveCount(0);

  await dialog.getByRole("button", { name: "收藏", exact: true }).click();
  await dialog.getByRole("button", { name: "按时间区间查找" }).click();
  await dialog.getByLabel("开始日期").fill("2026-03-08");
  await dialog.getByLabel("结束日期").fill("2026-03-08");
  await dialog.getByRole("button", { name: "应用日期" }).click();
  await expect(dialog.getByText("我的查找收藏")).toBeVisible();
  await expect(dialog.getByText("下一天查找验收内容")).toHaveCount(0);
  await dialog.getByRole("button", { name: "按时间区间查找" }).click();

  await dialog.getByRole("button", { name: "频道", exact: true }).click();
  const search = dialog.getByRole("searchbox", { name: "查找内容" });
  await search.fill("查找测试私密频道");
  await expect(dialog.getByText("没有找到相关频道")).toBeVisible();
  await search.fill("第二");
  await dialog.getByRole("button", { name: E2E_CHANNELS.secondary }).click();
  await expect(page.getByTestId("active-channel-name")).toHaveText(E2E_CHANNELS.secondary);

  const reopened = await openSearch(page);
  await reopened.getByRole("button", { name: "文件", exact: true }).click();
  await expect(reopened.getByText("畅聊吧-查找验收.apk")).toBeVisible();
  await expect(reopened.getByText("查找验收私密文件.apk")).toHaveCount(0);
  await expect(reopened.getByText("查找验收视频.mp4")).toHaveCount(0);
  await reopened.getByRole("searchbox", { name: "查找内容" }).fill(".apk");
  await reopened.getByRole("button", { name: "查找", exact: true }).click();
  await reopened.getByRole("button", { name: /畅聊吧-查找验收\.apk/ }).click();
  await expect(page.getByTestId("active-channel-name")).toHaveText(E2E_CHANNELS.default);
  const card = page.locator('[data-message-id="' + apkId + '"] .file-card');
  await expect(card).toBeVisible();
  const alignment = await card.evaluate(element => {
    const icon = element.querySelector(".generic-file-icon")!.getBoundingClientRect();
    const details = element.querySelector(".file-card-details")!.getBoundingClientRect();
    const bounds = element.getBoundingClientRect();
    return { top: icon.top - bounds.top, gap: details.left - icon.right,
      centerOffset: Math.abs(icon.top + icon.height / 2 - details.top - details.height / 2) };
  });
  expect(alignment.top).toBeGreaterThanOrEqual(7);
  expect(alignment.gap).toBeGreaterThanOrEqual(8);
  expect(alignment.centerOffset).toBeLessThan(2);
  await expect(page.getByRole("button", { name: "返回查找", exact: true })).toBeVisible();
});

test("mobile WebKit keeps all categories and a single close button reachable", async ({ baseURL }, testInfo) => {
  const owned = await launchWebKitServer();
  let context: BrowserContext | undefined;
  try {
    context = await owned.browser.newContext({ ...devices["iPhone 13 Pro"], baseURL, serviceWorkers: "block" });
    await prepareChatLogin(context, E2E_ADMIN);
    const page = await context.newPage();
    await stayLocal(page);
    await page.goto("/");
    await expect(page.getByTestId("active-channel-name")).toHaveText(E2E_CHANNELS.default);
    for (const width of [360, 390]) {
      await page.setViewportSize({ width, height: 780 });
      const dialog = await openSearch(page);
      await expect(dialog.locator(".modal-head button")).toHaveCount(1);
      const group = dialog.getByRole("group", { name: "查找分类" });
      await expect(group.getByRole("button")).toHaveCount(7);
      if (width === 390) await dialog.locator(".message-search-modal").screenshot({ path: testInfo.outputPath("find-mobile.png") });
      await group.getByRole("button", { name: "按时间区间查找" }).tap();
      await expect(dialog.getByLabel("开始日期")).toBeVisible();
      await expect(dialog.getByLabel("结束日期")).toBeVisible();
      expect(await dialog.locator(".message-search-body").evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
      await dialog.getByRole("button", { name: "关闭查找" }).tap();
      await expect(dialog).toHaveCount(0);
    }
  } finally {
    await owned.close(context);
  }
});
