package us.xiaogushi.liao.update;

import java.util.LinkedHashMap;
import java.util.Map;

/**
 * 签名更新清单模型（与 scripts/android-update.mjs 共享契约）。
 *
 * 字段：packageName / versionCode / versionName / apkUrl / apkSize(字节) /
 * apkSha256(64 位十六进制) / notes(可选)；顶层另带 sig 字段
 * = base64(SHA256withRSA(canonical(剔除 sig 字段后的清单)))。
 */
public final class UpdateManifest {

    public static final String FIELD_SIG = "sig";

    private String signedDocument;
    public final String packageName;
    public final long versionCode;
    public final String versionName;
    public final String apkUrl;
    public final long apkSize;
    public final String apkSha256;
    public final String notes;

    private UpdateManifest(String packageName, long versionCode, String versionName,
                           String apkUrl, long apkSize, String apkSha256, String notes) {
        this.packageName = packageName;
        this.versionCode = versionCode;
        this.versionName = versionName;
        this.apkUrl = apkUrl;
        this.apkSize = apkSize;
        this.apkSha256 = apkSha256;
        this.notes = notes;
    }

    /** 从已验签的 JSON 树中提取并校验清单。任何字段缺失/类型错误均抛 {@link UpdateException}。 */
    public static UpdateManifest fromMap(Map<String, Object> map) {
        String pkg = requireString(map, "packageName");
        long versionCode = requireLong(map, "versionCode");
        String versionName = requireString(map, "versionName");
        String apkUrl = requireString(map, "apkUrl");
        long apkSize = requireLong(map, "apkSize");
        String sha = requireString(map, "apkSha256");
        Object notesObj = map.get("notes");
        if (notesObj != null && !(notesObj instanceof String)) {
            throw new UpdateException("清单字段 notes 必须为字符串");
        }
        String notes = notesObj == null ? "" : (String) notesObj;

        if (pkg.trim().isEmpty()) {
            throw new UpdateException("清单 packageName 为空");
        }
        if (versionCode <= 0) {
            throw new UpdateException("清单 versionCode 必须为正整数");
        }
        if (versionName.trim().isEmpty()) {
            throw new UpdateException("清单 versionName 为空");
        }
        String urlErr = UpdateUrls.checkDownloadUrl(apkUrl);
        if (urlErr != null) {
            throw new UpdateException("清单 apkUrl 不合法：" + urlErr);
        }
        if (apkSize <= 0) {
            throw new UpdateException("清单 apkSize 必须为正整数");
        }
        if (!UpdateCrypto.isSha256Hex(sha)) {
            throw new UpdateException("清单 apkSha256 必须为 64 位十六进制摘要");
        }
        UpdateManifest result = new UpdateManifest(pkg, versionCode, versionName, apkUrl, apkSize, sha, notes);
        result.signedDocument = UpdateJson.canonicalize(map);
        return result;
    }

    /**
     * 计算“剔除 sig 字段后的规范化字节”——即签名输入。
     * 规范化规则见 {@link UpdateJson}（键按 UTF-16 码元字典序、紧凑无空白、UTF-8）。
     */
    public static byte[] canonicalWithoutSig(Map<String, Object> manifest) {
        Map<String, Object> copy = new LinkedHashMap<>(manifest);
        copy.remove(FIELD_SIG);
        return UpdateJson.canonicalBytes(copy);
    }

    /** 提取顶层 sig 字段（base64 签名）。缺失或类型错误抛 {@link UpdateException}。 */
    public static String extractSig(Map<String, Object> manifest) {
        Object sig = manifest.get(FIELD_SIG);
        if (!(sig instanceof String) || ((String) sig).trim().isEmpty()) {
            throw new UpdateException("清单缺少 sig 签名字段");
        }
        return (String) sig;
    }

    /** 将清单序列化为 JSON（规范化形式），用于本地持久化（pending 记录）。 */
    public String toJson() { return signedDocument; }

    /** Installation rechecks the persisted signature and APK, including after process death. */
    public static UpdateManifest fromJson(String json) {
        Object parsed = UpdateJson.parse(json);
        if (!(parsed instanceof Map)) {
            throw new UpdateException("本地清单记录损坏");
        }
        return fromMap(castMap(parsed));
    }

    @SuppressWarnings("unchecked")
    static Map<String, Object> castMap(Object parsed) {
        if (!(parsed instanceof Map)) {
            throw new UpdateException("清单必须是 JSON 对象");
        }
        return (Map<String, Object>) parsed;
    }

    private static String requireString(Map<String, Object> map, String key) {
        Object v = map.get(key);
        if (!(v instanceof String)) {
            throw new UpdateException("清单字段 " + key + " 必须为字符串");
        }
        return (String) v;
    }

    private static long requireLong(Map<String, Object> map, String key) {
        Object v = map.get(key);
        if (v instanceof Long) {
            return (Long) v;
        }
        if (v instanceof Double) {
            throw new UpdateException("清单字段 " + key + " 必须为整数字面量（禁止小数/指数）");
        }
        throw new UpdateException("清单字段 " + key + " 必须为整数");
    }
}
