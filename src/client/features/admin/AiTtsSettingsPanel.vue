<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { Headphones, Play, X } from "lucide-vue-next";
import { api, authHeaders } from "../../api";
import {
  defaultTtsConfig, TTS_MODELS, TTS_PREVIEW_MAX_LENGTH, TTS_PREVIEW_TEXT, TTS_PROMPTS,
  validTtsHost, validTtsVoice, type TtsPreviewInput, type TtsSettingsDTO, type TtsSettingsEdit
} from "@shared/tts";
import { MIMO_CLONE_VOICES, mimoCloneVoice, TTS_VOICES, TTS_VOICE_SOURCES, type TtsProvider, type TtsVoice } from "@shared/ttsVoices";

const labels = { mimo: "小米 MiMo", doubao: "豆包 TTS 3.0", qwen: "Qwen3-TTS-Flash" };
const roles = { male: "旁白音色", female: "女性角色音色" } as const;
type Role = keyof typeof roles;
const settingsUrl = "/api/admin/ai-settings/tts";
const emptyKeys = () => ({
  mimo: { apiKey: "", clearApiKey: false },
  doubao: { apiKey: "", clearApiKey: false },
  qwen: { apiKey: "", clearApiKey: false }
});
const draft = ref<TtsSettingsEdit>({ ...defaultTtsConfig(), credentials: emptyKeys() });
const saved = ref<TtsSettingsDTO | null>(null);
const selected = ref<TtsProvider>("mimo");
const search = ref("");
const busy = ref(false);
const message = ref("");
const player = ref<HTMLAudioElement>();
const playerRegion = ref<HTMLElement>();
const preview = ref<{ url: string; label: string; kind: "官方样音" | "合成试听" }>();
const previewText = ref(TTS_PREVIEW_TEXT);
const previewBusy = ref(false);
const previewMessage = ref("");
let previewRequest: AbortController | undefined;

const config = computed(() => draft.value.providers[selected.value]);
const credential = computed(() => draft.value.credentials[selected.value]);
const keyAvailable = computed(() => !credential.value.clearApiKey &&
  (!!credential.value.apiKey.trim() || !!saved.value?.credentials[selected.value]));
const clonePresets = computed(() => selected.value === "mimo"
  ? MIMO_CLONE_VOICES.filter(voice => saved.value?.mimoCloneVoices?.includes(voice.id))
  : []);
const catalog = computed(() => [...TTS_VOICES[selected.value], ...clonePresets.value]);
const voices = computed(() => catalog.value.filter(voice =>
  `${voice.name} ${voice.id} ${voice.language}`.toLowerCase().includes(search.value.trim().toLowerCase())));
const presetFor = (role: Role) => config.value[`${role}Mode`] === "preset"
  ? catalog.value.find(voice => voice.id === config.value[`${role}Voice`]) : undefined;
const gender = (voice: TtsVoice) => voice.gender === "male" ? "男声" : voice.gender === "female" ? "女声" : "";

function sync(value: TtsSettingsDTO) {
  saved.value = value;
  draft.value = { enabled: value.enabled, provider: value.provider, providers: value.providers, credentials: emptyKeys() };
}

async function load() {
  busy.value = true;
  message.value = "";
  try {
    sync(await api<TtsSettingsDTO>(settingsUrl));
    selected.value = draft.value.provider;
  } catch (error) {
    message.value = error instanceof Error ? error.message : "语音设置加载失败";
  } finally {
    busy.value = false;
  }
}

async function save() {
  busy.value = true;
  message.value = "";
  try {
    sync(await api<TtsSettingsDTO>(settingsUrl, { method: "POST", body: JSON.stringify(draft.value) }));
    message.value = "语音合成设置已保存，重新打开听书即可使用";
  } catch (error) {
    message.value = error instanceof Error ? error.message : "保存失败";
  } finally {
    busy.value = false;
  }
}

function selectMode(role: Role) {
  if (config.value[`${role}Mode`] === "preset" && !presetFor(role)) {
    config.value[`${role}Voice`] = defaultTtsConfig().providers[selected.value][`${role}Voice`];
  }
}

function assignVoice(role: Role, voice: TtsVoice) {
  config.value[`${role}Mode`] = "preset";
  config.value[`${role}Voice`] = voice.id;
}

function stopPreview() {
  previewRequest?.abort();
  previewRequest = undefined;
  previewBusy.value = false;
  previewMessage.value = "";
  player.value?.pause();
  if (preview.value?.kind === "合成试听") URL.revokeObjectURL(preview.value.url);
  preview.value = undefined;
}

async function playPreview(url: string, label: string, kind: "官方样音" | "合成试听") {
  preview.value = { url, label, kind };
  await nextTick();
  const audio = player.value;
  if (!audio || preview.value?.url !== url) return;
  playerRegion.value?.scrollIntoView({ block: "nearest" });
  try { await audio.play(); }
  catch (error) {
    if (preview.value?.url === url && error instanceof DOMException && error.name === "NotAllowedError") {
      previewMessage.value = "请点击播放器上的播放按钮";
    }
  }
}

function previewUnavailable(role: Role) {
  if (!keyAvailable.value) return "合成试听需要 API Key";
  if (selected.value === "mimo" && config.value[`${role}Mode`] === "preset") {
    const clone = mimoCloneVoice(config.value[`${role}Voice`]);
    if (clone && !clonePresets.value.includes(clone)) return "服务器尚未配置此复刻音色的参考音频";
  }
  if (!validTtsVoice(selected.value, config.value[`${role}Mode`], config.value[`${role}Voice`], config.value[`${role}Prompt`])) {
    return "请先填写有效的音色 ID 或设计提示词";
  }
  if (!validTtsHost(selected.value, config.value.apiHost.trim())) return "请先填写有效的百炼 API Host";
  if (!previewText.value.trim()) return "请填写试听文字";
  return "";
}

async function synthesizePreview(input: Pick<TtsPreviewInput, "mode" | "voice" | "prompt">, label: string) {
  stopPreview();
  const controller = new AbortController();
  previewRequest = controller;
  previewBusy.value = true;
  previewMessage.value = `正在合成 ${label}…`;
  const payload: TtsPreviewInput = {
    ...input, provider: selected.value, apiHost: config.value.apiHost,
    apiKey: credential.value.apiKey, text: previewText.value
  };
  try {
    const response = await fetch(`${settingsUrl}/preview`, {
      method: "POST", headers: authHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify(payload), signal: controller.signal, cache: "no-store"
    });
    if (!response.ok) {
      const result = response.headers.get("content-type")?.includes("application/json")
        ? await response.json() as { message?: string } : {};
      throw new Error(result.message || `试听请求失败（HTTP ${response.status}）`);
    }
    const audio = await response.blob();
    if (controller.signal.aborted) return;
    previewMessage.value = "";
    void playPreview(URL.createObjectURL(audio), label, "合成试听");
  } catch (error) {
    if (!controller.signal.aborted) previewMessage.value = error instanceof Error ? error.message : "合成试听失败";
  } finally {
    if (previewRequest === controller) {
      previewBusy.value = false;
      previewRequest = undefined;
    }
  }
}

function previewRole(role: Role) {
  void synthesizePreview({
    mode: config.value[`${role}Mode`], voice: config.value[`${role}Voice`], prompt: config.value[`${role}Prompt`]
  }, presetFor(role)?.name ?? roles[role]);
}

function previewVoice(voice: TtsVoice) {
  if (!voice.previewUrl) {
    void synthesizePreview({ mode: "preset", voice: voice.id, prompt: "" }, voice.name);
    return;
  }
  stopPreview();
  void playPreview(voice.previewUrl, voice.name, "官方样音");
}

watch(selected, () => {
  search.value = "";
  stopPreview();
});
onBeforeUnmount(stopPreview);
onMounted(load);
</script>

<template>
  <section class="tts-settings" aria-label="语音合成设置" :aria-busy="busy">
    <section class="ai-settings-subsection ai-settings-card">
      <div class="ai-section-title">
        <strong>有声书语音合成</strong>
        <small>读者播放到哪一段，就合成哪一段。已有音频可继续收听。</small>
      </div>
    <div class="tts-master-setting">
      <div class="tts-master-copy">
        <strong id="tts-master-label">语音合成总开关</strong>
        <small id="tts-master-hint">开启后，书架上已开启语音合成的有声书会按需生成缺少的音频。关闭后，已有音频仍可播放。</small>
      </div>
      <span class="tts-master-state" aria-hidden="true">{{ saved ? (draft.enabled ? '开启' : '关闭') : '—' }}</span>
      <button class="tts-master-switch" type="button" role="switch" aria-labelledby="tts-master-label" aria-describedby="tts-master-hint"
        :aria-checked="draft.enabled" :disabled="busy || !saved" @click="draft.enabled = !draft.enabled">
        <span aria-hidden="true"></span>
      </button>
      <small v-if="saved && draft.enabled !== saved.enabled" class="tts-master-unsaved" role="status">保存后生效</small>
    </div>
      <label>听书使用的服务
        <select v-model="draft.provider" aria-label="听书使用的服务" :disabled="!saved || busy" @change="selected = draft.provider">
          <option v-for="(label, id) in labels" :key="id" :value="id">{{ label }}</option>
        </select>
      </label>
    </section>

    <section class="ai-settings-subsection ai-settings-card">
      <div class="ai-section-title"><strong>服务与音色</strong></div>
      <nav class="tts-providers" aria-label="配置语音合成服务">
        <button v-for="(label, id) in labels" :key="id" class="mini-btn" type="button"
          :aria-pressed="selected === id" @click="selected = id">
          {{ label }}<small>{{ draft.provider === id ? "听书所用 · " : "" }}{{ saved?.credentials[id] ? "Key 已配置" : "未配置 Key" }}</small>
        </button>
      </nav>

      <fieldset :key="selected" :disabled="!saved || busy" class="tts-fields">
        <div class="tts-key-fields">
          <label>API Key
            <input v-model="credential.apiKey" :aria-label="`${labels[selected]} API Key`" type="password"
              autocomplete="new-password" maxlength="2000" :disabled="credential.clearApiKey"
              :placeholder="saved?.credentials[selected] ? '留空保留已有 Key' : '填写此服务的 API Key'" />
          </label>
          <label v-if="selected === 'qwen'">百炼 API Host
            <input v-model.trim="config.apiHost" maxlength="200" placeholder="dashscope.aliyuncs.com" />
          </label>
        </div>
        <label v-if="saved?.credentials[selected] && !credential.apiKey.trim()" class="check-row">
          <input v-model="credential.clearApiKey" type="checkbox" /> 保存时清除此服务的 API Key
        </label>
        <small class="tts-note">模型 {{ TTS_MODELS[selected] }} · API Key 加密保存</small>

        <div class="tts-roles">
          <section v-for="(title, role) in roles" :key="role" class="tts-role" :aria-label="title">
            <strong>{{ title }}</strong>
            <label v-if="selected !== 'qwen'">音色来源
              <select v-model="config[`${role}Mode`]" :aria-label="`${title}来源`" @change="selectMode(role)">
                <option value="preset">预置音色</option>
                <option v-if="selected === 'mimo'" value="design">文字设计</option>
                <option v-if="selected === 'doubao'" value="custom">自定义音色 ID</option>
              </select>
            </label>
            <label v-if="config[`${role}Mode`] === 'preset'">音色
              <select v-model="config[`${role}Voice`]" :aria-label="title">
                <option v-for="voice in catalog" :key="voice.id" :value="voice.id">{{ voice.name }} · {{ voice.language }}</option>
                <option v-if="selected === 'mimo' && mimoCloneVoice(config[`${role}Voice`]) && !presetFor(role)"
                  :value="config[`${role}Voice`]" disabled>{{ mimoCloneVoice(config[`${role}Voice`])?.name }}（缺少参考音频）</option>
              </select>
            </label>
            <label v-else-if="config[`${role}Mode`] === 'custom'">自定义音色 ID
              <input v-model.trim="config[`${role}Voice`]" maxlength="160" />
            </label>
            <label v-else>音色设计提示词
              <textarea v-model="config[`${role}Prompt`]" rows="3" maxlength="2000" />
            </label>
            <button v-if="config[`${role}Mode`] === 'design'" class="mini-btn" type="button"
              @click="config[`${role}Prompt`] = TTS_PROMPTS[role]">填入提示词示例</button>
            <details v-if="selected === 'doubao'" class="tts-prompt">
              <summary>控制台音色设计草稿</summary>
              <label>设计提示词<textarea v-model="config[`${role}Prompt`]" rows="3" maxlength="2000" /></label>
              <button class="mini-btn" type="button" @click="config[`${role}Prompt`] = TTS_PROMPTS[role]">填入提示词示例</button>
              <small class="tts-note">在豆包控制台制作音色后，可将音色 ID 填回这里。</small>
            </details>
            <button class="mini-btn tts-play" type="button" :aria-label="`合成试听${title}`"
              :disabled="!!previewUnavailable(role) || previewBusy" @click="previewRole(role)"><Headphones :size="15" /> 合成试听</button>
            <small v-if="previewUnavailable(role)" class="tts-note">{{ previewUnavailable(role) }}</small>
          </section>
        </div>
        <label class="tts-preview-text">合成试听文字
          <textarea v-model="previewText" aria-label="合成试听文字" rows="2" :maxlength="TTS_PREVIEW_MAX_LENGTH" />
          <small class="tts-note">最多 {{ TTS_PREVIEW_MAX_LENGTH }} 字。合成使用当前编辑的配置，可能消耗服务额度。</small>
        </label>
      </fieldset>
    </section>

    <section class="ai-settings-subsection ai-settings-card" aria-label="音色库">
      <div class="tts-catalog-heading">
        <div class="ai-section-title">
          <strong>音色库 <small>{{ catalog.length }} 款</small></strong>
          <small>官方样音无需 API Key，可直接试听。</small>
          <small v-if="clonePresets.length">MiMo 复刻预置使用固定参考音频，通过 MiMo API Key 合成试听。</small>
        </div>
        <a :href="TTS_VOICE_SOURCES[selected]" target="_blank" rel="noopener noreferrer">查看官方音色</a>
      </div>
      <div v-if="preview || previewMessage" ref="playerRegion" class="tts-player">
        <div v-if="preview" class="tts-player-title">
          <strong>{{ preview.label }} · {{ preview.kind }}</strong>
          <button class="mini-btn" type="button" aria-label="关闭试听" @click="stopPreview"><X :size="16" /></button>
        </div>
        <audio v-if="preview" :key="preview.url" ref="player" :src="preview.url" controls aria-label="音色试听播放器"
          @error="previewMessage = '音频加载失败，请重试'" />
        <p v-if="previewMessage" role="status" class="tts-note">{{ previewMessage }}</p>
      </div>
      <label>搜索音色
        <input v-model="search" type="search" aria-label="搜索音色" placeholder="输入名称、音色 ID 或语言" />
      </label>
      <ul v-if="voices.length" :key="selected" class="tts-voice-list">
        <li v-for="voice in voices" :key="voice.id" class="tts-voice">
          <div>
            <strong>{{ voice.name }}</strong>
            <small class="tts-note">{{ [gender(voice), voice.language].filter(Boolean).join(" · ") }}</small>
            <code>{{ voice.id }}</code>
          </div>
          <div class="tts-voice-actions">
            <button v-if="voice.previewUrl" class="mini-btn tts-play" type="button"
              :aria-label="`试听 ${voice.name} 官方样音`" @click="previewVoice(voice)"><Play :size="14" /> 官方样音</button>
            <button v-else-if="keyAvailable" class="mini-btn tts-play" type="button"
              :aria-label="`合成试听 ${voice.name}`" :disabled="busy || previewBusy || !previewText.trim() || !validTtsHost(selected, config.apiHost.trim())"
              @click="previewVoice(voice)"><Headphones :size="14" /> 合成试听</button>
            <small v-else class="tts-note">试听需要 API Key</small>
            <button v-for="(title, role) in roles" :key="role" class="mini-btn" type="button"
              :aria-label="`将 ${voice.name} 设为${title}`" :aria-pressed="presetFor(role)?.id === voice.id"
              :disabled="!saved || busy" @click="assignVoice(role, voice)">{{ role === "male" ? "旁白" : "女角" }}</button>
          </div>
        </li>
      </ul>
      <p v-else class="tts-note">没有匹配的音色。</p>
    </section>

    <div class="ai-settings-savebar">
      <p v-if="message" role="status" class="settings-note">{{ message }}</p>
      <button v-if="!saved && !busy" class="mini-btn" type="button" @click="load">重新加载</button>
      <button class="primary-btn" type="button" :disabled="busy || !saved" @click="save">
        {{ busy ? "处理中…" : "保存语音合成设置" }}
      </button>
    </div>
  </section>
</template>

<style scoped>
.tts-master-setting { display: grid; grid-template-columns: minmax(0, 1fr) auto auto; align-items: center; gap: 4px 8px; padding-block: 8px; }
.tts-master-copy { display: grid; gap: 4px; }
.tts-master-state { font-size: 13px; }
.tts-master-switch { display: grid; place-items: center; min-width: 52px; min-height: 44px; cursor: pointer; }
.tts-master-switch:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; border-radius: 24px; }
.tts-master-switch:disabled { opacity: .6; cursor: default; }
.tts-master-switch > span { display: block; position: relative; width: 50px; height: 30px; border-radius: 16px; background: #747780; }
.tts-master-switch > span::after { content: ""; position: absolute; top: 3px; left: 3px; width: 24px; height: 24px; border-radius: 50%; background: #fff; box-shadow: 0 1px 3px #0003; }
.tts-master-switch[aria-checked="true"] > span { background: #21844b; }
.tts-master-switch[aria-checked="true"] > span::after { transform: translateX(20px); }
.tts-master-unsaved { grid-column: 1 / -1; }

.tts-settings, .tts-fields { display: grid; gap: 14px; min-width: 0; }
.tts-fields { border: 0; padding: 0; margin: 0; }
.tts-settings label { display: grid; gap: 6px; min-width: 0; }
.tts-settings .check-row, .tts-settings .tts-play { display: flex; align-items: center; gap: 6px; }
.tts-settings select, .tts-settings input, .tts-settings textarea, .tts-player audio { width: 100%; max-width: 100%; min-width: 0; box-sizing: border-box; }
.tts-settings input[type="checkbox"] { width: auto; }
.tts-key-fields, .tts-roles { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
.tts-key-fields > :only-child { grid-column: 1 / -1; }
.tts-role { display: grid; align-content: start; gap: 9px; min-width: 0; padding: 12px; border: 1px solid #dbe5ea; border-radius: 9px; }
.tts-role button { justify-self: start; }
.tts-prompt { display: grid; }
.tts-prompt > :not(summary) { margin-top: 6px; }
.tts-prompt summary { cursor: pointer; color: #475569; }
.tts-providers, .tts-catalog-heading, .tts-player-title, .tts-voice-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.tts-catalog-heading, .tts-player-title { justify-content: space-between; }
.tts-providers button { display: grid; gap: 3px; text-align: left; }
.tts-settings [aria-pressed="true"] { color: #115e59; background: #e4f5f2; border-color: #82c8bc; }
.tts-note, .tts-voice code { display: block; margin: 0; color: #475569; font-size: 12px; line-height: 1.45; overflow-wrap: anywhere; }
.tts-voice code { font-size: 11px; }
.tts-voice-list { max-height: 24rem; overflow: auto; overscroll-behavior: contain; padding: 0; margin: 0; list-style: none; }
.tts-voice { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: 8px; padding: 9px 3px; border-top: 1px solid #e2e8f0; }
.tts-player { display: grid; gap: 5px; padding: 8px 12px; background: #edf7f6; border: 1px solid #c0e4de; border-radius: 8px; }
.tts-settings .ai-settings-savebar { justify-content: flex-end; }
.tts-settings .ai-settings-savebar p { margin-right: auto; }
@media (max-width: 720px) {
  .tts-key-fields, .tts-roles, .tts-voice { grid-template-columns: minmax(0, 1fr); }
}
</style>
