import assert from "node:assert/strict";
import { test } from "node:test";
import {
  calendarReadingDay,
  calendarReadingDueDate,
  calendarReadingPlanSchema,
  defaultCalendarReadingPlan
} from "./calendarReadingPlan.js";

test("the default plan starts lower on January 1, independently of the optional upper plan", () => {
  const lower = defaultCalendarReadingPlan("Asia/Shanghai");
  assert.equal(lower.startPart, "lower");
  assert.equal(calendarReadingDay(lower, "2026-12-31"), null);
  assert.equal(calendarReadingDay(lower, "2027-01-01"), 366);
  assert.equal(calendarReadingDay(lower, "2027-12-31"), 730);
  assert.equal(calendarReadingDay(lower, "2028-01-01"), null);

  const upper = { ...lower, startPart: "upper" } as const;
  assert.equal(calendarReadingDay(upper, "2027-01-01"), 1);
  assert.equal(calendarReadingDay(upper, "2027-12-31"), 365);
  assert.equal(calendarReadingDay(upper, "2028-01-01"), null);
  assert.equal(calendarReadingPlanSchema.safeParse({ ...lower, startDate: "2027-02-29" }).success, false);
  assert.equal(calendarReadingPlanSchema.safeParse({ ...lower, reminderTime: "24:00" }).success, false);
});

test("the reminder follows the plan wall clock, catches up today, and stays dismissed until tomorrow", () => {
  const plan = defaultCalendarReadingPlan("America/Los_Angeles");
  const dueAt = (utc: string, acknowledgedDate?: string) => calendarReadingDueDate(plan, acknowledgedDate, new Date(utc));
  assert.equal(dueAt("2027-03-13T14:59:00Z"), null);
  assert.equal(dueAt("2027-03-13T15:00:00Z"), "2027-03-13");
  assert.equal(dueAt("2027-03-14T14:00:00Z"), "2027-03-14");
  assert.equal(dueAt("2027-03-14T23:17:00Z", "2027-03-14"), null);
  assert.equal(dueAt("2027-03-15T03:17:00Z", "2027-03-13"), "2027-03-14");
  assert.equal(dueAt("2027-03-15T14:00:00Z", "2027-03-14"), "2027-03-15");
  assert.equal(calendarReadingDueDate({ ...plan, remindersEnabled: false }, undefined, new Date("2027-03-14T14:00:00Z")), null);
});
