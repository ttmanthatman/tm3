import type { PrismaClient } from "@prisma/client";

const settingKey = (bookId: number) => `audiobookSynthesis:${bookId}`;

export function createAudiobookSynthesisPolicy(settings: PrismaClient["setting"]) {
  async function enabledBooks(bookIds: number[]) {
    if (!bookIds.length) return new Set<number>();
    const rows = await settings.findMany({
      where: { key: { in: bookIds.map(settingKey) }, value: "1" },
      select: { key: true }
    });
    const enabledKeys = new Set(rows.map(row => row.key));
    return new Set(bookIds.filter(id => enabledKeys.has(settingKey(id))));
  }

  async function setEnabled(bookIds: number[], enabled: boolean) {
    const keys = bookIds.map(settingKey);
    if (enabled) {
      await settings.createMany({ data: keys.map(key => ({ key, value: "1" })), skipDuplicates: true });
    } else {
      await settings.deleteMany({ where: { key: { in: keys } } });
    }
  }

  return { enabledBooks, setEnabled };
}
