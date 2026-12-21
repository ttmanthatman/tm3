import assert from "node:assert/strict";
import test from "node:test";
import { clientVersionUpdate } from "./useClientVersion.js";

const localCommit = "a".repeat(40);
const remoteCommit = "b".repeat(40);
const client = { version: "2.19.6", commit: localCommit };

test("compares the running client commit with the server commit even at the same version", () => {
  const update = clientVersionUpdate(client, { version: client.version, commit: remoteCommit });
  assert.match(update?.message || "", /bbbbbbb.*aaaaaaa/);
  assert.equal(clientVersionUpdate(client, { ...client, commit: localCommit.toUpperCase() }), null);
  assert.ok(clientVersionUpdate(client, { version: "2.19.5", commit: remoteCommit }));
});

test("a known newer release still prompts when either commit is missing", () => {
  assert.ok(clientVersionUpdate(client, { version: "2.20.0", commit: null }));
  assert.ok(clientVersionUpdate({ version: client.version }, { version: "2.20.0", commit: remoteCommit }));
  assert.equal(clientVersionUpdate(client, { version: client.version, commit: null }), null);
  assert.equal(clientVersionUpdate(client, { version: client.version, commit: "invalid" }), null);
  assert.equal(clientVersionUpdate({ version: client.version }, { version: client.version, commit: remoteCommit }), null);
});
