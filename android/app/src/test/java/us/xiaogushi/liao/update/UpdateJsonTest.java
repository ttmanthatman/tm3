package us.xiaogushi.liao.update;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNotEquals;
import static org.junit.Assert.assertThrows;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** 纯 JVM 测试：JSON 解析与规范化契约（与 scripts/android-update.mjs 共享）。 */
public class UpdateJsonTest {

    private static Map<String, Object> mapOf(Object... kv) {
        Map<String, Object> m = new LinkedHashMap<>();
        for (int i = 0; i < kv.length; i += 2) {
            m.put((String) kv[i], kv[i + 1]);
        }
        return m;
    }

    // ---------------- 规范化：键排序与紧凑 ----------------

    @Test
    public void canonical_sortsTopLevelKeys_andIsCompact() {
        assertEquals("{\"a\":2,\"b\":1}",
                UpdateJson.canonicalize(mapOf("b", 1L, "a", 2L)));
    }

    @Test
    public void canonical_sortsNestedKeys_andFormatsLiterals() {
        Map<String, Object> inner = mapOf("y", 1L, "x", Arrays.asList(true, null));
        Map<String, Object> outer = mapOf("z", inner, "a", "s");
        assertEquals("{\"a\":\"s\",\"z\":{\"x\":[true,null],\"y\":1}}",
                UpdateJson.canonicalize(outer));
    }

    @Test
    public void canonical_isStableAcrossWhitespaceAndKeyOrder() {
        Map<String, Object> a = mapOf("b", 1L, "a", mapOf("d", 1L, "c", 2L));
        Map<String, Object> b = mapOf("a", mapOf("c", 2L, "d", 1L), "b", 1L);
        assertEquals(UpdateJson.canonicalize(a), UpdateJson.canonicalize(b));
    }

    // ---------------- 规范化：字符串转义（与 ES2019 JSON.stringify 对齐） ----------------

    @Test
    public void canonical_escapesQuoteBackslashAndControls() {
        // 值含 " \ \n \t \r \f \u0001（真实控制字符）；0x7F 与中文不转义
        Map<String, Object> m = mapOf("k", "a\"b\\c\nd\te\rf" + (char) 0x01 + "g" + (char) 0x7F + "中文");
        String expected = "{\"k\":\"a\\\"b\\\\c\\nd\\te\\rf\\u0001g" + (char) 0x7F + "中文\"}";
        assertEquals(expected, UpdateJson.canonicalize(m));
    }

    @Test
    public void canonical_keepsSurrogatePairsRaw_escapesLoneSurrogates() {
        // 合法代理对（😀）原样保留
        String pair = new String(Character.toChars(0x1F600));
        Map<String, Object> m1 = mapOf("e", pair);
        assertEquals("{\"e\":\"" + pair + "\"}", UpdateJson.canonicalize(m1));

        // 孤立高代理 → \ud800（小写）；孤立低代理 → \udfff
        Map<String, Object> m2 = mapOf("x", String.valueOf((char) 0xD800));
        assertEquals("{\"x\":\"\\ud800\"}", UpdateJson.canonicalize(m2));
        Map<String, Object> m3 = mapOf("x", String.valueOf((char) 0xDFFF));
        assertEquals("{\"x\":\"\\udfff\"}", UpdateJson.canonicalize(m3));
    }

    @Test
    public void canonical_escapesAllControlCharsLowercase() {
        Map<String, Object> m = mapOf("c", String.valueOf((char) 0x1F));
        assertEquals("{\"c\":\"\\u001f\"}", UpdateJson.canonicalize(m));
    }

    // ---------------- 数字契约 ----------------

    @Test
    public void canonical_integerFormsIncludingNegativeAndZero() {
        assertEquals("{\"a\":0}", UpdateJson.canonicalize(mapOf("a", 0L)));
        assertEquals("{\"a\":-3}", UpdateJson.canonicalize(mapOf("a", -3L)));
        assertEquals("{\"a\":9007199254740991}", UpdateJson.canonicalize(mapOf("a", 9007199254740991L)));
    }

    @Test
    public void canonical_throws_onExponentToken() {
        assertThrows(UpdateException.class,
                () -> UpdateJson.canonicalize(UpdateJson.parse("{\"a\":1e2}")));
    }

    @Test
    public void canonical_throws_onFractionToken() {
        assertThrows(UpdateException.class,
                () -> UpdateJson.canonicalize(UpdateJson.parse("{\"a\":1.5}")));
    }

    @Test
    public void canonical_acceptsIntegralExponentValue_asLongPathNotTaken() {
        // parse 阶段 1e2 → Double（合法 JSON），但 canonicalize 拒绝 —— 解析与规范化职责分离
        Object v = UpdateJson.parse("1e2");
        assertTrue(v instanceof Double);
        assertThrows(UpdateException.class, () -> UpdateJson.canonicalize(v));
    }

    // ---------------- 解析：严格性 ----------------

    @Test
    public void parse_rejectsInvalidInputs() {
        assertThrows(UpdateException.class, () -> UpdateJson.parse(""));
        assertThrows(UpdateException.class, () -> UpdateJson.parse("{"));
        assertThrows(UpdateException.class, () -> UpdateJson.parse("{\"a\":1,}"));     // 尾随逗号
        assertThrows(UpdateException.class, () -> UpdateJson.parse("{\"a\" 1}"));      // 缺冒号
        assertThrows(UpdateException.class, () -> UpdateJson.parse("{\"a\":1} x"));    // 尾随内容
        assertThrows(UpdateException.class, () -> UpdateJson.parse("[1,2"));           // 未闭合
        assertThrows(UpdateException.class, () -> UpdateJson.parse("{\"a\":01}"));     // 前导零
        assertThrows(UpdateException.class, () -> UpdateJson.parse("{'a':1}"));        // 单引号
        assertThrows(UpdateException.class, () -> UpdateJson.parse("{\"a\":\"x\ny\"}"));// 未转义换行
        assertThrows(UpdateException.class, () -> UpdateJson.parse("{\"a\":\\u0022}")); // 非法 token
        assertThrows(UpdateException.class, () -> UpdateJson.parse("{\"a\":900719925474099299999}")); // 超 long
    }

    @Test
    public void parse_duplicateKeysLastWins() {
        Map<?, ?> m = (Map<?, ?>) UpdateJson.parse("{\"a\":1,\"a\":2}");
        assertEquals(2L, m.get("a"));
    }

    @Test
    public void parse_stripsBomAndToleratesWhitespace() {
        String withBom = (char) 0xFEFF + "{\"a\" : [ 1 , 2 ] }";
        Object v = UpdateJson.parse(withBom);
        assertEquals(Arrays.asList(1L, 2L), ((Map<?, ?>) v).get("a"));
    }

    @Test
    public void parse_handlesEscapeForms() {
        String s = (String) UpdateJson.parse("\"a\\/b\\u4e2d\\uD83D\\uDE00\"");
        assertEquals("a/b中" + new String(Character.toChars(0x1F600)), s);
    }

    // ---------------- round-trip ----------------

    @Test
    public void canonicalRoundTrip_isStable() {
        Map<String, Object> doc = mapOf(
                "packageName", "us.xiaogushi.liao",
                "versionCode", 7L,
                "versionName", "1.2.0",
                "notes", "修复了\n换行与\"引号\"、相对路径 updates\\temp",
                "list", Arrays.asList(1L, -2L, true, null, mapOf("k", "中文😀")));
        String canonical = UpdateJson.canonicalize(doc);
        Map<String, Object> reparsed = UpdateManifest.castMap(UpdateJson.parse(canonical));
        assertEquals(canonical, UpdateJson.canonicalize(reparsed));
    }

    @Test
    public void canonicalBytes_areUtf8() throws Exception {
        Map<String, Object> m = mapOf("k", "中");
        byte[] bytes = UpdateJson.canonicalBytes(m);
        assertEquals("{\"k\":\"中\"}", new String(bytes, java.nio.charset.StandardCharsets.UTF_8));
        org.junit.Assert.assertArrayEquals(new byte[] {123,34,107,34,58,34,(byte)0xe4,(byte)0xb8,(byte)0xad,34,125},bytes);
    }

    @Test
    public void arraysPreserveOrder() {
        List<Object> list = new ArrayList<>(Arrays.asList(3L, 1L, 2L));
        assertEquals("[3,1,2]", UpdateJson.canonicalize(list));
        assertNotEquals("[1,2,3]", UpdateJson.canonicalize(list));
    }
}
