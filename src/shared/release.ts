export const APP_VERSION = "2.21.0";

export const RELEASE_DATE = "2026-12-30";

export const RELEASE_DEVELOPER = "Team Chat";

export const RELEASE_NOTES = [
  "「听 → 歌谱」支持按谱号和歌词搜索整理稿，查看简谱、四小节投影、反复换词和整曲打印，并可下载 JSON 母版、MusicXML 和 MIDI。",
  "修复上传失败后重试可能重复发送消息的问题。",
  "弱网下加载聊天室资源失败时可重试，修复触屏长按成员操作不灵敏的问题。",
  "减少主屏幕独立窗口中聊天输入框下方的留白。",
  "修复部分环境中启动后加载画面一直遮挡聊天室的问题。",
  "支持畅聊吧 Android 10 及以上客户端，可扫码连接聊天室、分享文件、接收通知并增量更新前端资源。",
  "修复微信转发恢复后重复处理积压消息和队列停滞的问题。"
] as const;
