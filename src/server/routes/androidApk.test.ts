import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import multipart from "@fastify/multipart";
import Fastify from "fastify";
import { TextReader, Uint8ArrayWriter, ZipWriter } from "@zip.js/zip.js";
import { ANDROID_APK_DOWNLOAD_URL, ANDROID_APK_MIME, ANDROID_APK_STATUS_URL, ANDROID_APK_UPLOAD_URL } from "../../shared/androidApk.js";
import { registerAndroidApkRoutes } from "./androidApk.js";

async function archive(name: string, value: string) {
  const zip = new ZipWriter(new Uint8ArrayWriter(), { useWebWorkers: false });
  await zip.add(name, new TextReader(value));
  return Buffer.from(await zip.close());
}

test("the Android package is private, requires an administrator to replace, and survives rejected uploads", async t => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "tm3-android-apk-"));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  const app = Fastify();
  t.after(() => app.close());
  await app.register(multipart);
  registerAndroidApkRoutes(app, {
    requireAuth: async (request, reply) => {
      if (!request.headers.authorization) return reply.code(401).send();
    },
    requireAdmin: async (request, reply) => {
      if (request.headers.authorization !== "Bearer admin") return reply.code(403).send();
    }
  }, directory);
  const member = { authorization: "Bearer member" };
  const download = () => app.inject({ url: ANDROID_APK_DOWNLOAD_URL, headers: member });
  const status = () => app.inject({ url: ANDROID_APK_STATUS_URL, headers: member });
  const upload = (bytes: Buffer, filename = "sample.apk", authorization = "Bearer admin") => {
    const boundary = "tm3-android-package";
    return app.inject({
      method: "POST",
      url: ANDROID_APK_UPLOAD_URL,
      headers: { authorization, "content-type": `multipart/form-data; boundary=${boundary}` },
      payload: Buffer.concat([
        Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: ${ANDROID_APK_MIME}\r\n\r\n`),
        bytes,
        Buffer.from(`\r\n--${boundary}--\r\n`)
      ])
    });
  };
  const initial = await archive("AndroidManifest.xml", "initial");
  assert.equal((await app.inject(ANDROID_APK_STATUS_URL)).statusCode, 401);
  assert.equal((await app.inject(ANDROID_APK_DOWNLOAD_URL)).statusCode, 401);
  assert.deepEqual((await status()).json(), { available: false });
  assert.equal((await download()).statusCode, 404);
  assert.equal((await upload(initial, "sample.apk", member.authorization)).statusCode, 403);
  assert.equal((await upload(initial, "sample.zip")).statusCode, 400);
  assert.equal((await upload(initial)).statusCode, 200);
  assert.deepEqual((await status()).json(), { available: true, size: initial.length });

  assert.equal((await upload(Buffer.from("not a ZIP archive"))).statusCode, 400);
  assert.equal((await upload(await archive("unrelated.xml", "not a package"))).statusCode, 400);
  assert.equal((await upload(await archive("AndroidManifest.xml", ""))).statusCode, 400);
  const previous = await download();
  assert.equal(previous.statusCode, 200);
  assert.equal(previous.headers["content-type"], ANDROID_APK_MIME);
  assert.equal(previous.headers["content-disposition"], 'attachment; filename="changliao.apk"');
  assert.equal(previous.headers["cache-control"], "private, no-store");
  assert.deepEqual(previous.rawPayload, initial);

  const replacement = await archive("AndroidManifest.xml", "replacement");
  assert.equal((await upload(replacement)).statusCode, 200);
  assert.deepEqual((await download()).rawPayload, replacement);
  assert.deepEqual(await fs.readdir(directory), ["changliao.apk"]);
});
