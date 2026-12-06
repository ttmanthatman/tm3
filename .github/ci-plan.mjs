import { execFileSync, spawnSync } from "node:child_process";
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export function plan(files, manual = false) {
  const touches = pattern => files.some(file => pattern.test(file));
  const harness = touches(/^(?:\.github\/(?:workflows\/|ci-plan\.mjs)|playwright\.config\.|scripts\/run-e2e|e2e\/(?:fixtures\/|helpers\/|prepare\.ts|seed-data\.ts))/);
  const release = files.includes("src/shared/release.ts");
  const dependencies = touches(/^(?:package(?:-lock)?\.json|vite\.config\.ts|tsconfig(?:\.server)?\.json)$/);
  const verification = touches(/^src\/scripts\/(?:run-tests|test-file-groups|verify-changed)\./);
  const migration = manual || touches(/^(?:prisma\/|scripts\/verify-prisma-migrations\.sh)/);
  const messagePersistence = touches(/^src\/server\/(?:services\/messageSendIdempotency|messageRecall)/);
  const core = messagePersistence || touches(/^src\/(?:server\/(?:index\.ts|routes\/(?:auth|adminAccounts)|filePolicy|fileResponses|channel(?:Socket)?Membership|services\/accountDeletion|sermon\/permissions)|shared\/types\.ts)|^public\/sw\.js$/);
  const broad = manual || release || harness;
  const full = broad || core || dependencies || migration || verification;
  const perf = manual || touches(/^e2e\/tests\/perf-baseline\.spec\.ts$|^src\/client\/(?:main\.ts|features\/(?:timeline\/|idlePreload\.ts)|messageVirtual)/);
  const readingLayout = touches(/^src\/client\/features\/workspaces\/useReadingWorkspaceLayout/);
  const bibleReading = touches(/^src\/(?:client\/(?:components\/Bible|features\/bible\/)|server\/(?:bible\/|routes\/bible)|shared\/bible)/);
  const books = readingLayout || touches(/^(?:src\/(?:client|server)\/(?:books\/|features\/books\/|components\/Book|routes\/book)|e2e\/tests\/book)/);
  const stories = broad || touches(/stories\.spec\.ts$|^src\/(?:client\/features\/stories|server\/routes\/stories)/);

  const specs = new Set(files.filter(file => /^e2e\/tests\/[\w-]+\.spec\.ts$/.test(file)));
  specs.delete("e2e/tests/perf-baseline.spec.ts");
  specs.delete("e2e/tests/stories.spec.ts");
  const add = (...names) => names.forEach(name => specs.add("e2e/tests/" + name + ".spec.ts"));
  if (dependencies || core || migration) add("smoke");
  if (files.includes("public/sw.js")) add("media-range-cache");
  if (books) add("books", "book-scroll-stability", "book-locator");
  if (touches(/^src\/client\/(?:features\/effects|animationPolicy|styles\/(?:messages|chat-pane|keyframes)\.css)/)) add("chat-weather");
  if (touches(/^src\/client\/(?:App\.vue|viewport|main\.ts|styles\/(?:shell|composer|responsive|tokens\.css)|features\/(?:composer|reception|workspaces))|^src\/server\/(?:routes\/reception|receptionGuestIdentity|receptionInvites)/)) add("pwa-viewport", "reception");
  if (messagePersistence || touches(/^src\/client\/(?:store\.ts|features\/(?:channels|messages)|messageWindow)|^public\/sw\.js$/)) add("smoke", "weak-network");
  if (bibleReading || readingLayout) add("smoke", "bible-split");
  if (touches(/^src\/client\/features\/(?:auth\/|admin\/(?:AdminAccountsPage|AdminDirectory|AdminPanel|useAdminAccounts))/)) add("smoke");
  if (touches(/^src\/server\/(?:filePolicy|upload|routes\/auth)/)) add("file-drop-upload", "reception");
  return { full, migration, broad, perf, books: broad || books, stories, specs: [...specs].sort() };
}

if (process.env.GITHUB_OUTPUT && process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trimEnd();
  const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, "utf8"));
  const base = event.pull_request?.base.sha ?? event.before;
  const comparable = base && /^[0-9a-f]{40}$/.test(base) && spawnSync("git", ["cat-file", "-e", base + "^{commit}"]).status === 0;
  const files = comparable ? git("diff", "--no-renames", "--name-only", "-z", base, "HEAD").split("\0").filter(Boolean) : [];
  const result = plan(files, process.env.GITHUB_EVENT_NAME === "workflow_dispatch" || !comparable);
  result.specs = result.specs.filter(file => existsSync(file));
  const browser = result.broad || result.books || result.perf || result.stories || result.specs.length > 0;
  const outputs = { ...result, specs: result.specs.join(" "), base: comparable ? base : "", browser, empty: comparable && !files.length };
  for (const [key, value] of Object.entries(outputs)) appendFileSync(process.env.GITHUB_OUTPUT, key + "=" + value + "\n");
  console.log({ changed: files.length, ...outputs });
}
