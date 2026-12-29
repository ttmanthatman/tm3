import assert from "node:assert/strict";
import test from "node:test";
import Fastify from "fastify";
import type { PrismaClient } from "@prisma/client";
import { allowedRoomOrigin, notificationScope, registerAndroidRoutes } from "./android.js";

test("Android migration requires a canonical secure origin", () => {
  assert.ok(allowedRoomOrigin("https://chat.example:8000"));
  for (const address of ["https://chat.example/", "http://chat.example", "https://user@chat.example",
    "https://chat.example/a", "https://chat.example?q=1", "javascript:alert(1)", "not a URL"]) {
    assert.equal(allowedRoomOrigin(address), false);
  }
});

test("Android notification query retains room visibility, explicit memberships, mute and self exclusions", () => {
  const visible = { id: { in: [3, 5] } };
  const where = notificationScope({ accountId: 7, actorId: 9, isGuest: false }, visible);
  assert.deepEqual(where, { senderActorId: { not: 9 }, channel: {
    AND: [visible, { OR: [{ isPrivate: false, directKey: null, kind: "standard" }, { members: { some: { accountId: 7 } } }] }],
    kind: { notIn: ["music", "aiLounge"] }, notificationPreferences: { none: { accountId: 7, muted: true } }
  } });
});

test("identity does not accept malformed challenges and publication is administrator-only", async () => {
  const app = Fastify();
  registerAndroidRoutes(app, {
    requireAuth: async (_req, reply) => { await reply.code(401).send(); },
    requireAdmin: async (_req, reply) => { await reply.code(403).send(); },
    authFor: () => { throw new Error("no authenticated account"); },
    channelListWhere: () => ({}), prisma: {} as PrismaClient
  });
  try {
    assert.equal((await app.inject("/api/android/identity?nonce=bad&origin=x")).statusCode, 400);
    assert.equal((await app.inject("/api/android/events?after=0")).statusCode, 401);
    assert.equal((await app.inject("/api/admin/android/migration")).statusCode, 403);
    assert.equal((await app.inject({ method: "PUT", url: "/api/admin/android/migration", payload: { next: "https://untrusted.example" } })).statusCode, 403);
  } finally { await app.close(); }
});
