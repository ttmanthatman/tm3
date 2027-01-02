package us.xiaogushi.liao;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.net.Uri;
import android.provider.MediaStore;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/** User-approved export. Never persist credentials in a download URL or expose partial files. */
final class RoomDownload {
    private RoomDownload() {}

    static boolean allowed(String path) {
        return path != null && path.matches("/api/(android/apk/download|files/[0-9]+|music/scores/[0-9]+/pages/[0-9]+|channels/[0-9]+/pinned/files/[a-zA-Z0-9_-]+[.][a-zA-Z0-9]+)");
    }

    static void save(ContentResolver resolver, String origin, String path, String token, String name) throws IOException {
        if (!allowed(path) || token.isEmpty()) throw new IOException("Invalid download");
        HttpURLConnection conn = (HttpURLConnection)new URL(origin + path + "?download=1").openConnection();
        conn.setConnectTimeout(7000);
        conn.setReadTimeout(30000);
        conn.setInstanceFollowRedirects(false);
        conn.setUseCaches(false);
        conn.setRequestProperty("Authorization","Bearer " + token);
        conn.setRequestProperty("Accept-Encoding","identity");
        Uri target = null;
        try {
            if (conn.getResponseCode() != 200) throw new IOException("Download unavailable");
            ContentValues row = new ContentValues();
            row.put(MediaStore.Downloads.DISPLAY_NAME,name);
            row.put(MediaStore.Downloads.MIME_TYPE,conn.getContentType());
            row.put(MediaStore.Downloads.IS_PENDING,1);
            target = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,row);
            if (target == null) throw new IOException("Cannot create download");
            long count = 0;
            try (InputStream input = conn.getInputStream(); OutputStream output = resolver.openOutputStream(target)) {
                if (output == null) throw new IOException("Cannot open download");
                byte[] buffer = new byte[65536];
                for (int n; (n = input.read(buffer)) != -1;) {
                    if (Thread.currentThread().isInterrupted()) throw new IOException("Download interrupted");
                    output.write(buffer,0,n);
                    count += n;
                }
            }
            if (conn.getContentLengthLong() >= 0 && count != conn.getContentLengthLong())
                throw new IOException("Incomplete download");
            row.clear();
            row.put(MediaStore.Downloads.IS_PENDING,0);
            if (resolver.update(target,row,null,null) != 1) throw new IOException("Cannot publish download");
            target = null;
        } finally {
            conn.disconnect();
            if (target != null) resolver.delete(target,null,null);
        }
    }
}
