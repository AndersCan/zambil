import { escapeHtml } from "../inline/escape-html.ts";
import type { NoteSummary } from "../server/host-types.ts";

/** The tag and the hook to filter by, as typed; `undefined` or `""` does not filter. */
export interface NoteListPageOptions {
  tag: string | undefined;
  hook: string | undefined;
}

interface NoteHasTagOptions {
  tagFilter: string;
}

/**
 * Body HTML of the note list: a GET form to `/` with `tag` and `hook` fields, then each note that has
 * the tag (or a child tag `tag/…`; case and a leading `#` ignored) and the hook, sorted by name without
 * case, linking to its `href`, with description and tags, all escaped (the typed filters too). None
 * gives `<p>No notes.</p>`.
 */
export function noteListPage(notes: readonly NoteSummary[], options: NoteListPageOptions): string {
  const tagFilter = normalizeTag(options.tag ?? "");
  const hookFilter = options.hook ?? "";
  const matchingNotes: NoteSummary[] = [];
  for (const note of notes) {
    const tagMatches = tagFilter === "" || noteHasTag(note, { tagFilter });
    const hookMatches = hookFilter === "" || note.hooks.includes(hookFilter);
    if (tagMatches && hookMatches) {
      matchingNotes.push(note);
    }
  }
  matchingNotes.sort(compareNamesIgnoringCase);
  let listing = "<p>No notes.</p>";
  if (matchingNotes.length > 0) {
    let listItems = "";
    for (const note of matchingNotes) {
      listItems += renderNoteItem(note);
    }
    listing = `<ul>${listItems}</ul>`;
  }
  return renderFilterForm(options) + listing;
}

function normalizeTag(rawTag: string): string {
  return rawTag.replace(/^#/, "").toLowerCase();
}

function noteHasTag(note: NoteSummary, options: NoteHasTagOptions): boolean {
  for (const tagText of note.tags) {
    const normalizedTag = normalizeTag(tagText);
    if (normalizedTag === options.tagFilter || normalizedTag.startsWith(`${options.tagFilter}/`)) {
      return true;
    }
  }
  return false;
}

function compareNamesIgnoringCase(first: NoteSummary, second: NoteSummary): number {
  return first.name.localeCompare(second.name, "en", { sensitivity: "base" });
}

function renderFilterForm(options: NoteListPageOptions): string {
  const tagValue = escapeHtml(options.tag ?? "");
  const hookValue = escapeHtml(options.hook ?? "");
  return `<form method="get" action="/"><label>Tag <input name="tag" value="${tagValue}"></label> <label>Hook <input name="hook" value="${hookValue}"></label> <button type="submit">Filter</button></form>`;
}

function renderNoteItem(note: NoteSummary): string {
  const descriptionHtml =
    note.description === undefined
      ? ""
      : ` <span class="description">${escapeHtml(note.description)}</span>`;
  let tagsHtml = "";
  if (note.tags.length > 0) {
    const escapedTags: string[] = [];
    for (const tagText of note.tags) {
      escapedTags.push(escapeHtml(tagText));
    }
    const tagLine = escapedTags.join(" ");
    tagsHtml = ` <span class="tags">${tagLine}</span>`;
  }
  return `<li><a href="${escapeHtml(note.href)}">${escapeHtml(note.name)}</a>${descriptionHtml}${tagsHtml}</li>`;
}
