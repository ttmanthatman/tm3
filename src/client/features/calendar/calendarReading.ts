import {
  calendarReadingDay,
  READING_PLAN_PART_DAYS,
  type CalendarReadingPlan
} from "../../../shared/calendarReadingPlan";
// WeDevote Bible public-copyright schedules, in source order: plan 139 (上), then plan 138 (下).
import passages from "./gospelReadingPlan.json";

export function calendarReadingForDate(plan: CalendarReadingPlan | null, date: string) {
  const day = plan && calendarReadingDay(plan, date);
  if (!day) return null;
  const part = day <= READING_PLAN_PART_DAYS ? "上" : "下";
  const partDay = ((day - 1) % READING_PLAN_PART_DAYS) + 1;
  return { label: `（${part}）第 ${partDay} 天`, references: passages[day - 1] };
}
