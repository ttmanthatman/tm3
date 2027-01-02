import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { E2E_ADMIN, E2E_CHANNELS } from "../seed-data.js";
import { prepareChatLogin } from "../helpers/chat.js";

function silentWav() {
  const wav = Buffer.alloc(44 + 32000);
  wav.write("RIFF", 0); wav.writeUInt32LE(wav.length - 8, 4); wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(16000, 24); wav.writeUInt32LE(32000, 28);
  wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34);
  wav.write("data", 36); wav.writeUInt32LE(wav.length - 44, 40);
  return wav;
}

test("voice retries and concurrent uploads keep one message while new sends stay independent", async ({ request }) => {
  const login = await request.post("/api/auth/login", { data: E2E_ADMIN });
  const headers = { Authorization: `Bearer ${(await login.json()).token}` };
  const prisma = new PrismaClient();
  try {
    const channel = await prisma.channel.findFirstOrThrow({ where: { isDefault: true } });
    const clientRequestId = randomUUID();
    const multipart = {
      channelId: String(channel.id), clientRequestId, voice: "1", durationMs: "1000", waveform: "[0.1,0.2]",
      file: { name: `retry-${randomUUID()}.wav`, mimeType: "audio/wav", buffer: silentWav() }
    };
    const upload = (data = multipart) => request.post("/api/files/upload", { headers, multipart: data });
    const responses = await Promise.all([upload(), upload(), upload()]);
    const ids = [];
    for (const response of responses) {
      expect(response.ok(), await response.text()).toBe(true);
      const { message } = await response.json();
      expect(message.payload.kind).toBe("voice");
      ids.push(message.id);
    }
    expect(new Set(ids).size).toBe(1);
    expect((await (await upload()).json()).message.id).toBe(ids[0]);
    expect(await prisma.message.count({ where: { clientRequestId } })).toBe(1);
    expect((await upload({ ...multipart, durationMs: "2000" })).status()).toBe(409);
    const fresh = await upload({ ...multipart, clientRequestId: randomUUID() });
    expect(fresh.ok(), await fresh.text()).toBe(true);
    expect((await fresh.json()).message.id).not.toBe(ids[0]);
  } finally {
    await prisma.$disconnect();
  }
});

test("a lost upload response is reconciled from the socket without a failed duplicate bubble", async ({ page }) => {
  await prepareChatLogin(page, E2E_ADMIN);
  await page.goto("/");
  await expect(page.getByTestId("active-channel-name")).toHaveText(E2E_CHANNELS.default);
  await expect(page.locator(".connection-banner")).toHaveCount(0);
  const name = `lost-response-${randomUUID()}.txt`;
  await page.route("**/api/files/upload", async route => {
    const response = await route.fetch();
    expect(response.ok()).toBe(true);
    await route.abort("failed");
  });
  await page.locator('.composer input[type="file"]:not([accept])').setInputFiles({
    name, mimeType: "text/plain", buffer: Buffer.from("upload retry fixture")
  });
  const row = page.locator("[data-message-id]").filter({ hasText: name });
  await expect(row).toHaveCount(1);
  await expect(row).toHaveAttribute("data-message-id", /^\d+$/);
  await expect(page.getByRole("button", { name: "重试上传" })).toHaveCount(0);
  await page.reload();
  await expect(row).toHaveCount(1);
});

test("failed uploads keep the same request identity after reload and retry", async ({ page }) => {
  await prepareChatLogin(page, E2E_ADMIN);
  await page.goto("/");
  await expect(page.getByTestId("active-channel-name")).toHaveText(E2E_CHANNELS.default);
  await expect(page.locator(".connection-banner")).toHaveCount(0);
  const name = `retry-draft-${randomUUID()}.txt`;
  const requests: string[] = [];
  let fail = true;
  await page.route("**/api/files/upload", async route => {
    const body = route.request().postDataBuffer()!.toString();
    const id = /name="clientRequestId"\r\n\r\n([^\r]+)/.exec(body)?.[1];
    expect(id).toBeTruthy();
    requests.push(id!);
    if (fail) await route.abort("failed");
    else await route.continue();
  });
  await page.locator('.composer input[type="file"]:not([accept])').setInputFiles({ name, mimeType: "text/plain", buffer: Buffer.from("saved retry draft") });
  await expect(page.getByRole("button", { name: "重试上传" })).toBeVisible();
  await page.reload();
  const retry = page.getByRole("button", { name: "重试上传" });
  await expect(retry).toBeVisible();
  fail = false;
  await retry.click();
  const row = page.locator("[data-message-id]").filter({ hasText: name });
  await expect(row).toHaveCount(1);
  await expect(row).toHaveAttribute("data-message-id", /^\d+$/);
  expect(requests).toHaveLength(2);
  expect(requests[1]).toBe(requests[0]);
});
