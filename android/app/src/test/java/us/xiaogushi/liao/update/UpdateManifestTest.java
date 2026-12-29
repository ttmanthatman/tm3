package us.xiaogushi.liao.update;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertThrows;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

import java.util.LinkedHashMap;
import java.util.Map;

/** 纯 JVM 测试：清单模型字段校验、sig 剔除规范化、JSON 往返。 */
public class UpdateManifestTest {

    private static Map<String, Object> validMap() {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("packageName", "us.xiaogushi.liao");
        m.put("versionCode", 3L);
        m.put("versionName", "1.2.0");
        m.put("apkUrl", "https://updates.example.com/liao-3.apk");
        m.put("apkSize", 5242880L);
        m.put("apkSha256", "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
        m.put("notes", "修复若干问题");
        m.put(UpdateManifest.FIELD_SIG, "AAAAbase64sig==");
        return m;
    }

    @Test
    public void fromMap_parsesAllFields() {
        UpdateManifest m = UpdateManifest.fromMap(validMap());
        assertEquals("us.xiaogushi.liao", m.packageName);
        assertEquals(3L, m.versionCode);
        assertEquals("1.2.0", m.versionName);
        assertEquals("https://updates.example.com/liao-3.apk", m.apkUrl);
        assertEquals(5242880L, m.apkSize);
        assertEquals("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad", m.apkSha256);
        assertEquals("修复若干问题", m.notes);
    }

    @Test
    public void fromMap_notesAreOptional() {
        Map<String, Object> m = validMap();
        m.remove("notes");
        assertEquals("", UpdateManifest.fromMap(m).notes);
    }

    @Test
    public void fromMap_rejectsMissingOrWrongTypedFields() {
        assertThrows(UpdateException.class, () -> {
            Map<String, Object> m = validMap();
            m.remove("packageName");
            UpdateManifest.fromMap(m);
        });
        assertThrows(UpdateException.class, () -> {
            Map<String, Object> m = validMap();
            m.put("versionCode", "3"); // 字符串
            UpdateManifest.fromMap(m);
        });
        assertThrows(UpdateException.class, () -> {
            Map<String, Object> m = validMap();
            m.put("versionCode", 3.5); // 小数
            UpdateManifest.fromMap(m);
        });
        assertThrows(UpdateException.class, () -> {
            Map<String, Object> m = validMap();
            m.put("versionCode", 0L); // 非正
            UpdateManifest.fromMap(m);
        });
        assertThrows(UpdateException.class, () -> {
            Map<String, Object> m = validMap();
            m.put("apkSize", -1L); // 非正
            UpdateManifest.fromMap(m);
        });
    }

    @Test
    public void fromMap_rejectsUnsafeApkUrl() {
        assertThrows(UpdateException.class, () -> {
            Map<String, Object> m = validMap();
            m.put("apkUrl", "http://evil.example.com/app.apk"); // http 非 127.0.0.1
            UpdateManifest.fromMap(m);
        });
    }

    @Test
    public void fromMap_rejectsBadSha256() {
        assertThrows(UpdateException.class, () -> {
            Map<String, Object> m = validMap();
            m.put("apkSha256", "deadbeef"); // 非 64 位
            UpdateManifest.fromMap(m);
        });
        assertThrows(UpdateException.class, () -> {
            Map<String, Object> m = validMap();
            m.put("apkSha256", "g" + "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015a"); // 含 g
            UpdateManifest.fromMap(m);
        });
    }

    @Test
    public void canonicalWithoutSig_removesOnlySig_andSortsKeys() {
        Map<String, Object> withSig = validMap();
        Map<String, Object> withoutSig = new LinkedHashMap<>(withSig);
        withoutSig.remove(UpdateManifest.FIELD_SIG);
        byte[] a = UpdateManifest.canonicalWithoutSig(withSig);
        byte[] b = UpdateJson.canonicalBytes(withoutSig);
        assertTrue(java.util.Arrays.equals(a, b));
        // sig 的值不应影响规范化字节（签名字段不参与签名输入）
        withSig.put(UpdateManifest.FIELD_SIG, "changed==");
        assertTrue(java.util.Arrays.equals(UpdateManifest.canonicalWithoutSig(withSig), b));
        // 原始 map 未被修改（fresh map 再算一次，结果一致）
        assertTrue(java.util.Arrays.equals(
                UpdateManifest.canonicalWithoutSig(validMap()), b));
    }

    @Test
    public void toJson_fromJson_roundTrip() {
        UpdateManifest m = UpdateManifest.fromMap(validMap());
        String json = m.toJson();
        assertTrue(json.contains("\"packageName\":\"us.xiaogushi.liao\""));
        UpdateManifest restored = UpdateManifest.fromJson(json);
        assertEquals(m.versionCode, restored.versionCode);
        assertEquals(m.versionName, restored.versionName);
        assertEquals(m.apkUrl, restored.apkUrl);
        assertEquals(m.apkSize, restored.apkSize);
        assertEquals(m.apkSha256, restored.apkSha256);
        assertEquals(m.notes, restored.notes);
    }

    @Test
    public void extractSig_requiresStringField() {
        assertEquals("AAAAbase64sig==", UpdateManifest.extractSig(validMap()));
        assertThrows(UpdateException.class, () -> {
            Map<String, Object> m = validMap();
            m.remove(UpdateManifest.FIELD_SIG);
            UpdateManifest.extractSig(m);
        });
    }
}
