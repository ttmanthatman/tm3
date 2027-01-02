<script setup lang="ts">
import { vBackdropClick } from "../../components/ui/backdropClick";
import AndroidApkUpload from "./AndroidApkUpload.vue";
import AndroidMigration from "./AndroidMigration.vue";
import { computed, defineAsyncComponent, ref, watch } from "vue";
import type { ComputedRef, Ref } from "vue";
import {
  Archive,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CircleOff,
  Download,
  RotateCcw,
  Save,
  Trash2,
  Upload,
  Users,
  X
} from "lucide-vue-next";
import type { ChannelDTO, ThemeDTO, UpdateCheckDTO, UpdateStatusDTO, VersionDTO } from "@shared/types";
import { APP_VERSION, RELEASE_DATE, RELEASE_NOTES } from "@shared/release";
import { compactBytes } from "../../time";
import { adminDate } from "./adminFormat";
import AdminDirectory from "./AdminDirectory.vue";
import ThemeStyleUpdate from "./ThemeStyleUpdate.vue";
import AppearanceStudio from "./AppearanceStudio.vue";
import ChannelIcon from "../../components/ui/ChannelIcon.vue";
import TransferProgressBar from "../../components/ui/TransferProgressBar.vue";
import { useChatStore } from "../../store";
import { adminDirectPageSize, adminPageMeta, appearancePageSections, type AdminTools } from "./useAdminTools";

const ZoomSettingsPanel = defineAsyncComponent(() => import("./ZoomSettingsPanel.vue"));
const AdminResourceManager = defineAsyncComponent(() => import("../../components/AdminResourceManager.vue"));
const AdminAccountsPage = defineAsyncComponent(() => import("./AdminAccountsPage.vue"));
const AdminBooksPage = defineAsyncComponent(() => import("./AdminBooksPage.vue"));
const AdminBibleAudioPage = defineAsyncComponent(() => import("./AdminBibleAudioPage.vue"));
const AdminReceptionPage = defineAsyncComponent(() => import("./AdminReceptionPage.vue"));
const WeChatRelayPanel = defineAsyncComponent(() => import("./WeChatRelayPanel.vue"));
const DemoModePanel = defineAsyncComponent(() => import("./DemoModePanel.vue"));

interface AdminReleaseBindings {
  serverVersion: Ref<VersionDTO | null>;
  updateCheck: Ref<UpdateCheckDTO | null>;
  updateStatus: Ref<UpdateStatusDTO | null>;
  updateBusy: Ref<boolean>;
  selectedUpdateBranch: Ref<string>;
  selectedUpdateCommit: Ref<string>;
  checkForUpdates: () => Promise<void>;
  startServerUpdate: () => Promise<void>;
  releaseHistory: Ref<Array<{ version: string; date: string; notes: readonly string[] }>>;
  releaseDeveloper: ComputedRef<string>;
}

interface AdminPanelActions {
  startMessageSelectionMode: () => Promise<void>;
  openAdminChannelMembers: (channel: ChannelDTO) => Promise<void>;
  wallpaperUrl: (path?: string | null) => string;
  themeSwatchStyle: (theme: ThemeDTO) => { background: string };
}


const props = defineProps<{
  tools: AdminTools;
  release: AdminReleaseBindings;
  actions: AdminPanelActions;
}>();

const store = useChatStore();

const {
  adminPage,
  adminPageLoading,
  adminPageError,
  adminMsg,
  noticeText,
  adminChannelRows,
  adminDirectConversations,
  adminDirectTotal,
  adminDirectPage,
  adminDirectQuery,
  adminDirectPageCount,
  adminSelectedChannel,
  channelEdits,
  adminAttachments,
  adminAttachmentsLoading,
  adminAttachmentsError,
  adminBackups,
  adminBackupBusy,
  dataChannelFilter,
  adminAppearancePages,
  selectedDefaultTheme,
  appearanceSaveBusy,
  themePackBusy,
  activeAdminPageMeta,
  appearancePreviewOpen,
  appearanceHasDraftChanges,
  saveNotice,
  openAdminPage,
  openAdminChannelDetail,
  returnFromAdminPage,
  searchDirectConversations,
  changeDirectConversationPage,
  loadAdminAttachments,
  loadAdminBackups,
  clearAdminMessages,
  deleteAdminAttachments,
  deleteAllAdminAttachments,
  createAdminBackup,
  deleteAdminBackup,
  compressAdminAttachments,
  downloadAdminFile,
  adminDownloadTransfer,
  cancelAdminDownload,
  importAdminFile,
  closeAdminPanel,
  updateChannel,
  uploadChannelIcon,
  deleteChannel,
  deleteDirectConversation,
  adminDateTime,
  directConversationLabel,
  directConversationActivity,
  saveLoginAppearance
} = props.tools;

const {
  serverVersion,
  updateCheck,
  updateStatus,
  updateBusy,
  selectedUpdateBranch,
  selectedUpdateCommit,
  checkForUpdates,
  startServerUpdate,
  releaseHistory,
  releaseDeveloper
} = props.release;

const updateProgress = computed(() => Math.min(100, Math.max(0, Number(updateStatus.value?.progress || 0))));
const updateStateText = computed(() => {
  const state = updateStatus.value?.state || "idle";
  if (state === "running") return "更新中";
  if (state === "complete") return "已完成";
  if (state === "failed") return "更新失败";
  return "未开始";
});
const updateRestartModeLabel = computed(() => {
  const mode = updateCheck.value?.restartMode || serverVersion.value?.update?.restartMode || "";
  if (mode === "pm2") return "PM2 自动重启";
  if (mode === "command") return "自定义命令重启";
  if (mode === "none") return "更新后需手动重启";
  return mode ? `重启方式：${mode}` : "自动重启";
});
const updateStartDisabled = computed(() => {
  if (updateBusy.value || updateStatus.value?.state === "running" || !updateCheck.value) return true;
  if (updateCheck.value.updateAvailable) return false;
  const selected = selectedUpdateCommit.value;
  if (!selected) return true;
  if (updateCheck.value.currentCommit) return selected === updateCheck.value.currentCommit;
  return selected === updateCheck.value.latestCommit?.sha;
});
const currentBuildLabel = computed(() => {
  const sha = updateCheck.value?.currentCommit ?? serverVersion.value?.commit;
  if (!sha) return "";
  const at = updateCheck.value?.currentCommittedAt ?? serverVersion.value?.committedAt;
  return at ? `${sha.slice(0, 7)} · ${adminDate(at)}` : sha.slice(0, 7);
});

const { startMessageSelectionMode, openAdminChannelMembers } = props.actions;
const inAppearance = computed(() => adminAppearancePages.has(adminPage.value));
const adminBody = ref<HTMLElement | null>(null);
watch(appearanceHasDraftChanges, dirty => { if (dirty) adminMsg.value = ""; });
watch([adminPage, appearancePreviewOpen], () => { adminBody.value?.scrollTo(0, 0); }, { flush: "post" });
</script>

<template>
    <section class="modal-shell" role="dialog" aria-modal="true" aria-label="管理面板" v-backdrop-click="closeAdminPanel">
      <div class="admin-modal" :class="{ 'studio-open': inAppearance }">
        <header class="modal-head admin-page-head">
          <button v-if="adminPage !== 'home'" class="icon-btn" @click="returnFromAdminPage" aria-label="返回上一级"><ChevronLeft :size="21" /></button>
          <div class="admin-page-heading"><h2>{{ inAppearance ? "外观与体验" : activeAdminPageMeta.title }}</h2></div>
          <button class="icon-btn" @click="closeAdminPanel" aria-label="关闭管理"><X :size="20" /></button>
        </header>
        <nav v-if="inAppearance" class="studio-nav" aria-label="外观设置分区">
          <button v-for="(_, page) in appearancePageSections" :key="page" :aria-current="page === adminPage ? 'page' : undefined" @click="openAdminPage(page)">{{ adminPageMeta[page].title }}</button>
        </nav>

        <div ref="adminBody" class="admin-body">
          <div v-if="adminPageLoading" class="admin-page-state" role="status"><span class="loading-dot"></span>正在加载...</div>
          <div v-else-if="adminPageError" class="admin-page-state error" role="alert">
            <CircleOff :size="20" />
            <span>{{ adminPageError }}</span>
            <button class="mini-btn secondary" @click="openAdminPage(adminPage)">重试</button>
          </div>

          <AdminDirectory v-else-if="adminPage === 'home' || adminPage === 'data'" :data-only="adminPage === 'data'" :demo-available="serverVersion?.demo?.available" :theme="selectedDefaultTheme" @open="openAdminPage" />
          <ZoomSettingsPanel class="admin-page-section" v-else-if="adminPage === 'zoom'" />

          <section v-else-if="adminPage === 'pin'" class="form-grid admin-page-section">
            <label for="admin-notice">当前频道置顶公告</label>
            <textarea id="admin-notice" v-model="noticeText" rows="4" placeholder="留空并保存可撤下置顶公告"></textarea>
            <button class="primary-btn" @click="saveNotice">保存置顶</button>
          </section>

          <AdminAccountsPage v-else-if="adminPage === 'users'" @message="adminMsg = $event" />

          <AdminReceptionPage class="admin-page-section" v-else-if="adminPage === 'reception'" />

          <section v-else-if="adminPage === 'channels'" class="admin-page-section channel-history-page">
            <div class="admin-section-heading">
              <div><strong>正式频道</strong></div>
              <span>{{ adminChannelRows.length }} 个</span>
            </div>
            <div class="admin-object-list">
              <button v-for="channel in adminChannelRows" :key="channel.id" class="admin-object-row" @click="openAdminChannelDetail(channel)">
                <span class="channel-icon-admin"><ChannelIcon :icon="channel.icon" :kind="channel.kind" /></span>
                <span class="admin-object-main"><b>{{ channel.name }}</b><small>{{ channel.isPrivate ? '私密频道' : '公开频道' }} · {{ channel.memberCount }} 人 · {{ channel.messageCount }} 条消息</small></span>
                <span v-if="channel.isDefault" class="admin-status-pill">默认</span>
                <ChevronRight :size="19" />
              </button>
              <p v-if="!adminChannelRows.length" class="empty-note">还没有正式频道</p>
            </div>

            <div class="admin-section-heading direct-history-heading">
              <div><strong>私聊历史</strong><small>保留的历史会话不再作为频道；可在这里查找和永久删除。</small></div>
              <span>{{ adminDirectTotal }} 个</span>
            </div>
            <form class="admin-search-row" @submit.prevent="searchDirectConversations">
              <input v-model="adminDirectQuery" maxlength="80" placeholder="搜索私聊参与者" aria-label="搜索私聊历史" />
              <button class="mini-btn secondary" type="submit">搜索</button>
            </form>
            <div class="admin-object-list direct-history-list">
              <article v-for="conversation in adminDirectConversations" :key="conversation.id" class="admin-object-row direct-history-row">
                <span class="admin-entry-icon"><Archive :size="20" /></span>
                <span class="admin-object-main">
                  <b>{{ directConversationLabel(conversation) }}</b>
                  <small>{{ conversation.messageCount }} 条消息 · {{ conversation.memberCount }} 位参与者 · 最后活动 {{ directConversationActivity(conversation) }}</small>
                </span>
                <button class="mini-btn danger-action" @click="deleteDirectConversation(conversation)"><Trash2 :size="15" />删除历史</button>
              </article>
              <p v-if="!adminDirectConversations.length" class="empty-note">{{ adminDirectQuery ? '没有匹配的私聊历史' : '还没有私聊历史' }}</p>
            </div>
            <div v-if="adminDirectTotal > adminDirectPageSize" class="admin-pagination">
              <button class="mini-btn secondary" :disabled="adminDirectPage <= 1" @click="changeDirectConversationPage(-1)">上一页</button>
              <span>第 {{ adminDirectPage }} / {{ adminDirectPageCount }} 页</span>
              <button class="mini-btn secondary" :disabled="adminDirectPage >= adminDirectPageCount" @click="changeDirectConversationPage(1)">下一页</button>
            </div>
          </section>

          <section v-else-if="adminPage === 'channelDetail' && adminSelectedChannel && channelEdits[adminSelectedChannel.id]" class="form-grid admin-page-section channel-detail-page">
            <label>频道图标</label>
            <label class="channel-detail-icon" :class="{ 'upload-icon-trigger': adminSelectedChannel.kind !== 'music' }" :aria-label="adminSelectedChannel.kind === 'music' ? '音乐频道系统图标' : `上传 ${adminSelectedChannel.name} 的频道图标`" :title="adminSelectedChannel.kind === 'music' ? '系统频道' : '点击上传图标'">
              <ChannelIcon :icon="adminSelectedChannel.icon" :kind="adminSelectedChannel.kind" />
              <span>{{ adminSelectedChannel.kind === "music" ? "系统频道" : "点击更换图标" }}</span>
              <input v-if="adminSelectedChannel.kind !== 'music'" class="hidden" type="file" accept="image/*" @change="uploadChannelIcon(adminSelectedChannel, $event)" />
            </label>
            <label for="admin-channel-name">频道名称</label>
            <input id="admin-channel-name" v-model="channelEdits[adminSelectedChannel.id].name" maxlength="80" :disabled="adminSelectedChannel.kind === 'music'" />
            <label for="admin-channel-description">频道描述</label>
            <textarea id="admin-channel-description" v-model="channelEdits[adminSelectedChannel.id].description" maxlength="255" rows="3" :disabled="adminSelectedChannel.kind === 'music'"></textarea>
            <label class="check-row check-row-inline">
              <input v-model="channelEdits[adminSelectedChannel.id].useListColor" type="checkbox" />
              <span>自定义频道列表底色</span>
            </label>
            <label v-if="channelEdits[adminSelectedChannel.id].useListColor" class="channel-list-color-field">
              <span>列表底色</span>
              <input v-model="channelEdits[adminSelectedChannel.id].listColor" type="color" aria-label="频道列表底色" />
              <code>{{ channelEdits[adminSelectedChannel.id].listColor }}</code>
            </label>
            <div class="channel-detail-summary">
              <span>{{ adminSelectedChannel.isPrivate ? '私密频道' : '公开频道' }}</span>
              <span>{{ adminSelectedChannel.memberCount }} 位成员</span>
              <span>{{ adminSelectedChannel.messageCount }} 条消息</span>
            </div>
            <div class="channel-detail-actions">
              <button class="primary-btn" @click="updateChannel(adminSelectedChannel)"><Save :size="15" />保存修改</button>
              <button v-if="adminSelectedChannel.kind !== 'music'" class="mini-btn secondary" @click="openAdminChannelMembers(adminSelectedChannel)"><Users :size="15" />管理成员</button>
              <button v-if="adminSelectedChannel.kind !== 'music' && !adminSelectedChannel.isDefault" class="mini-btn danger-action" @click="deleteChannel(adminSelectedChannel)"><Trash2 :size="15" />删除频道</button>
            </div>
            <p v-if="adminSelectedChannel.kind === 'music'" class="settings-note">音乐频道的名称和图标由系统维护；列表底色仍可自定义。</p>
          </section>

          <AppearanceStudio v-else-if="inAppearance" :tools="tools" :theme-swatch-style="actions.themeSwatchStyle" />

          <section v-else-if="adminPage === 'backups'" class="form-grid admin-page-section">
            <div class="admin-inline-card backup-card">
              <div>
                <strong>备份全部数据和程序</strong>
                <small>生成 ZIP 后会自动下载。备份包含聊天/用户导出、storage 数据、源码、配置和静态资源，不包含依赖目录、Git 元数据和已有备份。</small>
              </div>
              <button class="primary-btn" :disabled="adminBackupBusy || !!adminDownloadTransfer" @click="createAdminBackup">
                <Download :size="16" />{{ adminBackupBusy ? "备份中" : "一键备份并下载" }}
              </button>
            </div>
            <div v-if="adminDownloadTransfer" class="admin-download-progress" role="status">
              <TransferProgressBar
                :label="adminDownloadTransfer.label"
                :loaded="adminDownloadTransfer.loaded"
                :total="adminDownloadTransfer.total"
                :percent="adminDownloadTransfer.percent"
              />
              <button class="mini-btn secondary" type="button" @click="cancelAdminDownload">取消</button>
            </div>
            <div class="data-toolbar data-toolbar-compact">
              <button class="mini-btn secondary" :disabled="adminBackupBusy" @click="loadAdminBackups"><RotateCcw :size="15" />刷新备份</button>
            </div>
            <div class="admin-data-list backup-list">
              <article v-for="backup in adminBackups" :key="backup.fileName" class="admin-data-row backup-row">
                <div class="admin-data-main">
                  <strong>{{ backup.fileName }}</strong>
                  <small>{{ compactBytes(backup.size) }} · {{ adminDateTime(backup.createdAt) }}</small>
                </div>
                <div class="backup-actions">
                  <button class="mini-btn secondary" :disabled="!!adminDownloadTransfer" @click="downloadAdminFile(backup.url, backup.fileName)"><Download :size="15" />下载</button>
                  <button class="mini-btn danger-action" @click="deleteAdminBackup(backup)"><Trash2 :size="15" />删除</button>
                </div>
              </article>
              <p v-if="!adminBackups.length" class="empty-note">还没有完整备份</p>
            </div>
            <label>聊天数据</label>
            <div class="action-grid">
              <button class="primary-btn" :disabled="!!adminDownloadTransfer" @click="downloadAdminFile('/api/admin/export/chat', 'team-chat-data.zip')"><Download :size="16" />导出聊天</button>
              <label class="mini-btn secondary">
                <Upload :size="16" />导入聊天
                <input class="hidden" type="file" accept="application/zip,.zip,application/json,.json" @change="importAdminFile('/api/admin/import/chat', $event)" />
              </label>
            </div>
            <label>用户数据</label>
            <div class="action-grid">
              <button class="primary-btn" :disabled="!!adminDownloadTransfer" @click="downloadAdminFile('/api/admin/export/users', 'liao-users.zip')"><Download :size="16" />导出用户</button>
              <label class="mini-btn secondary">
                <Upload :size="16" />导入用户
                <input class="hidden" type="file" accept="application/zip,.zip,application/json,.json" @change="importAdminFile('/api/admin/import/users', $event)" />
              </label>
            </div>
          </section>

          <section v-else-if="adminPage === 'messages'" class="form-grid admin-page-section">
            <div class="admin-inline-card">
              <div>
                <strong>在主聊天界面多选删除</strong>
                <small>回到当前频道后，可以按真实上下文选择多条消息并一次删除。</small>
              </div>
              <button class="primary-btn" @click="startMessageSelectionMode"><CheckCircle2 :size="16" />进入多选</button>
            </div>
            <div class="data-toolbar data-toolbar-compact">
              <select v-model.number="dataChannelFilter" aria-label="筛选频道">
                <option :value="0">全部频道</option>
                <option v-for="channel in store.channels" :key="channel.id" :value="channel.id">{{ channel.name }}</option>
              </select>
              <button class="mini-btn danger-action" :disabled="!dataChannelFilter" @click="clearAdminMessages(dataChannelFilter)"><Trash2 :size="15" />清空当前频道</button>
              <button class="mini-btn danger-action" @click="clearAdminMessages(0)"><Trash2 :size="15" />清空全部记录</button>
            </div>
          </section>

          <section v-else-if="adminPage === 'resources'" class="admin-page-section">
            <AdminResourceManager
              :attachments="adminAttachments"
              :loading="adminAttachmentsLoading"
              :error="adminAttachmentsError"
              @refresh="loadAdminAttachments"
              @compress="compressAdminAttachments"
              @delete="deleteAdminAttachments"
              @delete-all="deleteAllAdminAttachments"
            />
          </section>

          <AdminBooksPage class="admin-page-section" v-else-if="adminPage === 'books'" @message="adminMsg = $event" />

          <AdminBibleAudioPage class="admin-page-section" v-else-if="adminPage === 'bibleAudio'" @message="adminMsg = $event" />

          <WeChatRelayPanel class="admin-page-section" v-else-if="adminPage === 'wechatRelay'" />

          <DemoModePanel class="admin-page-section" v-else-if="adminPage === 'demo'" />

          <section v-else-if="adminPage === 'release'" class="release-panel admin-page-section">
            <div class="release-head">
              <span>当前版本</span>
              <strong>v{{ APP_VERSION }}</strong>
              <small>{{ RELEASE_DATE }}<template v-if="currentBuildLabel"> · {{ currentBuildLabel }}</template> · 开发者：{{ releaseDeveloper }}</small>
            </div>
            <div class="release-update-card">
              <div>
                <b>GitHub 更新</b>
                <small>
                  当前 v{{ updateCheck?.current || APP_VERSION }}<template v-if="currentBuildLabel">（{{ currentBuildLabel }}）</template>
                  <template v-if="updateCheck"> · GitHub v{{ updateCheck.latest }}<template v-if="updateCheck.latestCommit">（{{ updateCheck.latestCommit.short }} · {{ adminDate(updateCheck.latestCommit.committedAt) }}）</template></template>
                </small>
                <small v-if="updateCheck || serverVersion?.update">
                  {{ updateCheck?.repo || serverVersion?.update?.repoUrl || "GitHub 仓库" }} · {{ updateRestartModeLabel }}
                </small>
              </div>
              <div class="release-update-actions">
                <label>
                  <span>更新分支</span>
                  <select v-model="selectedUpdateBranch" :disabled="updateBusy || !updateCheck" @change="checkForUpdates">
                    <option v-for="branch in updateCheck?.branches || []" :key="branch" :value="branch">{{ branch }}</option>
                  </select>
                </label>
                <label v-if="updateCheck?.commits?.length">
                  <span>目标提交</span>
                  <select v-model="selectedUpdateCommit" :disabled="updateBusy">
                    <option v-for="commit in updateCheck.commits" :key="commit.sha" :value="commit.sha">{{ commit.short }} · {{ adminDate(commit.committedAt) }} · {{ commit.message }}</option>
                  </select>
                </label>
                <button class="mini-btn secondary" :disabled="updateBusy" @click="checkForUpdates"><RotateCcw :size="15" />检查</button>
                <button class="mini-btn" :disabled="updateStartDisabled" @click="startServerUpdate">更新</button>
              </div>
              <div class="update-progress">
                <span :style="{ width: `${updateProgress}%` }"></span>
              </div>
              <small>{{ updateStateText }} · {{ updateStatus?.detail || "等待检查" }}</small>
              <ol v-if="updateStatus?.log.length" class="update-log">
                <li v-for="line in updateStatus.log.slice(-8)" :key="line">{{ line }}</li>
              </ol>
            </div>
            <ThemeStyleUpdate :branch="selectedUpdateBranch" :commit="selectedUpdateCommit" :disabled="updateBusy || updateStatus?.state === 'running'" />
            <AndroidApkUpload />
            <AndroidMigration />
            <div class="release-current">
              <b>本次更新</b>
              <ol>
                <li v-for="note in RELEASE_NOTES" :key="note">{{ note }}</li>
              </ol>
            </div>
            <div class="release-history">
              <article v-for="release in releaseHistory" :key="release.version" class="release-entry">
                <h3>v{{ release.version }} <small>{{ release.date }}</small></h3>
                <ol>
                  <li v-for="note in release.notes" :key="note">{{ note }}</li>
                </ol>
              </article>
            </div>
          </section>
        </div>
        <footer v-if="inAppearance" class="studio-footer">
          <span role="status" :class="{ dirty: appearanceHasDraftChanges }">{{ adminMsg || (appearanceHasDraftChanges ? "有未保存的更改" : "已保存") }}</span>
          <button type="button" class="mini-btn secondary view-toggle" :aria-pressed="appearancePreviewOpen" @click="appearancePreviewOpen = !appearancePreviewOpen">{{ appearancePreviewOpen ? "返回编辑" : "查看预览" }}</button>
          <button class="primary-btn" :disabled="!appearanceHasDraftChanges || appearanceSaveBusy || themePackBusy" @click="saveLoginAppearance"><Save :size="15" />{{ appearanceSaveBusy ? "保存中…" : "保存外观" }}</button>
        </footer>
        <footer v-else-if="adminMsg" class="admin-msg" role="status" aria-live="polite">{{ adminMsg }}</footer>
      </div>
    </section>
</template>

<style scoped>
.admin-modal { width: min(1060px,100%); background: #fff; border-radius: 12px; }
.admin-modal.studio-open { grid-template-rows: auto auto minmax(0,1fr) auto; }
.admin-page-head { padding-inline: 20px; }
.admin-page-heading h2 { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; margin: 0; font: 650 23px/1.3 "Songti SC","STSong",serif; color: #263e30; }
.studio-nav { display: flex; gap: 16px; padding: 0 32px; border-bottom: 1px solid #dce4dc; overflow-x: auto; }
.studio-nav button { flex: none; padding: 11px 2px; color: #5d6a61; border-bottom: 2px solid transparent; font-size: 14px; }
.studio-nav button[aria-current] { color: #25583a; border-color: #427552; font-weight: 650; }
.studio-footer { display: flex; align-items: center; gap: 10px; padding: 10px 28px; border-top: 1px solid #d8dfd6; background: #f7f9f5; }
.studio-footer > span { flex: 1; min-width: 0; font-size: 13px; color: #526558; overflow-wrap: anywhere; }
.studio-footer .dirty { color: #835000; }
.studio-footer .primary-btn { width: auto; }
.studio-footer .view-toggle { display: none; }
@media (max-width: 760px) {
  .admin-page-head { padding-inline: 10px; }
  .admin-page-heading h2 { font-size: 20px; }
  .studio-nav { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); padding: 2px 10px 0; gap: 2px; }
  .studio-nav button { padding: 7px 0; font-size: 13px; }
  .studio-nav button[aria-current] { background: #eaf1e9; }
  .studio-footer { padding: 8px 12px; gap: 6px; }
  .studio-footer .view-toggle { display: inline-flex; }
}

.admin-download-progress :deep(.transfer-progress) {
  width: 100%;
}

.admin-download-progress {
  grid-column: 1 / -1;
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: 12px;
  padding: 12px;
  border: 1px solid var(--line);
  border-radius: 10px;
  background: #f8fafc;
}
</style>
