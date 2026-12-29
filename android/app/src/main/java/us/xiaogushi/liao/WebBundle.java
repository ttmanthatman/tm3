package us.xiaogushi.liao;

import org.json.JSONObject;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.regex.Pattern;

/** Only application resources are allowed. Never shadow an API, upload or authenticated URL. */
final class WebBundle {
    private static final Pattern CHUNK = Pattern.compile("assets/[A-Za-z0-9_-][A-Za-z0-9_.-]*");
    private static final Pattern PUBLIC = Pattern.compile(
        "(?:images|themes|bottles)/(?:[A-Za-z0-9_-][A-Za-z0-9_.-]*/)*[A-Za-z0-9_-][A-Za-z0-9_.-]*\\.(?:png|webp|svg|jpe?g|gif|avif|json|woff2?|ttf|ico)",
        Pattern.CASE_INSENSITIVE);
    private static final Pattern DIGEST = Pattern.compile("[0-9a-f]{64}");
    final JSONObject manifest;
    final String build, version;
    final SortedMap<String,Entry> files = new TreeMap<>();

    static final class Entry {
        final String hash;
        final int size;
        Entry(String hash, long size) throws IOException {
            if (!DIGEST.matcher(hash).matches() || size < 1 || size > 16 * 1024 * 1024)
                throw new IOException("资源信息无效");
            this.hash = hash;
            this.size = (int) size;
        }
    }

    static boolean allowed(String name, boolean extra) {
        if (name.length() > 512 || name.contains("..")) return false;
        if (extra) return name.equals("manifest.json") || PUBLIC.matcher(name).matches();
        return name.equals("index.html") || name.equals("chat-startup.js") ||
            (CHUNK.matcher(name).matches() && !name.endsWith(".map"));
    }

    WebBundle(JSONObject value) throws Exception {
        manifest = value;
        build = value.getString("build");
        version = value.getString("version");
        if (value.getInt("format") != 2 || !value.getBoolean("settingsMenu") ||
            !version.matches("[0-9]+[.][0-9]+[.][0-9]+[a-zA-Z0-9.+-]{0,40}") || !DIGEST.matcher(build).matches())
            throw new IOException("不兼容的页面清单");
        read(value.getJSONObject("files"), false);
        read(value.getJSONObject("publicFiles"), true);
        if (!files.containsKey("index.html") || !files.containsKey("chat-startup.js") ||
            !files.containsKey("manifest.json") || files.keySet().stream().noneMatch(n -> n.startsWith("assets/") && n.endsWith(".js")))
            throw new IOException("页面入口不完整");
        long total = 0;
        StringBuilder canonical = new StringBuilder(version).append('\n');
        for (Map.Entry<String,Entry> item : files.entrySet()) {
            Entry entry = item.getValue();
            total += entry.size;
            canonical.append(item.getKey()).append(':').append(entry.size).append(':').append(entry.hash).append('\n');
        }
        if (total > 128L * 1024 * 1024 || !Room.sha(canonical.toString().getBytes(StandardCharsets.UTF_8)).equals(build))
            throw new IOException("页面清单校验失败");
    }

    private void read(JSONObject group, boolean extra) throws Exception {
        if (files.size() + group.length() > 1500) throw new IOException("资源数量过多");
        for (Iterator<String> it = group.keys(); it.hasNext();) {
            String name = it.next();
            if (!allowed(name, extra)) throw new IOException("资源路径无效");
            JSONObject item = group.getJSONObject(name);
            files.put(name, new Entry(item.getString("sha256"), item.getLong("size")));
        }
    }
}
