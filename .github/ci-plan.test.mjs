import assert from "node:assert/strict";
import test from "node:test";
import { plan } from "./ci-plan.mjs";

test("ordinary changes skip the database, full browser suite and performance sampling", () => {
  for (const file of ["README.md", "src/client/styles/messages.css", "src/client/features/books/BookShelfItem.vue"]) {
    const checks = plan([file]);
    assert.equal(checks.full || checks.migration || checks.broad || checks.perf, false, file);
  }
  assert.deepEqual(plan(["src/client/styles/messages.css"]).specs, ["e2e/tests/chat-weather.spec.ts"]);
  assert.equal(plan(["src/client/features/books/BookShelfItem.vue"]).books, true);
  assert.deepEqual(plan(["src/client/styles/composer.css"]).specs, ["e2e/tests/pwa-viewport.spec.ts", "e2e/tests/reception.spec.ts"]);
});

test("expensive jobs are selected independently, and manual verification enables them all", () => {
  assert.equal(plan(["prisma/schema.prisma"]).migration, true);
  assert.equal(plan(["src/server/channelSocketMembership.ts"]).full, true);
  assert.equal(plan(["src/client/features/idlePreload.ts"]).perf, true);
  assert.equal(plan(["src/shared/release.ts"]).broad, true);
  for (const key of ["full", "migration", "broad", "perf", "books", "stories"]) {
    assert.equal(plan([], true)[key], true, key);
  }
});

test("specialized browser suites are selected only once", () => {
  const result = plan(["e2e/tests/perf-baseline.spec.ts", "e2e/tests/stories.spec.ts", "e2e/tests/reception.spec.ts"]);
  assert.equal(result.perf && result.stories, true);
  assert.deepEqual(result.specs, ["e2e/tests/reception.spec.ts"]);
});
