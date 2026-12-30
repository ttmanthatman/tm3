export const MAX_CHAT_STICKER_BYTES = 4 * 1024 * 1024;

export const CHAT_STICKER_MESSAGE_KIND = "chat_sticker";

export function isChatStickerMessage(message: { type: string; payload?: unknown }) {
  const { type, payload } = message;
  return type === "image" && !!payload && typeof payload === "object"
    && "kind" in payload && payload.kind === CHAT_STICKER_MESSAGE_KIND;
}

export type ChatSticker = {
  id: string;
  name: string;
  fileName: string;
  savedAt?: number;
};

export type SharedChatSticker = ChatSticker & { sourceMessageId: number };

export type MessageStickerStatus = "available" | "saved" | "unavailable";

export const STICKER_ANIMATION_EXTENSION = /\.(?:gif|apng|png|webp)$/i;

export function hiddenSharedChatStickerPrefix(accountId: number) {
  return "hidden-shared-sticker:" + accountId + ":";
}
