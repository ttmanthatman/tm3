import { randomUUID } from "node:crypto";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { E2E_ADMIN } from "../seed-data.js";

const label = "比抖音还好看";
const overviewId = "youtube:SWY1VaeMl_8";
const firstEpisodeId = "youtube:JyzgWEjTPKQ";
const featuredPath = "/api/admin/video-wall/featured";
const uploadFixture = "e2e/fixtures/landscape.mp4";

async function login(page: Page, account: { username: string; password: string }) {
  await page.goto("/");
  await page.getByPlaceholder("用户名").fill(account.username);
  await page.getByPlaceholder("密码").fill(account.password);
  await page.getByRole("button", { name: "登录", exact: true }).click();
  await expect(page.getByTestId("active-channel-name")).toBeVisible();
}

async function authHeaders(request: APIRequestContext, account: { username: string; password: string }) {
  const response = await request.post("/api/auth/login", { data: account });
  expect(response.ok()).toBe(true);
  return { Authorization: `Bearer ${(await response.json()).token}` };
}

async function openWall(page: Page) {
  await page.getByRole("button", { name: "打开图书室", exact: true }).click();
  await expect(page.getByRole("menuitem", { name: "书架", exact: true })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "查经", exact: true })).toBeVisible();
  await page.getByRole("menuitem", { name: label, exact: true }).click();
  const dialog = page.getByRole("dialog", { name: label, exact: true });
  await expect(dialog.getByRole("button", { name: /全解读/ })).toBeVisible();
  return dialog;
}

test("video wall publishes links and seekable uploads across responsive layouts", async ({ page, request }) => {
  test.slow();
  await page.setViewportSize({ width: 1280, height: 850 });
  await login(page, E2E_ADMIN);
  const wall = await openWall(page);
  await expect(wall.getByRole("button", { name: /第 31 封.*他看见了基督/ })).toBeAttached();
  await expect(wall.getByRole("listitem")).toHaveCount(32);
  const featured = wall.locator("li.featured");
  await expect(featured.getByRole("button")).toHaveAttribute("data-video", overviewId);

  const linkTitle = `外部视频 ${randomUUID().slice(0, 6)}`;
  await wall.getByRole("button", { name: "添加视频", exact: true }).click();
  await wall.getByLabel("视频标题").fill(linkTitle);
  await wall.getByRole("textbox", { name: "视频链接" }).fill("https://example.com/watch/video-wall");
  await wall.getByRole("button", { name: "添加到视频墙" }).click();
  await expect(wall.getByRole("link", { name: new RegExp(linkTitle) })).toHaveAttribute("href", "https://example.com/watch/video-wall");

  const title = `上传视频 ${randomUUID().slice(0, 6)}`;
  await wall.getByRole("button", { name: "添加视频", exact: true }).click();
  await wall.getByRole("radio", { name: "上传文件" }).check();
  await wall.getByLabel("视频标题").fill(title);
  await wall.getByLabel("视频文件").setInputFiles(uploadFixture);
  const upload = page.waitForResponse(response => response.request().method() === "PUT" && response.url().includes("/api/admin/video-wall/upload/"));
  await wall.getByRole("button", { name: "添加到视频墙" }).click();
  const response = await upload;
  expect(response.ok(), await response.text()).toBe(true);
  const { entry } = await response.json();
  const uploaded = wall.getByRole("button", { name: title, exact: true });
  await expect(uploaded).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(wall).toBeHidden();
  await page.reload();
  await openWall(page);
  for (const width of [360, 390, 1280]) {
    await page.setViewportSize({ width, height: 850 });
    const panel = await wall.locator(".video-wall-modal").boundingBox();
    expect(panel).toBeTruthy();
    expect(panel!.x).toBeGreaterThanOrEqual(0);
    expect(panel!.x + panel!.width).toBeLessThanOrEqual(width);
    await expect(wall.getByRole("button", { name: "关闭视频墙" })).toBeInViewport();
    await expect(wall.getByRole("button", { name: "设置大卡", exact: true })).toBeInViewport();
    await expect(wall.getByRole("button", { name: "添加视频", exact: true })).toBeInViewport();
  }
  await uploaded.click();
  const video = wall.locator("video");
  await expect(video).toBeVisible();
  await expect.poll(() => video.evaluate(element => (element as HTMLVideoElement).readyState)).toBeGreaterThanOrEqual(2);
  const src = await video.getAttribute("src");
  const range = await request.get(src!, { headers: { Range: "bytes=0-31" } });
  expect(range.status()).toBe(206);
  expect(range.headers()["content-range"]).toMatch(/^bytes 0-31\/\d+$/);
  expect((await range.body()).length).toBe(32);
  expect((await request.get(`/api/video-wall/${entry.id}/video`)).status()).toBe(401);
  await wall.getByRole("button", { name: "返回视频墙" }).click();
  await expect(uploaded).toBeFocused();

  await page.setViewportSize({ width: 360, height: 850 });
  await wall.getByRole("button", { name: "设置大卡", exact: true }).click();
  const choice = wall.getByRole("combobox", { name: "大卡视频" });
  await expect(choice).toHaveValue(overviewId);
  await choice.selectOption(entry.id);
  await wall.getByRole("button", { name: "保存大卡", exact: true }).click();
  await expect(featured.getByRole("button", { name: title, exact: true })).toBeFocused();
  await expect(wall.getByRole("button", { name: /全解读/ }).locator("img")).toHaveAttribute("src", /screwtape-cover/);

  await page.setViewportSize({ width: 1280, height: 850 });
  await page.reload();
  await openWall(page);
  await expect(featured.getByRole("button")).toHaveAttribute("data-video", entry.id);
  await expect(wall.getByRole("listitem")).toHaveCount(34);
});

test("a member can watch, and only administrators can add validated videos", async ({ page, request }) => {
  const admin = await authHeaders(request, E2E_ADMIN);
  const account = { username: `wall-${randomUUID().slice(0, 8)}`, password: "VideoWallTest123!", displayName: "视频墙读者" };
  expect((await request.post("/api/admin/accounts", { headers: admin, data: account })).ok()).toBe(true);
  const member = await authHeaders(request, account);
  const link = { title: "测试视频", url: "https://example.com/watch" };
  const id = randomUUID();
  const uploadPath = `/api/admin/video-wall/upload/${id}`;
  const invalidFixture = { name: "invalid.mp4", mimeType: "video/mp4", buffer: Buffer.from("plain text") };
  expect((await request.post("/api/admin/video-wall/link", { headers: member, data: link })).status()).toBe(403);
  expect((await request.put(uploadPath, { headers: member, multipart: { title: link.title, video: invalidFixture } })).status()).toBe(403);
  expect((await request.put(featuredPath, { data: { id: overviewId } })).status()).toBe(401);
  expect((await request.put(featuredPath, { headers: member, data: { id: overviewId } })).status()).toBe(403);
  expect((await request.put(featuredPath, { headers: admin, data: { id: randomUUID() } })).status()).toBe(404);
  const feature = await request.put(featuredPath, { headers: admin, data: { id: firstEpisodeId } });
  expect(feature.ok()).toBe(true);
  expect(await feature.json()).toEqual({ featuredId: firstEpisodeId });
  expect((await request.post("/api/admin/video-wall/link", { headers: admin, data: { ...link, url: "ftp://example.com/video" } })).status()).toBe(400);
  expect((await request.put(uploadPath, { headers: admin, multipart: { title: link.title, video: invalidFixture } })).status()).toBe(400);

  await login(page, account);
  const wall = await openWall(page);
  await expect(wall.getByRole("button", { name: "添加视频", exact: true })).toHaveCount(0);
  await expect(wall.getByRole("button", { name: "设置大卡", exact: true })).toHaveCount(0);
  await expect(wall.locator("li.featured").getByRole("button")).toHaveAttribute("data-video", firstEpisodeId);
  await wall.getByRole("button", { name: /全解读/ }).click();
  await expect(wall.locator("video")).toBeVisible();
  await expect(wall.getByRole("link", { name: /在 YouTube 打开/ })).toHaveAttribute("href", "https://www.youtube.com/watch?v=SWY1VaeMl_8");
});
