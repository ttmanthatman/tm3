package us.xiaogushi.liao;

import android.app.Activity;
import android.content.ClipData;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.os.Parcelable;
import android.os.Process;
import android.provider.OpenableColumns;
import android.util.Log;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;

import androidx.appcompat.app.AlertDialog;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.lang.ref.WeakReference;
import java.net.URI;
import java.security.SecureRandom;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Random;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

/**
 * 外部分享接收（ACTION_SEND / ACTION_SEND_MULTIPLE）。
 *
 * 数据流：receive() 校验并异步流式拷贝到 cacheDir/share-inbox/ → 宿主确认网页已登录后
 * deliver(webView, origin) 弹原生确认框 → 用户同意后为每个附件签发一次性短 TTL token URL，
 * 注入自包含 JS：页面端 fetch(tokenURL)→blob→File，全部就绪后派发 CustomEvent('changliao-share')。
 * 字节由宿主 WebViewClient.shouldInterceptRequest 调 intercept() 提供。
 *
 * 安全模型：无通用 JS 桥（不使用 addJavascriptInterface）；token 一次性、60s TTL、
 * 128 位随机不可猜；拒收本包 provider URI（防自环）；无读取授权的 URI 拒收；
 * 一切数据必须经用户在原生对话框确认后才会进入网页。
 *
 * 线程约定：receive/deliver/close 可在主线程调用（任意线程安全）；intercept 由
 * WebViewClient 的 IO 线程调用。所有静态纯函数不依赖 android.*，可被纯 JVM 单测覆盖。
 */
public class ShareInbox {
    private static final String TAG = "ShareInbox";

    // ---- 可调限制（静态常量） ----
    static final int MAX_FILES = 10;                                    // 单次分享文件数上限
    static final long MAX_FILE_BYTES = 50L * 1024 * 1024;               // 单文件 ≤50MB
    static final long MAX_TOTAL_BYTES = 100L * 1024 * 1024;             // 总量 ≤100MB
    static final int MAX_TEXT_CHARS = 1_000_000;                        // 文字上限，超出截断
    static final int PREVIEW_CHARS = 100;                               // 确认框里文字预览长度
    static final int TOKEN_TTL_MS = 60_000;                             // token 有效期
    static final int SAFE_NAME_MAX = 120;                               // 净化后文件名总长
    static final int COPY_BUFFER = 64 * 1024;
    static final String SHARE_DIR = "share-inbox";
    static final String SHARE_PATH_PREFIX = "/.changliao-share/";
    static final String EVENT_NAME = "changliao-share";
    static final String FALLBACK_NAME = "share-file";

    /** MIME 白名单：前缀匹配 + 精确匹配；见 mimeAllowed()。 */
    static final String[] ALLOWED_MIME_PREFIXES = {"image/", "video/", "audio/"};
    static final String[] ALLOWED_MIME_EXACT = {"text/plain", "application/pdf"};
    /** 扩展名白名单（小写、不带点）。 */
    static final String[] ALLOWED_EXTENSIONS = {
        "jpg", "jpeg", "png", "gif", "webp", "heic", "heif", "bmp", "txt",
        "mp4", "m4a", "mp3", "aac", "ogg", "wav", "pdf"
    };
    private static final Set<String> EXTENSIONS = new HashSet<>(Arrays.asList(ALLOWED_EXTENSIONS));
    private static final Map<String, String> EXT_MIME = createExtMime();
    private static final SecureRandom RANDOM = new SecureRandom();

    /** 暂存状态机：IDLE → STAGING → READY → DELIVERED（token 已签发）→ CLOSED。 */
    private enum State { IDLE, STAGING, READY, DELIVERED, CLOSED }

    /** 一个分享附件：校验结果 + 暂存文件。 */
    private static final class Attachment {
        final String displayName; // 净化后的展示名（用作 URL 段与页面端 File 名）
        final String mime;        // 白名单内的 MIME
        final String ext;         // 白名单扩展名（含前导点，可为 ""）
        volatile File file;       // 暂存文件；拷贝成功前为 null
        volatile long size = -1;  // 实际字节数
        volatile String rejectReason; // 非空 = 被拒收，不出现在交付中
        Attachment(String displayName, String mime, String ext) {
            this.displayName = displayName;
            this.mime = mime;
            this.ext = ext;
        }
    }

    /** 一次性 token：签发时间起 60s 内有效，首次成功取流即销毁。 */
    private static final class Tokened {
        final Attachment att;
        final long mintedAt = System.currentTimeMillis();
        Tokened(Attachment att) { this.att = att; }
    }

    private final Object lock = new Object();
    private final WeakReference<Activity> activityRef;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final ExecutorService io = Executors.newSingleThreadExecutor(r -> {
        Thread t = new Thread(r, "share-inbox");
        t.setDaemon(true);
        return t;
    });

    private State state = State.IDLE;
    private String text = "";
    private boolean textTruncated;
    private final List<Attachment> attachments = new ArrayList<>();
    private final Map<String, Tokened> tokens = new HashMap<>();
    private long stagedTotalBytes;
    private int rejectedCount;
    private Intent lastIntent; // 引用比较：singleTask 冷启动时 load() 会回放 onNewIntent(getIntent())
    private AlertDialog dialog;
    private String deliveredOrigin;    // 归一化后的受信 origin（无尾斜杠）
    private String deliveredAuthority; // origin 的 authority（host[:port]），intercept 时严格比对
    private Future<?> stageTask;
    private int generation; // 每次 receive/close 递增：作废上一轮仍在跑的暂存任务
    private WeakReference<WebView> pendingWebView; // STAGING 期间收到 deliver 的顺延登记
    private String pendingOrigin;

    public ShareInbox(Activity activity) {
        this.activityRef = new WeakReference<>(activity);
    }

    // ========================= 公开 API =========================

    /**
     * 接收一条分享 Intent。在 onCreate（super.onCreate 之前构造本对象）与 onNewIntent 中调用。
     * 非 ACTION_SEND/SEND_MULTIPLE 的 Intent 忽略；同一 Intent 对象引用的重复触发忽略
     * 。
     * 再次 receive 会重置上一次尚未交付的暂存与 token。
     */
    public void receive(Intent intent) {
        if (intent == null) return;
        String action = intent.getAction();
        if (!Intent.ACTION_SEND.equals(action) && !Intent.ACTION_SEND_MULTIPLE.equals(action)) return;
        synchronized (lock) {
            if (state == State.CLOSED) return;
            if (intent == lastIntent) return;
            if (dialog != null) { dialog.dismiss(); dialog = null; }
            lastIntent = intent;
            resetStagedLocked();
            state = State.STAGING;
            final int gen = ++generation;
            stageTask = io.submit(() -> stage(intent, gen));
        }
    }

    /**
     * 宿主确认网页已登录后调用；弹原生确认框，用户同意才向该页面注入数据（拒绝则不发任何 JS）。
     * 若仍在 STAGING，自动顺延到拷贝完成后弹窗。一次 receive 只接受一次成功交付。
     * origin 必须是受信任目标域（建议取 WebView 当前 URL 的 origin），
     * HTTP 仅允许用户已在原生页确认风险并打开的当前地址。
     */
    public void deliver(WebView webView, String origin) {
        if (webView == null || origin == null) return;
        Activity activity = activityRef.get();
        if (activity == null || activity.isFinishing() || activity.isDestroyed()) return;
        // MainActivity requires a separate cleartext consent before mounting an HTTP room.
        if (!webView.isAttachedToWindow() || !(origin + "/").equals(webView.getUrl())) return;
        final String normalized = origin.startsWith("http://") ? Room.normalize(origin) : normalizeOrigin(origin, false);
        if (normalized == null) {
            Log.w(TAG, "deliver: origin 无效，已忽略: " + origin);
            return;
        }
        synchronized (lock) {
            if (state == State.CLOSED || state == State.DELIVERED) return;
            if (state == State.STAGING) {
                // 拷贝未完成：登记，等 stage 完成后自动续走
                pendingWebView = new WeakReference<>(webView);
                pendingOrigin = normalized;
                return;
            }
            if (state != State.READY) return;
            if (emptyContentLocked()) {
                state = State.IDLE;
                android.widget.Toast.makeText(activity,"没有可接收的内容，请检查文件类型和读取授权",0).show();
                return;
            }
        }
        runOnUi(() -> showConfirm(webView, normalized));
    }

    /**
     * 由宿主 WebViewClient.shouldInterceptRequest 调用（任意线程）。
     * 仅当 URL 精确匹配已签发且未消耗、未过期的 token 且 host 与交付 origin 一致时，
     * 返回流式 WebResourceResponse 并消耗该 token；否则返回 null 透传给原处理链。
     */
    public WebResourceResponse intercept(WebResourceRequest request) {
        if (request == null) return null;
        Uri uri = request.getUrl();
        if (uri == null) return null;
        final String token = tokenFromSharePath(uri.getPath());
        if (token == null) return null;
        synchronized (lock) {
            if (state != State.DELIVERED || deliveredAuthority == null) return null;
            if (!deliveredAuthority.equalsIgnoreCase(uri.getAuthority())) return null; // 严格同源
            Tokened t = tokens.get(token);
            if (t == null) return null; // 不存在或已消耗
            if (System.currentTimeMillis() - t.mintedAt > TOKEN_TTL_MS) {
                tokens.remove(token);
                Log.i(TAG, "token 已过期，作废");
                return null;
            }
            Attachment att = t.att;
            if (att.file == null || !att.file.isFile()) return null;
            InputStream in;
            try {
                in = new FileInputStream(att.file);
            } catch (IOException e) {
                Log.w(TAG, "读取暂存文件失败");
                return null;
            }
            tokens.remove(token); // 一次性：成功开流即消耗
            Map<String, String> headers = new HashMap<>();
            headers.put("Content-Length", String.valueOf(Math.max(att.size, 0L)));
            headers.put("Cache-Control", "no-store");
            headers.put("X-Content-Type-Options", "nosniff");

            return new WebResourceResponse(att.mime, null, 200, "OK", headers, in);
        }
    }

    /** 关闭：取消异步任务、删暂存目录、作废全部 token、解除对话框与引用，防 Activity 泄漏。 */
    public void close() {
        final AlertDialog toDismiss;
        synchronized (lock) {
            if (state == State.CLOSED) return;
            state = State.CLOSED;
            generation++; // 作废在途暂存任务
            if (stageTask != null) stageTask.cancel(true);
            tokens.clear();
            attachments.clear();
            text = "";
            textTruncated = false;
            stagedTotalBytes = 0;
            rejectedCount = 0;
            deliveredOrigin = null;
            deliveredAuthority = null;
            pendingWebView = null;
            pendingOrigin = null;
            toDismiss = dialog;
            dialog = null;
        }
        io.shutdownNow();
        if (toDismiss != null) runOnUi(toDismiss::dismiss);
        Activity activity = activityRef.get();
        if (activity != null) deleteRecursively(new File(activity.getCacheDir(), SHARE_DIR));
        activityRef.clear();
        Log.i(TAG, "已关闭并清理暂存");
    }

    // ========================= 内部流程 =========================

    /** 后台线程：解析 intent、逐条校验、流式拷贝；结束后回主线程转 READY 并续走顺延的 deliver。 */
    private void stage(Intent intent, int gen) {
        final Activity activity = activityRef.get();
        if (activity == null) { postReady(gen); return; }
        try {
            final String action = intent.getAction();

            // ---- 文字部分（超出上限截断并在摘要注明） ----
            CharSequence cs = intent.getCharSequenceExtra(Intent.EXTRA_TEXT);
            if (cs == null) cs = intent.getStringExtra(Intent.EXTRA_TEXT);
            synchronized (lock) {
                if (cs == null) {
                    text = "";
                    textTruncated = false;
                } else {
                    String s = cs.toString();
                    if (s.length() > MAX_TEXT_CHARS) {
                        text = s.substring(0, MAX_TEXT_CHARS);
                        textTruncated = true;
                    } else {
                        text = s;
                        textTruncated = false;
                    }
                }
            }

            // ---- URI 候选：EXTRA_STREAM + ClipData 条目，去重保序 ----
            Set<Uri> candidates = new LinkedHashSet<>();
            if (Intent.ACTION_SEND.equals(action)) {
                Uri single = streamOf(intent);
                if (single != null) candidates.add(single);
            } else { // ACTION_SEND_MULTIPLE
                ArrayList<Parcelable> many = intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM);
                if (many != null) for (Parcelable p : many) if (p instanceof Uri) candidates.add((Uri) p);
            }
            ClipData clip = intent.getClipData();
            if (clip != null) {
                for (int i = 0; i < clip.getItemCount(); i++) {
                    Uri u = clip.getItemAt(i).getUri();
                    if (u != null) candidates.add(u);
                }
            }

            final String pkg = activity.getPackageName();
            long copiedTotal = 0; // 本次任务内已成功拷贝字节（局部）
            boolean totalExhausted = false;
            int accepted = 0;     // 已通过校验的条目数（局部）

            for (Uri uri : candidates) {
                if (Thread.currentThread().isInterrupted()) return;
                synchronized (lock) {
                    if (!stagingLocked(gen)) return; // close()/再次 receive 打断（代数不符）
                }

                // ---- 校验（授权、自环、类型） ----
                String reason = null;
                String safeName = null;
                String ext = "";
                String mime = null;
                do {
                    if (!"content".equals(uri.getScheme())) { reason = "非 content URI"; break; }
                    if (isSelfUriAuthority(uri.getAuthority(), pkg)) { reason = "本包 URI 拒收（防自环）"; break; }
                    if (activity.checkUriPermission(uri, Process.myPid(), Process.myUid(),
                            Intent.FLAG_GRANT_READ_URI_PERMISSION) != PackageManager.PERMISSION_GRANTED) {
                        reason = "无读取授权";
                        break;
                    }
                    safeName = sanitizeFileName(queryDisplayName(activity, uri));
                    ext = safeExtension(safeName);
                    mime = resolveMime(activity, uri, ext);
                    if (!mimeAllowed(mime)) {
                        if (!documentAllowed(safeName)) { reason = "不支持该文件类型"; break; }
                        mime = "application/octet-stream";
                    }
                } while (false);

                synchronized (lock) {
                    if (reason == null && !withinFileCount(accepted)) {
                        reason = "超出文件数上限（" + MAX_FILES + "）";
                    }
                }

                final Attachment att = new Attachment(
                        safeName == null ? FALLBACK_NAME : safeName,
                        mime == null ? "application/octet-stream" : mime,
                        ext);
                synchronized (lock) {
                    if (!stagingLocked(gen)) return; // 期间被重置：不再写入新一轮清单
                    attachments.add(att);
                    if (reason != null) {
                        att.rejectReason = reason;
                        rejectedCount++;
                    }
                }
                if (reason != null) {
                    Log.i(TAG, "拒收不符合要求的附件");
                    continue;
                }
                accepted++;

                if (totalExhausted) {
                    synchronized (lock) { att.rejectReason = "超出总大小上限"; rejectedCount++; }
                    continue;
                }

                // ---- 异步流式拷贝（超限立即中止并删除已写部分） ----
                File dir = new File(activity.getCacheDir(), SHARE_DIR);
                File dst = new File(dir, UUID.randomUUID().toString() + (ext.isEmpty() ? "" : ext));
                try {
                    if (!dir.isDirectory() && !dir.mkdirs()) throw new IOException("无法创建 " + SHARE_DIR);
                    FileOutputStream out = new FileOutputStream(dst);
                    InputStream in = null;
                    try {
                        in = activity.getContentResolver().openInputStream(uri);
                        if (in == null) throw new IOException("openInputStream 返回空");
                        copyBounded(in, out, MAX_FILE_BYTES, MAX_TOTAL_BYTES - copiedTotal);
                    } finally {
                        try { out.close(); } catch (IOException ignored) { }
                        if (in != null) try { in.close(); } catch (IOException ignored) { }
                    }
                    long n = dst.length();
                    synchronized (lock) {
                        if (!stagingLocked(gen)) { dst.delete(); return; }
                        att.file = dst;
                        att.size = n;
                        stagedTotalBytes += n;
                    }
                    copiedTotal += n;
                    Log.i(TAG, "已暂存 " + att.displayName + " " + formatBytes(n));
                } catch (StreamLimitException e) {
                    dst.delete();
                    synchronized (lock) {
                        att.rejectReason = e.total
                                ? "超出总大小上限（" + formatBytes(MAX_TOTAL_BYTES) + "）"
                                : "超出单文件上限（" + formatBytes(MAX_FILE_BYTES) + "）";
                        rejectedCount++;
                    }
                    if (e.total) totalExhausted = true;
                    Log.w(TAG, "附件超限");
                } catch (Exception e) {
                    dst.delete();
                    synchronized (lock) {
                        att.rejectReason = "读取失败（" + e.getClass().getSimpleName() + "）";
                        rejectedCount++;
                    }
                    Log.w(TAG, "附件复制失败");
                }
            }
        } finally {
            postReady(gen);
        }
    }

    /** 拷贝完成（且本轮仍有效）：STAGING → READY，并续走 STAGING 期间登记的 deliver。 */
    private void postReady(int gen) {
        runOnUi(() -> {
            Runnable followUp = null;
            synchronized (lock) {
                if (!stagingLocked(gen)) return;
                state = State.READY;
                WeakReference<WebView> ref = pendingWebView;
                String origin = pendingOrigin;
                pendingWebView = null;
                pendingOrigin = null;
                if (ref != null && origin != null) {
                    final WebView wv = ref.get();
                    if (wv != null) followUp = () -> deliver(wv, origin);
                }
            }
            if (followUp != null) followUp.run();
        });
    }

    /** 原生确认对话框：展示目标 origin + 分享摘要；同意才交付，拒绝/取消不发任何 JS。 */
    private void showConfirm(WebView webView, String origin) {
        Activity activity = activityRef.get();
        if (activity == null || activity.isFinishing() || activity.isDestroyed()) return;
        synchronized (lock) {
            if (state != State.READY || dialog != null) return;
        }
        String summary = buildSummary();
        AlertDialog d = new AlertDialog.Builder(activity)
                .setTitle("在聊天室中预览分享？")
                .setMessage(origin + "\n\n" + summary + "\n\n继续后可选择频道，确认发送前不会发到频道。" + (origin.startsWith("http:") ? "\n当前连接未加密。" : ""))
                .setPositiveButton("继续", (di, w) -> onConfirmed(webView, origin))
                .setNegativeButton("取消", (di, w) -> cancelShare())
                .setOnCancelListener(di -> cancelShare())
                .setOnDismissListener(di -> {
                    synchronized (lock) { if (dialog == di) dialog = null; }
                })
                .show();
        synchronized (lock) { dialog = d; }
    }

    /** 用户同意：为每个暂存文件签发一次性 token，注入自包含 JS，进入 DELIVERED。 */
    private void cancelShare() {
        synchronized (lock) {
            if (state != State.READY) return;
            resetStagedLocked();
            state = State.IDLE;
        }
    }

    private void onConfirmed(WebView webView, String origin) {
        if (!webView.isAttachedToWindow() || !(origin + "/").equals(webView.getUrl())) { cancelShare(); return; }
        final String script;
        synchronized (lock) {
            if (state != State.READY) return; // 可能已被 close/再次 receive 重置
            deliveredOrigin = origin;
            deliveredAuthority = authorityOf(origin);
            tokens.clear();
            List<String[]> items = new ArrayList<>(); // {url, name, mime}
            for (Attachment att : attachments) {
                if (att.rejectReason != null || att.file == null) continue;
                String token = newToken(RANDOM);
                tokens.put(token, new Tokened(att));
                items.add(new String[]{shareUrlFor(origin, token, att.displayName), att.displayName, att.mime});
            }
            script = buildInjectScript(text, items);
            state = State.DELIVERED;
            Log.i(TAG, "用户同意：签发 " + tokens.size() + " 个一次性 token，注入 JS");
        }
        final WebView wv = webView;
        runOnUi(() -> {
            try {
                wv.evaluateJavascript(script, null);
            } catch (Exception e) {
                Log.w(TAG, "注入失败（WebView 已销毁？）", e);
            }
        });
    }

    /** 摘要：文字前 ~100 字 + 附件个数/类型/总大小；注明截断与拒收情况。在主线程调用。 */
    private String buildSummary() {
        final String textSnapshot;
        final boolean truncated;
        final int rejected;
        final List<String> lines = new ArrayList<>();
        long total = 0;
        synchronized (lock) {
            textSnapshot = text;
            truncated = textTruncated;
            rejected = rejectedCount;
            for (Attachment a : attachments) {
                if (a.rejectReason == null && a.file != null) {
                    lines.add(" · " + a.displayName + "（" + a.mime + "，" + formatBytes(a.size) + "）");
                    total += Math.max(a.size, 0L);
                }
            }
        }
        StringBuilder sb = new StringBuilder();
        sb.append("文字：");
        if (textSnapshot == null || textSnapshot.isEmpty()) {
            sb.append("（无）");
        } else {
            sb.append(preview(textSnapshot, PREVIEW_CHARS));
            if (textSnapshot.length() > PREVIEW_CHARS) sb.append("…");
            if (truncated) sb.append("（原文超 ").append(MAX_TEXT_CHARS).append(" 字符，已截断）");
        }
        sb.append("\n附件：");
        if (lines.isEmpty()) {
            sb.append("无");
        } else {
            sb.append(lines.size()).append(" 个，共 ").append(formatBytes(total));
            for (String line : lines) sb.append('\n').append(line);
        }
        if (rejected > 0) sb.append("\n另有 ").append(rejected).append(" 个文件因授权/类型/大小限制被拒收。");
        return sb.toString();
    }

    private boolean emptyContentLocked() {
        if (text != null && !text.isEmpty()) return false;
        for (Attachment a : attachments) if (a.rejectReason == null && a.file != null) return false;
        return true;
    }

    /** 本轮暂存是否仍然有效（未被 close/再次 receive 作废）。须在持有 lock 时调用。 */
    private boolean stagingLocked(int gen) {
        return state == State.STAGING && generation == gen;
    }

    private void resetStagedLocked() {
        if (stageTask != null) stageTask.cancel(true);
        stageTask = null;
        tokens.clear();
        attachments.clear();
        text = "";
        textTruncated = false;
        stagedTotalBytes = 0;
        rejectedCount = 0;
        deliveredOrigin = null;
        deliveredAuthority = null;
        pendingWebView = null;
        pendingOrigin = null;
        Activity activity = activityRef.get();
        if (activity != null) deleteRecursively(new File(activity.getCacheDir(), SHARE_DIR));
    }

    private void runOnUi(Runnable r) {
        if (Looper.myLooper() == Looper.getMainLooper()) r.run();
        else main.post(r);
    }

    // ========================= 设备侧私有辅助 =========================

    @SuppressWarnings("deprecation")
    private static Uri streamOf(Intent intent) {
        Parcelable p = intent.getParcelableExtra(Intent.EXTRA_STREAM);
        return p instanceof Uri ? (Uri) p : null;
    }

    private static String queryDisplayName(Activity activity, Uri uri) {
        Cursor c = null;
        try {
            c = activity.getContentResolver().query(uri,
                    new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null);
            if (c != null && c.moveToFirst()) {
                String name = c.getString(0);
                if (name != null) return name;
            }
        } catch (Exception ignored) {
            // provider 拒绝查询：交给 sanitize 的回退名
        } finally {
            if (c != null) c.close();
        }
        return null;
    }

    private static String resolveMime(Activity activity, Uri uri, String ext) {
        try {
            String type = activity.getContentResolver().getType(uri);
            if (type != null) return type;
        } catch (Exception ignored) {
            // fall through to extension mapping
        }
        return mimeForExtension(ext);
    }

    /** 边拷贝边计数；超出单文件或总量限额立即抛 StreamLimitException（调用方删除已写部分）。 */
    private static void copyBounded(InputStream in, OutputStream out, long fileLimit, long remainingTotal)
            throws IOException {
        byte[] buf = new byte[COPY_BUFFER];
        long written = 0;
        int n;
        while ((n = in.read(buf)) != -1) {
            if (written + n > fileLimit) throw new StreamLimitException(false);
            if (written + n > remainingTotal) throw new StreamLimitException(true);
            out.write(buf, 0, n);
            written += n;
        }
    }

    private static final class StreamLimitException extends IOException {
        final boolean total; // true=总量超限（后续文件全部拒收）
        StreamLimitException(boolean total) {
            this.total = total;
        }
    }

    // ========================= 纯静态函数（不依赖 android.*，供 JVM 单测） =========================

    /** MIME 白名单判定：image/* video/* audio/* 前缀，text/plain 与 application/pdf 精确。 */
    static boolean documentAllowed(String name) {
        return name != null && name.toLowerCase(Locale.ROOT).matches(".+[.](zip|rar|7z|docx?|pptx?|xlsx?|csv|md|epub|rtf|odt|ods|odp)");
    }

    static boolean mimeAllowed(String mime) {
        if (mime == null) return false;
        String m = mime.toLowerCase(Locale.ROOT).trim();
        if (m.isEmpty() || m.equals("*/*")) return false;
        for (String p : ALLOWED_MIME_PREFIXES) if (m.startsWith(p)) return true;
        for (String e : ALLOWED_MIME_EXACT) if (m.equals(e)) return true;
        return false;
    }

    /** 扩展名 → MIME（可传 "png" 或 ".png"）；未知返回 null。 */
    static String mimeForExtension(String ext) {
        if (ext == null) return null;
        String e = ext.toLowerCase(Locale.ROOT);
        if (e.startsWith(".")) e = e.substring(1);
        return EXT_MIME.get(e);
    }

    /** MIME → 首个匹配的扩展名（不带点）；未知返回 null。 */
    static String extensionForMime(String mime) {
        if (mime == null) return null;
        String m = mime.toLowerCase(Locale.ROOT).trim();
        for (Map.Entry<String, String> e : EXT_MIME.entrySet()) {
            if (e.getValue().equals(m)) return e.getKey();
        }
        return null;
    }

    /** 从文件名提取白名单扩展名（含前导点、小写）；不在白名单或无扩展名返回 ""。 */
    static String safeExtension(String name) {
        if (name == null) return "";
        int dot = name.lastIndexOf('.');
        if (dot < 0 || dot == name.length() - 1) return "";
        String ext = name.substring(dot + 1).toLowerCase(Locale.ROOT);
        return EXTENSIONS.contains(ext) ? "." + ext : "";
    }

    /**
     * 显示名净化（防路径穿越 + URL 段安全）：
     * 剥离路径分隔符（/ \\）、控制字符（<0x20、0x7F）、URL 特殊字符（% ? #）；
     * 移除所有 ".." 序列；裁剪首尾空白；总长 ≤ SAFE_NAME_MAX（超长保留白名单扩展名）；
     * 结果为空回退 FALLBACK_NAME。返回值不含路径分隔符，可安全用作 URL path 段。
     */
    static String sanitizeFileName(String displayName) {
        if (displayName == null) return FALLBACK_NAME;
        StringBuilder sb = new StringBuilder(displayName.length());
        for (int i = 0; i < displayName.length(); i++) {
            char c = displayName.charAt(i);
            if (c < 0x20 || c == 0x7F) continue;            // 控制字符
            if (c == '/' || c == '\\') continue;            // 路径分隔符
            if (c == '%' || c == '?' || c == '#') continue; // URL 特殊字符（防编码歧义）
            sb.append(c);
        }
        String s = sb.toString();
        while (s.contains("..")) s = s.replace("..", "");   // 防目录穿越
        s = s.trim();
        if (s.length() > SAFE_NAME_MAX) {
            String ext = safeExtension(s);
            int keep = SAFE_NAME_MAX - ext.length();
            s = keep < 1 ? s.substring(0, SAFE_NAME_MAX) : s.substring(0, keep) + ext;
        }
        if (s.isEmpty()) return FALLBACK_NAME;
        return s;
    }

    /** 文字预览：前 max 个字符，不加省略号（由调用方按需追加）。 */
    static String preview(String text, int max) {
        if (text == null || text.isEmpty() || max <= 0) return "";
        return text.length() <= max ? text : text.substring(0, max);
    }

    /** JSON 字符串字面量转义（含引号包裹），覆盖引号/反斜杠/常见与全部控制字符。 */
    static String jsonEscape(String s) {
        if (s == null) return "\"\"";
        StringBuilder sb = new StringBuilder(s.length() + 16);
        sb.append('"');
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            switch (c) {
                case '"': sb.append("\\\""); break;
                case '\\': sb.append("\\\\"); break;
                case '\n': sb.append("\\n"); break;
                case '\r': sb.append("\\r"); break;
                case '\t': sb.append("\\t"); break;
                case '\b': sb.append("\\b"); break;
                case '\f': sb.append("\\f"); break;
                default:
                    if (c < 0x20 || c == 0x7F) sb.append(String.format(Locale.ROOT, "\\u%04x", (int) c));
                    else sb.append(c);
            }
        }
        sb.append('"');
        return sb.toString();
    }

    /**
     * 归一化受信 origin：仅接受 http/https 且带 host；去掉路径/查询/片段；小写 scheme 与 host；
     * 拒绝带 userinfo 的输入。http 仅当 allowInsecureLocal 且 host 为 localhost/127.x/[::1]。
     * 返回 "scheme://host[:port]"（无尾斜杠），无效返回 null。
     */
    static String normalizeOrigin(String input, boolean allowInsecureLocal) {
        if (input == null) return null;
        String s = input.trim();
        URI u;
        try {
            u = new URI(s);
        } catch (Exception e) {
            return null;
        }
        String scheme = u.getScheme() == null ? null : u.getScheme().toLowerCase(Locale.ROOT);
        String host = u.getHost();
        if (scheme == null || host == null || host.isEmpty()
                || u.getUserInfo() != null || u.getRawQuery() != null || u.getRawFragment() != null) {
            // 允许带路径的输入：截到 authority 后重试一次
            int schemeLen = scheme == null ? 0 : scheme.length() + 3;
            int slash = s.indexOf('/', schemeLen);
            if (slash > schemeLen) return normalizeOrigin(s.substring(0, slash), allowInsecureLocal);
            return null;
        }
        if ("https".equals(scheme) || ("http".equals(scheme) && allowInsecureLocal && isLocalHost(host))) {
            // authority 统一小写（host 不区分大小写，port 为数字；userinfo 已被拒绝）
            return scheme + "://" + u.getAuthority().toLowerCase(Locale.ROOT);
        }
        return null;
    }

    /** 便捷入口：从 URL 提取受信 origin（生产环境口径，https only）。 */
    public static String originOf(String url) {
        return normalizeOrigin(url, false);
    }

    private static boolean isLocalHost(String host) {
        String h = host.toLowerCase(Locale.ROOT);
        return h.equals("localhost") || h.startsWith("127.") || h.equals("[::1]") || h.equals("::1");
    }

    /** origin（scheme://authority）→ authority 部分（host[:port]）。 */
    static String authorityOf(String origin) {
        if (origin == null) return "";
        int sep = origin.indexOf("://");
        return sep < 0 ? "" : origin.substring(sep + 3);
    }

    /** authority（host[:port]）→ host 部分。 */
    static String hostOfAuthority(String authority) {
        if (authority == null) return "";
        int colon = authority.indexOf(':');
        return colon < 0 ? authority : authority.substring(0, colon);
    }

    /** 组装一次性附件 URL：<origin>/.changliao-share/<token>/<safeName>（origin 无尾斜杠）。 */
    static String shareUrlFor(String origin, String token, String safeName) {
        return origin + SHARE_PATH_PREFIX + token + "/" + safeName;
    }

    /**
     * 从请求 path 提取 token；仅接受形如 /.changliao-share/<64位小写hex>/<非空文件名> 的精确路径，
     * 其余返回 null（透传）。
     */
    static String tokenFromSharePath(String path) {
        if (path == null || !path.startsWith(SHARE_PATH_PREFIX)) return null;
        String rest = path.substring(SHARE_PATH_PREFIX.length());
        int slash = rest.indexOf('/');
        if (slash <= 0 || slash == rest.length() - 1) return null;
        String token = rest.substring(0, slash);
        if (token.length() != 64) return null;
        for (int i = 0; i < token.length(); i++) {
            char c = token.charAt(i);
            if (!((c >= '0' && c <= '9') || (c >= 'a' && c <= 'f'))) return null;
        }
        return token;
    }

    /** 256 位随机 token → 64 位小写 hex（SecureRandom 注入便于测试）。 */
    static String newToken(Random random) {
        byte[] raw = new byte[32];
        random.nextBytes(raw);
        return toHex(raw);
    }

    static String toHex(byte[] bytes) {
        final char[] hex = "0123456789abcdef".toCharArray();
        StringBuilder sb = new StringBuilder(bytes.length * 2);
        for (byte b : bytes) {
            sb.append(hex[(b >> 4) & 0xF]).append(hex[b & 0xF]);
        }
        return sb.toString();
    }

    static boolean withinFileCount(int accepted) { return accepted < MAX_FILES; }

    static boolean withinFileLimit(long bytes) { return bytes <= MAX_FILE_BYTES; }

    static boolean withinTotalLimit(long bytes) { return bytes <= MAX_TOTAL_BYTES; }

    /** 人类可读字节量（ROOT locale，无本地化差异）。 */
    static String formatBytes(long bytes) {
        if (bytes < 0) return "?";
        if (bytes < 1024) return bytes + " B";
        String[] units = {"KB", "MB", "GB"};
        double v = bytes / 1024.0;
        int u = 0;
        while (v >= 1024 && u < units.length - 1) { v /= 1024.0; u++; }
        String pattern = v >= 100 ? "%.0f %s" : v >= 10 ? "%.1f %s" : "%.2f %s";
        return String.format(Locale.ROOT, pattern, v, units[u]);
    }

    /** 拒收本包 provider URI（防自环）：authority 等于包名、等于 包名.fileprovider，或以 包名. 开头且以 fileprovider 结尾。 */
    static boolean isSelfUriAuthority(String authority, String packageName) {
        if (authority == null || packageName == null) return false;
        String a = authority.toLowerCase(Locale.ROOT);
        String p = packageName.toLowerCase(Locale.ROOT);
        return a.equals(p) || a.equals(p + ".fileprovider")
                || (a.startsWith(p + ".") && a.endsWith("fileprovider"));
    }

    /** 单个附件条目的 JSON 字符串（全部经 jsonEscape）。 */
    static String buildFileItemJson(String url, String name, String mime) {
        return "{\"url\":" + jsonEscape(url)
                + ",\"name\":" + jsonEscape(name)
                + ",\"type\":" + jsonEscape(mime == null ? "" : mime) + "}";
    }

    /**
     * 注入脚本（自包含 IIFE，无外部依赖）：
     * 逐个 fetch(url)→blob→new File；全部落定（含失败）后派发 CustomEvent('changliao-share')，
     * detail = { text, files: File[] }；失败项 console.error 且从 files 中剔除（兜底：文字始终送达）。
     *
     * @param text  分享文字（内部 jsonEscape）
     * @param items 每项 {url, name, mime}，可为空列表
     */
    static String buildInjectScript(String text, List<String[]> items) {
        StringBuilder itemList = new StringBuilder("[");
        if (items != null) {
            for (int i = 0; i < items.size(); i++) {
                String[] it = items.get(i);
                if (i > 0) itemList.append(',');
                itemList.append(buildFileItemJson(it[0], it[1], it[2]));
            }
        }
        itemList.append(']');
        String payload = "{\"text\":" + jsonEscape(text) + ",\"files\":[]}";
        return "(function(){'use strict';"
                + "var PAYLOAD=" + payload + ";"
                + "var ITEMS=" + itemList + ";"
                + "var done=false;"
                + "function finish(){if(done)return;done=true;"
                + "PAYLOAD.files=PAYLOAD.files.filter(Boolean);"
                + "if(PAYLOAD.files.length!==ITEMS.length){alert('部分分享附件读取失败，请重新分享');return;}"
                + "try{window.dispatchEvent(new CustomEvent('" + EVENT_NAME + "',{detail:PAYLOAD}));}"
                + "catch(e){console.error('[changliao-share] dispatch failed',e);}}"
                + "function fetchOne(item,i){"
                + "return fetch(item.url,{credentials:'omit',cache:'no-store'})"
                + ".then(function(r){if(!r.ok)throw new Error('HTTP '+r.status);return r.blob();})"
                + ".then(function(b){PAYLOAD.files[i]=new File([b],item.name,{type:item.type||'application/octet-stream'});})"
                + ".catch(function(e){console.error('[changliao-share] 附件获取失败',i);});}"
                + "if(!ITEMS.length){finish();}"
                + "else{var pending=ITEMS.length;"
                + "ITEMS.forEach(function(item,i){fetchOne(item,i).then(function(){if(--pending===0)finish();});});}"
                + "})();";
    }

    /** 递归删除（纯 java.io，可测）。root 为 null 或不存在视为成功。 */
    static boolean deleteRecursively(File root) {
        if (root == null) return true;
        boolean ok = true;
        File[] children = root.listFiles();
        if (children != null) {
            for (File c : children) ok &= deleteRecursively(c);
        }
        if (root.exists() && !root.delete()) ok = false;
        return ok;
    }

    private static Map<String, String> createExtMime() {
        Map<String, String> m = new HashMap<>();
        m.put("jpg", "image/jpeg");
        m.put("jpeg", "image/jpeg");
        m.put("png", "image/png");
        m.put("gif", "image/gif");
        m.put("webp", "image/webp");
        m.put("heic", "image/heic");
        m.put("heif", "image/heif");
        m.put("bmp", "image/bmp");
        m.put("txt", "text/plain");
        m.put("mp4", "video/mp4");
        m.put("m4a", "audio/mp4");
        m.put("mp3", "audio/mpeg");
        m.put("aac", "audio/aac");
        m.put("ogg", "audio/ogg");
        m.put("wav", "audio/wav");
        m.put("pdf", "application/pdf");
        return m;
    }
}
