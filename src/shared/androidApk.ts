export const ANDROID_APK_STATUS_URL = "/api/android/apk";
export const ANDROID_APK_DOWNLOAD_URL = "/api/android/apk/download";
export const ANDROID_APK_UPLOAD_URL = "/api/admin/android/apk";
export const ANDROID_APK_FILE_NAME = "changliao.apk";
export const ANDROID_APK_MIME = "application/vnd.android.package-archive";
export const ANDROID_APK_MAX_MIB = 256;
export const ANDROID_APK_MAX_BYTES = ANDROID_APK_MAX_MIB * 1024 * 1024;

export type AndroidApkStatus = { available: false } | { available: true; size: number };
