import { left, right } from "@zambil/core/either";
import type { Either } from "@zambil/core/either";

/** What the editor's form posts: the note's new text, the hash of the file it was loaded from, and the run's token. */
export interface SaveForm {
  text: string;
  hash: string;
  token: string;
}

/** Reads the save form's three fields; a caller gets `missing <name>` for the first absent one, and CRLF in `text` as LF. */
export function parseSaveForm(body: string): Either<string, SaveForm> {
  const fields = new URLSearchParams(body);
  const text = fields.get("text");
  if (text === null) return left("missing text");
  const hash = fields.get("hash");
  if (hash === null) return left("missing hash");
  const token = fields.get("token");
  if (token === null) return left("missing token");
  return right({ text: text.replaceAll("\r\n", "\n"), hash, token });
}
