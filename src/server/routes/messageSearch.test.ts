import assert from "node:assert/strict";
import test from "node:test";
import type { PrismaClient } from "@prisma/client";
import Fastify, { type preHandlerHookHandler } from "fastify";
import { registerMessageSearchRoutes } from "./messageSearch.js";

function harness(account: { isGuest: boolean; guestExpiresAt: Date | null }) {
  let messageWhere: import("@prisma/client").Prisma.MessageWhereInput | undefined;
  const prisma = {
    account: { findUnique: async () => account },
    message: {
      findMany: async (args: { where: typeof messageWhere }) => {
        messageWhere = args.where;
        return Array.from({ length: 31 }, (_, index) => ({
          id: 100 - index,
          channelId: 9,
          channel: { name: "私聊" },
          content: "搜索结果",
          createdAt: new Date(Date.UTC(2026, 8, 27, 2, -index)),
          sender: { displayName: "小明" }
        }));
      }
    }
  } as unknown as PrismaClient;
  const app = Fastify();
  const requireAuth: preHandlerHookHandler = async (request) => {
    Object.assign(request, { auth: { accountId: 7 } });
  };
  registerMessageSearchRoutes(app, { prisma, requireAuth });
  return { app, getChannelWhere: () => messageWhere?.channel?.is, getMessageWhere: () => messageWhere };
}

test("message search restricts ordinary accounts to accessible channel classes", async () => {
  const route = harness({ isGuest: false, guestExpiresAt: null });
  const response = await route.app.inject({ method: "GET", url: "/api/messages/search?query=咖啡" });
  assert.equal(response.statusCode, 200);
  assert.deepEqual(route.getChannelWhere(), {
    kind: { not: "aiLounge" },
    OR: [
      { kind: "music" },
      { isPrivate: false, directKey: null },
      { members: { some: { accountId: 7 } } }
    ]
  });
  assert.deepEqual(route.getMessageWhere()?.AND, [
    {},
    { OR: [{ content: { contains: "咖啡" } }, { fileName: { contains: "咖啡" } }] },
    {}
  ]);
  const body = response.json();
  assert.equal(body.results.length, 30);
  assert.equal(body.results[0].channelName, "私聊");
  assert.equal(body.results[0].senderName, "小明");
  assert.deepEqual(body.nextCursor, { id: 71, createdAt: "2026-09-27T01:31:00.000Z" });
  await route.app.close();
});

test("category, date bounds and cursor apply together on the authorized message query", async () => {
  const route = harness({ isGuest: false, guestExpiresAt: null });
  const url = "/api/messages/search?category=favorites&from=2026-09-26T16:00:00Z&until=2026-09-27T16:00:00Z&beforeId=99&beforeCreatedAt=2026-09-27T01:00:00Z";
  assert.equal((await route.app.inject(url)).statusCode, 200);
  const where = route.getMessageWhere();
  assert.deepEqual(where?.createdAt, { gte: new Date("2026-09-26T16:00Z"), lt: new Date("2026-09-27T16:00Z") });
  assert.deepEqual(where?.AND, [
    { favorites: { some: { accountId: 7 } } },
    {},
    { OR: [{ createdAt: { lt: new Date("2026-09-27T01:00Z") } }, { createdAt: new Date("2026-09-27T01:00Z"), id: { lt: 99 } }] }
  ]);
  assert.equal((await route.app.inject("/api/messages/search?category=favorites&from=2026-09-28T00:00:00Z&until=2026-09-27T00:00:00Z")).statusCode, 400);
  await route.app.close();
});

test("message search limits guests to their active reception channels", async () => {
  const route = harness({ isGuest: true, guestExpiresAt: new Date(Date.now() + 60_000) });
  await route.app.inject({ method: "GET", url: "/api/messages/search?query=咖啡" });
  const where = route.getChannelWhere() as { kind: string; receptionExpiresAt: { gt: Date }; members: unknown };
  assert.equal(where.kind, "reception");
  assert.ok(where.receptionExpiresAt.gt instanceof Date);
  assert.deepEqual(where.members, { some: { accountId: 7 } });
  await route.app.close();
});

test("message search rejects empty queries and ignores expired guest accounts", async () => {
  const route = harness({ isGuest: true, guestExpiresAt: new Date(Date.now() - 60_000) });
  const empty = await route.app.inject({ method: "GET", url: "/api/messages/search?query=%20%20" });
  assert.equal(empty.statusCode, 400);
  const expired = await route.app.inject({ method: "GET", url: "/api/messages/search?query=咖啡" });
  assert.deepEqual(expired.json(), { results: [], nextCursor: null });
  assert.equal(route.getChannelWhere(), undefined);
  await route.app.close();
});
