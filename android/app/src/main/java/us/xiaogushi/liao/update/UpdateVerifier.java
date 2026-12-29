package us.xiaogushi.liao.update;

import android.content.Context;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;

import java.io.File;
import java.security.MessageDigest;
import java.util.HashSet;
import java.util.Set;

/**
 * 下载完成后的 APK 级校验链（在安装意图发起之前执行）。
 *
 * <p>校验项（任一不符即拒绝）：</p>
 * <ol>
 *   <li>APK 可解析（PackageManager.getPackageArchiveInfo 非 null）；</li>
 *   <li>包名 == 本应用（BuildConfig.APPLICATION_ID == us.xiaogushi.liao）；</li>
 *   <li>包内 versionCode 严格大于当前已装版本（防降级，双保险：清单层已查过一次）；</li>
 *   <li>APK 签名证书与已安装应用一致：API 29+ 统一走 PackageManager
 *       {@code GET_SIGNING_CERTIFICATES} / {@code signingInfo} 路径，比对签名证书
 *       SHA-256 摘要集合（要求当前签名集合完全一致）。</li>
 * </ol>
 *
 * <p>注：SHA-256 与字节数校验在 {@link UpdateDownloader} 中随流完成，此处不重复。</p>
 */
final class UpdateVerifier {

    private UpdateVerifier() {
    }

    /**
     * @return {@code null} = 全部通过；否则返回失败原因（人类可读）。
     */
    static String verify(Context context, File apk, String expectedPackageName,
                         long expectedVersionCode, long installedVersionCode) {
        PackageManager pm = context.getPackageManager();

        PackageInfo archive;
        try {
            // Android 10 only collects archive certificates when GET_SIGNATURES is also set.
            archive = pm.getPackageArchiveInfo(apk.getAbsolutePath(),
                    PackageManager.GET_SIGNATURES | PackageManager.GET_SIGNING_CERTIFICATES);
        } catch (Exception e) {
            return "APK 解析失败：" + e.getMessage();
        }
        if (archive == null) {
            return "APK 解析失败（不是有效的安装包）";
        }
        if (!expectedPackageName.equals(archive.packageName)) {
            return "包名不匹配：期望 " + expectedPackageName + "，实际 " + archive.packageName;
        }
        if (archive.getLongVersionCode() <= installedVersionCode) {
            return "包内版本未升级（防降级保护）：包内 " + archive.getLongVersionCode()
                    + "，已装 " + installedVersionCode;
        }
        if (archive.getLongVersionCode() != expectedVersionCode) {
            // 清单声明的版本与 APK 实际版本不一致（例如服务器挂错了文件）
            return "APK 实际版本 " + archive.getLongVersionCode()
                    + " 与清单声明 " + expectedVersionCode + " 不一致";
        }

        Set<String> archiveDigests = signingDigests(archive);
        if (archiveDigests.isEmpty()) {
            return "APK 缺少签名信息";
        }
        Set<String> installedDigests;
        try {
            PackageInfo installed = pm.getPackageInfo(context.getPackageName(),
                    PackageManager.GET_SIGNING_CERTIFICATES);
            installedDigests = signingDigests(installed);
        } catch (Exception e) {
            return "读取已安装应用签名失败：" + e.getMessage();
        }
        if (installedDigests.isEmpty()) {
            return "已安装应用缺少签名信息";
        }
        if (!installedDigests.equals(archiveDigests)) return "安装包签名集合不一致";
        return null;
    }

    /** 签名证书 SHA-256 摘要集合（API 29+：signingInfo.getApkContentsSigners()）。 */
    private static Set<String> signingDigests(PackageInfo packageInfo) {
        Set<String> out = new HashSet<>();
        if (packageInfo == null || packageInfo.signingInfo == null) {
            return out;
        }
        Signature[] signatures = packageInfo.signingInfo.getApkContentsSigners();
        if (signatures == null) {
            return out;
        }
        for (Signature signature : signatures) {
            try {
                byte[] encoded = signature.toByteArray();
                out.add(UpdateCrypto.toHex(MessageDigest.getInstance("SHA-256").digest(encoded)));
            } catch (Exception error) {
                throw new IllegalStateException("无法计算签名摘要", error);
            }
        }
        return out;
    }
}
