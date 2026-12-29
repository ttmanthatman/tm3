package us.xiaogushi.liao.update;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

/** 纯 JVM 测试：版本比较（防降级）。 */
public class UpdateVersionsTest {

    @Test
    public void isNewer_strictlyGreaterOnly() {
        assertTrue(UpdateVersions.isNewer(2, 1));
        assertFalse(UpdateVersions.isNewer(1, 1)); // 同版本不允许“升级”
        assertFalse(UpdateVersions.isNewer(0, 1));
        assertFalse(UpdateVersions.isNewer(1, 2)); // 降级拒绝
        assertFalse(UpdateVersions.isNewer(-1, 0));
    }

    @Test
    public void isNewer_largeVersionCodes() {
        assertTrue(UpdateVersions.isNewer(9007199254740991L, 9007199254740990L));
        assertFalse(UpdateVersions.isNewer(2147483647L, 2147483648L)); // 超过 int 的 versionCode
    }

    @Test
    public void compare_matchesSign() {
        assertEquals(0, UpdateVersions.compare(5, 5));
        assertTrue(UpdateVersions.compare(1, 2) < 0);
        assertTrue(UpdateVersions.compare(9, 2) > 0);
    }
}
