package us.xiaogushi.liao.update;

/**
 * 版本比较（防降级）。以 versionCode（长整型）为唯一升级判据；
 * versionName 仅用于展示。
 */
public final class UpdateVersions {

    private UpdateVersions() {
    }

    /** 候选版本是否可升级：versionCode 严格大于已安装版本（相等/更小一律拒绝）。 */
    public static boolean isNewer(long candidateVersionCode, long installedVersionCode) {
        return candidateVersionCode > installedVersionCode;
    }

    /** 数值比较。 */
    public static int compare(long a, long b) {
        return Long.compare(a, b);
    }
}
