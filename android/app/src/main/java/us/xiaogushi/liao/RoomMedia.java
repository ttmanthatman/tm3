package us.xiaogushi.liao;

import android.media.MediaDataSource;
import java.io.IOException;
import java.net.HttpURLConnection;
import java.net.URL;
import java.io.InputStream;

/** Seekable authenticated media, without URL credentials or redirected requests. */
final class RoomMedia extends MediaDataSource {
    private final String url, token;
    private static final int BLOCK = 512 * 1024;
    private long size = -1, start = -1;
    private byte[] block = new byte[0];
    private volatile boolean closed;

    RoomMedia(String url, String token) {
        this.url = url;
        this.token = token;
    }
    private void load(long offset) throws IOException {
        if (closed) throw new IOException("closed");
        HttpURLConnection conn = (HttpURLConnection)new URL(url).openConnection();
        conn.setConnectTimeout(7000);
        conn.setReadTimeout(12000);
        conn.setInstanceFollowRedirects(false);
        conn.setUseCaches(false);
        conn.setRequestProperty("Authorization","Bearer " + token);
        conn.setRequestProperty("Range","bytes=" + offset + "-" + (offset+BLOCK-1));
        try {
            String range = conn.getHeaderField("Content-Range");
            if (conn.getResponseCode() != 206 || range == null || !range.matches("bytes " + offset + "-[0-9]+/[0-9]+"))
                throw new IOException("server does not support byte ranges");
            size = Long.parseLong(range.substring(range.indexOf('/')+1));
            try (InputStream input = conn.getInputStream()) {
                block = Room.bytes(input,BLOCK);
                start = offset;
            }
        } finally { conn.disconnect(); }
    }
    @Override public synchronized long getSize() throws IOException {
        if (size < 0) load(0);
        return size;
    }
    @Override public synchronized int readAt(long pos, byte[] buffer, int offset, int length) throws IOException {
        if (pos < 0 || pos >= getSize() || closed) return -1;
        if (pos < start || pos >= start + block.length) load(pos);
        int n = Math.min(length,block.length-(int)(pos-start));
        System.arraycopy(block,(int)(pos-start),buffer,offset,n);
        return n;
    }
    @Override public void close() { closed = true; }
}
