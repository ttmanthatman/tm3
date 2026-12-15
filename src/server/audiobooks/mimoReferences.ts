import { createHash } from "node:crypto";
import { constants, promises as fs } from "node:fs";
import type { FileHandle } from "node:fs/promises";
import path from "node:path";
import { MIMO_CLONE_VOICES, type MimoCloneVoice } from "../../shared/ttsVoices.js";
import { STORAGE_ROOT } from "../storageDirs.js";

const directory = path.join(STORAGE_ROOT, "mimo-voice-references");

export async function loadMimoReference(voice: MimoCloneVoice): Promise<Buffer | null> {
  let file: FileHandle;
  try {
    file = await fs.open(path.join(directory, `${voice.id}.wav`), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  } catch (cause) {
    const code = (cause as NodeJS.ErrnoException).code;
    if (code === "ENOENT" || code === "ELOOP" || code === "EACCES") return null;
    throw cause;
  }

  try {
    const stat = await file.stat();
    if (!stat.isFile() || stat.size !== voice.referenceBytes) return null;
    const bytes = Buffer.alloc(voice.referenceBytes);
    let offset = 0;
    while (offset < bytes.length) {
      const { bytesRead } = await file.read(bytes, offset, bytes.length - offset, offset);
      if (!bytesRead) return null;
      offset += bytesRead;
    }
    return createHash("sha256").update(bytes).digest("hex") === voice.referenceDigest ? bytes : null;
  } finally {
    await file.close();
  }
}

export async function configuredMimoCloneVoices() {
  const available = await Promise.all(MIMO_CLONE_VOICES.map(async voice => {
    return await loadMimoReference(voice) ? voice.id : null;
  }));
  return available.filter(id => id !== null);
}
