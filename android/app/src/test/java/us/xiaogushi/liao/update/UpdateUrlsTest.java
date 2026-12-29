package us.xiaogushi.liao.update;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

/** 纯 JVM 测试：URL 安全校验（https 放行；唯一例外 http://127.0.0.1；其余一律拒绝）。 */
public class UpdateUrlsTest {

    @Test
    public void https_isAllowed() {
        assertNull(UpdateUrls.checkDownloadUrl("https://updates.example.com/liao-3.apk"));
        assertNull(UpdateUrls.checkDownloadUrl("https://updates.example.com:8443/x/manifest.json"));
        assertNull(UpdateUrls.checkDownloadUrl("HTTPS://UPDATES.EXAMPLE.COM/apk")); // scheme 大小写不敏感
        assertNull(UpdateUrls.checkDownloadUrl("https://127.0.0.1/x.apk")); // https 任何 host 都行
    }

    @Test
    public void httpLocalhostLoopback_isAllowed() {
        assertNull(UpdateUrls.checkDownloadUrl("http://127.0.0.1/app.apk"));
        assertNull(UpdateUrls.checkDownloadUrl("http://127.0.0.1:8787/app.apk")); // adb reverse 本地自测
        assertNull(UpdateUrls.checkDownloadUrl("HTTP://127.0.0.1:8787/x"));
    }

    @Test
    public void otherHttp_isRejected() {
        assertNotNull(UpdateUrls.checkDownloadUrl("http://example.com/app.apk"));
        assertNotNull(UpdateUrls.checkDownloadUrl("http://localhost/app.apk"));
        assertNotNull(UpdateUrls.checkDownloadUrl("http://127.0.0.1.evil.com/app.apk")); // 仿冒回环
        assertNotNull(UpdateUrls.checkDownloadUrl("http://2130706433/app.apk"));         // 127.0.0.1 的十进制
        assertNotNull(UpdateUrls.checkDownloadUrl("http://[::1]/app.apk"));              // IPv6 回环
        assertNotNull(UpdateUrls.checkDownloadUrl("http://127.0.0.2/app.apk"));
    }

    @Test
    public void nonHttpSchemes_areRejected() {
        assertNotNull(UpdateUrls.checkDownloadUrl("ftp://example.com/app.apk"));
        assertNotNull(UpdateUrls.checkDownloadUrl("file:///data/app.apk"));
        assertNotNull(UpdateUrls.checkDownloadUrl("content://downloads/app.apk"));
        assertNotNull(UpdateUrls.checkDownloadUrl("javascript:alert(1)"));
        assertNotNull(UpdateUrls.checkDownloadUrl("data:application/apk;base64,AAAA"));
    }

    @Test
    public void malformed_isRejected() {
        assertNotNull(UpdateUrls.checkDownloadUrl(null));
        assertNotNull(UpdateUrls.checkDownloadUrl(""));
        assertNotNull(UpdateUrls.checkDownloadUrl("   "));
        assertNotNull(UpdateUrls.checkDownloadUrl("not a url"));
        assertNotNull(UpdateUrls.checkDownloadUrl("//example.com/app.apk")); // 无 scheme
        assertNotNull(UpdateUrls.checkDownloadUrl("https://"));              // 无 host
        assertNotNull(UpdateUrls.checkDownloadUrl("http://"));               // 无 host
    }

    @Test
    public void isAllowed_matchesCheck() {
        assertTrue(UpdateUrls.isAllowed("https://example.com/a.apk"));
        assertTrue(UpdateUrls.isAllowed("http://127.0.0.1:8787/a.apk"));
        assertFalse(UpdateUrls.isAllowed("http://example.com/a.apk"));
        assertFalse(UpdateUrls.isAllowed(null));
    }
}
