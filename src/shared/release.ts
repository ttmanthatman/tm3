export const APP_VERSION = "2.20.0";

export const RELEASE_DATE = "2026-12-22";

export const RELEASE_DEVELOPER = "Team Chat";

export const RELEASE_NOTES = [
  "「听」菜单新增「听本书」，可随机播放已有的图书解说、从列表选书，并按列表切换上一本和下一本。",
  "图书解说支持在聊天室分享并播放，管理员可上传和试听未上架图书的解说，并为未上架图书合成有声书。",
  "有声书合成使用 MiMo 中性朗读，修复 EPUB 脚注和段落定位导致的部分内容漏读。",
  "聊天室检测到服务器已切换到新构建时会刷新客户端。"
] as const;
