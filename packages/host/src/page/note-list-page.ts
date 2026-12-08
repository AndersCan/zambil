import { escapeHtml } from "../inline/escape-html.ts";
import { noteItems } from "../nav/folder-page.ts";
import type { NoteSummary } from "../server/host-types.ts";

/** The tag and the hook to filter by, as typed; `undefined` or `""` does not filter. */
export interface NoteListPageOptions {
  tag: string | undefined;
  hook: string | undefined;
}

interface NoteFilters {
  tag: string | undefined;
  hook: string | undefined;
}

/** Body HTML of the filter form, then the notes matching the filters sorted by name, or `No notes.`. */
export function noteListPage(notes: readonly NoteSummary[], options: NoteListPageOptions): string {
  const filters = filtersOf(options);
  const matching: NoteSummary[] = [];
  for (const note of notes) {
    if (isMatch(note, filters)) {
      matching.push(note);
    }
  }
  const form = filterForm(options);
  if (matching.length === 0) {
    return form + "<p>No notes.</p>";
  }
  return form + noteItems(sortByName(matching));
}

/** The filter form on every list and folder page; the typed values are escaped and shown as typed. */
export function filterForm(options: NoteListPageOptions): string {
  const tagValue = escapeHtml(options.tag ?? "");
  const hookValue = escapeHtml(options.hook ?? "");
  return `<form class="filter" method="get" action="/"><label>Tag <input name="tag" value="${tagValue}"></label> <label>Hook <input name="hook" value="${hookValue}"></label> <button type="submit">Filter</button></form>`;
}

function filtersOf(options: NoteListPageOptions): NoteFilters {
  return { tag: tagFilterOf(options.tag), hook: hookFilterOf(options.hook) };
}

function tagFilterOf(tag: string | undefined): string | undefined {
  if (tag === undefined) {
    return undefined;
  }
  const normalized = normalizeTag(tag);
  return normalized === "" ? undefined : normalized;
}

function hookFilterOf(hook: string | undefined): string | undefined {
  return hook === undefined || hook === "" ? undefined : hook;
}

function normalizeTag(tag: string): string {
  const lower = tag.toLowerCase();
  return lower.startsWith("#") ? lower.slice(1) : lower;
}

interface TagMatchesOptions {
  tagFilter: string;
}

function tagMatches(noteTag: string, options: TagMatchesOptions): boolean {
  return noteTag === options.tagFilter || noteTag.startsWith(`${options.tagFilter}/`);
}

interface HasTagOptions {
  tagFilter: string;
}

function hasTag(note: NoteSummary, options: HasTagOptions): boolean {
  return note.tags.some((tag) => tagMatches(normalizeTag(tag), { tagFilter: options.tagFilter }));
}

function isMatch(note: NoteSummary, filters: NoteFilters): boolean {
  const tagOk = filters.tag === undefined || hasTag(note, { tagFilter: filters.tag });
  const hookOk = filters.hook === undefined || note.hooks.includes(filters.hook);
  return tagOk && hookOk;
}

function sortByName(notes: NoteSummary[]): NoteSummary[] {
  return notes.sort((first, second) =>
    first.name.localeCompare(second.name, "en", { sensitivity: "base" }),
  );
}
