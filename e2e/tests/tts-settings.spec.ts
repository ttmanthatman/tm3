import { expect, test } from "@playwright/test";
import { E2E_ADMIN, E2E_CHANNELS } from "../seed-data.js";
import { defaultTtsConfig, type TtsSettingsDTO } from "../../src/shared/tts.js";
import { MIMO_CLONE_VOICES, TTS_VOICES } from "../../src/shared/ttsVoices.js";

test.use({ serviceWorkers: "block" });

function silentSample() {
  const samples = 8000;
  const wav = Buffer.alloc(44 + samples * 2);
  wav.write("RIFF", 0); wav.writeUInt32LE(wav.length - 8, 4);
  wav.write("WAVEfmt ", 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22); wav.writeUInt32LE(8000, 24); wav.writeUInt32LE(16000, 28);
  wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34);
  wav.write("data", 36); wav.writeUInt32LE(samples * 2, 40);
  return wav;
}

test("管理员可试听官方音色、使用未保存的 Key 试听并分别配置有声书服务", async ({ page }, info) => {
  let settings: TtsSettingsDTO = { ...defaultTtsConfig(), credentials: { mimo: false, doubao: false, qwen: false },
    mimoCloneVoices: MIMO_CLONE_VOICES.map(voice => voice.id) };
  const requests: unknown[] = [];
  await page.route("**/api/admin/ai-settings/tts", async route => {
    if (route.request().method() === "POST") {
      const body = route.request().postDataJSON();
      settings = { ...settings, enabled: body.enabled, provider: body.provider, providers: body.providers, credentials: { ...settings.credentials } };
      for (const id of ["mimo", "doubao", "qwen"] as const) {
        if (body.credentials[id].clearApiKey) settings.credentials[id] = false;
        else if (body.credentials[id].apiKey) settings.credentials[id] = true;
      }
    }
    await route.fulfill({ json: settings });
  });
  const sample = silentSample();
  await page.route("**/api/admin/ai-settings/tts/preview", async route => {
    requests.push(route.request().postDataJSON());
    await route.fulfill({ contentType: "audio/wav", body: sample });
  });

  const official = [
    { provider: "小米 MiMo", voice: TTS_VOICES.mimo.find(voice => voice.id === "苏打")! },
    { provider: "豆包 TTS 3.0", voice: TTS_VOICES.doubao.find(voice => voice.name === "团子 3.0")! },
    { provider: "Qwen3-TTS-Flash", voice: TTS_VOICES.qwen.find(voice => voice.id === "Kai")! }
  ];
  for (const { voice } of official) {
    await page.route(voice.previewUrl!, route => route.fulfill({ contentType: "audio/wav", body: sample }));
  }
  await page.goto("/");
  await page.getByPlaceholder("用户名").fill(E2E_ADMIN.username);
  await page.getByPlaceholder("密码").fill(E2E_ADMIN.password);
  await page.getByRole("button", { name: "登录", exact: true }).click();
  await expect(page.getByTestId("active-channel-name")).toHaveText(E2E_CHANNELS.default);
  await page.goto("/ai-settings");
  await page.getByRole("button", { name: /语音合成.*有声书/ }).click();

  const panel = page.getByRole("region", { name: "语音合成设置", exact: true });
  const providerNav = panel.getByRole("navigation", { name: "配置语音合成服务" });
  const catalog = panel.getByRole("region", { name: "音色库" });
  const search = catalog.getByLabel("搜索音色");
  const player = catalog.getByLabel("音色试听播放器");
  const save = panel.getByRole("button", { name: "保存语音合成设置", exact: true });
  const preview = panel.getByRole("button", { name: "合成试听旁白音色", exact: true });
  const male = panel.getByRole("combobox", { name: "旁白音色", exact: true });
  await expect(save).toBeEnabled();
  const masterSwitch = panel.getByRole("switch", { name: "语音合成总开关" });
  await expect(masterSwitch).toBeChecked();
  await masterSwitch.focus();
  await masterSwitch.press("Space");
  await expect(masterSwitch).not.toBeChecked();
  await expect(panel.getByText("保存后生效")).toBeVisible();
  await expect(panel.getByLabel("听书使用的服务", { exact: true })).toHaveValue("mimo");
  await expect(preview).toBeDisabled();
  await expect(panel.getByText("合成试听需要 API Key", { exact: true }).first()).toBeVisible();
  await expect(male.locator("option")).toHaveCount(11);
  for (const voice of MIMO_CLONE_VOICES) await expect(male.locator(`option[value="${voice.id}"]`)).toHaveCount(1);

  for (const { provider, voice } of official) {
    await providerNav.getByRole("button", { name: new RegExp(provider) }).click();
    await search.fill(voice.id);
    if (provider !== "小米 MiMo") await expect(player).toHaveCount(0);
    await catalog.getByRole("button", { name: `试听 ${voice.name} 官方样音`, exact: true }).click();
    await expect(player).toHaveAttribute("src", voice.previewUrl!);
    await expect.poll(() => player.evaluate((el: HTMLAudioElement) => el.readyState)).toBeGreaterThanOrEqual(2);
  }
  expect(requests).toEqual([]);
  await expect(male.locator("option")).toHaveCount(48);
  await expect(panel.getByLabel("Qwen3-TTS-Flash API Key", { exact: true })).toHaveValue("");

  await providerNav.getByRole("button", { name: /小米 MiMo/ }).click();
  await search.fill("苏打");
  await catalog.getByRole("button", { name: "将 苏打 设为旁白音色" }).click();
  await expect(male).toHaveValue("苏打");
  await panel.getByLabel("小米 MiMo API Key", { exact: true }).fill("e2e-not-a-real-secret");
  await panel.getByRole("combobox", { name: "旁白音色来源", exact: true }).selectOption("design");
  await panel.getByRole("region", { name: "旁白音色", exact: true }).getByLabel("音色设计提示词", { exact: true }).fill("成年男性，沉稳自然，普通话讲述。");
  await panel.getByRole("textbox", { name: /合成试听文字/ }).fill("短句试听。");
  await preview.click();
  await expect(player).toHaveAttribute("src", /^blob:/);
  await expect.poll(() => player.evaluate((el: HTMLAudioElement) => el.readyState)).toBeGreaterThanOrEqual(2);
  expect(requests).toEqual([{
    provider: "mimo", mode: "design", voice: "苏打", prompt: "成年男性，沉稳自然，普通话讲述。",
    apiHost: "", apiKey: "e2e-not-a-real-secret", text: "短句试听。"
  }]);
  expect(settings.providers.mimo.maleMode).toBe("preset");

  for (const width of [360, 390, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await panel.scrollIntoViewIfNeeded();
    const box = (await panel.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width + 1);
    expect(await catalog.evaluate(el => el.scrollWidth)).toBeLessThanOrEqual(await catalog.evaluate(el => el.clientWidth) + 1);
    await page.screenshot({ path: info.outputPath(`tts-settings-${width}.png`) });
  }
  await save.click();
  await expect(panel.getByRole("status")).toContainText("语音合成设置已保存");
  await expect(panel.getByLabel("小米 MiMo API Key", { exact: true })).toHaveValue("");
  await expect(preview).toBeEnabled();
  expect(settings.providers.mimo.maleMode).toBe("design");
  expect(settings.provider).toBe("mimo");
  expect(settings.enabled).toBe(false);

  const [maleClone, femaleClone] = MIMO_CLONE_VOICES;
  const female = panel.getByRole("combobox", { name: "女性角色音色", exact: true });
  await search.fill("浑厚钦文");
  await catalog.getByRole("button", { name: `将 ${maleClone!.name} 设为旁白音色` }).click();
  await expect(male).toHaveValue(maleClone!.id);
  await female.selectOption(femaleClone!.id);
  await preview.click();
  await expect(player).toHaveAttribute("src", /^blob:/);
  expect(requests.at(-1)).toMatchObject({ provider: "mimo", mode: "preset", voice: maleClone!.id, apiKey: "" });
  await save.click();
  await expect(panel.getByRole("button", { name: "保存语音合成设置", exact: true })).toBeEnabled();
  expect(settings.providers.mimo).toMatchObject({ maleMode: "preset", maleVoice: maleClone!.id, femaleVoice: femaleClone!.id });
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain("e2e-not-a-real-secret");
});
