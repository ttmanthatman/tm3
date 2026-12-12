import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createWriteStream } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import { promisify } from "node:util";
import type { MultipartFile } from "@fastify/multipart";

const run = promisify(execFile);
export type VideoWallFormat = "mp4" | "webm";

export class VideoWallUploadError extends Error {
  constructor(message: string, readonly status: 400 | 413) {
    super(message);
  }
}

export async function prepareVideoWallUpload(root: string, part: MultipartFile): Promise<{ storageId: string; directory: string; format: VideoWallFormat }> {
  const storageId = randomUUID();
  const directory = path.join(root, storageId);
  await fs.mkdir(directory, { recursive: true });
  const input = path.join(directory, "upload");
  try {
    await pipeline(part.file, createWriteStream(input, { flags: "wx" }));
    if (part.file.truncated) throw new VideoWallUploadError("视频文件不能超过 1 GB", 413);

    const header = Buffer.alloc(16);
    const file = await fs.open(input, "r");
    try { await file.read(header, 0, header.length, 0); } finally { await file.close(); }
    const signature = header.subarray(4, 8).toString("ascii");
    const format = signature === "ftyp" && header.subarray(8, 12).toString("ascii") !== "qt  " ? "mp4"
      : header.readUInt32BE(0) === 0x1a45dfa3 ? "webm" : null;
    if (!format || path.extname(part.filename).toLowerCase() !== `.${format}`) {
      throw new VideoWallUploadError("请选择有效的 MP4 或 WebM 视频", 400);
    }

    try {
      await run("ffmpeg", [
        "-nostdin", "-v", "error", "-xerror", "-protocol_whitelist", "file,pipe",
        "-threads", "1", "-max_pixels", "16777216", "-f", format === "mp4" ? "mov" : "matroska",
        "-i", input, "-map", "0:V:0", "-frames:v", "1", "-filter_threads", "1",
        "-vf", "scale=576:324:force_original_aspect_ratio=decrease", "-update", "1",
        path.join(directory, "poster.jpg")
      ], { timeout: 20_000, maxBuffer: 128_000, killSignal: "SIGKILL" });
      if (!(await fs.stat(path.join(directory, "poster.jpg"))).size) throw new Error("Empty video poster");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT" && (error as NodeJS.ErrnoException).syscall?.startsWith("spawn")) throw error;
      throw new VideoWallUploadError("无法读取视频，请换一个 MP4 或 WebM 文件", 400);
    }

    await fs.rename(input, path.join(directory, `video.${format}`));
    return { storageId, directory, format };
  } catch (error) {
    await fs.rm(directory, { recursive: true, force: true });
    throw error;
  }
}
