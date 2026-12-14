import { expect, test, type Locator } from "@playwright/test";
import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { E2E_ADMIN, E2E_CHANNELS } from "../seed-data.js";
import { focusChat } from "../helpers/chat.js";

// Two 16×16 frames, red and blue, with a half-second delay.
const gif = Buffer.from("R0lGODlhEAAQAIAAAExpcf8AACH/C05FVFNDQVBFMi4wAwEAAAAh+QQFMgAAACwAAAAAEAAQAAACDoyPqcvtD6OctNqLsz4FACH5BAUyAAAALAAAAAAQABAAgExpcQAA/wIOjI+py+0Po5y02ouzPgUAOw==", "base64");
const apng = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAACXBIWXMAAAAAAAAAAQCEeRdzAAAACGFjVEwAAAACAAAAAPONk3AAAAAaZmNUTAAAAAAAAAAQAAAAEAAAAAAAAAAAAAEAAgAAbVWenQAAABdJREFUeJxj/M9AGmAhUf2ohlENQ0gDAG4eAT3GeFBzAAAAGmZjVEwAAAABAAAAEAAAABAAAAAAAAAAAAABAAIAAPYmdEkAAAAdZmRBVAAAAAJ4nGNkYPjPQApgIUn1qIZRDUNKAwBsIAE9doNGHwAAAABJRU5ErkJggg==", "base64");

async function expectAnimation(avatar: Locator) {
  const colors = new Set<string>();
  await expect.poll(async () => {
    const screenshot = await avatar.screenshot();
    const { data, info } = await sharp(screenshot).raw().toBuffer({ resolveWithObject: true });
    const center = (Math.floor(info.height / 2) * info.width + Math.floor(info.width / 2)) * info.channels;
    if (data[center] > 200 && data[center + 2] < 30) colors.add("red");
    if (data[center] < 30 && data[center + 2] > 200) colors.add("blue");
    return colors.size;
  }, { timeout: 5_000 }).toBe(2);
}

test("头像保留 GIF、APNG 动画帧，兼容 .png 后缀", async ({ page }) => {
  await page.route("**/*", (route) => new URL(route.request().url()).hostname === "127.0.0.1"
    ? route.continue()
    : route.abort());
  await page.goto("/");
  await page.getByPlaceholder("用户名").fill(E2E_ADMIN.username);
  await page.getByPlaceholder("密码").fill(E2E_ADMIN.password);
  await page.getByRole("button", { name: "登录", exact: true }).click();
  await expect(page.getByTestId("active-channel-name")).toHaveText(E2E_CHANNELS.default);
  await focusChat(page);

  const settings = page.getByRole("dialog", { name: "个人设置" });
  const uploaded: string[] = [];
  let latestAvatarUrl = "";
  for (const sample of [
    { name: "avatar.gif", mimeType: "image/gif", buffer: gif, extension: "gif", width: 1280 },
    { name: "avatar.apng", mimeType: "application/octet-stream", buffer: apng, extension: "apng", width: 390 },
    { name: "avatar.png", mimeType: "image/png", buffer: apng, extension: "apng", width: 360 }
  ]) {
    await page.setViewportSize({ width: sample.width, height: 850 });
    const channelDrawer = page.getByRole("button", { name: /^频道(?:，|$)/ });
    if (await channelDrawer.isVisible()) await channelDrawer.click();
    await page.getByRole("button", { name: "设置", exact: true }).click();
    const upload = page.waitForResponse((response) => response.url().endsWith("/api/me/avatar") && response.request().method() === "POST");
    await settings.locator("input[type=file]").setInputFiles(sample);
    const response = await upload;
    expect(response.ok()).toBeTruthy();
    const { account: { avatarPath } } = await response.json();
    expect(avatarPath).toMatch(new RegExp(`\\.${sample.extension}$`));
    uploaded.push(`avatar:${avatarPath}`);

    latestAvatarUrl = `/avatars/${avatarPath}`;
    const asset = await page.request.get(latestAvatarUrl);
    expect(asset.headers()["content-type"]).toBe(`image/${sample.extension}`);
    expect(await asset.body()).toEqual(sample.buffer);
    const avatar = settings.locator(".account-settings-avatar img");
    await expect(avatar).toHaveAttribute("src", latestAvatarUrl);
    await expectAnimation(avatar);
    await settings.getByRole("button", { name: "关闭设置" }).click();
    if (await page.locator(".channel-pane.open").isVisible()) {
      await page.getByRole("button", { name: "关闭频道", exact: true }).click();
    }
  }

  const message = `动图头像 ${randomUUID()}`;
  await page.locator(".composer textarea").fill(message);
  await page.getByRole("button", { name: "发送", exact: true }).click();
  const messageAvatar = page.locator(".message-row").filter({ hasText: message }).locator(".presence-avatar img");
  await expect(messageAvatar).toHaveAttribute("src", latestAvatarUrl);
  await expectAnimation(messageAvatar);

  const headers = { Authorization: `Bearer ${await page.evaluate(() => localStorage.getItem("team-chat-token"))}` };
  const compression = await page.request.post("/api/admin/attachments/compress", { headers, data: { ids: uploaded } });
  expect(compression.ok()).toBeTruthy();
  expect(await compression.json()).toMatchObject({
    compressed: 0,
    skipped: 3,
    results: uploaded.map((id) => ({ id, status: "skipped", reason: "保留头像动图" }))
  });

  const invalid = await page.request.post("/api/me/avatar", {
    headers,
    multipart: { file: { name: "invalid.apng", mimeType: "image/apng", buffer: gif } }
  });
  expect(invalid.status()).toBe(400);
  expect(await invalid.json()).toMatchObject({ success: false });
});
