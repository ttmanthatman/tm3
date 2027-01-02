import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { TextReader, Uint8ArrayWriter, ZipWriter } from "@zip.js/zip.js";
import { prepareChatLogin } from "../helpers/chat.js";
import { E2E_ADMIN, E2E_CHANNELS } from "../seed-data.js";
import { ANDROID_APK_MIME, ANDROID_APK_UPLOAD_URL } from "../../src/shared/androidApk.js";

async function apkBytes() {
  const fixture = process.env.E2E_ANDROID_APK_FILE;
  if (fixture) return readFile(fixture);
  const zip = new ZipWriter(new Uint8ArrayWriter(), { useWebWorkers: false });
  await zip.add("AndroidManifest.xml", new TextReader("APK upload test fixture"));
  return Buffer.from(await zip.close());
}

test("an administrator uploads the Android APK and a member downloads it from the chat menu", async ({ page, browser, baseURL }) => {
  const menuName = "更多管理功能";
  const member = { username: "e2e-apk-member", password: "ApkMember123!", displayName: "安装包测试成员" };
  const adminToken = await prepareChatLogin(page, E2E_ADMIN);
  await expect(await page.request.post("/api/admin/accounts", {
    data: member, headers: { Authorization: `Bearer ${adminToken}` }
  })).toBeOK();
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.route("**/api/admin/update/check*", route => route.fulfill({ status: 503, json: { message: "隔离测试" } }));
  await page.goto("/");
  await expect(page.getByTestId("active-channel-name")).toHaveText(E2E_CHANNELS.default);
  await page.getByRole("button", { name: menuName }).click();
  const tools = page.getByRole("menu", { name: "聊天管理功能" });
  const menuLabels = await tools.getByRole("menuitem").allTextContents();
  expect(menuLabels.at(-1)).toBe("安卓应用");
  await tools.getByRole("menuitem", { name: "系统设置" }).click();
  await page.getByRole("button", { name: "版本与更新" }).click();

  const bytes = await apkBytes();
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: /(?:上传|更换) APK/ }).click();
  await (await chooser).setFiles({ name: "test.apk", mimeType: ANDROID_APK_MIME, buffer: bytes });
  await expect(page.getByText("安装包已上传，聊天室菜单可以下载")).toBeVisible();

  const context = await browser.newContext({ baseURL, viewport: { width: 360, height: 780 }, hasTouch: true });
  try {
    const memberToken = await prepareChatLogin(context, member);
    const rejected = await context.request.post(ANDROID_APK_UPLOAD_URL, {
      headers: { Authorization: `Bearer ${memberToken}` },
      multipart: { file: { name: "test.apk", mimeType: ANDROID_APK_MIME, buffer: bytes } }
    });
    expect(rejected.status()).toBe(403);
    const mobile = await context.newPage();
    await mobile.goto("/");
    await expect(mobile.getByTestId("active-channel-name")).toHaveText(E2E_CHANNELS.default);
    for (const width of [360, 390]) {
      await mobile.setViewportSize({ width, height: 844 });
      await mobile.getByRole("button", { name: menuName }).tap();
      await expect(mobile.getByRole("menuitem", { name: "系统设置" })).toHaveCount(0);
      await expect(mobile.getByRole("menuitem").last()).toHaveText("安卓应用");
      const request = mobile.waitForEvent("download");
      await mobile.getByRole("menuitem", { name: "安卓应用" }).tap();
      const downloaded = await request;
      expect(downloaded.suggestedFilename()).toBe("changliao.apk");
      expect((await readFile(await downloaded.path())).equals(bytes)).toBe(true);
      await expect(mobile.getByTestId("active-channel-name")).toBeVisible();
    }
  } finally {
    await context.close();
  }
});
