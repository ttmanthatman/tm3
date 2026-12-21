/// <reference types="node" />

import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import type { PrismaClient } from "@prisma/client";
import Fastify, { type FastifyRequest } from "fastify";
import multipart from "@fastify/multipart";
import JSZip from "jszip";
import { EpubRejectedError, readEpubMeta } from "../books/epub.js";
import { registerBooksRoutes } from "./books.js";

const CONTAINER = `<?xml version="1.0"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles>
</container>`;

const OPF = `<?xml version="1.0"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="uid">urn:test:1</dc:identifier>
    <dc:title>测试图书</dc:title>
    <dc:creator>测试作者</dc:creator>
    <dc:language>zh</dc:language>
    <meta name="cover" content="cvr"/>
  </metadata>
  <manifest>
    <item id="cvr" href="cover.png" media-type="image/png"/>
    <item id="ch1" href="ch1.xhtml" media-type="application/xhtml+xml"/>
  </manifest>
  <spine><itemref idref="ch1"/></spine>
</package>`;

// 1x1 PNG
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64"
);

async function buildEpub(overrides: { opf?: string; extra?: Record<string, Buffer | string> } = {}) {
  const zip = new JSZip();
  zip.file("mimetype", "application/epub+zip");
  zip.file("META-INF/container.xml", CONTAINER);
  zip.file("OEBPS/content.opf", overrides.opf ?? OPF);
  zip.file("OEBPS/ch1.xhtml", "<html><body><p>hello</p></body></html>");
  zip.file("OEBPS/cover.png", PNG);
  for (const [name, data] of Object.entries(overrides.extra ?? {})) zip.file(name, data);
  return zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}

type BookRow = {
  id: number;
  title: string;
  author: string;
  language: string;
  fileName: string;
  coverName: string | null;
  fileSize: number;
  publicationRevision: string | null;
  isPublished: boolean;
  deletedAt: Date | null;
  createdAt: Date;
  createdById: number | null;
  progress: { fraction: number }[];
};

async function createHarness(options: { admin?: boolean } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "books-test-"));
  const rows = new Map<number, BookRow>();
  let nextId = 1;
  const prisma = {
    book: {
      findMany: async ({ where }: { where?: { isPublished?: boolean; deletedAt?: null } } = {}) => [...rows.values()].filter(row => !where || ((where.isPublished === undefined || row.isPublished === where.isPublished) && row.deletedAt === null)),
      updateMany: async ({ where, data }: { where: { id: number; deletedAt?: null | { not: null } }; data: Partial<BookRow> }) => {
        const row = rows.get(where.id);
        if (!row || (where.deletedAt === null && row.deletedAt !== null) || (where.deletedAt && row.deletedAt === null)) return { count: 0 };
        Object.assign(row, data);
        return { count: 1 };
      },
      findUnique: async ({ where }: { where: { id?: number } }) => rows.get(where.id ?? -1) ?? null,
      create: async ({ data, include }: { data: Record<string, unknown>; include?: unknown }) => {
        const row: BookRow = {
          id: nextId++,
          title: String(data.title),
          author: String(data.author),
          language: String(data.language),
          fileName: String(data.fileName),
          coverName: (data.coverName as string | null) ?? null,
          fileSize: Number(data.fileSize),
          publicationRevision: (data.publicationRevision as string | null) ?? null,
          createdAt: new Date(),
          createdById: (data.createdById as number | null) ?? null,
          isPublished: data.isPublished !== false,
          deletedAt: null,
          progress: []
        };
        rows.set(row.id, row);
        return row;
      },
      delete: async ({ where }: { where: { id: number } }) => {
        rows.delete(where.id);
      }
    },
    bookProgress: {
      upsert: async ({ create }: { create: { bookId: number; accountId: number; fraction: number } }) => {
        const row = rows.get(create.bookId);
        row?.progress.splice(0, row.progress.length, { fraction: create.fraction });
      }
    }
  };
  const app = Fastify();
  await app.register(multipart, { limits: { fileSize: 80 * 1024 * 1024, files: 1 } });
  const requireAuth = async (_request: FastifyRequest, reply: { sent: boolean; code: (n: number) => { send: (b: unknown) => unknown } }) => {
    if (!options.admin && options.admin !== undefined) reply.code(401).send({ success: false });
  };
  const requireAdmin = async (_request: FastifyRequest, reply: { sent: boolean; code: (n: number) => { send: (b: unknown) => unknown } }) => {
    if (options.admin !== true) reply.code(403).send({ success: false, message: "需要管理员权限" });
  };
  registerBooksRoutes(app, {
    prisma: prisma as unknown as PrismaClient,
    booksDir: dir,
    readingGuideDir: dir,
    requireAuth: requireAuth as never,
    requireMediaAuth: requireAuth as never,
    requireAdmin: requireAdmin as never,
    authFor: () => ({ accountId: 7, isAdmin: options.admin === true }),
    imageWebpEffort: 0
  });
  return { app, dir, rows };
}

async function upload(app: Fastify.FastifyInstance, filename: string, data: Buffer) {
  const boundary = "----testboundary";
  const head = Buffer.from(
    `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: application/epub+zip\r\n\r\n`
  );
  const tail = Buffer.from(`\r\n--${boundary}--\r\n`);
  return app.inject({
    method: "POST",
    url: "/api/admin/books",
    headers: { "content-type": `multipart/form-data; boundary=${boundary}` },
    payload: Buffer.concat([head, data, tail])
  });
}

test("readEpubMeta extracts title/author/language/cover from a valid epub", async () => {
  const { meta } = await readEpubMeta(await buildEpub());
  assert.equal(meta.title, "测试图书");
  assert.equal(meta.author, "测试作者");
  assert.equal(meta.language, "zh");
  assert.equal(meta.coverEntry, "OEBPS/cover.png");
});

test("readEpubMeta falls back to id/href based cover detection (Calibre-style epubs)", async () => {
  // 无 <meta name="cover"> 也无 properties="cover-image"，仅 id 带 cover 的图片条目
  const opf = OPF
    .replace(/<meta name="cover"[^>]*>/, "")
    .replace('id="cvr"', 'id="my-cover-image"');
  const { meta } = await readEpubMeta(await buildEpub({ opf }));
  assert.equal(meta.coverEntry, "OEBPS/cover.png");

  // 文件名带 cover 的图片条目
  const opf2 = OPF
    .replace(/<meta name="cover"[^>]*>/, "")
    .replace('id="cvr" href="cover.png"', 'id="img1" href="images/My-Cover.PNG"')
    .replace('href="cover.png"', 'href="images/My-Cover.PNG"');
  const { meta: meta2 } = await readEpubMeta(await buildEpub({ opf: opf2, extra: { "OEBPS/images/My-Cover.PNG": PNG } }));
  assert.equal(meta2.coverEntry, "OEBPS/images/My-Cover.PNG");
});

test("readEpubMeta detects a cover from an image-only first spine page", async () => {
  // 无 meta/properties/id/href 任何 cover 线索，仅 spine 第一页是一张图
  const opf = `<?xml version="1.0"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="uid">urn:test:2</dc:identifier>
    <dc:title>无封面声明</dc:title>
    <dc:creator>作者</dc:creator>
    <dc:language>zh</dc:language>
  </metadata>
  <manifest>
    <item id="p0" href="pages/p0.xhtml" media-type="application/xhtml+xml"/>
    <item id="ch1" href="ch1.xhtml" media-type="application/xhtml+xml"/>
    <item id="im0" href="images/p0.png" media-type="image/png"/>
  </manifest>
  <spine><itemref idref="p0"/><itemref idref="ch1"/></spine>
</package>`;
  const coverPage = '<html><body><div><svg xmlns:xlink="http://www.w3.org/1999/xlink"><image xlink:href="../images/p0.png"/></svg></div></body></html>';
  const { meta } = await readEpubMeta(await buildEpub({
    opf,
    extra: { "OEBPS/pages/p0.xhtml": coverPage, "OEBPS/images/p0.png": PNG }
  }));
  assert.equal(meta.coverEntry, "OEBPS/images/p0.png");
});

test("readEpubMeta does not treat a text-bearing first page as a cover", async () => {
  const opf = `<?xml version="1.0"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="uid">urn:test:3</dc:identifier>
    <dc:title>正文首页</dc:title>
    <dc:creator>作者</dc:creator>
    <dc:language>zh</dc:language>
  </metadata>
  <manifest>
    <item id="p0" href="pages/p0.xhtml" media-type="application/xhtml+xml"/>
    <item id="ch1" href="ch1.xhtml" media-type="application/xhtml+xml"/>
    <item id="im0" href="images/p0.png" media-type="image/png"/>
  </manifest>
  <spine><itemref idref="p0"/><itemref idref="ch1"/></spine>
</package>`;
  const textPage = '<html><body><h1>第一章</h1><p>这是有正文内容的第一页，附带一张插图。</p><img src="../images/p0.png"/></body></html>';
  const { meta } = await readEpubMeta(await buildEpub({
    opf,
    extra: { "OEBPS/pages/p0.xhtml": textPage, "OEBPS/images/p0.png": PNG }
  }));
  assert.equal(meta.coverEntry, null);
});

test("upload generates a title cover when the epub has no cover image", async (t) => {
  const { app, dir } = await createHarness({ admin: true });
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const opf = OPF.replace(/<item id="cvr"[^>]*>/, "");
  const res = await upload(app, "nocover.epub", await buildEpub({ opf }));
  assert.equal(res.statusCode, 201, res.body);
  const { book } = res.json();
  assert.match(book.coverName, /\.webp$/);
  assert.ok(fs.existsSync(path.join(dir, book.coverName)));
  assert.ok(fs.statSync(path.join(dir, book.coverName)).size > 0);
});

test("readEpubMeta decodes XML entities in titles", async () => {
  const opf = OPF.replace("<dc:title>测试图书</dc:title>", "<dc:title>A &amp; B &#23665;</dc:title>");
  const { meta } = await readEpubMeta(await buildEpub({ opf }));
  assert.equal(meta.title, "A & B 山");
});

test("readEpubMeta rejects non-zip input", async () => {
  await assert.rejects(() => readEpubMeta(Buffer.from("not a zip")), EpubRejectedError);
});

test("readEpubMeta rejects wrong mimetype declaration", async () => {
  const zip = new JSZip();
  zip.file("mimetype", "text/plain");
  const buffer = await zip.generateAsync({ type: "nodebuffer" });
  await assert.rejects(() => readEpubMeta(buffer), /mimetype/);
});

test("readEpubMeta rejects Adobe DRM", async () => {
  const buffer = await buildEpub({
    extra: {
      "META-INF/encryption.xml":
        '<encryption><enc:encryptedKey xmlns:enc="http://ns.adobe.com/adept"/></encryption>'
    }
  });
  await assert.rejects(() => readEpubMeta(buffer), /DRM/);
});

test("readEpubMeta rejects path traversal entries", async () => {
  const buffer = await buildEpub({ extra: { "../evil.txt": "x" } });
  await assert.rejects(() => readEpubMeta(buffer), /非法路径/);
});

test("admin upload creates book with metadata and cover; list includes progress", async (t) => {
  const { app, dir, rows } = await createHarness({ admin: true });
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const res = await upload(app, "demo.epub", await buildEpub());
  assert.equal(res.statusCode, 201, res.body);
  const body = res.json();
  assert.equal(body.success, true);
  assert.equal(body.book.title, "测试图书");
  assert.match(body.book.fileName, /^[a-f0-9-]{36}\.epub$/);
  assert.match(body.book.coverName, /\.webp$/);

  // 文件与封面真实落盘
  assert.ok(fs.existsSync(path.join(dir, body.book.fileName)));
  assert.ok(fs.existsSync(path.join(dir, body.book.coverName)));
  assert.ok(fs.statSync(path.join(dir, body.book.coverName)).size > 0);

  const list = await app.inject({ method: "GET", url: "/api/books" });
  assert.equal(list.json().books.length, 1);
  assert.equal(list.json().books[0].progress, null);
});

test("every new EPUB upload gets its own metadata, cover, original bytes and revision without backfill", async (t) => {
  const { app, dir, rows } = await createHarness({ admin: true });
  t.after(async () => { await app.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  const variants = [
    { version: "2.0", root: "OEBPS/content.opf", chapters: 1, cover: true, fixed: false },
    { version: "3.0", root: "OPS/volume/package.opf", chapters: 3, cover: false, fixed: false },
    { version: "3.0", root: "book.opf", chapters: 2, cover: true, fixed: true }
  ];
  const revisions = new Set<string>();
  for (const variant of variants) {
    // New titles and identifiers each run: no existing library entry is involved.
    const id = randomUUID(), title = `新上传-${id}`, author = `作者-${id}`;
    const zip = new JSZip(), rootDir = path.posix.dirname(variant.root);
    zip.file("mimetype", "application/epub+zip");
    zip.file("META-INF/container.xml", CONTAINER.replace("OEBPS/content.opf", variant.root));
    const chapters = Array.from({ length: variant.chapters }, (_, index) => ({ id: `ch${index}`, href: `text/part-${index}.xhtml` }));
    zip.file(variant.root, `<package xmlns="http://www.idpf.org/2007/opf" version="${variant.version}" unique-identifier="uid">
      <metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="uid">${id}</dc:identifier>
      <dc:title>${title}</dc:title><dc:creator>${author}</dc:creator><dc:language>zh</dc:language>
      ${variant.cover && variant.version === "2.0" ? '<meta name="cover" content="cvr"/>' : ""}
      ${variant.fixed ? '<meta property="rendition:layout">pre-paginated</meta>' : ""}</metadata>
      <manifest>${variant.cover ? `<item id="cvr" href="images/front.png" media-type="image/png"${variant.version === "3.0" ? ' properties="cover-image"' : ""}/>` : ""}
      ${chapters.map(chapter => `<item id="${chapter.id}" href="${chapter.href}" media-type="application/xhtml+xml"/>`).join("")}</manifest>
      <spine>${chapters.map(chapter => `<itemref idref="${chapter.id}"/>`).join("")}</spine></package>`);
    for (const chapter of chapters) zip.file(path.posix.join(rootDir, chapter.href), `<html xmlns="http://www.w3.org/1999/xhtml"><head><title>${title}</title></head><body><p>${id}-${chapter.id}</p></body></html>`);
    if (variant.cover) zip.file(path.posix.join(rootDir, "images/front.png"), PNG);
    const bytes = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
    // Same incoming filename must never reuse the previous book's processing results.
    const uploaded = await upload(app, "new-book.epub", bytes);
    assert.equal(uploaded.statusCode, 201, uploaded.body);
    const book = uploaded.json().book, stored = rows.get(book.id)!;
    assert.equal(stored.title, title);
    assert.equal(stored.author, author);
    assert.equal(stored.language, "zh");
    assert.equal(stored.fileSize, bytes.length);
    const revision = createHash("sha256").update(bytes).digest("hex");
    assert.equal(stored.publicationRevision, revision);
    revisions.add(revision);
    assert.ok(stored.coverName);
    assert.ok(fs.statSync(path.join(dir, stored.coverName)).size > 0);
    const file = await app.inject({ method: "GET", url: `/api/books/${book.id}/file` });
    assert.equal(file.statusCode, 200);
    assert.deepEqual(file.rawPayload, bytes);
  }
  assert.equal(rows.size, variants.length);
  assert.equal(revisions.size, variants.length);
  const list = await app.inject({ method: "GET", url: "/api/books" });
  const books = list.json().books as { id: number; publicationRevision: string | null }[];
  assert.equal(books.length, variants.length);
  for (const book of books) assert.equal(book.publicationRevision, rows.get(book.id)!.publicationRevision);
});

test("upload rejects non-epub extension and bad content", async (t) => {
  const { app, dir } = await createHarness({ admin: true });
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const badExt = await upload(app, "book.txt", await buildEpub());
  assert.equal(badExt.statusCode, 400);

  const badContent = await upload(app, "book.epub", Buffer.from("garbage"));
  assert.equal(badContent.statusCode, 400);
  assert.match(badContent.json().message, /EPUB|ZIP/);
});

test("non-admin cannot upload or delete", async (t) => {
  const { app, dir } = await createHarness({ admin: false });
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const res = await upload(app, "demo.epub", await buildEpub());
  assert.equal(res.statusCode, 403);
  const del = await app.inject({ method: "DELETE", url: "/api/admin/books/1" });
  assert.equal(del.statusCode, 403);
});

test("file endpoint serves bytes with range support and immutable caching", async (t) => {
  const { app, dir } = await createHarness({ admin: true });
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const epub = await buildEpub();
  const up = await upload(app, "demo.epub", epub);
  const id = up.json().book.id;

  const full = await app.inject({ method: "GET", url: `/api/books/${id}/file` });
  assert.equal(full.statusCode, 200);
  assert.equal(full.headers["cache-control"], "private, max-age=31536000, immutable");
  assert.equal(full.headers["accept-ranges"], "bytes");
  assert.equal(full.headers["content-type"], "application/epub+zip");
  assert.equal(full.rawPayload.length, epub.length);

  const ranged = await app.inject({
    method: "GET",
    url: `/api/books/${id}/file`,
    headers: { range: "bytes=0-99" }
  });
  assert.equal(ranged.statusCode, 206);
  assert.equal(ranged.rawPayload.length, 100);
  assert.match(String(ranged.headers["content-range"]), /^bytes 0-99\/\d+$/);
  const tail = await app.inject({ method: "GET", url: `/api/books/${id}/file`, headers: { range: "bytes=-22" } });
  assert.equal(tail.statusCode, 206);
  assert.deepEqual(tail.rawPayload, epub.subarray(-22));
  assert.equal(tail.headers["content-range"], `bytes ${epub.length - 22}-${epub.length - 1}/${epub.length}`);
  for (const range of ["bytes=-0", "bytes=-", `bytes=${epub.length}-`, "bytes=9007199254740999-"]) {
    assert.equal((await app.inject({ method: "GET", url: `/api/books/${id}/file`, headers: { range } })).statusCode, 416);
  }

  const etag = String(full.headers.etag);
  const notModified = await app.inject({
    method: "GET",
    url: `/api/books/${id}/file`,
    headers: { "if-none-match": etag }
  });
  assert.equal(notModified.statusCode, 304);

  const missing = await app.inject({ method: "GET", url: "/api/books/999/file" });
  assert.equal(missing.statusCode, 404);
});

test("progress endpoint upserts per-account progress", async (t) => {
  const { app, dir } = await createHarness({ admin: true });
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const up = await upload(app, "demo.epub", await buildEpub());
  const id = up.json().book.id;

  const bad = await app.inject({ method: "PUT", url: `/api/books/${id}/progress`, payload: { fraction: 2 } });
  assert.equal(bad.statusCode, 400);

  const ok = await app.inject({ method: "PUT", url: `/api/books/${id}/progress`, payload: { fraction: 0.42 } });
  assert.equal(ok.statusCode, 200);

  const list = await app.inject({ method: "GET", url: "/api/books" });
  assert.equal(list.json().books[0].progress, 0.42);
});

test("delete moves book into trash and retains row, files and progress", async (t) => {
  const { app, dir, rows } = await createHarness({ admin: true });
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const up = await upload(app, "demo.epub", await buildEpub());
  const book = up.json().book;
  rows.get(book.id)!.progress = [{ fraction: .42 }];

  const del = await app.inject({ method: "DELETE", url: `/api/admin/books/${book.id}` });
  assert.equal(del.statusCode, 200);
  assert.equal(fs.existsSync(path.join(dir, book.fileName)), true);
  assert.equal(fs.existsSync(path.join(dir, book.coverName)), true);

  const list = await app.inject({ method: "GET", url: "/api/books" });
  assert.equal(list.json().books.length, 0);
  assert.ok(rows.get(book.id)?.deletedAt);
  assert.deepEqual(rows.get(book.id)?.progress, [{ fraction: .42 }]);
  assert.equal((await app.inject(`/api/books/${book.id}/file`)).statusCode, 404);
  assert.equal((await app.inject({ method: "PATCH", url: `/api/admin/books/${book.id}`, payload: { action: "publish" } })).statusCode, 409);
  assert.equal((await app.inject({ method: "PATCH", url: `/api/admin/books/${book.id}`, payload: { action: "restore" } })).statusCode, 200);
  assert.equal(rows.get(book.id)?.deletedAt, null);
  assert.equal(rows.get(book.id)?.isPublished, false);
  assert.equal((await app.inject({ method: "PATCH", url: `/api/admin/books/${book.id}`, payload: { action: "publish" } })).statusCode, 200);
  const restored = (await app.inject("/api/books")).json().books;
  assert.equal(restored[0].id, book.id);
  assert.equal(restored[0].progress, .42);
});


test("unpublish and republish retain identity and bytes; ordinary readers cannot bypass visibility", async (t) => {
  const options: { admin?: boolean } = { admin: true };
  const { app, dir } = await createHarness(options);
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const epub = await buildEpub();
  const book = (await upload(app, "book.epub", epub)).json().book;
  const url = `/api/admin/books/${book.id}`;
  assert.equal((await app.inject({ method: "PATCH", url, payload: { action: "unpublish" } })).statusCode, 200);
  assert.equal((await app.inject("/api/books")).json().books[0].isPublished, false);
  assert.equal((await app.inject(`/api/books/${book.id}/file`)).statusCode, 200);
  assert.equal((await app.inject("/api/admin/books")).json().books[0].isPublished, false);
  options.admin = undefined; // Authenticated ordinary reader.
  assert.equal((await app.inject("/api/books")).json().books.length, 0);
  for (const suffix of ["file", "cover", "notes", "notes/v2", "progress/v2"]) {
    assert.equal((await app.inject(`/api/books/${book.id}/${suffix}`)).statusCode, 404);
  }
  assert.equal((await app.inject({ method: "PUT", url: `/api/books/${book.id}/progress`, payload: { fraction: .8 } })).statusCode, 404);
  options.admin = true;
  assert.equal((await app.inject({ method: "PATCH", url, payload: { action: "publish" } })).statusCode, 200);
  assert.deepEqual((await app.inject(`/api/books/${book.id}/file`)).rawPayload, epub);
  for (const action of ["purge", "", null]) assert.equal((await app.inject({ method: "PATCH", url, payload: { action } })).statusCode, 400);
  options.admin = false;
  assert.equal((await app.inject("/api/admin/books")).statusCode, 403);
  for (const action of ["publish", "unpublish", "restore"]) assert.equal((await app.inject({ method: "PATCH", url, payload: { action } })).statusCode, 403);
});

test("reading guides enforce book visibility and follow its EPUB revision", async () => {
  const options: { admin?: boolean } = { admin: true };
  const { app, dir, rows } = await createHarness(options);
  const denied = await createHarness({ admin: false });
  try {
    const book = (await upload(app, "guide.epub", await buildEpub())).json().book;
    const url = `/api/books/${book.id}/reading-guide`;
    const guide = { version: 1, sections: { "OEBPS/ch1.xhtml": [{ blocks: [0, 1], text: "这两段阐述同一个论点。" }] } };
    assert.equal((await denied.app.inject(url)).statusCode, 401);
    assert.deepEqual((await app.inject(url)).json(), { guide: null });
    fs.writeFileSync(path.join(dir, `${book.publicationRevision}.json`), JSON.stringify(guide));
    assert.deepEqual((await app.inject(url)).json(), { guide });
    const singleSectionGuide = {
      version: 1,
      sections: {
        "OEBPS/ch1.xhtml": Array.from({ length: 5_001 }, (_, index) => ({
          blocks: [index], text: "这是单一章节中的一段正文。"
        }))
      }
    };
    fs.writeFileSync(path.join(dir, `${book.publicationRevision}.json`), JSON.stringify(singleSectionGuide));
    assert.deepEqual((await app.inject(url)).json(), { guide: singleSectionGuide });
    rows.get(book.id)!.isPublished = false;
    assert.deepEqual((await app.inject(url)).json(), { guide: singleSectionGuide });
    options.admin = undefined;
    assert.equal((await app.inject(url)).statusCode, 404);
  } finally {
    await app.close();
    await denied.app.close();
    fs.rmSync(dir, { recursive: true, force: true });
    fs.rmSync(denied.dir, { recursive: true, force: true });
  }
});

test("only admins can inspect readership and readers cannot forge identities or invalid activity", async () => {
  const options: { admin?: boolean } = {};
  const { app, dir } = await createHarness(options);
  try {
    assert.equal((await app.inject("/api/admin/books/1/activity")).statusCode, 403);
    const batch = { id: randomUUID(), seconds: 10, spans: [[.1, .3]] };
    const send = (payload: object) => app.inject({ method: "POST", url: "/api/books/1/activity", payload });
    for (const change of [{ accountId: 99 }, { seconds: 31 }, { seconds: -1 }, { spans: [[.6, .4]] }, { spans: [[0, 2]] }]) {
      assert.equal((await send({ ...batch, ...change })).statusCode, 400);
    }
    options.admin = false;
    assert.equal((await send(batch)).statusCode, 401);
    options.admin = true;
    assert.equal((await app.inject("/api/admin/books/invalid/activity")).statusCode, 400);
  } finally {
    await app.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
