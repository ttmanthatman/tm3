import { errors, expect, type BrowserContext, type Page } from "@playwright/test";

export async function prepareChatLogin(surface: Page | BrowserContext, credentials: { username: string; password: string }) {
  const login = await surface.request.post("/api/auth/login", { data: credentials });
  await expect(login).toBeOK();
  const { token, account } = await login.json() as { token: string; account: { id: number } };
  await surface.addInitScript(({ token, accountId, appOrigin }) => {
    if (location.origin !== appOrigin) return;
    localStorage.setItem("team-chat-token", token);
    // Prepare chat-focused tests before a lazy reading pane can mount.
    const key = `team-chat-reading-layout:${accountId}`;
    if (localStorage.getItem(key)) return;
    localStorage.setItem(key, JSON.stringify({
      version: 1, bible: false, book: false, study: false, chat: true, arrangement: "grid", column: .5, row: .5
    }));
  }, { token, accountId: account.id, appOrigin: new URL(login.url()).origin });
  return token;
}

// 2026-10 起桌面/iPad 登录后默认「圣经+聊天」分屏且频道列表折叠（见 bible-split 布局）。
// 9 月前写下的聊天优先用例（smoke、弹窗、频道切换等）登录后调用 focusChat
// 回到聊天为主的状态：先关掉默认打开的圣经工作区，再展开折叠的频道列表。
// 移动端窄屏不自动开圣经，频道抽屉是否打开由各用例自己决定，这里不做处理。

export async function closeBibleWorkspace(page: Page) {
  const bible = page.locator("#bible-workspace.bible-workspace.open");
  // reload/登录后工作区可能晚一拍才挂载；等一小段时间再判定，避免 isVisible 抢跑漏关。
  await bible.waitFor({ state: "visible", timeout: 3000 }).catch(() => undefined);
  if (!await bible.isVisible()) return;
  // Let the floating reading toolbar hide before using the Bible's own top bar.
  await page.mouse.move(10, 100);
  if (!await bible.isVisible()) return;
  try {
    await bible.getByRole("button", { name: "关闭圣经", exact: true }).click({ timeout: 10_000 });
  } catch (error) {
    // Responsive layout can hide the workspace while Playwright waits to click.
    if (!(error instanceof errors.TimeoutError) || await bible.isVisible()) throw error;
  }
  await expect(bible).toBeHidden();
}

/** 登录后回到聊天为主：关闭默认打开的圣经分屏，展开桌面折叠态的频道列表 */
export async function focusChat(page: Page) {
  await closeBibleWorkspace(page);
  const expand = page.getByRole("button", { name: "展开频道", exact: true });
  if (await expand.isVisible()) {
    await expand.click();
    await expect(expand).toBeHidden();
    await expect(page.locator(".channel-pane")).toBeVisible();
  }
}
