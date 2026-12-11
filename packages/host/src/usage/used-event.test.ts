import { describe, expect, test } from "vite-plus/test";
import type { Note } from "@zambil/core/note";
import type { UsageEntry } from "@zambil/core/usage-entry";
import { usedEvent } from "./used-event.ts";

const root = "/work/repo";

interface PlainNoteOptions {
  path: string;
}

function plainNote(name: string, options: PlainNoteOptions): Note {
  return {
    kind: "note",
    name,
    path: options.path,
    aliases: [],
    tags: [],
    hooks: [],
    projects: [],
    paths: [],
    triggers: [],
    expiry: { kind: "never" },
    properties: {},
  };
}

function loadEntry(note: string): UsageEntry {
  return { at: "2026-12-11T00:00:00.000Z", repo: root, note, reason: "load" };
}

describe("usedEvent edges", () => {
  test("a name with quotes and a space is JSON-escaped and its href is encoded", () => {
    const notes = [plainNote('say "hi"', { path: "notes/say hi.md" })];
    expect(usedEvent(loadEntry('say "hi"'), { repo: { root, notes } })).toBe(
      'event: used\ndata: {"name":"say \\"hi\\"","href":"/path/notes%2Fsay%20hi.md","reason":"load"}\n\n',
    );
  });

  test("a note with an empty name matches an entry with an empty note", () => {
    const notes = [plainNote("", { path: "blank.md" })];
    expect(usedEvent(loadEntry(""), { repo: { root, notes } })).toBe(
      'event: used\ndata: {"name":"","href":"/path/blank.md","reason":"load"}\n\n',
    );
  });

  test("a name that differs only by surrounding whitespace gives undefined", () => {
    const notes = [plainNote("plan", { path: "plan.md" })];
    expect(usedEvent(loadEntry(" plan"), { repo: { root, notes } })).toBe(undefined);
  });

  test("a later note is used when the first note has another name", () => {
    const notes = [
      plainNote("other", { path: "other.md" }),
      plainNote("plan", { path: "plan.md" }),
    ];
    expect(usedEvent(loadEntry("plan"), { repo: { root, notes } })).toBe(
      'event: used\ndata: {"name":"plan","href":"/path/plan.md","reason":"load"}\n\n',
    );
  });
});
