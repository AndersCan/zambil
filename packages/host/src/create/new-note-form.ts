import { left, right } from "@zambil/core/either";
import type { Either } from "@zambil/core/either";
import { escapeHtml } from "../inline/escape-html.ts";

/** What the new-note form holds: the name, the description and the text, as typed. */
export interface NewNoteFields {
  name: string;
  description: string;
  body: string;
}

/** Where the form posts, where Cancel goes, the run's token, and an error message to show above the form. */
export interface NewNotePageOptions {
  action: string;
  cancelHref: string;
  token: string;
  message: string | undefined;
}

/**
 * Body HTML of the new-note form (the page's title names the folder): an error paragraph when `message` is
 * set, then the form, joined with `\n`. Every value is escaped, and the newline after the textarea's opening tag
 * keeps a first blank line of the text, which browsers drop.
 */
export function newNotePage(fields: NewNoteFields, options: NewNotePageOptions): string {
  const parts: string[] = [];
  if (options.message !== undefined) {
    parts.push(`<p class="error" role="alert">${escapeHtml(options.message)}</p>`);
  }
  parts.push(
    `<form class="editor new-note" method="post" action="${escapeHtml(options.action)}">` +
      `<input type="hidden" name="token" value="${escapeHtml(options.token)}">` +
      `<p><label>Name <input name="name" value="${escapeHtml(fields.name)}" required></label></p>` +
      `<p><label>Description <input name="description" value="${escapeHtml(fields.description)}"></label></p>` +
      `<textarea name="body" aria-label="Text of the new note" spellcheck="false">\n${escapeHtml(fields.body)}</textarea>` +
      `<p class="editor-actions"><button type="submit">Create</button> ` +
      `<a href="${escapeHtml(options.cancelHref)}">Cancel</a></p></form>`,
  );
  return parts.join("\n");
}

/** What the new-note form posts: its fields and the run's token. */
export interface NewNoteForm extends NewNoteFields {
  token: string;
}

/**
 * Reads a posted new-note form. A missing field gives `missing <field>` for the first absent one in the
 * order name, description, body, token; CRLF in the body becomes LF, other values are kept as posted.
 */
export function parseNewNoteForm(body: string): Either<string, NewNoteForm> {
  const fields = new URLSearchParams(body);
  const name = fields.get("name");
  if (name === null) return left("missing name");
  const description = fields.get("description");
  if (description === null) return left("missing description");
  const text = fields.get("body");
  if (text === null) return left("missing body");
  const token = fields.get("token");
  if (token === null) return left("missing token");
  return right({ name, description, body: text.replaceAll("\r\n", "\n"), token });
}
