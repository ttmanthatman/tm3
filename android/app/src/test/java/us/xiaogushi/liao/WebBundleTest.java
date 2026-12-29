package us.xiaogushi.liao;

import java.io.IOException;
import org.junit.Test;
import static org.junit.Assert.*;

public class WebBundleTest {
    @Test public void restrictFilesToStaticAppResources() {
        for (String filename : new String[] {"assets/main-8d.js", "assets/pdf.min-x.mjs", "chat-startup.js", "index.html"})
            assertTrue(filename, WebBundle.allowed(filename, false));
        for (String filename : new String[] {"themes/blue/bg.webp", "images/icon.svg", "manifest.json", "bottles/bottle.json"})
            assertTrue(filename, WebBundle.allowed(filename, true));
        for (String filename : new String[] {"api/auth/me", "uploads/1.jpg", "assets/../index.html", "assets/%2e%2e/token",
                "assets/main.js.map", "themes/sub/x.js", "sw.js", "chat-startup.js?q", "/images/x.png", "assets/a#b",
                "themes/../files/token.png", "assets/.hidden.js", "assets/a\\b", "images/a.png?token="}) {
            assertFalse(filename, WebBundle.allowed(filename, true));
            assertFalse(filename, WebBundle.allowed(filename, false));
        }
    }

    @Test public void rejectInvalidSizesAndHashesBeforeOpeningFiles() throws Exception {
        String digest = "a".repeat(64);
        assertEquals(152, new WebBundle.Entry(digest, 152).size);
        for (long size : new long[] {-1, 0, 16777217, 1L << 32})
            assertThrows(IOException.class, () -> new WebBundle.Entry(digest, size));
        for (String bad : new String[] {"../outside", "b".repeat(63), "G".repeat(64)})
            assertThrows(IOException.class, () -> new WebBundle.Entry(bad, 1));
    }
}
