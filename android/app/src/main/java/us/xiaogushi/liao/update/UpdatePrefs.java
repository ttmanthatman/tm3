package us.xiaogushi.liao.update;

import android.content.Context;
import android.content.SharedPreferences;

/**
 * 更新模块本地状态（SharedPreferences: "app_update"）：
 * <ul>
 *   <li>last_check_ms：上次检查时间（每日自动检查节流）；</li>
 *   <li>auto_enabled：用户“自动检查更新”开关（默认开）；</li>
 *   <li>dl_state：断点下载状态 JSON {url, sha, size, part, versionCode}——
 *       onResume 恢复时据此决定断点续传或删除重下；</li>
 *   <li>pending_apk / pending_manifest：已通过全链校验、等待用户确认安装的 APK 记录。</li>
 * </ul>
 */
final class UpdatePrefs {

    private static final String PREFS_FILE = "app_update";
    private static final String KEY_LAST_CHECK_MS = "last_check_ms";
    private static final String KEY_AUTO_ENABLED = "auto_enabled";
    private static final String KEY_DL_STATE = "dl_state";
    private static final String KEY_PENDING_APK = "pending_apk";
    private static final String KEY_PENDING_MANIFEST = "pending_manifest";

    private final SharedPreferences sp;

    UpdatePrefs(Context context) {
        sp = context.getApplicationContext()
                .getSharedPreferences(PREFS_FILE, Context.MODE_PRIVATE);
    }

    long getLastCheckMs() {
        return sp.getLong(KEY_LAST_CHECK_MS, 0L);
    }

    void setLastCheckMs(long value) {
        sp.edit().putLong(KEY_LAST_CHECK_MS, value).apply();
    }

    boolean isAutoEnabled() {
        return sp.getBoolean(KEY_AUTO_ENABLED, true);
    }

    void setAutoEnabled(boolean value) {
        sp.edit().putBoolean(KEY_AUTO_ENABLED, value).apply();
    }

    /** 断点下载状态 JSON，{@code null} 表示无进行中的下载。 */
    String getDlState() {
        return sp.getString(KEY_DL_STATE, null);
    }

    void setDlState(String json) {
        sp.edit().putString(KEY_DL_STATE, json).apply();
    }

    void clearDlState() {
        sp.edit().remove(KEY_DL_STATE).apply();
    }

    /** 待安装 APK 文件名（位于 cacheDir/updates/ 下）。 */
    String getPendingApk() {
        return sp.getString(KEY_PENDING_APK, null);
    }

    String getPendingManifestJson() {
        return sp.getString(KEY_PENDING_MANIFEST, null);
    }

    void setPending(String apkFileName, String manifestJson) {
        sp.edit()
                .putString(KEY_PENDING_APK, apkFileName)
                .putString(KEY_PENDING_MANIFEST, manifestJson)
                .apply();
    }

    void clearPending() {
        sp.edit().remove(KEY_PENDING_APK).remove(KEY_PENDING_MANIFEST).apply();
    }
}
