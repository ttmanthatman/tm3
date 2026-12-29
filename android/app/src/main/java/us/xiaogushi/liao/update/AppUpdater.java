package us.xiaogushi.liao.update;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.net.ConnectivityManager;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.view.Gravity;
import android.widget.CheckBox;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;

import androidx.appcompat.app.AlertDialog;
import androidx.core.content.FileProvider;

import java.io.File;
import java.lang.ref.WeakReference;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;

import us.xiaogushi.liao.BuildConfig;

/**
 * APK 自动升级模块入口（「畅聊吧」）。
 *
 * <h3>公开 API</h3>
 * <ul>
 *   <li>{@code new AppUpdater(Activity)}：构造（Activity 弱引用持有，防泄漏）；</li>
 *   <li>{@link #autoCheck()}：手动/策略触发一次检查（含 UI 反馈）；</li>
 *   <li>{@link #showSettings()}：更新设置对话框（当前版本、自动更新开关、
 *       「立即检查」、更新服务器配置状态——不回显密钥）；</li>
 *   <li>{@link #onResume()}：Activity.onResume 转发——距今 ≥24h 触发一次静默检查、
 *       恢复断点分片、继续待安装流程；</li>
 *   <li>{@link #close()}：取消后台任务、关闭对话框、置空回调，防 Activity 泄漏。</li>
 * </ul>
 *
 * <h3>流程</h3>
 * 检查（UPDATE_URL 拉清单 → UPDATE_KEY 验签 → 版本比较）→ 网络判定
 * （非计费网络自动预下载；移动网络仅提醒）→ 下载（cacheDir/updates/ 随机名 .part，
 * 流式 SHA-256 + 字节数 + Range 断点续传）→ APK 级校验（包名/版本/签名证书一致性）
 * → 原子重命名 .apk → 用户确认对话框 → FileProvider content URI + ACTION_VIEW 安装。
 *
 * <h3>线程模型</h3>
 * 网络/IO 全部在单线程 {@link ExecutorService}；UI 回调经 {@link Handler}（主线程）
 * + {@link WeakReference}&lt;Activity&gt; 投递，Activity 为 null / finishing /
 * destroyed / 已 close 时一律丢弃。
 *
 * <p>接入方式与服务器端契约见 docs/android.md。</p>
 */
public class AppUpdater {

    private static final long DAY_MS = 24L * 60 * 60 * 1000;
    private static final int MANIFEST_MAX_BYTES = 1 << 20; // 1 MiB
    private static final String PART_SUFFIX = ".part";

    private final WeakReference<Activity> activityRef;
    private final Context appContext;
    private final UpdatePrefs prefs;
    private final ExecutorService io;
    private final Handler mainHandler;
    private final AtomicBoolean busy = new AtomicBoolean(false);

    private volatile boolean closed = false;
    private volatile AtomicBoolean currentOp = null; // 当前后台任务取消标志

    // 下载进度对话框控件（仅主线程访问）
    private AlertDialog currentDialog;
    private ProgressBar downloadProgress;
    private TextView downloadPercent;

    public AppUpdater(Activity activity) {
        activityRef = new WeakReference<>(activity);
        appContext = activity.getApplicationContext();
        prefs = new UpdatePrefs(appContext);
        io = Executors.newSingleThreadExecutor(r -> {
            Thread t = new Thread(r, "app-updater");
            t.setDaemon(true);
            return t;
        });
        mainHandler = new Handler(Looper.getMainLooper());
    }

    // ---------------------------------------------------------------- 公开 API

    /** 手动（或策略）触发一次检查，带 UI 反馈。 */
    public void autoCheck() {
        if (!closed) {
            performCheck(true);
        }
    }

    /** 更新设置对话框。 */
    public void showSettings() {
        runOnUi(this::openSettingsDialog);
    }

    /** Activity.onResume 转发：待安装续办 + 残留分片清理 + 每日静默检查。 */
    public void onResume() {
        runOnUi(this::handleResume);
    }

    /** 取消后台任务、关闭对话框、释放引用。 */
    public void close() {
        closed = true;
        AtomicBoolean op = currentOp;
        if (op != null) {
            op.set(true);
        }
        io.shutdownNow();
        if (Looper.myLooper() == Looper.getMainLooper()) {
            dismissCurrentDialog();
        } else {
            mainHandler.post(this::dismissCurrentDialog);
        }
        activityRef.clear();
    }

    // ---------------------------------------------------------------- resume 流程

    private boolean returningFromSettings;
    private void handleResume() {
        if (closed) {
            return;
        }
        if (prefs.getPendingApk() != null) {
            try {
                UpdateManifest saved = UpdateManifest.fromJson(prefs.getPendingManifestJson());
                if (saved.versionCode <= getInstalledVersionCode()) cleanupPending();
            } catch (Exception invalid) { cleanupPending(); }
        }
        if (returningFromSettings) {
            returningFromSettings = false;
            resumePendingInstall();
        }
        cleanupOrphanFiles();
        if (!isBlank(channel()) && !isBlank(BuildConfig.UPDATE_KEY) && prefs.isAutoEnabled()
                && System.currentTimeMillis() - prefs.getLastCheckMs() >= DAY_MS) {
            performCheck(false);
        }
    }

    /** 已通过全链校验、等待安装的 APK：重新弹确认框（授权「未知应用」返回后也会走到这里）。 */
    private void resumePendingInstall() {
        String apkName = prefs.getPendingApk();
        if (apkName == null) {
            return;
        }
        UpdateManifest manifest = null;
        try {
            manifest = UpdateManifest.fromJson(prefs.getPendingManifestJson());
        } catch (Exception ignored) {
            // 记录损坏 → 清理
        }
        if (manifest == null) {
            cleanupPending();
            return;
        }
        if (!UpdateVersions.isNewer(manifest.versionCode, getInstalledVersionCode())) {
            cleanupPending(); // 已装上（或更高）→ 清理记录与文件
            toast("已是最新版本");
            return;
        }
        File apk = new File(getUpdatesDir(), apkName);
        if (!apk.isFile()) {
            prefs.clearPending();
            return;
        }
        confirmInstall(manifest, apk);
    }

    /** 清理 updates/ 目录中不被断点状态或待安装记录引用的 .part/.apk 残留。 */
    private void cleanupOrphanFiles() {
        File dir = getUpdatesDir();
        File[] files = dir.listFiles();
        if (files == null) {
            return;
        }
        String dlPart = null;
        String stateJson = prefs.getDlState();
        if (stateJson != null) {
            try {
                Object part = UpdateManifest.castMap(UpdateJson.parse(stateJson)).get("part");
                if (part instanceof String) {
                    dlPart = (String) part;
                }
            } catch (Exception ignored) {
            }
        }
        String pendingApk = prefs.getPendingApk();
        for (File f : files) {
            String name = f.getName();
            if (name.equals(dlPart) || name.equals(pendingApk)) {
                continue;
            }
            if (name.endsWith(PART_SUFFIX) || name.endsWith(".apk")) {
                f.delete();
            }
        }
    }

    private void cleanupPending() {
        String apkName = prefs.getPendingApk();
        if (apkName != null) {
            new File(getUpdatesDir(), apkName).delete();
        }
        prefs.clearPending();
    }

    // ---------------------------------------------------------------- 检查流程

    private void performCheck(final boolean interactive) {
        if (closed) {
            return;
        }
        if (!busy.compareAndSet(false, true)) {
            if (interactive) {
                toast("更新检查已在进行中");
            }
            return;
        }
        prefs.setLastCheckMs(System.currentTimeMillis()); // 无论成败，本次周期内不再自动检查

        final String updateUrl = channel();
        final String updateKey = BuildConfig.UPDATE_KEY;
        if (isBlank(updateUrl) || isBlank(updateKey)) {
            busy.set(false);
            runOnUi(() -> {
                if (interactive) {
                    alert("更新服务未配置", "请在升级通道中填写独立清单地址。");
                } else {
                    toast("更新服务未配置");
                }
            });
            return;
        }
        String urlErr = UpdateUrls.checkDownloadUrl(updateUrl);
        if (urlErr != null) {
            busy.set(false);
            runOnUi(() -> {
                if (interactive) {
                    alert("更新服务未配置", "更新服务地址被拒绝：" + urlErr);
                } else {
                    toast("更新服务地址不安全");
                }
            });
            return;
        }

        if (interactive) {
            showCheckSpinner();
        }
        final AtomicBoolean op = new AtomicBoolean(false);
        currentOp = op;
        io.execute(() -> {
            CheckOutcome outcome = doCheck(updateUrl, updateKey, op);
            runOnUi(() -> {
                currentOp = null;
                busy.set(false);
                if (closed || op.get()) {
                    return; // 已取消/已关闭 → 丢弃结果
                }
                if (interactive) {
                    dismissCurrentDialog(); // 关掉“正在检查”转圈
                }
                handleCheckOutcome(outcome, interactive);
            });
        });
    }

    /** 在 IO 线程执行：拉取 + 验签 + 解析 + 版本比较。永不抛出。 */
    private CheckOutcome doCheck(String updateUrl, String updateKeyB64, AtomicBoolean op) {
        try {
            String body = UpdateDownloader.fetchText(updateUrl, MANIFEST_MAX_BYTES, op);
            Map<String, Object> map = UpdateManifest.castMap(UpdateJson.parse(body));
            String sig = UpdateManifest.extractSig(map);
            byte[] canonical = UpdateManifest.canonicalWithoutSig(map);
            java.security.PublicKey publicKey = UpdateCrypto.loadSpkiPublicKey(updateKeyB64);
            if (!UpdateCrypto.verifySha256Rsa(canonical, sig, publicKey)) {
                return CheckOutcome.fail("清单签名校验失败，已拒绝本次更新");
            }
            UpdateManifest manifest = UpdateManifest.fromMap(map);
            if (!BuildConfig.APPLICATION_ID.equals(manifest.packageName)) {
                return CheckOutcome.fail("清单 packageName 不匹配："
                        + manifest.packageName + "（期望 " + BuildConfig.APPLICATION_ID + "）");
            }
            if (!UpdateVersions.isNewer(manifest.versionCode, getInstalledVersionCode())) {
                return CheckOutcome.upToDate();
            }
            return CheckOutcome.update(manifest);
        } catch (Exception e) {
            return CheckOutcome.fail(safeMessage(e));
        }
    }

    private void handleCheckOutcome(CheckOutcome outcome, boolean interactive) {
        if (closed) {
            return;
        }
        if (outcome.error != null) {
            if (interactive) {
                alert("检查更新失败", outcome.error);
            } else {
                android.util.Log.i("AppUpdater","Automatic update deferred");
            }
            return;
        }
        if (outcome.manifest == null) { // 已是最新
            if (interactive) {
                alert("检查更新", "已是最新版本 v" + getInstalledVersionName()
                        + "（build " + getInstalledVersionCode() + "）");
            }
            return;
        }
        UpdateManifest manifest = outcome.manifest;

        // 已下载好待装的同版本 → 直接进确认安装
        File pending = findPendingApkFor(manifest);
        if (pending != null) {
            confirmInstall(manifest, pending);
            return;
        }

        boolean metered = isActiveNetworkMetered();
        if (metered) {
            // 移动/计费网络：不自动下载，只提醒
            String msg = "新版本 v" + manifest.versionName + "（build " + manifest.versionCode + "）\n"
                    + "大小：" + humanSize(manifest.apkSize)
                    + "\n\n当前为移动网络，未自动下载。可立即下载，或连接 WiFi 后再检查。";
            showAlertWithActions("发现新版本", msg, "立即下载", () -> startDownload(manifest, 1), "稍后");
        } else {
            startDownload(manifest, 1);
        }
    }

    private File findPendingApkFor(UpdateManifest manifest) {
        String apkName = prefs.getPendingApk();
        if (apkName == null) {
            return null;
        }
        try {
            UpdateManifest pending = UpdateManifest.fromJson(prefs.getPendingManifestJson());
            if (pending.versionCode == manifest.versionCode
                    && pending.apkSha256.equalsIgnoreCase(manifest.apkSha256)) {
                File apk = new File(getUpdatesDir(), apkName);
                if (apk.isFile()) {
                    return apk;
                }
            }
        } catch (Exception ignored) {
        }
        return null;
    }

    // ---------------------------------------------------------------- 下载流程

    private void startDownload(final UpdateManifest manifest, final int attempt) {
        if (closed) {
            return;
        }
        if (!busy.compareAndSet(false, true)) {
            toast("已有更新任务进行中");
            return;
        }
        final String partName = resolvePartName(manifest); // 断点续传 or 新分片
        showDownloadDialog(manifest.versionCode);
        final AtomicBoolean op = new AtomicBoolean(false);
        currentOp = op;
        io.execute(() -> {
            UpdateDownloader.Result result = UpdateDownloader.download(
                    getUpdatesDir(), manifest.apkUrl, manifest.apkSize, manifest.apkSha256,
                    partName, op,
                    (downloaded, total) -> postProgress(downloaded, total));
            runOnUi(() -> {
                currentOp = null;
                busy.set(false);
                if (closed || op.get()) {
                    return;
                }
                dismissCurrentDialog();
                handleDownloadResult(manifest, result, attempt);
            });
        });
    }

    /**
     * 断点策略：prefs.dl_state 记录了上次下载的 {url, sha, size, part}。
     * 与本次清单完全一致且分片存在 → 复用（下载器内部走 Range 续传）；
     * 否则删除旧分片，生成新的随机分片名。语义详见 UpdateDownloader 类注释。
     */
    private String resolvePartName(UpdateManifest manifest) {
        String stateJson = prefs.getDlState();
        if (stateJson != null) {
            try {
                Map<String, Object> state = UpdateManifest.castMap(UpdateJson.parse(stateJson));
                String part = state.get("part") instanceof String ? (String) state.get("part") : null;
                String url = state.get("url") instanceof String ? (String) state.get("url") : null;
                String sha = state.get("sha") instanceof String ? (String) state.get("sha") : null;
                Object size = state.get("size");
                boolean same = manifest.apkUrl.equals(url)
                        && manifest.apkSha256.equalsIgnoreCase(sha)
                        && size instanceof Long
                        && (Long) size == manifest.apkSize;
                if (same && part != null && new File(getUpdatesDir(), part).isFile()) {
                    return part; // 续传
                }
                if (part != null) {
                    new File(getUpdatesDir(), part).delete(); // 清单已变 → 删除旧分片重下
                }
            } catch (Exception ignored) {
            }
        }
        String fresh = "u" + UUID.randomUUID().toString().replace("-", "").substring(0, 12) + PART_SUFFIX;
        saveDlState(manifest, fresh);
        return fresh;
    }

    private void saveDlState(UpdateManifest manifest, String partName) {
        Map<String, Object> state = new HashMap<>();
        state.put("url", manifest.apkUrl);
        state.put("sha", manifest.apkSha256);
        state.put("size", manifest.apkSize);
        state.put("versionCode", manifest.versionCode);
        state.put("part", partName);
        prefs.setDlState(UpdateJson.canonicalize(state));
    }

    private void handleDownloadResult(UpdateManifest manifest, UpdateDownloader.Result result, int attempt) {
        if (closed) {
            return;
        }
        switch (result.status) {
            case OK:
                prefs.clearDlState();
                prefs.setPending(result.apkFile.getName(), manifest.toJson());
                confirmInstall(manifest, result.apkFile);
                break;
            case CANCELLED:
                // 分片与 dl_state 保留，下次 onResume/检查时续传
                toast("下载已取消，已保留断点");
                break;
            case RESTART:
                prefs.clearDlState(); // 分片已被下载器删除
                if (attempt < 2) {
                    startDownload(manifest, attempt + 1); // 整体重下一次（仅一次，防循环）
                } else {
                    alert("下载失败", (result.message == null ? "续传失败" : result.message));
                }
                break;
            case FAILED:
            default:
                alert("下载失败", result.message == null ? "未知错误" : result.message);
                break;
        }
    }

    private void postProgress(long downloaded, long total) {
        runOnUi(() -> {
            AlertDialog dialog = currentDialog;
            if (dialog == null || !dialog.isShowing() || downloadProgress == null) {
                return;
            }
            int percent = total > 0 ? (int) Math.min(1000L, downloaded * 1000L / total) : 0;
            downloadProgress.setProgress(percent); // max=1000
            if (downloadPercent != null) {
                downloadPercent.setText(humanSize(downloaded) + " / " + humanSize(total)
                        + "（" + (total > 0 ? downloaded * 100 / total : 0) + "%）");
            }
        });
    }

    // ---------------------------------------------------------------- 安装流程

    /** 安装前用户确认对话框（版本号、大小、更新说明）。 */
    private void confirmInstall(UpdateManifest manifest, File apk) {
        Activity activity = activityRef.get();
        if (!uiReady(activity)) {
            return;
        }
        StringBuilder msg = new StringBuilder()
                .append("版本：v").append(manifest.versionName)
                .append("（build ").append(manifest.versionCode).append("）\n")
                .append("大小：").append(humanSize(manifest.apkSize));
        if (manifest.notes != null && !manifest.notes.trim().isEmpty()) {
            msg.append("\n\n更新说明：\n").append(manifest.notes.trim());
        }
        AlertDialog dialog = new AlertDialog.Builder(activity)
                .setTitle("发现新版本，是否安装？")
                .setMessage(msg.toString())
                .setPositiveButton("立即安装", (d, w) -> requestInstall(manifest, apk))
                .setNegativeButton("稍后", null)
                .create();
        showDialog(dialog);
    }

    private void requestInstall(UpdateManifest manifest, File apk) {
        Activity activity = activityRef.get();
        if (!uiReady(activity)) {
            return;
        }
        if (!canRequestInstall(activity)) {
            AlertDialog dialog = new AlertDialog.Builder(activity)
                    .setTitle("需要安装权限")
                    .setMessage("安装新版本需要授予本应用「安装未知应用」权限。\n点击「去设置」完成授权后返回本应用，会自动继续安装。")
                    .setPositiveButton("去设置", (d, w) -> {
                        try {
                            Intent intent = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                                    Uri.parse("package:" + activity.getPackageName()));
                            returningFromSettings = true;
                            activity.startActivity(intent);
                        } catch (Exception e) {
                            toast("无法打开设置：" + safeMessage(e));
                        }
                    })
                    .setNegativeButton("取消", null)
                    .create();
            showDialog(dialog);
            return;
        }
        if (!busy.compareAndSet(false,true)) { toast("正在验证安装包"); return; }
        io.execute(() -> {
            String failure = validateInstall(manifest,apk);
            runOnUi(() -> {
                busy.set(false);
                if (closed || !uiReady(activity)) return;
                if (failure != null) {
                    cleanupPending();
                    alert("安装包验证失败",failure);
                    return;
                }
                launchInstall(activity,apk);
            });
        });
    }

    /**
     * 安装路线：FileProvider content URI + ACTION_VIEW + MIME
     * {@code application/vnd.android.package-archive} + FLAG_GRANT_READ_URI_PERMISSION。
     * （ACTION_INSTALL_PACKAGE 已废弃，ACTION_VIEW 路线最稳妥，详见 docs/android.md。）
     */
    private String validateInstall(UpdateManifest manifest, File apk) {
        try {
            Map<String, Object> signed = UpdateManifest.castMap(UpdateJson.parse(manifest.toJson()));
            if (!UpdateCrypto.verifySha256Rsa(UpdateManifest.canonicalWithoutSig(signed),
                    UpdateManifest.extractSig(signed), UpdateCrypto.loadSpkiPublicKey(BuildConfig.UPDATE_KEY)))
                return "待安装清单签名无效";
            if (!BuildConfig.APPLICATION_ID.equals(manifest.packageName) || apk.length() != manifest.apkSize)
                return "安装包信息不匹配";
            java.security.MessageDigest digest = java.security.MessageDigest.getInstance("SHA-256");
            try (java.io.InputStream input = new java.io.FileInputStream(apk)) {
                byte[] buffer = new byte[65536];
                for (int n; (n = input.read(buffer)) != -1;) digest.update(buffer,0,n);
            }
            if (!UpdateCrypto.toHex(digest.digest()).equalsIgnoreCase(manifest.apkSha256)) return "安装包摘要不匹配";
            return UpdateVerifier.verify(appContext,apk,BuildConfig.APPLICATION_ID,manifest.versionCode,getInstalledVersionCode());
        } catch (Exception e) { return "无法验证安装包"; }
    }

    private void launchInstall(Activity activity, File apk) {
        try {
            Uri uri = FileProvider.getUriForFile(appContext,
                    appContext.getPackageName() + ".fileprovider", apk);
            Intent intent = new Intent(Intent.ACTION_VIEW);
            intent.setDataAndType(uri, "application/vnd.android.package-archive");
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            activity.startActivity(intent);
            toast("已发起安装");
        } catch (Exception e) {
            alert("无法启动安装", safeMessage(e));
        }
    }

    private boolean canRequestInstall(Activity activity) {
        try {
            return activity.getPackageManager().canRequestPackageInstalls();
        } catch (Exception e) {
            return false;
        }
    }

    // ---------------------------------------------------------------- 设置对话框

    private String channel() {
        return appContext.getSharedPreferences("app_update",Context.MODE_PRIVATE).getString("channel",BuildConfig.UPDATE_URL);
    }

    private void editChannel(Activity activity) {
        android.widget.EditText address = new android.widget.EditText(activity);
        address.setInputType(android.text.InputType.TYPE_CLASS_TEXT | android.text.InputType.TYPE_TEXT_VARIATION_URI);
        address.setHint("HTTPS 更新清单地址");
        address.setText(channel());
        new AlertDialog.Builder(activity).setTitle("独立升级通道").setView(address)
            .setMessage("只接受应用内置公钥签发的清单。留空恢复构建默认值。")
            .setNegativeButton("取消",null).setPositiveButton("保存",(d,i) -> {
                String url = address.getText().toString().trim();
                if (!url.isEmpty() && !UpdateUrls.isAllowed(url)) { toast("请输入有效的 HTTPS 地址"); return; }
                appContext.getSharedPreferences("app_update",Context.MODE_PRIVATE).edit()
                    .putString("channel",url.isEmpty()?null:url).apply();
                prefs.setLastCheckMs(0);
                if (!isBlank(channel())) autoCheck();
            }).show();
    }

    private void openSettingsDialog() {
        Activity activity = activityRef.get();
        if (!uiReady(activity)) {
            return;
        }
        int pad = dp(activity, 20);
        LinearLayout box = new LinearLayout(activity);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setPadding(pad, dp(activity, 12), pad, 0);

        TextView versionLine = new TextView(activity);
        versionLine.setText("当前版本：v" + getInstalledVersionName()
                + "（build " + getInstalledVersionCode() + "）");
        box.addView(versionLine);

        TextView serverLine = new TextView(activity);
        boolean configured = !isBlank(channel());
        serverLine.setText("更新服务器：" + (configured ? "已配置" : "未配置"));
        serverLine.setPadding(0, dp(activity, 8), 0, 0);
        box.addView(serverLine);

        CheckBox auto = new CheckBox(activity);
        auto.setText("自动检查更新（每日一次，WiFi 下自动下载）");
        auto.setChecked(prefs.isAutoEnabled());
        auto.setOnCheckedChangeListener((buttonView, isChecked) -> prefs.setAutoEnabled(isChecked));
        auto.setPadding(0, dp(activity, 8), 0, 0);
        box.addView(auto);

        AlertDialog dialog = new AlertDialog.Builder(activity)
                .setTitle("更新设置").setNeutralButton("升级通道",(d,w) -> editChannel(activity))
                .setView(box)
                .setPositiveButton("立即检查", (d, w) -> autoCheck())
                .setNegativeButton("关闭", null)
                .create();
        showDialog(dialog);
    }

    // ---------------------------------------------------------------- UI 基础设施

    private void showCheckSpinner() {
        Activity activity = activityRef.get();
        if (!uiReady(activity)) {
            return;
        }
        LinearLayout box = new LinearLayout(activity);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER_HORIZONTAL);
        int pad = dp(activity, 24);
        box.setPadding(pad, pad, pad, pad);
        ProgressBar spinner = new ProgressBar(activity);
        box.addView(spinner);
        TextView text = new TextView(activity);
        text.setText("正在检查更新…");
        text.setGravity(Gravity.CENTER);
        text.setPadding(0, dp(activity, 12), 0, 0);
        box.addView(text);

        AlertDialog dialog = new AlertDialog.Builder(activity)
                .setView(box)
                .setNegativeButton("取消", (d, w) -> cancelCurrentOp())
                .setCancelable(false)
                .create();
        showDialog(dialog);
    }

    private void showDownloadDialog(long versionCode) {
        Activity activity = activityRef.get();
        if (!uiReady(activity)) {
            return;
        }
        LinearLayout box = new LinearLayout(activity);
        box.setOrientation(LinearLayout.VERTICAL);
        int pad = dp(activity, 24);
        box.setPadding(pad, pad, pad, dp(activity, 8));

        TextView title = new TextView(activity);
        title.setText("正在下载新版本（build " + versionCode + "）");
        box.addView(title);

        ProgressBar progress = new ProgressBar(activity, null, android.R.attr.progressBarStyleHorizontal);
        progress.setMax(1000);
        progress.setPadding(0, dp(activity, 12), 0, 0);
        box.addView(progress);

        TextView percent = new TextView(activity);
        percent.setText("0%");
        percent.setPadding(0, dp(activity, 8), 0, 0);
        box.addView(percent);

        AlertDialog dialog = new AlertDialog.Builder(activity)
                .setTitle("下载更新")
                .setView(box)
                .setNegativeButton("取消", (d, w) -> cancelCurrentOp())
                .setCancelable(false)
                .create();
        showDialog(dialog);
        downloadProgress = progress;
        downloadPercent = percent;
    }

    /** 取消当前后台任务（检查/下载），立即释放 busy。 */
    private void cancelCurrentOp() {
        AtomicBoolean op = currentOp;
        if (op != null) {
            op.set(true);
        }
        busy.set(false);
        dismissCurrentDialog();
    }

    private void showDialog(AlertDialog dialog) {
        dismissCurrentDialog();
        currentDialog = dialog;
        try {
            dialog.show();
        } catch (Exception e) {
            currentDialog = null;
        }
    }

    private void dismissCurrentDialog() {
        AlertDialog dialog = currentDialog;
        currentDialog = null;
        downloadProgress = null;
        downloadPercent = null;
        if (dialog != null && dialog.isShowing()) {
            try {
                dialog.dismiss();
            } catch (Exception ignored) {
            }
        }
    }

    /** UI 任务投递：仅当未 close 时投到主线程；执行时再校验 Activity 可用性。 */
    private void runOnUi(Runnable runnable) {
        if (closed) {
            return;
        }
        if (Looper.myLooper() == Looper.getMainLooper()) {
            runnable.run();
        } else {
            mainHandler.post(() -> {
                if (!closed) {
                    runnable.run();
                }
            });
        }
    }

    private boolean uiReady(Activity activity) {
        return !closed && activity != null && !activity.isFinishing() && !activity.isDestroyed();
    }

    private void alert(String title, String message) {
        Activity activity = activityRef.get();
        if (!uiReady(activity)) {
            return;
        }
        AlertDialog dialog = new AlertDialog.Builder(activity)
                .setTitle(title)
                .setMessage(message)
                .setPositiveButton("知道了", null)
                .create();
        showDialog(dialog);
    }

    private void showAlertWithActions(String title, String message,
                                      String positiveText, Runnable onPositive, String negativeText) {
        Activity activity = activityRef.get();
        if (!uiReady(activity)) {
            return;
        }
        AlertDialog dialog = new AlertDialog.Builder(activity)
                .setTitle(title)
                .setMessage(message)
                .setPositiveButton(positiveText, (d, w) -> onPositive.run())
                .setNegativeButton(negativeText, null)
                .create();
        showDialog(dialog);
    }

    private void toast(String message) {
        if (closed) {
            return;
        }
        Runnable r = () -> {
            if (!closed) {
                Toast.makeText(appContext, message, Toast.LENGTH_SHORT).show();
            }
        };
        if (Looper.myLooper() == Looper.getMainLooper()) {
            r.run();
        } else {
            mainHandler.post(r);
        }
    }

    // ---------------------------------------------------------------- 小工具

    private File getUpdatesDir() {
        File dir = new File(appContext.getCacheDir(), "updates");
        if (!dir.exists() && !dir.mkdirs()) {
            // mkdirs 失败时目录可能已并发创建
        }
        return dir;
    }

    private long getInstalledVersionCode() {
        try {
            PackageInfo pi = appContext.getPackageManager()
                    .getPackageInfo(appContext.getPackageName(), 0);
            return pi.getLongVersionCode();
        } catch (Exception e) {
            return 0L;
        }
    }

    private String getInstalledVersionName() {
        try {
            PackageInfo pi = appContext.getPackageManager()
                    .getPackageInfo(appContext.getPackageName(), 0);
            return pi.versionName == null ? "?" : pi.versionName;
        } catch (Exception e) {
            return "?";
        }
    }

    private boolean isActiveNetworkMetered() {
        ConnectivityManager cm =
                (ConnectivityManager) appContext.getSystemService(Context.CONNECTIVITY_SERVICE);
        // isActiveNetworkMetered 已覆盖「WiFi/非计费放行、移动数据拦截」；
        // 如需更细粒度可叠加 NetworkCapabilities.NET_CAPABILITY_NOT_METERED（此处从简）。
        return cm != null && cm.isActiveNetworkMetered();
    }

    private static boolean isBlank(String s) {
        return s == null || s.trim().isEmpty();
    }

    private static String safeMessage(Throwable t) {
        String m = t.getMessage();
        return (m == null || m.isEmpty()) ? t.getClass().getSimpleName() : m;
    }

    private static String humanSize(long bytes) {
        if (bytes >= 1024L * 1024L) {
            return String.format(java.util.Locale.CHINA, "%.1f MB", bytes / 1024.0 / 1024.0);
        }
        if (bytes >= 1024L) {
            return String.format(java.util.Locale.CHINA, "%.0f KB", bytes / 1024.0);
        }
        return bytes + " B";
    }

    private static int dp(Activity activity, int value) {
        float density = activity.getResources().getDisplayMetrics().density;
        return Math.round(value * density);
    }

    // ---------------------------------------------------------------- 内部类型

    private static final class CheckOutcome {
        final String error;      // 非 null = 检查失败
        final UpdateManifest manifest; // 非 null = 有新版本；两者皆 null = 已是最新
        CheckOutcome(String error, UpdateManifest manifest) {
            this.error = error;
            this.manifest = manifest;
        }
        static CheckOutcome fail(String message) {
            return new CheckOutcome(message, null);
        }
        static CheckOutcome upToDate() {
            return new CheckOutcome(null, null);
        }
        static CheckOutcome update(UpdateManifest manifest) {
            return new CheckOutcome(null, manifest);
        }
    }
}
