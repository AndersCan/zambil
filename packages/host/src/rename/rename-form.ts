import { left, right } from "@zambil/core/either";
import type { Either } from "@zambil/core/either";
import { escapeHtml } from "../inline/escape-html.ts";

/** The note to rename: its name and path now, and the `contentHash` of its file. */
export interface RenameTarget {
  name: string;
  path: string;
  hash: string;
}

/** Where the form posts, where Cancel goes, the run's token, the name in the field, and an error message to show above the form. */
export interface RenamePageOptions {
  action: string;
  noteHref: string;
  token: string;
  newName: string;
  message: string | undefined;
}

/** Body HTML of the rename form, with every value escaped; the error paragraph appears only when `message` is defined, even if empty. */
export function renamePage(note: RenameTarget, options: RenamePageOptions): string {
  const parts: string[] = [];
  if (options.message !== undefined) {
    parts.push(`<p class="error" role="alert">${escapeHtml(options.message)}</p>`);
  }
  const name = escapeHtml(note.name);
  const path = escapeHtml(note.path);
  parts.push(
    `<form class="rename" method="post" action="${escapeHtml(options.action)}">` +
      `<input type="hidden" name="hash" value="${escapeHtml(note.hash)}">` +
      `<input type="hidden" name="token" value="${escapeHtml(options.token)}">` +
      `<p>Rename <strong>${name}</strong> (<code>${path}</code>). Each link and embed to it by this name is changed too.</p>` +
      `<p><label>New name <input name="name" value="${escapeHtml(options.newName)}" required></label></p>` +
      `<p class="editor-actions"><button type="submit">Rename</button> ` +
      `<a href="${escapeHtml(options.noteHref)}">Cancel</a></p></form>`,
  );
  return parts.join("\n");
}

/** What the rename form posts: the new name, the hash of the file it was loaded from, and the run's token. */
export interface RenameForm {
  name: string;
  hash: string;
  token: string;
}

/** Reads a posted rename form; the first absent field in the order name, hash, token gives `missing <field>`. Values are kept as posted. */
export function parseRenameForm(body: string): Either<string, RenameForm> {
  const fields = new URLSearchParams(body);
  const name = fields.get("name");
  if (name === null) return left("missing name");
  const hash = fields.get("hash");
  if (hash === null) return left("missing hash");
  const token = fields.get("token");
  if (token === null) return left("missing token");
  return right({ name, hash, token });
}
