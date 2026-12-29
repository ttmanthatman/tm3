import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  MAX_SHARE_FILES,
  MAX_SHARE_TEXT_CHARS,
  SHARE_EVENT_NAME,
  buildShareSendPlan,
  buildShareTextPayload,
  formatShareFileSize,
  isEligibleShareChannel,
  parseShareEvent,
  pickDefaultShareChannel,
  recognizeMapShare,
  sendSharePlan,
  type SharePayload,
  type ShareSendDeps,
  type ShareSendOutcome
} from "./shareIntake.js";
import type { ChannelDTO } from "@shared/types";

function makeFile(name: string, content: string, type = "text/plain"): File {
  return new File([content], name, { type });
}

function makeChannel(overrides: Partial<ChannelDTO> = {}): ChannelDTO {
  return {
    id: 1,
    name: "闲聊",
    description: "",
    icon: "",
    kind: "standard",
    isPrivate: false,
    isDefault: false,
    memberCount: 3,
    lastMessageId: null,
    ...overrides
  };
}

function textOf(bytes: Uint8Array): string {
  return new TextDecoder().decode(bytes);
}

describe("parseShareEvent", () => {
  it("parses text only", () => {
    const payload = parseShareEvent({ text: "  你好\n第二行  ", files: [] });
    assert.ok(payload);
    assert.equal(payload.text, "你好\n第二行");
    assert.deepEqual(payload.files, []);
  });

  it("parses files only", () => {
    const payload = parseShareEvent({ files: [makeFile("a.txt", "hello")] });
    assert.ok(payload);
    assert.equal(payload.text, "");
    assert.equal(payload.files.length, 1);
    assert.equal(payload.files[0].name, "a.txt");
  });

  it("parses text and files together", () => {
    const payload = parseShareEvent({
      text: "看这个",
      files: [makeFile("a.png", "x", "image/png"), makeFile("b.png", "y", "image/png")]
    });
    assert.ok(payload);
    assert.equal(payload.text, "看这个");
    assert.equal(payload.files.length, 2);
  });

  it("returns null for empty or invalid detail", () => {
    assert.equal(parseShareEvent(null), null);
    assert.equal(parseShareEvent(undefined), null);
    assert.equal(parseShareEvent("text"), null);
    assert.equal(parseShareEvent([]), null);
    assert.equal(parseShareEvent({}), null);
    assert.equal(parseShareEvent({ text: "   ", files: [] }), null);
    assert.equal(parseShareEvent({ text: 42, files: "no" }), null);
  });

  it("normalises plain descriptors into File objects", () => {
    const bytes = Array.from(new TextEncoder().encode("描述内容"));
    const payload = parseShareEvent({
      files: [
        {
          name: "笔记.txt",
          type: "text/plain",
          base64: Buffer.from("描述内容").toString("base64")
        },
        {
          name: "图片.png",
          type: "image/png",
          dataUrl: `data:image/png;base64,${Buffer.from("PNGDATA").toString("base64")}`
        },
        { name: "原始.bin", type: "application/octet-stream", bytes }
      ]
    });
    assert.ok(payload);
    assert.equal(payload.files.length, 3);
    assert.equal(payload.files[0].name, "笔记.txt");
    assert.equal(payload.files[1].name, "图片.png");
    assert.equal(payload.files[2].name, "原始.bin");
  });

  it("decodes base64 and dataUrl descriptors to the original bytes", async () => {
    const payload = parseShareEvent({
      files: [
        { name: "a.txt", type: "text/plain", base64: Buffer.from("内容A").toString("base64") },
        {
          name: "b.bin",
          dataUrl: `data:application/octet-stream;base64,${Buffer.from("内容B").toString("base64")}`
        }
      ]
    });
    assert.ok(payload);
    const first = payload.files[0];
    const second = payload.files[1];
    assert.equal(first.type, "text/plain");
    assert.equal(textOf(new Uint8Array(await first.arrayBuffer())), "内容A");
    assert.equal(second.type, "application/octet-stream");
    assert.equal(textOf(new Uint8Array(await second.arrayBuffer())), "内容B");
  });

  it("uses fallback names and skips invalid entries", () => {
    const payload = parseShareEvent({
      files: [
        { type: "text/plain", base64: Buffer.from("x").toString("base64") },
        "不是对象",
        { name: "坏.bin", base64: "!!非法base64!!" },
        { name: "空.bin" }
      ]
    });
    assert.ok(payload);
    assert.equal(payload.files.length, 1);
    assert.equal(payload.files[0].name, "分享文件-1");
  });

  it("caps text length and file count", () => {
    const longText = `${"字".repeat(MAX_SHARE_TEXT_CHARS - 1)}\n${"字".repeat(500)}`;
    const payload = parseShareEvent({ text: longText });
    assert.ok(payload);
    assert.equal(payload.text.length, MAX_SHARE_TEXT_CHARS);
    assert.ok(payload.text.includes("\n"));
    const files = Array.from({ length: MAX_SHARE_FILES + 5 }, (_, index) =>
      makeFile(`f${index}.txt`, "x")
    );
    const capped = parseShareEvent({ files });
    assert.ok(capped);
    assert.equal(capped.files.length, MAX_SHARE_FILES);
  });

  it("keeps internal line breaks while trimming the edges", () => {
    const payload = parseShareEvent({ text: "\n\n第一行\n\n第二行\n\n" });
    assert.ok(payload);
    assert.equal(payload.text, "第一行\n\n第二行");
  });

  it("exposes the agreed event name", () => {
    assert.equal(SHARE_EVENT_NAME, "changliao-share");
  });
});

describe("recognizeMapShare", () => {
  it("recognises amap marker links with name and lng,lat coordinate", () => {
    const text =
      "【高德地图】老地方餐厅\nhttps://uri.amap.com/marker?position=116.397428,39.90923&name=%E8%80%81%E5%9C%B0%E6%96%B9%E9%A4%90%E5%8E%85";
    const info = recognizeMapShare(text);
    assert.ok(info);
    assert.equal(info.provider, "amap");
    assert.equal(info.name, "老地方餐厅");
    assert.ok(info.coordinate);
    assert.equal(info.coordinate.lng, 116.397428);
    assert.equal(info.coordinate.lat, 39.90923);
  });

  it("recognises amap short links and the 我在这里 marker", () => {
    const info = recognizeMapShare("我在这里：公司楼下\nhttps://surl.amap.com/abc123");
    assert.ok(info);
    assert.equal(info.provider, "amap");
    assert.equal(info.name, "公司楼下");
  });

  it("recognises baidu links with lat,lng coordinate", () => {
    const text =
      "【百度地图】人民公园 http://map.baidu.com/marker?location=39.90923,116.397428&title=%E4%BA%BA%E6%B0%91%E5%85%AC%E5%9B%AD&content=%E5%9C%B0%E5%9D%80%E4%BF%A1%E6%81%AF";
    const info = recognizeMapShare(text);
    assert.ok(info);
    assert.equal(info.provider, "baidu");
    assert.equal(info.name, "人民公园");
    assert.equal(info.address, "地址信息");
    assert.ok(info.coordinate);
    assert.equal(info.coordinate.lat, 39.90923);
    assert.equal(info.coordinate.lng, 116.397428);
  });

  it("recognises qq map links including scheme-relative form", () => {
    const info = recognizeMapShare(
      "【腾讯地图】集合点 //map.qq.com/marker?coord=39.92,116.40&title=集合点"
    );
    assert.ok(info);
    assert.equal(info.provider, "qq");
    assert.equal(info.name, "集合点");
    assert.ok(info.coordinate);
    assert.equal(info.coordinate.lat, 39.92);
    assert.equal(info.coordinate.lng, 116.4);
  });

  it("recognises apple maps links", () => {
    const info = recognizeMapShare(" location https://maps.apple.com/?ll=39.9,116.4&q=Cafe");
    assert.ok(info);
    assert.equal(info.provider, "apple");
    assert.equal(info.name, "Cafe");
    assert.ok(info.coordinate);
    assert.equal(info.coordinate.lat, 39.9);
  });

  it("recognises google maps links", () => {
    const short = recognizeMapShare("https://maps.app.goo.gl/AbCdEf");
    assert.ok(short);
    assert.equal(short.provider, "google");
    const classic = recognizeMapShare("https://maps.google.com/?q=39.9,116.4");
    assert.ok(classic);
    assert.equal(classic.provider, "google");
    assert.ok(classic.coordinate);
    assert.equal(classic.coordinate.lat, 39.9);
    const path = recognizeMapShare("https://www.google.com/maps/@35.6812,139.7671,15z");
    assert.ok(path);
    assert.ok(path.coordinate);
    assert.equal(path.coordinate.lat, 35.6812);
    assert.equal(path.coordinate.lng, 139.7671);
  });

  it("returns null for non-map text", () => {
    assert.equal(recognizeMapShare("今天天气不错"), null);
    assert.equal(recognizeMapShare("看看这个 https://example.com/page"), null);
    assert.equal(recognizeMapShare(""), null);
  });

  it("works with full-width punctuation around the link", () => {
    const info = recognizeMapShare(
      "【高德地图】奶茶店（https://uri.amap.com/marker?position=113.3,23.1&name=奶茶店），快来。"
    );
    assert.ok(info);
    assert.equal(info.provider, "amap");
    assert.equal(info.url, "https://uri.amap.com/marker?position=113.3,23.1&name=奶茶店");
  });

  it("returns a marker-only result with empty url when no link exists", () => {
    const info = recognizeMapShare("【腾讯地图】老地方");
    assert.ok(info);
    assert.equal(info.provider, "qq");
    assert.equal(info.url, "");
    assert.equal(info.name, "老地方");
  });
});

describe("original text preservation", () => {
  it("never rewrites the shared text", () => {
    const original =
      "【高德地图】咖啡厅\nhttps://uri.amap.com/marker?position=116.0,39.0&name=%E5%92%96%E5%95%A1%E5%8E%85\n第二行  尾随空格 ";
    const payload = parseShareEvent({ text: original });
    assert.ok(payload);
    assert.equal(payload.text, original.trim());
    const plan = buildShareSendPlan(payload, 1, [makeChannel()]);
    assert.equal(plan.text, original.trim());
    assert.ok(recognizeMapShare(payload.text));
    assert.equal(payload.text.indexOf("【高德地图】咖啡厅"), 0);
  });
});

describe("channel eligibility", () => {
  it("accepts standard writable channels and guest-visible reception channels", () => {
    assert.equal(isEligibleShareChannel(makeChannel()), true);
    assert.equal(isEligibleShareChannel(makeChannel({ kind: "direct" })), true);
    assert.equal(isEligibleShareChannel(makeChannel({ kind: "reception" })), true);
    assert.equal(isEligibleShareChannel(null), false);
  });

  it("excludes music channels and read-only channels", () => {
    assert.equal(isEligibleShareChannel(makeChannel({ kind: "music" })), false);
    assert.equal(isEligibleShareChannel(makeChannel({ canWrite: false })), false);
  });

  it("picks the remembered channel when still eligible", () => {
    const channels = [makeChannel({ id: 1, name: "默认" }), makeChannel({ id: 7, name: "记忆" })];
    assert.equal(pickDefaultShareChannel(channels, 7)?.id, 7);
    assert.equal(pickDefaultShareChannel(channels, 99)?.id, 1);
    assert.equal(pickDefaultShareChannel(channels, 0)?.id, 1);
  });

  it("skips ineligible channels when picking defaults", () => {
    const channels = [
      makeChannel({ id: 2, kind: "music" }),
      makeChannel({ id: 3, canWrite: false }),
      makeChannel({ id: 5, name: "可用" })
    ];
    assert.equal(pickDefaultShareChannel(channels, 2)?.id, 5);
    assert.equal(pickDefaultShareChannel([makeChannel({ kind: "music" })], 0), null);
  });
});

describe("buildShareSendPlan", () => {
  it("builds a plan with verbatim text and detected map info", () => {
    const payload: SharePayload = { text: "【百度地图】这里", files: [makeFile("a.txt", "x")] };
    const plan = buildShareSendPlan(payload, 1, [makeChannel({ id: 1, name: "闲聊" })]);
    assert.equal(plan.channelId, 1);
    assert.equal(plan.channelName, "闲聊");
    assert.equal(plan.text, "【百度地图】这里");
    assert.equal(plan.files.length, 1);
    assert.ok(plan.map);
    assert.equal(plan.map.provider, "baidu");
  });

  it("sets map to null for files-only plans", () => {
    const plan = buildShareSendPlan({ text: "", files: [makeFile("a.txt", "x")] }, 1, [
      makeChannel()
    ]);
    assert.equal(plan.text, "");
    assert.equal(plan.map, null);
  });

  it("throws on missing, ineligible channels or empty payloads", () => {
    const payload: SharePayload = { text: "hi", files: [] };
    assert.throws(() => buildShareSendPlan(payload, 404, [makeChannel()]), /请选择要发送的频道/);
    assert.throws(
      () => buildShareSendPlan(payload, 1, [makeChannel({ id: 1, kind: "music" })]),
      /不能接收分享内容/
    );
    assert.throws(
      () => buildShareSendPlan({ text: "", files: [] }, 1, [makeChannel()]),
      /分享内容为空/
    );
  });

  it("builds the minimal plain-text payload with a guid clientRequestId", () => {
    const plan = buildShareSendPlan({ text: "hi", files: [] }, 3, [makeChannel({ id: 3 })]);
    const payload = buildShareTextPayload(plan);
    assert.deepEqual(payload, {
      channelId: 3,
      content: "hi",
      type: "text",
      payload: undefined,
      replyToId: null,
      clientRequestId: payload.clientRequestId
    });
    assert.ok(typeof payload.clientRequestId === "string");
    assert.match(
      payload.clientRequestId as string,
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
    );
  });
});

interface FakeDepsLog {
  calls: string[];
  sentPayloads: unknown[];
}

function makeFakeDeps(log: FakeDepsLog, overrides: Partial<ShareSendDeps> = {}): ShareSendDeps {
  return {
    selectChannel: (channelId: number) => {
      log.calls.push(`select:${channelId}`);
    },
    sendText: (payload: unknown) => {
      log.calls.push("text");
      log.sentPayloads.push(payload);
      return Promise.resolve({ ok: true });
    },
    uploadFiles: (files: File[]) => {
      log.calls.push(`files:${files.map((file) => file.name).join(",")}`);
      return Promise.resolve();
    },
    ...overrides
  };
}

describe("sendSharePlan", () => {
  const payload: SharePayload = { text: "分享文字", files: [makeFile("a.txt", "x")] };
  const plan = buildShareSendPlan(payload, 9, [makeChannel({ id: 9, name: "目标" })]);

  it("selects the channel before sending text and uploading files", async () => {
    const log: FakeDepsLog = { calls: [], sentPayloads: [] };
    const deps = makeFakeDeps(log);
    const outcome = await sendSharePlan(plan, deps);
    assert.deepEqual(outcome, { textResult: { ok: true }, textSent: true, filesUploaded: true });
    assert.deepEqual(log.calls, ["select:9", "text", "files:a.txt"]);
    const expected = { ...buildShareTextPayload(plan) };
    assert.ok(typeof expected.clientRequestId === "string");
    assert.deepEqual(log.sentPayloads[0], {
      ...expected,
      clientRequestId: (log.sentPayloads[0] as { clientRequestId: string }).clientRequestId
    });
    assert.match(
      (log.sentPayloads[0] as { clientRequestId: string }).clientRequestId,
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
    );
  });

  it("stops early when the channel switch fails", async () => {
    const log: FakeDepsLog = { calls: [], sentPayloads: [] };
    const deps = makeFakeDeps(log, {
      selectChannel: () => {
        log.calls.push("select:failed");
        throw new Error("切换失败");
      }
    });
    const outcome = await sendSharePlan(plan, deps);
    assert.equal(outcome.textSent, false);
    assert.equal(outcome.filesUploaded, false);
    assert.equal(outcome.error, "切换失败");
    assert.deepEqual(log.calls, ["select:failed"]);
  });

  it("reports a rejected text send and skips the upload", async () => {
    const log: FakeDepsLog = { calls: [], sentPayloads: [] };
    const deps = makeFakeDeps(log, {
      sendText: () => Promise.resolve({ ok: false, code: "not_sent", message: "无权在此频道发言" })
    });
    const outcome = await sendSharePlan(plan, deps);
    assert.equal(outcome.textSent, false);
    assert.equal(outcome.filesUploaded, false);
    assert.equal(outcome.error, "无权在此频道发言（not_sent）");
    assert.equal(outcome.textResult?.code, "not_sent");
    assert.equal(log.calls.filter((call) => call.startsWith("files:")).length, 0);
  });

  it("reads the raw ack success field when ok is absent", async () => {
    const deps = makeFakeDeps(
      { calls: [], sentPayloads: [] },
      { sendText: () => Promise.resolve({ success: false, code: "conflict" }) }
    );
    const outcome = await sendSharePlan(plan, deps);
    assert.equal(outcome.textSent, false);
    assert.equal(outcome.error, "文字发送失败，分享未完成（conflict）");
  });

  it("uploads files for files-only plans without sending text", async () => {
    const log: FakeDepsLog = { calls: [], sentPayloads: [] };
    const filesOnly = buildShareSendPlan(
      { text: "", files: [makeFile("b.png", "y", "image/png")] },
      4,
      [makeChannel({ id: 4 })]
    );
    const deps = makeFakeDeps(log);
    const outcome = await sendSharePlan(filesOnly, deps);
    assert.equal(outcome.textSent, true);
    assert.equal(outcome.filesUploaded, true);
    assert.equal(outcome.textResult, undefined);
    assert.deepEqual(log.calls, ["select:4", "files:b.png"]);
  });

  it("reports upload failures while keeping the text result", async () => {
    const deps = makeFakeDeps(
      { calls: [], sentPayloads: [] },
      {
        uploadFiles: () => Promise.reject(new Error("网络中断"))
      }
    );
    const outcome = await sendSharePlan(plan, deps);
    assert.equal(outcome.textSent, true);
    assert.equal(outcome.filesUploaded, false);
    assert.equal(outcome.error, "网络中断");
  });

  it("never throws when callbacks reject", async () => {
    const boom: ShareSendDeps = {
      selectChannel: () => Promise.reject(new Error("x")),
      sendText: () => Promise.reject(new Error("y")),
      uploadFiles: () => Promise.reject(new Error("z"))
    };
    const outcome: ShareSendOutcome = await sendSharePlan(plan, boom);
    assert.ok(typeof outcome.error === "string");
  });
});

describe("formatShareFileSize", () => {
  it("formats sizes for display", () => {
    assert.equal(formatShareFileSize(512), "512 B");
    assert.equal(formatShareFileSize(2048), "2 KB");
    assert.equal(formatShareFileSize(1536), "1.5 KB");
    assert.equal(formatShareFileSize(5 * 1024 * 1024), "5 MB");
    assert.equal(formatShareFileSize(Number.NaN), "0 B");
  });
});
