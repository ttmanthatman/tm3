export const APP_VERSION = "2.19.0";

export const RELEASE_DATE = "2026-12-15";

export const RELEASE_DEVELOPER = "Team Chat";

export const RELEASE_NOTES = [
  "聊天室头像支持 GIF 和 APNG 动图。",
  "EPUB 阅读器新增有声书播放，支持定位到指定段落、继续上次位置和调整段间停顿。管理员可导入朗读计划和音频包。",
  "语音合成设置按服务展示可搜索的音色库，有官方样音时无需 API Key 即可试听，配置对应服务的 Key 后可合成自定义文字。",
  "修复千问语音合成返回官方 HTTP 下载地址或带流式长度占位符的 WAV 时试听失败的问题。",
  "MiMo 新增「浑厚钦文 3.0」男声和「从容美玉 3.0」女声复刻预置，可试听并选作旁白或女性角色。"
] as const;
