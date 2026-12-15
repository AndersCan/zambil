import type { Note, PlainNote } from "../note/note.ts";

/** Whether a note holds values: a plain note with `values: true`. */
export function isValuesNote(note: Note): note is PlainNote & { values: true } {
  return note.kind === "note" && note.values === true;
}
