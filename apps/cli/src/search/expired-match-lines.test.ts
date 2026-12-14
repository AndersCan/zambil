import { describe, expect, test } from "vite-plus/test";
import { expiredLinesFor, expiredMatchLines, type SearchNotes } from "./expired-match-lines.ts";
import { left, right } from "@zambil/core/either";
import { loadRepo } from "@zambil/core/load-repo";
import type { Note } from "@zambil/core/note";
import type { NoteScore } from "@zambil/embed/score-notes";
import { memoryRepoFiles } from "@zambil/core/memory-repo-files";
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

  test("quotes a name with a space, so the command runs as printed", () => {
    const note = expiredNote("My Note", new Date(2025, 0, 1));
    expect(expiredMatchLines([match(note, { score: 0.91 })])).toEqual([
      "My Note also matches (0.91), but it expired on 2025-01-01. Run `zambil load 'My Note'` to see how to update it.",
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

  test("asks for the expired notes at a moment before any expiry, and gives their lines", async () => {
    const weather = expiredNote("weather", new Date(2025, 11, 31));
    const root = "/repo";
    const repo = loadRepo(root, {
      files: memoryRepoFiles(root, {
        "weather.md": "---\nexpires: 2025-12-31\n---\n",
        "sunny.md": "---\ndescription: Sunny days.\n---\n",
      }),
    });
    if (!repo.ok) throw new Error(repo.error.message);
    const asked: { now: number; text: string; names: string[] }[] = [];
    const lines = await expiredLinesFor(
      (searched, options): ReturnType<SearchNotes> => {
        asked.push({
          now: options.now.getTime(),
          text: options.text,
          names: searched.notes.map((note) => note.name),
        });
        return Promise.resolve(
          right({ matches: [match(weather, { score: 0.41 })], unindexed: 0, skipped: 0 }),
        );
      },
      { repo: repo.value, text: "rain", now: new Date(2026, 0, 2) },
    );
    expect({ asked, lines }).toEqual({
      asked: [{ now: 0, text: "rain", names: ["weather"] }],
      lines: [
        "weather also matches (0.41), but it expired on 2025-12-31. Run `zambil load weather` to see how to update it.",
      ],
    });
  });

  test("does not search when no note is expired", async () => {
    const root = "/repo";
    const repo = loadRepo(root, {
      files: memoryRepoFiles(root, { "sunny.md": "---\ndescription: Sunny days.\n---\n" }),
    });
    if (!repo.ok) throw new Error(repo.error.message);
    let searches = 0;
    const lines = await expiredLinesFor(
      (): ReturnType<SearchNotes> => {
        searches += 1;
        return Promise.resolve(left("should not run"));
      },
      { repo: repo.value, text: "rain", now: new Date(2026, 0, 2) },
    );
    expect({ searches, lines }).toEqual({ searches: 0, lines: [] });
  });

  test("gives no lines when the second search fails, so the rest of the output is kept", async () => {
    const root = "/repo";
    const repo = loadRepo(root, {
      files: memoryRepoFiles(root, { "weather.md": "---\nexpires: 2025-12-31\n---\n" }),
    });
    if (!repo.ok) throw new Error(repo.error.message);
    const lines = await expiredLinesFor(
      (): ReturnType<SearchNotes> => Promise.resolve(left("model broke")),
      { repo: repo.value, text: "rain", now: new Date(2026, 0, 2) },
    );
    expect(lines).toEqual([]);
  });
});
