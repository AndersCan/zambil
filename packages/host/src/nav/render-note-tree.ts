import type { NoteFolder, PlacedNote } from "./note-tree.ts";
import { escapeHtml } from "../inline/escape-html.ts";

/**
 * What is on screen: `currentHref` is the shown note's `href` (`undefined` on other pages), and
 * `currentFolder` the shown folder's `path` (`undefined` on other pages, `""` for the root).
 */
export interface RenderNoteTreeOptions {
  currentHref: string | undefined;
  currentFolder: string | undefined;
}

/**
 * The sidebar tree as one line of HTML, with the notes' and folders' `aria-current` and `open` states
 * taken from `options`. A root with nothing in it gives a "No notes." paragraph instead of a list.
 * NAME and HREF are escaped here, so callers pass them raw.
 */
export function renderNoteTree(tree: NoteFolder, options: RenderNoteTreeOptions): string {
  const body =
    tree.folders.length === 0 && tree.notes.length === 0
      ? "<p>No notes.</p>"
      : renderList(tree, options);
  return `<nav class="tree" aria-label="Notes">${body}</nav>`;
}

function renderList(folder: NoteFolder, options: RenderNoteTreeOptions): string {
  let rows = "";
  for (const child of folder.folders) {
    rows += renderFolder(child, options);
  }
  for (const note of folder.notes) {
    rows += renderNote(note, options);
  }
  return `<ul>${rows}</ul>`;
}

function renderFolder(folder: NoteFolder, options: RenderNoteTreeOptions): string {
  const open =
    holdsCurrentNote(folder, { currentHref: options.currentHref }) ||
    isOpenFor(folder.path, options);
  const openAttribute = open ? " open" : "";
  const list = renderList(folder, options);
  return (
    `<li class="folder"><details${openAttribute}>` +
    `<summary>${escapeHtml(folder.name)}</summary>${list}` +
    `</details></li>`
  );
}

function renderNote(note: PlacedNote, options: RenderNoteTreeOptions): string {
  const current = note.href === options.currentHref ? ' aria-current="page"' : "";
  return `<li class="file"><a href="${escapeHtml(note.href)}"${current}>${escapeHtml(note.name)}</a></li>`;
}

interface HoldsCurrentNoteOptions {
  currentHref: string | undefined;
}

function holdsCurrentNote(folder: NoteFolder, options: HoldsCurrentNoteOptions): boolean {
  for (const note of folder.notes) {
    if (note.href === options.currentHref) {
      return true;
    }
  }
  for (const child of folder.folders) {
    if (holdsCurrentNote(child, options)) {
      return true;
    }
  }
  return false;
}

function isOpenFor(folderPath: string, options: RenderNoteTreeOptions): boolean {
  const { currentFolder } = options;
  if (currentFolder === undefined) {
    return false;
  }
  return currentFolder === folderPath || currentFolder.startsWith(`${folderPath}/`);
}
