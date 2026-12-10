import { describe, expect, test } from "vite-plus/test";
import { duplicateProblems, findDuplicatePairs } from "./find-duplicate-pairs.ts";
import type { ConfigurationRepo } from "@zambil/core/configuration-repo";
import type { Note } from "@zambil/core/note";
import type { NoteScore } from "@zambil/embed/score-notes";
import type { ScoreOptions } from "../save/find-duplicate-notes.ts";

interface NoteOptions {
  description: string | undefined;
}

function note(name: string, options: NoteOptions): Note {
  return {
    kind: "note",
    name,
    path: `${name}.md`,
    ...(options.description === undefined ? {} : { description: options.description }),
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

function repoOf(notes: Note[]): ConfigurationRepo {
  return { root: "/repo", notes, names: new Map(), problems: [] };
}

/** A scorer that reads the scores from a table of `description -> note name -> score`. */
function tableScorer(table: Record<string, Record<string, number>>) {
  const calls: string[] = [];
  function scorer(description: string, options: ScoreOptions): Promise<NoteScore[]> {
    calls.push(description);
    const row = table[description] ?? {};
    const scores: NoteScore[] = [];
    for (const other of options.repo.notes) {
      const score = row[other.name];
      if (score !== undefined) {
        scores.push({ note: other, score, matched: { kind: "description", text: "" } });
      }
    }
    return Promise.resolve(scores.toSorted((first, second) => second.score - first.score));
  }
  return { scorer, calls };
}

describe("findDuplicatePairs", () => {
  test("lists a pair once, best first, and leaves out pairs below 0.8", async () => {
    const a = note("alpha", { description: "Deploy the webshop." });
    const b = note("beta", { description: "Ship the webshop." });
    const c = note("gamma", { description: "Notes about tea." });
    const { scorer } = tableScorer({
      "Deploy the webshop.": { beta: 0.93, gamma: 0.79 },
      "Ship the webshop.": { alpha: 0.93, gamma: 0.85 },
      "Notes about tea.": { alpha: 0.79, beta: 0.85 },
    });
    const pairs = await findDuplicatePairs(repoOf([c, b, a]), { score: scorer });
    expect(pairs.map((pair) => [pair.first.name, pair.second.name, pair.score])).toEqual([
      ["alpha", "beta", 0.93],
      ["beta", "gamma", 0.85],
    ]);
  });

  test("keeps the higher score when a pair is found from both sides", async () => {
    const a = note("alpha", { description: "Deploy the webshop." });
    const b = note("beta", { description: "Ship the webshop." });
    const { scorer } = tableScorer({
      "Deploy the webshop.": { beta: 0.85 },
      "Ship the webshop.": { alpha: 0.92 },
    });
    const pairs = await findDuplicatePairs(repoOf([b, a]), { score: scorer });
    expect(pairs.map((pair) => [pair.first.name, pair.second.name, pair.score])).toEqual([
      ["alpha", "beta", 0.92],
    ]);
  });

  test("keeps each pair of two notes that share a name with a third note", async () => {
    const sameA = { ...note("same", { description: "Same text." }), path: "a/same.md" };
    const sameB = { ...note("same", { description: "Same text." }), path: "b/same.md" };
    const other = note("other", { description: "Other text." });
    const { scorer } = tableScorer({
      "Same text.": { same: 0.95, other: 0.95 },
      "Other text.": { same: 0.95 },
    });
    const pairs = await findDuplicatePairs(repoOf([sameA, sameB, other]), { score: scorer });
    const paths = pairs.map((pair) => [pair.first.path, pair.second.path]);
    expect(paths.toSorted((first, second) => String(first).localeCompare(String(second)))).toEqual([
      ["a/same.md", "b/same.md"],
      ["other.md", "a/same.md"],
      ["other.md", "b/same.md"],
    ]);
  });

  test("keeps a pair scoring exactly 0.8, and drops one just below", async () => {
    const a = note("alpha", { description: "A." });
    const b = note("beta", { description: "B." });
    const c = note("gamma", { description: "C." });
    const { scorer } = tableScorer({
      "A.": { beta: 0.8 },
      "C.": { alpha: 0.79999 },
    });
    const pairs = await findDuplicatePairs(repoOf([a, b, c]), { score: scorer });
    expect(pairs.map((pair) => [pair.first.name, pair.second.name, pair.score])).toEqual([
      ["alpha", "beta", 0.8],
    ]);
  });

  test("orders equal scores by first name, then second name", async () => {
    const notes = [
      note("delta", { description: "D." }),
      note("gamma", { description: "C." }),
      note("beta", { description: "B." }),
      note("alpha", { description: "A." }),
    ];
    const { scorer } = tableScorer({
      "A.": { beta: 0.9, gamma: 0.9 },
      "D.": { beta: 0.9 },
    });
    const pairs = await findDuplicatePairs(repoOf(notes), { score: scorer });
    expect(pairs.map((pair) => [pair.first.name, pair.second.name])).toEqual([
      ["alpha", "beta"],
      ["alpha", "gamma"],
      ["beta", "delta"],
    ]);
  });

  test("never scores a note against itself, and gives the other notes only", async () => {
    const a = note("alpha", { description: "Same words." });
    const b = note("beta", { description: "Same words too." });
    const seen: string[][] = [];
    function scorer(_description: string, options: ScoreOptions): Promise<NoteScore[]> {
      seen.push(options.repo.notes.map((candidate) => candidate.name));
      return Promise.resolve([]);
    }
    await findDuplicatePairs(repoOf([a, b]), { score: scorer });
    expect(seen).toEqual([["beta"], ["alpha"]]);
  });

  test("skips a note without a description", async () => {
    const a = note("alpha", { description: "Deploy the webshop." });
    const b = note("beta", { description: "Deploy the webshop." });
    const bare = note("bare", { description: undefined });
    const { scorer, calls } = tableScorer({
      "Deploy the webshop.": { beta: 0.95 },
    });
    const pairs = await findDuplicatePairs(repoOf([a, b, bare]), { score: scorer });
    expect(calls).toEqual(["Deploy the webshop.", "Deploy the webshop."]);
    expect(pairs.map((pair) => [pair.first.name, pair.second.name])).toEqual([["alpha", "beta"]]);
  });

  test("scores the notes at the same time", async () => {
    const notes = [
      note("alpha", { description: "One." }),
      note("beta", { description: "Two." }),
      note("gamma", { description: "Three." }),
    ];
    let inFlight = 0;
    let most = 0;
    async function scorer(): Promise<NoteScore[]> {
      inFlight += 1;
      most = Math.max(most, inFlight);
      await new Promise((resolve) => setTimeout(resolve, 5));
      inFlight -= 1;
      return [];
    }
    await findDuplicatePairs(repoOf(notes), { score: scorer });
    expect(most).toBe(3);
  });
});

describe("duplicateProblems", () => {
  test("writes one warning per pair, on the path of the first note", () => {
    const first = note("alpha", { description: "One." });
    const second = note("beta", { description: "Two." });
    const problems = duplicateProblems([{ first, second, score: 0.931 }]);
    expect(problems).toEqual([
      {
        path: "alpha.md",
        severity: "warning",
        message:
          "alpha and beta have near-identical descriptions (0.93). Merge them or make each description say what is different.",
      },
    ]);
  });
});
