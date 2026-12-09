import { countNotes } from "./note-tree.ts";
import { escapeHtml } from "../inline/escape-html.ts";
import type { NoteFolder } from "./note-tree.ts";
import type { NoteSummary } from "../server/host-types.ts";

/**
 * `folderHref` gives the href of a folder's page from its path (`""` is the root); `newNoteHref` is where
 * the folder's new-note form is.
 */
export interface FolderPageOptions {
  folderHref: (path: string) => string;
  newNoteHref?: string | undefined;
}

/**
 * Body HTML of a folder page: the breadcrumb, then `<p class="note-actions"><a href="NEWNOTEHREF">New note</a></p>`
 * when `newNoteHref` is set, then subfolder cards and notes, joined with `\n`. Empty folders show `No notes.`.
 */
export function folderPage(folder: NoteFolder, options: FolderPageOptions): string {
  const parts: string[] = [breadcrumb(folder, options)];
  if (options.newNoteHref !== undefined) {
    const href = escapeHtml(options.newNoteHref);
    parts.push(`<p class="note-actions"><a href="${href}">New note</a></p>`);
  }
  if (folder.folders.length === 0 && folder.notes.length === 0) {
    parts.push("<p>No notes.</p>");
    return parts.join("\n");
  }
  if (folder.folders.length > 0) {
    parts.push(cards(folder.folders, options));
  }
  if (folder.notes.length > 0) {
    parts.push(noteItems(folder.notes));
  }
  return parts.join("\n");
}

/** The notes as one `<ul class="notes">` list in the given order; every value is escaped. */
export function noteItems(notes: readonly NoteSummary[]): string {
  const noteRows: string[] = [];
  for (const note of notes) {
    noteRows.push(noteRow(note));
  }
  const rows = noteRows.join("");
  return `<ul class="notes">${rows}</ul>`;
}

interface BreadcrumbOptions {
  folderHref: (path: string) => string;
}

function breadcrumb(folder: NoteFolder, options: BreadcrumbOptions): string {
  const segments = folder.path === "" ? [] : folder.path.split("/");
  const crumbItems: string[] = [];
  if (segments.length === 0) {
    crumbItems.push(`<span aria-current="page">Notes</span>`);
  } else {
    const rootHref = escapeHtml(options.folderHref(""));
    crumbItems.push(`<a href="${rootHref}">Notes</a>`);
    const lastIndex = segments.length - 1;
    let path = "";
    for (const [index, segment] of segments.entries()) {
      path = index === 0 ? segment : `${path}/${segment}`;
      const text = escapeHtml(segment);
      if (index === lastIndex) {
        crumbItems.push(`<span aria-current="page">${text}</span>`);
      } else {
        const href = escapeHtml(options.folderHref(path));
        crumbItems.push(`<a href="${href}">${text}</a>`);
      }
    }
  }
  const separated = crumbItems.join(" / ");
  return `<nav class="crumbs" aria-label="Folder">${separated}</nav>`;
}

interface CardsOptions {
  folderHref: (path: string) => string;
}

function cards(folders: readonly NoteFolder[], options: CardsOptions): string {
  const cardItems: string[] = [];
  for (const child of folders) {
    const count = countNotes(child);
    const label = count === 1 ? "1 note" : `${count} notes`;
    const href = escapeHtml(options.folderHref(child.path));
    const name = escapeHtml(child.name);
    cardItems.push(
      `<li><a class="card" href="${href}"><span class="card-name">${name}</span><span class="card-count">${label}</span></a></li>`,
    );
  }
  const cardHtml = cardItems.join("");
  return `<ul class="cards">${cardHtml}</ul>`;
}

function noteRow(note: NoteSummary): string {
  const href = escapeHtml(note.href);
  const name = escapeHtml(note.name);
  const description = descriptionHtml(note.description);
  const tags = tagsHtml(note.tags);
  return `<li><a href="${href}">${name}</a>${description}${tags}</li>`;
}

function descriptionHtml(description: string | undefined): string {
  if (description === undefined) {
    return "";
  }
  const text = escapeHtml(description);
  return `<p class="description">${text}</p>`;
}

function tagsHtml(tags: readonly string[]): string {
  if (tags.length === 0) {
    return "";
  }
  const tagSpans: string[] = [];
  for (const tag of tags) {
    tagSpans.push(`<span class="tag">${escapeHtml(tag)}</span>`);
  }
  const spans = tagSpans.join(" ");
  return `<p class="tags">${spans}</p>`;
}
