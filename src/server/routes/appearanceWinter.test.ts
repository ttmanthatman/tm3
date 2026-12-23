import assert from "node:assert/strict";
import test from "node:test";
import Fastify from "fastify";
import type { PrismaClient } from "@prisma/client";
import { z } from "zod";
import { cleanCustomThemes, createAppearanceService, registerAppearanceRoutes } from "./appearance.js";

test("winter tower symbol defaults to cross, validates choices, persists and broadcasts only for admins", async () => {
  const settings = new Map<string, string>();
  const broadcasts: unknown[] = [];
  const prisma = { $transaction: (writes: Promise<unknown>[]) => Promise.all(writes), setting: {
    findMany: async () => [...settings].map(([key, value]) => ({ key, value })),
    findUnique: async ({ where }: { where: { key: string } }) => settings.has(where.key) ? { value: settings.get(where.key) } : null,
    upsert: async ({ where, update }: { where: { key: string }; update: { value: string } }) => { settings.set(where.key, update.value); }
  } } as unknown as PrismaClient;
  const app = Fastify();
  app.setErrorHandler((error, _request, reply) => {
    if (error instanceof z.ZodError) return reply.code(400).send({ success: false });
    return reply.send(error);
  });
  registerAppearanceRoutes(app, {
    requireAdmin: async (request, reply) => { if (request.headers.authorization !== "admin") return reply.code(403).send({ success: false }); },
    appearance: createAppearanceService({ prisma }),
    io: { emit: (_event, payload) => { broadcasts.push(payload); } },
    applyFileValidation: () => false
  });
  try {
    const get = async () => (await app.inject({ method: "GET", url: "/api/settings/appearance" })).json();
    assert.equal((await get()).winterTowerSymbol, "cross");
    const update = (payload: Record<string, unknown>, admin = true) => app.inject({ method: "POST", url: "/api/admin/appearance", headers: admin ? { authorization: "admin" } : {}, payload });
    assert.equal((await update({ winterTowerSymbol: "star" }, false)).statusCode, 403);
    for (const invalid of ["other", "", null, true, 1]) {
      assert.equal((await update({ winterTowerSymbol: invalid })).statusCode, 400);
    }
    assert.equal((await update({ wallpaperSource: "off" }, false)).statusCode, 403);
    assert.equal((await update({ wallpaperSource: "unknown" })).statusCode, 400);
    assert.equal((await update({ wallpaperSource: "image", wallpaperPath: "../absent.webp" })).statusCode, 400);
    assert.equal(settings.size, 0);
    const saved = await update({ winterTowerSymbol: "star" });
    assert.equal(saved.statusCode, 200);
    assert.equal(saved.json().appearance.winterTowerSymbol, "star");
    assert.deepEqual(broadcasts.at(-1), saved.json().appearance);
    await update({ appTitle: "New title" });
    assert.equal((await get()).winterTowerSymbol, "star");
    const background = await update({ defaultTheme: "@christmas", wallpaperSource: "off" });
    assert.equal(background.statusCode, 200);
    assert.equal(background.json().appearance.defaultTheme, "@christmas");
    assert.equal(background.json().appearance.wallpaperSource, "off");
    assert.equal((await get()).wallpaperSource, "off");
    assert.equal((await update({ defaultTheme: "night" })).statusCode, 400);
    settings.set("defaultTheme", "jade");
    assert.equal((await get()).defaultTheme, "wechat");
    await update({ winterTowerSymbol: "cross" });
    assert.equal((await get()).winterTowerSymbol, "cross");
    settings.set("winterTowerSymbol", "obsolete");
    assert.equal((await get()).winterTowerSymbol, "cross");
  } finally { await app.close(); }
});

test("custom palettes keep winter panoramas and fall back on unknown wallpapers", () => {
  const themes = cleanCustomThemes([
    { id: "sunny", wallpaper: "sunny-winter" },
    { id: "old-town", wallpaper: "old-town-winter" },
    { id: "other", wallpaper: "unrecognised" }
  ]);
  assert.deepEqual(themes.map(theme => theme.wallpaper), ["sunny-winter", "old-town-winter", "shared"]);
});
