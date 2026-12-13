import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import test, { type TestContext } from "node:test";
import { fetchYouTubeMedia } from "./youtubeTransport.js";

const url = new URL("https://media-probe.invalid/videoplayback");

function setProxy(t: TestContext, value?: string) {
  const previous = process.env.YOUTUBE_HTTPS_PROXY;
  if (value === undefined) delete process.env.YOUTUBE_HTTPS_PROXY;
  else process.env.YOUTUBE_HTTPS_PROXY = value;
  t.after(() => {
    if (previous === undefined) delete process.env.YOUTUBE_HTTPS_PROXY;
    else process.env.YOUTUBE_HTTPS_PROXY = previous;
  });
}

test("YouTube requests preserve manual redirects with no configured proxy", async (t) => {
  setProxy(t);
  const redirect = new Response(null, { status: 302, headers: { location: "https://other.invalid/" } });
  const directFetch = t.mock.method(globalThis, "fetch", async () => redirect);
  const signal = new AbortController().signal;
  const headers = { "accept-encoding": "identity" };

  assert.equal(await fetchYouTubeMedia(url, headers, signal), redirect);
  assert.deepEqual(directFetch.mock.calls[0].arguments, [url, { redirect: "manual", headers, signal }]);
});

test("an invalid YouTube proxy configuration blocks the request", async (t) => {
  setProxy(t, "http://unexpected-proxy.invalid:3128");
  const directFetch = t.mock.method(globalThis, "fetch", async () => new Response());

  await assert.rejects(fetchYouTubeMedia(url, {}, new AbortController().signal), /loopback HTTP\(S\) proxy URL/);
  assert.equal(directFetch.mock.callCount(), 0);
});

test("the YouTube transport uses its configured CONNECT proxy and does not retry directly", {
  skip: !process.allowedNodeEnvironmentFlags.has("--use-env-proxy")
}, async (t) => {
  const proxy = createServer();
  const connections: string[] = [];
  proxy.on("connect", (request, socket) => {
    connections.push(request.url ?? "");
    socket.end("HTTP/1.1 503 Service Unavailable\r\n\r\n");
  });
  proxy.listen(0, "127.0.0.1");
  t.after(() => proxy.close());
  await once(proxy, "listening");
  const address = proxy.address();
  assert.ok(address && typeof address !== "string");
  setProxy(t, `http://127.0.0.1:${address.port}`);
  const directFetch = t.mock.method(globalThis, "fetch", async () => new Response());

  await assert.rejects(fetchYouTubeMedia(url, {}, AbortSignal.timeout(1000)), { code: "ERR_PROXY_TUNNEL" });
  assert.deepEqual(connections, ["media-probe.invalid:443"]);
  assert.equal(directFetch.mock.callCount(), 0);
});
