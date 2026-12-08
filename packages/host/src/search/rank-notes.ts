import { findMatches } from "./search-query.ts";
import type { Note } from "@zambil/core/note";
import type { SearchQuery } from "./search-query.ts";
import { topicTextsOf } from "@zambil/core/search-texts";

/** A note and the text search reads from its file (`visibleBody` in `search-body.ts`). */
export interface SearchableNote {
  note: Note;
  body: string;
}

/** A note that matched, with its score: higher ranks first. */
export interface RankedNote extends SearchableNote {
  score: number;
}

/** What a term scores in each field, and the bonus for a query that is a note's whole name. */
export const searchWeights = {
  name: 100,
  alias: 80,
  topic: 40,
  tag: 20,
  body: 10,
  exactName: 1000,
} as const;

/**
 * The notes that match `query`, best first. A query with no terms and no filters gives `[]`; a query
 * of filters alone scores every passing note 0.
 */
export function rankNotes(notes: readonly SearchableNote[], query: SearchQuery): RankedNote[] {
  if (query.terms.length === 0 && !hasFilter(query)) return [];
  const ranked: RankedNote[] = [];
  for (const entry of notes) {
    if (!passesFilters(entry.note, query)) continue;
    const score = scoreNote(entry, { terms: query.terms });
    if (score === undefined) continue;
    ranked.push({ ...entry, score });
  }
  const pathOrder = [...new Set(notes.map((entry) => entry.note.path))].sort();
  ranked.sort((first, second) => compareRanked(first, { second, pathOrder }));
  return ranked;
}

/** The text to compare with a note's name. */
export interface IsExactNameOptions {
  text: string;
}

/**
 * Whether `options.text`, trimmed and lowercased, equals the note's name lowercased or that name with
 * each `-` and `_` as a space. Ranking's bonus and the search's open both use it.
 */
export function isExactName(note: Note, options: IsExactNameOptions): boolean {
  const text = options.text.trim().toLowerCase();
  const name = note.name.toLowerCase();
  return text === name || text === name.replaceAll(/[-_]/g, " ");
}

interface WeightedTexts {
  weight: number;
  texts: readonly string[];
}

function hasFilter(query: SearchQuery): boolean {
  const hasTags = query.tags.length > 0;
  const hasHooks = query.hooks.length > 0;
  const hasKinds = query.kinds.length > 0;
  const hasPaths = query.paths.length > 0;
  return hasTags || hasHooks || hasKinds || hasPaths;
}

function passesFilters(note: Note, query: SearchQuery): boolean {
  const lowerPath = note.path.toLowerCase();
  for (const tag of query.tags) {
    if (!note.tags.some((noteTag) => tagMatches(noteTag, { entry: tag }))) return false;
  }
  for (const hook of query.hooks) {
    if (!note.hooks.includes(hook)) return false;
  }
  for (const kind of query.kinds) {
    if (kind !== note.kind) return false;
  }
  for (const path of query.paths) {
    if (!lowerPath.includes(path)) return false;
  }
  return true;
}

interface TagMatchesOptions {
  entry: string;
}

function tagMatches(noteTag: string, options: TagMatchesOptions): boolean {
  const lowered = noteTag.toLowerCase();
  const normalized = lowered.startsWith("#") ? lowered.slice(1) : lowered;
  return normalized === options.entry || normalized.startsWith(`${options.entry}/`);
}

interface ScoreNoteOptions {
  terms: readonly string[];
}

/** The score of a note for `options.terms`, or `undefined` when one term occurs in no field. */
function scoreNote(entry: SearchableNote, options: ScoreNoteOptions): number | undefined {
  const fields = weightedFieldsOf(entry);
  let score = 0;
  for (const term of options.terms) {
    const weight = heaviestWeightFor(fields, { term });
    if (weight === undefined) return undefined;
    score += weight;
  }
  const hasTerms = options.terms.length > 0;
  if (hasTerms && isExactName(entry.note, { text: options.terms.join(" ") })) {
    score += searchWeights.exactName;
  }
  return score;
}

function weightedFieldsOf(entry: SearchableNote): WeightedTexts[] {
  const { note, body } = entry;
  const aliasTexts: string[] = [];
  for (const alias of note.aliases) {
    aliasTexts.push(alias, spaced(alias));
  }
  return [
    { weight: searchWeights.name, texts: [note.name, spaced(note.name)] },
    { weight: searchWeights.alias, texts: aliasTexts },
    { weight: searchWeights.topic, texts: topicTextsOf(note) },
    { weight: searchWeights.tag, texts: note.tags },
    { weight: searchWeights.body, texts: [body] },
  ];
}

function spaced(text: string): string {
  return text.replaceAll(/[-_]/g, " ");
}

interface HeaviestWeightForOptions {
  term: string;
}

/** `fields` is ordered heaviest first, so the first field the term occurs in is the heaviest. */
function heaviestWeightFor(
  fields: readonly WeightedTexts[],
  options: HeaviestWeightForOptions,
): number | undefined {
  for (const field of fields) {
    if (occursIn(field.texts, { term: options.term })) return field.weight;
  }
  return undefined;
}

interface OccursInOptions {
  term: string;
}

function occursIn(texts: readonly string[], options: OccursInOptions): boolean {
  for (const text of texts) {
    if (findMatches(text, { terms: [options.term] }).length > 0) return true;
  }
  return false;
}

interface CompareRankedOptions {
  second: RankedNote;
  pathOrder: readonly string[];
}

/** `pathOrder` holds every path of the call, sorted by code unit, so a path's index is its rank. */
function compareRanked(first: RankedNote, options: CompareRankedOptions): number {
  const { second, pathOrder } = options;
  if (first.score !== second.score) return second.score - first.score;
  const byName = first.note.name.localeCompare(second.note.name, "en", { sensitivity: "base" });
  if (byName !== 0) return byName;
  return pathOrder.indexOf(first.note.path) - pathOrder.indexOf(second.note.path);
}
