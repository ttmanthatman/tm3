import type { FastifyInstance, preHandlerHookHandler } from "fastify";
import { THEME_STYLES_EVENT, THEME_STYLES_URL } from "../../shared/themeStyles.js";
import { themeStylesRequest, type createThemeStylesService } from "../services/themeStyles.js";

export function registerThemeStylesRoutes(app: FastifyInstance, deps: {
  requireAdmin: preHandlerHookHandler;
  styles: ReturnType<typeof createThemeStylesService>;
  io: { emit(event: string, payload: unknown): unknown };
}) {
  app.get(THEME_STYLES_URL, async (_request, reply) => {
    const { css, revision } = await deps.styles.current();
    return reply.header("Cache-Control", "no-store")
      .header("X-Theme-Revision", revision).type("text/css; charset=utf-8").send(css);
  });
  app.get("/api/admin/theme-styles", { preHandler: deps.requireAdmin }, async () => deps.styles.status());
  app.post("/api/admin/theme-styles/update", { preHandler: deps.requireAdmin }, async (request, reply) => {
    const input = themeStylesRequest.safeParse(request.body);
    if (!input.success) return reply.code(400).send({ success: false, message: "样式更新参数无效" });
    const status = await deps.styles.update(input.data);
    deps.io.emit(THEME_STYLES_EVENT, status);
    return status;
  });
  app.post("/api/admin/theme-styles/reset", { preHandler: deps.requireAdmin }, async () => {
    const status = await deps.styles.update(null);
    deps.io.emit(THEME_STYLES_EVENT, status);
    return status;
  });
}
