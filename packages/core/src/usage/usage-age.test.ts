import { describe, expect, test } from "vite-plus/test";
import { usageAge } from "./usage-age.ts";

const now = { now: new Date("2026-12-11T12:00:00Z") };

describe("usageAge", () => {
  test("reads a non-ISO time that Date.parse accepts", () => {
    expect(usageAge("Fri, 11 Dec 2026 10:00:00 GMT", now)).toEqual("2 h ago");
  });

  test("measures from options.now, not from the wall clock", () => {
    expect(usageAge("2026-12-08T12:00:00Z", { now: new Date("2026-12-11T12:00:00Z") })).toEqual(
      "3 d ago",
    );
  });

  test("shows the UTC date of at for a time more than 30 days old, not the date of now", () => {
    expect(usageAge("2026-11-10T23:00:00Z", now)).toEqual("2026-11-10");
  });

  test("shows the UTC date of at for a time long before the last 30 days", () => {
    expect(usageAge("2020-02-29T00:00:00Z", now)).toEqual("2020-02-29");
  });

  test("returns 2 min ago when d is 2 minutes", () => {
    expect(usageAge("2026-12-11T11:58:00Z", now)).toEqual("2 min ago");
  });

  test("returns 5 h ago when d is 5 hours", () => {
    expect(usageAge("2026-12-11T07:00:00Z", now)).toEqual("5 h ago");
  });

  test("returns 2 d ago when d is 2 days", () => {
    expect(usageAge("2026-12-09T12:00:00Z", now)).toEqual("2 d ago");
  });

  test("returns just now for a future time without going negative into another bucket", () => {
    expect(usageAge("2027-01-01T00:00:00Z", now)).toEqual("just now");
  });
});
