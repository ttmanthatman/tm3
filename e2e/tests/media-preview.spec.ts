import { expect, test, type Page } from "@playwright/test";
import { launchWebKitServer } from "../helpers/webkit.js";

// Use Vite's static HTTP responses so the media engine can request byte ranges.
const portraitVideo = "/e2e/fixtures/portrait.mp4";
const landscapeVideo = "/e2e/fixtures/landscape.mp4";

async function mountPreview(page: Page, landscape = false) {
  await page.route("**/media-preview-harness", (route) => route.fulfill({
    contentType: "text/html",
    body: '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head><body style="margin:0"><main id="host"></main></body></html>'
  }));
  await page.goto("/media-preview-harness");
  await page.evaluate(async (videoUrl) => {
    const componentPath = "/src/client/features/messages/MediaPreviewModal.vue";
    const source = await (await fetch(componentPath)).text();
    const vuePath = /from ["']([^"']*\/vue\.js[^"']*)["']/.exec(source)?.[1];
    if (!vuePath) throw new Error("missing Vue runtime");
    const { createApp, h, ref } = await import(vuePath) as typeof import("vue");
    const { default: MediaPreviewModal } = await import(componentPath);
    const css = document.createElement("link");
    css.rel = "stylesheet";
    css.href = "/src/client/styles.css";
    const stylesReady = new Promise<void>((resolve, reject) => {
      css.onload = () => resolve();
      css.onerror = () => reject(new Error("media preview styles failed to load"));
    });
    document.head.append(css);
    await stylesReady;
    const message = {
      id: 1, channelId: 1, type: "file", content: "", fileName: "抄写经文的功能.mp4",
      createdAt: "2026-01-01T00:00:00.000Z",
      sender: { id: 1, kind: "human", username: "harness", displayName: "harness" }
    };
    const events = { closes: 0, downloads: 0, cancels: 0 };
    const transferring = ref(false);
    createApp({ render: () => h(MediaPreviewModal, {
      message, pinnedImage: null, scoreTrack: null, scoreEntry: null, scorePages: [], scorePageIndex: 0,
      fileUrl: () => videoUrl, imagePreviewTransform: () => ({ transform: "none" }),
      previewImageSrc: () => videoUrl,
      transfer: transferring.value ? { kind: "preview", label: "正在下载预览", loaded: 128, total: 256, percent: 50 } : null,
      isVideoMessage: () => true, isPdfMessage: () => false,
      imageTouchStart: () => {}, imageTouchMove: () => {}, imageTouchEnd: () => {},
      imagePointerDown: () => {}, imagePointerMove: () => {}, imageWheel: () => {},
      onClose: () => { events.closes++; }, onDownloadFile: () => { events.downloads++; },
      onCancelTransfer: () => { events.cancels++; transferring.value = false; }
    }) }).mount(document.getElementById("host")!);
    Object.assign(window, { mediaPreviewEvents: events, startTransfer: () => { transferring.value = true; } });
  }, landscape ? landscapeVideo : portraitVideo);
  await expect.poll(() => page.locator("video").evaluate((video: HTMLVideoElement) => ({
    width: video.videoWidth, height: video.videoHeight
  }))).toEqual(landscape ? { width: 780, height: 360 } : { width: 360, height: 780 });
}

async function assertVideoFit(page: Page, landscape = false) {
  await mountPreview(page, landscape);
  for (const viewport of [
    { width: 360, height: 780 }, { width: 390, height: 844 },
    { width: 776, height: 1057 }, { width: 1280, height: 800 }
  ]) {
    await page.setViewportSize(viewport);
    for (const safeArea of [false, true]) {
      await page.evaluate((safeArea) => {
        document.documentElement.style.setProperty("--safe-top", safeArea ? "47px" : "0px");
        document.documentElement.style.setProperty("--safe-bottom", safeArea ? "34px" : "0px");
        document.documentElement.style.setProperty("--safe-right", safeArea ? "20px" : "0px");
      }, safeArea);
      const rects = await page.evaluate(() => {
        const rect = (selector: string) => {
          const { top, bottom, left, right, width, height } = document.querySelector(selector)!.getBoundingClientRect();
          return { top, bottom, left, right, width, height };
        };
        return { modal: rect(".media-preview-modal"), body: rect(".media-preview-body"),
          video: rect("video"), close: rect(".preview-close"), download: rect(".preview-download") };
      });
      for (const edge of ["top", "bottom", "left", "right"] as const) {
        expect(rects.video[edge]).toBeCloseTo(rects.modal[edge], 0);
        expect(rects.video[edge]).toBeCloseTo(rects.body[edge], 0);
      }
      const intrinsicRatio = await page.locator("video").evaluate((video: HTMLVideoElement) => video.videoWidth / video.videoHeight);
      expect(rects.video.width / rects.video.height).toBeCloseTo(intrinsicRatio, 2);
      expect((rects.video.left + rects.video.right) / 2).toBeCloseTo((viewport.width - (safeArea ? 20 : 0)) / 2, 0);
      expect((rects.video.top + rects.video.bottom) / 2).toBeCloseTo((viewport.height + (safeArea ? 47 - 34 : 0)) / 2, 0);
      await expect(page.locator(".modal-head")).toHaveCount(0);
      expect(rects.video.height).toBeGreaterThan(100);
      expect(rects.modal.bottom).toBeLessThanOrEqual(viewport.height - (safeArea ? 34 : 0));
      expect(rects.modal.top).toBeGreaterThanOrEqual(safeArea ? 47 : 0);
      expect(rects.download.top).toBe(rects.close.top);
      expect(rects.close.left - rects.download.right).toBe(10);
      expect(rects.close.right).toBeLessThanOrEqual(viewport.width - (safeArea ? 20 : 0));
      expect(rects.download.top).toBeGreaterThanOrEqual(safeArea ? 47 : 0);

      expect(await page.locator("video").evaluate((video) => getComputedStyle(video).objectFit)).toBe("contain");
      if (viewport.width === 776 && !safeArea) {
        await page.screenshot({ path: `output/e2e/media-preview-${landscape ? "landscape" : "portrait"}-${page.context().browser()!.browserType().name()}-776.png` });
      }
    }
  }
  await page.getByRole("button", { name: "下载", exact: true }).click();
  await page.evaluate(() => (window as unknown as { startTransfer: () => void }).startTransfer());
  await expect(page.locator(".media-transfer-overlay")).toBeVisible();
  await expect(page.getByRole("button", { name: "下载", exact: true })).toBeDisabled();
  const transferRects = await page.locator(".media-preview-body").evaluate((body) => {
    const rect = body.getBoundingClientRect();
    const overlay = body.querySelector(".media-transfer-overlay")!.getBoundingClientRect();
    return { body: { top: rect.top, bottom: rect.bottom }, overlay: { top: overlay.top, bottom: overlay.bottom } };
  });
  expect(transferRects.overlay).toEqual(transferRects.body);
  await page.getByRole("button", { name: "取消", exact: true }).click();
  await expect(page.locator("video")).toBeVisible();
  await page.getByRole("button", { name: "关闭预览" }).click();
  expect(await page.evaluate(() => (window as unknown as { mediaPreviewEvents: { closes: number; downloads: number; cancels: number } }).mediaPreviewEvents))
    .toEqual({ closes: 1, downloads: 1, cancels: 1 });
}

test("portrait videos fit the preview body and download sits beside close at every viewport", async ({ page }) => {
  await assertVideoFit(page);
  await assertVideoFit(page, true);
});

test("WebKit keeps portrait video and preview controls within the viewport", async ({ baseURL }) => {
  const { browser, close } = await launchWebKitServer();
  try {
    const page = await browser.newPage({ baseURL, hasTouch: true, isMobile: true });
    await assertVideoFit(page);
    await assertVideoFit(page, true);
  } finally {
    await close();
  }
});

async function assertVideoThumbnail(page: Page) {
  await page.route("**/video-thumbnail-harness", route => route.fulfill({ contentType: "text/html", body: '<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"></head><body style="margin:0"><div style="height:2000px"></div><div id="host"></div></body></html>' }));
  await page.goto("/video-thumbnail-harness");
  await page.evaluate(async (videoUrl) => {
    const path = "/src/client/features/messages/MessageVideoThumbnail.vue";
    const source = await (await fetch(path)).text();
    const vuePath = /from ["']([^"']*\/vue\.js[^"']*)["']/.exec(source)?.[1];
    if (!vuePath) throw new Error("missing Vue runtime");
    const { createApp, h, ref } = await import(vuePath) as typeof import("vue");
    const { default: Thumbnail } = await import(path);
    const broken = ref(false);
    const events = { opens: 0 };
    createApp({ render: () => h(Thumbnail, { key: String(broken.value), src: broken.value ? "data:video/mp4;base64,aW52YWxpZA==" : videoUrl, fileName: "很长的视频名称.mp4", onOpen: () => { events.opens++; } }) }).mount(document.getElementById("host")!);
    Object.assign(window, { thumbnailEvents: events, breakVideo: () => { broken.value = true; } });
  }, portraitVideo);
  const thumbnail = page.getByRole("button", { name: "播放视频：很长的视频名称.mp4" });
  await expect(thumbnail.locator("video")).toHaveCount(0);
  await thumbnail.scrollIntoViewIfNeeded();
  const video = thumbnail.locator("video");
  await expect.poll(() => video.evaluate((node: HTMLVideoElement) => node.readyState)).toBeGreaterThanOrEqual(2);
  expect(await video.evaluate((node: HTMLVideoElement) => ({ paused: node.paused, muted: node.muted, controls: node.controls }))).toEqual({ paused: true, muted: true, controls: false });
  await expect(thumbnail.locator(".video-thumbnail-play")).toBeVisible();
  for (const width of [360, 390, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await thumbnail.scrollIntoViewIfNeeded();
    const box = (await thumbnail.boundingBox())!;
    expect(box.width).toBeLessThanOrEqual(width);
    expect(box.height).toBeLessThanOrEqual(301);
    expect(box.width / box.height).toBeCloseTo(360 / 780, 2);
  }
  await thumbnail.focus();
  await page.keyboard.press("Enter");
  expect(await page.evaluate(() => (window as unknown as { thumbnailEvents: { opens: number } }).thumbnailEvents.opens)).toBe(1);
  await page.evaluate(() => (window as unknown as { breakVideo: () => void }).breakVideo());
  await expect(thumbnail).toContainText("点击播放视频");
  await thumbnail.click();
  expect(await page.evaluate(() => (window as unknown as { thumbnailEvents: { opens: number } }).thumbnailEvents.opens)).toBe(2);
}

test("video thumbnails lazy-load a silent still frame and stay keyboard accessible after errors", async ({ page }) => {
  await assertVideoThumbnail(page);
});

test("WebKit displays the video thumbnail without autoplay", async ({ baseURL }) => {
  const { browser, close } = await launchWebKitServer();
  try {
    const page = await browser.newPage({ baseURL, hasTouch: true, isMobile: true });
    await assertVideoThumbnail(page);
  } finally {
    await close();
  }
});
