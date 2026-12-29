package us.xiaogushi.liao.update;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 极简严格 JSON 解析 + 规范化（canonical JSON）序列化。
 *
 * 纯 JDK 实现（不 import 任何 android.*），可在纯 JVM 单测中运行。
 *
 * <h3>规范化契约（与 scripts/android-update.mjs 逐字节一致，任何修改必须两端同步）</h3>
 * <ul>
 *   <li>剔除所有非必要空白，token 间零空格；整体按 UTF-8 编码；</li>
 *   <li>对象键按 UTF-16 码元字典序排序（Java {@link String#compareTo} 自然序
 *       == JS {@code Array.prototype.sort} 默认序）；重复键后者覆盖前者（两侧一致）；</li>
 *   <li>字符串转义规则：仅转义 {@code "} {@code \} 与 U+0000..U+001F 控制字符
 *       （\b \f \n \r \t 用短转义，其余 {@code U+00xx} 小写十六进制）；非 ASCII 原样输出；
 *       孤立（不成对）代理字符输出为 {@code U+dxxx} 小写转义（等价于 ES2019 well-formed
 *       {@code JSON.stringify} 行为）；</li>
 *   <li>数字：整数字面量按十进制输出；带小数/指数的数字在规范化时抛出
 *       {@link UpdateException}（fail-closed：mjs 侧按值接受整数值，Java 侧按 token 拒绝，
 *       不一致方向只会导致“Java 拒签/拒验”，绝不会产生两端字节不同的假通过）；</li>
 *   <li>解析器为严格 JSON：禁止注释、单引号、未转义控制字符、前导零、尾随逗号、尾随内容；
 *       自动剥离 UTF-8 BOM。</li>
 * </ul>
 */
public final class UpdateJson {

    private UpdateJson() {
    }

    // ------------------------------------------------------------------ 解析

    /** 严格解析 JSON 文本，返回 {@code Map / List / String / Long / Double / Boolean / null} 树。 */
    public static Object parse(String text) {
        if (text == null) {
            throw new UpdateException("清单内容为空");
        }
        String s = text;
        if (!s.isEmpty() && s.charAt(0) == 0xFEFF) {
            s = s.substring(1); // 剥离 UTF-8 BOM
        }
        UpdateJson p = new UpdateJson();
        p.src = s;
        Object value = p.parseValue();
        p.skipWs();
        if (p.pos != p.src.length()) {
            throw p.err("JSON 尾部存在多余内容");
        }
        return value;
    }

    private String src;
    private int pos;

    private UpdateException err(String msg) {
        return new UpdateException("JSON 解析失败（位置 " + pos + "）：" + msg);
    }

    private void skipWs() {
        while (pos < src.length()) {
            char c = src.charAt(pos);
            if (c == ' ' || c == '\t' || c == '\n' || c == '\r') {
                pos++;
            } else {
                break;
            }
        }
    }

    private char peek() {
        if (pos >= src.length()) {
            throw err("意外结束");
        }
        return src.charAt(pos);
    }

    private void expect(char c) {
        if (peek() != c) {
            throw err("期望 '" + c + "'，实际 '" + peek() + "'");
        }
        pos++;
    }

    private Object parseValue() {
        skipWs();
        char c = peek();
        switch (c) {
            case '{':
                return parseObject();
            case '[':
                return parseArray();
            case '"':
                return parseString();
            case 't':
                expectWord("true");
                return Boolean.TRUE;
            case 'f':
                expectWord("false");
                return Boolean.FALSE;
            case 'n':
                expectWord("null");
                return null;
            default:
                return parseNumber();
        }
    }

    private void expectWord(String word) {
        if (!src.startsWith(word, pos)) {
            throw err("非法字面量");
        }
        pos += word.length();
    }

    private Map<String, Object> parseObject() {
        expect('{');
        Map<String, Object> map = new LinkedHashMap<>();
        skipWs();
        if (peek() == '}') {
            pos++;
            return map;
        }
        while (true) {
            skipWs();
            if (peek() != '"') {
                throw err("对象键必须为字符串");
            }
            String key = parseString();
            skipWs();
            expect(':');
            map.put(key, parseValue()); // 重复键：后者覆盖（与 JS JSON.parse 一致）
            skipWs();
            char c = peek();
            if (c == ',') {
                pos++;
                continue;
            }
            if (c == '}') {
                pos++;
                return map;
            }
            throw err("对象中期望 ',' 或 '}'");
        }
    }

    private List<Object> parseArray() {
        expect('[');
        List<Object> list = new ArrayList<>();
        skipWs();
        if (peek() == ']') {
            pos++;
            return list;
        }
        while (true) {
            list.add(parseValue());
            skipWs();
            char c = peek();
            if (c == ',') {
                pos++;
                continue;
            }
            if (c == ']') {
                pos++;
                return list;
            }
            throw err("数组中期望 ',' 或 ']'");
        }
    }

    private String parseString() {
        expect('"');
        StringBuilder sb = new StringBuilder();
        while (true) {
            if (pos >= src.length()) {
                throw err("字符串未闭合");
            }
            char c = src.charAt(pos++);
            if (c == '"') {
                return sb.toString();
            }
            if (c < 0x20) {
                throw err("字符串含未转义控制字符");
            }
            if (c != '\\') {
                sb.append(c);
                continue;
            }
            char e = peek();
            switch (e) {
                case '"': pos++; sb.append('"'); break;
                case '\\': pos++; sb.append('\\'); break;
                case '/': pos++; sb.append('/'); break;
                case 'b': pos++; sb.append('\b'); break;
                case 'f': pos++; sb.append('\f'); break;
                case 'n': pos++; sb.append('\n'); break;
                case 'r': pos++; sb.append('\r'); break;
                case 't': pos++; sb.append('\t'); break;
                case 'u': {
                    pos++;
                    char first = readHex4();
                    sb.append(first);
                    // 合法代理对：\uD800..\uDBFF 紧跟 \uDC00..\uDFFF → 一起输出为代理对
                    if (first >= 0xD800 && first <= 0xDBFF
                            && pos + 1 < src.length() && src.charAt(pos) == '\\'
                            && src.charAt(pos + 1) == 'u') {
                        int save = pos;
                        pos += 2;
                        char second = readHex4();
                        if (second >= 0xDC00 && second <= 0xDFFF) {
                            sb.append(second);
                        } else {
                            pos = save; // 非代理对，回退，孤立代理保留
                        }
                    }
                    break;
                }
                default:
                    throw err("非法转义 '\\" + e + "'");
            }
        }
    }

    private char readHex4() {
        if (pos + 4 > src.length()) {
            throw err("\\u 转义不完整");
        }
        int cp = 0;
        for (int i = 0; i < 4; i++) {
            int d = Character.digit(src.charAt(pos + i), 16);
            if (d < 0) {
                throw err("\\u 转义含非法十六进制字符");
            }
            cp = (cp << 4) | d;
        }
        pos += 4;
        return (char) cp;
    }

    private Object parseNumber() {
        int start = pos;
        boolean isFloat = false;
        if (peek() == '-') {
            pos++;
        }
        if (pos >= src.length()) {
            throw err("数字不完整");
        }
        char c = src.charAt(pos);
        if (c == '0') {
            pos++;
            if (pos < src.length() && isDigit(src.charAt(pos))) {
                throw err("数字禁止前导零");
            }
        } else if (isDigit(c)) {
            while (pos < src.length() && isDigit(src.charAt(pos))) {
                pos++;
            }
        } else {
            throw err("非法数字起始字符 '" + c + "'");
        }
        if (pos < src.length() && src.charAt(pos) == '.') {
            isFloat = true;
            pos++;
            requireDigit();
            while (pos < src.length() && isDigit(src.charAt(pos))) {
                pos++;
            }
        }
        if (pos < src.length() && (src.charAt(pos) == 'e' || src.charAt(pos) == 'E')) {
            isFloat = true;
            pos++;
            if (pos < src.length() && (src.charAt(pos) == '+' || src.charAt(pos) == '-')) {
                pos++;
            }
            requireDigit();
            while (pos < src.length() && isDigit(src.charAt(pos))) {
                pos++;
            }
        }
        String token = src.substring(start, pos);
        if (!isFloat) {
            try {
                return Long.parseLong(token);
            } catch (NumberFormatException e) {
                throw new UpdateException("整数超出支持范围（|n| 不得超过 2^63-1）：" + token);
            }
        }
        double d = Double.parseDouble(token);
        if (Double.isInfinite(d)) {
            throw new UpdateException("数字溢出：" + token);
        }
        return d;
    }

    private void requireDigit() {
        if (pos >= src.length() || !isDigit(src.charAt(pos))) {
            throw err("数字格式不完整");
        }
        pos++;
    }

    private static boolean isDigit(char c) {
        return c >= '0' && c <= '9';
    }

    // ------------------------------------------------------------------ 规范化

    /** 规范化序列化（见类注释契约）。 */
    public static String canonicalize(Object value) {
        StringBuilder sb = new StringBuilder(256);
        writeValue(value, sb);
        return sb.toString();
    }

    /** 规范化字节数组（UTF-8），即 SHA256withRSA 的签名输入。 */
    public static byte[] canonicalBytes(Object value) {
        return canonicalize(value).getBytes(java.nio.charset.StandardCharsets.UTF_8);
    }

    private static void writeValue(Object v, StringBuilder sb) {
        if (v == null) {
            sb.append("null");
        } else if (v instanceof String) {
            writeString((String) v, sb);
        } else if (v instanceof Boolean) {
            sb.append((Boolean) v ? "true" : "false");
        } else if (v instanceof Long) {
            sb.append(((Long) v).toString());
        } else if (v instanceof Double) {
            throw new UpdateException("签名清单只接受整数字面量");
        } else if (v instanceof Map) {
            writeMap((Map<?, ?>) v, sb);
        } else if (v instanceof List) {
            List<?> list = (List<?>) v;
            sb.append('[');
            for (int i = 0; i < list.size(); i++) {
                if (i > 0) {
                    sb.append(',');
                }
                writeValue(list.get(i), sb);
            }
            sb.append(']');
        } else {
            throw new UpdateException("不支持的 JSON 值类型：" + v.getClass().getName());
        }
    }

    private static void writeMap(Map<?, ?> map, StringBuilder sb) {
        String[] keys = map.keySet().toArray(new String[0]);
        Arrays.sort(keys); // UTF-16 码元字典序，与 JS 默认 sort 一致
        sb.append('{');
        for (int i = 0; i < keys.length; i++) {
            if (i > 0) {
                sb.append(',');
            }
            writeString(keys[i], sb);
            sb.append(':');
            writeValue(map.get(keys[i]), sb);
        }
        sb.append('}');
    }

    /** 字符串转义，规则见类注释（与 ES2019 JSON.stringify 对齐）。 */
    private static void writeString(String s, StringBuilder sb) {
        sb.append('"');
        int n = s.length();
        int i = 0;
        while (i < n) {
            char c = s.charAt(i);
            if (c >= 0xD800 && c <= 0xDFFF) {
                // 合法代理对原样输出（整体 UTF-8 编码为同一码点）；孤立代理转义为 U+dxxx
                if (c <= 0xDBFF && i + 1 < n) {
                    char d = s.charAt(i + 1);
                    if (d >= 0xDC00 && d <= 0xDFFF) {
                        sb.append(c).append(d);
                        i += 2;
                        continue;
                    }
                }
                sb.append('\\').append('u').append(hex4(c));
                i++;
                continue;
            }
            switch (c) {
                case '"': sb.append('\\').append('"'); break;
                case '\\': sb.append('\\').append('\\'); break;
                case '\b': sb.append('\\').append('b'); break;
                case '\f': sb.append('\\').append('f'); break;
                case '\n': sb.append('\\').append('n'); break;
                case '\r': sb.append('\\').append('r'); break;
                case '\t': sb.append('\\').append('t'); break;
                default:
                    if (c < 0x20) {
                        sb.append('\\').append('u').append(hex4(c));
                    } else {
                        sb.append(c);
                    }
            }
            i++;
        }
        sb.append('"');
    }

    private static String hex4(char c) {
        String h = Integer.toHexString(c); // 小写
        if (h.length() < 4) {
            h = "0000".substring(h.length()) + h;
        }
        return h;
    }
}
