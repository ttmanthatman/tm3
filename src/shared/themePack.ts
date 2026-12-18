import { z } from "zod";
import { defaultPalette, surfaceDefaults, THEME_FONTS } from "./themes.js";

export const MAX_THEME_BYTES = 16 * 1024 * 1024;
export const themeImageName = /^[a-zA-Z0-9_-]{1,80}\.(webp|png|jpg|jpeg)$/;
const image = z.string().regex(themeImageName);
const color = z.string().regex(/^#[\da-f]{6}$/i);
const coordinate = z.number().min(0).max(8192);
const point = z.strictObject({ x: coordinate, y: coordinate });
const size = z.number().positive().max(8192);
const rect = point.extend({ width: size, height: size });
const duration = z.number().min(2).max(180);
const artwork = z.strictObject({
  image, width: size.int(), height: size.int(),
  narrowFocus: z.number().min(0).max(1).optional(),
  sunlight: z.boolean().optional(),
  towerTip: rect.optional(),
  lights: z.array(point.extend({ tree: z.enum(["pine", "sycamore"]).optional() })).max(100).optional(),
  clocks: z.array(rect.extend({ tilt: z.number().min(-45).max(45).default(0) })).max(6).optional(),
  layers: z.array(rect.extend({
    image, motion: z.enum(["still", "float", "pulse", "spin", "sway"]).default("still"),
    hours: z.array(z.number().int().min(0).max(23)).min(1).max(24).optional(),
    duration: duration.default(8), opacity: z.number().min(0).max(1).default(1)
  })).max(12).optional()
}).refine(a => [...(a.clocks ?? []), ...(a.lights ?? []), ...(a.layers ?? []), ...(a.towerTip ? [a.towerTip] : [])]
  .every(p => p.x <= a.width && p.y <= a.height), "图层坐标超出墙纸");
const frameColors = z.enum([
  "bubble-shadow", "composer-shadow", "composer", "tool-pressed", "channel-shadow", "tool",
  "icon-shadow", "tool-hover", "glyph", "other-ink", "channel-action", "subchannel",
  "input-shadow", "prompt", "favorites-ink", "tool-edge", "mine-end", "active-icon-end",
  "prayer-ink", "accent", "channel-edge", "active-icon-start", "mine-start", "icon-edge",
  "pane-edge", "icon-end", "header-edge", "profile-edge", "other-edge", "other-end",
  "subchannel-edge", "favorites-edge", "composer-edge", "other-fill", "icon", "input-edge",
  "active-channel", "icon-start", "channel-hover", "profile", "pane-end", "other-start",
  "favorites-icon", "prayer", "tool-ink", "favorites", "pane-start", "mine-gloss",
  "edge-hover", "composer-ink", "active-glyph", "other-gloss",
]);

export const themeResources = z.strictObject({
  landscape: artwork.optional(), portrait: artwork.optional(), cover: image.optional(),
  coverY: z.number().min(0).max(100).optional(),
  banner: z.strictObject({ title: z.string().trim().min(1).max(18), subtitle: z.string().max(32).optional(), ornament: z.boolean().optional() }).optional(),
  chrome: z.record(frameColors, z.string().regex(/^#[\da-f]{6}([\da-f]{2})?$/i)).optional(), inputRadius: z.number().int().min(0).max(24).optional(),
  bubble: z.strictObject({
    radius: z.number().int().min(0).max(24).optional(), shadow: z.boolean().optional(),
    border: color.optional(), mineEnd: color.optional(), otherEnd: color.optional()
  }).optional(),
  capStyle: z.strictObject({
    align: z.enum(["left", "center", "right"]), width: z.number().min(10).max(100),
    height: z.number().min(4).max(20)
  }).optional(),
  caps: z.array(image).min(1).max(12).optional(), particles: image.optional(),
  fallSeconds: duration.optional()
}).refine(r => !r.portrait || !!r.landscape, "竖版墙纸需要搭配横版墙纸");

const paletteKeys = new Set([...Object.keys(defaultPalette), ...Object.keys(surfaceDefaults)]);
export const themeManifest = z.strictObject({
  version: z.literal(1),
  id: z.string().regex(/^@?[a-z0-9_][a-z0-9_-]{0,30}[a-z0-9_]$|^[a-z0-9_]$/).max(32).refine(id => !id.includes("--")).optional(),
  name: z.string().trim().min(1).max(24),
  palette: z.record(z.string().refine(key => paletteKeys.has(key)), color).default({}),
  font: z.enum(THEME_FONTS).default("system"),
  snowCaps: z.boolean().default(false), snowfall: z.boolean().default(false),
  resources: themeResources.default({})
});
export type ThemeResources = z.infer<typeof themeResources>;
export type ThemeManifest = z.infer<typeof themeManifest>;
export type ThemeArtwork = z.infer<typeof artwork>;

// Only these fields can reference files. On the wire they contain same-origin
// URLs, in an archive they are flat filenames.
export function mapThemeImages(resources: ThemeResources, map: (image: string) => string): ThemeResources {
  const result = { ...resources };
  if (resources.cover) result.cover = map(resources.cover);
  if (resources.caps) result.caps = resources.caps.map(map);
  if (resources.particles) result.particles = map(resources.particles);
  for (const key of ["landscape", "portrait"] as const) {
    const scene = resources[key];
    if (scene) result[key] = {
      ...scene, image: map(scene.image),
      ...(scene.layers && { layers: scene.layers.map(layer => ({ ...layer, image: map(layer.image) })) })
    };
  }
  return result;
}
