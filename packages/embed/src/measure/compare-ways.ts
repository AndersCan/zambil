import { matchLimit, minimumNameScore, minimumScore } from "../model/search-model.ts";
import type { ConfigurationRepo } from "@zambil/core/configuration-repo";
import type { Either } from "@zambil/core/either";
import type { Embedder } from "../embed/open-embedder.ts";
import type { Note } from "@zambil/core/note";
import { nameTextsOf } from "@zambil/core/search-texts";
import type { ProseCase } from "./prose-cases.ts";
import { right } from "@zambil/core/either";
import { scoreNotes } from "../search/score-notes.ts";

/** A note for one case: its score on its topic texts, on its name texts, and whether the prompt holds its name. */
interface Candidate {
  name: string;
  topic: number;
  named: number;
  hasWord: boolean;
}

interface ScoredCase {
  proseCase: ProseCase;
  candidates: Candidate[];
}

/** A way to pick the matches: the score of a note, or `undefined` when the note does not match. */
interface Way {
  label: string;
  scoreOf: (candidate: Candidate) => number | undefined;
}

function atLeast(score: number, minimum: number): number | undefined {
  return score >= minimum ? score : undefined;
}

function best(first: number | undefined, second: number | undefined): number | undefined {
  if (first === undefined) return second;
  return second === undefined ? first : Math.max(first, second);
}

function thresholdWay(threshold: number): Way {
  const label = `Descriptions only, threshold ${threshold.toFixed(2)}`;
  return { label, scoreOf: ({ topic }) => atLeast(topic, threshold) };
}

function nameWay(minimum: number): Way {
  const mark = minimum === minimumNameScore ? " (in use)" : "";
  const label = `Names and aliases as search texts, from ${minimum.toFixed(2)}${mark}`;
  return {
    label,
    scoreOf: ({ topic, named }) => best(atLeast(topic, minimumScore), atLeast(named, minimum)),
  };
}

/** A whole-word hit ranks over every similarity score. */
const wordWay: Way = {
  label: "A whole-word match of a name or an alias",
  scoreOf: ({ topic, hasWord }) => (hasWord ? 1 + topic : atLeast(topic, minimumScore)),
};

const ways: Way[] = [
  ...[0.38, 0.35, 0.32, 0.3].map(thresholdWay),
  ...[0.38, 0.5, 0.55, 0.6, 0.65, 0.7].map(nameWay),
  wordWay,
];

function holdsWord(note: Note, text: string): boolean {
  return [note.name, ...note.aliases].some((name) => {
    const escaped = name.replaceAll(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`(?<![\\p{L}\\p{N}_-])${escaped}(?![\\p{L}\\p{N}_-])`, "iu").test(text);
  });
}

/** The repo with the name and aliases of each note as its only search texts, to score them alone. */
function namesAsTopics(repo: ConfigurationRepo): ConfigurationRepo {
  const notes = repo.notes.map((note) => {
    if (note.description === undefined && note.triggers.length === 0) return note;
    const [description = note.name, ...triggers] = nameTextsOf(note);
    return { ...note, description, triggers };
  });
  return { ...repo, notes };
}

/** The cases, the model, the moment for expiry, and a cache folder. */
export interface CompareWaysOptions {
  cases: ProseCase[];
  embedder: Embedder;
  now: Date;
  cacheFolder: string;
}

async function scoreCases(
  repo: ConfigurationRepo,
  options: CompareWaysOptions,
): Promise<Either<string, ScoredCase[]>> {
  const { embedder, now, cacheFolder } = options;
  const scoredCases: ScoredCase[] = [];
  const named = namesAsTopics(repo);
  // one at a time: the embedder runs one text at a time
  for (const proseCase of options.cases) {
    const shared = { embedder, now, cacheFolder, text: proseCase.query, matchNames: false };
    const topics = await scoreNotes(repo, shared);
    if (!topics.ok) return topics;
    const names = await scoreNotes(named, shared);
    if (!names.ok) return names;
    const nameScores = new Map(names.value.scores.map(({ note, score }) => [note.path, score]));
    const candidates = topics.value.scores.map(({ note, score }) => ({
      name: note.name,
      topic: score,
      named: nameScores.get(note.path) ?? -1,
      hasWord: holdsWord(note, proseCase.query),
    }));
    scoredCases.push({ proseCase, candidates });
  }
  return right(scoredCases);
}

function matchesOf(way: Way, scored: ScoredCase): string[] {
  const matches: { name: string; score: number }[] = [];
  for (const candidate of scored.candidates) {
    const score = way.scoreOf(candidate);
    if (score !== undefined) matches.push({ name: candidate.name, score });
  }
  matches.sort((first, second) => second.score - first.score);
  return matches.slice(0, matchLimit).map((match) => match.name);
}

function countWay(way: Way, scoredCases: ScoredCase[]): string {
  let found = 0;
  let falseMatches = 0;
  for (const scored of scoredCases) {
    for (const name of matchesOf(way, scored)) {
      if (scored.proseCase.expected.includes(name)) found += 1;
      else falseMatches += 1;
    }
  }
  const matchCount = scoredCases.filter((scored) => scored.proseCase.expected.length > 0).length;
  return `${found}/${matchCount} found, ${falseMatches} false`;
}

/** A group of cases that gets its own column. */
export interface WayGroup {
  label: string;
  cases: ProseCase[];
}

/** For each way, a table row: its label, then the found notes and false matches in each group. */
export async function compareWays(
  repo: ConfigurationRepo,
  options: Omit<CompareWaysOptions, "cases"> & { groups: WayGroup[] },
): Promise<Either<string, string[][]>> {
  const columns: ScoredCase[][] = [];
  // one at a time: the embedder runs one text at a time
  for (const group of options.groups) {
    const scored = await scoreCases(repo, { ...options, cases: group.cases });
    if (!scored.ok) return scored;
    columns.push(scored.value);
  }
  return right(ways.map((way) => [way.label, ...columns.map((column) => countWay(way, column))]));
}
