import { createHash } from "node:crypto";

/**
 * The notes that one context window already holds: the key of each note, and the version of the
 * note that it got. A note with the same key and version is not added again. An offered note has the
 * key of `offerKey`, because its content is not in the context.
 */
export type ShownNotes = Record<string, string>;

/** A short hash of a note as rendered, so that a changed note counts as new. */
export function noteVersion(renderedText: string): string {
  return createHash("sha256").update(renderedText).digest("hex").slice(0, 16);
}

/** The key under which a context window keeps the offer of a note. A name cannot hold a line break. */
export function offerKey(key: string): string {
  return `offer\n${key}`;
}
