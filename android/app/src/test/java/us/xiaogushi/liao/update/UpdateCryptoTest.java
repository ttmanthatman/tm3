package us.xiaogushi.liao.update;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotEquals;
import static org.junit.Assert.assertThrows;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.Signature;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.Map;

/** 纯 JVM 测试：SHA256withRSA 验签（JVM 生成密钥对做签名/验签 round-trip，契约与 mjs 相同）。 */
public class UpdateCryptoTest {

    private static KeyPair newKeyPair() throws Exception {
        KeyPairGenerator kpg = KeyPairGenerator.getInstance("RSA");
        kpg.initialize(2048);
        return kpg.generateKeyPair();
    }

    private static String signBase64(java.security.PrivateKey privateKey, byte[] data) throws Exception {
        Signature signer = Signature.getInstance("SHA256withRSA");
        signer.initSign(privateKey);
        signer.update(data);
        return Base64.getEncoder().encodeToString(signer.sign());
    }

    private static Map<String, Object> manifestMap() {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("packageName", "us.xiaogushi.liao");
        m.put("versionCode", 3L);
        m.put("versionName", "1.2.0");
        m.put("apkUrl", "https://updates.example.com/liao-3.apk");
        m.put("apkSize", 5242880L);
        m.put("apkSha256", "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
        m.put("notes", "修复若干问题");
        return m;
    }

    @Test
    public void spkiRoundTrip_preservesKey() throws Exception {
        KeyPair kp = newKeyPair();
        String pubB64 = Base64.getEncoder().encodeToString(kp.getPublic().getEncoded());
        assertEquals(kp.getPublic(), UpdateCrypto.loadSpkiPublicKey(pubB64));
    }

    @Test
    public void loadSpki_rejectsGarbage() {
        assertThrows(Exception.class, () -> UpdateCrypto.loadSpkiPublicKey("not-base64!!!"));
        assertThrows(Exception.class, () -> UpdateCrypto.loadSpkiPublicKey("AAAA"));
    }

    @Test
    public void signVerify_roundTrip_ok() throws Exception {
        KeyPair kp = newKeyPair();
        byte[] canonical = UpdateJson.canonicalBytes(manifestMap());
        String sig = signBase64(kp.getPrivate(), canonical);
        String pubB64 = Base64.getEncoder().encodeToString(kp.getPublic().getEncoded());
        assertTrue(UpdateCrypto.verifySha256Rsa(canonical, sig, UpdateCrypto.loadSpkiPublicKey(pubB64)));
    }

    @Test
    public void verify_fails_onTamperedCanonicalBytes() throws Exception {
        KeyPair kp = newKeyPair();
        byte[] canonical = UpdateJson.canonicalBytes(manifestMap());
        String sig = signBase64(kp.getPrivate(), canonical);
        byte[] tampered = canonical.clone();
        tampered[tampered.length - 1] ^= 0x01;
        String pubB64 = Base64.getEncoder().encodeToString(kp.getPublic().getEncoded());
        assertFalse(UpdateCrypto.verifySha256Rsa(tampered, sig, UpdateCrypto.loadSpkiPublicKey(pubB64)));
    }

    @Test
    public void verify_fails_onWrongKey() throws Exception {
        KeyPair kp = newKeyPair();
        KeyPair other = newKeyPair();
        byte[] canonical = UpdateJson.canonicalBytes(manifestMap());
        String sig = signBase64(kp.getPrivate(), canonical);
        String otherPubB64 = Base64.getEncoder().encodeToString(other.getPublic().getEncoded());
        assertFalse(UpdateCrypto.verifySha256Rsa(canonical, sig, UpdateCrypto.loadSpkiPublicKey(otherPubB64)));
    }

    @Test
    public void verify_treatsMalformedSignatureAsFailure_notCrash() throws Exception {
        KeyPair kp = newKeyPair();
        byte[] canonical = UpdateJson.canonicalBytes(manifestMap());
        String pubB64 = Base64.getEncoder().encodeToString(kp.getPublic().getEncoded());
        assertFalse(UpdateCrypto.verifySha256Rsa(canonical, "not-base64!!!", UpdateCrypto.loadSpkiPublicKey(pubB64)));
        assertFalse(UpdateCrypto.verifySha256Rsa(canonical, "AAAA", UpdateCrypto.loadSpkiPublicKey(pubB64)));
        assertFalse(UpdateCrypto.verifySha256Rsa(canonical, null, UpdateCrypto.loadSpkiPublicKey(pubB64)));
    }

    /** 端到端：签名清单（map + sig）→ 与 AppUpdater 相同的验签路径 → 通过；篡改任一字段 → 拒绝。 */
    @Test
    public void manifestEndToEnd_verifyAndTamperDetection() throws Exception {
        KeyPair kp = newKeyPair();
        String pubB64 = Base64.getEncoder().encodeToString(kp.getPublic().getEncoded());

        Map<String, Object> map = manifestMap();
        byte[] canonical = UpdateManifest.canonicalWithoutSig(map);
        String sig = signBase64(kp.getPrivate(), canonical);
        map.put(UpdateManifest.FIELD_SIG, sig);

        // AppUpdater.doCheck 的同款验证路径
        Map<String, Object> parsed = UpdateManifest.castMap(UpdateJson.parse(UpdateJson.canonicalize(map)));
        String extractedSig = UpdateManifest.extractSig(parsed);
        byte[] canonicalAgain = UpdateManifest.canonicalWithoutSig(parsed);
        assertTrue(UpdateCrypto.verifySha256Rsa(canonicalAgain, extractedSig, UpdateCrypto.loadSpkiPublicKey(pubB64)));
        assertEquals(3L, UpdateManifest.fromMap(parsed).versionCode);

        // 篡改字段 → 失败
        parsed.put("versionCode", 4L);
        assertFalse(UpdateCrypto.verifySha256Rsa(
                UpdateManifest.canonicalWithoutSig(parsed), extractedSig, UpdateCrypto.loadSpkiPublicKey(pubB64)));

        // 移除 sig → extractSig 抛异常
        parsed.remove(UpdateManifest.FIELD_SIG);
        assertThrows(UpdateException.class, () -> UpdateManifest.extractSig(parsed));
    }

    @Test
    public void sha256_knownVector() {
        assertEquals("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
                UpdateCrypto.sha256Hex("abc".getBytes(java.nio.charset.StandardCharsets.UTF_8)));
    }

    @Test
    public void isSha256Hex_validates() {
        String ok = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";
        assertTrue(UpdateCrypto.isSha256Hex(ok));
        assertTrue(UpdateCrypto.isSha256Hex(ok.toUpperCase()));
        assertFalse(UpdateCrypto.isSha256Hex(ok.substring(1))); // 63 位
        assertFalse(UpdateCrypto.isSha256Hex(ok.substring(0, 63) + "g")); // 非法字符
        assertFalse(UpdateCrypto.isSha256Hex(null));
    }

    @Test
    public void hex_isLowercase() {
        String hex = UpdateCrypto.toHex(new byte[]{(byte) 0xAB, 0x0C});
        assertEquals("ab0c", hex);
        assertNotEquals("AB0C", hex);
    }
}
