export const MAX_CHAIN_GROUP_SIZE = 20;

export type ChainGroupPayload = { kind: "chain_group"; rootIds: number[] };

export function chainGroupRootIds(payload: unknown): number[] {
  if (!payload || typeof payload !== "object" || !("kind" in payload) || payload.kind !== "chain_group"
    || !("rootIds" in payload) || !Array.isArray(payload.rootIds)
    || payload.rootIds.length < 2 || payload.rootIds.length > MAX_CHAIN_GROUP_SIZE) return [];
  const ids: unknown[] = payload.rootIds;
  if (!ids.every((id): id is number => typeof id === "number" && Number.isInteger(id) && id > 0 && id <= 2147483647)
    || new Set(ids).size !== ids.length) return [];
  return ids;
}
