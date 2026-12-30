import { openBibleHome } from "../helpers/bible.js";
import { focusChat } from "../helpers/chat.js";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { E2E_ADMIN, E2E_CHANNELS, E2E_MEMBER } from "../seed-data.js";
import { APP_VERSION } from "../../src/shared/release.js";

async function blockPublicNetwork(page: Page) {
  await page.route("**/*", async (route) => {
    const hostname = new URL(route.request().url()).hostname;
    if (hostname === "127.0.0.1" || hostname === "localhost") {
      await route.continue();
      return;
    }
    await route.abort("blockedbyclient");
  });
}

async function loginAsAdmin(page: Page) {
  await page.goto("/");
  await page.getByPlaceholder("用户名").fill(E2E_ADMIN.username);
  await page.getByPlaceholder("密码").fill(E2E_ADMIN.password);
  await page.getByRole("button", { name: "登录", exact: true }).click();
  await expect(page.getByTestId("active-channel-name")).toHaveText(E2E_CHANNELS.default);
  await waitForChatSocket(page);
  await focusChat(page);
}

async function expectPopoverNearAnchor(page: Page, anchor: Locator, popover: Locator) {
  await expect(anchor).toBeVisible();
  await expect(popover).toBeVisible();
  const viewport = page.viewportSize();
  if (!viewport) throw new Error("浏览器视口不可用");
  // 弹层在视口变化后经 requestAnimationFrame 异步重新定位，几何断言必须轮询等待其稳定，
  // 否则会读到上一帧的旧坐标（曾经因此稳定复现 481px 的假错位）。
  await expect
    .poll(async () => {
      const anchorRect = await anchor.evaluate((element) => {
        const rect = element.getBoundingClientRect();
        return { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom };
      });
      const popoverRect = await popover.evaluate((element) => {
        const rect = element.getBoundingClientRect();
        return { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom };
      });
      if (
        popoverRect.left < 11 ||
        popoverRect.top < 11 ||
        popoverRect.right > viewport.width - 11 ||
        popoverRect.bottom > viewport.height - 11
      ) return 1e9;
      const horizontalGap = Math.max(anchorRect.left - popoverRect.right, popoverRect.left - anchorRect.right, 0);
      const verticalGap = Math.max(anchorRect.top - popoverRect.bottom, popoverRect.top - anchorRect.bottom, 0);
      return Math.hypot(horizontalGap, verticalGap);
    }, { timeout: 3000 })
    .toBeLessThanOrEqual(12);
}

async function readChatSocket(page: Page) {
  return page.evaluate(() => {
    const root = document.querySelector("#app") as HTMLElement & { __vue_app__?: { _context?: { provides?: Record<PropertyKey, unknown> } } };
    const provides = root?.__vue_app__?._context?.provides;
    const pinia = Reflect.ownKeys(provides || {}).map((key) => provides?.[key]).find((value) => value && typeof value === "object" && "_s" in value) as
      | { _s?: Map<string, Record<string, unknown>> }
      | undefined;
    const store = [...(pinia?._s?.values() || [])].find((candidate) => "connectionState" in candidate && "socket" in candidate);
    const socket = store?.socket as { connected?: boolean } | undefined;
    return { socketFound: Boolean(socket), connected: socket?.connected === true };
  });
}

async function waitForChatSocket(page: Page, connected = true) {
  await expect.poll(() => readChatSocket(page).then((state) => state.connected)).toBe(connected);
}

async function setChatSocketConnection(page: Page, connected: boolean) {
  await page.evaluate((shouldConnect) => {
    const root = document.querySelector("#app") as HTMLElement & { __vue_app__?: { _context?: { provides?: Record<PropertyKey, unknown> } } };
    const provides = root?.__vue_app__?._context?.provides;
    const pinia = Reflect.ownKeys(provides || {}).map((key) => provides?.[key]).find((value) => value && typeof value === "object" && "_s" in value) as
      | { _s?: Map<string, Record<string, unknown>> }
      | undefined;
    const store = [...(pinia?._s?.values() || [])].find((candidate) => "connectionState" in candidate && "socket" in candidate);
    const socket = store?.socket as { connect: () => unknown; disconnect: () => unknown } | undefined;
    if (!socket) throw new Error("chat socket was not found");
    if (shouldConnect) socket.connect();
    else socket.disconnect();
  }, connected);
  await waitForChatSocket(page, connected);
}

async function openAccountsAdmin(page: Page) {
  await page.getByRole("button", { name: "更多管理功能", exact: true }).click();
  await page.getByRole("menuitem", { name: "系统设置", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "管理面板" })).toBeVisible();
  await page.getByRole("button", { name: /用户与权限/ }).click();
  await expect(page.getByText("新增用户", { exact: true })).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  await blockPublicNetwork(page);
});

test("版本更新分隔提示在点击、后续消息和刷新后保留", async ({ page }) => {
  await page.setViewportSize({ width: 1378, height: 1118 });
  await loginAsAdmin(page);
  const notice = page.locator(".version-update-separator").filter({ hasText: `聊天室刚刚更新到版本 ${APP_VERSION}` });
  await expect(notice).toBeVisible();
  const key = await notice.getAttribute("data-timeline-key");
  await notice.click();
  const settings = page.getByRole("dialog", { name: "个人设置" });
  await expect(settings).toBeVisible();
  await settings.getByRole("button", { name: "关闭设置", exact: true }).click();
  await expect(notice).toBeVisible();
  const content = `版本标记之后的消息 ${Date.now()}`;
  await page.locator(".composer textarea").fill(content);
  await page.getByRole("button", { name: "发送", exact: true }).click();
  const message = page.locator(".message-row").filter({ hasText: content });
  await expect(message).toBeVisible();
  const id = await message.getAttribute("data-message-id");
  const expectMarkerBeforeMessage = async () => {
    await expect(notice).toHaveAttribute("data-timeline-key", key!);
    await expect(page.locator(`[data-message-id="${id}"]`)).toBeVisible();
    expect(await notice.evaluate((element, messageId) => {
      const next = document.querySelector(`[data-message-id="${messageId}"]`);
      return !!next && !!(element.compareDocumentPosition(next) & Node.DOCUMENT_POSITION_FOLLOWING);
    }, id)).toBeTruthy();
  };
  await expectMarkerBeforeMessage();
  await page.reload();
  await expect(page.getByTestId("active-channel-name")).toHaveText(E2E_CHANNELS.default);
  await expectMarkerBeforeMessage();
});

test("管理员登录并进入默认频道", async ({ page }) => {
  await loginAsAdmin(page);
  await expect(page.getByRole("button", { name: "退出", exact: true })).toBeVisible();

  await page.getByRole("button", { name: "更多管理功能", exact: true }).click();
  const chatTools = page.getByRole("menu", { name: "聊天管理功能" });
  await expect(chatTools).toBeVisible();
  await expect(chatTools.getByRole("group", { name: /消息字体大小/ })).toBeVisible();
  await expect(chatTools.getByRole("menuitem", { name: "成员列表", exact: true })).toBeVisible();
  await expect(chatTools.getByRole("menuitem", { name: "消息多选", exact: true })).toBeVisible();
  await expect(chatTools.getByRole("menuitem", { name: "系统设置", exact: true })).toBeVisible();
  await page.locator(".messages-scroll").click({ position: { x: 8, y: 8 } });
  await expect(chatTools).toBeHidden();
});

test("同一发送请求在 ACK 重试后只落一条消息", async ({ page }) => {
  await loginAsAdmin(page);
  const content = `ACK 重放回归 ${Date.now()}`;
  const result = await page.evaluate(async (text) => {
    const root = document.querySelector("#app") as HTMLElement & { __vue_app__?: { _context?: { provides?: Record<PropertyKey, unknown> } } };
    const provides = root?.__vue_app__?._context?.provides;
    const pinia = Reflect.ownKeys(provides || {}).map((key) => provides?.[key]).find((value) => value && typeof value === "object" && "_s" in value) as
      | { _s?: Map<string, Record<string, unknown>> }
      | undefined;
    const store = [...(pinia?._s?.values() || [])].find((candidate) => "connectionState" in candidate && "socket" in candidate);
    const socket = store?.socket as { timeout: (ms: number) => { emit: (event: string, data: unknown, ack: (error: Error | null, result?: { success?: boolean; messageId?: number; deduplicated?: boolean; state?: string }) => void) => void } } | undefined;
    if (!socket || typeof store?.currentChannelId !== "number") throw new Error("chat socket was not found");
    const clientRequestId = crypto.randomUUID();
    const send = () => new Promise<{ success?: boolean; messageId?: number; deduplicated?: boolean }>((resolve, reject) => {
      socket.timeout(10_000).emit("message:send", { channelId: store.currentChannelId, content: text, type: "text", clientRequestId }, (error, ack) => error ? reject(error) : resolve(ack || {}));
    });
    const first = await send();
    const replay = await send();
    const status = await new Promise<{ state?: string; messageId?: number }>((resolve, reject) => {
      socket.timeout(10_000).emit("message:status", { clientRequestId }, (error, ack) => error ? reject(error) : resolve(ack || {}));
    });
    return { first, replay, status };
  }, content);
  expect(result.first.success).toBe(true);
  expect(result.replay).toMatchObject({ success: true, messageId: result.first.messageId, deduplicated: true });
  expect(result.status).toMatchObject({ state: "sent", messageId: result.first.messageId });
  await expect(page.locator("[data-message-id]").filter({ hasText: content })).toHaveCount(1);
});

test("发送等待时不提示，超时后在窄屏和桌面都可重试", async ({ page }) => {
  await loginAsAdmin(page);
  await page.evaluate(() => {
    const control = window as Window & { failPendingSend?: () => void };
    const root = document.querySelector("#app") as HTMLElement & { __vue_app__?: { _context?: { provides?: Record<PropertyKey, unknown> } } };
    const provides = root?.__vue_app__?._context?.provides;
    const pinia = Reflect.ownKeys(provides || {}).map((key) => provides?.[key]).find((value) => value && typeof value === "object" && "_s" in value) as
      | { _s?: Map<string, Record<string, unknown>> }
      | undefined;
    const store = [...(pinia?._s?.values() || [])].find((candidate) => "connectionState" in candidate && "socket" in candidate);
    const socket = store?.socket as { emit: (...args: unknown[]) => unknown } | undefined;
    if (!socket) throw new Error("chat socket was not found");
    const originalEmit = socket.emit.bind(socket);
    let failNextSend = true;
    socket.emit = (...args: unknown[]) => {
      if (args[0] === "message:send" && failNextSend) {
        failNextSend = false;
        const ack = args.at(-1) as ((error: Error) => void) | undefined;
        control.failPendingSend = () => ack?.(new Error("simulated lost ACK"));
        return socket;
      }
      return originalEmit(...args);
    };
  });
  const content = `待确认重试 ${Date.now()}`;
  await page.locator(".composer-main textarea").fill(content);
  await page.getByRole("button", { name: "发送", exact: true }).click();
  await expect(page.getByRole("button", { name: "正在发送", exact: true })).toBeDisabled();
  await expect(page.locator(".composer-send-status, .composer-unconfirmed-row")).toHaveCount(0);
  await page.evaluate(() => {
    const control = window as Window & { failPendingSend?: () => void };
    if (!control.failPendingSend) throw new Error("No send is awaiting acknowledgement");
    control.failPendingSend();
  });
  const row = page.locator(".composer-unconfirmed-row");
  await expect(row).toContainText("发送超时，内容已保留");
  await expect(row).toContainText(content);
  for (const width of [360, 390, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await expect.poll(async () => {
      const box = await row.boundingBox();
      return box ? box.x >= 0 && box.x + box.width <= width : false;
    }).toBe(true);
  }
  await page.reload();
  await expect(row).toContainText(content);
  await row.getByRole("button", { name: "重试" }).click();
  await expect(row).toHaveCount(0);
  await expect(page.locator("[data-message-id]").filter({ hasText: content })).toHaveCount(1);
  await expect(page.locator(".composer-send-status")).toHaveCount(0);
});

test("创建会客厅后，来访者只进入该房间", async ({ page }) => {
  test.setTimeout(60_000);
  const roomName = "浏览器验收会客厅";
  const code = "平安测试";
  const message = "来访者的会客厅消息";
  await loginAsAdmin(page);

  await page.getByRole("button", { name: "会客厅", exact: true }).click();
  const manager = page.getByRole("dialog", { name: "会客厅管理" });
  await expect(manager).toBeVisible();
  await manager.getByLabel("名称").fill(roomName);
  await manager.getByLabel("来访口令").fill(code);
  await manager.getByLabel("有效期").selectOption("1");
  await expect(manager.getByText("频道列表使用自定义底色", { exact: true })).toHaveCount(0);
  await expect(manager.locator('input[type="color"]')).toHaveCount(0);
  await manager.getByRole("button", { name: "创建会客厅", exact: true }).click();
  await expect(manager.getByText(roomName, { exact: true })).toBeVisible();
  await manager.getByRole("button", { name: "关闭", exact: true }).click();
  const roomRow = page.locator(".channel-row-wrap").filter({ hasText: roomName });
  await expect(roomRow).toBeVisible();

  await page.getByRole("button", { name: "退出", exact: true }).click();
  await page.getByRole("button", { name: "持来访口令进入", exact: true }).click();
  await page.getByPlaceholder("来访口令").fill(code);
  await page.getByPlaceholder("你的称呼").fill("浏览器来访者");
  await page.getByRole("button", { name: "进入会客厅", exact: true }).click();

  await expect(page.getByTestId("active-channel-name")).toHaveText(roomName);
  await focusChat(page);
  await expect(page.locator(".channel-list").getByText(roomName, { exact: true })).toBeVisible();
  await expect(page.locator(".channel-list").getByText(E2E_CHANNELS.default, { exact: true })).toHaveCount(0);
  await expect(page.locator(".bible-header-trigger")).toBeVisible();
  await page.locator(".composer-main textarea").fill(message);
  await page.getByRole("button", { name: "发送", exact: true }).click();
  await expect(page.locator("[data-message-id]").filter({ hasText: message })).toHaveCount(1);

  await page.getByRole("button", { name: "退出", exact: true }).click();
  await page.getByRole("button", { name: "正式成员登录", exact: true }).click();
  await page.getByPlaceholder("用户名").fill(E2E_ADMIN.username);
  await page.getByPlaceholder("密码").fill(E2E_ADMIN.password);
  await page.getByRole("button", { name: "登录", exact: true }).click();
  await expect(page.getByTestId("active-channel-name")).toHaveText(roomName);
  await focusChat(page);
  await page.getByRole("button", { name: "会客厅", exact: true }).click();
  const roomCard = page.locator(".room-card").filter({ hasText: roomName });
  page.once("dialog", (dialog) => dialog.accept());
  await roomCard.getByRole("button", { name: "回收", exact: true }).click();
  await expect(roomCard).toHaveCount(0);
  await expect(page.getByRole("button", { name: "退出", exact: true })).toBeVisible();
  await expect(page.getByTestId("active-channel-name")).toHaveText(E2E_CHANNELS.default);
});

test("文字消息刷新后仍然存在", async ({ page }) => {
  const message = "浏览器冒烟消息：刷新后仍然存在";
  await loginAsAdmin(page);

  await page.locator(".composer-main textarea").fill(message);
  await page.getByRole("button", { name: "发送", exact: true }).click();
  await expect(page.locator("[data-message-id]").filter({ hasText: message })).toHaveCount(1);

  await page.reload();
  await expect(page.getByTestId("active-channel-name")).toHaveText(E2E_CHANNELS.default);
  await expect(page.locator("[data-message-id]").filter({ hasText: message })).toHaveCount(1);
});

test("多选消息后合并转发为聊天记录卡片", async ({ page }) => {
  const first = "合并转发冒烟：第一条";
  const second = "合并转发冒烟：第二条";
  await loginAsAdmin(page);

  for (const text of [first, second]) {
    await page.locator(".composer-main textarea").fill(text);
    await page.getByRole("button", { name: "发送", exact: true }).click();
    await expect(page.locator("[data-message-id]").filter({ hasText: text })).toHaveCount(1);
  }

  await page.getByRole("button", { name: "更多管理功能", exact: true }).click();
  await page.getByRole("menuitem", { name: "消息多选", exact: true }).click();
  await page.locator("[data-message-id]").filter({ hasText: first }).locator(".bubble").click();
  await page.locator("[data-message-id]").filter({ hasText: second }).locator(".bubble").click();
  const selectionBar = page.locator(".message-selection-bar");
  await expect(selectionBar).toContainText("已选择 2 条");

  await selectionBar.getByRole("button", { name: "转发", exact: true }).click();
  await page.locator(".forward-action-sheet").getByRole("button", { name: "合并转发", exact: true }).click();

  const forwardModal = page.locator(".forward-message-modal");
  await expect(forwardModal).toBeVisible();
  await forwardModal.locator(".forward-channel-row").filter({ hasText: E2E_CHANNELS.secondary }).click();
  await forwardModal.getByRole("button", { name: /确定/ }).click();
  await expect(forwardModal.getByText(`发送给：${E2E_CHANNELS.secondary}`)).toBeVisible();
  await expect(forwardModal.locator(".chat-record-card")).toBeVisible();
  page.once("dialog", (dialog) => dialog.accept());
  await forwardModal.getByRole("button", { name: "发送", exact: true }).click();
  await expect(forwardModal).toHaveCount(0);

  await page.getByRole("button", { name: new RegExp(`${E2E_CHANNELS.secondary}$`) }).click();
  await expect(page.getByTestId("active-channel-name")).toHaveText(E2E_CHANNELS.secondary);
  const recordCard = page.locator(".chat-record-card").filter({ hasText: `${E2E_CHANNELS.default}的聊天记录` });
  await expect(recordCard).toBeVisible();
  await recordCard.click();
  const recordView = page.locator(".chat-record-view");
  await expect(recordView).toBeVisible();
  await expect(recordView).toContainText("共 2 条");
  await expect(recordView.getByText(first)).toBeVisible();
  await expect(recordView.getByText(second)).toBeVisible();
  await recordView.getByRole("button", { name: "关闭聊天记录" }).click();
  await expect(recordView).toHaveCount(0);
});

test("发起人要求具体项目后，参与者必须选择或填写其他", async ({ page }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 1280, height: 800 });
  await loginAsAdmin(page);

  async function openRequiredChain(topic: string, option: string, withBody = false) {
    await page.getByRole("button", { name: "更多功能" }).click();
    await page.getByRole("button", { name: "接龙", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "发起接龙" });
    await expect(dialog).toBeVisible();
    await dialog.getByLabel("接龙标题").fill(topic);
    if (withBody) {
      const body = dialog.getByLabel("接龙正文");
      await body.pressSequentially("**集合**");
      await body.press("Shift+Enter");
      await body.pressSequentially("自带水杯");
      await expect(body).toHaveValue("**集合**\n自带水杯");
      await expect(dialog.getByLabel("解析 Markdown")).not.toBeChecked();
    }
    await dialog.getByLabel("参与者必须选择具体项目").check();
    await dialog.getByLabel("参与项目").fill(option);
    await dialog.getByRole("button", { name: "添加", exact: true }).click();
    await dialog.getByRole("button", { name: "发布接龙", exact: true }).click();
    await expect(dialog).toHaveCount(0);
    return page.locator("[data-message-id]").filter({ hasText: topic }).last();
  }

  const presetTopic = "浏览器项目接龙：预设项";
  const presetChain = await openRequiredChain(presetTopic, "跑步", true);
  const presetBody = presetChain.locator(".chain-body");
  await expect(presetBody).toContainText("**集合**");
  await expect(presetBody.locator("br")).toHaveCount(1);
  await expect(presetBody.locator("strong")).toHaveCount(0);
  await expect(presetChain.getByText("参与时需选择：跑步、其他", { exact: true })).toBeVisible();
  const presetJoinButton = presetChain.getByRole("button", { name: "参与接龙", exact: true });
  await presetJoinButton.click();
  const presetPopover = page.locator(".chain-join-popover");
  await expectPopoverNearAnchor(page, presetJoinButton, presetPopover);
  await page.setViewportSize({ width: 360, height: 844 });
  await expectPopoverNearAnchor(page, presetJoinButton, presetPopover);
  await page.setViewportSize({ width: 1280, height: 800 });
  await expectPopoverNearAnchor(page, presetJoinButton, presetPopover);
  await presetPopover.getByRole("button", { name: "是", exact: true }).click();
  await presetPopover.getByRole("button", { name: "跑步", exact: true }).click();
  const updatedPresetChain = page.locator("[data-message-id]").filter({ hasText: presetTopic }).last();
  const presetParticipant = updatedPresetChain.locator(".chain-card li").filter({ hasText: E2E_ADMIN.displayName });
  await expect(presetParticipant).toContainText("跑步");

  const customTopic = "浏览器项目接龙：自定义项";
  await page.setViewportSize({ width: 390, height: 844 });
  const customChain = await openRequiredChain(customTopic, "游泳");
  const customJoinButton = customChain.getByRole("button", { name: "参与接龙", exact: true });
  await customJoinButton.click();
  const customPopover = page.locator(".chain-join-popover");
  await expectPopoverNearAnchor(page, customJoinButton, customPopover);
  await customPopover.getByRole("button", { name: "是", exact: true }).click();
  await customPopover.getByRole("button", { name: "其他", exact: true }).click();
  await customPopover.getByPlaceholder("填写具体项目").fill("骑行 30 分钟");
  await customPopover.getByRole("button", { name: "参与接龙", exact: true }).click();
  const updatedCustomChain = page.locator("[data-message-id]").filter({ hasText: customTopic }).last();
  const customParticipant = updatedCustomChain.locator(".chain-card li").filter({ hasText: E2E_ADMIN.displayName });
  await expect(customParticipant).toContainText("其他：骑行 30 分钟");

  for (const width of [360, 390, 1280]) {
    await page.setViewportSize({ width, height: width < 500 ? 844 : 800 });
    await expect(updatedCustomChain.locator(".chain-card")).toBeVisible();
    expect(await updatedCustomChain.locator(".chain-card").evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  }
});

test("390px 手机端断线期间保留草稿并在重连后发送一次", async ({ page }) => {
  const message = "浏览器断线恢复消息：草稿不会丢失";
  await page.setViewportSize({ width: 390, height: 844 });
  await loginAsAdmin(page);

  const input = page.locator(".composer-main textarea");
  const send = page.getByRole("button", { name: "发送", exact: true });
  await input.fill(message);
  await setChatSocketConnection(page, false);

  await expect(send).toBeDisabled();
  await expect(page.locator(".connection-banner")).toContainText("连接已中断");
  await expect(page.locator(".composer-send-status")).toHaveCount(0);
  await send.evaluate((button: HTMLButtonElement) => button.click());
  await input.press("Enter");
  await expect(input).toHaveValue(message);
  await input.press("Shift+Enter");
  await expect(input).toHaveValue(`${message}\n`);
  await input.press("Backspace");
  await expect(input).toHaveValue(message);

  await setChatSocketConnection(page, true);
  await expect(input).toHaveValue(message);
  await expect(send).toBeEnabled();
  await send.click();
  await expect(input).toHaveValue("");
  await expect(page.locator("[data-message-id]").filter({ hasText: message })).toHaveCount(1);
});

test("390px 手机视口打开频道列表并切换频道", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await loginAsAdmin(page);

  await page.evaluate((secondaryChannelName) => {
    const root = document.querySelector("#app") as HTMLElement & { __vue_app__?: { _context?: { provides?: Record<PropertyKey, unknown> } } };
    const provides = root?.__vue_app__?._context?.provides;
    const pinia = Reflect.ownKeys(provides || {}).map((key) => provides?.[key]).find((value) => value && typeof value === "object" && "_s" in value) as
      | { _s?: Map<string, { channels?: Array<{ id: number; name: string }>; unreadCounts?: Record<number, number> }> }
      | undefined;
    const store = [...(pinia?._s?.values() || [])].find((candidate) => Array.isArray(candidate.channels) && candidate.unreadCounts);
    const secondary = store?.channels?.find((channel) => channel.name === secondaryChannelName);
    if (!store?.unreadCounts || !secondary) throw new Error("secondary channel was not found");
    store.unreadCounts[secondary.id] = 7;
  }, E2E_CHANNELS.secondary);

  const channelTrigger = page.getByRole("button", { name: "频道，其他频道有 7 条未读消息", exact: true });
  await expect(channelTrigger.locator(".channel-mobile-unread")).toHaveText("7");
  await expect(channelTrigger.locator("svg")).toHaveCount(0);
  await channelTrigger.click();
  await page.getByRole("button", { name: new RegExp(`${E2E_CHANNELS.secondary}$`) }).click();

  await expect(page.getByTestId("active-channel-name")).toHaveText(E2E_CHANNELS.secondary);
});

test("圣经阅读区跳转到指定书卷章节和经节", async ({ page }) => {
  await loginAsAdmin(page);
  await openBibleHome(page);

  const homeTabs = page.getByRole("tablist", { name: "书房功能" });
  const catalogTab = homeTabs.getByRole("tab", { name: "经卷目录", exact: true });
  const searchTab = homeTabs.getByRole("tab", { name: "经文检索", exact: true });
  const favoritesTab = homeTabs.getByRole("tab", { name: /^经文收藏/ });
  await expect(homeTabs.getByRole("tab")).toHaveCount(5); // 目录/检索/抄写/笔记/收藏
  await expect(homeTabs.getByRole("tab", { name: "我的抄写", exact: true })).toBeVisible();
  await expect(catalogTab).toHaveAttribute("aria-selected", "true");
  // 目录视图自书房改版后直接展示旧约/新约分区，不再有「经卷目录」大标题。
  await expect(page.getByRole("heading", { name: "旧约", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "新约", exact: true })).toBeVisible();

  for (const width of [390, 360, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    // 5 个 tab（含「我的笔记」）在窄屏允许条内横向滑动（隐藏滚动条），但每个 tab 必须可达且页面不产生横向滚动。
    await expect(homeTabs.getByRole("tab", { name: "我的笔记", exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  }

  await searchTab.click();
  await expect(page.getByText("想查看关于什么的经文？", { exact: true })).toBeVisible();
  await favoritesTab.click();
  await expect(page.getByRole("heading", { name: "经文收藏夹", exact: true })).toBeVisible();
  await catalogTab.click();
  await page.getByRole("button", { name: /^创世记/ }).click();
  await page.getByRole("button", { name: "1", exact: true }).click();

  await page.getByLabel("选择圣经书卷").selectOption("JHN");
  await page.getByLabel("选择章节").selectOption("3");
  await page.getByLabel("选择经节").selectOption("16");

  const targetVerse = page.locator('[data-verse-key="JHN-3-16"]');
  await expect(targetVerse).toBeVisible();
  await expect(targetVerse).toHaveClass(/target/);
});

test("管理员账号显示且当前管理员不可删除", async ({ page }) => {
  await loginAsAdmin(page);
  await openAccountsAdmin(page);

  await expect(page.locator(".admin-account-list-pane")).toBeVisible();
  await expect(page.locator(".admin-account-detail-pane")).toBeVisible();
  const currentAdmin = page.getByTestId("admin-account-row").filter({ hasText: `@${E2E_ADMIN.username}` });
  await expect(currentAdmin).toBeVisible();
  await currentAdmin.click();
  await expect(page.getByRole("button", { name: "删除用户", exact: true })).toBeDisabled();
  await expect(page.getByText("不能删除当前登录账号", { exact: true })).toBeVisible();
});

test("管理员创建用户、修改资料并在刷新后确认持久化", async ({ page }) => {
  const username = `e2e-smoke-${randomUUID().slice(0, 8)}`;
  const member = page.getByTestId("admin-account-row").filter({
    has: page.getByText(`@${username}`, { exact: true })
  });
  await loginAsAdmin(page);
  await openAccountsAdmin(page);

  await page.getByRole("button", { name: "新增用户", exact: true }).click();
  await page.getByPlaceholder("例如 xiaoma").fill(username);
  await page.getByPlaceholder("用户看到的昵称").fill(E2E_MEMBER.displayName);
  await page.getByLabel("新用户性别").selectOption("female");
  await page.getByPlaceholder("输入初始密码").fill(E2E_MEMBER.password);
  await page.getByRole("button", { name: "创建用户", exact: true }).click();

  await expect(member).toBeVisible();
  await expect(member).toHaveAttribute("aria-current", "true");
  await expect(page.getByText("用户已创建", { exact: true })).toBeVisible();

  const updatedDisplayName = `${E2E_MEMBER.displayName}已更新`;
  await page.getByPlaceholder("昵称").fill(updatedDisplayName);
  await page.getByLabel(`${E2E_MEMBER.displayName}的性别`).selectOption("male");
  await page.getByLabel("频道置顶管理").check();
  await page.getByRole("button", { name: "保存修改", exact: true }).click();
  await expect(page.getByText("用户资料已更新", { exact: true })).toBeVisible();

  await page.reload();
  await expect(page.getByTestId("active-channel-name")).toHaveText(E2E_CHANNELS.default);
  await focusChat(page);
  await openAccountsAdmin(page);
  await expect(member).toContainText(updatedDisplayName);
  await member.click();
  await expect(page.getByPlaceholder("昵称")).toHaveValue(updatedDisplayName);
  await expect(page.getByLabel(`${updatedDisplayName}的性别`)).toHaveValue("male");
  await expect(page.getByLabel("频道置顶管理")).toBeChecked();

  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "删除用户", exact: true }).click();

  await expect(member).toHaveCount(0);
  await expect(page.getByText(`用户“${updatedDisplayName}”已删除`, { exact: true })).toBeVisible();
});

test("360px 和 390px 用户管理使用列表到详情的单栏流程", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await loginAsAdmin(page);
  let createRequests = 0;
  page.on("request", (request) => {
    if (request.method() === "POST" && request.url().endsWith("/api/admin/accounts")) {
      createRequests += 1;
    }
  });
  await openAccountsAdmin(page);

  const currentAdmin = page.getByTestId("admin-account-row").filter({ hasText: `@${E2E_ADMIN.username}` });
  await expect(currentAdmin).toBeVisible();
  await expect(page.locator(".admin-account-detail-pane")).toBeHidden();
  await currentAdmin.click();
  await expect(page.getByRole("button", { name: "返回用户列表", exact: true })).toBeVisible();
  await expect(page.locator(".admin-account-list-pane")).toBeHidden();
  await page.getByRole("button", { name: "返回用户列表", exact: true }).click();

  await page.getByRole("button", { name: "新增用户", exact: true }).click();
  await page.getByRole("button", { name: "创建用户", exact: true }).click();
  await expect(page.getByText("用户名不能为空", { exact: true })).toBeVisible();
  await expect(page.getByText("显示名不能为空", { exact: true })).toBeVisible();
  await expect(page.getByText("密码长度必须为 10–128 位", { exact: true })).toBeVisible();
  await expect(page.getByPlaceholder("例如 xiaoma")).toBeFocused();
  expect(createRequests).toBe(0);

  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(() => page.evaluate(() => ({
    viewport: window.innerWidth,
    documentWidth: document.documentElement.scrollWidth
  }))).toEqual({ viewport: 390, documentWidth: 390 });
  await page.getByRole("button", { name: "取消", exact: true }).click();
  await expect(page.locator(".admin-account-list-pane")).toBeVisible();
});
