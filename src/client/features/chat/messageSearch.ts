import type { MessageSearchCursorDTO } from "@shared/types";
import type { MessageSearchCategory } from "@shared/messageSearch";

export interface MessageSearchFilters {
  category?: MessageSearchCategory;
  from?: string;
  until?: string;
}

export function messageSearchDateRange(firstDay: string, lastDay: string): MessageSearchFilters {
  const first = firstDay ? new Date(firstDay + "T00:00:00") : undefined;
  const last = lastDay ? new Date(lastDay + "T00:00:00") : undefined;
  if ((first && !Number.isFinite(first.getTime())) || (last && !Number.isFinite(last.getTime()))) {
    throw new Error("请选择有效日期");
  }
  if (first && last && first > last) throw new Error("开始日期不能晚于结束日期");
  if (last) last.setDate(last.getDate() + 1);
  return { from: first?.toISOString(), until: last?.toISOString() };
}

export function normalizeMessageSearchQuery(value: string) {
  return value.trim();
}

export function messageSearchSnippet(value: string, query: string, maxLength = 150) {
  if (value.length <= maxLength) return { text: value, startsEarlier: false, endsLater: false };
  const matchAt = value.toLowerCase().indexOf(query.toLowerCase());
  const start = Math.max(0, (matchAt < 0 ? 0 : matchAt) - Math.floor(maxLength / 3));
  const end = Math.min(value.length, start + maxLength);
  return {
    text: value.slice(start, end),
    startsEarlier: start > 0,
    endsLater: end < value.length
  };
}

export function highlightMessageSearchText(value: string, query: string) {
  const normalizedQuery = query.toLowerCase();
  if (!normalizedQuery) return [{ text: value, match: false }];
  const normalizedValue = value.toLowerCase();
  const segments: Array<{ text: string; match: boolean }> = [];
  let cursor = 0;
  let foundAt = normalizedValue.indexOf(normalizedQuery, cursor);
  while (foundAt >= 0) {
    if (foundAt > cursor) segments.push({ text: value.slice(cursor, foundAt), match: false });
    segments.push({ text: value.slice(foundAt, foundAt + query.length), match: true });
    cursor = foundAt + query.length;
    foundAt = normalizedValue.indexOf(normalizedQuery, cursor);
  }
  if (cursor < value.length || !segments.length) segments.push({ text: value.slice(cursor), match: false });
  return segments;
}

export function messageSearchPageUrl(query: string, cursor: MessageSearchCursorDTO | null, filters: MessageSearchFilters = {}) {
  const params = new URLSearchParams({ query });
  if (filters.category && filters.category !== "all") params.set("category", filters.category);
  if (filters.from) params.set("from", filters.from);
  if (filters.until) params.set("until", filters.until);
  if (cursor) {
    params.set("beforeId", String(cursor.id));
    params.set("beforeCreatedAt", cursor.createdAt);
  }
  return `/api/messages/search?${params.toString()}`;
}
