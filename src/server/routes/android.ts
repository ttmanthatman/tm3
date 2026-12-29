import { createPrivateKey, createPublicKey, sign } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import type { FastifyInstance, FastifyRequest, preHandlerHookHandler } from "fastify";
import type { Prisma, PrismaClient } from "@prisma/client";
import { z } from "zod";
import { APP_VERSION } from "../../shared/release.js";
import { DIST_CLIENT } from "../storageDirs.js";

type Auth = { accountId: number; actorId: number; isGuest: boolean };
interface AndroidDependencies {
  requireAuth: preHandlerHookHandler;
  requireAdmin: preHandlerHookHandler;
  authFor(request: FastifyRequest): Auth;
  channelListWhere(id: number, guest: boolean): Prisma.ChannelWhereInput;
  prisma: Pick<PrismaClient, "setting" | "message">;
}

const destinationKey = "androidNextOrigin";
const query = z.object({ nonce: z.string().regex(/^[a-f0-9]{32}$/), origin: z.string().max(512) }).strict();
export function allowedRoomOrigin(value: string) {
  try {
    const url = new URL(value);
    return value === url.origin && (url.protocol === "https:" ||
      (url.protocol === "http:" && url.hostname === "127.0.0.1" && process.env.NODE_ENV === "test"));
  } catch {
    return false;
  }
}

export function notificationScope(auth: Auth, visible: Prisma.ChannelWhereInput): Prisma.MessageWhereInput {
  const members = { some: { accountId: auth.accountId } };
  return {
    senderActorId: { not: auth.actorId },
    channel: {
      AND: [visible, { OR: [{ isPrivate: false, directKey: null, kind: "standard" }, { members }] }],
      kind: { notIn: ["music", "aiLounge"] },
      notificationPreferences: { none: { accountId: auth.accountId, muted: true } }
    }
  };
}

export function registerAndroidRoutes(app: FastifyInstance, deps: AndroidDependencies) {
  const origins = (process.env.ANDROID_ROOM_ORIGINS || "").split(",").map(x => x.trim()).filter(allowedRoomOrigin);
  const keyFile = process.env.ANDROID_ROOM_KEY_FILE;
  const key = keyFile ? createPrivateKey(readFileSync(keyFile)) : null;
  if (key && (key.asymmetricKeyType !== "rsa" || (key.asymmetricKeyDetails?.modulusLength || 0) < 2048)) {
    throw new Error("Android room identity requires an RSA key of at least 2048 bits");
  }
  const publicKey = key ? createPublicKey(key).export({ type: "spki", format: "der" }).toString("base64") : "";
  const readNext = async () => {
    const next = (await deps.prisma.setting.findUnique({ where: { key: destinationKey } }))?.value;
    return next && origins.includes(next) ? next : "";
  };
  app.get("/api/android/identity", async (request, reply) => {
    const parsed = query.safeParse(request.query);
    if (!parsed.success) return reply.code(400).send({ message: "无效的客户端请求" });
    reply.header("Cache-Control", "no-store");
    const { origin, nonce } = parsed.data;
    const base = { name: "team-chat", version: APP_VERSION, protocol: 1 };
    if (!key || !origins.includes(origin)) return base;
    const destination = await readNext();
    const next = destination === origin ? "" : destination;
    const payload = ["room-v1", nonce, origin, next].join("\n");
    return { ...base, publicKey, next, signature: sign("sha256", Buffer.from(payload), key).toString("base64") };
  });
  app.get("/api/admin/android/migration", { preHandler: deps.requireAdmin }, async () => ({
    origins: key ? origins : [], next: key ? await readNext() : ""
  }));
  app.put("/api/admin/android/migration", { preHandler: deps.requireAdmin }, async (request, reply) => {
    const body = z.object({ next: z.string().max(512) }).strict().safeParse(request.body);
    if (!key || !body.success || (body.data.next && !origins.includes(body.data.next))) {
      return reply.code(400).send({ message: "请选择已配置的可信地址" });
    }
    const value = body.data.next;
    await deps.prisma.setting.upsert({ where: { key: destinationKey }, update: { value }, create: { key: destinationKey, value } });
    return { next: value };
  });
  // Expose only identifiers. Reapply access and mute rules on every page, including reconnects.
  app.get("/api/android/events", { preHandler: deps.requireAuth }, async (request, reply) => {
    const input = z.object({ after: z.coerce.number().int().min(0).max(2147483647).optional() }).strict().safeParse(request.query);
    if (!input.success) return reply.code(400).send({ message: "无效的消息游标" });
    reply.header("Cache-Control", "private, no-store");
    const auth = deps.authFor(request);
    const where = notificationScope(auth, deps.channelListWhere(auth.accountId, auth.isGuest));
    const { after } = input.data;
    if (after === undefined) {
      const row = await deps.prisma.message.findFirst({ where, orderBy: { id: "desc" }, select: { id: true } });
      return { cursor: row?.id || 0, events: [] };
    }
    const rows = await deps.prisma.message.findMany({
      where: { ...where, id: { gt: after } }, take: 50, orderBy: { id: "asc" },
      select: { id: true, channelId: true, channel: { select: { kind: true } } }
    });
    return { cursor: rows.at(-1)?.id ?? after, events: rows.map(row => ({
      id: row.id, channelId: row.channelId, direct: row.channel.kind === "direct"
    })) };
  });
  registerAndroidAssets(app, path.join(DIST_CLIENT, "android-assets.json"), APP_VERSION);
}

// Bind the manifest to the same deployment as Fastify's non-wildcard static routes.
// Never announce a new bundle from an in-progress rsync before the server restarts.
export function registerAndroidAssets(app: FastifyInstance, file: string, version: string) {
  let snapshot: { body: Buffer; build: string } | undefined;
  try {
    const body = readFileSync(file);
    const manifest = z.object({
      format: z.literal(2), version: z.literal(version), build: z.string().regex(/^[a-f0-9]{64}$/),
      settingsMenu: z.literal(true), files: z.object({ "index.html": z.object({}), "chat-startup.js": z.object({}) }),
      publicFiles: z.object({ "manifest.json": z.object({}) })
    }).safeParse(JSON.parse(body.toString("utf8")));
    if (manifest.success) snapshot = { body, build: manifest.data.build };
    else app.log.warn("Android web assets do not match this server build");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") app.log.warn("Android web asset manifest unavailable");
  }
  app.get("/api/android/assets", async (request, reply) => {
    reply.header("Cache-Control", "no-store");
    if (!snapshot) return reply.code(404).send({ message: "当前版本尚无可用的安卓页面" });
    if ((request.query as { current?: string }).current === snapshot.build) return reply.code(204).send();
    return reply.type("application/json").send(snapshot.body);
  });
}
