import { describe, expect, it } from "vite-plus/test";
import { usageLine } from "./usage-line.ts";

const now = { now: new Date("2026-12-11T12:00:00Z") };

describe("usageLine", () => {
  it('returns "never used or offered" when usage is undefined', () => {
    expect(usageLine(undefined, now)).toBe("never used or offered");
  });

  it('writes "used 0 times" and no reasons when uses is 0', () => {
    expect(
      usageLine({ uses: 0, offers: 0, byReason: { load: 0, named: 0, hook: 0, offer: 0 } }, now),
    ).toBe("used 0 times");
  });

  it('writes "time" for a uses count of 1, with the reason as "<reason> <count>"', () => {
    expect(
      usageLine({ uses: 1, offers: 0, byReason: { load: 1, named: 0, hook: 0, offer: 0 } }, now),
    ).toBe("used 1 time (load 1)");
  });

  it('writes "times" for a uses count of 2', () => {
    expect(
      usageLine({ uses: 2, offers: 0, byReason: { load: 2, named: 0, hook: 0, offer: 0 } }, now),
    ).toBe("used 2 times (load 2)");
  });

  it("writes the reasons in the order load, named, hook, whatever the key order of byReason", () => {
    expect(
      usageLine({ uses: 3, offers: 0, byReason: { hook: 1, named: 1, load: 1, offer: 0 } }, now),
    ).toBe("used 3 times (load 1, named 1, hook 1)");
  });

  it("leaves out a reason whose count is 0", () => {
    expect(
      usageLine({ uses: 2, offers: 0, byReason: { load: 0, named: 2, hook: 0, offer: 0 } }, now),
    ).toBe("used 2 times (named 2)");
  });

  it("writes a hook reason alone", () => {
    expect(
      usageLine({ uses: 1, offers: 0, byReason: { load: 0, named: 0, hook: 1, offer: 0 } }, now),
    ).toBe("used 1 time (hook 1)");
  });

  it("writes no reasons when uses is 0 even if a reason count is above 0", () => {
    expect(
      usageLine({ uses: 0, offers: 0, byReason: { load: 1, named: 0, hook: 0, offer: 0 } }, now),
    ).toBe("used 0 times");
  });

  it('writes "offered 1 time" when offers is 1', () => {
    expect(
      usageLine({ uses: 0, offers: 1, byReason: { load: 0, named: 0, hook: 0, offer: 1 } }, now),
    ).toBe("used 0 times, offered 1 time");
  });

  it('writes "offered 2 times" when offers is 2', () => {
    expect(
      usageLine({ uses: 0, offers: 2, byReason: { load: 0, named: 0, hook: 0, offer: 2 } }, now),
    ).toBe("used 0 times, offered 2 times");
  });

  it("leaves out the offered part when offers is 0", () => {
    expect(
      usageLine({ uses: 1, offers: 0, byReason: { load: 1, named: 0, hook: 0, offer: 0 } }, now),
    ).toBe("used 1 time (load 1)");
  });

  it("leaves out the last used part when lastUsedAt is not set", () => {
    expect(
      usageLine({ uses: 1, offers: 1, byReason: { load: 1, named: 0, hook: 0, offer: 1 } }, now),
    ).toBe("used 1 time (load 1), offered 1 time");
  });

  it("does not write lastOfferedAt as a part of its own", () => {
    expect(
      usageLine(
        {
          uses: 0,
          offers: 1,
          byReason: { load: 0, named: 0, hook: 0, offer: 1 },
          lastOfferedAt: "2026-12-11T11:55:00Z",
        },
        now,
      ),
    ).toBe("used 0 times, offered 1 time");
  });

  it("writes last used as last used <usageAge of lastUsedAt> when lastUsedAt is set", () => {
    expect(
      usageLine(
        {
          uses: 1,
          offers: 0,
          byReason: { load: 1, named: 0, hook: 0, offer: 0 },
          lastUsedAt: "2026-12-11T10:00:00Z",
        },
        now,
      ),
    ).toBe("used 1 time (load 1), last used 2 h ago");
  });

  it("ages a last use older than 30 days by its UTC date", () => {
    expect(
      usageLine(
        {
          uses: 1,
          offers: 0,
          byReason: { load: 1, named: 0, hook: 0, offer: 0 },
          lastUsedAt: "2026-10-27T12:00:00Z",
        },
        now,
      ),
    ).toBe("used 1 time (load 1), last used 2026-10-27");
  });

  it("writes the example: uses 3 (load 2, hook 1), offers 1, used 5 minutes ago", () => {
    expect(
      usageLine(
        {
          uses: 3,
          offers: 1,
          byReason: { load: 2, named: 0, hook: 1, offer: 1 },
          lastUsedAt: "2026-12-11T11:55:00Z",
        },
        now,
      ),
    ).toBe("used 3 times (load 2, hook 1), offered 1 time, last used 5 min ago");
  });
});
