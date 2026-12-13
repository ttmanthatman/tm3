import { Agent, get } from "node:https";
import { Readable } from "node:stream";

let proxyAgent: { url: string; agent: Agent } | undefined;

export function getYouTubeHttpsProxy() {
  const configured = process.env.YOUTUBE_HTTPS_PROXY;
  if (!configured) return undefined;

  const url = URL.parse(configured);
  if (!url || !["http:", "https:"].includes(url.protocol) ||
      !["127.0.0.1", "[::1]"].includes(url.hostname) || url.href !== `${url.origin}/`) {
    throw new Error("YOUTUBE_HTTPS_PROXY must be a loopback HTTP(S) proxy URL");
  }
  if (!process.allowedNodeEnvironmentFlags.has("--use-env-proxy")) {
    throw new Error("This Node.js runtime does not support HTTPS proxy agents");
  }
  return url.origin;
}

function agentForProxy(url: string) {
  if (proxyAgent?.url !== url) {
    proxyAgent?.agent.destroy();
    const options = { keepAlive: true, proxyEnv: { HTTPS_PROXY: url } };
    proxyAgent = { url, agent: new Agent(options) };
  }
  return proxyAgent.agent;
}

export async function fetchYouTubeMedia(url: URL, headers: Record<string, string>, signal: AbortSignal): Promise<Response> {
  const proxy = getYouTubeHttpsProxy();
  if (!proxy) return fetch(url, { redirect: "manual", headers, signal });

  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const request = get(url, { agent: agentForProxy(proxy), headers, signal }, (incoming) => {
      try {
        const status = incoming.statusCode;
        if (!status) throw new Error("YouTube media response has no status");
        const responseHeaders = new Headers();
        for (let i = 0; i < incoming.rawHeaders.length; i += 2) {
          responseHeaders.append(incoming.rawHeaders[i], incoming.rawHeaders[i + 1]);
        }
        let body = null;
        if ([204, 205, 304].includes(status)) {
          incoming.resume();
        } else {
          body = Readable.toWeb(incoming, {
            strategy: { highWaterMark: incoming.readableHighWaterMark, size: (chunk: Uint8Array) => chunk.byteLength }
          }) as ReadableStream<Uint8Array>;
        }
        resolve(new Response(body, { status, headers: responseHeaders }));
      } catch (error) {
        incoming.destroy();
        reject(error);
      }
    });
    request.once("error", reject);
  });
}
