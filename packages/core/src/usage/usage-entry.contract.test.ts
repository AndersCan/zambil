import { describe, expect, test } from "vite-plus/test";
import { formatUsageLines, parseUsageLines, usageReasons } from "./usage-entry.ts";
import type { UsageEntry } from "./usage-entry.ts";

const takenAt = "2026-12-11T09:14:05.000Z";
const laterAt = "2026-12-11T09:20:41.000Z";
const repoRoot = "/work/repos/acme__config";
const noteName = "deploy-checklist";
const otherNote = "release-notes";

function usageLineWith(overrides: Record<string, unknown>): string {
  return JSON.stringify({
    at: takenAt,
    repo: repoRoot,
    note: noteName,
    reason: "load",
    ...overrides,
  });
}

describe("formatUsageLines", () => {
  test("each entry is one line: JSON of at, repo, note and reason, then a newline", () => {
    const entries: UsageEntry[] = [{ at: takenAt, repo: repoRoot, note: noteName, reason: "load" }];

    expect(formatUsageLines(entries)).toBe(
      `{"at":"2026-12-11T09:14:05.000Z","repo":"/work/repos/acme__config","note":"deploy-checklist","reason":"load"}\n`,
    );
  });

  test("hook is written after reason, and only when the entry has one", () => {
    const entries: UsageEntry[] = [
      { at: takenAt, repo: repoRoot, note: noteName, reason: "named", hook: "prompt" },
    ];

    expect(formatUsageLines(entries)).toBe(
      `{"at":"2026-12-11T09:14:05.000Z","repo":"/work/repos/acme__config","note":"deploy-checklist","reason":"named","hook":"prompt"}\n`,
    );
  });

  test("entries are written in order, each on its own line", () => {
    const entries: UsageEntry[] = [
      { at: takenAt, repo: repoRoot, note: noteName, reason: "load" },
      { at: laterAt, repo: repoRoot, note: otherNote, reason: "offer", hook: "prompt" },
    ];

    expect(formatUsageLines(entries)).toBe(
      `{"at":"2026-12-11T09:14:05.000Z","repo":"/work/repos/acme__config","note":"deploy-checklist","reason":"load"}\n{"at":"2026-12-11T09:20:41.000Z","repo":"/work/repos/acme__config","note":"release-notes","reason":"offer","hook":"prompt"}\n`,
    );
  });

  test("no entries gives an empty string", () => {
    expect(formatUsageLines([])).toBe("");
  });

  test("keys other than at, repo, note, reason and hook are not written", () => {
    const withSessionId = {
      at: takenAt,
      repo: repoRoot,
      note: noteName,
      reason: "load" as const,
      sessionId: "s-41",
    };

    expect(formatUsageLines([withSessionId])).toBe(
      `{"at":"2026-12-11T09:14:05.000Z","repo":"/work/repos/acme__config","note":"deploy-checklist","reason":"load"}\n`,
    );
  });
});

describe("parseUsageLines", () => {
  test("a line that is JSON of an object with at, repo, note and reason becomes an entry with those four fields as written", () => {
    const text = `{"at":"2026-12-11T09:14:05.000Z","repo":"/work/repos/acme__config","note":"deploy-checklist","reason":"load"}`;

    expect(parseUsageLines(text)).toStrictEqual([
      { at: takenAt, repo: repoRoot, note: noteName, reason: "load" },
    ]);
  });

  test("hook is set when the line has a hook that isHookName accepts, whatever the reason", () => {
    const text = usageLineWith({ hook: "session-start" });

    expect(parseUsageLines(text)).toStrictEqual([
      { at: takenAt, repo: repoRoot, note: noteName, reason: "load", hook: "session-start" },
    ]);
  });

  test("other keys of the line are left out of the entry", () => {
    const text = usageLineWith({ sessionId: "s-41" });

    expect(parseUsageLines(text)).toStrictEqual([
      { at: takenAt, repo: repoRoot, note: noteName, reason: "load" },
    ]);
  });

  test("entries come out in the order of their lines", () => {
    const text = [
      usageLineWith({}),
      usageLineWith({
        at: "2026-12-11T09:18:12.000Z",
        note: otherNote,
        reason: "named",
        hook: "prompt",
      }),
      usageLineWith({ at: laterAt, reason: "offer", hook: "prompt" }),
    ].join("\n");

    expect(parseUsageLines(text)).toStrictEqual([
      { at: takenAt, repo: repoRoot, note: noteName, reason: "load" },
      {
        at: "2026-12-11T09:18:12.000Z",
        repo: repoRoot,
        note: otherNote,
        reason: "named",
        hook: "prompt",
      },
      { at: laterAt, repo: repoRoot, note: noteName, reason: "offer", hook: "prompt" },
    ]);
  });

  test("the empty text gives an empty list", () => {
    expect(parseUsageLines("")).toStrictEqual([]);
  });

  test("an empty line is skipped", () => {
    const text = `${usageLineWith({})}\n\n${usageLineWith({ note: otherNote })}\n`;

    expect(parseUsageLines(text)).toStrictEqual([
      { at: takenAt, repo: repoRoot, note: noteName, reason: "load" },
      { at: takenAt, repo: repoRoot, note: otherNote, reason: "load" },
    ]);
  });

  test("a line that is not JSON is skipped, never an error", () => {
    const text = `not json\n{"at":\n${usageLineWith({})}`;

    expect(parseUsageLines(text)).toStrictEqual([
      { at: takenAt, repo: repoRoot, note: noteName, reason: "load" },
    ]);
  });

  test("a line that is any other value than a JSON object is skipped, never an error", () => {
    const text = `null\n42\n"deploy-checklist"\n[]\n${usageLineWith({})}`;

    expect(parseUsageLines(text)).toStrictEqual([
      { at: takenAt, repo: repoRoot, note: noteName, reason: "load" },
    ]);
  });

  test("a line whose at is not a time that new Date(at).toISOString() returns unchanged is skipped: not a valid time", () => {
    expect(parseUsageLines(usageLineWith({ at: "garbage" }))).toStrictEqual([]);
  });

  test("a line whose at is not a time that new Date(at).toISOString() returns unchanged is skipped: no milliseconds", () => {
    expect(parseUsageLines(usageLineWith({ at: "2026-12-11T09:14:05Z" }))).toStrictEqual([]);
  });

  test("a line whose at is not a time that new Date(at).toISOString() returns unchanged is skipped: numeric offset", () => {
    expect(parseUsageLines(usageLineWith({ at: "2026-12-11T10:14:05.000+01:00" }))).toStrictEqual(
      [],
    );
  });

  test("a line whose at is not a time that new Date(at).toISOString() returns unchanged is skipped: impossible date", () => {
    expect(parseUsageLines(usageLineWith({ at: "2026-02-30T00:00:00.000Z" }))).toStrictEqual([]);
  });

  test("a line whose at does not start with four digits and - is skipped: an expanded year", () => {
    expect(parseUsageLines(usageLineWith({ at: "+012026-12-11T09:14:05.000Z" }))).toStrictEqual([]);
  });

  test("a hook key whose value isHookName rejects, null included, skips the line", () => {
    const nullHook = usageLineWith({}).replace(/\}$/, ',"hook":null}');
    const text = [nullHook, usageLineWith({ hook: "PreToolUse" })].join("\n");
    expect(parseUsageLines(text)).toStrictEqual([]);
  });

  test("a line whose at is not a string is skipped", () => {
    expect(parseUsageLines(usageLineWith({ at: 1765444445000 }))).toStrictEqual([]);
  });

  test("a line whose repo is not a string is skipped", () => {
    expect(parseUsageLines(usageLineWith({ repo: 42 }))).toStrictEqual([]);
  });

  test("a line whose repo is an empty string is kept, since repo is only required to be a string", () => {
    expect(parseUsageLines(usageLineWith({ repo: "" }))).toStrictEqual([
      { at: takenAt, repo: "", note: noteName, reason: "load" },
    ]);
  });

  test("a line whose note is an empty string is skipped, since note must be non-empty", () => {
    expect(parseUsageLines(usageLineWith({ note: "" }))).toStrictEqual([]);
  });

  test("a line whose note is not a string is skipped", () => {
    expect(parseUsageLines(usageLineWith({ note: 7 }))).toStrictEqual([]);
  });

  test("a line whose reason is not in usageReasons is skipped", () => {
    expect(parseUsageLines(usageLineWith({ reason: "search" }))).toStrictEqual([]);
  });

  test("a line whose reason is from usageReasons is kept, for every reason", () => {
    const lines: string[] = [];
    const expected: UsageEntry[] = [];
    for (const reason of usageReasons) {
      lines.push(usageLineWith({ reason }));
      expected.push({ at: takenAt, repo: repoRoot, note: noteName, reason });
    }
    const text = lines.join("\n");

    expect(parseUsageLines(text)).toStrictEqual(expected);
  });

  test("a line whose hook isHookName does not accept is skipped", () => {
    expect(parseUsageLines(usageLineWith({ hook: "stop" }))).toStrictEqual([]);
  });

  test("hook names compare exactly, so a hook written as Prompt is skipped", () => {
    expect(parseUsageLines(usageLineWith({ hook: "Prompt" }))).toStrictEqual([]);
  });

  test("a trailing \\r is dropped from a line before it is read", () => {
    const text = `${usageLineWith({})}\r\n${usageLineWith({ note: otherNote })}\r\n`;

    expect(parseUsageLines(text)).toStrictEqual([
      { at: takenAt, repo: repoRoot, note: noteName, reason: "load" },
      { at: takenAt, repo: repoRoot, note: otherNote, reason: "load" },
    ]);
  });

  test("lines split on \\n, so a last line with no newline after it is still read", () => {
    const text = `${usageLineWith({})}\n${usageLineWith({ note: otherNote })}`;

    expect(parseUsageLines(text)).toStrictEqual([
      { at: takenAt, repo: repoRoot, note: noteName, reason: "load" },
      { at: takenAt, repo: repoRoot, note: otherNote, reason: "load" },
    ]);
  });

  test("reads back the entries that formatUsageLines writes", () => {
    const entries: UsageEntry[] = [
      { at: takenAt, repo: repoRoot, note: noteName, reason: "load" },
      { at: laterAt, repo: repoRoot, note: otherNote, reason: "offer", hook: "prompt" },
    ];

    expect(parseUsageLines(formatUsageLines(entries))).toStrictEqual(entries);
  });
});
