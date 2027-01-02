import { devices, expect, test, webkit, type Frame, type Page } from "@playwright/test";
import JSZip from "jszip";
import { randomUUID } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import fs from "node:fs";
import path from "node:path";
import { io } from "socket.io-client";
import { E2E_ADMIN, E2E_CHANNELS } from "../seed-data.js";
import { bookShelfAction } from "../book-shelf.js";
import { prepareChatLogin } from "../helpers/chat.js";
import { openBibleHome } from "../helpers/bible.js";

const CONTAINER = `<?xml version="1.0"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles>
</container>`;

const OPF = `<?xml version="1.0"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="uid">urn:e2e:mobile-reader</dc:identifier>
    <dc:title>移动阅读回归</dc:title>
    <dc:creator>测试作者</dc:creator>
    <dc:language>zh</dc:language>
  </metadata>
  <manifest><item id="ch1" href="ch1.xhtml" media-type="application/xhtml+xml"/><item id="cover" href="cover.png" media-type="image/png" properties="cover-image"/></manifest>
  <spine><itemref idref="ch1"/></spine>
</package>`;

const CHAPTER = `<?xml version="1.0" encoding="utf-8"?>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops">
  <head><title>第一章</title></head>
  <body>
    <h1>第一章</h1>
    <p id="tap-target">这是用于验证手机点按控制栏的正文。</p>
    <p>这里有一个脚注<a id="fnref" epub:type="noteref" href="#fn1">1</a>。</p>
    <p>也有一条旧版尾注<a id="legacy-ref" href="#legacy-note">[2]</a>。</p>
    <div style="height: 1800px"></div>
    <p id="legacy-note">这条旧版尾注没有回链。</p>
    <aside id="fn1" epub:type="footnote"><p>《大离婚》同类 EPUB 脚注内容。</p><a epub:type="backlink" href="#fnref">返回</a></aside>
  </body>
</html>`;

async function buildEpub(title = "移动阅读回归", chapter = CHAPTER) {
  const zip = new JSZip();
  zip.file("mimetype", "application/epub+zip");
  zip.file("META-INF/container.xml", CONTAINER);
  zip.file("OEBPS/content.opf", OPF.replace("<dc:title>移动阅读回归</dc:title>", `<dc:title>${title}</dc:title>`));
  zip.file("OEBPS/cover.png", Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aN1cAAAAASUVORK5CYII=", "base64"));
  zip.file("OEBPS/ch1.xhtml", chapter);
  return zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}

async function blockPublicNetwork(page: Page) {
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.protocol === "blob:" || url.protocol === "data:" || url.hostname === "127.0.0.1" || url.hostname === "localhost") await route.continue();
    else await route.abort("blockedbyclient");
  });
}

async function login(page: Page) {
  await page.goto("/");
  await page.getByPlaceholder("用户名").fill(E2E_ADMIN.username);
  await page.getByPlaceholder("密码").fill(E2E_ADMIN.password);
  await page.getByRole("button", { name: "登录", exact: true }).click();
  await expect(page.getByTestId("active-channel-name")).toHaveText(E2E_CHANNELS.default);
}

test("图书室按上传、书名和最近打开排序，并保留排序选择", async ({ page, request }) => {
  test.setTimeout(60_000);
  const auth = await request.post("/api/auth/login", { data: E2E_ADMIN });
  const { token, account } = await auth.json();
  const headers = { Authorization: `Bearer ${token}` };
  const titles = ["Alpha", "Charlie", "Bravo"].map(name => `${name} 排序回归`);
  const ids: number[] = [];
  try {
    for (const title of titles) {
      const upload = await request.post("/api/admin/books", { headers, multipart: {
        file: { name: "sort.epub", mimeType: "application/epub+zip", buffer: await buildEpub(title) }
      } });
      expect(upload.ok()).toBe(true);
      ids.push((await upload.json()).book.id);
    }
    await page.setViewportSize({ width: 360, height: 844 });
    await login(page);
    await page.evaluate(({ accountId, bookId }) => {
      localStorage.setItem(`book-last-read.${accountId}`, String(bookId));
      localStorage.setItem("book-reader-style", JSON.stringify({ flow: "paginated" }));
    }, { accountId: account.id, bookId: ids[1] });

    const openShelf = async () => {
      await page.getByRole("button", { name: "打开图书室", exact: true }).click();
      await page.getByRole("menuitem", { name: "书架", exact: true }).click();
    };
    const sort = page.getByRole("combobox", { name: "图书排序" });
    const cards = page.locator(ids.map(id => `.book-shelf-item[data-book-id="${id}"] .book-card`).join(", "));
    const expectOrder = async (indices: number[]) => {
      await expect(cards).toHaveText(indices.map(index => new RegExp(titles[index]!)));
    };
    const read = async (index: number) => {
      await page.getByRole("button", { name: `阅读《${titles[index]}》`, exact: true }).click();
      await expect((await readingFrame(page)).locator("#tap-target")).toBeVisible();
      await page.locator(".book-reader").getByRole("button", { name: /书架/ }).click();
      await expect(sort).toHaveValue("recent");
    };

    await openShelf();
    await expect(sort).toHaveValue("upload");
    await expectOrder([2, 1, 0]);
    await sort.selectOption("name");
    await expectOrder([0, 2, 1]);
    await sort.selectOption("recent");
    await expectOrder([1, 2, 0]);
    await read(0);
    await expectOrder([0, 1, 2]);
    await read(1);
    await expectOrder([1, 0, 2]);
    await read(0);
    await expectOrder([0, 1, 2]);

    const latest = page.getByRole("button", { name: `阅读《${titles[0]}》`, exact: true });
    const badge = latest.locator(".book-download-badge");
    if (await badge.getAttribute("aria-label") !== "已缓存到本机") {
      await bookShelfAction(page, titles[0]!, "缓存到本机", ids[0]);
      await expect(badge).toHaveAttribute("aria-label", "已缓存到本机");
    }
    for (const width of [360, 390, 1280]) {
      await page.setViewportSize({ width, height: 844 });
      const box = (await sort.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
      expect(box.height).toBeGreaterThanOrEqual(44);
    }
    await page.reload();
    await expect(page.getByTestId("active-channel-name")).toHaveText(E2E_CHANNELS.default);
    await openShelf();
    await expect(page.locator(".book-reader-title strong")).toHaveText(titles[0]!);
    await page.locator(".book-reader").getByRole("button", { name: /书架/ }).click();
    await expect(sort).toHaveValue("recent");
    await expectOrder([0, 1, 2]);
    await sort.selectOption("upload");
    await expectOrder([2, 1, 0]);
  } finally {
    for (const id of ids) await request.delete(`/api/admin/books/${id}`, { headers });
  }
});

for (const engine of ["chromium", "webkit"] as const) {
  test(`retained book ignores hidden keyboard input and owns focused Escape (${engine})`, async ({ browser, request, baseURL }) => {
    test.setTimeout(60_000);
    const auth = await request.post("/api/auth/login", { data: E2E_ADMIN });
    const headers = { Authorization: `Bearer ${(await auth.json()).token}` };
    const title = `键盘归属-${randomUUID().slice(0, 8)}`;
    const upload = await request.post("/api/admin/books", { headers, multipart: {
      file: { name: "keyboard.epub", mimeType: "application/epub+zip", buffer: await buildEpub(title) }
    } });
    expect(upload.ok()).toBe(true);
    const { book } = await upload.json() as { book: { id: number } };
    const owned = engine === "webkit" ? await webkit.launch() : null;
    const context = await (owned ?? browser).newContext({ baseURL, viewport: { width: 390, height: 844 }, serviceWorkers: "block" });
    try {
      const page = await context.newPage();
      await blockPublicNetwork(page);
      if (engine === "chromium") {
        // Android WebView 91 has AbortSignal but lacks throwIfAborted.
        await page.addInitScript(() => { Reflect.deleteProperty(AbortSignal.prototype, "throwIfAborted"); });
      }
      await login(page);
      await page.getByRole("button", { name: "打开图书室", exact: true }).click();
      await page.getByRole("menuitem", { name: "书架", exact: true }).click();
      await page.getByRole("button", { name: `阅读《${title}》`, exact: true }).click();
      await expect((await readingFrame(page)).locator("#tap-target")).toBeVisible();
      await page.locator(".reading-toolbar-reveal").focus();
      await page.getByRole("button", { name: "打开聊天面板", exact: true }).click();
      await expect(page.locator(".book-workspace")).toBeHidden();
      await page.locator(".chat-pane").evaluate(element => { element.tabIndex = -1; element.focus(); });
      await page.keyboard.press("ArrowRight");
      await page.keyboard.press("Escape");
      await page.locator(".reading-toolbar-reveal").focus();
      await expect(page.getByRole("button", { name: "打开书架面板", exact: true })).toBeVisible();
      await page.getByRole("button", { name: "打开书架面板", exact: true }).click();
      await expect(page.locator(".book-reader")).toBeVisible();
      await page.setViewportSize({ width: 1280, height: 900 });
      await page.getByRole("button", { name: "打开圣经", exact: true }).click();
      await expect(page.locator(".bible-workspace")).toBeVisible();
      await page.locator(".book-reader").evaluate(element => { element.tabIndex = -1; element.focus(); });
      await page.keyboard.press("Escape");
      await expect(page.locator(".book-shelf")).toBeVisible();
      await expect(page.locator(".bible-workspace")).toBeVisible();
    } finally {
      await context.close(); await owned?.close();
      await request.delete(`/api/admin/books/${book.id}`, { headers });
    }
  });
}

test("书架长按下载、独立缓存、单本笔记备份及共读进度可用", async ({ page, request, browserName }, info) => {
  test.setTimeout(60000);
  const auth = await request.post("/api/auth/login", { data: E2E_ADMIN });
  const headers = { Authorization: `Bearer ${(await auth.json()).token}` };
  const books: Array<{ id: number; title: string }> = [];
  const uploadedEpubs = new Map<string, Buffer>();
  const username = `book-reader-${randomUUID().slice(0, 8)}`;
  let readerId = 0;
  const socket = io("http://127.0.0.1:3003", { autoConnect: false });
  try {
    for (const title of ["短书名", "用于验证多行图书名称以及邀请按钮行内对齐的较长书名"]) {
      const buffer = await buildEpub(title);
      uploadedEpubs.set(title, buffer);
      const upload = await request.post("/api/admin/books", { headers, multipart: { file: { name: "shelf.epub", mimeType: "application/epub+zip", buffer } } });
      expect(upload.ok()).toBe(true); books.push((await upload.json()).book);
    }
    await request.put(`/api/books/${books[0].id}/progress`, { headers, data: { fraction: .61 } });
    const note = await request.put(`/api/books/${books[0].id}/notes/${randomUUID()}`, { headers, data: { quote: "书架笔记", text: "本地删除后仍须保留", chapter: "第一章", fraction: .61 } });
    expect(note.ok()).toBe(true);
    expect((await request.put(`/api/books/${books[1].id}/notes/${randomUUID()}`, {
      headers, data: { quote: "另一本书", text: "另一条笔记", chapter: "", fraction: .1 }
    })).ok()).toBe(true);
    const created = await request.post("/api/admin/accounts", { headers, data: { username, password: "BookReaderTest123!", displayName: "同读的朋友" } });
    expect(created.ok()).toBe(true);
    const readerAuth = await request.post("/api/auth/login", { data: { username, password: "BookReaderTest123!" } });
    const reader = await readerAuth.json() as { token: string; account: { id: number } };
    readerId = reader.account.id;
    const activityUrl = `/api/admin/books/${books[0].id}/activity`;
    const readerHeaders = { Authorization: `Bearer ${reader.token}` };
    expect((await request.get(activityUrl, { headers: readerHeaders })).status()).toBe(403);
    const batch = { id: randomUUID(), seconds: 9, spans: [[.1, .2], [.7, .8]] };
    for (let retry = 0; retry < 2; retry++) {
      expect((await request.post(`/api/books/${books[0].id}/activity`, { headers: readerHeaders, data: batch })).ok()).toBe(true);
    }
    const stats = await request.get(activityUrl, { headers });
    expect(stats.headers()["cache-control"]).toContain("no-store");
    expect((await stats.json()).readers).toMatchObject([
      { id: readerId, seconds: 9, spans: batch.spans, lastPosition: null },
      { seconds: 0, spans: [], lastPosition: .61 }
    ]);
    socket.auth = { token: reader.token };
    await new Promise<void>((resolve, reject) => { socket.once("session:ready", resolve); socket.once("connect_error", reject); socket.connect(); });
    socket.emit("book:reading", { active: true, bookTitle: books[0].title });
    await blockPublicNetwork(page);
    await login(page);
    headers.Authorization = `Bearer ${await page.evaluate(() => localStorage.getItem("team-chat-token"))}`;
    await page.getByRole("button", { name: "打开图书室" }).click();
    await page.getByRole("menuitem", { name: "书架", exact: true }).click();
    await page.setViewportSize({ width: 557, height: 1073 });
    const shelfGrid = page.locator(".book-shelf-grid");
    const thumbColor = () => shelfGrid.evaluate(element =>
      getComputedStyle(element).scrollbarColor ?? getComputedStyle(element, "::-webkit-scrollbar-thumb").backgroundColor);
    await page.mouse.move(550, 15);
    await expect.poll(thumbColor).toContain("rgba(0, 0, 0, 0)");
    await shelfGrid.hover();
    await expect.poll(thumbColor).toContain("168, 148, 119");
    await expect(page.locator(".book-shelf-invite, .book-shelf-download")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "导出笔记", exact: true })).toHaveCount(0);
    const firstCover = page.getByRole("button", { name: "阅读《短书名》", exact: true });
    await firstCover.press("Shift+F10");
    await expect(page.getByRole("menu", { name: "《短书名》操作" })).toBeVisible();
    await page.screenshot({ path: info.outputPath("shelf-notes-menu.png") });
    await expect(page.getByRole("menuitem", { name: "导入笔记", exact: true })).toBeVisible();
    const exported = page.waitForEvent("download");
    await page.getByRole("menuitem", { name: "导出笔记", exact: true }).click();
    const backupPath = (await (await exported).path())!;
    const backup = JSON.parse(fs.readFileSync(backupPath, "utf8"));
    expect(backup.notes).toEqual([expect.objectContaining({ bookId: books[0].id, text: "本地删除后仍须保留" })]);
    const secondExport = page.waitForEvent("download");
    await bookShelfAction(page, books[1].title, "导出笔记");
    const secondPath = (await (await secondExport).path())!;
    backup.notes.push(...JSON.parse(fs.readFileSync(secondPath, "utf8")).notes);
    const chooser = page.waitForEvent("filechooser");
    await bookShelfAction(page, "短书名", "导入笔记");
    await (await chooser).setFiles({ name: "两本书的旧备份.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(backup)) });
    const importDialog = page.getByRole("dialog", { name: "导入电子书笔记" });
    await expect(importDialog).toBeVisible();
    await importDialog.getByRole("button", { name: "开始导入", exact: true }).click();
    await expect(importDialog.getByRole("status")).toContainText("重复 1 条");
    await expect(importDialog.getByRole("status")).toContainText("1 条与这本书不匹配，已跳过");
    await importDialog.getByRole("button", { name: "完成", exact: true }).click();
    await firstCover.press("Shift+F10");
    await page.keyboard.press("Escape");
    for (const width of [360, 390, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      const cover = page.getByRole("button", { name: "阅读《短书名》", exact: true });
      if (width === 390 && browserName === "chromium") {
        const input = await page.context().newCDPSession(page), box = (await cover.boundingBox())!;
        await input.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: box.x + box.width / 2, y: box.y + box.height / 2, id: 1 }] });
        await page.waitForTimeout(600);
        await input.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
        await input.detach();
      } else { await cover.hover(); await page.mouse.down(); await page.waitForTimeout(600); await page.mouse.up(); }
      const menu = page.getByRole("menu", { name: "《短书名》操作" });
      await expect(menu).toBeVisible();
      await expect(menu.getByRole("menuitem", { name: "上传解说", exact: true })).toBeVisible();
      await expect(menu.getByRole("menuitem")).toHaveCount(8);
      const box = (await menu.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0); expect(box.x + box.width).toBeLessThanOrEqual(width);
      await expect(page.locator(".book-reader")).toHaveCount(0);
      if (width === 390) await page.screenshot({ path: info.outputPath("shelf-book-menu-390.png") });
      await page.keyboard.press("Escape");
      await expect(menu).toHaveCount(0);
    }
    await bookShelfAction(page, "短书名", "查看笔记");
    const notes = page.getByRole("dialog", { name: "我的阅读笔记" });
    await expect(notes).toBeVisible(); await notes.getByRole("button", { name: "关闭", exact: true }).click();
    await bookShelfAction(page, "短书名", "邀请共读");
    const invitation = page.getByRole("dialog", { name: "邀请大家一起读" });
    await expect(invitation).toContainText("61%");
    await invitation.getByRole("button", { name: "关闭" }).click();
    const badge = page.locator(`[data-book-id="${books[0].id}"] .book-download-badge`);
    const verifyFileDownload = async () => {
      const downloaded = page.waitForEvent("download");
      await bookShelfAction(page, "短书名", "下载", books[0].id);
      const download = await downloaded;
      expect(download.suggestedFilename()).toBe("短书名.epub");
      const filePath = await download.path();
      expect(filePath).not.toBeNull();
      const file = fs.readFileSync(filePath!);
      expect(file.equals(uploadedEpubs.get("短书名")!)).toBe(true);
      const epub = await JSZip.loadAsync(file);
      expect(await epub.file("mimetype")!.async("string")).toBe("application/epub+zip");
    };
    await expect(badge).toHaveAttribute("aria-label", "云端图书，尚未缓存");
    await verifyFileDownload();
    await expect(badge).toHaveAttribute("aria-label", "云端图书，尚未缓存");
    await bookShelfAction(page, "短书名", "缓存到本机", books[0].id);
    await expect(badge).toHaveAttribute("aria-label", "已缓存到本机");
    await verifyFileDownload();
    await expect(badge).toHaveAttribute("aria-label", "已缓存到本机");
    await bookShelfAction(page, "短书名", "清除本机缓存", books[0].id);
    await expect(badge).toHaveAttribute("aria-label", "云端图书，尚未缓存");
    const stillListed = await request.get("/api/books", { headers });
    expect((await stillListed.json()).books.find((book: { id: number }) => book.id === books[0].id).progress).toBe(.61);
    const keptNotes = await request.get(`/api/books/${books[0].id}/notes`, { headers });
    expect((await keptNotes.json()).notes[0].text).toBe("本地删除后仍须保留");
    await page.getByRole("button", { name: "阅读《短书名》" }).click();
    const frame = await readingFrame(page);
    await expect(frame.locator("#tap-target")).toBeVisible();
    await expect(page.getByText("正在打开…", { exact: true })).toHaveCount(0);
    await expect(page.locator(".book-navigation-notice")).toHaveCount(0);
    const continuous = page.locator("[data-continuous-reader]");
    await expect.poll(() => continuous.evaluate((element) => element.scrollTop)).toBeGreaterThan(100);
    // Restoring 61% opens mid-chapter; scrolling back to the first paragraph shows the reading bar.
    await frame.locator("#tap-target").scrollIntoViewIfNeeded();
    await expect(page.locator(".book-top")).not.toHaveClass(/bar-hidden/);
    await expect(page.getByLabel("正在共读")).toContainText("同读的朋友");
    await expect(page.locator(".book-reader-avatar")).toBeVisible();
    const readerPane = page.locator(".book-reader");
    const chat = page.locator(".chat-pane");
    await expect(chat).toBeVisible();
    await readerPane.getByRole("button", { name: "图书室全屏", exact: true }).click();
    await expect(chat).toBeHidden();
    await expect(frame.locator("#tap-target")).toBeVisible();
    await readerPane.getByRole("button", { name: "缩小图书室，恢复分屏", exact: true }).click();
    await expect(chat).toBeVisible();
    await expect(frame.locator("#tap-target")).toBeVisible();
  } finally {
    socket.disconnect();
    for (const book of books) await request.delete(`/api/admin/books/${book.id}`, { headers });
    if (readerId) await request.delete(`/api/admin/accounts/${readerId}`, { headers });
  }
});


test("iPhone 滚动控制栏、滚动边距和同页 EPUB 脚注可用", async ({ browser, request }) => {
  test.setTimeout(60_000);
  const loginResponse = await request.post("/api/auth/login", { data: E2E_ADMIN });
  expect(loginResponse.ok()).toBe(true);
  const { token } = await loginResponse.json() as { token: string };
  const uploadResponse = await request.post("/api/admin/books", {
    headers: { Authorization: `Bearer ${token}` },
    multipart: {
      file: {
        name: "mobile-reader.epub",
        mimeType: "application/epub+zip",
        buffer: await buildEpub()
      }
    }
  });
  expect(uploadResponse.ok()).toBe(true);
  const { book } = await uploadResponse.json() as { book: { id: number } };

  const context = await browser.newContext({
    ...devices["iPhone 13"],
    serviceWorkers: "allow"
  });
  const page = await context.newPage();
  await blockPublicNetwork(page);
  try {
    await login(page);
    await page.getByRole("button", { name: "打开图书室" }).click();
    await page.getByRole("menuitem", { name: "书架", exact: true }).click();
    await bookShelfAction(page, "移动阅读回归", "缓存到本机", book.id);
    const read = page.getByRole("button", { name: "阅读《移动阅读回归》" });
    await expect(read).toBeVisible();
    await read.click();

    const frame = page.frameLocator('iframe[title="电子书第 1 节"]');
    await expect(frame.locator("#tap-target")).toBeVisible();
    await expect(page.getByText("正在打开…", { exact: true })).toHaveCount(0);
    const topBar = page.locator(".book-top");
    await expect(topBar).toHaveClass(/bar-hidden/);

    // 真机 Safari 的可靠信号是外层原生滚动容器的 scrollTop，而不是 iframe
    // 文档里人工派发的 touchmove。先向下滚，再向上滚，后者必须显示控制栏。
    const continuous = page.locator("[data-continuous-reader]");
    const scrollTo = (top: number) => continuous.evaluate(async (element, nextTop) => {
      element.scrollTop = nextTop;
      await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    }, top);
    await expect.poll(() => continuous.evaluate((element) => element.scrollHeight > element.clientHeight)).toBe(true);
    await scrollTo(240);
    await expect.poll(() => continuous.evaluate((element) => element.scrollTop)).toBeGreaterThan(100);
    await scrollTo(80);
    await expect.poll(() => continuous.evaluate((element) => element.scrollTop)).toBeLessThan(100);
    await expect(topBar).not.toHaveClass(/bar-hidden/);
    await expect(page.locator(".book-bottom")).not.toHaveClass(/bar-hidden/);

    await page.getByRole("button", { name: "Aa 阅读设置" }).click();
    const marginValue = page.locator(".book-settings .book-font-pct").nth(2);
    await expect(marginValue).toHaveText("16");
    await expect.poll(() => frame.locator("html").evaluate((element) => getComputedStyle(element).paddingLeft)).toBe("16px");
    const initialTextX = (await frame.locator("#tap-target").boundingBox())?.x;
    expect(initialTextX).toBeDefined();
    await page.getByRole("button", { name: "增大边距" }).click();
    await expect(marginValue).toHaveText("32");
    await expect.poll(() => frame.locator("html").evaluate((element) => getComputedStyle(element).paddingLeft)).toBe("32px");
    await expect.poll(async () => (await frame.locator("#tap-target").boundingBox())?.x ?? 0).toBeGreaterThan(initialTextX! + 12);
    await page.getByRole("button", { name: "Aa 阅读设置" }).click();

    const footnoteBox = await frame.locator("#fnref").boundingBox();
    if (!footnoteBox) throw new Error("脚注链接不可见");
    await page.touchscreen.tap(footnoteBox.x + footnoteBox.width / 2, footnoteBox.y + footnoteBox.height / 2);
    const footnote = page.getByRole("dialog", { name: "脚注" });
    await expect(footnote).toContainText("《大离婚》同类 EPUB 脚注内容。");
    const scrolledAt = await continuous.evaluate(element => element.scrollTop);
    await footnote.getByRole("button", { name: "返回正文" }).click();
    await expect(footnote).toBeHidden();
    await expect.poll(() => continuous.evaluate(element => element.scrollTop)).toBeCloseTo(scrolledAt, 0);

    await frame.locator("#legacy-ref").click();
    const returnButton = page.getByRole("button", { name: "返回原处" });
    await expect(returnButton).toBeVisible();
    await expect.poll(() => continuous.evaluate(element => element.scrollTop)).toBeGreaterThan(scrolledAt + 500);
    await returnButton.click();
    await expect(returnButton).toBeHidden();
    await expect.poll(() => continuous.evaluate(element => element.scrollTop)).toBeCloseTo(scrolledAt, 0);
  } finally {
    await context.close();
    await request.delete(`/api/admin/books/${book.id}`, { headers: { Authorization: `Bearer ${token}` } });
  }
});

test("桌面滚动模式的边距改变正文实际位置", async ({ browser, request }) => {
  const loginResponse = await request.post("/api/auth/login", { data: E2E_ADMIN });
  expect(loginResponse.ok()).toBe(true);
  const { token } = await loginResponse.json() as { token: string };
  const uploadResponse = await request.post("/api/admin/books", {
    headers: { Authorization: `Bearer ${token}` },
    multipart: {
      file: {
        name: "desktop-reader-margin.epub",
        mimeType: "application/epub+zip",
        buffer: await buildEpub()
      }
    }
  });
  expect(uploadResponse.ok()).toBe(true);
  const { book } = await uploadResponse.json() as { book: { id: number } };

  const context = await browser.newContext({ viewport: { width: 1037, height: 895 } });
  const page = await context.newPage();
  await blockPublicNetwork(page);
  try {
    await login(page);
    await page.getByRole("button", { name: "打开图书室" }).click();
    await page.getByRole("menuitem", { name: "书架", exact: true }).click();
    await bookShelfAction(page, "移动阅读回归", "缓存到本机", book.id);
    await page.getByRole("button", { name: "阅读《移动阅读回归》" }).click();
    const frame = page.frameLocator('iframe[title="电子书第 1 节"]');
    const text = frame.locator("#tap-target");
    await expect(text).toBeVisible();
    const initialTextX = (await text.boundingBox())?.x;
    expect(initialTextX).toBeDefined();
    await expect(page.getByText("正在打开…", { exact: true })).toHaveCount(0);
    await text.click(); // 滚动模式默认隐藏控制条，先点正文显示。
    await expect(page.locator(".book-top")).not.toHaveClass(/bar-hidden/);

    await page.getByRole("button", { name: "Aa 阅读设置" }).click();
    await expect(page.locator(".book-settings .book-font-pct").nth(2)).toHaveText("16");
    await page.getByRole("button", { name: "增大边距" }).click();
    await expect(page.locator(".book-settings .book-font-pct").nth(2)).toHaveText("32");
    await expect.poll(async () => (await text.boundingBox())?.x ?? 0).toBeGreaterThan(initialTextX! + 12);
  } finally {
    await context.close();
    await request.delete(`/api/admin/books/${book.id}`, { headers: { Authorization: `Bearer ${token}` } });
  }
});

async function readingFrame(page: Page): Promise<Frame> {
  let match: Frame | undefined;
  await expect.poll(async () => {
    for (const candidate of page.frames()) {
      if (await candidate.locator("#tap-target").count()) { match = candidate; return true; }
    }
    return false;
  }).toBe(true);
  return match!;
}


for (const { engine, flow, width } of [
  { engine: "chromium", flow: "scrolled", width: 1280 },
  { engine: "webkit", flow: "paginated", width: 390 }
] as const) {
  test(`图书经文直接打开圣经分屏（${engine} ${flow}）`, async ({ browser, request, baseURL }) => {
    test.setTimeout(60_000);
    const auth = await request.post("/api/auth/login", { data: E2E_ADMIN });
    const headers = { Authorization: `Bearer ${(await auth.json()).token}` };
    const title = `经文分屏-${randomUUID().slice(0, 8)}`;
    const chapter = CHAPTER
      .replace('<p>这里有一个脚注', '<p id="citation">参见<strong>约翰福音</strong> ３：１６–１７。</p><p>再读约翰福音 ３：１６–１７。</p><p>诗篇 66:1。</p><p>这里有一个脚注')
      .replace('《大离婚》同类 EPUB 脚注内容。', '另请参阅创世记 2:1。');
    const upload = await request.post("/api/admin/books", { headers, multipart: {
      file: { name: "scripture.epub", mimeType: "application/epub+zip", buffer: await buildEpub(title, chapter) }
    } });
    expect(upload.ok()).toBe(true);
    const { book } = await upload.json() as { book: { id: number } };
    const owned = engine === "webkit" ? await webkit.launch() : null;
    const context = await (owned ?? browser).newContext({
      ...(engine === "webkit" ? devices["iPhone 13"] : {}),
      baseURL, viewport: { width, height: 844 }, serviceWorkers: "block"
    });
    try {
      const page = await context.newPage();
      await blockPublicNetwork(page);
      await page.addInitScript((mode) => localStorage.setItem("book-reader-style", JSON.stringify({ flow: mode })), flow);
      await login(page);
      await page.getByRole("button", { name: "打开图书室", exact: true }).click();
      await page.getByRole("menuitem", { name: "书架", exact: true }).click();
      await page.getByRole("button", { name: `阅读《${title}》`, exact: true }).click();
      const frame = await readingFrame(page);
      const john = frame.getByRole("button", { name: "在圣经中阅读 约翰福音 3:16–17", exact: true });
      await expect(john).toHaveCount(2);
      const citation = frame.locator("#citation strong");
      if (engine === "webkit") await citation.tap();
      else await citation.click();
      const bible = page.locator(".bible-workspace");
      await expect(bible.locator('[data-verse-key="JHN-3-16"]')).toHaveClass(/target/);
      await expect(bible.locator('[data-verse-key="JHN-3-17"]')).toHaveClass(/target/);
      await expect(page.locator(".book-reader")).toBeVisible();
      await expect(page.locator(".chat-pane")).toBeHidden();
      for (const viewportWidth of engine === "webkit" ? [390, 360] : [1280]) {
        await page.setViewportSize({ width: viewportWidth, height: 844 });
        await expect.poll(async () => {
          const source = await page.locator(".book-workspace").boundingBox();
          const target = await bible.boundingBox();
          if (!source || !target) return false;
          return viewportWidth < 700 ? Math.abs(source.y + source.height - target.y) < 2
            : Math.abs(source.x + source.width - target.x) < 2;
        }).toBe(true);
      }
      await expect(frame.locator("#citation")).toHaveText("参见约翰福音 ３：１６–１７。");
      await frame.getByRole("button", { name: "在圣经中阅读 诗篇 66:1", exact: true }).press("Enter");
      await expect(bible.locator('[data-verse-key="PSA-66-1"]')).toHaveClass(/target/);
      await bible.getByRole("button", { name: "关闭圣经", exact: true }).click();
      await expect(bible).toBeHidden();
      await expect(frame.locator("#citation")).toBeVisible();
      await frame.locator("#fnref").click();
      const footnote = page.getByRole("dialog", { name: "脚注" });
      await footnote.getByRole("button", { name: "创世记 2:1", exact: true }).click();
      await expect(bible.locator('[data-verse-key="GEN-2-1"]')).toHaveClass(/target/);
      await expect(footnote).toBeHidden();
      if (engine === "webkit") {
        await page.locator(".reading-toolbar-reveal").tap({ position: { x: 20, y: 4 } });
        const chatButton = page.getByRole("button", { name: "打开聊天面板", exact: true });
        await expect(chatButton).toHaveAttribute("aria-pressed", "false");
        await chatButton.tap();
        await expect(page.locator(".chat-pane")).toBeVisible();
      }

    } finally {
      await context.close();
      await owned?.close();
      await request.delete(`/api/admin/books/${book.id}`, { headers });
    }
  });
}

// The fixture needs both catalog and progress routes to supply its test revision.
// A controlling service worker can handle those requests before Playwright sees them.
const commentaryTest = test.extend({ serviceWorkers: "block" });
commentaryTest("圣经注释分屏的顶部菜单可恢复聊天并保留经文与注释", async ({ page, request }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await blockPublicNetwork(page);
  const index = JSON.parse(fs.readFileSync(path.resolve("src/client/features/books/wiersbeIndex.json"), "utf8")) as
    { revision: string; books: { GEN: Record<number, number[][]> } }[];
  const { revision, books } = index[0];
  const [, , section, paragraphIndex] = books.GEN[1][0];
  const title = `注释分屏测试-${randomUUID().slice(0, 8)}`;
  const zip = await JSZip.loadAsync(await buildEpub(title));
  const sections = Array.from({ length: section }, (_, index) => index + 1);
  const opf = await zip.file("OEBPS/content.opf")!.async("string");
  zip.file("OEBPS/content.opf", opf
    .replace('<item id="ch1" href="ch1.xhtml" media-type="application/xhtml+xml"/>',
      sections.map(number => `<item id="f${number}" href="f${number}.xhtml" media-type="application/xhtml+xml"/>`).join(""))
    .replace('<itemref idref="ch1"/>', sections.map(number => `<itemref idref="f${number}"/>`).join("")));
  const paragraph = "创世记第一节的测试注释";
  for (const number of sections) {
    const body = number === section ? "<p>测试段落</p>".repeat(paragraphIndex) + `<p>${paragraph}</p>` : `<p>章节 ${number}</p>`;
    zip.file(`OEBPS/f${number}.xhtml`, `<html xmlns="http://www.w3.org/1999/xhtml"><head><title>测试</title></head><body>${body}</body></html>`);
  }
  const auth = await request.post("/api/auth/login", { data: E2E_ADMIN });
  const headers = { Authorization: `Bearer ${(await auth.json()).token}` };
  const upload = await request.post("/api/admin/books", { headers, multipart: {
    file: { name: "commentary.epub", mimeType: "application/epub+zip", buffer: await zip.generateAsync({ type: "nodebuffer" }) }
  } });
  expect(upload.ok()).toBe(true);
  const { book } = await upload.json() as { book: { id: number } };
  try {
    // Use the real book/annotation navigation with an original fixture EPUB.
    await page.route(/\/api\/books(?:\?.*)?$/, async route => {
      const response = await route.fetch();
      const payload = await response.json();
      const books = payload.books.map((item: { id: number }) => item.id === book.id ? { ...item, publicationRevision: revision } : item);
      await route.fulfill({ response, json: { ...payload, books } });
    });
    await page.route(`**/api/books/${book.id}/progress/v2`, async route => {
      if (route.request().method() !== "GET") return route.continue();
      const response = await route.fetch();
      const payload = await response.json();
      await route.fulfill({ response, json: { ...payload, progress: { ...payload.progress, publicationRevision: revision } } });
    });
    await login(page);
    const chat = page.locator(".chat-pane");
    const composer = chat.locator(".composer textarea");
    await composer.fill("保留注释前的聊天草稿");
    await openBibleHome(page);
    const home = page.locator(".bible-home-pane.active");
    await home.getByRole("button", { name: /^创世记/ }).click();
    await home.locator(".bible-chapter-grid button").first().click();
    const verse = page.locator('.bible-reader-pane.active [data-verse-key="GEN-1-1"]');
    await verse.click();
    await page.getByRole("button", { name: "注释", exact: true }).click();
    const commentary = page.locator(".book-reader");
    await expect(commentary.getByText(title, { exact: true })).toBeVisible();
    await expect(chat).toBeHidden();
    const reveal = page.locator(".reading-toolbar-reveal");
    await reveal.hover();
    const chatButton = page.getByRole("button", { name: "打开聊天面板", exact: true });
    await expect(chatButton).toHaveAttribute("aria-pressed", "false");
    await chatButton.click();
    await expect(composer).toHaveValue("保留注释前的聊天草稿");
    await expect(verse).toHaveClass(/selected/);
    await expect(commentary).toBeVisible();
    await reveal.hover();
    await expect(chatButton).toHaveAttribute("aria-pressed", "true");
    await page.mouse.move(640, 150);
    await commentary.getByRole("button", { name: "关闭注释", exact: true }).click();
    await expect(commentary).toBeHidden();
    await expect(verse).toHaveClass(/selected/);
  } finally {
    await request.delete(`/api/admin/books/${book.id}`, { headers });
  }
});

test("WebKit 分页链接可跳回正文原页", async ({ request, baseURL }) => {
  test.setTimeout(60_000);
  const auth = await request.post("/api/auth/login", { data: E2E_ADMIN });
  const headers = { Authorization: `Bearer ${(await auth.json()).token}` };
  const title = `分页脚注-${randomUUID().slice(0, 8)}`;
  const upload = await request.post("/api/admin/books", { headers, multipart: {
    file: { name: "paginated-footnote.epub", mimeType: "application/epub+zip",
      buffer: await buildEpub(title, CHAPTER.replace('<div style="height: 1800px"></div>',
        `<div>${Array.from({ length: 70 }, (_, index) => `<p>分页占位段落 ${index}。</p>`).join("")}</div>`)) }
  } });
  expect(upload.ok()).toBe(true);
  const { book } = await upload.json() as { book: { id: number } };
  const browser = await webkit.launch();
  const context = await browser.newContext({ baseURL, viewport: { width: 1280, height: 900 } });
  try {
    const page = await context.newPage();
    await blockPublicNetwork(page);
    await page.addInitScript(() => localStorage.setItem("book-reader-style", JSON.stringify({ flow: "paginated" })));
    await login(page);
    headers.Authorization = `Bearer ${await page.evaluate(() => localStorage.getItem("team-chat-token"))}`;
    await page.getByRole("button", { name: "打开图书室" }).click();
    await page.getByRole("menuitem", { name: "书架", exact: true }).click();
    await page.getByRole("button", { name: `阅读《${title}》` }).click();
    await expect(page.getByText("正在打开…", { exact: true })).toHaveCount(0);
    const frame = await readingFrame(page);
    await expect(frame.locator("#legacy-note")).not.toBeInViewport();
    // Exercise focus and activation before Foliate's next animation frame.
    await frame.locator("#legacy-ref").evaluate(element => {
      const link = element as HTMLAnchorElement;
      link.focus({ preventScroll: true });
      link.click();
    });
    const back = page.getByRole("button", { name: "返回原处" });
    await expect(back).toBeVisible();
    await expect(frame.locator("#legacy-note")).toBeInViewport();
    await back.click();
    await expect(back).toBeHidden();
    await expect(frame.locator("#legacy-ref")).toBeInViewport();
  } finally {
    await context.close();
    await browser.close();
    await expect(await request.delete(`/api/admin/books/${book.id}`, { headers })).toBeOK();
  }
});


for (const flow of ["scrolled", "paginated"] as const) {
  test(`阅读摘录笔记、聊天室、故事与共读邀请（${flow}）`, async ({ browser, browserName, request }) => {
    test.setTimeout(90_000);
    const auth = await request.post("/api/auth/login", { data: E2E_ADMIN });
    const { token, account } = await auth.json() as { token: string; account: { actorId: number } };
    const headers = { Authorization: `Bearer ${token}` };
    const upload = await request.post("/api/admin/books", { headers, multipart: { file: { name: `reading-actions-${flow}.epub`, mimeType: "application/epub+zip", buffer: await buildEpub() } } });
    expect(upload.ok()).toBe(true);
    const { book } = await upload.json() as { book: { id: number } };
    const context = await browser.newContext(flow === "scrolled" ? { ...devices["iPhone 13"] } : { viewport: { width: 1280, height: 900 } });
    const page = await context.newPage();
    page.setDefaultTimeout(12_000);
    await blockPublicNetwork(page);
    await page.addInitScript((mode) => localStorage.setItem("book-reader-style", JSON.stringify({ flow: mode })), flow);
    let noteId = "";
    let storyId = 0;
    try {
      await login(page);
      headers.Authorization = `Bearer ${await page.evaluate(() => localStorage.getItem("team-chat-token"))}`;
      await page.getByRole("button", { name: "打开图书室" }).click();
      await page.getByRole("menuitem", { name: "书架", exact: true }).click();
      await bookShelfAction(page, "移动阅读回归", "邀请共读", book.id);
      const invitation = page.getByRole("dialog", { name: "邀请大家一起读" });
      await expect(invitation).toBeVisible();
      await invitation.getByRole("button", { name: "发送到聊天室", exact: true }).click();
      await expect(invitation).toHaveCount(0);
      await page.locator(".book-topbar").getByRole("button", { name: "关闭" }).click();
      const link = page.locator(`.message-row a[href*="bookId=${book.id}&"]`).last();
      await expect(link).toBeVisible();
      await expect(link.locator("..").locator('img[alt="《移动阅读回归》封面"]')).toBeVisible();
      await expect(link.locator("..")).toContainText("邀请人已读");
      await link.click();
      // Invitations now open the target directly, without an offline-download gate.
      let frame = await readingFrame(page);
      await expect(frame.locator("#tap-target")).toBeVisible();
      await expect(page.getByText("正在打开…", { exact: true })).toHaveCount(0);
      if (flow === "paginated") {
        await page.evaluate(() => {
          document.documentElement.style.setProperty("--safe-top", "44px");
          document.documentElement.style.setProperty("--safe-bottom", "34px");
        });
        for (const width of [360, 390, 414, 1280]) {
          await page.setViewportSize({ width, height: 900 });
          await expect.poll(() => page.locator(".book-workspace").evaluate(reader => {
            const bounds = reader.getBoundingClientRect();
            const stage = reader.querySelector(".book-stage")!.getBoundingClientRect();
            return [stage.top - bounds.top, bounds.bottom - stage.bottom];
          })).toEqual([44, 34]);
          await expect.poll(async () => (await frame.locator("#tap-target").boundingBox())?.y ?? 0).toBeGreaterThanOrEqual(44);
        }
        await page.evaluate(() => {
          document.documentElement.style.removeProperty("--safe-top");
          document.documentElement.style.removeProperty("--safe-bottom");
        });
      }
      const selectText = () => frame.locator("#tap-target").evaluate((element) => {
        const doc = element.ownerDocument;
        const range = doc.createRange(); range.selectNodeContents(element);
        doc.getSelection()?.removeAllRanges(); doc.getSelection()?.addRange(range);
        doc.dispatchEvent(new Event("selectionchange"));
      });
      await selectText();
      const toolbar = page.getByRole("complementary", { name: "摘录操作" });
      await expect(toolbar).toBeVisible();
      expect(await toolbar.evaluate((element) => getComputedStyle(element).backgroundColor)).toBe("rgb(73, 59, 46)");
      if (flow === "scrolled") {
        for (const width of [360, 390]) {
          await page.setViewportSize({ width, height: 844 });
          await expect.poll(async () => (await page.locator(".book-workspace").boundingBox())!.width).toBe(width);
          const overflow = await toolbar.locator("button").evaluateAll((buttons) => buttons.flatMap((button) => {
            const bounds = button.getBoundingClientRect();
            return bounds.left >= 0 && bounds.right <= window.innerWidth && button.scrollWidth <= button.clientWidth ? []
              : [{ label: button.getAttribute("aria-label") || button.textContent, left: bounds.left, right: bounds.right, scrollWidth: button.scrollWidth, clientWidth: button.clientWidth }];
          }));
          expect(overflow).toEqual([]);
        }
      }
      await page.screenshot({ path: `output/playwright/book-selection-${flow}.png` });
      await toolbar.getByRole("button", { name: "绿色高亮", exact: true }).click();
      await expect(toolbar).toBeVisible();
      expect((await (await request.get(`/api/books/${book.id}/notes/v2`, { headers })).json()).notes).toHaveLength(0);
      await toolbar.getByRole("button", { name: "收藏摘录", exact: true }).click();
      await expect(toolbar).toHaveCount(0);
      const favoriteList = async () => (await (await request.get(`/api/books/${book.id}/notes/v2`, { headers })).json()).notes;
      await expect.poll(async () => (await favoriteList())[0]?.color).toBe("#34a853");
      await expect.poll(() => frame.evaluate(() => {
        const registry = (CSS as typeof CSS & { highlights?: Map<string, { size: number }> }).highlights;
        return registry?.get("book-saved-notes-3")?.size;
      })).toBe(1);
      // Upward scrolling reveals the reader controls on mobile.
      if (flow === "scrolled") {
        for (const top of [120, 20]) await page.locator("[data-continuous-reader]").evaluate(async (element, next) => {
          element.scrollTop = next;
          await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
        }, top);
      }
      // Opening the library also exercises persisted favorites independently of selection.
      await page.getByRole("button", { name: "图书收藏夹", exact: true }).click();
      const favorites = page.getByRole("dialog", { name: "图书收藏夹", exact: true });
      await expect(favorites.locator("blockquote")).toHaveText("这是用于验证手机点按控制栏的正文。");
      await favorites.getByRole("button", { name: "改为蓝色高亮" }).click();
      await expect.poll(async () => (await favoriteList())[0]?.color).toBe("#4285f4");
      await page.screenshot({ path: `output/playwright/book-favorites-${flow}.png` });
      await favorites.getByRole("button", { name: "回到原文", exact: true }).click();
      await expect(favorites).toHaveCount(0);
      await expect.poll(() => frame.evaluate(() => (CSS as typeof CSS & { highlights?: Map<string, { size: number }> }).highlights?.get("book-saved-notes-5")?.size)).toBe(1);
      await page.getByRole("button", { name: "图书收藏夹", exact: true }).click();
      await favorites.getByRole("button", { name: "取消收藏", exact: true }).click();
      await expect(favorites.locator("blockquote")).toHaveCount(0);
      await favorites.getByRole("button", { name: "关闭", exact: true }).click();
      await expect.poll(async () => (await favoriteList()).length).toBe(0);
      await selectText();
      await toolbar.getByRole("button", { name: "做笔记" }).click();
      const editor = page.getByRole("dialog", { name: "阅读笔记", exact: true });
      await expect(editor.getByText("阅读笔记", { exact: true })).toHaveCount(0);
      await editor.getByLabel("笔记内容").fill("  ");
      await editor.click({ position: { x: 3, y: 3 } });
      await expect(editor).toHaveCount(0);
      expect((await (await request.get(`/api/books/${book.id}/notes`, { headers })).json()).notes).toHaveLength(0);
      await toolbar.getByRole("button", { name: "做笔记" }).click();
      await editor.getByLabel("笔记内容").fill(`摘录笔记 ${flow}`);
      await editor.click({ position: { x: 3, y: 3 } });
      await expect(editor).toHaveCount(0);
      await expect(page.getByText("笔记已保存到我的账号", { exact: true })).toHaveCount(0);
      const response = await request.get(`/api/books/${book.id}/notes`, { headers });
      expect(response.ok()).toBe(true);
      const { notes } = await response.json() as { notes: Array<{ id: string; text: string; quote: string; draft?: boolean }> };
      expect(notes).toHaveLength(1); noteId = notes[0].id;
      expect(notes[0].text).toBe(`摘录笔记 ${flow}`);
      expect(notes[0].draft).toBe(true);
      expect(notes[0].quote).toBe("这是用于验证手机点按控制栏的正文。");
      if (flow === "paginated") await page.setViewportSize({ width: 390, height: 844 });
      await expect(frame.locator(`[data-book-note-id="${noteId}"]`)).toBeVisible();
      await frame.locator(`[data-book-note-id="${noteId}"]`).click();
      const ownViewer = page.getByRole("dialog", { name: "查看阅读笔记", exact: true });
      await expect(ownViewer).toContainText(`摘录笔记 ${flow}`);
      await expect(editor).toHaveCount(0);
      await ownViewer.getByRole("button", { name: "编辑", exact: true }).click();
      await expect(editor.getByLabel("笔记内容")).toHaveValue(`摘录笔记 ${flow}`);
      await editor.getByRole("button", { name: "手写笔记", exact: true }).click();
      const writer = page.getByRole("dialog", { name: "逐字手写" });
      const pad = (await writer.getByLabel("当前手写字格").boundingBox())!;
      await page.mouse.move(pad.x + pad.width * .2, pad.y + pad.height * .3);
      await page.mouse.down();
      await page.mouse.move(pad.x + pad.width * .7, pad.y + pad.height * .6, { steps: 12 });
      await page.mouse.up();
      await writer.getByRole("button", { name: "完成", exact: true }).click();
      await expect(writer).toHaveCount(0);
      await expect(editor.locator(".handwriting-message canvas")).toHaveCount(1);
      const noteTheme = await editor.locator(".book-note-editor").evaluate(element => getComputedStyle(element).backgroundImage);
      expect(noteTheme).toContain("linear-gradient");
      for (const width of [360, 390, 1280]) {
        await page.setViewportSize({ width, height: 844 });
        const panel = editor.locator(".book-note-editor");
        expect(await panel.evaluate((element) => getComputedStyle(element).backgroundImage)).toBe(noteTheme);
        expect(await editor.getByLabel("笔记内容").evaluate((element) => getComputedStyle(element).backgroundColor)).toBe("rgb(255, 247, 237)");
        const inputBounds = (await editor.getByLabel("笔记内容").boundingBox())!;
        const bounds = (await panel.boundingBox())!;
        expect(inputBounds.width).toBeGreaterThan(bounds.width - 44);
        expect(bounds.x).toBeGreaterThanOrEqual(0); expect(bounds.x + bounds.width).toBeLessThanOrEqual(width);
        await expect(editor.getByRole("button", { name: "关闭", exact: true })).toBeInViewport();
        await editor.getByRole("button", { name: "分享笔记到聊天室", exact: true }).scrollIntoViewIfNeeded();
        await expect(editor.getByRole("button", { name: "分享笔记到聊天室", exact: true })).toBeInViewport();
        if (flow === "scrolled") await page.screenshot({ path: `output/playwright/book-note-editor-${width}.png` });
      }
      await editor.getByRole("button", { name: "分享笔记到聊天室", exact: true }).click();
      const noteShare = page.getByRole("dialog", { name: "分享笔记到聊天室", exact: true });
      await expect(noteShare).toContainText(`摘录笔记 ${flow}`);
      await expect(noteShare.locator(".handwriting-message canvas")).toHaveCount(1);
      await noteShare.getByLabel("分享感言（选填）").fill(`笔记之外的感言 ${flow}`);
      await noteShare.getByRole("button", { name: "发送到聊天室", exact: true }).click();
      await expect(noteShare).toHaveCount(0);
      await expect(page.getByRole("status").filter({ hasText: "笔记已分享到聊天室" })).toBeVisible();
      if (flow === "paginated") await page.setViewportSize({ width: 1280, height: 900 });
      await selectText();
      await toolbar.getByRole("button", { name: "聊天室", exact: true }).click();
      const share = page.getByRole("dialog", { name: "分享阅读摘录" });
      await expect(share).toContainText(notes[0].quote);
      await share.getByLabel("分享感言（选填）").fill(`摘录之外的感言 ${flow}`);
      await share.getByRole("button", { name: "发送到聊天室", exact: true }).click();
      await expect(share).toHaveCount(0);
      await expect(page.getByRole("status").filter({ hasText: "已发送到" })).toHaveCount(0);
      await selectText();
      await toolbar.getByRole("button", { name: "我的故事" }).click();
      const story = page.getByRole("dialog", { name: "留下一段故事" });
      await expect(story.locator(".story-draft-image img")).toBeVisible();
      const publish = page.waitForResponse((res) => res.url().endsWith("/api/stories") && res.request().method() === "POST");
      await story.getByRole("button", { name: "发布故事" }).click();
      const published = await publish;
      expect(published.ok()).toBe(true);
      storyId = (await published.json() as { story: { id: number } }).story.id;
      await expect(story).toHaveCount(0);
      await expect(page.getByRole("status").filter({ hasText: "摘录已发布到我的故事" })).toBeVisible();
      // A WebKit service worker can serve the read outside page.route.
      const failProgressReadOnReload = flow === "scrolled" && browserName === "chromium";
      let progressReadFailed = false;
      if (failProgressReadOnReload) {
        // The EPUB and its saved note markers still load when progress sync is unavailable.
        await page.route(`**/api/books/${book.id}/progress/v2`, (route) => {
          if (progressReadFailed || route.request().method() !== "GET") return route.fallback();
          progressReadFailed = true;
          return route.abort();
        });
      }
      await page.reload();
      await expect(page.getByTestId("active-channel-name")).toHaveText(E2E_CHANNELS.default);
      await page.getByRole("button", { name: "打开图书室" }).click();
      await page.getByRole("menuitem", { name: "书架", exact: true }).click();
      frame = await readingFrame(page);
      await expect(frame.locator("#tap-target")).toBeVisible();
      await expect(page.getByText("正在打开…", { exact: true })).toHaveCount(0);
      if (flow === "scrolled") {
        const scroll = page.locator("[data-continuous-reader]");
        for (const top of [120, 20]) {
          await scroll.evaluate(async (el, value) => {
            el.scrollTop = value;
            await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
          }, top);
        }
        await expect(page.locator(".book-bottom")).not.toHaveClass(/bar-hidden/);
      }
      if (failProgressReadOnReload) expect(progressReadFailed).toBe(true);
      await page.getByRole("button", { name: "我的阅读笔记", exact: true }).click();
      const noteRail = page.getByRole("complementary", { name: "随文笔记" });
      await noteRail.getByRole("button", { name: "全部笔记" }).click();
      const library = page.getByRole("dialog", { name: "我的阅读笔记" });
      await expect(library).toContainText(`摘录笔记 ${flow}`);
      await page.screenshot({ path: `output/playwright/book-notes-${flow}.png` });
      await library.getByRole("button", { name: "编辑", exact: true }).click();
      await editor.getByLabel("笔记内容").fill(`已修改 ${flow}`);
      await editor.getByRole("button", { name: "保存笔记" }).click();
      await expect(library).toContainText(`已修改 ${flow}`);
      await library.getByRole("button", { name: "回到原文" }).click();
      await expect(library).toHaveCount(0);
      await noteRail.getByRole("button", { name: "关闭笔记分屏" }).click();
      await expect(frame.locator(`[data-book-note-id="${noteId}"]`)).toBeVisible();
      await page.addStyleTag({ content: ":root { --reading-comment-font: cursive !important; }" });
      const chatFont = await page.locator(".app-shell").evaluate(el => getComputedStyle(el).fontFamily);
      await frame.locator(`[data-book-note-id="${noteId}"]`).click();
      await expect(ownViewer).toContainText(`已修改 ${flow}`);
      await expect(ownViewer.locator(".book-note-text")).toHaveCSS("font-family", chatFont);
      await expect(ownViewer.locator(".handwriting-message canvas")).toHaveCount(1);
      await ownViewer.press("Escape");
      await expect(ownViewer).toHaveCount(0);
      const sharedFraction = Number(await page.getByRole("slider", { name: "阅读进度" }).inputValue());
      await page.getByRole("button", { name: "从这里邀请共读" }).click();
      await expect(invitation).toContainText(`${Math.round(sharedFraction * 100)}%`);
      await invitation.getByRole("button", { name: "发送到聊天室", exact: true }).click();
      await expect(invitation).toHaveCount(0);
      await page.locator(".book-top").getByRole("button", { name: "聊天室", exact: true }).click();
      const noteCard = page.locator(".book-note-share-card").filter({ hasText: `摘录笔记 ${flow}` });
      await expect(noteCard).toBeVisible();
      await expect(noteCard.locator("..").locator(".reading-share-comment")).toHaveText(`笔记之外的感言 ${flow}`);
      await expect(noteCard.locator(".reading-share-note")).not.toContainText("笔记之外的感言");
      await expect(noteCard.locator(".reading-share-note")).toHaveCSS("font-family", "cursive");
      await expect(page.locator(".book-share-message").filter({ hasText: `摘录之外的感言 ${flow}` }).locator("blockquote")).toContainText(notes[0].quote);
      await noteCard.getByRole("button", { name: `查看阅读笔记：${book.title}` }).click();
      const sharedViewer = page.getByRole("dialog", { name: "阅读笔记", exact: true });
      await expect(sharedViewer).toContainText(`摘录笔记 ${flow}`);
      await expect(sharedViewer.locator(".book-note-text")).toHaveCSS("font-family", chatFont);
      await expect(sharedViewer.locator(".handwriting-message canvas")).toHaveCount(1);
      await sharedViewer.getByRole("button", { name: "关闭", exact: true }).click();
      const noteLink = noteCard.getByRole("link", { name: "跳转到原书位置" });
      expect(new URL((await noteLink.getAttribute("href"))!).searchParams.get("bookQuote")).toBe(notes[0].quote);
      await noteLink.click();
      const highlightedFrame = await readingFrame(page);
      await expect(highlightedFrame.locator("[data-book-quote-highlight]")).toHaveCount(1);
      await expect.poll(() => highlightedFrame.locator("#tap-target").evaluate(el => {
        const rect = el.getBoundingClientRect();
        const iframe = el.ownerDocument.defaultView!.frameElement!.getBoundingClientRect();
        return iframe.top + rect.top;
      })).toBeGreaterThanOrEqual(0);
      if (flow === "scrolled" && await page.locator(".book-top").evaluate(el => el.classList.contains("bar-hidden"))) await highlightedFrame.locator("#tap-target").click();
      await page.locator(".book-top").getByRole("button", { name: "聊天室", exact: true }).click();
      const currentLink = page.locator(`.message-row a[href*="bookId=${book.id}&"]`).last();
      await expect(currentLink).toBeVisible();
      const sharedUrl = new URL((await currentLink.getAttribute("href"))!);
      expect(Number(sharedUrl.searchParams.get("bookFraction"))).toBeCloseTo(sharedFraction, 2);
      await request.put(`/api/books/${book.id}/progress`, { headers, data: { fraction: .9 } });
      await currentLink.click();
      await readingFrame(page);
      await expect(page.getByText("正在打开…", { exact: true })).toHaveCount(0);
      await expect.poll(async () => Math.abs(Number(await page.getByRole("slider", { name: "阅读进度" }).inputValue()) - sharedFraction)).toBeLessThan(.04);
      await page.goto(sharedUrl.href);
      // The cold link restores the account and bookshelf before mounting the reader.
      await expect(page.locator(".book-workspace .book-reader")).toBeVisible();
      await readingFrame(page);
      await expect(page.getByText("正在打开…", { exact: true })).toHaveCount(0);
      await expect.poll(async () => Math.abs(Number(await page.getByRole("slider", { name: "阅读进度" }).inputValue()) - sharedFraction)).toBeLessThan(.04);
      const ownStories = await request.get(`/api/stories?actorId=${account.actorId}`, { headers });
      expect(await ownStories.text()).toContain(String(storyId));
    } finally {
      if (noteId) await request.delete(`/api/books/${book.id}/notes/${noteId}`, { headers });
      if (storyId) await request.delete(`/api/stories/${storyId}`, { headers });
      await context.close();
      await request.delete(`/api/admin/books/${book.id}`, { headers });
    }
  });
}

test("大幅手写笔记的并发保存与缩减在真实数据库中保持一条完整记录", async ({ request }) => {
  const auth = await request.post("/api/auth/login", { data: E2E_ADMIN });
  const headers = { Authorization: `Bearer ${(await auth.json()).token}` };
  const upload = await request.post("/api/admin/books", { headers, multipart: { file: { name: "large-note.epub", mimeType: "application/epub+zip", buffer: await buildEpub() } } });
  expect(upload.ok()).toBe(true);
  const { book } = await upload.json() as { book: { id: number } };
  const id = randomUUID();
  const url = `/api/books/${book.id}/notes/${id}`;
  const handwriting = { kind: "handwriting", version: 1, characters: [{ strokes: [{ color: "#123456", points: Array.from({ length: 8000 }, (_, index) => [index, 5000, index]) }] }] };
  const input = { quote: "这是用于验证手机点按控制栏的正文。", text: "😀".repeat(5000), chapter: "第一章", fraction: .2, handwriting, draft: true };
  try {
    const writes = await Promise.all(Array.from({ length: 3 }, () => request.put(url, { headers, data: input })));
    expect(writes.map((result) => result.status())).toEqual([200, 200, 200]);
    const created = await Promise.all(writes.map((result) => result.json()));
    expect(new Set(created.map((result) => result.note.createdAt)).size).toBe(1);
    const list = await request.get(`/api/books/${book.id}/notes`, { headers });
    const listed = (await list.json()).notes;
    expect(listed).toHaveLength(1);
    expect(listed[0]).toMatchObject({ ...input, id, createdAt: created[0].note.createdAt });
    expect(created.map((result) => result.note.updatedAt)).toContain(listed[0].updatedAt);
    const small = await request.put(url, { headers, data: { ...input, handwriting: null, text: "缩减为文字", draft: false } });
    expect(small.ok()).toBe(true);
    const reduced = await small.json();
    expect((await (await request.get(`/api/books/${book.id}/notes`, { headers })).json()).notes).toEqual([reduced.note]);
    await request.delete(url, { headers });
    expect((await (await request.get(`/api/books/${book.id}/notes`, { headers })).json()).notes).toEqual([]);
  } finally { await request.delete(`/api/admin/books/${book.id}`, { headers }); }
});

test("图书高亮收藏夹全局入口可换色并回到原文", async ({ page, request }) => {
  test.setTimeout(60_000);
  const auth = await request.post("/api/auth/login", { data: E2E_ADMIN });
  const headers = { Authorization: `Bearer ${(await auth.json()).token}` };
  const upload = await request.post("/api/admin/books", { headers, multipart: { file: { name: "favorites.epub", mimeType: "application/epub+zip", buffer: await buildEpub("高亮收藏入口") } } });
  expect(upload.ok()).toBe(true);
  const { book } = await upload.json() as { book: { id: number } };
  try {
    const saved = await request.put(`/api/books/${book.id}/notes/v2/${randomUUID()}`, { headers, data: { quote: "这是用于验证手机点按控制栏的正文。", text: "", chapter: "第一章", fraction: .1, color: "#34a853" } });
    expect(saved.ok()).toBe(true);
    await blockPublicNetwork(page);
    await page.setViewportSize({ width: 1280, height: 900 });
    await login(page);
    await page.getByRole("button", { name: "关闭圣经", exact: true }).click();
    await page.getByRole("button", { name: "展开频道", exact: true }).click();
    await page.getByRole("button", { name: "收藏夹", exact: true }).click();
    const favorites = page.getByRole("region", { name: "图书收藏夹", exact: true });
    await expect(favorites.locator("blockquote")).toHaveText("这是用于验证手机点按控制栏的正文。");
    for (const width of [360, 390, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      const bounds = (await favorites.boundingBox())!;
      expect(bounds.x).toBeGreaterThanOrEqual(0);
      expect(bounds.x + bounds.width).toBeLessThanOrEqual(width);
      await expect(favorites.getByRole("button", { name: "回到原文" })).toBeVisible();
    }
    const blue = favorites.getByRole("button", { name: "改为蓝色高亮" });
    await blue.focus(); await page.keyboard.press("Enter");
    await expect(blue).toHaveAttribute("aria-pressed", "true");
    await favorites.getByRole("button", { name: "回到原文" }).click();
    const frame = await readingFrame(page);
    await expect(frame.locator("#tap-target")).toBeVisible();
    await expect.poll(() => frame.evaluate(() => (CSS as typeof CSS & { highlights?: Map<string, { size: number }> }).highlights?.get("book-saved-notes-5")?.size)).toBe(1);
  } finally { await request.delete(`/api/admin/books/${book.id}`, { headers }); }
});

test("图书管理支持下架、删除确认、回收站恢复，并保留阅读进度和笔记", async ({ page, request }, info) => {
  test.setTimeout(90_000);
  const auth = await request.post("/api/auth/login", { data: E2E_ADMIN });
  const headers = { Authorization: `Bearer ${(await auth.json()).token}` };
  const title = `回收站回归${randomUUID().slice(0, 8)}`;
  const epub = await buildEpub(title);
  const upload = await request.post("/api/admin/books", { headers, multipart: { file: { name: "lifecycle.epub", mimeType: "application/epub+zip", buffer: epub } } });
  expect(upload.status()).toBe(201);
  const { book } = await upload.json();
  const noteId = randomUUID();
  await request.put(`/api/books/${book.id}/progress`, { headers, data: { fraction: .42 } });
  const note = await request.put(`/api/books/${book.id}/notes/${noteId}`, { headers, data: { quote: "原文", text: "恢复后仍在的笔记", chapter: "第一章", fraction: .42 } });
  expect(note.ok()).toBe(true);
  await blockPublicNetwork(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await login(page);
  headers.Authorization = `Bearer ${await page.evaluate(() => localStorage.getItem("team-chat-token"))}`;
  await page.getByRole("button", { name: "关闭圣经", exact: true }).click();
  await page.getByRole("button", { name: "更多管理功能", exact: true }).click();
  await page.getByRole("menuitem", { name: "系统设置", exact: true }).click();
  const admin = page.getByRole("dialog", { name: "管理面板", exact: true });
  await admin.getByRole("button", { name: /图书.*上传 EPUB/ }).click();
  const row = page.locator(".admin-books-row").filter({ hasText: title });
  for (const width of [360, 390, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(row).toBeInViewport();
    const bounds = (await row.boundingBox())!;
    expect(bounds.x).toBeGreaterThanOrEqual(0);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(width);
    await expect(row.getByRole("button", { name: `下架《${title}》` })).toBeVisible();
    await expect(row.getByRole("button", { name: `删除《${title}》` })).toBeVisible();
    await page.screenshot({ path: info.outputPath(`book-management-${width}.png`) });
  }
  await row.getByRole("button", { name: `下架《${title}》` }).click();
  await expect(row).toHaveCount(0);
  expect((await (await request.get("/api/books", { headers })).json()).books.find((item: { id: number }) => item.id === book.id)).toMatchObject({ isPublished: false });
  expect((await request.get(`/api/books/${book.id}/file`, { headers })).status()).toBe(200);
  await admin.getByRole("button", { name: "未上架", exact: true }).click();
  await row.getByRole("button", { name: `上架《${title}》` }).click();
  await admin.getByRole("button", { name: "已上架", exact: true }).click();
  await row.getByRole("button", { name: `删除《${title}》` }).click();
  const confirmation = page.getByRole("dialog", { name: "移入回收站", exact: true });
  await expect(confirmation).toContainText("文件、阅读进度和笔记均会保留");
  await confirmation.getByRole("button", { name: "取消", exact: true }).click();
  await expect(row).toBeVisible();
  await row.getByRole("button", { name: `删除《${title}》` }).click();
  await page.keyboard.press("Escape");
  await expect(confirmation).toHaveCount(0);
  await row.getByRole("button", { name: `删除《${title}》` }).click();
  await confirmation.getByRole("button", { name: "确认移入回收站", exact: true }).click();
  await expect(row).toHaveCount(0);
  await admin.getByRole("button", { name: "回收站", exact: true }).click();
  await row.getByRole("button", { name: `恢复《${title}》` }).click();
  await expect(row).toHaveCount(0);
  await admin.getByRole("button", { name: "未上架", exact: true }).click();
  await row.getByRole("button", { name: `上架《${title}》` }).click();
  await expect(row).toHaveCount(0);
  const books = (await (await request.get("/api/books", { headers })).json()).books;
  expect(books.find((item: { id: number }) => item.id === book.id)).toMatchObject({ id: book.id, fileName: book.fileName, progress: .42 });
  expect((await (await request.get(`/api/books/${book.id}/notes`, { headers })).json()).notes).toEqual([expect.objectContaining({ id: noteId, text: "恢复后仍在的笔记" })]);
  expect(await (await request.get(`/api/books/${book.id}/file`, { headers })).body()).toEqual(epub);
});

for (const engine of ["chromium", "webkit"] as const) for (const flow of ["scrolled", "paginated"] as const) {
  test(`随文笔记分屏跟随原文并直接编辑（${engine} · ${flow}）`, async ({ browser, request, baseURL }) => {
    test.setTimeout(75_000);
    const { token } = await (await request.post("/api/auth/login", { data: E2E_ADMIN })).json();
    const headers = { Authorization: `Bearer ${token}` };
    const title = flow === "scrolled" ? "山间行记" : "林中漫步";
    const chapter = CHAPTER.replace("这是用于验证手机点按控制栏的正文。", "山谷里有一条通往古寺的小径。")
      .replace("这里有一个脚注", "当地人称它为松风古道")
      .replace('<div style="height: 1800px"></div>', `
      <p>春天刚到的时候，山间还留着一点积雪。沿着河岸往上走，树枝间能听到清脆的鸟鸣。</p>
      <p>阳光从树叶间落下来，在石阶上铺出细碎的光斑。</p>
      <p>我停下脚步，等着远处的钟声再次响起。</p>
      <blockquote id="bare-guide-quote">老人说，山路的尽头是他儿时读书的地方。</blockquote>
      <div style="height: 1800px"></div>`);
    const upload = await request.post("/api/admin/books", { headers, multipart: { file: {
      name: "notes.epub", mimeType: "application/epub+zip", buffer: await buildEpub(title, chapter)
    } } });
    const { book } = await upload.json();
    const guideDir = path.join(process.cwd(), "output", "book-reading-guides");
    const guideFile = path.join(guideDir, `${book.publicationRevision}.json`);
    const guideText = "作者用石阶上的光和远处的钟声描绘山寺路上的停留。";
    const quoteGuideText = "老人认出这里是自己的儿时学堂。";
    fs.mkdirSync(guideDir, { recursive: true });
    fs.writeFileSync(guideFile, JSON.stringify({ version: 1, sections: {
      "OEBPS/ch1.xhtml": [
        { blocks: [3], text: "初春的山谷仍有积雪，沿途已听得见鸟鸣。" },
        { blocks: [4, 5], text: guideText },
        { blocks: [8], text: quoteGuideText }
      ]
    } }));
    const notesUrl = `/api/books/${book.id}/notes/v2`;
    const owned = engine === "webkit" ? await webkit.launch() : null;
    const context = await (owned ?? browser).newContext({ baseURL, serviceWorkers: "block", viewport: { width: 1360, height: 860 } });
    const page = await context.newPage();
    const quotes = ["山间还留着一点积雪", "树枝间能听到清脆的鸟鸣", "在石阶上铺出细碎的光斑"];
    const ids = quotes.map(() => randomUUID());
    try {
      for (const [i, quote] of quotes.entries()) {
        const result = await request.put(`${notesUrl}/${ids[i]}`, { headers, data: {
          quote, chapter: "第一章", fraction: .1, text: ["初春的时间线索。", "这里从视觉转到了听觉。", "光影的变化呼应了前文。"][i],
          color: ["#34a853", "#4285f4", "#f9ab00"][i]
        } });
        expect(result.ok()).toBe(true);
      }
      await blockPublicNetwork(page);
      await page.addInitScript(mode => localStorage.setItem("book-reader-style", JSON.stringify({ flow: mode })), flow);
      await login(page);
      headers.Authorization = `Bearer ${await page.evaluate(() => localStorage.getItem("team-chat-token"))}`;
      await page.getByRole("button", { name: "打开图书室" }).click();
      await page.getByRole("menuitem", { name: "书架", exact: true }).click();
      await page.getByRole("button", { name: `阅读《${title}》` }).click();
      const doc = await readingFrame(page);
      await expect(page.getByText("正在打开…", { exact: true })).toHaveCount(0);
      if (flow === "scrolled") await doc.locator("#tap-target").click();
      const full = page.getByRole("button", { name: "图书室全屏", exact: true });
      if (await full.count()) await full.click();
      await page.getByRole("button", { name: "Aa 阅读设置" }).click();
      await page.getByRole("button", { name: "墨青", exact: true }).click();
      await page.getByRole("button", { name: "关闭阅读设置" }).click();
      await expect(doc.locator("body")).toHaveCSS("background-color", "rgb(11, 54, 64)");
      const stage = page.locator(".book-stage");
      const originalWidth = (await stage.boundingBox())!.width;
      await page.getByRole("button", { name: "我的阅读笔记", exact: true }).click();
      const rail = page.getByRole("complementary", { name: "随文笔记" });
      const editor = rail.getByRole("textbox", { name: `编辑笔记：${quotes[0]}` });
      const line = page.locator(`[data-link="${ids[0]}"] circle`).first();
      const mark = doc.locator(`[data-book-note-id="${ids[0]}"]`);
      await expect(rail.locator("article")).toHaveCount(3);
      await expect.poll(async () => (await stage.boundingBox())!.width).toBeLessThan(originalWidth - 100);
      const aligned = async () => {
        const dot = await line.boundingBox(), rect = await mark.boundingBox();
        return dot && rect ? Math.hypot(dot.x + dot.width / 2 - rect.x - rect.width, dot.y + dot.height / 2 - rect.y - rect.height) : Infinity;
      };
      await expect.poll(aligned).toBeLessThan(3);
      await expect.poll(async () => (await doc.locator("#tap-target").boundingBox())!.width).toBeGreaterThan(560);
      await expect.poll(async () => (await doc.locator("#tap-target").boundingBox())!.width).toBeLessThan(900);
      await page.screenshot({ path: `output/e2e/notes-${engine}-${flow}.png` });
      await mark.click();
      await expect(editor).toBeFocused();
      await editor.fill("第一次修改");
      await rail.getByRole("textbox").nth(1).click();
      await expect.poll(async () => (await (await request.get(notesUrl, { headers })).json()).notes.find((n: { id: string }) => n.id === ids[0]).text).toBe("第一次修改");
      await editor.click();
      await editor.fill("第二次修改");
      await editor.press("Control+Enter");
      await expect(editor).not.toBeFocused();
      const grip = rail.getByRole("separator");
      const width = (await rail.boundingBox())!.width;
      await grip.press("ArrowLeft");
      await expect.poll(async () => (await rail.boundingBox())!.width).toBeGreaterThan(width);
      await expect.poll(aligned).toBeLessThan(3);
      if (flow === "scrolled") {
        const previous = (await line.boundingBox())!.y;
        const cardTop = (await editor.boundingBox())!.y;
        await page.locator("[data-continuous-reader]").evaluate(el => { el.scrollTop += 80; });
        await expect.poll(async () => (await line.boundingBox())!.y).toBeLessThan(previous - 65);
        await expect.poll(aligned).toBeLessThan(3);
        await expect.poll(async () => (await editor.boundingBox())!.y).toBeLessThan(cardTop - 60);
        await page.locator("[data-continuous-reader]").evaluate(el => { el.scrollTop = 0; });
      }
      await rail.getByRole("button", { name: "放大笔记字号" }).click();
      await expect(editor).toHaveCSS("font-size", "18px");
      for (const width of [390, 360, 1280]) {
        await page.setViewportSize({ width, height: 844 });
        await expect.poll(async () => (await doc.locator("#tap-target").boundingBox())!.width).toBeGreaterThan(260);
        if (width < 500) {
          await expect(rail.locator("article")).toHaveCount(1);
          await expect(line).toHaveCount(0);
          await expect.poll(async () => (await rail.boundingBox())!.y).toBeGreaterThan(400);
          await expect.poll(async () => (await stage.boundingBox())!.width).toBe(width);
          const marker = page.locator(`[data-passage="${ids[0]}"]`);
          await marker.click();
          await expect(marker).toHaveAttribute("aria-pressed", "true");
        } else {
          await expect(rail.locator("article")).toHaveCount(3);
          await expect.poll(aligned).toBeLessThan(3);
        }
        await expect.poll(() => rail.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
        await expect(editor).toHaveValue("第二次修改");
        await page.screenshot({ path: `output/e2e/notes-${engine}-${flow}-${width}.png` });
      }
      await rail.getByRole("button", { name: "助读", exact: true }).click();
      const guideCard = rail.locator(".guide-card").filter({ hasText: guideText });
      const guideOutline = page.locator('[data-passage="OEBPS/ch1.xhtml:1"]');
      const guideConnector = page.locator('[data-link="OEBPS/ch1.xhtml:1"]');
      await expect(guideCard).toBeVisible();
      await expect(guideOutline).toHaveCount(1);
      await expect(guideConnector).toBeVisible();
      const quoteOutline = page.locator('[data-passage="OEBPS/ch1.xhtml:2"]');
      await expect(rail.locator(".guide-card").filter({ hasText: quoteGuideText })).toBeVisible();
      await expect.poll(async () => {
        const quote = await doc.locator("#bare-guide-quote").boundingBox();
        const outline = await quoteOutline.boundingBox();
        return quote && outline ? Math.abs(outline.y - quote.y + 2) : Infinity;
      }).toBeLessThan(3);
      await expect.poll(async () => (await doc.locator("body").evaluate(el => el.ownerDocument.getSelection()?.toString())) ?? "").toBe("");
      const alignedGuide = async () => {
        const outline = await guideOutline.first().boundingBox();
        const block = await doc.locator("p").nth(4).boundingBox();
        const lastBlock = await doc.locator("p").nth(5).boundingBox();
        return outline && block && lastBlock
          ? Math.abs(outline.y - block.y + 2) + Math.abs(outline.width - 16)
            + Math.abs(outline.y + outline.height - lastBlock.y - lastBlock.height - 2)
          : Infinity;
      };
      await expect.poll(alignedGuide).toBeLessThan(3);
      if (flow === "scrolled") {
        const y = (await guideOutline.first().boundingBox())!.y;
        await page.locator("[data-continuous-reader]").evaluate(el => { el.scrollTop += 65; });
        await expect.poll(async () => (await guideOutline.first().boundingBox())!.y).toBeLessThan(y - 55);
        await page.locator("[data-continuous-reader]").evaluate(el => { el.scrollTop = 0; });
      }
      for (const guideWidth of [390, 360]) {
        await page.setViewportSize({ width: guideWidth, height: 844 });
        await expect(guideConnector).toHaveCount(0);
        if (flow === "paginated") {
          const toolbar = (await page.locator(".book-top").boundingBox())!;
          await expect.poll(async () => (await doc.locator("h1").first().boundingBox())!.y).toBeGreaterThanOrEqual(toolbar.y + toolbar.height);
        }
        await guideOutline.click();
        await expect(guideCard).toBeVisible();
        await expect(guideOutline).toHaveAttribute("aria-pressed", "true");
        await expect(rail.locator("article")).toHaveCount(1);
        await rail.getByRole("button", { name: "放大助读字号" }).click();
        await expect(guideCard.locator("p")).toHaveCSS("font-size", guideWidth === 390 ? "18px" : "20px");
        await page.screenshot({ path: `output/e2e/guide-${engine}-${flow}-${guideWidth}.png` });
        await expect.poll(() => rail.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
      }
      await page.setViewportSize({ width: 1280, height: 844 });
      await rail.getByRole("button", { name: "笔记", exact: true }).click();
      await expect(guideCard).toHaveCount(0);
      await expect(editor).toHaveValue("第二次修改");
      const close = rail.getByRole("button", { name: "关闭笔记分屏" });
      const url = `**${notesUrl}/${ids[0]}`;
      const offline = page.waitForResponse(response => response.url().endsWith(`${notesUrl}/${ids[0]}`) && response.status() === 503);
      await page.route(url, route => route.fulfill({ status: 503, json: { message: "模拟网络错误" } }));
      await editor.fill("失败后重试的内容");
      await close.click();
      await offline;
      await expect(rail.getByRole("alert")).toBeVisible();
      await expect(editor).toHaveValue("失败后重试的内容");
      await page.unroute(url);
      await rail.getByRole("button", { name: "重试", exact: true }).click();
      await expect(rail.getByRole("alert")).toHaveCount(0);
      await close.click();
      await expect(rail).toHaveCount(0);
      await expect.poll(async () => (await stage.boundingBox())!.width).toBeGreaterThan(1200);
      await page.getByRole("button", { name: /书架/ }).click();
      const reportUrl = `/api/admin/books/${book.id}/activity`;
      await expect.poll(async () => (await (await request.get(reportUrl, { headers })).json()).readers[0]?.seconds).toBeGreaterThan(0);
      await page.getByRole("button", { name: "图书室设置" }).click();
      await page.getByRole("button", { name: "阅读情况", exact: true }).click();
      const report = page.getByRole("region", { name: "图书阅读情况" });
      await expect(report.getByRole("heading")).toHaveText(title);
      await expect(report.getByRole("img", { name: /已读/ })).toBeVisible();
      await report.locator("summary").click();
      await expect(report.locator("details span").first()).toBeVisible();
      for (const width of [1280, 390, 360]) {
        await page.setViewportSize({ width, height: 844 });
        await expect.poll(() => report.evaluate(el => el.getBoundingClientRect().right)).toBeLessThanOrEqual(width);
        await expect.poll(() => report.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
        await page.screenshot({ path: `output/e2e/report-${engine}-${flow}-${width}.png` });
      }
    } finally {
      fs.rmSync(guideFile, { force: true });
      await context.close(); await owned?.close();
      await request.delete(`/api/admin/books/${book.id}`, { headers });
    }
  });
}

// Keep the mocked long shelf observable after WebKit activates the app service worker.
const narrationTest = test.extend({ serviceWorkers: "block" });

narrationTest("图书解说长按上传和播放、带封面分享及批量管理，未上架时仅管理员可用", async ({ page, request, baseURL, browserName }, info) => {
  test.setTimeout(90_000);
  page.setDefaultTimeout(10_000);
  const auth = await request.post("/api/auth/login", { data: E2E_ADMIN });
  const headers = { Authorization: `Bearer ${(await auth.json()).token}` };
  const title = `解说回归${randomUUID().slice(0, 8)}`;
  const username = `narration-${randomUUID().slice(0, 8)}`;
  const password = "NarrationRegression123!";
  await request.post("/api/admin/accounts", { headers, data: { username, password, displayName: "解说测试读者" } });
  const readerAuth = await request.post("/api/auth/login", { data: { username, password } });
  const reader = await readerAuth.json();
  const readerHeaders = { Authorization: `Bearer ${reader.token}` };
  const epub = await buildEpub(title);
  const created = await request.post("/api/admin/books?publish=false", {
    headers, multipart: { file: { name: "shelf.epub", mimeType: "application/epub+zip", buffer: epub } }
  });
  expect(created.status()).toBe(201);
  const { book } = await created.json();
  const url = `/api/books/${book.id}`;
  const adminUrl = `/api/admin/books/${book.id}`;
  const stream = `${url}/narration/stream`;
  const file = await promisify(execFile)("ffmpeg", [
    "-nostdin", "-v", "error", "-f", "lavfi", "-i", "anullsrc=r=22050:cl=mono", "-t", "15", "-f", "mp3", "pipe:1"
  ], { encoding: "buffer" });
  try {
    expect((await request.get(url + "/file", { headers: readerHeaders })).status()).toBe(404);
    expect((await request.get(url + "/cover", { headers: readerHeaders })).status()).toBe(404);
    expect((await request.put(adminUrl + "/narration", {
      headers: readerHeaders, multipart: { file: { name: "test.mp3", mimeType: "audio/mpeg", buffer: file.stdout } }
    })).status()).toBe(403);
    await blockPublicNetwork(page);
    await page.route("**/api/books/10000*/cover", route => route.fulfill({ status: 404 }));
    await page.route("**/api/books", async route => {
      const response = await route.fetch();
      const data = await response.json();
      const original = data.books.find((entry: { id: number }) => entry.id === book.id);
      const fixtures = Array.from({ length: 24 }, (_, index) => ({
        ...original, id: 1_000_000 + index, title: `滚动测试图书 ${index + 1}`, coverName: null
      }));
      await route.fulfill({ response, json: { ...data, books: [...data.books, ...fixtures] } });
    });
    await login(page);
    headers.Authorization = `Bearer ${await page.evaluate(() => localStorage.getItem("team-chat-token"))}`;
    await page.getByRole("button", { name: "关闭圣经", exact: true }).click();
    await page.getByRole("button", { name: "打开图书室", exact: true }).click();
    await page.getByRole("menuitem", { name: "书架", exact: true }).click();
    const shelf = page.locator(`[data-book-id="${book.id}"]`);
    await expect(shelf).toContainText("未上架");
    await bookShelfAction(page, title, "上传解说", book.id);
    await page.getByLabel("选择图书解说音频").setInputFiles({ name: "test.mp3", mimeType: "audio/mpeg", buffer: file.stdout });
    await expect(page.getByRole("status").filter({ hasText: "解说已保存" })).toBeVisible();
    expect((await request.get(stream, { headers: readerHeaders })).status()).toBe(404);
    expect((await (await request.get("/api/book-narrations", { headers: readerHeaders })).json()).narrations).not.toContainEqual(expect.objectContaining({ bookId: book.id }));
    const range = await request.get(stream, { headers: { ...headers, Range: "bytes=0-7" } });
    expect(range.status()).toBe(206);
    expect(await range.body()).toEqual(file.stdout.subarray(0, 8));
    expect((await request.put(adminUrl + "/narration", {
      headers, multipart: { file: { name: "broken.mp3", mimeType: "audio/mpeg", buffer: Buffer.from("not audio") } }
    })).status()).toBe(400);
    expect((await request.get(stream, { headers: { ...headers, Range: "bytes=0-7" } })).status()).toBe(206);

    const cover = shelf.getByRole("button");
    const listen = page.getByRole("menuitem", { name: "听解说", exact: true });
    if (browserName === "chromium") {
      await cover.scrollIntoViewIfNeeded();
      const box = (await cover.boundingBox())!;
      const touch = await page.context().newCDPSession(page);
      await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: box.x + 25, y: box.y + 25 }] });
      await expect(listen).toBeVisible();
      await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    } else {
      await cover.click({ delay: 620 });
    }
    await listen.click();
    const player = page.getByRole("dialog", { name: "听本书" });
    await expect(player).toContainText(title);
    await expect(player.getByRole("button", { name: "暂停", exact: true })).toBeVisible();
    await expect(player.getByRole("slider", { name: "解说进度" })).toBeEnabled();
    await player.getByRole("button", { name: "关闭播放器" }).click();

    await page.getByRole("button", { name: "图书室设置" }).click();
    await page.getByRole("button", { name: "解说管理" }).click();
    const manager = page.getByRole("region", { name: "图书解说管理" });
    for (const width of [360, 390, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      await manager.evaluate(el => { el.scrollTop = 0; });
      await manager.hover();
      await page.mouse.wheel(0, 450);
      await expect.poll(() => manager.evaluate(el => el.scrollTop)).toBeGreaterThan(0);
      await expect(page.getByRole("button", { name: "解说管理" })).toBeInViewport();
    }
    await manager.getByRole("textbox", { name: "搜索解说图书" }).fill(title);
    const row = manager.getByRole("listitem").filter({ hasText: title });
    for (const width of [360, 390, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      await expect(row).toBeVisible();
      await expect.poll(() => manager.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
      await page.screenshot({ path: info.outputPath(`narration-manager-${width}.png`) });
    }

    expect((await request.patch(adminUrl, { headers, data: { action: "publish" } })).ok()).toBe(true);
    const memberPage = await page.context().browser()!.newPage({ baseURL, serviceWorkers: "block" });
    try {
      await blockPublicNetwork(memberPage);
      memberPage.setDefaultTimeout(10_000);
      readerHeaders.Authorization = `Bearer ${await prepareChatLogin(memberPage, { username, password })}`;
      await memberPage.goto("/", { waitUntil: "commit" });
      // The fresh context loads the Vite module graph before the authenticated chat is ready.
      await expect(memberPage.getByTestId("active-channel-name")).toHaveText(E2E_CHANNELS.default, { timeout: 30_000 });
      expect((await request.get(stream, { headers: { ...readerHeaders, Range: "bytes=-8" } })).status()).toBe(206);
      const composer = memberPage.locator(".composer-input-shell textarea");
      await composer.fill(`@@${title}`);
      await memberPage.getByRole("button", { name: `${title} 图书解说` }).click();
      await composer.press("Enter");
      const card = memberPage.getByRole("button", { name: `听《${title}》解说` });
      const cover = card.getByRole("img", { name: `《${title}》封面` });
      await expect.poll(() => cover.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
      await card.click();
      await expect(memberPage.getByRole("dialog", { name: "听本书" }).getByRole("button", { name: "暂停", exact: true })).toBeVisible();
    } finally {
      await memberPage.close();
    }
    await manager.getByRole("checkbox", { name: `选择《${title}》解说` }).check();
    await manager.getByRole("button", { name: /移除所选解说/ }).click();
    await page.getByRole("dialog", { name: "移除图书解说" }).getByRole("button", { name: "确认移除" }).click();
    await expect(row).toContainText("未上传解说");
    expect((await request.get(stream, { headers: readerHeaders })).status()).toBe(404);
  } finally {
    await request.post("/api/admin/book-narrations/remove", { headers, data: { bookIds: [book.id] } });
    await request.delete(adminUrl, { headers });
    await request.delete(`/api/admin/accounts/${reader.account.id}`, { headers });
  }
});

test("听本书可以随机播放、选书并用播放器和听菜单切换", async ({ page, request }) => {
  test.setTimeout(60_000);
  page.setDefaultTimeout(10_000);
  const auth = await request.post("/api/auth/login", { data: E2E_ADMIN });
  const headers = { Authorization: `Bearer ${(await auth.json()).token}` };
  const suffix = randomUUID().slice(0, 8);
  const titles = [`听本书 A-${suffix}`, `听本书 B-${suffix}`];
  const bookIds: number[] = [];
  const { stdout: audio } = await promisify(execFile)("ffmpeg", [
    "-nostdin", "-v", "error", "-f", "lavfi", "-i", "anullsrc=r=22050:cl=mono", "-t", "30", "-f", "mp3", "pipe:1"
  ], { encoding: "buffer" });
  try {
    for (const title of titles) {
      const response = await request.post("/api/admin/books", {
        headers, multipart: { file: { name: "listen.epub", mimeType: "application/epub+zip", buffer: await buildEpub(title) } }
      });
      expect(response.status()).toBe(201);
      const { book } = await response.json() as { book: { id: number } };
      bookIds.push(book.id);
      const uploaded = await request.put(`/api/admin/books/${book.id}/narration`, {
        headers, multipart: { file: { name: "listen.mp3", mimeType: "audio/mpeg", buffer: audio } }
      });
      expect(uploaded.ok()).toBe(true);
    }
    await page.setViewportSize({ width: 360, height: 740 });
    await blockPublicNetwork(page);
    await login(page);
    const listen = page.getByRole("button", { name: "听", exact: true });
    const bookEntry = page.getByRole("menuitem", { name: "听本书", exact: true });
    await listen.click();
    await bookEntry.click();
    const panel = page.getByRole("dialog", { name: "听本书", exact: true });
    const list = panel.getByRole("list", { name: "图书解说列表" });
    const current = list.locator('[aria-current="true"]');
    await expect(panel.getByRole("button", { name: "暂停", exact: true })).toBeVisible();
    await expect(panel.getByRole("slider", { name: "解说进度" })).toBeEnabled();
    await expect(current).toHaveCount(1);
    await expect(list.getByRole("button")).toHaveCount(titles.length);
    const first = list.getByRole("button", { name: new RegExp(titles[0]) });
    await first.click();
    await expect(current).toContainText(titles[0]);
    await panel.getByRole("button", { name: "下一曲", exact: true }).click();
    await expect(current).toContainText(titles[1]);
    await panel.getByRole("button", { name: "上一曲", exact: true }).click();
    await expect(current).toContainText(titles[0]);
    await panel.getByRole("button", { name: "随机听一本", exact: true }).click();
    await expect(current).toContainText(titles[1]);
    for (const width of [360, 390, 1280]) {
      await page.setViewportSize({ width, height: 740 });
      const bounds = await panel.boundingBox();
      expect(bounds?.x).toBeGreaterThanOrEqual(0);
      expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(width);
      await expect.poll(() => panel.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    }
    await panel.getByRole("button", { name: "关闭播放器" }).press("Escape");
    await expect(panel).toBeHidden();
    await expect(listen).toBeFocused();
    await listen.click();
    const menu = page.getByRole("menu", { name: "听", exact: true });
    await menu.getByRole("menuitem", { name: "下一曲", exact: true }).click();
    await expect(menu).toContainText(titles[0]);
    await bookEntry.click();
    await expect(current).toContainText(titles[0]);
    await panel.getByRole("button", { name: "关闭播放器" }).click();
    await listen.click();
    await page.getByRole("menuitem", { name: "赞美诗", exact: true }).click();
    await expect(page.getByRole("dialog", { name: "音乐播放器" })).toBeVisible();
  } finally {
    for (const bookId of bookIds) await request.delete(`/api/admin/books/${bookId}`, { headers });
  }
});
