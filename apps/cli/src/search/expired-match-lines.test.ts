import { describe, expect, test } from "vite-plus/test";
import { expiredMatchLines } from "./expired-match-lines.ts";
import type { Note } from "@zambil/core/note";
import type { NoteScore } from "@zambil/embed/score-notes";

function expiredNote(name: string, time: Date): Note {
  return {
    kind: "note",
    name,
    path: `${name}.md`,
    aliases: [],
    tags: [],
    hooks: [],
    projects: [],
    paths: [],
    triggers: [],
    expiry: { kind: "at", time },
    properties: {},
  };
}

interface MatchOptions {
  score: number;
}

function match(note: Note, options: MatchOptions): NoteScore {
  return { note, score: options.score, matched: { kind: "description", text: "" } };
}

describe("expiredMatchLines", () => {
  test("names each expired match, best first, with its score and its expiry date", () => {
    const today = expiredNote("today", new Date(2026, 0, 2, 9, 30));
    const weather = expiredNote("weather", new Date(2025, 11, 31));
    expect(
      expiredMatchLines([match(today, { score: 0.5 }), match(weather, { score: 0.41 })]),
    ).toEqual([
      "today also matches (0.50), but it expired on 2026-01-02. Run `zambil load today` to see how to update it.",
      "weather also matches (0.41), but it expired on 2025-12-31. Run `zambil load weather` to see how to update it.",
    ]);
  });

  test("gives no line when there are no matches", () => {
    expect(expiredMatchLines([])).toEqual([]);
  });

  test("leaves out a note whose expiry is not a date", () => {
    const unreadable: Note = {
      ...expiredNote("broken", new Date(0)),
      expiry: { kind: "unreadable", text: "soon" },
    };
    expect(expiredMatchLines([match(unreadable, { score: 0.9 })])).toEqual([]);
  });
});
