import { z } from "zod";
import { wallTime } from "./calendar.js";

export const READING_PLAN_PART_DAYS = 365;
export const READING_PLAN_TITLE = "福音两年读经计划";

export const readingTimeZoneSchema = z.string().min(1).max(80).refine((timeZone) => {
  try {
    new Intl.DateTimeFormat("en", { timeZone });
    return true;
  } catch {
    return false;
  }
});

export const calendarReadingPlanSchema = z.object({
  startDate: z.iso.date(),
  startPart: z.enum(["upper", "lower"]),
  reminderTime: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/),
  timeZone: readingTimeZoneSchema,
  remindersEnabled: z.boolean()
}).strict();

export type CalendarReadingPlan = z.infer<typeof calendarReadingPlanSchema>;

export interface CalendarReadingState {
  plan: CalendarReadingPlan | null;
  dueDate: string | null;
}

export function defaultCalendarReadingPlan(timeZone: string): CalendarReadingPlan {
  return {
    startDate: "2027-01-01",
    startPart: "lower",
    reminderTime: "07:00",
    timeZone,
    remindersEnabled: true
  };
}

export function calendarReadingDay(plan: CalendarReadingPlan, date: string): number | null {
  const offset = (Date.parse(date) - Date.parse(plan.startDate)) / 86400000;
  const day = offset + 1 + (plan.startPart === "lower" ? READING_PLAN_PART_DAYS : 0);
  return offset >= 0 && offset < READING_PLAN_PART_DAYS ? day : null;
}

export function calendarReadingDueDate(
  plan: CalendarReadingPlan | null,
  acknowledgedDate: string | undefined,
  now: Date
): string | null {
  if (!plan?.remindersEnabled) return null;
  const [date, time] = wallTime(now, plan.timeZone).split("T");
  return time >= plan.reminderTime && date !== acknowledgedDate && calendarReadingDay(plan, date)
    ? date
    : null;
}
