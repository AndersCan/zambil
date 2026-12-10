import { isNever } from "@zambil/core/is-never";

/**
 * What the search box asked for: `terms` to find, and filters a note must pass. Every list keeps the
 * order of first appearance and holds each value once.
 */
export interface SearchQuery {
  terms: string[];
  tags: string[];
  hooks: string[];
  kinds: string[];
  paths: string[];
}

/** The most code units of the typed text that are read; the rest is ignored. */
export const maxQueryLength = 256;

/** The most terms, and the most values in each filter list, that a query keeps. */
export const maxQueryParts = 16;

/** The filters a search box text can hold. */
export type SearchField = "tag" | "hook" | "kind" | "path";

/** Where a term was found in a text: `start` inclusive, `end` exclusive, in UTF-16 code units of the text. */
export interface MatchRange {
  start: number;
  end: number;
}

const searchFields: readonly SearchField[] = ["tag", "hook", "kind", "path"];

/** A run of non-space, non-quote characters, or a quote through the next quote (or the end). */
const tokenPattern = /(?:[^\s"]|"[^"]*"?)+/g;

/**
 * Reads the search box text into terms and filters, from its first `maxQueryLength` code units. Quotes
 * keep whitespace in one token. Tags, kinds and paths are lowercased, a tag loses one leading `#`,
 * hooks and terms keep case. Empty, repeated and over-cap values are dropped.
 */
export function parseSearchQuery(text: string): SearchQuery {
  const query: SearchQuery = { terms: [], tags: [], hooks: [], kinds: [], paths: [] };
  const rawTokens = text.slice(0, maxQueryLength).match(tokenPattern) ?? [];
  for (const raw of rawTokens) {
    const cleaned = cleanToken(raw);
    const field = filterFieldOf(raw);
    if (field === undefined) {
      addTerm(query.terms, { term: cleaned });
    } else {
      addFilter(query, { field, value: cleaned.slice(field.length + 1) });
    }
  }
  return query;
}

function cleanToken(raw: string): string {
  return raw.replace(/"/g, "").replace(/\s+/g, " ").trim();
}

function filterFieldOf(raw: string): SearchField | undefined {
  const lowered = raw.toLowerCase();
  for (const field of searchFields) {
    if (lowered.startsWith(`${field}:`)) return field;
  }
  return undefined;
}

interface AddTermOptions {
  term: string;
}

function addTerm(terms: string[], options: AddTermOptions): void {
  if (options.term === "" || terms.length >= maxQueryParts) return;
  const lowered = options.term.toLowerCase();
  if (terms.some((kept) => kept.toLowerCase() === lowered)) return;
  terms.push(options.term);
}

interface AddFilterOptions {
  field: SearchField;
  value: string;
}

function addFilter(query: SearchQuery, options: AddFilterOptions): void {
  switch (options.field) {
    case "tag":
      addFilterValue(query.tags, { value: normalizeTag(options.value) });
      return;
    case "hook":
      addFilterValue(query.hooks, { value: options.value });
      return;
    case "kind":
      addFilterValue(query.kinds, { value: options.value.toLowerCase() });
      return;
    case "path":
      addFilterValue(query.paths, { value: options.value.toLowerCase() });
      return;
    default:
      isNever(options.field);
  }
}

function normalizeTag(value: string): string {
  const lowered = value.toLowerCase();
  return lowered.startsWith("#") ? lowered.slice(1) : lowered;
}

interface AddFilterValueOptions {
  value: string;
}

function addFilterValue(values: string[], options: AddFilterValueOptions): void {
  if (options.value === "" || values.length >= maxQueryParts) return;
  if (!values.includes(options.value)) values.push(options.value);
}

/** The terms to look for in a text, as `parseSearchQuery` gives them. */
export interface FindMatchesOptions {
  terms: readonly string[];
}

/**
 * Where `options.terms` occur in `text`, ignoring case, as sorted ranges with overlapping or touching
 * ranges merged. Empty terms are skipped; no match gives `[]`. Ranking and snippets share this rule,
 * so they agree on what matched.
 */
export function findMatches(text: string, options: FindMatchesOptions): MatchRange[] {
  const found: MatchRange[] = [];
  for (const term of options.terms) {
    if (term === "") continue;
    const pattern = new RegExp(phrasePattern(term), "giu");
    for (const match of text.matchAll(pattern)) {
      found.push({ start: match.index, end: match.index + match[0].length });
    }
  }
  found.sort((first, second) => first.start - second.start);
  const merged: MatchRange[] = [];
  for (const range of found) {
    const last = merged.at(-1);
    if (last !== undefined && range.start <= last.end) {
      last.end = Math.max(last.end, range.end);
    } else {
      merged.push(range);
    }
  }
  return merged;
}

/** A pattern for a term whose words may be split by any run of whitespace, as the page renders them. */
function phrasePattern(term: string): string {
  const words = term.split(/\s+/);
  const escapedWords = words.map(escapeForPattern);
  return escapedWords.join("\\s+");
}

function escapeForPattern(term: string): string {
  return term.replace(/[\\^$.*+?()[\]{}|/]/g, "\\$&");
}

/** The value a filter asks for. */
export interface FilterTextOptions {
  value: string;
}

/**
 * The search box text for one filter, which `parseSearchQuery` reads back as that filter. The value
 * loses its double quotes, is wrapped in quotes when it holds whitespace, and has lone surrogates
 * replaced with U+FFFD, so the result is always well-formed.
 */
export function filterText(field: SearchField, options: FilterTextOptions): string {
  const cleanValue = options.value.replace(/"/g, "").toWellFormed();
  return /\s/.test(cleanValue) ? `${field}:"${cleanValue}"` : `${field}:${cleanValue}`;
}
