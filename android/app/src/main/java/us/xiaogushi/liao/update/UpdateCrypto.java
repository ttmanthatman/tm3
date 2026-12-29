package us.xiaogushi.liao.update;

import java.security.GeneralSecurityException;
import java.security.KeyFactory;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.PublicKey;
import java.security.Signature;
import java.security.spec.X509EncodedKeySpec;
import java.util.Base64;

/**
 * 更新清单验签与摘要工具。
 *
 * 纯 JDK 实现（java.security + java.util.Base64），可在纯 JVM 单测中运行。
 * 算法契约：RSA（X.509 SPKI 公钥）+ SHA256withRSA，签名输入为
 * {@link UpdateManifest#canonicalWithoutSig(java.util.Map)} 产出的规范化字节。
 */
public final class UpdateCrypto {

    private UpdateCrypto() {
    }

    /**
     * 从 base64 编码的 DER SubjectPublicKeyInfo（SPKI）加载 RSA 公钥。
     * 该 base64 值即构建注入的 {@code BuildConfig.UPDATE_KEY}。
     */
    public static PublicKey loadSpkiPublicKey(String base64Spki) throws GeneralSecurityException {
        if (base64Spki == null || base64Spki.trim().isEmpty()) {
            throw new GeneralSecurityException("公钥为空");
        }
        byte[] der = Base64.getDecoder().decode(base64Spki.trim());
        return KeyFactory.getInstance("RSA").generatePublic(new X509EncodedKeySpec(der));
    }

    /**
     * 用 SHA256withRSA 验证 base64 签名。任何格式问题（非法 base64、非法签名结构、
     * 密钥不匹配）一律按“验证失败”返回 false，绝不抛出。
     */
    public static boolean verifySha256Rsa(byte[] canonicalBytes, String signatureBase64, PublicKey publicKey) {
        if (canonicalBytes == null || signatureBase64 == null || publicKey == null) {
            return false;
        }
        try {
            byte[] sig = Base64.getDecoder().decode(signatureBase64.trim());
            Signature verifier = Signature.getInstance("SHA256withRSA");
            verifier.initVerify(publicKey);
            verifier.update(canonicalBytes);
            return verifier.verify(sig);
        } catch (IllegalArgumentException | GeneralSecurityException e) {
            return false;
        }
    }

    /** SHA-256 摘要（小写十六进制）。 */
    public static String sha256Hex(byte[] data) {
        try {
            return toHex(MessageDigest.getInstance("SHA-256").digest(data));
        } catch (NoSuchAlgorithmException e) {
            throw new UpdateException("JVM 缺少 SHA-256 实现", e);
        }
    }

    /** 字节转小写十六进制。 */
    public static String toHex(byte[] bytes) {
        StringBuilder sb = new StringBuilder(bytes.length * 2);
        for (byte b : bytes) {
            int v = b & 0xFF;
            sb.append("0123456789abcdef".charAt(v >>> 4)).append("0123456789abcdef".charAt(v & 0x0F));
        }
        return sb.toString();
    }

    /** 是否为合法的 SHA-256 十六进制摘要字符串（64 位，大小写均可）。 */
    public static boolean isSha256Hex(String s) {
        if (s == null || s.length() != 64) {
            return false;
        }
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            boolean ok = (c >= '0' && c <= '9') || (c >= 'a' && c <= 'f') || (c >= 'A' && c <= 'F');
            if (!ok) {
                return false;
            }
        }
        return true;
    }
}
