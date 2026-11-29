import assert from "node:assert/strict";
import test from "node:test";
import { winterSceneFrame } from "./winterScene.js";

const close = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} differs from ${expected}`);

test("portrait cover crops preserve the mobile wallpaper's 84 percent focus", () => {
  const phone = winterSceneFrame(360, 800, .84);
  close(phone.scale, .78125);
  close(phone.left, -705.6);
  close(phone.top, 0);
  // The lower pine bulbs now reach the visible right edge on a narrow phone.
  close(1352 * phone.scale + phone.left, 350.65);
  const tallPhone = winterSceneFrame(390, 956, .84);
  close(tallPhone.left, -876.96);
  close(tallPhone.top, 0);
});

test("wide cover crops centre the artwork vertically and keep bulbs registered", () => {
  const desktop = winterSceneFrame(1280, 800, .5);
  close(desktop.left, 0);
  close(desktop.top, -26.6666666667);
  close(1435 * desktop.scale + desktop.left, 1195.8333333333);
  const wide = winterSceneFrame(1695, 956, .5);
  close(wide.top, -87);
});
