import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import type { PrismaClient } from "@prisma/client";
import Fastify from "fastify";
import multipart from "@fastify/multipart";
import JSZip from "jszip";
import { AUDIOBOOK_DEFAULT_VOICE, AUDIOBOOK_FEMALE_VOICE, AUDIOBOOK_PREPROCESSOR, type AudiobookClip } from "../../shared/audiobook.js";
import { digest, readAudiobookSource } from "../audiobooks/source.js";
import { registerAudiobookRoutes } from "./audiobooks.js";

const chapter = "OPS/chapter.xhtml";
const first = "第一段。";
const second = "第二段别朗读。";

test("audiobook uses reviewed EPUB text, shares concurrent clips, and imports with a different book ID", async t => {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), "liao-audiobook-"));
  const previous = process.env.AUDIOBOOK_SYNTHESIS_ENABLED;
  process.env.AUDIOBOOK_SYNTHESIS_ENABLED = "1";
  t.after(async () => {
    if (previous === undefined) delete process.env.AUDIOBOOK_SYNTHESIS_ENABLED;
    else process.env.AUDIOBOOK_SYNTHESIS_ENABLED = previous;
    await fs.rm(folder, { recursive: true, force: true });
  });
  const filename = `${randomUUID()}.epub`;
  const zip = new JSZip();
  zip.file("META-INF/container.xml", '<container><rootfiles><rootfile full-path="OPS/book.opf"/></rootfiles></container>');
  zip.file("OPS/book.opf", '<package><manifest><item id="c" href="chapter.xhtml"/></manifest><spine><itemref idref="c"/></spine></package>');
  zip.file(chapter, `<html><body><p>第一段<a href="#fn1">1</a>。</p><p>${second}</p>
    <aside epub:type="footnote"><p>有脚注类型</p></aside><div id="fn1"><p>链接指向的无类型脚注</p></div><p>第三段。</p></body></html>`);
  const epub = await zip.generateAsync({ type: "nodebuffer" });
  await fs.writeFile(path.join(folder, filename), epub);
  const revision = digest(epub);
  const plan = { version: 2, revision, preprocessor: AUDIOBOOK_PREPROCESSOR, reviewed: true,
    omit: [{ section: chapter, block: 1, start: 0, text: second }],
    performance: [{ section: chapter, block: 3, start: 0, text: "第三段。", role: "female", emotion: "surprised" }] };
  const source = await readAudiobookSource(path.join(folder, filename));
  assert.deepEqual(source.blocks.map(({ block, text }) => [block, text]), [
    [0, first], [1, second], [2, "链接指向的无类型脚注"], [3, "第三段。"]
  ]);
  const calls: string[] = [];
  const makeApp = async (directory: string, id: number, fingerprint: string | null = revision) => {
    const app = Fastify();
    await app.register(multipart);
    const findUnique = async ({ where }: { where: { id: number } }) => {
      if (![id, id + 1, id + 2].includes(where.id)) return null;
      return { publicationRevision: where.id === id + 1 ? "a".repeat(64) : fingerprint, fileName: filename, title: "测试图书",
        isPublished: where.id !== id + 2, deletedAt: null };
    };
    const settings = new Set<string>();
    const findManyBooks = async ({ where }: { where: { id?: { in: number[] } } }) => {
      const candidates = [id, id + 1, id + 2].filter(bookId => !where.id || where.id.in.includes(bookId));
      return candidates.map(bookId => ({ id: bookId, publicationRevision: bookId === id + 1 ? "a".repeat(64) : fingerprint }))
        .filter(book => book.publicationRevision);
    };
    registerAudiobookRoutes(app, {
      prisma: { book: { findUnique, findMany: findManyBooks, updateMany: async ({ data }: { data: { publicationRevision: string } }) => {
        fingerprint = data.publicationRevision;
        return { count: 1 };
      } }, setting: {
        findMany: async ({ where }: { where: { key: { in: string[] } } }) => where.key.in.filter(key => settings.has(key)).map(key => ({ key })),
        createMany: async ({ data }: { data: { key: string }[] }) => { for (const { key } of data) settings.add(key); },
        deleteMany: async ({ where }: { where: { key: { in: string[] } } }) => { for (const key of where.key.in) settings.delete(key); }
      } } as unknown as Pick<PrismaClient, "book" | "setting">,
      booksDir: folder, directory,
      loadApiKey: async () => "test",
      authFor: request => ({ accountId: request.headers.authorization === "admin" ? 1 : 2, isAdmin: request.headers.authorization === "admin", isGuest: request.headers.authorization === "guest" }),
      requireAuth: async (request, reply) => { if (!request.headers.authorization) await reply.code(401).send(); },
      requireAdmin: async (request, reply) => { if (request.headers.authorization !== "admin") await reply.code(403).send(); },
      synthesize: async (segment, voice) => {
        calls.push(segment.text + voice);
        await new Promise(resolve => setTimeout(resolve, 30));
        return { audio: Buffer.from("ID3 sample audio"), words: [] };
      }
    });
    await app.ready();
    t.after(() => app.close());
    return app;
  };
  const upload = (app: Awaited<ReturnType<typeof makeApp>>, id: number, name: string, input: Buffer, role = "admin", operation = "import") => {
    const boundary = randomUUID();
    const payload = Buffer.concat([
      Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${name}"\r\nContent-Type: application/octet-stream\r\n\r\n`),
      input, Buffer.from(`\r\n--${boundary}--\r\n`)
    ]);
    return app.inject({ method: "POST", url: `/api/admin/books/${id}/audiobook/${operation}`,
      headers: { authorization: role, "content-type": `multipart/form-data; boundary=${boundary}` }, payload });
  };
  const auth = (role: string) => ({ authorization: role });
  const clipRequest = (app: Awaited<ReturnType<typeof makeApp>>, id: number, role: string, block = 0) =>
    app.inject({ method: "POST", url: `/api/books/${id}/audiobook/segments`, headers: auth(role),
      payload: { position: { section: chapter, block, part: 0 } } });
  const from = await makeApp(path.join(folder, "from"), 1);
  const shelfUrl = "/api/admin/books/audiobook-synthesis";
  const shelf = () => from.inject({ url: shelfUrl, headers: auth("admin") });
  const updateSynthesis = (bookIds: number[], enabled: boolean, role = "admin") =>
    from.inject({ method: "PATCH", url: shelfUrl, headers: auth(role), payload: { bookIds, enabled } });
  const file = Buffer.from(JSON.stringify(plan));
  assert.equal((await upload(from, 1, "plan.json", file, "member")).statusCode, 403);
  assert.equal((await upload(from, 1, "plan.json", file, "member", "preview")).statusCode, 403);
  const checked = await upload(from, 1, "plan.json", file, "admin", "preview");
  assert.equal(checked.statusCode, 200, checked.body);
  const preview = checked.json<{ token: string; revision: string; segments: number; clips: number }>();
  assert.equal(preview.revision, revision);
  assert.equal(preview.segments, 2);
  assert.equal(preview.clips, 0);
  assert.equal((await clipRequest(from, 1, "member")).statusCode, 404);
  const bind = (id: number, token: string, role = "admin") => from.inject({
    method: "POST", url: `/api/admin/books/${id}/audiobook/bind`, headers: auth(role), payload: { token }
  });
  assert.equal((await bind(3, preview.token)).statusCode, 409);
  assert.equal((await bind(1, preview.token, "member")).statusCode, 403);
  const bound = await bind(1, preview.token);
  assert.equal(bound.statusCode, 200, bound.body);
  assert.deepEqual((await bind(1, preview.token)).json(), bound.json());
  const info = await from.inject({ url: "/api/admin/books/1/audiobook", headers: auth("admin") });
  assert.equal(info.json().segments, 2);
  assert.equal(info.json().cachedClips, 0);
  assert.equal(info.json().synthesisEnabled, false);
  assert.deepEqual((await shelf()).json(), { globalStatus: "enabled", books: [{ id: 1, enabled: false }, { id: 3, enabled: false }] });
  assert.equal((await from.inject({ url: shelfUrl, headers: auth("member") })).statusCode, 403);
  assert.equal((await updateSynthesis([1], true, "member")).statusCode, 403);
  assert.equal((await updateSynthesis([], true)).statusCode, 400);
  assert.equal((await updateSynthesis([3], true)).statusCode, 200);
  assert.equal((await updateSynthesis([1, 2], true)).statusCode, 409);
  const disabled = await clipRequest(from, 1, "member");
  assert.equal(disabled.statusCode, 503);
  assert.match(disabled.json().message, /这本书的语音合成已关闭/);
  assert.equal((await updateSynthesis([1], true)).statusCode, 200);
  assert.equal((await updateSynthesis([1], true)).statusCode, 200);
  assert.deepEqual((await shelf()).json().books, [{ id: 1, enabled: true }, { id: 3, enabled: true }]);
  process.env.AUDIOBOOK_SYNTHESIS_ENABLED = "0";
  assert.equal((await shelf()).json().globalStatus, "disabled");
  const globallyDisabled = await clipRequest(from, 1, "member");
  assert.equal(globallyDisabled.statusCode, 503);
  assert.match(globallyDisabled.json().message, /总开关已关闭/);
  assert.equal(calls.length, 0);
  process.env.AUDIOBOOK_SYNTHESIS_ENABLED = "1";
  const guestMiss = await clipRequest(from, 1, "guest");
  assert.equal(guestMiss.statusCode, 503);
  assert.equal(calls.length, 0);
  assert.equal((await clipRequest(from, 3, "member")).statusCode, 404);
  assert.equal((await clipRequest(from, 1, "member", 1)).statusCode, 404);
  assert.equal((await clipRequest(from, 1, "member", 2)).statusCode, 404);
  const beforeAvailability = await from.inject({ url: `/api/books/1/audiobook/availability?section=${encodeURIComponent(chapter)}`, headers: auth("guest") });
  assert.equal(beforeAvailability.statusCode, 200);
  assert.ok(beforeAvailability.json().blocks.every((block: { cachedParts: number }) => block.cachedParts === 0));
  assert.equal(calls.length, 0);
  const forbiddenVoice = await from.inject({ method: "POST", url: "/api/books/1/audiobook/segments", headers: auth("member"),
    payload: { position: { section: chapter, block: 0, part: 0 }, voice: AUDIOBOOK_FEMALE_VOICE } });
  assert.equal(forbiddenVoice.statusCode, 400);
  const stale = await from.inject({ method: "POST", url: "/api/books/1/audiobook/segments", headers: auth("member"),
    payload: { position: { section: chapter, block: 0, part: 0 }, planDigest: "0".repeat(64) } });
  assert.equal(stale.statusCode, 409);
  assert.equal(calls.length, 0);
  const [a, b] = await Promise.all([clipRequest(from, 1, "member-a"), clipRequest(from, 1, "member-b")]);
  assert.equal(a.statusCode, 200, a.body);
  assert.equal(b.statusCode, 200, b.body);
  const clip = a.json<AudiobookClip>();
  assert.equal(clip.timing, "paragraph");
  assert.deepEqual(clip.words, []);
  assert.equal(clip.next?.block, 3);
  assert.deepEqual(b.json(), clip);
  assert.deepEqual((await clipRequest(from, 1, "guest")).json(), clip);
  assert.deepEqual(calls, [first + AUDIOBOOK_DEFAULT_VOICE]);
  const availability = await from.inject({ url: `/api/books/1/audiobook/availability?section=${encodeURIComponent(chapter)}`, headers: auth("guest") });
  assert.deepEqual(availability.json().blocks.map((block: { block: number; cachedParts: number }) => [block.block, block.cachedParts]), [[0, 1], [3, 0]]);
  assert.equal((await clipRequest(from, 1, "guest", 3)).statusCode, 503);
  assert.equal((await updateSynthesis([1], false)).statusCode, 200);
  assert.equal((await clipRequest(from, 1, "member", 3)).statusCode, 503);
  assert.deepEqual((await clipRequest(from, 1, "member")).json(), clip);
  assert.equal((await updateSynthesis([1], true)).statusCode, 200);
  const alternate = await clipRequest(from, 1, "member-a", 3);
  assert.equal(alternate.statusCode, 200, alternate.body);
  assert.notEqual(alternate.json<AudiobookClip>().key, clip.key);
  assert.equal(calls.length, 2);
  assert.equal(calls[1], "第三段。" + AUDIOBOOK_FEMALE_VOICE);

  const exportUrl = "/api/admin/books/1/audiobook/export";
  assert.equal((await from.inject({ url: exportUrl, headers: auth("member") })).statusCode, 403);
  const exported = await from.inject({ url: exportUrl, headers: auth("admin") });
  assert.equal(exported.statusCode, 200, exported.body);
  const to = await makeApp(path.join(folder, "to"), 8);
  assert.equal((await upload(to, 9, "audio.zip", exported.rawPayload)).statusCode, 400);
  const imported = await upload(to, 8, "audio.zip", exported.rawPayload);
  assert.equal(imported.statusCode, 200, imported.body);
  assert.deepEqual(imported.json(), { success: true, clips: 2, segments: 2 });
  assert.equal((await upload(to, 8, "audio.zip", exported.rawPayload)).statusCode, 200);
  const invalidPreview = await upload(to, 9, "plan.json", file, "admin", "preview");
  assert.equal(invalidPreview.statusCode, 400);
  const cancelled = (await upload(to, 8, "plan.json", file, "admin", "preview")).json<{ token: string }>();
  const cancelPath = `/api/admin/books/8/audiobook/preview/${cancelled.token}`;
  assert.equal((await to.inject({ url: cancelPath, method: "DELETE", headers: auth("admin") })).statusCode, 200);
  assert.equal((await to.inject({ url: "/api/admin/books/8/audiobook/bind", method: "POST",
    headers: auth("admin"), payload: { token: cancelled.token } })).statusCode, 409);
  const historical = await makeApp(path.join(folder, "to"), 20, null);
  const historicalPlan = Buffer.from(JSON.stringify({ ...plan,
    omit: [...plan.omit, { section: chapter, block: 3, start: 0, text: "第三段。" }] }));
  const historicalPreview = await upload(historical, 20, "plan.json", historicalPlan, "admin", "preview");
  assert.equal(historicalPreview.statusCode, 200, historicalPreview.body);
  assert.equal(historicalPreview.json().replacing, true);
  const historicalToken = historicalPreview.json<{ token: string }>().token;
  const historicalBind = () => historical.inject({ url: "/api/admin/books/20/audiobook/bind", method: "POST",
    headers: auth("admin"), payload: { token: historicalToken } });
  assert.equal((await historicalBind()).statusCode, 200);
  assert.equal((await historicalBind()).statusCode, 200);
  const historicalStatus = await historical.inject({ url: "/api/books/20/audiobook", headers: auth("member") });
  assert.equal(historicalStatus.json().revision, revision);
  assert.equal(historicalStatus.json().ready, true);
  const traversal = new JSZip();
  traversal.file("plan.json", JSON.stringify(plan));
  traversal.file("../escaped.mp3", "ID3 audio");
  assert.equal((await upload(to, 8, "bad.zip", await traversal.generateAsync({ type: "nodebuffer" }), "admin", "preview")).statusCode, 400);
  process.env.AUDIOBOOK_SYNTHESIS_ENABLED = "0";
  assert.deepEqual((await clipRequest(to, 8, "member")).json(), clip);
  assert.equal(calls.length, 2);
  const media = `/api/books/8/audiobook/clips/${clip.key}`;
  assert.equal((await to.inject(media)).statusCode, 401);
  const audio = await to.inject({ url: media, headers: auth("member") });
  assert.equal(audio.headers["content-type"], "audio/mpeg");
  assert.equal(audio.body, "ID3 sample audio");

  const unpublished = await clipRequest(from, 3, "admin", 3);
  assert.equal(unpublished.statusCode, 200, unpublished.body);
  assert.equal((await from.inject({ url: `/api/books/3/audiobook/clips/${unpublished.json().key}`, headers: auth("member") })).statusCode, 404);
});
