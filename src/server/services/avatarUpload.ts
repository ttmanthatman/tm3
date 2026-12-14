import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import type { FastifyReply, FastifyRequest } from "fastify";
import { IMAGE_EXTENSIONS, compressImageFile, validateStoredImage } from "../imageProcessing.js";
import { AVATAR_DIR, safeUnlink } from "../storageDirs.js";

const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

export async function hasPngAnimation(filePath: string) {
  const file = await fs.promises.open(filePath, "r");
  const chunk = Buffer.alloc(8);
  try {
    const { size } = await file.stat();
    if ((await file.read(chunk, 0, 8, 0)).bytesRead !== 8 || !chunk.equals(PNG_SIGNATURE)) return false;

    // APNG's animation control chunk must occur before the first image data chunk.
    for (let offset = 8; offset + 12 <= size;) {
      if ((await file.read(chunk, 0, 8, offset)).bytesRead !== 8) return false;
      const length = chunk.readUInt32BE(0);
      const type = chunk.toString("latin1", 4, 8);
      const dataOffset = offset + 8;
      offset = dataOffset + length + 4; // Include the CRC.
      if (offset > size || type === "IDAT" || type === "IEND") return false;
      if (type === "acTL") {
        return length === 8 && (await file.read(chunk, 0, 8, dataOffset)).bytesRead === 8 && chunk.readUInt32BE(0) > 0;
      }
    }
    return false;
  } finally {
    await file.close();
  }
}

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
