import type { ConfigurationRepo } from "@zambil/core/configuration-repo";
import { duplicateScore } from "../save/find-duplicate-notes.ts";
import type { Note } from "@zambil/core/note";
import type { NoteProblem } from "@zambil/core/note-problem";
import type { NoteScore } from "@zambil/embed/score-notes";
import type { ScoreOptions } from "../save/find-duplicate-notes.ts";

/** Two current notes whose descriptions score `duplicateScore` or more. `first` comes before `second` by name. */
export interface DuplicatePair {
  first: Note;
  second: Note;
  score: number;
}

/**
 * The notes whose description scores against `description`, best first. `options.repo` holds the other
 * notes only, so a note never scores against itself. It is `findDuplicateNotes` in the app, or a fake in a test.
 */
export type DescriptionScorer = (
  description: string,
  options: ScoreOptions,
) => Promise<NoteScore[]>;

export interface FindDuplicatePairsOptions {
  score: DescriptionScorer;
}

/** Score descending, then first name, then second name. Two pairs never share both names, so the last check always decides. */
function byName(first: Note, second: Note): number {
  return first.name.localeCompare(second.name);
}

function bestFirst(first: DuplicatePair, second: DuplicatePair): number {
  const byScore = second.score - first.score;
  return byScore || byName(first.first, second.first) || byName(first.second, second.second);
}

/**
 * Each pair of current notes with a description whose descriptions score `duplicateScore` or more,
 * listed once, best first. A pair found from both sides keeps the higher score.
 */
export async function findDuplicatePairs(
  repo: ConfigurationRepo,
  options: FindDuplicatePairsOptions,
): Promise<DuplicatePair[]> {
  const scored = await Promise.all(
    repo.notes.map(async (note): Promise<{ note: Note; matches: NoteScore[] }> => {
      if (!note.description) return { note, matches: [] };
      const others = { ...repo, notes: repo.notes.filter((other) => other.path !== note.path) };
      const matches = await options.score(note.description, { repo: others });
      return { note, matches };
    }),
  );
  const pairs = new Map<string, DuplicatePair>();
  for (const { note, matches } of scored) {
    for (const match of matches) {
      if (match.note.path === note.path || match.score < duplicateScore) continue;
      const pair: [Note, Note] = [note, match.note];
      const [first, second] = pair.sort(byName);
      const key = `${first.name}\n${second.name}`;
      const score = Math.max(match.score, pairs.get(key)?.score ?? 0);
      pairs.set(key, { first, second, score });
    }
  }
  return [...pairs.values()].toSorted(bestFirst);
}

/** One warning for each pair, on the path of the first note. */
export function duplicateProblems(pairs: DuplicatePair[]): NoteProblem[] {
  return pairs.map((pair) => {
    const score = pair.score.toFixed(2);
    return {
      path: pair.first.path,
      severity: "warning",
      message: `${pair.first.name} and ${pair.second.name} have near-identical descriptions (${score}). Merge them or make each description say what is different.`,
    };
  });
}
