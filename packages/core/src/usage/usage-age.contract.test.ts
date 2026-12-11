import { describe, expect, test } from "vite-plus/test";
import { usageAge } from "./usage-age.ts";

/**
 * UNDECIDED: `now` is an Invalid Date.
 * UNDECIDED: `at` is non-ISO but Date.parse-readable.
 * UNDECIDED: `at` has no Z or offset (local time).
 * UNDECIDED: UTC date for years before 1000 or after 9999.
 */

const now = { now: new Date("2026-12-11T12:00:00Z") };

describe("usageAge", () => {
  test("returns unknown when Date.parse cannot read at", () => {
    expect(usageAge("not a timestamp", now)).toEqual("unknown");
  });

  test("returns just now when d is 0 (at equals now)", () => {
    expect(usageAge("2026-12-11T12:00:00Z", now)).toEqual("just now");
  });

  test("returns just now when d is 59_999 ms, below 60_000", () => {
    expect(usageAge("2026-12-11T11:59:00.001Z", now)).toEqual("just now");
  });

  test("returns just now when at is in the future (d is negative)", () => {
    expect(usageAge("2026-12-11T12:05:00Z", now)).toEqual("just now");
  });

  test("returns 1 min ago when d is 60_000 ms, the minutes boundary", () => {
    expect(usageAge("2026-12-11T11:59:00Z", now)).toEqual("1 min ago");
  });

  test("returns 40 min ago when d is 40 minutes", () => {
    expect(usageAge("2026-12-11T11:20:00Z", now)).toEqual("40 min ago");
  });

  test("returns 59 min ago when d is 3_599_999 ms, below 60 minutes", () => {
    expect(usageAge("2026-12-11T11:00:00.001Z", now)).toEqual("59 min ago");
  });

  test("returns 1 h ago when d is 3_600_000 ms, the hours boundary", () => {
    expect(usageAge("2026-12-11T11:00:00Z", now)).toEqual("1 h ago");
  });

  test("returns 9 h ago when d is 9 hours 30 minutes", () => {
    expect(usageAge("2026-12-11T02:30:00Z", now)).toEqual("9 h ago");
  });

  test("returns 23 h ago when d is 86_399_999 ms, below 24 hours", () => {
    expect(usageAge("2026-12-10T12:00:00.001Z", now)).toEqual("23 h ago");
  });

  test("returns 1 d ago when d is 86_400_000 ms, the days boundary", () => {
    expect(usageAge("2026-12-10T12:00:00Z", now)).toEqual("1 d ago");
  });

  test("returns 12 d ago when d is 12 days", () => {
    expect(usageAge("2026-11-29T12:00:00Z", now)).toEqual("12 d ago");
  });

  test("returns 29 d ago when d is 30 days minus 1 ms, below 30 days", () => {
    expect(usageAge("2026-11-11T12:00:00.001Z", now)).toEqual("29 d ago");
  });

  test("returns the UTC date of at when d is exactly 30 days", () => {
    expect(usageAge("2026-11-11T12:00:00Z", now)).toEqual("2026-11-11");
  });

  test("returns the UTC date of at as zero padded YYYY-MM-DD for a single digit month and day", () => {
    expect(usageAge("2026-03-02T23:30:00Z", now)).toEqual("2026-03-02");
  });

  test("returns the UTC date of at, not a local date, for a time late on the last day of a year", () => {
    expect(usageAge("2025-12-31T23:59:59Z", now)).toEqual("2025-12-31");
  });
});
