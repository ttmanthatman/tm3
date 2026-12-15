import assert from "node:assert/strict";
import test from "node:test";
import { TTS_VOICES } from "../shared/ttsVoices.js";
import { CONTENT_SECURITY_POLICY } from "./securityHeaders.js";

test("HTTPS article images remain allowed while active content stays same-origin", () => {
  assert.match(CONTENT_SECURITY_POLICY, /img-src 'self' https: data: blob:/);
  assert.match(CONTENT_SECURITY_POLICY, /script-src 'self'/);
  assert.doesNotMatch(CONTENT_SECURITY_POLICY, /script-src[^;]*https:/);
});

test("TTS samples match specific media directories without permitting arbitrary HTTPS audio", () => {
  const media = CONTENT_SECURITY_POLICY.split("; ").find(directive => directive.startsWith("media-src "))!;
  const allowed = media.split(" ").filter(source => source.startsWith("https://"));
  assert.equal(allowed.length, 3);
  assert.doesNotMatch(media, /(?:^| )https:(?: |$)/);
  for (const voice of Object.values(TTS_VOICES).flat()) {
    if (voice.previewUrl) assert.ok(allowed.some(source => voice.previewUrl!.startsWith(source)), voice.id);
  }
});
