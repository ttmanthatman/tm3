package us.xiaogushi.liao.update;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.nio.file.AtomicMoveNotSupportedException;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * APK 下载器：流式 SHA-256 + 字节数校验 + HTTP Range 断点续传。
 *
 * <p>纯 JDK（HttpURLConnection / java.io），无第三方库，无 android.* 依赖。</p>
 *
 * <h3>断点续传语义（从简但明确）</h3>
 * <ul>
 *   <li>下载目标为 {@code updatesDir/<partName>}（.part 随机名，由调用方生成并持久化在
 *       UpdatePrefs.dl_state）；校验全部通过后原子重命名为 {@code <partBase>.apk}；</li>
 *   <li>恢复时：先对已有前缀流式重算 SHA-256（MessageDigest 状态随后接续累加）；
 *       part 长度超过 apkSize → 删除重下；</li>
 *   <li>带 {@code Range: bytes=<have>-} 请求：206 且 Content-Range 起始 == have → 追加续传；
 *       200（服务器忽略 Range）→ 截断从头重下；416 → part 可能已完整，直接走文件级校验，
 *       通过则提升为 .apk，否则删除重下；其他状态码 → 失败（网络/服务器问题，保留现场）；</li>
 *   <li>完成校验：总字节数 == apkSize 且全文件 SHA-256 == apkSha256（忽略大小写）；
 *       任一不符 → 删除 part、返回失败；</li>
 *   <li>取消：调用方通过 {@link AtomicBoolean} 置位，读循环逐块检查；取消时保留 part
 *       供下次续传。</li>
 * </ul>
 */
final class UpdateDownloader {

    interface ProgressListener {
        /** 下载进度回调（在下载线程上调用，UI 线程切换由调用方负责）。 */
        void onProgress(long downloadedBytes, long totalBytes);
    }

    enum Status { OK, CANCELLED, RESTART, FAILED }

    static final class Result {
        final Status status;
        final String message;
        final File apkFile; // 仅 OK 时非空

        Result(Status status, String message, File apkFile) {
            this.status = status;
            this.message = message;
            this.apkFile = apkFile;
        }
    }

    private static final int CONNECT_TIMEOUT_MS = 10_000;
    private static final int READ_TIMEOUT_MS = 20_000;
    private static final int BUFFER_SIZE = 16 * 1024;

    private UpdateDownloader() {
    }

    /**
     * 拉取文本（更新清单）。超过 maxBytes 抛 IOException，防止服务端返回超大响应。
     */
    static String fetchText(String urlStr, int maxBytes, AtomicBoolean cancelled) throws IOException {
        HttpURLConnection conn = openConnection(urlStr);
        try {
            conn.setRequestProperty("Accept", "application/json");
            int code = conn.getResponseCode();
            if (code != 200) {
                throw new IOException("服务器返回 HTTP " + code);
            }
            try (InputStream in = conn.getInputStream()) {
                java.io.ByteArrayOutputStream buf = new java.io.ByteArrayOutputStream();
                byte[] bufBytes = new byte[8192];
                int total = 0;
                int n;
                while ((n = in.read(bufBytes)) != -1) {
                    if (cancelled != null && cancelled.get()) {
                        throw new IOException("已取消");
                    }
                    total += n;
                    if (total > maxBytes) {
                        throw new IOException("响应超过 " + maxBytes + " 字节上限");
                    }
                    buf.write(bufBytes, 0, n);
                }
                return new String(buf.toByteArray(), StandardCharsets.UTF_8);
            }
        } finally {
            conn.disconnect();
        }
    }

    /**
     * 下载 APK 到 {@code updatesDir/<partName>}，完成后校验并原子重命名为 .apk。
     */
    static Result download(File updatesDir, String apkUrl, long apkSize, String apkSha256,
                           String partName, AtomicBoolean cancelled, ProgressListener listener) {
        if (!UpdateUrls.isAllowed(apkUrl)) {
            return new Result(Status.FAILED, "下载地址不安全：" + UpdateUrls.checkDownloadUrl(apkUrl), null);
        }
        File part = new File(updatesDir, partName);
        try {
            MessageDigest digest = newSha256();
            long have = 0;
            if (part.isFile()) {
                have = part.length();
                if (have > apkSize) {
                    // 超长：必然是坏文件或旧任务残留，删除重下
                    part.delete();
                    have = 0;
                } else if (have > 0) {
                    try {
                        hashInto(part, digest); // 前缀哈希，状态延续到续传段
                    } catch (IOException e) {
                        part.delete();
                        have = 0;
                        digest = newSha256();
                    }
                }
            }
            boolean resume = have > 0;

            HttpURLConnection conn = openConnection(apkUrl);
            try {
                if (resume) {
                    conn.setRequestProperty("Range", "bytes=" + have + "-");
                }
                int code = conn.getResponseCode();
                boolean appending = false;

                if (resume) {
                    if (code == 206) {
                        String contentRange = conn.getHeaderField("Content-Range");
                        if (contentRange == null || !contentRange.startsWith("bytes " + have + "-")) {
                            // 服务器返回的续传区间与本地不符 → 删除重下
                            part.delete();
                            return new Result(Status.RESTART,
                                    "续传区间与服务器不一致（Content-Range=" + contentRange + "），已删除分片", null);
                        }
                        appending = true;
                    } else if (code == 416) {
                        // part 可能已完整：直接做文件级校验（流式哈希，不整文件入内存）
                        if (part.length() == apkSize) {
                            MessageDigest full = newSha256();
                            hashInto(part, full);
                            if (UpdateCrypto.toHex(full.digest()).equalsIgnoreCase(apkSha256)) {
                                return new Result(Status.OK, null, promoteToApk(part));
                            }
                        }
                        part.delete();
                        return new Result(Status.RESTART, "服务器返回 416 且本地分片不完整，已删除分片", null);
                    } else if (code == 200) {
                        // 服务器忽略 Range → 从头重下
                        have = 0;
                        digest.reset();
                    } else {
                        return new Result(Status.FAILED, "服务器返回 HTTP " + code + "（分片保留，可重试）", null);
                    }
                } else if (code != 200) {
                    return new Result(Status.FAILED, "服务器返回 HTTP " + code, null);
                }

                long total = have;
                long lastNotify = 0L;
                notifyProgress(listener, total, apkSize);
                try (InputStream in = conn.getInputStream();
                     OutputStream out = new FileOutputStream(part, appending)) {
                    byte[] buffer = new byte[BUFFER_SIZE];
                    int n;
                    while ((n = in.read(buffer)) != -1) {
                        if (cancelled != null && cancelled.get()) {
                            // 取消：保留分片，下次续传
                            return new Result(Status.CANCELLED, "下载已取消", null);
                        }
                        digest.update(buffer, 0, n);
                        out.write(buffer, 0, n);
                        total += n;
                        long now = System.currentTimeMillis();
                        if (now - lastNotify >= 250) {
                            lastNotify = now;
                            notifyProgress(listener, total, apkSize);
                        }
                    }
                }

                if (total != apkSize) {
                    part.delete();
                    return new Result(Status.FAILED,
                            "文件大小不符（期望 " + apkSize + " 字节，实际 " + total + " 字节）", null);
                }
                String actualSha = UpdateCrypto.toHex(digest.digest());
                if (!actualSha.equalsIgnoreCase(apkSha256)) {
                    part.delete();
                    return new Result(Status.FAILED,
                            "SHA-256 校验失败（期望 " + apkSha256 + "，实际 " + actualSha + "）", null);
                }
                notifyProgress(listener, total, apkSize);
                return new Result(Status.OK, null, promoteToApk(part));
            } finally {
                conn.disconnect();
            }
        } catch (Exception e) {
            if (cancelled != null && cancelled.get()) {
                return new Result(Status.CANCELLED, "下载已取消", null);
            }
            return new Result(Status.FAILED, "下载失败：" + e.getMessage(), null);
        }
    }

    private static HttpURLConnection openConnection(String urlStr) throws IOException {
        HttpURLConnection conn = (HttpURLConnection) new URL(urlStr).openConnection();
        conn.setConnectTimeout(CONNECT_TIMEOUT_MS);
        conn.setReadTimeout(READ_TIMEOUT_MS);
        conn.setInstanceFollowRedirects(false);
        return conn;
    }

    private static MessageDigest newSha256() {
        try {
            return MessageDigest.getInstance("SHA-256");
        } catch (NoSuchAlgorithmException e) {
            throw new UpdateException("JVM 缺少 SHA-256 实现", e);
        }
    }

    /** 把已有文件内容灌入 digest（用于续传前缀哈希）。 */
    private static void hashInto(File file, MessageDigest digest) throws IOException {
        try (InputStream in = new FileInputStream(file)) {
            byte[] buffer = new byte[BUFFER_SIZE];
            int n;
            while ((n = in.read(buffer)) != -1) {
                digest.update(buffer, 0, n);
            }
        }
    }

    /**
     * .part → .apk 原子重命名（同目录保证同一文件系统；优先 ATOMIC_MOVE，
     * 文件系统不支持时退化为普通 move）。
     */
    private static File promoteToApk(File part) throws IOException {
        String name = part.getName();
        String base = name.endsWith(".part") ? name.substring(0, name.length() - 5) : name;
        File apk = new File(part.getParentFile(), base + ".apk");
        if (apk.isFile()) {
            apk.delete(); // 同版本重复下载的旧产物
        }
        try {
            Files.move(part.toPath(), apk.toPath(), StandardCopyOption.ATOMIC_MOVE);
        } catch (AtomicMoveNotSupportedException e) {
            Files.move(part.toPath(), apk.toPath());
        }
        return apk;
    }

    private static void notifyProgress(ProgressListener listener, long downloaded, long total) {
        if (listener != null) {
            listener.onProgress(downloaded, total);
        }
    }
}
