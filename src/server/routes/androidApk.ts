import { randomUUID } from "node:crypto";
import { createWriteStream, openAsBlob, promises as fs } from "node:fs";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import { BlobReader, ZipReader } from "@zip.js/zip.js";
import type { FastifyInstance, preHandlerHookHandler } from "fastify";
import {
  ANDROID_APK_DOWNLOAD_URL, ANDROID_APK_FILE_NAME, ANDROID_APK_MAX_BYTES, ANDROID_APK_MAX_MIB,
  ANDROID_APK_MIME, ANDROID_APK_STATUS_URL, ANDROID_APK_UPLOAD_URL, type AndroidApkStatus
} from "../../shared/androidApk.js";
import { STORAGE_ROOT } from "../storageDirs.js";

interface AndroidApkDependencies {
  requireAuth: preHandlerHookHandler;
  requireAdmin: preHandlerHookHandler;
}

function isMissing(error: unknown) {
  return (error as NodeJS.ErrnoException).code === "ENOENT";
}

async function hasApkManifest(file: string) {
  const zip = new ZipReader(new BlobReader(await openAsBlob(file)), { useWebWorkers: false });
  try {
    for await (const entry of zip.getEntriesGenerator()) {
      if (entry.filename === "AndroidManifest.xml" && !entry.directory && !entry.encrypted && entry.uncompressedSize > 0) {
        return true;
      }
    }
    return false;
  } catch {
    return false; // The uploaded bytes do not describe a readable APK archive.
  } finally {
    await zip.close();
  }
}

export function registerAndroidApkRoutes(
  app: FastifyInstance,
  deps: AndroidApkDependencies,
  directory = path.join(STORAGE_ROOT, "android-downloads")
) {
  const installed = path.join(directory, ANDROID_APK_FILE_NAME);

  app.get(ANDROID_APK_STATUS_URL, { preHandler: deps.requireAuth }, async (_request, reply): Promise<AndroidApkStatus> => {
    reply.header("Cache-Control", "private, no-store");
    try {
      const info = await fs.stat(installed);
      return info.isFile() ? { available: true, size: info.size } : { available: false };
    } catch (error) {
      if (!isMissing(error)) throw error;
      return { available: false };
    }
  });

  app.get(ANDROID_APK_DOWNLOAD_URL, { preHandler: deps.requireAuth }, async (_request, reply) => {
    reply.header("Cache-Control", "private, no-store").header("Referrer-Policy", "no-referrer");
    const file = await fs.open(installed, "r").catch(error => {
      if (!isMissing(error)) throw error;
      return null;
    });
    if (!file) return reply.code(404).send({ message: "管理员尚未上传安卓安装包" });
    try {
      const { size } = await file.stat();
      return reply.type(ANDROID_APK_MIME)
        .header("Content-Disposition", `attachment; filename="${ANDROID_APK_FILE_NAME}"`)
        .header("Content-Length", size)
        .send(file.createReadStream());
    } catch (error) {
      await file.close();
      throw error;
    }
  });

  app.post(ANDROID_APK_UPLOAD_URL, { preHandler: deps.requireAdmin }, async (request, reply) => {
    if (!request.isMultipart()) return reply.code(400).send({ message: "请选择 APK 文件" });
    await fs.mkdir(directory, { recursive: true, mode: 0o700 });
    const staged = path.join(directory, `.${randomUUID()}.part`);
    const limits = { fileSize: ANDROID_APK_MAX_BYTES + 1, files: 1, fields: 0 };
    let apkReceived = false;
    try {
      for await (const part of request.parts({ limits })) {
        if (part.type !== "file" || part.fieldname !== "file" || !/\.apk$/i.test(part.filename)) {
          if (part.type === "file") part.file.resume();
          return reply.code(400).send({ message: "请选择 APK 文件" });
        }
        await pipeline(part.file, createWriteStream(staged, { flags: "wx", mode: 0o600 }));
        if (part.file.truncated) {
          return reply.code(413).send({ message: `安装包不能超过 ${ANDROID_APK_MAX_MIB} MiB` });
        }
        apkReceived = true;
      }
      if (!apkReceived || !(await hasApkManifest(staged))) {
        return reply.code(400).send({ message: "文件不是有效的 APK 安装包" });
      }
      const { size } = await fs.stat(staged);
      await fs.rename(staged, installed);
      return { available: true, size } satisfies AndroidApkStatus;
    } catch (error) {
      if (error instanceof app.multipartErrors.RequestFileTooLargeError) {
        return reply.code(413).send({ message: `安装包不能超过 ${ANDROID_APK_MAX_MIB} MiB` });
      }
      throw error;
    } finally {
      await fs.rm(staged, { force: true });
    }
  });
}
