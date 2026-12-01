import type { Note } from "./note.ts";

/** The description and each trigger of a note: the texts that say what it is about. */
export function topicTextsOf(note: Note): string[] {
  return note.description === undefined ? note.triggers : [note.description, ...note.triggers];
}

/** The name and each alias of a note as words, so that `for-loops` reads "for loops". */
export function nameTextsOf(note: Note): string[] {
  return [note.name, ...note.aliases].map((name) => name.replaceAll(/[-_]/g, " "));
}

/**
 * The texts that similarity search embeds for a note: its topic texts, then its name texts. A note
 * with no topic text has none, because a name alone does not say what a note offers. All are embedded
 * as documents, so a change of that role must also change the key of the index.
 */
export function searchTextsOf(note: Note): string[] {
  const topic = topicTextsOf(note);
  return topic.length === 0 ? [] : [...topic, ...nameTextsOf(note)];
}
