package us.xiaogushi.liao;

import java.nio.charset.StandardCharsets;
import java.security.*;
import java.util.Base64;
import org.junit.Test;
import static org.junit.Assert.*;

public class RoomTest {
    @Test public void restrictDownloadsToKnownEndpoints() {
        assertTrue(RoomDownload.allowed("/api/files/300"));
        assertTrue(RoomDownload.allowed("/api/channels/1/pinned/files/a-9.webp"));
        assertTrue(RoomDownload.allowed("/api/android/apk/download"));
        for (String path : new String[] {"/api/android/apk/download?token=x", "/api/admin/android/apk",
                "/api/android/apk/download/extra", "//foreign.example/api/files/300", "/api/files/3?token=x", "/api/files/../../admin", "/api/auth/me"})
            assertFalse(RoomDownload.allowed(path));
    }
    @Test public void normalizeAddresses() {
        assertEquals("https://chat.example", Room.normalize(" CHAT.example:443/ "));
        assertEquals("http://192.168.1.1:3000", Room.normalize("http://192.168.1.1:3000"));
        assertEquals("https://[::1]:444", Room.normalize("[::1]:444"));
        for (String invalid : new String[] {"", "file:///data", "javascript:alert(1)", "http://127.1", "http://chat:0",
                "chat:70000", "chat#fragment", "chat?token=bad", "chat/a", "user@chat", "https://x\\@evil", "http://0177.0.0.1"}) {
            assertThrows(IllegalArgumentException.class, () -> Room.normalize(invalid));
        }
    }

    @Test public void signatureBindsOriginDestinationAndFreshness() throws Exception {
        KeyPairGenerator generator = KeyPairGenerator.getInstance("RSA");
        generator.initialize(2048);
        KeyPair keys = generator.generateKeyPair();
        Signature signer = Signature.getInstance("SHA256withRSA");
        signer.initSign(keys.getPrivate());
        signer.update("room-v1\nchallenge\nhttps://old.example\nhttps://new.example".getBytes(StandardCharsets.UTF_8));
        String sig = Base64.getEncoder().encodeToString(signer.sign());
        String key = Base64.getEncoder().encodeToString(keys.getPublic().getEncoded());
        assertTrue(Room.verify(key,"challenge","https://old.example","https://new.example",sig));
        assertFalse(Room.verify(key,"replay","https://old.example","https://new.example",sig));
        assertFalse(Room.verify(key,"challenge","https://old.example","https://evil.example",sig));
        assertFalse(Room.verify(key,"challenge","https://evil.example","https://new.example",sig));
        assertFalse(Room.trustedTransport("http://chat.example"));
    }
}
