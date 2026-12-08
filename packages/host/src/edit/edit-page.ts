import { escapeHtml } from "../inline/escape-html.ts";

/** The note in the editor: its name and path, the text in the textarea, and the hash the save is checked against. */
export interface EditableNote {
  name: string;
  path: string;
  text: string;
  hash: string;
}

/**
 * Where the form posts, where the conflict's discard link goes (the note's edit page) and where Cancel
 * goes, the run's token, and what to show above the form: an error message, and a diff's HTML (already
 * rendered, put in as is).
 */
export interface EditPageOptions {
  saveHref: string;
  editHref: string;
  noteHref: string;
  token: string;
  message: string | undefined;
  diff: string | undefined;
}

/**
 * Body HTML of the editor: the optional error paragraph, the optional diff section (inserted as is), then
 * the save form. Every value except the diff is escaped, so a `</textarea>` or quote in the text stays text.
 * The newline after the textarea's opening tag keeps a first blank line of the text, which browsers drop.
 */
export function editPage(note: EditableNote, options: EditPageOptions): string {
  const parts: string[] = [];
  if (options.message !== undefined) {
    parts.push(`<p class="error" role="alert">${escapeHtml(options.message)}</p>`);
  }
  if (options.diff !== undefined) {
    parts.push(
      `<section class="conflict" aria-label="Changes on disk">${options.diff}` +
        `<p><a href="${escapeHtml(options.editHref)}">Discard my text and reload the note</a></p></section>`,
    );
  }
  parts.push(
    `<form class="editor" method="post" action="${escapeHtml(options.saveHref)}">` +
      `<input type="hidden" name="hash" value="${escapeHtml(note.hash)}">` +
      `<input type="hidden" name="token" value="${escapeHtml(options.token)}">` +
      `<textarea name="text" aria-label="Text of ${escapeHtml(note.name)}" spellcheck="false">\n` +
      `${escapeHtml(note.text)}</textarea>` +
      `<p class="editor-actions"><button type="submit">Save</button> ` +
      `<a href="${escapeHtml(options.noteHref)}">Cancel</a></p></form>`,
  );
  return parts.join("\n");
}
