import { describe, expect, test } from "vite-plus/test";
import type { Note } from "@zambil/core/note";
import { notePath } from "../server/route-notes.ts";
import type { UsageEntry } from "@zambil/core/usage-entry";
import { usedEvent } from "./used-event.ts";

const root = "/work/repo";

interface PlainNoteOptions {
  path: string;
  aliases?: string[];
}

function plainNote(name: string, options: PlainNoteOptions): Note {
  return {
    kind: "note",
    name,
    path: options.path,
    aliases: options.aliases ?? [],
    tags: [],
    hooks: [],
    projects: [],
    paths: [],
    triggers: [],
    expiry: { kind: "never" },
    properties: {},
  };
}

interface EntryOptions {
  reason: UsageEntry["reason"];
  extra?: Partial<UsageEntry>;
}

function entry(note: string, options: EntryOptions): UsageEntry {
  return {
    at: "2026-12-11T00:00:00.000Z",
    repo: root,
    note,
    reason: options.reason,
    ...options.extra,
  };
}

describe("usedEvent", () => {
  test("reason offer gives undefined", () => {
    const notes = [plainNote("my plan", { path: "notes/my plan.md" })];
    expect(usedEvent(entry("my plan", { reason: "offer" }), { repo: { root, notes } })).toBe(
      undefined,
    );
  });

  test("reason offer gives undefined when entry.repo is not exactly repo.root", () => {
    const notes = [plainNote("my plan", { path: "notes/my plan.md" })];
    const offer = entry("my plan", { reason: "offer", extra: { repo: "/work/other" } });
    expect(usedEvent(offer, { repo: { root, notes } })).toBe(undefined);
  });

  test("entry.repo not exactly repo.root gives undefined when entry.repo adds a trailing slash", () => {
    const notes = [plainNote("my plan", { path: "notes/my plan.md" })];
    const used = entry("my plan", { reason: "load", extra: { repo: `${root}/` } });
    expect(usedEvent(used, { repo: { root, notes } })).toBe(undefined);
  });

  test("entry.repo not exactly repo.root gives undefined when the case differs", () => {
    const notes = [plainNote("my plan", { path: "notes/my plan.md" })];
    const used = entry("my plan", { reason: "load", extra: { repo: "/work/Repo" } });
    expect(usedEvent(used, { repo: { root, notes } })).toBe(undefined);
  });

  test("no note in repo.notes whose name is exactly entry.note gives undefined", () => {
    const notes = [plainNote("other plan", { path: "notes/other plan.md" })];
    expect(usedEvent(entry("my plan", { reason: "load" }), { repo: { root, notes } })).toBe(
      undefined,
    );
  });

  test("no note in repo.notes gives undefined when repo.notes is empty", () => {
    expect(usedEvent(entry("my plan", { reason: "load" }), { repo: { root, notes: [] } })).toBe(
      undefined,
    );
  });

  test("name is exactly entry.note with case kept gives undefined on a case-only difference", () => {
    const notes = [plainNote("Plan", { path: "notes/Plan.md" })];
    expect(usedEvent(entry("plan", { reason: "load" }), { repo: { root, notes } })).toBe(undefined);
  });

  test("no alias: a note whose aliases contain entry.note gives undefined", () => {
    const notes = [plainNote("my plan", { path: "notes/my plan.md", aliases: ["roadmap"] })];
    expect(usedEvent(entry("roadmap", { reason: "load" }), { repo: { root, notes } })).toBe(
      undefined,
    );
  });

  test("the first note in repo.notes whose name is exactly entry.note is used", () => {
    const first = plainNote("plan", { path: "a/first plan.md" });
    const second = plainNote("plan", { path: "b/second plan.md" });
    const notes = [first, second];
    const href = notePath(first);
    expect(usedEvent(entry("plan", { reason: "load" }), { repo: { root, notes } })).toBe(
      "event: used\ndata: " + JSON.stringify({ name: "plan", href, reason: "load" }) + "\n\n",
    );
  });

  test("reason load gives the used event with the note name, its notePath href, and reason load", () => {
    const notes = [plainNote("my plan", { path: "notes/my plan.md" })];
    expect(usedEvent(entry("my plan", { reason: "load" }), { repo: { root, notes } })).toBe(
      'event: used\ndata: {"name":"my plan","href":"/path/notes%2Fmy%20plan.md","reason":"load"}\n\n',
    );
  });

  test("reason named gives reason named in the used event", () => {
    const note = plainNote("my plan", { path: "notes/my plan.md" });
    const notes = [note];
    const href = notePath(note);
    expect(usedEvent(entry("my plan", { reason: "named" }), { repo: { root, notes } })).toBe(
      "event: used\ndata: " + JSON.stringify({ name: "my plan", href, reason: "named" }) + "\n\n",
    );
  });

  test("reason hook gives reason hook and leaves the hook of the entry out of the data", () => {
    const note = plainNote("my plan", { path: "notes/my plan.md" });
    const notes = [note];
    const href = notePath(note);
    const used = entry("my plan", { reason: "hook", extra: { hook: "prompt" } });
    expect(usedEvent(used, { repo: { root, notes } })).toBe(
      "event: used\ndata: " + JSON.stringify({ name: "my plan", href, reason: "hook" }) + "\n\n",
    );
  });
});
