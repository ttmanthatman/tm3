package us.xiaogushi.liao.update;

import java.net.URI;

/**
 * 下载/清单地址安全校验。
 *
 * 策略：仅放行 https；唯一例外为 {@code http://127.0.0.1}（配合
 * {@code adb reverse tcp:PORT tcp:PORT} 做本地自测）。其余 http 及一切非
 * http(s) scheme 一律拒绝。
 */
public final class UpdateUrls {

    private UpdateUrls() {
    }

    /**
     * 校验 URL。返回 {@code null} 表示放行；否则返回拒绝原因（人类可读）。
     */
    public static String checkDownloadUrl(String url) {
        if (url == null || url.trim().isEmpty()) {
            return "URL 为空";
        }
        URI uri;
        try {
            uri = new URI(url.trim());
        } catch (Exception e) {
            return "URL 无法解析";
        }
        String scheme = uri.getScheme();
        String host = uri.getHost();
        if (scheme == null || host == null) {
            return "URL 缺少 scheme 或 host";
        }
        if (scheme.equalsIgnoreCase("https")) {
            return null;
        }
        if (scheme.equalsIgnoreCase("http") && host.equalsIgnoreCase("127.0.0.1")) {
            return null;
        }
        return "不安全的地址（仅允许 https，或本地调试 http://127.0.0.1）：scheme=" + scheme + " host=" + host;
    }

    /** 便捷判断：{@code true} 表示放行。 */
    public static boolean isAllowed(String url) {
        return checkDownloadUrl(url) == null;
    }
}
