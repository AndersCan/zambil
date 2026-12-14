import { nameTextsOf, searchTextsOf, topicTextsOf } from "@zambil/core/search-texts";
import type { ConfigurationRepo } from "@zambil/core/configuration-repo";
import type { Either } from "@zambil/core/either";
import type { Embedder } from "../embed/open-embedder.ts";
import { isExpired } from "@zambil/core/is-expired";
import { minimumNameScore } from "../model/search-model.ts";
import type { Note } from "@zambil/core/note";
import type { NoteIndexDisk } from "../index/note-index-file.ts";
import { readNoteIndex } from "../index/note-index-file.ts";
import { right } from "@zambil/core/either";

/**
 * The text to match, the moment that decides which notes are expired, the model and the cache folder.
 * `unindexedLimit` is the most search texts that are not in the index to embed now. Without it, each
 * one is embedded. With `matchNames: false`, names and aliases do not score. `indexDisk` reads the
 * index and defaults to the real disk.
 */
export interface ScoreNotesOptions {
  text: string;
  now: Date;
  embedder: Embedder;
  cacheFolder: string;
  unindexedLimit?: number;
  matchNames?: boolean;
  indexDisk?: NoteIndexDisk | undefined;
}

/** A text of a note that was matched: its kind, and the text as it was embedded. */
export interface MatchedText {
  kind: "description" | "trigger" | "name" | "alias";
  text: string;
}

/**
 * A note and its best cosine similarity to the text, from -1 to 1, over its description and triggers,
 * and over each name or alias that scores `minimumNameScore` or more. `matched` is the text that gave
 * that score; on a tie, the first one in the order description, triggers, name, aliases.
 */
export interface NoteScore {
  note: Note;
  score: number;
  matched: MatchedText;
}

/**
 * Every current note with a description or a trigger, best first, how many of its search texts were not in
 * the index, and how many of them were left out because of `unindexedLimit`.
 */
export interface ScoredNotes {
  scores: NoteScore[];
  unindexed: number;
  skipped: number;
}

/** An indexed loop: on 20,000 vectors it is about six times faster than one over `entries()`. */
function dotProduct(first: Float32Array, second: Float32Array): number {
  let sum = 0;
  for (let position = 0; position < first.length; position += 1) {
    sum += (first[position] ?? 0) * (second[position] ?? 0);
  }
  return sum;
}

interface BestScoreOptions {
  query: Float32Array;
  vectors: Map<string, Float32Array>;
  matchNames: boolean;
}

interface BestMatch {
  score: number;
  matched: MatchedText;
}

/** The candidate when it scores higher than the best so far; on a tie the earlier one stays. */
function betterOf(best: BestMatch | undefined, candidate: BestMatch): BestMatch {
  return best === undefined || candidate.score > best.score ? candidate : best;
}

/** The description and the triggers of a note, each with its kind. */
function topicMatchesOf(note: Note): MatchedText[] {
  return topicTextsOf(note).map((text, position): MatchedText => {
    const isDescription = position === 0 && note.description !== undefined;
    return { kind: isDescription ? "description" : "trigger", text };
  });
}

/** The name and the aliases of a note, each with its kind. */
function nameMatchesOf(note: Note): MatchedText[] {
  return nameTextsOf(note).map((text, position): MatchedText => {
    return { kind: position === 0 ? "name" : "alias", text };
  });
}

/**
 * The best score of the query against any topic text of the note that has a vector, or against a name
 * text that scores `minimumNameScore` or more, with the text that gave it.
 */
function bestScore(note: Note, options: BestScoreOptions): BestMatch | undefined {
  let best: BestMatch | undefined;
  for (const matched of topicMatchesOf(note)) {
    const vector = options.vectors.get(matched.text);
    if (vector !== undefined) {
      best = betterOf(best, { score: dotProduct(options.query, vector), matched });
    }
  }
  for (const matched of options.matchNames ? nameMatchesOf(note) : []) {
    const vector = options.vectors.get(matched.text);
    if (vector === undefined) continue;
    const score = dotProduct(options.query, vector);
    if (score >= minimumNameScore) best = betterOf(best, { score, matched });
  }
  return best;
}

/**
 * The texts of the notes that are not in the index: every topic text first, then the name texts, so
 * that a limit leaves out names before descriptions.
 */
function unindexedTexts(notes: Note[], indexed: Map<string, Float32Array>): Set<string> {
  const texts = [...notes.flatMap(topicTextsOf), ...notes.flatMap(searchTextsOf)];
  return new Set(texts.filter((text) => !indexed.has(text)));
}

/**
 * Scores each note that is not expired at `now` against the text, by the best of its description,
 * triggers, name and aliases. Expiry is checked here, at query time, never in
 * the index. A text that is not in the index is embedded now, so a stale index gives the same scores,
 * only more slowly. Past `unindexedLimit`, a text that is not in the index is left out.
 */
export async function scoreNotes(
  repo: ConfigurationRepo,
  options: ScoreNotesOptions,
): Promise<Either<string, ScoredNotes>> {
  const { embedder, cacheFolder, now } = options;
  const index = readNoteIndex(repo.root, {
    cacheFolder,
    modelKey: embedder.modelKey,
    disk: options.indexDisk,
  });
  const current = repo.notes.filter(
    (note) => searchTextsOf(note).length > 0 && !isExpired(note, { now }),
  );
  const unindexed = unindexedTexts(current, index.vectors);
  const query = await embedder.embed([options.text], { role: "query" });
  if (!query.ok) return query;
  const embedNow = [...unindexed].slice(0, options.unindexedLimit ?? unindexed.size);
  const documents = await embedder.embed(embedNow, { role: "document" });
  if (!documents.ok) return documents;
  const vectors = new Map(index.vectors);
  for (const [position, text] of embedNow.entries()) {
    const vector = documents.value[position];
    if (vector !== undefined) vectors.set(text, vector);
  }
  const [queryVector = new Float32Array()] = query.value;
  const scores: NoteScore[] = [];
  for (const note of current) {
    const matchNames = options.matchNames ?? true;
    const best = bestScore(note, { query: queryVector, vectors, matchNames });
    if (best !== undefined) scores.push({ note, score: best.score, matched: best.matched });
  }
  scores.sort((first, second) => second.score - first.score);
  const skipped = unindexed.size - embedNow.length;
  return right({ scores, unindexed: unindexed.size, skipped });
}
