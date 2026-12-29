package us.xiaogushi.liao;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotEquals;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

import java.io.File;
import java.io.FileWriter;
import java.io.IOException;
import java.nio.file.Files;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Random;

/**
 * 纯 JVM 单测：只覆盖 ShareInbox 的纯静态函数（不触碰 android.* 类）。
 * Intent 授权、拷贝、对话框、注入等设备侧行为由 docs/android.md 描述的人工/仪器验证覆盖。
 */
public class ShareInboxTest {
    @Test public void acceptsCommonOfficeAndArchiveNamesWithoutExecutableSuffixes() {
        assertTrue(ShareInbox.documentAllowed("报告.docx"));
        assertTrue(ShareInbox.documentAllowed("资料.ZIP"));
        assertFalse(ShareInbox.documentAllowed("伪装.docx.apk"));
    }

    // ---------- MIME 白名单 ----------

    @Test
    public void mimeAllowed_whitelist() {
        assertTrue(ShareInbox.mimeAllowed("image/png"));
        assertTrue(ShareInbox.mimeAllowed("IMAGE/JPEG"));
        assertTrue(ShareInbox.mimeAllowed("image/*")); // 前缀匹配，来自 intent.getType() 的通配
        assertTrue(ShareInbox.mimeAllowed("video/mp4"));
        assertTrue(ShareInbox.mimeAllowed("audio/ogg"));
        assertTrue(ShareInbox.mimeAllowed("text/plain"));
        assertTrue(ShareInbox.mimeAllowed("application/pdf"));
    }

    @Test
    public void mimeAllowed_rejections() {
        assertFalse(ShareInbox.mimeAllowed(null));
        assertFalse(ShareInbox.mimeAllowed(""));
        assertFalse(ShareInbox.mimeAllowed("*/*"));
        assertFalse(ShareInbox.mimeAllowed("application/octet-stream"));
        assertFalse(ShareInbox.mimeAllowed("text/html"));
        assertFalse(ShareInbox.mimeAllowed("application/zip"));
    }

    // ---------- 扩展名 / MIME 映射 ----------

    @Test
    public void safeExtension_whitelistOnly() {
        assertEquals(".jpg", ShareInbox.safeExtension("photo.JPG"));
        assertEquals(".png", ShareInbox.safeExtension("a.b.png"));
        assertEquals(".pdf", ShareInbox.safeExtension("doc.pdf"));
        assertEquals("", ShareInbox.safeExtension("virus.exe"));
        assertEquals("", ShareInbox.safeExtension("noext"));
        assertEquals("", ShareInbox.safeExtension("trailing."));
        assertEquals("", ShareInbox.safeExtension(null));
    }

    @Test
    public void extensionMimeMapping() {
        assertEquals("image/png", ShareInbox.mimeForExtension("png"));
        assertEquals("image/png", ShareInbox.mimeForExtension(".PNG"));
        assertEquals("application/pdf", ShareInbox.mimeForExtension("pdf"));
        assertNull(ShareInbox.mimeForExtension("exe"));
        assertNull(ShareInbox.mimeForExtension(null));
        assertEquals("mp4", ShareInbox.extensionForMime("video/mp4"));
        assertEquals("txt", ShareInbox.extensionForMime("text/plain"));
        assertNull(ShareInbox.extensionForMime("application/zip"));
        assertNull(ShareInbox.extensionForMime(null));
    }

    // ---------- 文件名净化（防路径穿越 / URL 段安全） ----------

    @Test
    public void sanitize_stripsTraversalAndSeparators() {
        assertEquals("etcpasswd", ShareInbox.sanitizeFileName("../../etc/passwd"));
        assertEquals("abc.txt", ShareInbox.sanitizeFileName("a/b/c.txt"));
        assertEquals("ab.txt", ShareInbox.sanitizeFileName("a\\..\\b.txt"));
        String result = ShareInbox.sanitizeFileName("..%2f..%2fwin.ini.png");
        assertFalse(result.contains(".."));
        assertFalse(result.contains("/"));
        assertFalse(result.contains("%"));
        assertTrue(result.endsWith(".png"));
    }

    @Test
    public void sanitize_stripsControlAndUrlChars_trimsWhitespace() {
        assertEquals("ab.png", ShareInbox.sanitizeFileName("a\u0000\u001Fb.png"));
        assertEquals("50x.png", ShareInbox.sanitizeFileName("%50?x#.png"));
        assertEquals("photo.png", ShareInbox.sanitizeFileName("   photo.png  "));
    }

    @Test
    public void sanitize_lengthLimitKeepsExtension() {
        StringBuilder base = new StringBuilder();
        for (int i = 0; i < 200; i++) base.append('x');
        String name = base.append(".png").toString();
        String safe = ShareInbox.sanitizeFileName(name);
        assertEquals(ShareInbox.SAFE_NAME_MAX, safe.length());
        assertTrue(safe.endsWith(".png"));
    }

    @Test
    public void sanitize_fallbacks() {
        assertEquals(ShareInbox.FALLBACK_NAME, ShareInbox.sanitizeFileName(null));
        assertEquals(ShareInbox.FALLBACK_NAME, ShareInbox.sanitizeFileName(""));
        assertEquals(ShareInbox.FALLBACK_NAME, ShareInbox.sanitizeFileName(".."));
        assertEquals(ShareInbox.FALLBACK_NAME, ShareInbox.sanitizeFileName("///"));
        assertEquals(ShareInbox.FALLBACK_NAME, ShareInbox.sanitizeFileName("\u0007\u0007"));
    }

    // ---------- 预览 / JSON 转义 ----------

    @Test
    public void preview_truncatesWithoutEllipsis() {
        assertEquals("", ShareInbox.preview(null, 10));
        assertEquals("", ShareInbox.preview("", 10));
        assertEquals("", ShareInbox.preview("abc", 0));
        assertEquals("abc", ShareInbox.preview("abc", 10));
        assertEquals("abc", ShareInbox.preview("abcdef", 3));
    }

    @Test
    public void jsonEscape_commonCases() {
        assertEquals("\"\"", ShareInbox.jsonEscape(null));
        assertEquals("\"plain\"", ShareInbox.jsonEscape("plain"));
        assertEquals("\"你好，世界\"", ShareInbox.jsonEscape("你好，世界"));
        assertEquals("\"a\\\"b\"", ShareInbox.jsonEscape("a\"b"));
        assertEquals("\"a\\\\b\"", ShareInbox.jsonEscape("a\\b"));
        assertEquals("\"a\\nb\\tc\\r\"", ShareInbox.jsonEscape("a\nb\tc\r"));
        assertEquals("\"\\u0001\"", ShareInbox.jsonEscape("\u0001"));
        assertEquals("\"\\u007f\"", ShareInbox.jsonEscape("\u007F"));
    }

    // ---------- origin 归一化 ----------

    @Test
    public void normalizeOrigin_httpsOnlyInProduction() {
        assertEquals("https://chat.example", ShareInbox.normalizeOrigin("https://chat.example/", false));
        assertEquals("https://chat.example", ShareInbox.normalizeOrigin("https://chat.example/chat?x=1", false));
        assertEquals("https://chat.example", ShareInbox.normalizeOrigin("https://chat.example/path/#frag", false));
        assertEquals("https://example.com:8443", ShareInbox.normalizeOrigin("https://Example.COM:8443", false));
    }

    @Test
    public void normalizeOrigin_rejectsUserinfo() {
        // userinfo 会被 URI 视为凭证注入面，一律拒绝（带不带路径都一样）
        assertNull(ShareInbox.normalizeOrigin("https://user:pw@example.com/path", false));
        assertNull(ShareInbox.normalizeOrigin("https://user:pw@example.com", false));
    }

    @Test
    public void normalizeOrigin_rejectsBadInput() {
        assertNull(ShareInbox.normalizeOrigin(null, false));
        assertNull(ShareInbox.normalizeOrigin("", false));
        assertNull(ShareInbox.normalizeOrigin("ftp://example.com", false));
        assertNull(ShareInbox.normalizeOrigin("javascript:alert(1)", false));
        assertNull(ShareInbox.normalizeOrigin("https://", false));
        assertNull(ShareInbox.normalizeOrigin("not a url", false));
        assertNull(ShareInbox.normalizeOrigin("http://evil.com", false));
        assertNull(ShareInbox.normalizeOrigin("http://192.168.1.8:8080", false));
    }

    @Test
    public void normalizeOrigin_httpLocalhostOnlyWhenDebug() {
        assertEquals("http://localhost:5173", ShareInbox.normalizeOrigin("http://localhost:5173", true));
        assertEquals("http://127.0.0.1:3000", ShareInbox.normalizeOrigin("http://127.0.0.1:3000/", true));
        assertNull(ShareInbox.normalizeOrigin("http://localhost:5173", false));
        assertNull(ShareInbox.normalizeOrigin("http://evil.com", true));
    }

    @Test
    public void originOf_isProductionNormalization() {
        assertEquals("https://chat.example", ShareInbox.originOf("https://chat.example/room/1"));
        assertNull(ShareInbox.originOf("http://localhost"));
    }

    @Test
    public void authorityAndHostSplit() {
        assertEquals("a.com:8443", ShareInbox.authorityOf("https://a.com:8443"));
        assertEquals("a.com", ShareInbox.hostOfAuthority("a.com:8443"));
        assertEquals("a.com", ShareInbox.hostOfAuthority("a.com"));
        assertEquals("", ShareInbox.hostOfAuthority(null));
    }

    // ---------- token ----------

    @Test
    public void newToken_is64LowercaseHex_andUnique() {
        Random random = new Random(42);
        String t1 = ShareInbox.newToken(random);
        String t2 = ShareInbox.newToken(random);
        assertEquals(64, t1.length());
        assertTrue(t1.matches("[0-9a-f]{64}"));
        assertTrue(t2.matches("[0-9a-f]{64}"));
        assertNotEquals(t1, t2);
    }

    @Test
    public void toHex() {
        assertEquals("0aff", ShareInbox.toHex(new byte[]{0x0A, (byte) 0xFF}));
        assertEquals("", ShareInbox.toHex(new byte[0]));
    }

    @Test
    public void tokenFromSharePath_exactMatchOnly() {
        String token = ShareInbox.newToken(new Random(7));
        String path = ShareInbox.SHARE_PATH_PREFIX + token + "/img.png";
        assertEquals(token, ShareInbox.tokenFromSharePath(path));
        assertNull(ShareInbox.tokenFromSharePath("/other/" + token + "/img.png"));
        assertNull(ShareInbox.tokenFromSharePath(ShareInbox.SHARE_PATH_PREFIX + token + "/")); // 缺文件名
        assertNull(ShareInbox.tokenFromSharePath(ShareInbox.SHARE_PATH_PREFIX + "shorttok/img.png")); // 非 64 hex
        assertNull(ShareInbox.tokenFromSharePath(ShareInbox.SHARE_PATH_PREFIX + token.toUpperCase() + "/a.png")); // 大写拒绝
        assertNull(ShareInbox.tokenFromSharePath(ShareInbox.SHARE_PATH_PREFIX + token)); // 缺文件名段
        assertNull(ShareInbox.tokenFromSharePath(""));
        assertNull(ShareInbox.tokenFromSharePath(null));
    }

    @Test
    public void shareUrlFor_format() {
        String url = ShareInbox.shareUrlFor("https://chat.example", "abc", "img.png");
        assertEquals("https://chat.example/.changliao-share/abc/img.png", url);
        // 与 tokenFromSharePath 互逆
        String token = ShareInbox.newToken(new Random(3));
        String name = ShareInbox.sanitizeFileName("照片.png");
        String full = ShareInbox.shareUrlFor("https://a.com:8443", token, name);
        assertEquals(token, ShareInbox.tokenFromSharePath(full.substring(full.indexOf("/.changliao-share"))));
    }

    // ---------- 上限 ----------

    @Test
    public void limits() {
        assertTrue(ShareInbox.withinFileCount(ShareInbox.MAX_FILES - 1));
        assertFalse(ShareInbox.withinFileCount(ShareInbox.MAX_FILES));
        assertTrue(ShareInbox.withinFileLimit(ShareInbox.MAX_FILE_BYTES));
        assertFalse(ShareInbox.withinFileLimit(ShareInbox.MAX_FILE_BYTES + 1));
        assertTrue(ShareInbox.withinTotalLimit(ShareInbox.MAX_TOTAL_BYTES));
        assertFalse(ShareInbox.withinTotalLimit(ShareInbox.MAX_TOTAL_BYTES + 1));
        assertEquals(10, ShareInbox.MAX_FILES);
        assertEquals(1_000_000, ShareInbox.MAX_TEXT_CHARS);
    }

    // ---------- 字节格式化 ----------

    @Test
    public void formatBytes() {
        assertEquals("0 B", ShareInbox.formatBytes(0));
        assertEquals("1023 B", ShareInbox.formatBytes(1023));
        assertEquals("1.00 KB", ShareInbox.formatBytes(1024));
        assertTrue(ShareInbox.formatBytes(50L * 1024 * 1024).endsWith("MB"));
        assertTrue(ShareInbox.formatBytes(-1).equals("?"));
    }

    // ---------- 自环 URI 判定 ----------

    @Test
    public void isSelfUriAuthority() {
        String pkg = "us.xiaogushi.liao";
        assertTrue(ShareInbox.isSelfUriAuthority("us.xiaogushi.liao.fileprovider", pkg));
        assertTrue(ShareInbox.isSelfUriAuthority("US.XIAOGUSHI.LIAO.FileProvider", pkg));
        assertTrue(ShareInbox.isSelfUriAuthority("us.xiaogushi.liao", pkg));
        assertTrue(ShareInbox.isSelfUriAuthority(pkg + ".doc.fileprovider", pkg));
        assertFalse(ShareInbox.isSelfUriAuthority("com.android.providers.downloads", pkg));
        assertFalse(ShareInbox.isSelfUriAuthority("us.xiaogushi.liao.documents", pkg));
        assertFalse(ShareInbox.isSelfUriAuthority(null, pkg));
        assertFalse(ShareInbox.isSelfUriAuthority("x", null));
    }

    // ---------- 注入脚本组装 ----------

    @Test
    public void buildFileItemJson_escapesValues() {
        String json = ShareInbox.buildFileItemJson("https://a/x.png", "a\"b.png", "image/png");
        assertTrue(json.contains("https://a/x.png"));
        assertTrue(json.contains("a\\\"b.png"));
        assertTrue(json.startsWith("{\"url\":"));
    }

    @Test
    public void buildInjectScript_containsPayloadAndFetches() {
        String token = ShareInbox.newToken(new Random(9));
        List<String[]> items = new ArrayList<>();
        items.add(new String[]{ShareInbox.shareUrlFor("https://chat.example", token, "photo.png"), "photo.png", "image/png"});
        items.add(new String[]{"https://chat.example/.changliao-share/t2/n.txt", "n.txt", "text/plain"});
        String script = ShareInbox.buildInjectScript("hello \"world\"\nsecond line", items);

        assertTrue(script.startsWith("(function(){"));
        assertTrue(script.contains(ShareInbox.EVENT_NAME));
        assertTrue(script.contains("new File([b]"));
        assertTrue(script.contains("fetch(item.url"));
        assertTrue(script.contains("hello \\\"world\\\"\\nsecond line")); // JSON 转义后的文字
        assertTrue(script.contains(token));
        assertTrue(script.contains("photo.png"));
        assertTrue(script.contains("dispatchEvent"));
    }

    @Test
    public void buildInjectScript_emptyItemsStillDispatches() {
        String script = ShareInbox.buildInjectScript("只有文字", new ArrayList<String[]>());
        assertTrue(script.contains("if(!ITEMS.length){finish();}"));
        assertTrue(script.contains("只有文字"));
        // 文字为 null 也不崩
        String bare = ShareInbox.buildInjectScript(null, null);
        assertTrue(bare.contains("\"text\":\"\""));
        assertTrue(bare.contains("[]"));
    }

    // ---------- 递归删除 ----------

    @Test
    public void deleteRecursively_removesNestedTree() throws IOException {
        File root = Files.createTempDirectory("share-inbox-test").toFile();
        File sub = new File(root, "uuid-1");
        assertTrue(sub.mkdirs() || sub.isDirectory());
        writeFile(new File(sub, "a.bin"), "aaa");
        writeFile(new File(root, "b.txt"), "bbbb");
        assertTrue(ShareInbox.deleteRecursively(root));
        assertFalse(root.exists());
        assertTrue(ShareInbox.deleteRecursively(root)); // 已不存在也视为成功
        assertTrue(ShareInbox.deleteRecursively(null));
    }

    private static void writeFile(File file, String content) throws IOException {
        try (FileWriter w = new FileWriter(file)) {
            w.write(content);
        }
    }

    // ---------- 常量契约 ----------

    @Test
    public void wireContractConstants() {
        assertEquals("share-inbox", ShareInbox.SHARE_DIR);
        assertEquals("/.changliao-share/", ShareInbox.SHARE_PATH_PREFIX);
        assertEquals("changliao-share", ShareInbox.EVENT_NAME);
        assertEquals(60_000, ShareInbox.TOKEN_TTL_MS);
        assertEquals(100, ShareInbox.PREVIEW_CHARS);
        assertTrue(new ArrayList<>(Arrays.asList(ShareInbox.ALLOWED_EXTENSIONS)).contains("pdf"));
    }
}
