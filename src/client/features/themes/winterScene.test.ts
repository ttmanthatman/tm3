import assert from "node:assert/strict";
import test from "node:test";
import { winterSceneFrame, winterWallpaperSettings } from "./winterScene.js";
import { initialWallpaperPanOffset, wallpaperPanBounds } from "../../../shared/wallpaperPan.js";
import { readFileSync } from "node:fs";
import { wallpaperScene } from "./winterScenes.js";
import { themeManifest } from "../../../shared/themePack.js";

function resources(name: string) {
  return themeManifest.parse(JSON.parse(readFileSync(`public/themes/${name}/theme.json`, "utf8"))).resources;
}
const winterScene = (orientation: "portrait" | "landscape", symbol: "cross" | "star") =>
  wallpaperScene(resources("christmas"), orientation, symbol);
const winterPanoramas = ["sunny-winter", "old-town-winter"].map(name => wallpaperScene(resources(name), "landscape", "cross"));

const close = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} differs from ${expected}`);

test("portrait artwork keeps both distant clock faces inside narrow phone crops", () => {
  const scene = winterScene("portrait", "cross");
  for (const [width, height] of [[360, 800], [390, 844], [390, 956]]) {
    const frame = winterSceneFrame(width, height, .5, scene.width, scene.height);
    close(frame.top, 0);
    for (const face of scene.clocks) {
      assert.ok((face.x - face.width / 2) * frame.scale + frame.left > 20);
      assert.ok((face.x + face.width / 2) * frame.scale + frame.left < width - 20);
      assert.ok(face.y * frame.scale > 48);
      assert.ok(face.y * frame.scale < height - 90);
    }
  }
});

test("switching tower symbols preserves the exact painting and aligned anchors", () => {
  for (const orientation of ["portrait", "landscape"] as const) {
    const cross = winterScene(orientation, "cross");
    const star = winterScene(orientation, "star");
    assert.deepEqual({ ...cross, symbol: "star" }, star);
    assert.equal(cross.clocks.length, 2);
    assert.ok(cross.towerTip);
    for (const point of [...cross.lights, ...cross.clocks, cross.towerTip]) {
      assert.ok(point.x > 0 && point.x < cross.width);
      assert.ok(point.y > 0 && point.y < cross.height);
    }
    for (const tree of ["pine", "sycamore"]) assert.ok(cross.lights.some(light => light.tree === tree));
  }
});

test("wide cover crops centre the artwork vertically and keep bulbs registered", () => {
  const desktop = winterSceneFrame(1280, 800, .5);
  close(desktop.left, 0);
  close(desktop.top, -26.6666666667);
  close(1435 * desktop.scale + desktop.left, 1195.8333333333);
  const wide = winterSceneFrame(1695, 956, .5);
  close(wide.top, -87);
});

test("panoramic winter wallpapers open on the tower and reuse the same artwork on phones", () => {
  const settings = { wallpaperFit: "cover", wallpaperPanFocusX: .44 } as const;
  const manual = { wallpaperFit: "pan", wallpaperPanFocusX: .26 } as const;
  const phone = { width: 390, height: 844 };
  assert.deepEqual(winterWallpaperSettings(undefined, settings, phone), settings);
  assert.deepEqual(winterWallpaperSettings(undefined, settings, { width: 1280, height: 800 }), settings);

  for (const image of Object.values(winterPanoramas)) {
    assert.equal(winterWallpaperSettings(image.narrowFocus, settings, phone).wallpaperFit, "pan");
    assert.deepEqual(winterWallpaperSettings(image.narrowFocus, manual, phone), manual);
    assert.equal(image.towerTip, null);
    assert.equal(image.clocks.length, 2);
    for (const [width, height] of [[360, 800], [390, 844], [1280, 800]]) {
      const bounds = wallpaperPanBounds(width, height, image.width, image.height);
      const initial = winterWallpaperSettings(image.narrowFocus, settings, { width, height });
      const left = initialWallpaperPanOffset(bounds, initial.wallpaperPanFocusX);
      assert.equal(initial.wallpaperPanFocusX, width === 1280 ? .5 : image.narrowFocus);
      for (const clock of image.clocks) {
        const x = left + clock.x * bounds.imageWidth / image.width;
        assert.ok(x > 20 && x < width - 20);
      }
    }
  }
});
