package us.xiaogushi.liao;

import android.content.Context;
import android.content.res.AssetManager;
import android.net.Uri;
import android.webkit.*;
import org.json.JSONObject;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.*;

/** One immutable mounted build per WebView. Downloading never changes a live page. */
final class WebAssets {
    private final AssetManager apk;
    private final File root, state;
    private final WebBundle packaged, good, active;
    private final String origin;
    private volatile WebBundle pending;
    private volatile boolean closed;
    private final String rejected;
    private static final Object LOCK = new Object();
    private static final String MANIFEST = "android-assets.json";

    WebAssets(Context ctx, String origin, boolean fallback) throws Exception {
        this.origin = origin;
        apk = ctx.getAssets();
        root = new File(ctx.getFilesDir(), "web/" + Room.sha(origin.getBytes(StandardCharsets.UTF_8)));
        Files.createDirectories(root.toPath());
        state = new File(root, "web-state.json");
        try (InputStream input = apk.open("public/" + MANIFEST)) {
            packaged = new WebBundle(new JSONObject(new String(Room.bytes(input, 512 * 1024), StandardCharsets.UTF_8)));
        }
        JSONObject saved;
        synchronized (LOCK) {
            saved = !fallback && state.isFile() ?
                new JSONObject(new String(Files.readAllBytes(state.toPath()), StandardCharsets.UTF_8)) : new JSONObject();
        }
        // A new APK can replace chunks that an older snapshot referenced directly.
        boolean compatible = packaged.build.equals(saved.optString("base"));
        rejected = compatible ? saved.optString("rejected") : "";
        good = compatible && saved.has("good") ? new WebBundle(saved.getJSONObject("good")) : packaged;
        pending = compatible && saved.has("pending") ? new WebBundle(saved.getJSONObject("pending")) : null;
        active = pending != null ? pending : good;
        if (fallback) save(packaged, null, "");
    }

    private boolean included(String path, WebBundle.Entry entry) {
        WebBundle.Entry original = packaged.files.get(path);
        return original != null && original.hash.equals(entry.hash) && original.size == entry.size;
    }

    String version() { return active.version; }
    String pendingVersion() {
        WebBundle next = pending;
        return next == null || next == active ? "" : next.version;
    }

    void close() {
        synchronized (LOCK) { closed = true; }
    }

    // Only the ready signal promotes a candidate. Reject a broken build until the server changes it.
    void confirm() throws Exception {
        if (active == pending) {
            save(active, null, "");
            pending = null;
        }
    }

    boolean reject() throws Exception {
        if (active == packaged) return false;
        save(active == good ? packaged : good, null, active.build);
        return true;
    }

    private void save(WebBundle working, WebBundle next, String broken) throws Exception {
        JSONObject out = new JSONObject().put("base", packaged.build).put("rejected", broken);
        if (working != packaged) out.put("good", working.manifest);
        if (next != null) out.put("pending", next.manifest);
        byte[] bytes = out.toString().getBytes(StandardCharsets.UTF_8);
        synchronized (LOCK) {
            if (closed) throw new InterruptedIOException("页面已关闭");
            replace(state, bytes);
        }
    }

    // Probe with only the digest. A 204 avoids re-downloading an unchanged manifest.
    boolean refresh() throws Exception {
        WebBundle waiting = pending;
        String current = waiting != null ? waiting.build : !rejected.isEmpty() ? rejected : active.build;
        JSONObject data;
        try {
            data = Room.json(origin + "/api/android/assets?current=" + current, "");
        } catch (Room.Status status) {
            if (status.code == 204 || status.code == 404) return false;
            throw status;
        }
        WebBundle next = new WebBundle(data);
        if (next.build.equals(current) || next.build.equals(rejected)) return false;
        if (next.build.equals(active.build)) {
            if (waiting != null) {
                save(active, null, rejected);
                pending = null;
            }
            return false;
        }
        for (Map.Entry<String,WebBundle.Entry> item : next.files.entrySet()) {
            if (closed || Thread.currentThread().isInterrupted()) throw new InterruptedIOException();
            String path = item.getKey();
            WebBundle.Entry entry = item.getValue();
            if (included(path, entry)) continue;
            File dest = new File(root, entry.hash);
            if (dest.isFile() && dest.length() == entry.size && Room.sha(Files.readAllBytes(dest.toPath())).equals(entry.hash)) continue;
            byte[] bytes = Room.read(origin + "/" + path, "", entry.size);
            if (bytes.length != entry.size || !Room.sha(bytes).equals(entry.hash)) throw new IOException("资源校验失败");
            replace(dest, bytes);
        }
        save(active, next, "");
        pending = next;
        return true;
    }

    private static void replace(File dest, byte[] bytes) throws IOException {
        File tmp = File.createTempFile("update", ".part", dest.getParentFile());
        try {
            Files.write(tmp.toPath(), bytes);
            Files.move(tmp.toPath(), dest.toPath(), java.nio.file.StandardCopyOption.ATOMIC_MOVE);
        } finally { Files.deleteIfExists(tmp.toPath()); }
    }

    static boolean same(String origin, Uri uri) {
        return uri != null && origin.equals(uri.getScheme() + "://" + uri.getEncodedAuthority());
    }

    WebResourceResponse intercept(WebResourceRequest request) {
        Uri uri = request.getUrl();
        if (!same(origin, uri) || !"GET".equals(request.getMethod())) return null;
        String raw = uri.getEncodedPath();
        String path = "/".equals(raw) ? "index.html" : raw.substring(1);
        try {
            WebBundle.Entry item = active.files.get(path);
            if (item == null) return null;
            String hash = item.hash;
            InputStream stream = included(path, item) ? apk.open("public/" + path) : new FileInputStream(new File(root, hash));
            String mime = (path.endsWith(".js") || path.endsWith(".mjs")) ? "text/javascript" : path.endsWith(".css") ? "text/css" :
                path.endsWith(".html") ? "text/html" : URLConnectionGuess.mime(path);
            Map<String,String> headers = new HashMap<>();
            headers.put("Cache-Control", "no-store");
            headers.put("X-Content-Type-Options", "nosniff");
            if (path.equals("index.html")) headers.put("Content-Security-Policy",
                "default-src 'self'; base-uri 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; font-src 'self' data:; connect-src 'self' "
                    + origin.replaceFirst("^http","ws") + " blob:; media-src 'self' blob: data: https:; worker-src 'self' blob:; frame-src 'self' blob: https:; object-src 'none'");
            return new WebResourceResponse(mime, mime.startsWith("text/") ? "utf-8" : null, 200, "OK", headers, stream);
        } catch (Exception e) {
            android.util.Log.w("WebAssets", "Missing local resource");
            return new WebResourceResponse("text/plain", "utf-8", 503, "Unavailable", Collections.emptyMap(), null);
        }
    }

    private static final class URLConnectionGuess {
        static String mime(String path) {
            if (path.endsWith(".json")) return "application/json";
            if (path.endsWith(".svg")) return "image/svg+xml";
            if (path.endsWith(".webp")) return "image/webp";
            if (path.endsWith(".wasm")) return "application/wasm";
            String type = java.net.URLConnection.guessContentTypeFromName(path);
            return type == null ? "application/octet-stream" : type;
        }
    }
}
