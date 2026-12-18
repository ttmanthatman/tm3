import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import type { FastifyReply, FastifyRequest } from "fastify";
import { IMAGE_EXTENSIONS, compressImageFile, hasPngAnimation, validateStoredImage } from "../imageProcessing.js";
import { AVATAR_DIR, safeUnlink } from "../storageDirs.js";

export async function saveAvatarUpload(request: FastifyRequest, reply: FastifyReply) {
  const file = await request.file();
  if (!file) {
    reply.code(400).send({ success: false, message: "缺少头像图片" });
    return;
  }

  const extension = path.extname(file.filename).toLowerCase();
  const isPng = extension === ".png" || extension === ".apng";
  const isGif = extension === ".gif";
  const isImage = file.mimetype.startsWith("image/") || (extension === ".apng" && file.mimetype === "application/octet-stream");
  if ((!IMAGE_EXTENSIONS.has(extension) && extension !== ".apng") || !isImage) {
    reply.code(400).send({ success: false, message: "只支持图片头像" });
    return;
  }

  const id = crypto.randomUUID();
  const fileName = `${id}${extension}`;
  const filePath = path.join(AVATAR_DIR, fileName);
  let keepOriginal = false;
  try {
    await pipeline(file.file, fs.createWriteStream(filePath));
    const valid = await validateStoredImage(filePath, isPng ? "png" : isGif ? "gif" : undefined);
    const isApng = valid && isPng && await hasPngAnimation(filePath);
    if (!valid || (extension === ".apng" && !isApng)) {
      reply.code(400).send({ success: false, message: "头像内容无效或尺寸过大" });
      return;
    }

    if (isApng && extension === ".png") {
      const apngName = `${id}.apng`;
      await fs.promises.rename(filePath, path.join(AVATAR_DIR, apngName));
      return apngName;
    }
    // Store GIF and APNG intact so playback retains the original frames and timing.
    if (!isGif && !isApng) {
      const compressed = await compressImageFile(filePath, AVATAR_DIR, { maxDimension: 256 });
      if (compressed) return compressed.fileName;
    }
    keepOriginal = true;
    return fileName;
  } finally {
    if (!keepOriginal) safeUnlink("avatar", fileName);
  }
}
