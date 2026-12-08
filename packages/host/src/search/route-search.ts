import { isExactName, rankNotes } from "./rank-notes.ts";
import type { Note } from "@zambil/core/note";
import { notePath } from "../server/route-notes.ts";
import { noteSnippet } from "./note-snippet.ts";
import { parseSearchQuery } from "./search-query.ts";
import type { RankedNote } from "./rank-notes.ts";
import type { SearchHit } from "../page/search-page.ts";
import { searchPage } from "../page/search-page.ts";

/** The most hits one results page lists. */
export const maxResults = 50;

/** A search answers with the one note it names, or a results page with its title and body HTML. */
export type SearchAnswer =
  | { kind: "open"; location: string }
  | { kind: "page"; title: string; body: string };

/** The repo's notes, and each note's search text by its path, as `readSearchBodies` (`search-body.ts`) gives them. */
export interface RouteSearchOptions {
  notes: readonly Note[];
  bodies: ReadonlyMap<string, string>;
}

/**
 * Answers `GET /search` for a query string without the `?`: opens the one note whose exact name is the
 * text, else gives a results page of the first `maxResults` ranked hits. The text is the first `q`, read
 * as `URLSearchParams.get` does, so `+` is a space. The title is not escaped; the page shell escapes it.
 */
export function routeSearch(query: string, options: RouteSearchOptions): SearchAnswer {
  const text = new URLSearchParams(query).get("q") ?? "";
  const trimmed = text.trim();
  const exactNotes = options.notes.filter((note) => isExactName(note, { text: trimmed }));
  const [firstExact, secondExact] = exactNotes;
  if (firstExact !== undefined && secondExact === undefined) {
    return { kind: "open", location: notePath(firstExact) };
  }
  const parsed = parseSearchQuery(text);
  const searchable = options.notes.map((note) => ({
    note,
    body: options.bodies.get(note.path) ?? "",
  }));
  const ranked = rankNotes(searchable, parsed);
  const hits: SearchHit[] = [];
  for (const entry of ranked.slice(0, maxResults)) {
    hits.push(hitOf(entry, { terms: parsed.terms }));
  }
  const title = trimmed === "" ? "Search" : `Search: ${trimmed}`;
  return {
    kind: "page",
    title,
    body: searchPage({ query: text, hits, total: ranked.length }),
  };
}

interface HitOfOptions {
  terms: readonly string[];
}

function hitOf(entry: RankedNote, options: HitOfOptions): SearchHit {
  return {
    name: entry.note.name,
    href: notePath(entry.note),
    path: entry.note.path,
    description: entry.note.description,
    tags: entry.note.tags,
    snippet: noteSnippet(entry.body, { terms: options.terms }),
  };
}
