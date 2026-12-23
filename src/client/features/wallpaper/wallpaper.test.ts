import assert from "node:assert/strict";
import test from "node:test";
import { defaultWallpaper, resolveChatBackground, wallpaperFitPresentation, type WallpaperState } from "../../../shared/wallpaper.js";

test("personal and off preferences override every global wallpaper source", () => {
  const shared = { ...defaultWallpaper, wallpaperPath: "shared.webp", parallaxKit: "rural" };
  const personal = { ...defaultWallpaper, wallpaperPath: "mine.webp" };
  const state: WallpaperState = { images: [], shared, version: "1", updatedBy: "friend", preference: { mode: "personal", config: personal } };
  for (const source of ["image", "theme", "parallax", "off"] as const) {
    const appearance = { ...shared, wallpaperSource: source };
    assert.deepEqual(resolveChatBackground(appearance, state, true), { source: "image", config: personal });
    assert.equal(resolveChatBackground(appearance, { ...state, preference: { mode: "off" } }, true).source, "off");
    assert.equal(resolveChatBackground(appearance, { ...state, preference: { mode: "follow" } }, true).source, source);
  }
});

test("existing shared wallpaper, art and parallax keep their precedence until a source is selected", () => {
  const shared = { ...defaultWallpaper, wallpaperPath: "old-shared.webp" };
  const appearance = { ...defaultWallpaper, parallaxKit: "rural" };
  const state: WallpaperState = { images: [], shared, version: "1", updatedBy: "friend", preference: { mode: "follow" } };
  assert.equal(resolveChatBackground(appearance, state, true).source, "theme");
  assert.equal(resolveChatBackground(appearance, state, false).config.wallpaperPath, "old-shared.webp");
  assert.equal(resolveChatBackground(appearance, { ...state, version: "legacy" }, false).source, "parallax");
  state.images = [{ id: "1", fileName: "old-shared.webp", contributorId: 1, contributorName: "friend", createdAt: "", banned: true }];
  assert.equal(resolveChatBackground(appearance, state, false).config.wallpaperPath, null);
  assert.deepEqual(wallpaperFitPresentation("pan"), { size: "auto 100%", repeat: "no-repeat" });
});
