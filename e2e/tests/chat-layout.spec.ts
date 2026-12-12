import { expect, test, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { E2E_ADMIN, E2E_CHANNELS } from "../seed-data.js";

test.use({ serviceWorkers: "block" });

async function login(page: Page) {
  await page.route("**/*", (route) => ["127.0.0.1", "localhost"].includes(new URL(route.request().url()).hostname) ? route.continue() : route.abort());
  await page.goto("/");
  await page.getByPlaceholder("用户名").fill(E2E_ADMIN.username);
  await page.getByPlaceholder("密码").fill(E2E_ADMIN.password);
  await page.getByRole("button", { name: "登录", exact: true }).click();
  await waitForChatLayout(page);
  return { Authorization: `Bearer ${await page.evaluate(() => localStorage.getItem("team-chat-token"))}` };
}

async function waitForChatLayout(page: Page) {
  await expect(page.getByTestId("active-channel-name")).toHaveText(E2E_CHANNELS.default);
  const bible = page.locator(".bible-header-trigger");
  await expect(bible).toBeVisible();
  if (await bible.getAttribute("aria-pressed") === "true") await bible.click();
  await expect(page.locator(".bible-workspace")).toBeHidden();
}

test("链接正文和预览卡片都能打开撤回菜单", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page);
  await page.route("**/api/link-preview?**", async (route) => {
    const url = new URL(route.request().url()).searchParams.get("url");
    if (!url?.startsWith("https://example.com/")) return route.fallback();
    await route.fulfill({ json: { url, title: "测试链接卡片" } });
  });

  for (const selector of [".message-text a", ".link-preview-card strong"]) {
    const url = `https://example.com/${randomUUID()}`;
    await page.locator(".composer textarea").fill(url);
    await page.getByRole("button", { name: "发送", exact: true }).click();
    const bubble = page.locator(".message-row.mine .bubble").filter({ hasText: url });
    const target = bubble.locator(selector);
    await target.scrollIntoViewIfNeeded();
    const box = (await target.boundingBox())!;
    const pointer = { button: 0, pointerType: "touch", clientX: box.x + box.width / 2, clientY: box.y + box.height / 2 };
    await target.dispatchEvent("pointerdown", pointer);
    const menu = page.locator("[data-message-actions-popover]");
    await expect(menu).toBeVisible();
    await target.dispatchEvent("pointerup", pointer);
    const allowed = await target.evaluate((element) => element.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, detail: 1 })));
    expect(allowed).toBe(false);
    await menu.getByRole("button", { name: "撤回", exact: true }).click();
    await page.locator("[data-recall-popover]").getByRole("button", { name: "撤回", exact: true }).click();
    await expect(bubble).toHaveCount(0);
    await page.reload();
    await waitForChatLayout(page);
    await expect(bubble).toHaveCount(0);
  }
});

function youtubeVideoFragments() {
  return execFileSync("ffmpeg", [
    "-v", "error", "-f", "lavfi", "-i", "color=c=blue:s=640x360:r=25:d=3",
    "-f", "lavfi", "-i", "anullsrc", "-shortest",
    "-c:v", "libx264", "-profile:v", "main", "-level:v", "3.0", "-bf", "0", "-g", "25", "-c:a", "aac",
    "-movflags", "+empty_moov+default_base_moof+frag_keyframe", "-f", "mp4", "pipe:1"
  ]);
}

const youtubeTestThumbnail = '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="18"><rect width="32" height="18" fill="navy"/></svg>';
const youtubeTestVideoType = 'video/mp4; codecs="avc1.4D401E, mp4a.40.2"';

test("YouTube 消息通过聊天室地址显示缩略图并播放视频", async ({ page }) => {
  const id = randomUUID().slice(0, 11);
  const url = `https://youtu.be/${id}`;
  const thumbnail = `/api/youtube/${id}/thumbnail`;
  await login(page);
  await page.route("**/api/link-preview?**", (route) => {
    if (new URL(route.request().url()).searchParams.get("url") !== url) return route.fallback();
    return route.fulfill({ json: { url, title: "测试 YouTube 视频", image: thumbnail, youtubeVideoId: id } });
  });
  await page.route(`**${thumbnail}?**`, (route) => route.fulfill({
    contentType: "image/svg+xml",
    body: youtubeTestThumbnail
  }));
  let videoRequests = 0;
  const fragments = youtubeVideoFragments();
  await page.route(`**/api/youtube/${id}/video?**`, (route) => {
    videoRequests++;
    return route.fulfill({ body: fragments, contentType: youtubeTestVideoType });
  });
  await page.locator(".composer textarea").fill(url);
  await page.getByRole("button", { name: "发送", exact: true }).click();
  const card = page.locator(".message-row.mine .youtube-message-card").filter({ hasText: "测试 YouTube 视频" });
  for (const width of [360, 390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await card.scrollIntoViewIfNeeded();
    await expect.poll(() => card.locator("img").evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(32);
    expect(await card.evaluate((element) => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
  }
  expect(videoRequests).toBe(0);
  await card.getByRole("button", { name: "在聊天室播放 YouTube 视频" }).click();
  const video = card.locator("video");
  await expect(video).toBeVisible();
  await expect.poll(() => video.evaluate((player: HTMLVideoElement) =>
    player.buffered.length ? player.currentTime - player.buffered.start(0) : 0)).toBeGreaterThan(0.15);
  expect(videoRequests).toBeGreaterThan(0);
});

test("YouTube 播放列表显示逐集缩略图并切换站内视频", async ({ page }) => {
  const id = `PL${randomUUID()}`;
  const url = `https://www.youtube.com/playlist?list=${id}`;
  const entries = Array.from({ length: 32 }, (_, index) => ({
    videoId: randomUUID().slice(0, 11),
    title: `播放列表第 ${index + 1} 集`
  }));
  const title = "测试 YouTube 播放列表";
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page);
  await page.route("**/api/link-preview?**", (route) => {
    if (new URL(route.request().url()).searchParams.get("url") !== url) return route.fallback();
    return route.fulfill({ json: { url, title, youtubePlaylist: { id, entries } } });
  });
  await page.route("**/api/youtube/*/thumbnail?**", (route) => route.fulfill({
    contentType: "image/svg+xml", body: youtubeTestThumbnail
  }));
  const fragments = youtubeVideoFragments();
  const requestedIds: string[] = [];
  await page.route("**/api/youtube/*/video?**", (route) => {
    requestedIds.push(new URL(route.request().url()).pathname.split("/")[3]);
    return route.fulfill({ body: fragments, contentType: youtubeTestVideoType });
  });
  await page.locator(".composer textarea").fill(url);
  await page.getByRole("button", { name: "发送", exact: true }).click();
  const card = page.locator(".message-row.mine .youtube-playlist-card").filter({ hasText: title });
  const list = card.getByRole("list", { name: "播放列表视频" });
  const episodes = list.getByRole("button");
  await expect(episodes).toHaveCount(entries.length);
  await expect(episodes.first()).toHaveText(entries[0].title);
  await expect(episodes.last()).toHaveText(entries[31].title);
  for (const width of [360, 390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await card.scrollIntoViewIfNeeded();
    const dimensions = await list.evaluate((node) => ({
      fitsWidth: node.scrollWidth <= node.clientWidth + 1, scrolls: node.scrollHeight > node.clientHeight
    }));
    expect(dimensions).toEqual({ fitsWidth: true, scrolls: true });
  }
  expect(requestedIds).toEqual([]);
  const video = card.locator("video");
  for (const index of [0, 31]) {
    const episode = episodes.nth(index);
    await episode.scrollIntoViewIfNeeded();
    await expect.poll(() => episode.locator("img").evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(32);
    await episode.click();
    await expect(episode).toHaveAttribute("aria-current", "true");
    await expect(card.locator(".playlist-player-bar a")).toHaveAttribute("href", `https://www.youtube.com/watch?v=${entries[index].videoId}`);
    await expect(video).toBeVisible();
    await expect.poll(() => video.evaluate((player: HTMLVideoElement) =>
      player.buffered.length ? player.currentTime - player.buffered.start(0) : 0)).toBeGreaterThan(0.15);
  }
  expect(requestedIds).toEqual([entries[0].videoId, entries[31].videoId]);
  await card.getByRole("button", { name: "关闭播放器" }).click();
  await expect(video).toBeHidden();
  await expect(episodes.last()).not.toHaveAttribute("aria-current");
});

test("消息菜单按实际高度留在视口内，缩小视口后所有操作仍可滚动到达", async ({ page, request }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const headers = await login(page);
  const text = `菜单边界 ${randomUUID()}`;
  await page.locator(".composer textarea").fill(`${text}\n${"屏幕底部菜单检查\n".repeat(35)}`);
  await page.getByRole("button", { name: "发送", exact: true }).click();
  const bubble = page.locator(".message-row.mine .bubble").filter({ hasText: text });
  await expect(bubble).toBeVisible();
  await bubble.scrollIntoViewIfNeeded();
  const box = (await bubble.boundingBox())!;
  const scroller = (await page.locator(".messages-scroll").boundingBox())!;
  // Anchor the long press to the visible bottom of this oversized message.
  const pointer = { button: 0, pointerType: "touch", clientX: box.x + box.width / 2, clientY: Math.min(box.y + box.height - 12, scroller.y + scroller.height - 12) };
  await bubble.dispatchEvent("pointerdown", pointer);
  const menu = page.locator("[data-message-actions-popover]");
  await expect(menu).toBeVisible();
  await bubble.dispatchEvent("pointerup", pointer);
  for (const { width, height } of [{ width: 390, height: 844 }, { width: 360, height: 844 }, { width: 839, height: 1151 }, { width: 1280, height: 844 }, { width: 390, height: 240 }]) {
    await page.setViewportSize({ width, height });
    await expect.poll(async () => {
      const bounds = (await menu.boundingBox())!;
      return bounds.x >= 11 && bounds.y >= 11 && bounds.x + bounds.width <= width - 11 && bounds.y + bounds.height <= height - 11;
    }).toBe(true);
    if (width === 839) await page.screenshot({ path: "output/playwright/message-menu.png" });
    const selectText = menu.getByRole("button", { name: "选择文字", exact: true });
    await selectText.scrollIntoViewIfNeeded();
    const last = (await selectText.boundingBox())!;
    expect(last.y + last.height).toBeLessThanOrEqual(height - 11);
  }
  await menu.getByRole("button", { name: "选择文字", exact: true }).click();
  await expect(menu).toBeHidden();
  await expect(bubble).toHaveClass(/text-selectable/);
  const messageId = await bubble.evaluate((element) => element.closest("[data-message-id]")!.getAttribute("data-message-id"));
  expect((await request.post(`/api/messages/${messageId}/recall`, { headers })).ok()).toBeTruthy();
});

test("笔记消息气泡紧贴卡片，在手机和宽屏保持两侧等宽留白", async ({ page, request }) => {
  await page.setViewportSize({ width: 597, height: 1151 });
  const headers = await login(page);
  const channels = (await (await request.get("/api/channels", { headers })).json()).channels as Array<{ id: number; name: string }>;
  const channelId = channels.find((channel) => channel.name === E2E_CHANNELS.default)!.id;
  const id = randomUUID();
  const text = "鸵鸟那么笨都能在旷野生存，号称有智慧的人却不能，可见没有智慧的鸵鸟比有智慧的人还厉害。";
  expect((await request.post("/api/bible/notes", { headers, data: { id, translation: "cmn-cu89s", bookCode: "JOB", chapter: 39, verse: 17, text, public: true } })).ok()).toBeTruthy();
  try {
    expect((await request.post(`/api/bible/notes/${id}/share`, { headers, data: { channelId, clientRequestId: randomUUID() } })).ok()).toBeTruthy();
    // Load the persisted share through channel history even if Socket.IO was still joining the room.
    await page.reload();
    await waitForChatLayout(page);
    const card = page.locator(`.message-row [data-note-id="${id}"]`);
    await expect(card).toContainText(text);
    for (const width of [597, 360, 390, 839, 1280]) {
      await page.setViewportSize({ width, height: 1151 });
      await card.scrollIntoViewIfNeeded();
      await expect.poll(() => card.evaluate((element) => {
        const card = element.getBoundingClientRect();
        const bubble = element.closest(".bubble")!.getBoundingClientRect();
        return Math.abs((card.left - bubble.left) - (bubble.right - card.right));
      })).toBeLessThanOrEqual(1);
      expect(await card.evaluate((element) => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
      if (width === 597) await page.screenshot({ path: "output/playwright/bible-note-bubble.png" });
    }
  } finally {
    await request.delete(`/api/bible/notes/${id}`, { headers });
  }
});

test("语音波形随消息气泡与转写文字宽度伸缩", async ({ page, request }) => {
  const headers = await login(page);
  const channels = (await (await request.get("/api/channels", { headers })).json()).channels as Array<{ id: number; name: string }>;
  const channelId = channels.find((channel) => channel.name === E2E_CHANNELS.default)!.id;
  const wav = Buffer.alloc(44 + 16000 * 2);
  wav.write("RIFF", 0); wav.writeUInt32LE(wav.length - 8, 4); wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(16000, 24); wav.writeUInt32LE(32000, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34);
  wav.write("data", 36); wav.writeUInt32LE(wav.length - 44, 40);
  const response = await request.post("/api/files/upload", { headers, multipart: {
    channelId: String(channelId), voice: "1", durationMs: "214000", waveform: JSON.stringify(Array(50).fill(0.6)),
    file: { name: `wave-${randomUUID()}.wav`, mimeType: "audio/wav", buffer: wav }
  } });
  expect(response.ok(), await response.text()).toBeTruthy();
  const { message } = await response.json();
  for (const transcript of ["", "这是一段较长的语音转写内容，用于检查波形应当随着消息气泡的宽度铺满可用空间。".repeat(8)]) {
    await page.route(`**/api/channels/${channelId}/messages?**`, async (route) => {
      const result = await route.fetch(); const body = await result.json();
      for (const item of body.messages) if (item.id === message.id) item.payload = { ...item.payload, transcript, transcriptAt: new Date().toISOString() };
      await route.fulfill({ response: result, json: body });
    });
    await page.reload();
    await waitForChatLayout(page);
    const card = page.locator(`[data-message-id="${message.id}"] .voice-card`);
    await expect(card).toBeVisible();
    for (const width of [360, 390, 1280]) {
      await page.setViewportSize({ width, height: 844 });
      await expect(card).toBeVisible();
      await expect.poll(() => card.evaluate((element) => {
        const card = element.getBoundingClientRect(); const bubble = element.closest(".bubble")!.getBoundingClientRect();
        const padding = parseFloat(getComputedStyle(element.closest(".bubble")!).paddingLeft);
        return Math.abs(card.width - (bubble.width - padding * 2));
      })).toBeLessThanOrEqual(2);
      const wave = (await card.locator(".inline-audio-waveform").boundingBox())!;
      expect(wave.width).toBeGreaterThan(40);
      expect(await card.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBeTruthy();
      await page.screenshot({ path: `output/playwright/voice-wave-${transcript ? 'text' : 'plain'}-${width}.png` });
    }
    await page.unroute(`**/api/channels/${channelId}/messages?**`);
  }
});
