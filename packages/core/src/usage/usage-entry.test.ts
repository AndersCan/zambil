import { describe, expect, test } from "vite-plus/test";
import { formatUsageLines, parseUsageLines, usageReasons } from "./usage-entry.ts";
import type { UsageEntry } from "./usage-entry.ts";

const takenAt = "2026-12-11T09:14:05.000Z";
const repoRoot = "/work/repos/acme__config";

describe("usage entry edges", () => {
  test("formatUsageLines keeps entries with a hook and without one on separate lines", () => {
    const entries: UsageEntry[] = [
      { at: takenAt, repo: repoRoot, note: "a", reason: "hook", hook: "session-start" },
      { at: takenAt, repo: repoRoot, note: "b", reason: "load" },
    ];

    expect(parseUsageLines(formatUsageLines(entries))).toStrictEqual(entries);
  });

  test("parseUsageLines gives the same entries for every reason in usageReasons with a hook", () => {
    const entries: UsageEntry[] = usageReasons.map((reason) => ({
      at: takenAt,
      repo: repoRoot,
      note: "n",
      reason,
      hook: "prompt",
    }));

    expect(parseUsageLines(formatUsageLines(entries))).toStrictEqual(entries);
  });

  test("a line whose at is a string but not a time text is skipped", () => {
    const text = `${JSON.stringify({ at: "2026-12-11", repo: repoRoot, note: "n", reason: "load" })}`;

    expect(parseUsageLines(text)).toStrictEqual([]);
  });

  test("a JSON array line is skipped", () => {
    expect(parseUsageLines(`[${takenAt}]`)).toStrictEqual([]);
  });

  test("a line with a non-string hook of any kind is skipped", () => {
    const text = `{"at":"${takenAt}","repo":"r","note":"n","reason":"load","hook":3}`;

    expect(parseUsageLines(text)).toStrictEqual([]);
  });
});
