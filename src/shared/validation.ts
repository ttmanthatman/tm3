import { z } from "zod";

const calendarDate = z.iso.date();
const dateTime = "\\d{4}-\\d{2}-\\d{2}T(?:[01]\\d|2[0-3]):[0-5]\\d(?::[0-5]\\d(?:\\.\\d+)?)?";

// Existing requests and backups accept minute precision and compact offsets.
function dateTimeSchema(zone: string) {
  const pattern = new RegExp(`^${dateTime}(?:${zone})$`);
  return z.string().refine(
    value => pattern.test(value) && calendarDate.safeParse(value.slice(0, 10)).success,
    "Invalid datetime"
  );
}

export const utcDateTimeSchema = dateTimeSchema("Z");
export const offsetDateTimeSchema = dateTimeSchema("Z|[+-]\\d{2}:?\\d{2}");

export const urlSchema = z.string().refine(value => {
  try {
    new URL(value);
    return true;
  } catch {
    return false;
  }
}, "Invalid url");
