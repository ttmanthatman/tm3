package us.xiaogushi.liao;

import android.content.SharedPreferences;
import org.json.JSONObject;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.security.spec.X509EncodedKeySpec;
import java.util.Base64;
import java.util.Locale;
import java.util.UUID;

/** Discovery never sends credentials, follows redirects or relaxes TLS verification. */
final class Room {
    final String origin, version, key, next;
    Room(String origin, String version, String key, String next) {
        this.origin = origin;
        this.version = version;
        this.key = key;
        this.next = next;
    }

    static String normalize(String value) {
        String raw = value.trim();
        if (raw.length() > 512 || raw.isEmpty() || raw.contains("\\") || raw.contains("@") || raw.contains("%"))
            throw new IllegalArgumentException("请输入完整的域名或 IP");
        if (!raw.contains("://")) raw = "https://" + raw;
        URI uri = URI.create(raw);
        String scheme = uri.getScheme().toLowerCase(Locale.ROOT);
        String host = uri.getHost();
        int port = uri.getPort();
        if (!(scheme.equals("https") || scheme.equals("http")) || host == null || uri.getRawAuthority().endsWith(":")
                || uri.getRawQuery() != null || uri.getRawFragment() != null || port == 0 || port > 65535
                || !(uri.getRawPath().isEmpty() || uri.getRawPath().equals("/")))
            throw new IllegalArgumentException("只填写 HTTP 或 HTTPS 地址和端口");
        boolean standard = port == -1 || port == (scheme.equals("https") ? 443 : 80);
        if (host.contains(":") && !host.startsWith("[")) host = "[" + host + "]";
        if (host.matches("[0-9.]+")) {
            String[] parts = host.split("\\.", -1);
            if (parts.length != 4) throw new IllegalArgumentException("IP 格式不正确");
            for (String part : parts) if (!part.matches("0|[1-9][0-9]{0,2}") || Integer.parseInt(part) > 255)
                throw new IllegalArgumentException("IP 格式不正确");
        }
        return scheme + "://" + host.toLowerCase(Locale.ROOT) + (standard ? "" : ":" + port);
    }

    static boolean trustedTransport(String origin) {
        return origin.startsWith("https://") || (BuildConfig.DEBUG && origin.startsWith("http://127.0.0.1:"));
    }

    static class Status extends IOException {
        final int code;
        Status(int code) { super("HTTP " + code); this.code = code; }
    }

    static byte[] read(String url, String token, int max) throws IOException {
        HttpURLConnection conn = (HttpURLConnection) new URL(url).openConnection();
        conn.setConnectTimeout(5000);
        conn.setReadTimeout(9000);
        conn.setInstanceFollowRedirects(false);
        conn.setUseCaches(false);
        if (!token.isEmpty()) conn.setRequestProperty("Authorization", "Bearer " + token);
        try {
            int code = conn.getResponseCode();
            if (code != 200) throw new Status(code);
            try (InputStream input = conn.getInputStream()) { return bytes(input, max); }
        } finally { conn.disconnect(); }
    }

    static byte[] bytes(InputStream input, int max) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buffer = new byte[16384];
        for (int n; (n = input.read(buffer)) != -1;) {
            if (out.size() + n > max) throw new IOException("响应过大");
            out.write(buffer, 0, n);
        }
        return out.toByteArray();
    }

    static JSONObject json(String url, String token) throws Exception {
        return new JSONObject(new String(read(url, token, 512 * 1024), StandardCharsets.UTF_8));
    }

    static String sha(byte[] bytes) throws GeneralSecurityException {
        StringBuilder text = new StringBuilder();
        for (byte b : MessageDigest.getInstance("SHA-256").digest(bytes))
            text.append(Character.forDigit((b >> 4) & 15, 16)).append(Character.forDigit(b & 15, 16));
        return text.toString();
    }

    static boolean verify(String publicKey, String nonce, String origin, String next, String signature) throws GeneralSecurityException {
        PublicKey key = KeyFactory.getInstance("RSA").generatePublic(new X509EncodedKeySpec(Base64.getDecoder().decode(publicKey)));
        if (!(key instanceof java.security.interfaces.RSAPublicKey) ||
                ((java.security.interfaces.RSAPublicKey)key).getModulus().bitLength() < 2048) return false;
        Signature check = Signature.getInstance("SHA256withRSA");
        check.initVerify(key);
        check.update(("room-v1\n" + nonce + "\n" + origin + "\n" + next).getBytes(StandardCharsets.UTF_8));
        return check.verify(Base64.getDecoder().decode(signature));
    }

    static Room probe(String origin, String pinned) throws Exception {
        String nonce = UUID.randomUUID().toString().replace("-", "");
        JSONObject identity;
        try {
            identity = json(origin + "/api/android/identity?nonce=" + nonce + "&origin=" + URLEncoder.encode(origin, "UTF-8"), "");
        } catch (Status status) {
            if (status.code != 404 || !pinned.isEmpty()) throw status;
            identity = json(origin + "/api/health", "");
            if (!identity.optBoolean("ok")) throw new IOException("无效服务");
            identity.put("version", json(origin + "/api/version", "").getString("version"));
        }
        if (!"team-chat".equals(identity.getString("name")) || identity.optInt("protocol", 1) != 1)
            throw new IOException("服务不兼容");
        String version = identity.getString("version");
        if (!version.matches("[0-9]+[.][0-9]+[.][0-9]+[a-zA-Z0-9.+-]*")) throw new IOException("版本不兼容");
        String key = identity.optString("publicKey");
        String next = identity.optString("next");
        if (!pinned.isEmpty() && !pinned.equals(key)) throw new GeneralSecurityException("身份已变更");
        if (!key.isEmpty() && !verify(key, nonce, origin, next, identity.getString("signature")))
            throw new GeneralSecurityException("签名无效");
        if (key.isEmpty() || !trustedTransport(origin)) next = "";
        if (!next.isEmpty() && (!normalize(next).equals(next) || !trustedTransport(next))) next = "";
        return new Room(origin, version, key, next);
    }

    void remember(SharedPreferences prefs) {
        var list = new java.util.LinkedHashSet<>(prefs.getStringSet("rooms", java.util.Collections.emptySet()));
        list.add(origin);
        prefs.edit().putStringSet("rooms", list).putString("current", origin)
                .putString("pin:" + origin, key).putString("version:" + origin, version).apply();
    }
}
