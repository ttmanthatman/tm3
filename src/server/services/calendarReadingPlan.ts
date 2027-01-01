import { Prisma, type PrismaClient } from "@prisma/client";
import {
  calendarReadingDueDate,
  calendarReadingPlanSchema,
  defaultCalendarReadingPlan,
  type CalendarReadingPlan,
  type CalendarReadingState
} from "../../shared/calendarReadingPlan.js";

export const calendarReadingDefaultKey = "calendar:reading-plan:default";

const planKey = (accountId: number) => `calendar:reading-plan:${accountId}`;
const readKey = (accountId: number) => `calendar:reading-ack:${accountId}`;

async function writeReadingSetting(prisma: PrismaClient, key: string, value: string) {
  try {
    await prisma.setting.upsert({ where: { key }, create: { key, value }, update: { value } });
  } catch (error) {
    if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2002") throw error;
    // MySQL can race when two clients first create the same setting.
    await prisma.setting.update({ where: { key }, data: { value } });
  }
}

function parsePlan(value: string | undefined): CalendarReadingPlan | null {
  if (!value) return null;
  try {
    return calendarReadingPlanSchema.safeParse(JSON.parse(value)).data ?? null;
  } catch (error) {
    if (error instanceof SyntaxError) return null;
    throw error;
  }
}

export async function getCalendarReadingState(
  prisma: PrismaClient,
  accountId: number,
  timeZone: string
): Promise<CalendarReadingState> {
  const key = planKey(accountId);
  const ackKey = readKey(accountId);
  const rows = await prisma.setting.findMany({
    where: { key: { in: [key, ackKey, calendarReadingDefaultKey] } }
  });
  const values = new Map(rows.map((row) => [row.key, row.value]));
  const plan = parsePlan(values.get(key)) ?? parsePlan(values.get(calendarReadingDefaultKey)) ??
    defaultCalendarReadingPlan(timeZone);
  const acknowledgedDate = values.get(ackKey);
  return { plan, dueDate: calendarReadingDueDate(plan, acknowledgedDate, new Date()) };
}

export async function saveCalendarReadingPlan(
  prisma: PrismaClient,
  accountId: number,
  plan: CalendarReadingPlan
) {
  const key = planKey(accountId);
  const value = JSON.stringify(plan);
  await writeReadingSetting(prisma, key, value);
  return getCalendarReadingState(prisma, accountId, plan.timeZone);
}

export async function acknowledgeCalendarReading(
  prisma: PrismaClient,
  accountId: number,
  date: string,
  timeZone: string
) {
  const state = await getCalendarReadingState(prisma, accountId, timeZone);
  if (state.dueDate !== date) return state;
  const key = readKey(accountId);
  await writeReadingSetting(prisma, key, date);
  return getCalendarReadingState(prisma, accountId, timeZone);
}
