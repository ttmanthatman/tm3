package us.xiaogushi.liao;

import android.content.Context;
import android.net.Uri;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.util.Log;
import org.json.*;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.util.*;

/** Private per-room/account files. Revalidate permission and ETag even on hits.
 * Stream into a temporary file. Only a complete response can become a cache entry. */
final class RoomCache {
    private final String origin, credential;
    private final int account, channel;
    private final File root;
    private static final Object LOCK = new Object();

    RoomCache(Context context, String origin, int account, int channel, String credential) {
        this.origin = origin;
        this.account = account;
        this.channel = channel;
        this.credential = credential;
        this.root = new File(context.getCacheDir(), "media/" + digest(origin) + "/" + account);
    }

    private static String digest(String value) {
        try { return Room.sha(value.getBytes(StandardCharsets.UTF_8)); }
        catch (java.security.GeneralSecurityException error) { throw new IllegalStateException(error); }
    }

    private JSONObject metadata(File file) throws Exception {
        return new JSONObject(new String(Files.readAllBytes(file.toPath()), StandardCharsets.UTF_8));
    }

    JSONArray list() {
        JSONArray items = new JSONArray();
        File[] files = root.listFiles((dir, name) -> name.matches("[a-f0-9]{64}\\.json"));
        if (files == null) return items;
        for (File file : files) {
            try {
                String id = file.getName().substring(0,64);
                File data = new File(root,id);
                JSONObject item = metadata(file);
                if (data.isFile() && item.getLong("bytes") == data.length()) {
                    item.remove("etag");
                    items.put(item.put("id","native:" + id).put("accountId",account).put("source","native"));
                }
            } catch (Exception error) { Log.w("RoomCache","Incomplete entry"); }
        }
        return items;
    }

    JSONArray remove(JSONArray ids) {
        JSONArray removed = new JSONArray();
        synchronized (LOCK) {
            for (int i=0; i<ids.length(); i++) {
                String key = ids.optString(i);
                if (!key.matches("native:[0-9a-f]{64}")) continue;
                try {
                    String id = key.substring(7);
                    Files.deleteIfExists(new File(root,id).toPath());
                    Files.deleteIfExists(new File(root,id+".json").toPath());
                    removed.put(key);
                } catch (IOException error) { Log.w("RoomCache","Cannot remove entry"); }
            }
        }
        return removed;
    }

    WebResourceResponse intercept(WebResourceRequest request) {
        Uri uri = request.getUrl();
        String path = uri.getEncodedPath();
        if (!"GET".equals(request.getMethod()) || request.isForMainFrame() || !WebAssets.same(origin,uri)
                || path == null || !path.matches("/api/(files/[0-9]+|music/tracks/[0-9]+/stream|books/[0-9]+/narration/stream)")
                || credential.isEmpty() || !credential.equals(uri.getQueryParameter("token"))
                || uri.getQueryParameter("download") != null) return null;
        String range = request.getRequestHeaders().get("Range");
        if (range != null && !range.equals("bytes=0-")) return null;
        HttpURLConnection conn = null;
        try {
            Uri.Builder clean = uri.buildUpon().clearQuery().fragment(null);
            for (String key : uri.getQueryParameterNames()) {
                if (key.equals("token")) continue;
                if (!key.equals("item") && !key.equals("thumb")) return null;
                clean.appendQueryParameter(key,uri.getQueryParameter(key));
            }
            String url = clean.build().toString();
            String id = digest(url);
            Files.createDirectories(root.toPath());
            File data = new File(root,id), info = new File(root,id+".json");
            conn = (HttpURLConnection)new URL(url).openConnection();
            conn.setInstanceFollowRedirects(false);
            conn.setConnectTimeout(5000);
            conn.setReadTimeout(15000);
            conn.setUseCaches(false);
            conn.setRequestProperty("Authorization","Bearer " + credential);
            conn.setRequestProperty("Accept-Encoding","identity");
            if (range != null) conn.setRequestProperty("Range",range);
            JSONObject previous = info.isFile() && data.isFile() ? metadata(info) : null;
            if (previous != null && previous.getLong("bytes") == data.length())
                conn.setRequestProperty("If-None-Match",previous.getString("etag"));
            int status = conn.getResponseCode();
            boolean hit = status == 304 && previous != null;
            if (!hit && status != (range == null ? 200 : 206)) return null;
            String mime = conn.getContentType(), etag = conn.getHeaderField("ETag");
            String disposition = conn.getHeaderField("Content-Disposition");
            if (mime == null || etag == null || disposition == null || !mime.matches("(image/(jpeg|webp|gif|png|avif)|audio/[a-zA-Z0-9.+-]+|video/[a-zA-Z0-9.+-]+|application/(pdf|octet-stream|zip))")) return null;
            long length = hit ? previous.getLong("bytes") : conn.getContentLengthLong();
            if (length <= 0) return null;
            Map<String,String> headers = new HashMap<>();
            headers.put("Content-Disposition",disposition);
            headers.put("Content-Length",Long.toString(length));
            headers.put("Cache-Control","no-store");
            headers.put("X-Content-Type-Options","nosniff");
            headers.put("Cross-Origin-Resource-Policy","same-origin");
            headers.put("Content-Security-Policy","sandbox; default-src 'none'");
            headers.put("Accept-Ranges","bytes");
            if (range != null) headers.put("Content-Range","bytes 0-" + (length-1) + "/" + length);
            InputStream stream;
            if (hit) {
                synchronized (LOCK) {
                    if (!etag.equals(metadata(info).getString("etag")) || data.length() != length) return null;
                    stream = new FileInputStream(data);
                }
            } else {
                String kind = path.contains("/music/") ? "音乐" : path.contains("/books/") ? "图书" :
                        (mime.startsWith("application/") ? "文件" : "媒体");
                int pos = disposition.indexOf("''");
                String name = pos < 0 ? kind : Uri.decode(disposition.substring(pos+2));
                JSONObject item = new JSONObject().put("name",name).put("bytes",length).put("type",kind)
                        .put("date",System.currentTimeMillis()).put("etag",etag)
                        .put("channelKnown",channel > 0 && path.contains("/files/"))
                        .put("channelId",path.contains("/files/") ? channel : 0);
                stream = new CopyStream(conn, data, info, item, length);
                conn = null;
            }
            return new WebResourceResponse(mime,null,range == null ? 200 : 206,range == null ? "OK" : "Partial Content",headers,stream);
        } catch (Exception error) {
            Log.w("RoomCache","Falling back to regular request");
            return null;
        } finally { if (conn != null) conn.disconnect(); }
    }

    private static final class CopyStream extends FilterInputStream {
        final HttpURLConnection conn;
        final File data, info, tmp;
        final JSONObject item;
        final long size;
        long count;
        OutputStream out;

        CopyStream(HttpURLConnection conn, File data, File info, JSONObject item, long size) throws IOException {
            super(conn.getInputStream());
            this.conn = conn; this.data = data; this.info = info; this.item = item; this.size = size;
            tmp = File.createTempFile("media", ".part", data.getParentFile());
            out = new BufferedOutputStream(new FileOutputStream(tmp));
        }
        @Override public int read() throws IOException {
            byte[] one = new byte[1];
            return read(one,0,1) == -1 ? -1 : one[0]&255;
        }
        @Override public int read(byte[] b, int off, int len) throws IOException {
            int n = super.read(b,off,len);
            if (n <= 0 || out == null) return n;
            try {
                out.write(b,off,n);
                count += n;
                if (count == size) {
                    out.close();
                    out = null;
                    synchronized (LOCK) {
                        Files.deleteIfExists(info.toPath());
                        Files.move(tmp.toPath(), data.toPath(), StandardCopyOption.ATOMIC_MOVE);
                        Files.write(info.toPath(),item.toString().getBytes(StandardCharsets.UTF_8));
                    }
                }
            } catch (IOException error) {
                Log.w("RoomCache","Storage unavailable, streaming only");
                try { outClose(); } catch (IOException closeError) { Log.w("RoomCache","File close failed"); }
            }
            return n;
        }
        private void outClose() throws IOException {
            try { if (out != null) out.close(); }
            finally { out = null; Files.deleteIfExists(tmp.toPath()); }
        }
        @Override public void close() throws IOException {
            try { super.close(); }
            finally { conn.disconnect(); outClose(); }
        }
    }
}
