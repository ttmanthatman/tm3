import assert from "node:assert/strict";
import test from "node:test";
import Fastify from "fastify";
import { createThemeStylesService } from "../services/themeStyles.js";
import { registerThemeStylesRoutes } from "./themeStyles.js";
import { THEME_STYLES_MAX_BYTES, THEME_STYLES_PATH } from "../../shared/themeStyles.js";

const base = "a".repeat(40);
const target = "b".repeat(40);
const css = ".app-shell { color: gold; }";

function fixture() {
  let saved: string | null = null;
  let compare: unknown = { status: "ahead", files: [{ filename: THEME_STYLES_PATH, status: "modified" }] };
  let content = css;
  let failWrite = false;
  let failFetch = false;
  const urls: string[] = [];
  const events: unknown[] = [];
  const deps = {
    baseCommit: base as string | null, baseCss: ".app-shell { color: green; }",
    repoUrl: "https://github.com/example/chat.git", branch: () => "main",
    readSetting: async () => saved,
    writeSetting: async (value: string | null) => { if (failWrite) throw new Error("storage failure"); saved = value; },
    fetch: (async (input) => {
      const url = String(input);
      urls.push(url);
      if (failFetch) return new Response("unavailable", { status: 503 });
      let payload: unknown;
      if (url.includes("/compare/")) payload = compare;
      else if (url.includes("/contents/")) payload = { encoding: "base64", path: THEME_STYLES_PATH, content: Buffer.from(content).toString("base64") };
      else payload = [{ sha: target, commit: { message: "Theme hotfix", committer: { date: "2026-12-08T00:00:00Z" } } }];
      return Response.json(payload);
    }) as typeof fetch,
    warn: () => undefined
  };
  const styles = createThemeStylesService(deps);
  const app = Fastify();
  registerThemeStylesRoutes(app, {
    styles,
    requireAdmin: async (request, reply) => {
      if (request.headers.authorization !== "admin") return reply.code(403).send({ success: false });
    },
    io: { emit: (event, payload) => { events.push({ event, payload }); } }
  });
  const post = (path = "update", payload: unknown = {}, auth = "admin") => app.inject({
    method: "POST", url: `/api/admin/theme-styles/${path}`,
    headers: { authorization: auth, "content-type": "application/json" }, payload: JSON.stringify(payload)
  });
  return {
    app, post, deps, styles, urls, events,
    get saved() { return saved; },
    set compare(value: unknown) { compare = value; },
    set content(value: string) { content = value; },
    set failWrite(value: boolean) { failWrite = value; },
    set failFetch(value: boolean) { failFetch = value; }
  };
}

test("theme hotfix endpoints enforce admin authority and reject malformed inputs before network access", async t => {
  const f = fixture(); t.after(() => f.app.close());
  for (const path of ["update", "reset"]) assert.equal((await f.post(path, {}, "member")).statusCode, 403);
  assert.equal((await f.app.inject("/api/admin/theme-styles")).statusCode, 403);
  for (const payload of [{ css }, { commit: "main" }, { branch: "../../evil" }, { commit: target, extra: true }, null]) {
    assert.equal((await f.post("update", payload)).statusCode, 400);
  }
  assert.equal(f.urls.length, 0);
  assert.equal(f.saved, null);
  assert.equal(f.events.length, 0);
});

test("published CSS is pinned, persisted, served without cache and reset with a broadcast", async t => {
  const f = fixture(); t.after(() => f.app.close());
  const response = await f.post("update", { branch: "codex/theme-fix", commit: target });
  assert.equal(response.statusCode, 200);
  assert.equal(response.json().commit, target);
  assert.equal(response.json().baseCommit, base);
  assert.ok(f.urls[0].includes("sha=codex%2Ftheme-fix"));
  assert.ok(f.urls[1].endsWith(`/compare/${base}...${target}`));
  assert.ok(f.urls[2].endsWith(`?ref=${target}`));
  const served = await f.app.inject("/api/theme-styles.css");
  assert.equal(served.body, css);
  assert.equal(served.headers["cache-control"], "no-store");
  assert.match(String(served.headers["content-type"]), /^text\/css/);
  assert.equal(served.headers["x-theme-revision"], response.json().revision);
  assert.deepEqual(f.events, [{ event: "theme-styles:updated", payload: response.json() }]);
  const reopened = createThemeStylesService(f.deps);
  assert.equal((await reopened.current()).css, css);
  const upgraded = createThemeStylesService({ ...f.deps, baseCommit: "c".repeat(40), baseCss: "new built-in" });
  assert.equal((await upgraded.current()).css, "new built-in");
  await f.post("reset");
  assert.equal((await f.styles.current()).css, f.deps.baseCss);
  assert.equal(f.saved, null);
  assert.equal(f.events.length, 2);
});

test("mixed changes, truncated comparisons, unavailable content and failed writes keep the prior patch", async t => {
  const f = fixture(); t.after(() => f.app.close());
  await f.post();
  const saved = f.saved;
  for (const compare of [
    { status: "ahead", files: [{ filename: "src/client/App.vue", status: "modified" }] },
    { status: "ahead", files: [{ filename: THEME_STYLES_PATH, status: "removed" }] },
    { status: "diverged", files: [] },
    { status: "ahead", files: Array.from({ length: 300 }, () => ({ filename: THEME_STYLES_PATH, status: "modified" })) }
  ]) {
    f.compare = compare;
    assert.equal((await f.post()).statusCode, 409);
  }
  f.compare = { status: "ahead", files: [] };
  f.content = " ";
  assert.equal((await f.post()).statusCode, 400);
  f.content = "a".repeat(THEME_STYLES_MAX_BYTES + 1);
  assert.equal((await f.post()).statusCode, 400);
  f.content = css;
  f.failFetch = true;
  assert.equal((await f.post()).statusCode, 502);
  f.failFetch = false;
  f.failWrite = true;
  assert.equal((await f.post()).statusCode, 500);
  assert.equal(f.saved, saved);
  assert.equal(f.events.length, 1);
});

test("concurrent operations are rejected and a missing build baseline cannot publish", async () => {
  const f = fixture();
  let release!: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  const styles = createThemeStylesService({ ...f.deps, fetch: async (...args) => { await held; return f.deps.fetch(...args); } });
  const update = styles.update({});
  await assert.rejects(styles.update(null), /正在进行/);
  release();
  await update;
  const unknown = createThemeStylesService({ ...f.deps, baseCommit: null });
  await assert.rejects(unknown.update({}), /构建提交信息/);
});
