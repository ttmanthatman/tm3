import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { devices, expect, test, webkit, type Frame } from "@playwright/test";
import JSZip from "jszip";
import { E2E_ADMIN, E2E_CHANNELS } from "../seed-data.js";
import { AUDIOBOOK_DEFAULT_VOICE, AUDIOBOOK_PREPROCESSOR } from "../../src/shared/audiobook.js";
import { audiobookIdentity } from "../../src/server/audiobooks/library.js";
import { digest } from "../../src/server/audiobooks/source.js";
import { settingsForAudiobook } from "../../src/server/audiobooks/provider.js";

const section = "OPS/chapter.xhtml";
const selected = "这里开始朗读。";
const nextText = "阿们";
const longText = "正文需要提前准备，避免短段播放之后等待。".repeat(5);
const afterText = "这一段也应提前加入准备队列。".repeat(5);

async function ebook(title: string) {
  const zip = new JSZip();
  zip.file("mimetype", "application/epub+zip");
  zip.file("META-INF/container.xml", '<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OPS/book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>');
  zip.file("OPS/book.opf", `<package xmlns="http://www.idpf.org/2007/opf" version="3.0"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${title}</dc:title><dc:language>zh</dc:language></metadata>
    <manifest><item id="c" href="chapter.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="c"/></spine></package>`);
  zip.file(section, `<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>第一章</title></head><body>
    <h1>第一章</h1><p id="paragraph">这里开始<a epub:type="noteref" href="#fn1">1</a>朗读。</p>
    <aside id="fn1" epub:type="footnote"><p>脚注内容。</p></aside><p id="next">${nextText}</p><p id="long">${longText}</p><p id="after">${afterText}</p></body></html>`);
  return zip.generateAsync({ type: "nodebuffer" });
}

async function audioBundle(epub: Buffer) {
  const revision = digest(epub);
  const zip = new JSZip();
  zip.file("plan.json", JSON.stringify({ version: 1, revision, preprocessor: AUDIOBOOK_PREPROCESSOR, reviewed: true, omit: [] }));
  const audio = execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i", "anullsrc=r=24000:cl=mono",
    "-t", "8", "-codec:a", "libmp3lame", "-f", "mp3", "pipe:1"]);
  for (const [block, text] of [[1, selected], [2, nextText], [3, longText], [4, afterText]] as const) {
    const meta = audiobookIdentity(revision, {
      position: { section, block, part: 0 }, text, start: 0, end: text.length, blockHash: digest(text)
    }, AUDIOBOOK_DEFAULT_VOICE);
    const settings = settingsForAudiobook({ position: { section, block, part: 0 }, text, start: 0, end: text.length, blockHash: digest(text) }, AUDIOBOOK_DEFAULT_VOICE);
    zip.file(`clips/${meta.key}.json`, JSON.stringify({ ...meta, settings, timing: "paragraph", audioDigest: digest(audio), bytes: audio.length, words: [] }));
    zip.file(`clips/${meta.key}.mp3`, audio);
  }
  return zip.generateAsync({ type: "nodebuffer" });
}

test("EPUB 有声书上传预览、取消和确认绑定", async ({ page, request }, info) => {
  test.setTimeout(65_000);
  const title = `有声书绑定-${randomUUID().slice(0, 6)}`;
  const epub = await ebook(title);
  const auth = await request.post("/api/auth/login", { data: E2E_ADMIN });
  expect(auth.ok()).toBe(true);
  const headers = { Authorization: `Bearer ${(await auth.json()).token}` };
  const upload = await request.post("/api/admin/books", { headers, multipart: {
    file: { name: "binding.epub", mimeType: "application/epub+zip", buffer: epub }
  } });
  expect(upload.ok()).toBe(true);
  const { book } = await upload.json() as { book: { id: number } };
  try {
    await page.route("**/*", route => {
      const url = new URL(route.request().url());
      return ["localhost", "127.0.0.1"].includes(url.hostname) || ["blob:", "data:"].includes(url.protocol)
        ? route.continue() : route.abort();
    });
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/");
    await page.getByPlaceholder("用户名").fill(E2E_ADMIN.username);
    await page.getByPlaceholder("密码").fill(E2E_ADMIN.password);
    await page.getByRole("button", { name: "登录", exact: true }).click();
    await expect(page.getByTestId("active-channel-name")).toHaveText(E2E_CHANNELS.default);
    headers.Authorization = `Bearer ${await page.evaluate(() => localStorage.getItem("team-chat-token"))}`;
    await page.getByRole("button", { name: "关闭圣经", exact: true }).click();
    await page.getByRole("button", { name: "更多管理功能", exact: true }).click();
    await page.getByRole("menuitem", { name: "系统设置", exact: true }).click();
    const admin = page.getByRole("dialog", { name: "管理面板", exact: true });
    await admin.getByRole("button", { name: /图书.*上传 EPUB/ }).click();
    await page.getByRole("button", { name: `管理《${title}》有声书`, exact: true }).click();
    const dialog = page.getByRole("dialog", { name: `《${title}》有声书`, exact: true });
    const preview = dialog.getByRole("region", { name: "有声书绑定预览" });
    await expect(dialog.getByText("这本书还没有绑定有声书文本。", { exact: true })).toBeVisible();
    const file = { name: "audiobook.zip", mimeType: "application/zip", buffer: await audioBundle(epub) };
    await dialog.locator('input[type="file"]').setInputFiles(file);
    await expect(preview).toContainText(`已与《${title}》原文版本匹配`);
    const before = await request.get(`/api/books/${book.id}/audiobook`, { headers });
    expect(before.status()).toBe(200);
    expect((await before.json()).ready).toBe(false);
    for (const width of [360, 390, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      await expect(preview).toBeInViewport();
      const bounds = (await preview.boundingBox())!;
      expect(bounds.x).toBeGreaterThanOrEqual(0);
      expect(bounds.x + bounds.width).toBeLessThanOrEqual(width);
      await expect(dialog.getByRole("button", { name: "确认绑定到这本书", exact: true })).toBeVisible();
      await page.screenshot({ path: info.outputPath(`audiobook-import-${width}.png`) });
    }
    await dialog.getByRole("button", { name: "取消导入", exact: true }).click();
    await expect(preview).toHaveCount(0);
    await dialog.locator('input[type="file"]').setInputFiles(file);
    await expect(preview).toBeVisible();
    await dialog.getByRole("button", { name: "确认绑定到这本书", exact: true }).click();
    await expect(dialog.getByRole("status")).toContainText("导入了 4 段已有音频");
    await expect(dialog.getByText("已绑定有声书文本，共 1 节、5 个片段，已缓存 4 段音频。", { exact: true })).toBeVisible();
    const after = await request.get(`/api/books/${book.id}/audiobook`, { headers });
    expect(after.status()).toBe(200);
    expect((await after.json()).ready).toBe(true);
  } finally { await request.delete(`/api/admin/books/${book.id}`, { headers }); }
});

test("管理员从书架长按单本、批量设置有声书合成", async ({ page, request }) => {
  const auth = await request.post("/api/auth/login", { data: E2E_ADMIN });
  expect(auth.ok()).toBe(true);
  const headers = { Authorization: `Bearer ${(await auth.json()).token}` };
  const books: { id: number; title: string }[] = [];
  const prefix = `书架合成-${randomUUID().slice(0, 6)}`;
  try {
    for (const suffix of ["甲", "乙"]) {
      const title = `${prefix}-${suffix}`;
      const epub = await ebook(title);
      const upload = await request.post(suffix === "乙" ? "/api/admin/books?publish=false" : "/api/admin/books", { headers, multipart: {
        file: { name: "shelf.epub", mimeType: "application/epub+zip", buffer: epub }
      } });
      expect(upload.ok()).toBe(true);
      const { book } = await upload.json() as { book: { id: number } };
      books.push({ id: book.id, title });
      const imported = await request.post(`/api/admin/books/${book.id}/audiobook/import`, { headers, multipart: {
        file: { name: "plan.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({
          version: 1, revision: digest(epub), preprocessor: AUDIOBOOK_PREPROCESSOR, reviewed: true, omit: []
        })) }
      } });
      expect(imported.ok(), await imported.text()).toBe(true);
    }
    const [first, second] = books;
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto("/");
    await page.getByPlaceholder("用户名").fill(E2E_ADMIN.username);
    await page.getByPlaceholder("密码").fill(E2E_ADMIN.password);
    await page.getByRole("button", { name: "登录", exact: true }).click();
    await expect(page.getByTestId("active-channel-name")).toHaveText(E2E_CHANNELS.default);
    const openShelf = async () => {
      await page.getByRole("button", { name: "打开图书室", exact: true }).click();
      await page.getByRole("menuitem", { name: "书架", exact: true }).click();
    };
    await openShelf();
    const settings = page.getByRole("button", { name: "图书室设置" });
    const speech = page.getByRole("button", { name: "语音合成", exact: true });
    await settings.click();
    await speech.click();
    const batch = page.getByRole("button", { name: "批量设置语音合成" });
    await expect(batch).toBeVisible();
    const card = page.getByRole("button", { name: `阅读《${first!.title}》`, exact: true });
    await expect(card).toHaveAccessibleDescription("合成已关闭");
    await card.scrollIntoViewIfNeeded();
    const box = (await card.boundingBox())!;
    const touch = await page.context().newCDPSession(page);
    await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: box.x + 35, y: box.y + 35 }] });
    const enable = page.getByRole("menuitem", { name: "开启语音合成", exact: true });
    await expect(enable).toBeVisible();
    await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await enable.click();
    await expect(card).toHaveAccessibleDescription(/合成已(开启|暂停)/);
    const otherCard = page.getByRole("button", { name: `阅读《${second!.title}》`, exact: true });
    await expect(otherCard).toContainText("未上架");
    await expect(otherCard).toHaveAccessibleDescription("合成已关闭");
    await otherCard.focus();
    await otherCard.press("Shift+F10");
    await expect(enable).toBeFocused();
    await enable.press("Escape");
    await expect(otherCard).toBeFocused();
    for (const width of [360, 390, 1280]) {
      await page.setViewportSize({ width, height: 850 });
      await batch.click();
      const enableSelected = page.getByRole("button", { name: "开启所选" });
      await expect(enableSelected).toBeDisabled();
      for (const book of books) {
        const select = page.getByRole("button", { name: `选择《${book.title}》`, exact: true });
        await select.click();
        await expect(select).toHaveAttribute("aria-pressed", "true");
      }
      await expect(page.getByText("已选 2 本", { exact: true })).toBeVisible();
      const closeSelected = page.getByRole("button", { name: "关闭所选" });
      const controls = (await closeSelected.boundingBox())!;
      expect(controls.x).toBeGreaterThanOrEqual(0);
      expect(controls.x + controls.width).toBeLessThanOrEqual(width);
      if (width === 360) await closeSelected.click();
      else if (width === 390) await enableSelected.click();
      else await page.getByRole("button", { name: "取消", exact: true }).click();
      await expect(batch).toBeVisible();
      const badge = width === 360 ? "合成已关闭" : /合成已(开启|暂停)/;
      await expect(card).toHaveAccessibleDescription(badge);
      await expect(otherCard).toHaveAccessibleDescription(badge);
    }
    await page.locator("[data-book-workspace]").getByRole("button", { name: "关闭", exact: true }).click();
    await openShelf();
    await settings.click();
    await speech.click();
    await expect(card).toHaveAccessibleDescription(/合成已(开启|暂停)/);
    await expect(otherCard).toHaveAccessibleDescription(/合成已(开启|暂停)/);
  } finally {
    for (const book of books) await request.delete(`/api/admin/books/${book.id}`, { headers });
  }
});

for (const layout of [
  { engine: "chromium", flow: "scrolled", width: 360 },
  { engine: "webkit", flow: "scrolled", width: 390 },
  { engine: "chromium", flow: "paginated", width: 1280 }
] as const) {
  test(`EPUB 有声书点段播放和续听（${layout.engine} ${layout.flow} ${layout.width}px）`, async ({ browser, request, baseURL }) => {
    test.setTimeout(55_000);
    const title = `有声书-${randomUUID().slice(0, 6)}`;
    const epub = await ebook(title);
    const auth = await request.post("/api/auth/login", { data: E2E_ADMIN });
    expect(auth.ok()).toBe(true);
    const headers = { Authorization: `Bearer ${(await auth.json()).token}` };
    const upload = await request.post("/api/admin/books", { headers, multipart: {
      file: { name: "audiobook.epub", mimeType: "application/epub+zip", buffer: epub }
    } });
    expect(upload.ok()).toBe(true);
    const { book } = await upload.json() as { book: { id: number } };
    const owned = layout.engine === "webkit" ? await webkit.launch() : null;
    const context = await (owned ?? browser).newContext({
      ...(layout.width === 390 ? devices["iPhone 13"] : {}),
      baseURL, viewport: { width: layout.width, height: 850 }, serviceWorkers: "block"
    });
    try {
      const imported = await request.post(`/api/admin/books/${book.id}/audiobook/import`, { headers, multipart: {
        file: { name: "audiobook.zip", mimeType: "application/zip", buffer: await audioBundle(epub) }
      } });
      expect(imported.ok(), await imported.text()).toBe(true);
      const page = await context.newPage();
      const requested: number[] = [];
      page.on("request", req => {
        if (req.method() === "POST" && req.url().includes("/audiobook/segments")) {
          expect(req.postDataJSON()).not.toHaveProperty("voice");
          requested.push(req.postDataJSON().position.block);
        }
      });
      await page.route("**/*", route => {
        const url = new URL(route.request().url());
        return ["localhost", "127.0.0.1"].includes(url.hostname) || ["blob:", "data:"].includes(url.protocol)
          ? route.continue() : route.abort();
      });
      await page.addInitScript((flow) => localStorage.setItem("book-reader-style", JSON.stringify({ flow })), layout.flow);
      await page.goto("/");
      await page.getByPlaceholder("用户名").fill(E2E_ADMIN.username);
      await page.getByPlaceholder("密码").fill(E2E_ADMIN.password);
      await page.getByRole("button", { name: "登录", exact: true }).click();
      await expect(page.getByTestId("active-channel-name")).toHaveText(E2E_CHANNELS.default);
      await page.getByRole("button", { name: "打开图书室", exact: true }).click();
      await page.getByRole("menuitem", { name: "书架", exact: true }).click();
      await page.getByRole("button", { name: `阅读《${title}》`, exact: true }).click();
      let frame: Frame | undefined;
      await expect.poll(async () => {
        for (const candidate of page.frames()) {
          if (await candidate.locator("#paragraph").count()) { frame = candidate; return true; }
        }
        return false;
      }).toBe(true);
      const paragraph = frame!.locator("#paragraph");
      await expect(paragraph).toBeVisible();
      const toggle = page.getByRole("button", { name: "有声书", exact: true });
      if ((await page.locator(".book-bottom").getAttribute("class"))?.includes("bar-hidden")) {
        await paragraph.click({ position: { x: 18, y: 8 } });
      }
      await toggle.click();
      const interval = page.getByRole("spinbutton", { name: "有声书段间隔（秒）", exact: true });
      await expect(interval).toHaveValue("1.0");
      await interval.fill("0.3");
      await interval.press("Tab");
      await expect(interval).toHaveValue("0.3");
      await expect(page.getByRole("combobox", { name: "有声书音色" })).toHaveCount(0);
      const cached = page.getByRole("checkbox", { name: "显示已有音频（蓝色）", exact: true });
      await cached.check();
      await expect(paragraph).toHaveAttribute("data-audiobook-cached", "");
      await expect(paragraph).toHaveCSS("color", "rgb(23, 104, 187)");
      await cached.uncheck();
      await expect(paragraph).not.toHaveCSS("color", "rgb(23, 104, 187)");
      await page.getByRole("button", { name: "点段开始", exact: true }).click();
      await expect(page.getByRole("status").filter({ hasText: "点按任一正文段落" })).toBeVisible();
      expect(requested).toEqual([]);
      await paragraph.click({ position: { x: 10, y: 8 }, timeout: 8000 });
      const play = page.getByRole("button", { name: "播放有声书", exact: true });
      const pause = page.getByRole("button", { name: "暂停有声书", exact: true });
      await expect(paragraph).toHaveAttribute("data-audiobook-playing", "");
      if (await play.isVisible()) await play.click();
      await expect(pause).toBeVisible();
      await expect.poll(() => requested).toEqual([1, 2, 3, 4]);
      await expect(paragraph).toHaveAttribute("data-audiobook-playing", "");
      await expect(frame!.locator("#next")).not.toHaveAttribute("data-audiobook-playing", "");
      await pause.click();
      await toggle.click();
      await toggle.click();
      await page.getByRole("button", { name: "继续上次", exact: true }).click({ timeout: 8000 });
      await expect(paragraph).toHaveAttribute("data-audiobook-playing", "");
      if (await play.isVisible()) await play.click();
      await expect(interval).toHaveValue("0.3");
      await expect.poll(() => requested).toEqual([1, 2, 3, 4, 1, 2, 3, 4]);
      const seek = page.getByRole("slider", { name: "有声书段内进度" });
      // Playback must advance without rewriting the draft interval.
      await interval.fill("0.6");
      const playingAt = await seek.inputValue();
      await expect.poll(() => seek.inputValue()).not.toBe(playingAt);
      await expect(interval).toHaveValue("0.6");
      await pause.click();
      await interval.fill("1.0");
      await interval.press("Tab");
      await expect(interval).toHaveValue("1.0");
      await expect(seek).toBeVisible();
      // Resume just before the end so each engine fires the genuine media ended event.
      await seek.evaluate((slider: HTMLInputElement) => {
        slider.valueAsNumber = Math.max(0, Number(slider.max) - 0.5);
        slider.dispatchEvent(new Event("input", { bubbles: true }));
      });
      const endedAt = Date.now();
      await play.click();
      await expect(page.getByRole("status").filter({ hasText: "段间停顿" })).toBeVisible();
      await expect(frame!.locator("#next")).not.toHaveAttribute("data-audiobook-playing", "");
      await expect(frame!.locator("#next")).toHaveAttribute("data-audiobook-playing", "");
      expect(Date.now() - endedAt).toBeGreaterThanOrEqual(900);
      expect(requested).toEqual([1, 2, 3, 4, 1, 2, 3, 4]);
    } finally {
      await context.close();
      await owned?.close();
      await request.delete(`/api/admin/books/${book.id}`, { headers });
    }
  });
}
