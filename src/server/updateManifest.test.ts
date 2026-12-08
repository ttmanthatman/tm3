import assert from "node:assert/strict";
import test from "node:test";
import { githubPackageManifestUrl, parseGitHubRepo } from "./updateManifest.js";

test("GitHub manifest URL preserves a slash in the branch ref", () => {
  assert.equal(
    githubPackageManifestUrl("ttmanthatman", "tm3", "codex/parallax-background-test"),
    "https://api.github.com/repos/ttmanthatman/tm3/contents/package.json?ref=codex%2Fparallax-background-test"
  );
});

test("GitHub repository parsing preserves configured HTTPS and SSH addresses and rejects lookalike hosts", () => {
  for (const url of ["https://github.com/owner/repo.git", "git@github.com:owner/repo.git", "ssh://git@github.com/owner/repo.git", "http://github.com/owner/repo.git"]) {
    assert.deepEqual(parseGitHubRepo(url), { owner: "owner", repo: "repo" });
  }
  for (const url of ["https://evilgithub.com/owner/repo", "file:///owner/repo", "broken"]) assert.equal(parseGitHubRepo(url), null);
});
