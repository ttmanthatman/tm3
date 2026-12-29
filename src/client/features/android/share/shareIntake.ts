import { randomId } from "../../../randomId.js";
// 安卓壳「系统分享」接入的纯逻辑层：
// 1. parseShareEvent 把原生侧派发的 changliao-share 事件 detail 归一为 { text, files }；
// 2. recognizeMapShare 识别地图类分享文本（仅用于预览提示，原文永不改写）；
// 3. 频道资格判断、发送计划构建与执行（通过注入的回调复用 App.vue 既有发送/上传链路）。
// 本文件不持有 Vue 状态、不直接访问 store/socket，网页端不引用任何浏览器副作用。

import type { ChannelDTO } from "@shared/types";

export const SHARE_EVENT_NAME = "changliao-share";

/** 与服务端 cleanText 的截断一致（src/server/index.ts：trim 后 slice(0, 10000)）。 */
export const MAX_SHARE_TEXT_CHARS = 10000;
/** 单次分享最多携带的文件数。服务端按逐个请求上传（每次 1 个文件）不设总数上限，
 *  这里只挡住 evaluateJavascript 批量内联 base64 的极端批量。 */
export const MAX_SHARE_FILES = 20;
/** 单文件大小护栏。服务端应用层不限制大小（multipartUploadOptions.fileSize 为 Infinity），
 *  由 Nginx/存储层把关；这里仅防 WebView 因一次性内联超大 base64 崩溃。 */
export const MAX_SHARE_FILE_BYTES = 100 * 1024 * 1024;

export interface SharePayload {
  text: string;
  files: File[];
}

export type MapShareProvider = "amap" | "baidu" | "qq" | "apple" | "google" | "other";

export interface MapShareInfo {
  provider: MapShareProvider;
  name?: string;
  address?: string;
  url: string;
  coordinate?: { lat: number; lng: number };
}

export interface ShareSendPlan {
  channelId: number;
  channelName: string;
  /** 原文逐字发送；仅分享文件时为空字符串。 */
  text: string;
  files: File[];
  map: MapShareInfo | null;
}

/** sendText 回调可能返回 App.vue sendMessage 的 MessageSendResult（ok 字段）
 *  或裸 socket ack（success 字段）；两个字段都缺省时视为已发送。 */
export interface ShareTextSendResult {
  ok?: boolean;
  success?: boolean;
  reason?: string;
  message?: string;
  code?: string;
  enteredChannelId?: number;
}

export interface ShareSendDeps {
  /** 必须先切频道再发送；App.vue 里接 switchVisibleChannel(id, "chat")。 */
  selectChannel: (channelId: number) => Promise<void> | void;
  /** App.vue 里接 sendMessage（useMessageSender 的 send）。 */
  sendText: (
    payload: unknown
  ) => Promise<ShareTextSendResult | null | void> | ShareTextSendResult | null | void;
  /** App.vue 里接 uploadIncomingFiles（上传到“当前频道”，所以必须先 selectChannel）。 */
  uploadFiles: (files: File[]) => Promise<void> | void;
}

export interface ShareSendOutcome {
  textResult?: ShareTextSendResult;
  /** 文字步骤已完成（已发送，或本次计划没有文字）。 */
  textSent: boolean;
  /** 文件步骤已完成（全部上传成功，或本次计划没有文件）。 */
  filesUploaded: boolean;
  error?: string;
}

export const SHARE_PROVIDER_LABELS: Record<MapShareProvider, string> = {
  amap: "高德",
  baidu: "百度",
  qq: "腾讯",
  apple: "Apple",
  google: "Google",
  other: "地图"
};

// ---------------------------------------------------------------------------
// 事件 detail 解析
// ---------------------------------------------------------------------------

export function parseShareEvent(detail: unknown): SharePayload | null {
  if (!isPlainRecord(detail)) return null;
  const text = normalizeShareText(detail.text);
  const files = normalizeShareFiles(detail.files);
  if (!text && files.length === 0) return null;
  return { text, files };
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** trim 首尾空白（保留内部换行）并截断到 MAX_SHARE_TEXT_CHARS。 */
function normalizeShareText(value: unknown): string {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, MAX_SHARE_TEXT_CHARS);
}

function normalizeShareFiles(value: unknown): File[] {
  if (!Array.isArray(value)) return [];
  const files: File[] = [];
  for (let index = 0; index < value.length; index += 1) {
    if (files.length >= MAX_SHARE_FILES) break;
    const file = normalizeShareFileEntry(value[index], index + 1);
    if (file) files.push(file);
  }
  return files;
}

function normalizeShareFileEntry(entry: unknown, position: number): File | null {
  const fallbackName = `分享文件-${position}`;
  if (isBlobLike(entry)) {
    if (entry.size > MAX_SHARE_FILE_BYTES) return null;
    const rawName =
      typeof (entry as { name?: unknown }).name === "string"
        ? String((entry as { name?: unknown }).name)
        : "";
    const name = sanitizeFileName(rawName, fallbackName);
    if (typeof File !== "undefined" && entry instanceof File)
      return entry.name === name ? entry : renameFile(entry, name);
    return new File([entry], name, { type: entry.type });
  }
  if (!isPlainRecord(entry)) return null;
  let bytes: Uint8Array | null = null;
  let type = typeof entry.type === "string" ? entry.type : "";
  const fromBytes = readDescriptorBytes(entry.bytes);
  if (fromBytes) bytes = fromBytes;
  if (!bytes && typeof entry.base64 === "string") bytes = base64ToBytes(entry.base64);
  if (!bytes && typeof entry.dataUrl === "string") {
    const parsed = parseDataUrl(entry.dataUrl);
    if (parsed) {
      bytes = parsed.bytes;
      if (!type) type = parsed.type;
    }
  }
  if (!bytes) return null;
  if (bytes.byteLength > MAX_SHARE_FILE_BYTES) return null;
  const name = sanitizeFileName(typeof entry.name === "string" ? entry.name : "", fallbackName);
  try {
    return new File([new Uint8Array(bytes)], name, { type });
  } catch {
    return null;
  }
}

function isBlobLike(value: unknown): value is Blob {
  return typeof Blob !== "undefined" && value instanceof Blob;
}

function renameFile(file: File, name: string): File {
  try {
    return new File([file], name, { type: file.type });
  } catch {
    return file;
  }
}

/** 文件名只保留末段路径、去控制字符、限长；空值回落到 fallback。 */
function sanitizeFileName(raw: string, fallback: string): string {
  const cleaned = (raw.split(/[\\/]+/).pop() ?? "")
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .trim()
    .slice(0, 120);
  return cleaned || fallback;
}

function readDescriptorBytes(value: unknown): Uint8Array | null {
  if (value instanceof Uint8Array) return value;
  if (typeof ArrayBuffer !== "undefined" && value instanceof ArrayBuffer)
    return new Uint8Array(value);
  if (!Array.isArray(value)) return null;
  for (const item of value) {
    if (typeof item !== "number" || !Number.isInteger(item) || item < 0 || item > 255) return null;
  }
  return new Uint8Array(value as number[]);
}

function base64ToBytes(value: string): Uint8Array | null {
  const normalized = value.replace(/\s+/g, "");
  if (!normalized) return new Uint8Array(0);
  if (typeof atob !== "function") return null;
  try {
    const binary = atob(normalized);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    return bytes;
  } catch {
    return null;
  }
}

function parseDataUrl(value: string): { bytes: Uint8Array; type: string } | null {
  const match = /^data:([^;,]*)(?:;charset=[^;,]*)?;base64,([\s\S]*)$/i.exec(value.trim());
  if (!match) return null;
  const bytes = base64ToBytes(match[2]);
  if (!bytes) return null;
  return { bytes, type: match[1] || "" };
}

// ---------------------------------------------------------------------------
// 地图分享识别（只做识别，不改写原文）
// ---------------------------------------------------------------------------

interface MapHostPattern {
  provider: MapShareProvider;
  pattern: RegExp;
}

// URL token 取到中文标点/空白/引号为止；host 命中即认定 provider。
// 前缀可选匹配 https:// 或协议相对的 //，保证 info.url 保留原始链接形态。
const MAP_HOST_PATTERNS: readonly MapHostPattern[] = [
  {
    provider: "amap",
    pattern: /(?:https?:\/\/|\/\/)?(?:uri|surl)\.amap\.com\/[^\s"'<>，。；、！？（）【】]+/i
  },
  {
    provider: "baidu",
    pattern: /(?:https?:\/\/|\/\/)?(?:j\.)?map\.baidu\.com\/[^\s"'<>，。；、！？（）【】]+/i
  },
  { provider: "qq", pattern: /(?:https?:\/\/|\/\/)?map\.qq\.com\/[^\s"'<>，。；、！？（）【】]+/i },
  {
    provider: "apple",
    pattern: /(?:https?:\/\/|\/\/)?maps\.apple\.com\/[^\s"'<>，。；、！？（）【】]+/i
  },
  {
    provider: "google",
    pattern:
      /(?:https?:\/\/|\/\/)?(?:maps\.google\.com|maps\.app\.goo\.gl|google\.com\/maps|goo\.gl\/maps)(?:\/|\?)[^\s"'<>，。；、！？（）【】]*/i
  }
];

const MAP_MARKERS: ReadonlyArray<readonly [RegExp, MapShareProvider]> = [
  [/【\s*高德地图\s*】/, "amap"],
  [/【\s*百度地图\s*】/, "baidu"],
  [/【\s*腾讯地图\s*】/, "qq"]
];

const GENERIC_MAP_MARKER = /【\s*[^【】]*地图[^【】]*\s*】/;
const TRAILING_PUNCTUATION = /[),.;:!?'"）），。；、！？：…]+$/;

export function recognizeMapShare(text: string): MapShareInfo | null {
  const url = firstMapUrl(text);
  const markerProvider = markerProviderOf(text);
  if (!url && !markerProvider) return null;

  const provider = url?.provider ?? markerProvider ?? "other";
  const params = url ? readQueryParams(url.raw) : new Map<string, string>();
  const coordinate = url ? readCoordinate(url.raw, params, provider) : undefined;
  const name = pickName(text, params);
  const address = pickAddress(params);

  const info: MapShareInfo = { provider, url: url?.raw ?? "" };
  if (name) info.name = name;
  if (address) info.address = address;
  if (coordinate) info.coordinate = coordinate;
  return info;
}

interface MapUrlMatch {
  raw: string;
  provider: MapShareProvider;
}

function firstMapUrl(text: string): MapUrlMatch | null {
  let best: { index: number; match: MapUrlMatch } | null = null;
  for (const host of MAP_HOST_PATTERNS) {
    const found = host.pattern.exec(text);
    if (!found) continue;
    if (best && best.index <= found.index) continue;
    best = { index: found.index, match: { raw: cleanUrlToken(found[0]), provider: host.provider } };
  }
  if (best) return best.match;
  // host 未命中但带了地图标记时，把文本里第一个 http(s) 链接当作位置链接（短链等）。
  if (markerProviderOf(text)) {
    const generic = /https?:\/\/[^\s"'<>，。；、！？（）【】]+/i.exec(text);
    if (generic)
      return { raw: cleanUrlToken(generic[0]), provider: markerProviderOf(text) ?? "other" };
  }
  return null;
}

function cleanUrlToken(token: string): string {
  return token.replace(TRAILING_PUNCTUATION, "");
}

function markerProviderOf(text: string): MapShareProvider | null {
  for (const [pattern, provider] of MAP_MARKERS) {
    if (pattern.test(text)) return provider;
  }
  return GENERIC_MAP_MARKER.test(text) ? "other" : null;
}

function readQueryParams(rawUrl: string): Map<string, string> {
  const params = new Map<string, string>();
  const queryIndex = rawUrl.indexOf("?");
  if (queryIndex < 0) return params;
  const hashIndex = rawUrl.indexOf("#", queryIndex);
  const query = rawUrl.slice(queryIndex + 1, hashIndex >= 0 ? hashIndex : undefined);
  for (const pair of query.split("&")) {
    if (!pair) continue;
    const eq = pair.indexOf("=");
    const key = decodeQueryComponent(eq >= 0 ? pair.slice(0, eq) : pair);
    const value = decodeQueryComponent(eq >= 0 ? pair.slice(eq + 1) : "");
    if (key && !params.has(key)) params.set(key, value);
  }
  return params;
}

function decodeQueryComponent(value: string): string {
  const normalized = value.replace(/\+/g, " ");
  try {
    return decodeURIComponent(normalized);
  } catch {
    return normalized;
  }
}

/** 坐标参数按 provider 约定读取：amap position=经,纬；百度 location/latlng=纬,经；
 *  腾讯 coord=纬,经；Apple/Google ll=纬,经；并用数值范围校正顺序。 */
function readCoordinate(
  rawUrl: string,
  params: Map<string, string>,
  provider: MapShareProvider
): MapShareInfo["coordinate"] | undefined {
  const keys = ["position", "location", "latlng", "coord", "ll", "point"];
  for (const key of keys) {
    const value = params.get(key);
    if (!value) continue;
    const coordinate = parseCoordinatePair(value, provider);
    if (coordinate) return coordinate;
  }
  const q = params.get("q");
  if (q) {
    const coordinate = parseCoordinatePair(q, provider);
    if (coordinate) return coordinate;
  }
  const at = /@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/.exec(rawUrl);
  if (at) {
    const coordinate = parseCoordinatePair(`${at[1]},${at[2]}`, provider);
    if (coordinate) return coordinate;
  }
  return undefined;
}

function parseCoordinatePair(
  value: string,
  provider: MapShareProvider
): MapShareInfo["coordinate"] | undefined {
  const match = /^\s*(-?\d+(?:\.\d+)?)\s*[,，]\s*(-?\d+(?:\.\d+)?)\s*$/.exec(value);
  if (!match) return undefined;
  const first = Number(match[1]);
  const second = Number(match[2]);
  if (!Number.isFinite(first) || !Number.isFinite(second)) return undefined;
  // amap 用经度在前；其余默认纬度在前。超范围时按数值校正（纬度 ≤ 90）。
  let lat = provider === "amap" ? second : first;
  let lng = provider === "amap" ? first : second;
  if (Math.abs(lat) > 90 && Math.abs(lng) <= 90) {
    [lat, lng] = [lng, lat];
  }
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return undefined;
  return { lat, lng };
}

function pickName(text: string, params: Map<string, string>): string {
  for (const key of ["name", "title", "q"]) {
    const value = params.get(key);
    if (value && !isCoordinateLike(value)) return capLabel(value);
  }
  const marked = /【\s*(?:高德|百度|腾讯|[^【】]*?)地图\s*】\s*([^\n【】]+)/.exec(text);
  if (marked) return capLabel(marked[1].trim());
  const here = /我在这里\s*[:：]?\s*([^\n]+)/.exec(text);
  if (here) return capLabel(here[1].trim());
  return "";
}

function pickAddress(params: Map<string, string>): string {
  for (const key of ["address", "addr", "detail", "content"]) {
    const value = params.get(key);
    if (value) return capLabel(value);
  }
  return "";
}

function isCoordinateLike(value: string): boolean {
  return /^\s*-?\d+(?:\.\d+)?\s*[,，]\s*-?\d+(?:\.\d+)?\s*$/.test(value);
}

function capLabel(value: string): string {
  return value.trim().slice(0, 100);
}

// ---------------------------------------------------------------------------
// 频道资格与发送计划
// ---------------------------------------------------------------------------

/** 可接收系统分享的频道 = 能接收普通文字/文件的常规频道。
 *  - music 排除：服务端直接拒绝向音乐频道发文字（“音乐频道只能上传 MP3 和 M4A 文件”，
 *    src/server/index.ts message:send 的 isMusicChannel 检查），客户端上传也只收 mp3/m4a
 *    （src/client/features/uploads/useUploads.ts）；
 *  - canWrite === false 排除：服务端 canWriteChannel 会拒绝（“无权在此频道发言”）；
 *  - 代祷/恩典是视图开关（store.prayerOnly/graceOnly）不是频道属性，分享流程始终以
 *    “chat”视图切频道（store.switchChannel 会重置这两个开关），因此无需按频道排除；
 *  - 访客的频道列表本身由服务端过滤（channelListWhere 只回 reception/查经私聊），
 *    这些频道走同一条普通文字/文件链路，正常参与分享。 */
export function isEligibleShareChannel(
  channel: Pick<ChannelDTO, "kind" | "canWrite"> | null | undefined
): boolean {
  if (!channel) return false;
  if (channel.kind === "music") return false;
  return channel.canWrite !== false;
}

export function pickDefaultShareChannel(
  channels: ChannelDTO[],
  lastChannelId: number
): ChannelDTO | null {
  const eligible = channels.filter((channel) => isEligibleShareChannel(channel));
  if (lastChannelId) {
    const remembered = eligible.find((channel) => channel.id === lastChannelId);
    if (remembered) return remembered;
  }
  return eligible[0] ?? null;
}

export function buildShareSendPlan(
  payload: SharePayload,
  channelId: number,
  channels: ChannelDTO[]
): ShareSendPlan {
  const channel = channels.find((row) => row.id === channelId);
  if (!channel) throw new Error("请选择要发送的频道");
  if (!isEligibleShareChannel(channel)) throw new Error("该频道不能接收分享内容");
  if (!payload.text && payload.files.length === 0) throw new Error("分享内容为空");
  return {
    channelId: channel.id,
    channelName: channel.name,
    text: payload.text,
    files: payload.files,
    map: payload.text ? recognizeMapShare(payload.text) : null
  };
}

/** 复刻 useComposer.sendText 的普通文字 payload（最小形态，见
 *  src/client/features/composer/useComposer.ts sendText：
 *  { channelId, content, type: "text", payload: undefined, replyToId: null, clientRequestId }）。
 *  服务端 zod 校验 clientRequestId 必须是 GUID 形态。 */
export function buildShareTextPayload(plan: ShareSendPlan): Record<string, unknown> {
  return {
    channelId: plan.channelId,
    content: plan.text,
    type: "text",
    payload: undefined,
    replyToId: null,
    clientRequestId: randomId()
  };
}

/** 顺序：先切频道 → 再发文字（若有）→ 最后传文件；文字失败即停止，不继续传文件。
 *  任何异常都被转成 outcome.error，绝不向调用方抛出。 */
export async function sendSharePlan(
  plan: ShareSendPlan,
  deps: ShareSendDeps
): Promise<ShareSendOutcome> {
  try {
    await deps.selectChannel(plan.channelId);
  } catch (error) {
    return {
      textSent: false,
      filesUploaded: false,
      error: describeError(error, "切换频道失败，分享未发送")
    };
  }

  let textResult: ShareTextSendResult | undefined;
  let textSent = true;
  if (plan.text) {
    try {
      const result = await deps.sendText(buildShareTextPayload(plan));
      textResult = result && typeof result === "object" ? result : undefined;
    } catch (error) {
      return {
        textSent: false,
        filesUploaded: false,
        error: describeError(error, "发送文字失败，分享未完成")
      };
    }
    textSent = textSendSucceeded(textResult);
    if (!textSent) {
      const message = textResult?.message ? String(textResult.message) : "文字发送失败，分享未完成";
      return {
        textResult,
        textSent: false,
        filesUploaded: false,
        error: textResult?.code ? `${message}（${String(textResult.code)}）` : message
      };
    }
  }

  const filesUploaded = true;
  if (plan.files.length > 0) {
    try {
      await deps.uploadFiles(plan.files);
    } catch (error) {
      return {
        textResult,
        textSent,
        filesUploaded: false,
        error: describeError(error, "文件上传失败")
      };
    }
  }

  return { textResult, textSent, filesUploaded };
}

function textSendSucceeded(result: ShareTextSendResult | undefined): boolean {
  if (!result) return true;
  if (typeof result.ok === "boolean") return result.ok;
  if (typeof result.success === "boolean") return result.success;
  return true;
}

function describeError(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

// ---------------------------------------------------------------------------
// 展示辅助（纯函数，供 SharePanel 使用）
// ---------------------------------------------------------------------------

export function formatShareFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let value = bytes;
  let unit = -1;
  do {
    value /= 1024;
    unit += 1;
  } while (value >= 1024 && unit < units.length - 1);
  return `${value >= 100 ? Math.round(value) : Math.round(value * 10) / 10} ${units[unit]}`;
}

export function mapShareChipLabel(info: MapShareInfo | null): string {
  if (!info) return "";
  return `地图位置 · ${SHARE_PROVIDER_LABELS[info.provider]}`;
}

export function mapShareChipDetail(info: MapShareInfo | null): string {
  if (!info) return "";
  return [info.name, info.address].filter(Boolean).join(" · ");
}
