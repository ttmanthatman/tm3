import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { orientedImageDimensions, type ImageDimensions } from "../shared/imageDimensions.js";
import { convertImageWithDecoder } from "./services/storyImages.js";

export const IMAGE_WEBP_QUALITY = 82;
export const IMAGE_WEBP_EFFORT = 5;
export const IMAGE_EXTENSIONS = new Set([".jpg", ".jpeg", ".png", ".gif", ".webp", ".heic", ".heif", ".tif", ".tiff"]);

// Wired to the Fastify logger by the app entry point; kept injectable so this
// module stays free of app-instance state.
export const imageProcessingLog: { warn: (data: Record<string, unknown>, message: string) => void } = {
  warn: () => {}
};

export function isImageFileName(name?: string | null) {
  return IMAGE_EXTENSIONS.has(path.extname(name || "").toLowerCase());
}

export function wantsOriginalImage(fields: Record<string, { value?: string }>) {
  const value = String(fields.originalImage?.value || fields.original?.value || "").toLowerCase();
  return value === "1" || value === "true" || value === "yes";
}

export function compressedImageFileName(shortName = false) {
  return `${shortName ? crypto.randomBytes(5).toString("hex") : crypto.randomUUID()}.webp`;
}

export function shortStorageFileName(ext: string) {
  const tokenLength = Math.max(4, 16 - ext.length);
  return `${crypto.randomBytes(Math.ceil(tokenLength / 2)).toString("hex").slice(0, tokenLength)}${ext}`;
}

export function displayWebpFileName(name: string) {
  const base = path.basename(name, path.extname(name)).trim() || "image";
  return `${base}.webp`;
}

export async function compressImageFile(inputPath: string, outputDir: string, options: { shortName?: boolean; maxDimension?: number } = {}) {
  const originalStat = fs.statSync(inputPath);
  const outputName = compressedImageFileName(options.shortName);
  const outputPath = path.join(outputDir, outputName);
  try {
    let pipeline = sharp(inputPath, { animated: true, failOn: "error", limitInputPixels: 40_000_000 }).rotate();
    if (options.maxDimension) {
      pipeline = pipeline.resize({ width: options.maxDimension, height: options.maxDimension, fit: "inside", withoutEnlargement: true });
    }
    await pipeline
      .webp({ quality: IMAGE_WEBP_QUALITY, effort: IMAGE_WEBP_EFFORT, smartSubsample: true })
      .toFile(outputPath);
    const outputStat = fs.statSync(outputPath);
    if (outputStat.size >= originalStat.size) {
      fs.unlinkSync(outputPath);
      return null;
    }
    return {
      fileName: outputName,
      filePath: outputPath,
      size: outputStat.size,
      originalSize: originalStat.size,
      savedBytes: originalStat.size - outputStat.size
    };
  } catch (error) {
    if (fs.existsSync(outputPath)) fs.unlinkSync(outputPath);
    imageProcessingLog.warn({ error, inputPath }, "image compression failed");
    return null;
  }
}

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

export async function validateStoredImage(filePath: string, expectedFormat?: "gif" | "png") {
  try {
    const metadata = await sharp(filePath, { failOn: "error", limitInputPixels: 40_000_000 }).metadata();
    return !!metadata.format && (!expectedFormat || expectedFormat === metadata.format)
      && !!metadata.width && !!metadata.height && metadata.width <= 20_000 && metadata.height <= 20_000;
  } catch {
    return false;
  }
}

// The bundled sharp reads HEIC metadata but cannot decode HEVC pixels, so
// validateStoredImage passes while every render outside Safari breaks. Run the
// bytes through the isolated decoder and store a same-resolution webp instead;
// runs even for 保留原图 uploads for exactly that reason.
export async function convertHeicImageFile(inputPath: string, outputDir: string) {
  const outputName = compressedImageFileName();
  const outputPath = path.join(outputDir, outputName);
  await convertImageWithDecoder(inputPath, outputPath, { quality: IMAGE_WEBP_QUALITY });
  try {
    const outputStat = fs.statSync(outputPath);
    if (outputStat.size > 32 * 1024 * 1024) throw new Error("Converted image too large");
    const metadata = await sharp(outputPath).metadata();
    if (!metadata.width || !metadata.height) throw new Error("Image has no dimensions");
    return { fileName: outputName, filePath: outputPath, size: outputStat.size };
  } catch (error) {
    if (fs.existsSync(outputPath)) fs.unlinkSync(outputPath);
    throw error;
  }
}

export const IMAGE_THUMB_MAX_DIMENSION = 480;

// Chat bubbles render at ~260px but used to transfer the full-size image;
// keep a small webp variant next to the stored file for bubble rendering and
// preload warming. Served through /api/files/:id?thumb=1 with a server-side
// fallback to the original when no thumbnail exists (older uploads).
export async function writeImageThumbnail(storedPath: string) {
  const thumbPath = `${storedPath}.thumb.webp`;
  if (fs.existsSync(thumbPath)) return;
  try {
    const source = sharp(storedPath, { animated: true, failOn: "error", limitInputPixels: 40_000_000 });
    const metadata = await source.metadata();
    if (!metadata.width || !metadata.height || Math.max(metadata.width, metadata.height) <= IMAGE_THUMB_MAX_DIMENSION) return;
    // Sharp does not expose APNG frames to the thumbnail encoder.
    if (metadata.format === "png" && await hasPngAnimation(storedPath)) return;
    await sharp(storedPath, { animated: true, failOn: "error", limitInputPixels: 40_000_000 })
      .rotate()
      .resize({ width: IMAGE_THUMB_MAX_DIMENSION, height: IMAGE_THUMB_MAX_DIMENSION, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 78, effort: IMAGE_WEBP_EFFORT, smartSubsample: true })
      .toFile(thumbPath);
  } catch (error) {
    if (fs.existsSync(thumbPath)) fs.unlinkSync(thumbPath);
    imageProcessingLog.warn({ error, storedPath }, "image thumbnail failed");
  }
}

export async function storedImageDimensions(filePath: string): Promise<ImageDimensions | undefined> {
  try {
    const metadata = await sharp(filePath, { failOn: "error", limitInputPixels: 40_000_000 }).metadata();
    if (!metadata.width || !metadata.height || metadata.width > 20_000 || metadata.height > 20_000) return undefined;
    return orientedImageDimensions(metadata.width, metadata.height, metadata.orientation);
  } catch {
    return undefined;
  }
}
