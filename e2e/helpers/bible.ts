import { expect, type Page } from "@playwright/test";

export async function ensureBibleOpen(page: Page) {
  const workspace = page.locator(".bible-workspace");
  const opener = page.locator('.bible-header-trigger[aria-pressed="false"]:enabled');
  // A restored mobile reader can become visible without mounting the chat header.
  await expect(workspace.or(opener).filter({ visible: true }).first()).toBeVisible();
  if (!await workspace.isVisible()) await opener.click();
  await expect(workspace).toBeVisible();
}

export async function openBibleHome(page: Page) {
  await ensureBibleOpen(page);
  await expect(page.locator(".bible-home-pane.active, .bible-reader-pane.active")).toBeVisible();
  const reader = page.locator(".bible-reader-pane.active");
  if (await reader.isVisible()) {
    const expand = reader.getByRole("button", { name: /^展开 .* 窗格导航$/ });
    if (await expand.isVisible()) await expand.click();
    await reader.getByRole("button", { name: /窗格目录$/ }).click();
  }
  await expect(page.locator(".bible-home-pane.active")).toBeVisible();
}
