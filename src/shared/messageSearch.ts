export const messageSearchCategories = ["all", "media", "files", "links", "music", "favorites"] as const;
export type MessageSearchCategory = typeof messageSearchCategories[number];
