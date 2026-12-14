import type { Either } from "@zambil/core/either";
import type { NoteSearch } from "@zambil/embed/open-note-search";

/** Opens the note search, which loads the search model. */
export type OpenNoteSearch = () => Promise<Either<string, NoteSearch>>;

/**
 * Wraps `open` so that it runs once while its result is `right`. Calls made while it is pending share its promise.
 * A `left` result or a rejection is not kept, so the next call opens again.
 */
export function noteSearchOnce(open: OpenNoteSearch): OpenNoteSearch {
  let kept: Promise<Either<string, NoteSearch>> | undefined;
  return () => {
    if (kept !== undefined) return kept;
    const attempt = Promise.resolve().then(open);
    kept = attempt;
    attempt.then(
      (result) => {
        if (!result.ok) kept = undefined;
      },
      () => {
        kept = undefined;
      },
    );
    return attempt;
  };
}
