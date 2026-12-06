import assert from "node:assert/strict";
import test from "node:test";
import { offsetDateTimeSchema, urlSchema, utcDateTimeSchema } from "./validation.js";

test("timestamps retain minute precision and both numeric offset formats", () => {
  const utc = "2028-02-29T09:30Z";
  assert.equal(utcDateTimeSchema.parse(utc), utc);
  for (const value of ["2028-02-29T09:30:10.123+0200", "2028-02-29T09:30+02:00"]) {
    assert.equal(offsetDateTimeSchema.parse(value), value);
    assert.equal(utcDateTimeSchema.safeParse(value).success, false);
  }
  for (const value of ["2027-02-29T09:30Z", "2028-02-29T24:30Z", "2028-02-29T09:30", "2028-02-29T09:30+02"]) {
    assert.equal(offsetDateTimeSchema.safeParse(value).success, false);
  }
});

test("URL validation preserves the submitted string and rejects relative URLs", () => {
  const value = " https://example.com/path ";
  assert.equal(urlSchema.parse(value), value);
  assert.equal(urlSchema.safeParse("/path").success, false);
});
