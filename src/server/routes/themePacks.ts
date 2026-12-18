import fs from "node:fs";
import path from "node:path";
import type { FastifyInstance, preHandlerHookHandler } from "fastify";
import { MAX_THEME_BYTES, themeImageName } from "../../shared/themePack.js";
import { installTheme, InvalidTheme, packHash, themeDirectory } from "../services/themePacks.js";

export function registerThemePackRoutes(app: FastifyInstance, requireAdmin: preHandlerHookHandler, directory = themeDirectory) {
  app.post("/api/admin/theme-packs", { preHandler: requireAdmin }, async (request, reply) => {
    if (!request.isMultipart()) return reply.code(400).send({ message: "请上传 ZIP 主题包" });
    const file = await request.file({ limits: { fileSize: MAX_THEME_BYTES, files: 1, fields: 0 } });
    if (!file) return reply.code(400).send({ message: "请选择主题包" });
    try {
      const bytes = await file.toBuffer();
      if (file.file.truncated) return reply.code(413).send({ message: "主题包不能超过 16 MB" });
      return { theme: await installTheme(bytes, directory) };
    } catch (error) {
      if (error instanceof InvalidTheme) return reply.code(400).send({ message: error.message });
      throw error;
    }
  });

  // Appearance is public. Serve only normalized images, never the upload itself.
  app.get<{ Params: { pack: string; name: string } }>("/api/theme-assets/:pack/:name", async (request, reply) => {
    const { pack, name } = request.params;
    if (!packHash.test(pack) || !themeImageName.test(name)) return reply.code(404).send();
    const image = await fs.promises.open(path.join(directory, pack, name), "r").catch(error => {
      if (error.code === "ENOENT") return undefined;
      throw error;
    });
    if (!image) return reply.code(404).send();
    return reply.header("X-Content-Type-Options", "nosniff")
      .header("Cache-Control", "public, max-age=31536000, immutable")
      .type(name.endsWith(".png") ? "image/png" : name.endsWith(".webp") ? "image/webp" : "image/jpeg")
      .send(image.createReadStream());
  });
}
