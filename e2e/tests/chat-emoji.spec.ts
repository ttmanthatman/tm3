import { expect, test, type BrowserContext } from "@playwright/test";
import sharp from "sharp";
import { CHRISTMAS_THEME } from "../../src/shared/themes.js";
import { prepareChatLogin } from "../helpers/chat.js";
import { launchWebKitServer } from "../helpers/webkit.js";
import { E2E_ADMIN, E2E_CHANNELS, E2E_MEMBER } from "../seed-data.js";

const gif = Buffer.from("R0lGODlhEAAQAIAAAExpcf8AACH/C05FVFNDQVBFMi4wAwEAAAAh+QQFMgAAACwAAAAAEAAQAAACDoyPqcvtD6OctNqLsz4FACH5BAUyAAAALAAAAAAQABAAgExpcQAA/wIOjI+py+0Po5y02ouzPgUAOw==", "base64");

for (const scenario of [
  { width: 360, height: 780, browserName: "chromium" as const },
  { width: 390, height: 844, browserName: "chromium" as const },
  { width: 1280, height: 900, browserName: "chromium" as const },
  { width: 390, height: 844, browserName: "webkit" as const }
]) {
  test(`${scenario.browserName} ${scenario.width}px: emoji selection, dismissal and persisted rendering`, async ({ browser, baseURL }) => {
    const owned = scenario.browserName === "webkit" ? await launchWebKitServer() : null;
    let context: BrowserContext | undefined;
    try {
      context = await (owned?.browser ?? browser).newContext({
        viewport: { width: scenario.width, height: scenario.height }, baseURL
      });
      const page = await context.newPage();
      await page.route("**/*", async (route) => {
        const host = new URL(route.request().url()).hostname;
        if (["127.0.0.1", "localhost"].includes(host)) await route.continue();
        else await route.abort("blockedbyclient");
      });
      await page.goto("/");
      await page.getByPlaceholder("用户名").fill(E2E_ADMIN.username);
      await page.getByPlaceholder("密码").fill(E2E_ADMIN.password);
      await page.getByRole("button", { name: "登录", exact: true }).click();
      await expect(page.getByTestId("active-channel-name")).toHaveText(E2E_CHANNELS.default);
      const textarea = page.locator(".composer textarea");
      const prefix = `表情验收${scenario.browserName}${scenario.width}-${Date.now()}`;
      await textarea.fill(`${prefix}选中尾巴`);
      await textarea.evaluate((element, start) => element.setSelectionRange(start, start + 2), prefix.length);
      const trigger = page.getByRole("button", { name: "表情", exact: true });
      await trigger.click();
      const picker = page.getByRole("dialog", { name: "表情选择" });
      await expect(picker).toBeVisible();
      await expect(picker.locator(".emoji-picker-grid button")).toHaveCount(109);
      const rect = await picker.boundingBox();
      expect(rect).not.toBeNull();
      expect(rect!.x).toBeGreaterThanOrEqual(0);
      expect(rect!.y).toBeGreaterThanOrEqual(0);
      expect(rect!.x + rect!.width).toBeLessThanOrEqual(scenario.width);
      expect(rect!.y + rect!.height).toBeLessThanOrEqual(scenario.height);
      const defaultGroup = picker.getByRole("button", { name: "默认表情", exact: true });
      const customGroup = picker.getByRole("button", { name: "自定义表情", exact: true });
      await expect(defaultGroup).toHaveAttribute("aria-pressed", "true");
      for (const button of [defaultGroup, customGroup]) {
        await expect(button).toHaveText("");
        const { width, height, dx, dy } = await button.evaluate(element => {
          const box = element.getBoundingClientRect();
          const icon = element.querySelector("svg")!.getBoundingClientRect();
          return {
            width: box.width,
            height: box.height,
            dx: Math.abs(box.x + box.width / 2 - (icon.x + icon.width / 2)),
            dy: Math.abs(box.y + box.height / 2 - (icon.y + icon.height / 2))
          };
        });
        expect(width).toBe(height);
        expect(dx).toBeLessThanOrEqual(0.5);
        expect(dy).toBeLessThanOrEqual(0.5);
      }
      await customGroup.click();
      await expect(customGroup).toHaveAttribute("aria-pressed", "true");
      await expect(picker.getByRole("button", { name: "上传表情" })).toBeVisible();
      await expect(picker.getByRole("searchbox")).toBeHidden();
      await defaultGroup.click();
      await picker.getByRole("searchbox", { name: "搜索表情" }).fill("微笑");
      await expect(picker.locator(".emoji-picker-grid button")).toHaveCount(1);
      await expect.poll(() => picker.locator("img").evaluate((image) => image.complete && image.naturalWidth > 0)).toBe(true);
      await page.screenshot({ path: `output/e2e/chat-emoji-${scenario.browserName}-${scenario.width}.png` });
      await picker.getByRole("button", { name: "微笑", exact: true }).click();
      await expect(picker).toBeHidden();
      await expect(textarea).toHaveValue(`${prefix}[微笑]尾巴`);
      await expect(textarea).toBeFocused();
      expect(await textarea.evaluate((element) => element.selectionStart)).toBe(prefix.length + 4);

      await trigger.click();
      await picker.getByRole("searchbox").fill("不存在的表情");
      await expect(picker.getByRole("status")).toHaveText("没有找到表情");
      await page.keyboard.press("Escape");
      await expect(picker).toBeHidden();
      await expect(trigger).toBeFocused();
      await trigger.click();
      await page.getByTestId("active-channel-name").click();
      await expect(picker).toBeHidden();

      await page.getByRole("button", { name: "发送", exact: true }).click();
      const row = page.locator(".message-row").filter({ hasText: prefix });
      await expect(row).toBeVisible();
      await expect(row.locator("img.wechat-emoji")).toHaveAttribute("alt", "[微笑]");
      await expect.poll(() => row.locator("img.wechat-emoji").evaluate((image) => image.complete && image.naturalWidth > 0)).toBe(true);
      await page.reload();
      await expect(row.locator("img.wechat-emoji")).toBeVisible();
      await expect(textarea).toHaveValue("");

      const rendered = await page.evaluate(async () => {
        const modulePath = "/src/client/features/messages/wechatEmojiHtml.ts";
        const { renderWechatEmojiHtml } = await import(modulePath);
        const root = document.createElement("div");
        root.innerHTML = renderWechatEmojiHtml('<strong>[微笑][合十]</strong><code>[微笑]</code><pre>[微笑]</pre><a href="https://example.com/[微笑]">[微笑]</a><span title="[微笑]">[未知]&lt;script&gt;</span>');
        return {
          images: root.querySelectorAll("img").length,
          code: root.querySelector("code")?.textContent,
          pre: root.querySelector("pre")?.textContent,
          link: root.querySelector("a")?.outerHTML,
          span: root.querySelector("span")?.outerHTML,
          scripts: root.querySelectorAll("script").length
        };
      });
      expect(rendered.images).toBe(2);
      expect(rendered.code).toBe("[微笑]");
      expect(rendered.pre).toBe("[微笑]");
      expect(rendered.link).toContain('href="https://example.com/[微笑]"');
      expect(rendered.link).toContain(">[微笑]</a>");
      expect(rendered.span).toContain('[未知]&lt;script&gt;');
      expect(rendered.scripts).toBe(0);
    } finally {
      try {
        await context?.close();
      } finally {
        await owned?.close();
      }
    }
  });
}

test("自定义表情支持静态图、动图和消息引用，并以透明无边框样式持久显示", async ({ page, request }) => {
  test.setTimeout(60_000);
  const name = `验收动图-${Date.now()}`;
  const staticName = `透明表情-${Date.now()}`;
  const png = await sharp({
    create: { width: 320, height: 240, channels: 4, background: { r: 250, g: 130, b: 50, alpha: 0.5 } }
  }).png().toBuffer();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route("**/*", route => new URL(route.request().url()).hostname === "127.0.0.1" ? route.continue() : route.abort());
  await page.goto("/");
  await page.getByPlaceholder("用户名").fill(E2E_ADMIN.username);
  await page.getByPlaceholder("密码").fill(E2E_ADMIN.password);
  await page.getByRole("button", { name: "登录", exact: true }).click();
  await expect(page.getByTestId("active-channel-name")).toHaveText(E2E_CHANNELS.default);
  const panel = page.getByRole("dialog", { name: "表情选择" });
  const openStickerPanel = async () => {
    await page.getByRole("button", { name: "表情", exact: true }).click();
    const customGroup = panel.getByRole("button", { name: "自定义表情", exact: true });
    if (await customGroup.getAttribute("aria-pressed") === "false") await customGroup.click();
  };
  const textarea = page.locator(".composer textarea");
  await textarea.fill("保留的文字草稿");
  await openStickerPanel();
  const upload = panel.getByLabel("选择表情图片");
  const chooseFile = page.waitForEvent("filechooser");
  await panel.getByRole("button", { name: "上传表情" }).click();
  await (await chooseFile).setFiles({ name: "invalid.gif", mimeType: "image/gif", buffer: Buffer.from("invalid") });
  await expect(panel.getByRole("alert")).toContainText("invalid.gif");
  await upload.setInputFiles({ name: `${name}.gif`, mimeType: "image/gif", buffer: gif });
  await expect(panel.getByRole("button", { name: `发送 ${name}` })).toBeEnabled();
  await expect.poll(() => panel.locator(".chat-sticker-grid img").first().evaluate(image => image.complete && image.naturalWidth > 0)).toBe(true);
  const headers = { Authorization: `Bearer ${await page.evaluate(() => localStorage.getItem("team-chat-token"))}` };
  const list = await request.get("/api/chat-stickers", { headers });
  const { stickers } = await list.json();
  const id = stickers.find((sticker: { name: string }) => sticker.name === name).id;
  const asset = `/api/chat-stickers/${encodeURIComponent(id)}/content`;
  expect((await request.get(asset)).status()).toBe(401);
  const member = { ...E2E_MEMBER, username: `sticker-member-${Date.now()}` };
  const registered = await request.post("/api/admin/accounts", { headers, data: member });
  expect(registered.ok()).toBe(true);
  const { account } = await registered.json();
  try {
    const memberLogin = await request.post("/api/auth/login", { data: member });
    expect(memberLogin.ok()).toBe(true);
    const memberHeaders = { Authorization: `Bearer ${(await memberLogin.json()).token}` };
    expect((await request.get(asset, { headers: memberHeaders })).status()).toBe(404);
    await request.delete(`/api/chat-stickers/${encodeURIComponent(id)}`, { headers: memberHeaders });
  } finally {
    await request.delete(`/api/admin/accounts/${account.id}`, { headers });
  }
  expect(await (await request.get(asset, { headers })).body()).toEqual(gif);

  const channels = await request.get("/api/channels", { headers });
  await expect(channels).toBeOK();
  const { channels: channelList } = await channels.json() as { channels: Array<{ name: string; id: number }> };
  const channelId = channelList.find(channel => channel.name === E2E_CHANNELS.default)!.id;
  const secondaryId = channelList.find(channel => channel.name === E2E_CHANNELS.secondary)!.id;
  const targetText = "这张表情回应的消息";
  const quoted = await request.post("/api/messages", { headers, data: { channelId, content: targetText } });
  await expect(quoted).toBeOK();
  const { message: target } = await quoted.json();
  const crossChannel = await request.post("/api/files/upload", {
    headers,
    multipart: {
      channelId: String(secondaryId), sticker: "1", replyToId: String(target.id),
      file: { name: "跨频道引用.gif", mimeType: "image/gif", buffer: gif }
    }
  });
  expect(crossChannel.status()).toBe(400);
  await panel.getByRole("button", { name: "关闭表情" }).click();
  const quotedBubble = page.locator(`[data-message-id="${target.id}"] .bubble`);
  await expect(quotedBubble).toBeVisible();
  await quotedBubble.scrollIntoViewIfNeeded();
  const box = (await quotedBubble.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  const quoteAction = page.getByRole("button", { name: "引用", exact: true });
  await expect(quoteAction).toBeVisible();
  await page.mouse.up();
  await quoteAction.click();
  await expect(page.locator(".reply-bar")).toContainText(targetText);
  await openStickerPanel();

  const publish = page.waitForResponse(response => response.url().endsWith("/api/files/upload") && response.request().method() === "POST");
  await panel.getByRole("button", { name: `发送 ${name}` }).click();
  const published = await publish;
  expect(published.ok()).toBe(true);
  const { message } = await published.json();
  expect(message).toMatchObject({
    type: "image", fileName: `${name}.gif`, payload: { kind: "chat_sticker" }, replyTo: { id: target.id }
  });
  await expect(page.locator(".reply-bar")).toHaveCount(0);
  await expect(page.locator(`[data-message-id="${message.id}"] .reply-preview`)).toContainText(targetText);
  expect(await (await request.get(`/api/files/${message.id}`, { headers })).body()).toEqual(gif);
  await expect(textarea).toHaveValue("保留的文字草稿");

  await openStickerPanel();
  await upload.setInputFiles({ name: `${staticName}.png`, mimeType: "image/png", buffer: png });
  await expect(panel.locator(".chat-sticker-grid button").last()).toHaveAccessibleName("上传表情");
  const staticUpload = page.waitForResponse(response => response.url().endsWith("/api/files/upload") && response.request().method() === "POST");
  await panel.getByRole("button", { name: `发送 ${staticName}` }).click();
  const staticResponse = await staticUpload;
  expect(staticResponse.ok()).toBe(true);
  const { message: staticMessage } = await staticResponse.json();
  expect(await (await request.get(`/api/files/${staticMessage.id}`, { headers })).body()).toEqual(png);

  const ordinary = await request.post("/api/files/upload", {
    headers,
    multipart: {
      channelId: String(message.channelId),
      originalImage: "1",
      file: { name: "普通图片.png", mimeType: "image/png", buffer: png }
    }
  });
  expect(ordinary.ok()).toBe(true);
  const { message: ordinaryMessage } = await ordinary.json();
  expect(ordinaryMessage.payload.kind).toBeUndefined();

  await page.route("**/api/settings/appearance", async route => {
    const response = await route.fetch();
    const appearance = await response.json();
    await route.fulfill({ response, json: { ...appearance, defaultTheme: CHRISTMAS_THEME } });
  });
  await page.reload();
  await expect(page.getByTestId("active-channel-name")).toHaveText(E2E_CHANNELS.default);
  await expect(page.locator(".chat-pane")).toHaveClass(/snow-caps/);
  await expect(page.locator(`[data-message-id="${message.id}"] .reply-preview`)).toContainText(targetText);
  const bubble = page.locator(`[data-message-id="${staticMessage.id}"] .sticker-bubble`);
  const preview = bubble.getByRole("button", { name: "查看表情" });
  await expect(bubble.locator(".bubble-snow-cap")).toHaveCount(0);
  await expect(preview).toHaveCSS("width", "72px");
  await expect(preview).toHaveCSS("height", "54px");
  for (const element of [bubble, preview]) {
    await expect(element).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    await expect(element).toHaveCSS("border-top-width", "0px");
    await expect(element).toHaveCSS("box-shadow", "none");
  }
  const stickerImage = preview.locator("img");
  await expect.poll(() => stickerImage.evaluate(image => image.complete && image.naturalWidth > 0)).toBe(true);
  expect(await stickerImage.evaluate(image => {
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d")!;
    context.drawImage(image, 0, 0);
    return context.getImageData(0, 0, 1, 1).data[3];
  })).toBe(128);
  const ordinaryRow = page.locator(`[data-message-id="${ordinaryMessage.id}"]`);
  await expect(ordinaryRow.locator(".sticker-bubble")).toHaveCount(0);
  await expect(ordinaryRow.locator(".bubble-snow-cap")).toHaveCount(1);
  await expect(ordinaryRow.getByRole("button", { name: "查看图片" })).toBeVisible();

  await openStickerPanel();
  await expect(panel.getByRole("button", { name: `发送 ${name}` })).toBeEnabled();
  const themeTextColor = await page.locator(".app-shell").evaluate(shell => {
    const label = document.createElement("span");
    label.style.color = "var(--text)";
    shell.append(label);
    const color = getComputedStyle(label).color;
    label.remove();
    return color;
  });
  await expect(panel.getByRole("button", { name: "自定义表情", exact: true })).toHaveCSS("color", themeTextColor);
  await expect(panel.getByRole("button", { name: "上传表情" })).toHaveCSS("color", themeTextColor);
  await page.screenshot({ path: "output/e2e/chat-sticker-390.png" });
  await panel.getByRole("button", { name: "管理", exact: true }).click();
  await panel.getByRole("button", { name: `移除 ${name}` }).click();
  await expect(panel.getByRole("button", { name: `移除 ${name}` })).toHaveCount(0);
  const removeStatic = panel.getByRole("button", { name: `移除 ${staticName}` });
  await removeStatic.click();
  await expect(removeStatic).toHaveCount(0);
  expect((await request.get(asset, { headers })).status()).toBe(404);
  expect(await (await request.get(`/api/files/${message.id}`, { headers })).body()).toEqual(gif);
});

test("长按收藏公开动图后，两位成员实时共享，撤回原图后同步移除", async ({ page, browser, baseURL, request }) => {
  test.setTimeout(75_000);
  const viewport = { width: 390, height: 844 };
  await page.setViewportSize(viewport);
  const headers = { Authorization: `Bearer ${await prepareChatLogin(page, E2E_ADMIN)}` };
  const member = { ...E2E_MEMBER, username: `shared-sticker-member-${Date.now()}` };
  const registered = await request.post("/api/admin/accounts", { headers, data: member });
  await expect(registered).toBeOK();
  const { account } = await registered.json();
  const secondContext = await browser.newContext({ baseURL, viewport });
  try {
    const memberHeaders = { Authorization: `Bearer ${await prepareChatLogin(secondContext, member)}` };
    const second = await secondContext.newPage();
    for (const surface of [page, second]) {
      await surface.route("**/*", route => new URL(route.request().url()).hostname === "127.0.0.1" ? route.continue() : route.abort());
    }
    const channels = await request.get("/api/channels", { headers });
    await expect(channels).toBeOK();
    const { channels: items } = await channels.json();
    const channelId = items.find((channel: { name: string }) => channel.name === E2E_CHANNELS.default).id;
    const name = `共享动图-${Date.now()}`;
    const upload = await request.post("/api/files/upload", {
      headers: memberHeaders,
      multipart: {
        channelId: String(channelId),
        originalImage: "1",
        file: { name: `${name}.gif`, mimeType: "image/gif", buffer: gif }
      }
    });
    await expect(upload).toBeOK();
    const { message } = await upload.json();
    const stickerRoute = `/api/chat-stickers/from-message/${message.id}`;
    const libraryRoute = "/api/chat-stickers/shared";
    const sharedButtonName = `发送 ${name}`;
    expect((await request.put(stickerRoute)).status()).toBe(401);

    const privateResponse = await request.post("/api/channels", {
      headers, data: { name: `私密表情验收-${Date.now()}`, isPrivate: true }
    });
    await expect(privateResponse).toBeOK();
    const { channel: privateChannel } = await privateResponse.json();
    const privateUpload = await request.post("/api/files/upload", {
      headers,
      multipart: {
        channelId: String(privateChannel.id),
        originalImage: "1",
        file: { name: "私密动图.gif", mimeType: "image/gif", buffer: gif }
      }
    });
    await expect(privateUpload).toBeOK();
    const { message: privateMessage } = await privateUpload.json();
    const privateRoute = `/api/chat-stickers/from-message/${privateMessage.id}`;
    expect(await (await request.get(privateRoute, { headers })).json()).toEqual({ status: "unavailable" });
    expect((await request.put(privateRoute, { headers })).status()).toBe(404);
    expect((await request.put(privateRoute, { headers: memberHeaders })).status()).toBe(404);

    const png = await sharp({ create: { width: 16, height: 16, channels: 3, background: "#334455" } }).png().toBuffer();
    const still = await request.post("/api/files/upload", {
      headers,
      multipart: {
        channelId: String(channelId),
        originalImage: "1",
        file: { name: "静态图.png", mimeType: "image/png", buffer: png }
      }
    });
    await expect(still).toBeOK();
    const { message: stillMessage } = await still.json();
    const stillRoute = `/api/chat-stickers/from-message/${stillMessage.id}`;
    expect(await (await request.get(stillRoute, { headers })).json()).toEqual({ status: "unavailable" });
    expect((await request.put(stillRoute, { headers })).status()).toBe(400);

    await Promise.all([page.goto("/"), second.goto("/")]);
    for (const surface of [page, second]) {
      await expect(surface.getByTestId("active-channel-name")).toHaveText(E2E_CHANNELS.default);
    }
    const row = page.locator(`[data-message-id="${message.id}"]`);
    const otherRow = second.locator(`[data-message-id="${message.id}"]`);
    const preview = row.getByRole("button", { name: "查看图片" });
    await expect(preview).toBeVisible();
    await expect(otherRow.getByRole("button", { name: "查看图片" })).toBeVisible();
    await second.getByRole("button", { name: "表情", exact: true }).click();
    const panel = second.getByRole("dialog", { name: "表情选择" });
    await panel.getByRole("button", { name: "自定义表情", exact: true }).click();
    await expect(panel.getByRole("button", { name: "上传表情" })).toBeVisible();
    const sendSaved = panel.getByRole("button", { name: sharedButtonName, exact: true });
    await expect(sendSaved).toHaveCount(0);

    const box = await preview.boundingBox();
    expect(box).not.toBeNull();
    await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
    await page.mouse.down();
    await expect(page.getByRole("button", { name: "收藏到表情包", exact: true })).toBeVisible();
    await page.mouse.up();
    await page.getByRole("button", { name: "收藏到表情包", exact: true }).click();

    for (const item of [row, otherRow]) {
      await expect(item.locator(".sticker-bubble")).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
      await expect(item.getByRole("button", { name: "查看表情" })).toHaveCSS("border-top-width", "0px");
    }
    await expect(sendSaved).toBeEnabled();
    await expect(await request.put(stickerRoute, { headers: memberHeaders })).toBeOK();
    const library = await request.get(libraryRoute, { headers: memberHeaders });
    await expect(library).toBeOK();
    const { stickers } = await library.json() as { stickers: Array<{ sourceMessageId: number }> };
    expect(stickers.filter(sticker => sticker.sourceMessageId === message.id)).toHaveLength(1);

    await panel.getByRole("button", { name: "管理", exact: true }).click();
    const hideResponse = second.waitForResponse(response => response.url().endsWith(stickerRoute) && response.request().method() === "DELETE");
    await panel.getByRole("button", { name: "隐藏共享表情 " + name, exact: true }).click();
    expect((await hideResponse).status()).toBe(204);
    await expect(panel.getByRole("button", { name: "隐藏共享表情 " + name, exact: true })).toHaveCount(0);
    const hidden = await request.get(libraryRoute, { headers: memberHeaders });
    expect((await hidden.json()).stickers).not.toContainEqual(expect.objectContaining({ sourceMessageId: message.id }));
    const stillShared = await request.get(libraryRoute, { headers });
    expect((await stillShared.json()).stickers).toContainEqual(expect.objectContaining({ sourceMessageId: message.id }));
    expect(await (await request.get(stickerRoute, { headers: memberHeaders })).json()).toEqual({ status: "available" });
    await expect(await request.put(stickerRoute, { headers: memberHeaders })).toBeOK();
    await expect(sendSaved).toBeEnabled();

    await second.reload();
    await expect(otherRow.getByRole("button", { name: "查看表情" })).toBeVisible();
    await second.getByRole("button", { name: "表情", exact: true }).click();
    await panel.getByRole("button", { name: "自定义表情", exact: true }).click();
    const sent = second.waitForResponse(response => response.url().endsWith("/api/files/upload") && response.request().method() === "POST");
    await sendSaved.click();
    const published = await sent;
    expect(published.ok()).toBe(true);
    const { message: resent } = await published.json();
    expect(resent).toMatchObject({ type: "image", payload: { kind: "chat_sticker" } });
    expect(await (await request.get(`/api/files/${resent.id}`, { headers })).body()).toEqual(gif);

    await second.getByRole("button", { name: "表情", exact: true }).click();
    await expect(sendSaved).toBeEnabled();
    const recall = await request.post(`/api/messages/${message.id}/recall`, { headers: memberHeaders });
    await expect(recall).toBeOK();
    await expect(sendSaved).toHaveCount(0);
    await expect(second.locator(`[data-message-id="${resent.id}"] .sticker-bubble`)).toBeVisible();
  } finally {
    await secondContext.close();
    await request.delete(`/api/admin/accounts/${account.id}`, { headers });
  }
});
