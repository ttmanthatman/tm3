import { createHash } from "node:crypto";
import { z } from "zod";
import { THEME_STYLES_MAX_BYTES, THEME_STYLES_PATH, type ThemeStylesStatus } from "../../shared/themeStyles.js";
import { isSafeUpdateBranch } from "../updateBranches.js";
import { githubCommitsUrl, normalizeGitHubCommits, resolveUpdateCommit } from "../updateCommits.js";
import { parseGitHubRepo } from "../updateManifest.js";

const sha = z.string().regex(/^[0-9a-f]{40}$/i);
const savedStyles = z.object({ baseCommit: sha, commit: sha, css: z.string() });
export const themeStylesRequest = z.object({
  branch: z.string().refine(isSafeUpdateBranch).optional(),
  commit: sha.optional()
}).strict();

export class ThemeStylesError extends Error {
  constructor(message: string, public statusCode = 409) { super(message); }
}

export function assertThemeOnlyChanges(payload: unknown) {
  const result = z.object({
    status: z.enum(["ahead", "identical"]),
    files: z.array(z.object({ filename: z.string(), status: z.string() })).max(299)
  }).safeParse(payload);
  if (!result.success || result.data.files.some(file => file.filename !== THEME_STYLES_PATH || file.status !== "modified")) {
    throw new ThemeStylesError("目标提交包含应用代码或不兼容的变更，请使用完整更新");
  }
}

export function createThemeStylesService(deps: {
  baseCommit: string | null;
  baseCss: string;
  repoUrl: string;
  branch: () => string;
  readSetting: () => Promise<string | null>;
  writeSetting: (value: string | null) => Promise<void>;
  fetch: typeof fetch;
  warn: (message: string) => void;
}) {
  let busy = false;
  const revision = (css: string) => createHash("sha256").update(css).digest("hex");

  async function current() {
    const raw = await deps.readSetting();
    if (raw) {
      let value: unknown;
      try { value = JSON.parse(raw); }
      catch { deps.warn("已保存的主题热修补无法解析，使用随应用发布的样式"); }
      const saved = savedStyles.safeParse(value);
      if (!saved.success) deps.warn("已保存的主题热修补格式无效，使用随应用发布的样式");
      if (saved.success && saved.data.baseCommit === deps.baseCommit && Buffer.byteLength(saved.data.css) <= THEME_STYLES_MAX_BYTES) {
        return { ...saved.data, revision: revision(saved.data.css) };
      }
    }
    return { baseCommit: deps.baseCommit, commit: null, css: deps.baseCss, revision: revision(deps.baseCss) };
  }

  async function status(): Promise<ThemeStylesStatus> {
    const { css: _css, ...result } = await current();
    return result;
  }

  async function githubJson(url: string): Promise<unknown> {
    const response = await deps.fetch(url, {
      cache: "no-store", signal: AbortSignal.timeout(15_000),
      headers: { accept: "application/vnd.github+json", "user-agent": "team-chat-updater" }
    });
    if (!response.ok) throw new ThemeStylesError(`读取 GitHub 样式失败（HTTP ${response.status}），当前样式保持生效`, 502);
    return response.json();
  }

  async function update(input: z.infer<typeof themeStylesRequest> | null): Promise<ThemeStylesStatus> {
    if (busy) throw new ThemeStylesError("样式更新正在进行，请稍后重试");
    busy = true;
    try {
      if (input === null) {
        await deps.writeSetting(null);
        return await status();
      }
      if (!deps.baseCommit) throw new ThemeStylesError("当前部署缺少构建提交信息，请先执行一次完整更新");
      const repo = parseGitHubRepo(deps.repoUrl);
      if (!repo) throw new ThemeStylesError("只支持配置的 GitHub 仓库更新地址", 400);
      const branch = input.branch ?? deps.branch();
      if (!isSafeUpdateBranch(branch)) throw new ThemeStylesError("更新分支无效", 400);
      const commits = normalizeGitHubCommits(await githubJson(githubCommitsUrl(repo.owner, repo.repo, branch, 100)), 100);
      const target = input.commit ? resolveUpdateCommit(input.commit, commits) : commits[0];
      if (!target) throw new ThemeStylesError("所选提交不在该分支的最近记录中", 400);
      const apiRoot = `https://api.github.com/repos/${encodeURIComponent(repo.owner)}/${encodeURIComponent(repo.repo)}`;
      assertThemeOnlyChanges(await githubJson(`${apiRoot}/compare/${deps.baseCommit}...${target.sha}`));
      const file = z.object({ path: z.literal(THEME_STYLES_PATH), encoding: z.literal("base64"), content: z.string().max(THEME_STYLES_MAX_BYTES * 2) })
        .safeParse(await githubJson(`${apiRoot}/contents/${THEME_STYLES_PATH}?ref=${target.sha}`));
      if (!file.success) throw new ThemeStylesError("GitHub 主题样式文件无效或过大", 502);
      const css = Buffer.from(file.data.content, "base64").toString("utf8");
      if (!css.trim() || Buffer.byteLength(css) > THEME_STYLES_MAX_BYTES) throw new ThemeStylesError("主题样式内容为空或过大", 400);
      const value = JSON.stringify({ baseCommit: deps.baseCommit, commit: target.sha, css });
      if (Buffer.byteLength(value) > 63 * 1024) throw new ThemeStylesError("主题样式内容过大", 400);
      await deps.writeSetting(value);
      return await status();
    } finally { busy = false; }
  }

  return { current, status, update };
}
