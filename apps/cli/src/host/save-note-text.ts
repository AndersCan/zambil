import { left, right, wrap } from "@zambil/core/either";
import type { SaveNoteText, SaveRefused } from "@zambil/host/host-types";
import type { ConfigurationRepo } from "@zambil/core/configuration-repo";
import { contentHash } from "@zambil/host/content-hash";
import type { Either } from "@zambil/core/either";
import { join } from "node:path";
import { filesOf } from "@zambil/core/load-repo";
import type { Note } from "@zambil/core/note";
import { saveNote } from "@zambil/core/save-note";
import { describeError } from "@zambil/core/describe-error";

/** The new text of a note, and the `contentHash` of the file it was edited from. */
interface SaveNoteTextRequest {
  text: string;
  expectedHash: string;
}

/** How to load the repo, index it after a save, read the clock, and where to report. */
export interface SaveNoteTextOptions {
  reload: () => Either<string, ConfigurationRepo>;
  index: (repo: ConfigurationRepo) => Promise<Either<string, unknown>>;
  now: () => Date;
  warn: (message: string) => void;
  /** Reads a file at an absolute path. Defaults to the files the loaded repo was read from. */
  readText?: ReadText;
}

/** Reads a file at an absolute path, as the repo's files do. */
type ReadText = (absolutePath: string) => Either<unknown, string>;

interface ReplaceOptions {
  repo: ConfigurationRepo;
  note: Note;
  text: string;
  expectedHash: string;
  now: Date;
  readText: ReadText;
}

/** Writes the text when the file still has `expectedHash`; a missing file counts as changed. */
function replaceIfCurrent(options: ReplaceOptions): Either<SaveRefused, void> {
  const { repo, note } = options;
  const reloadedNote = repo.notes.find((candidate) => candidate.name === note.name);
  if (reloadedNote === undefined || reloadedNote.path !== note.path) {
    return left({ kind: "stale" });
  }
  const current = options.readText(join(repo.root, note.path));
  if (!current.ok || contentHash(current.value) !== options.expectedHash) {
    return left({ kind: "stale" });
  }
  const saved = saveNote(
    { mode: "replace", name: note.name, text: options.text },
    { repo, now: options.now },
  );
  if (!saved.ok) return left({ kind: "refused", message: saved.error.message });
  return right(undefined);
}

/** Where an index or reload failure is reported: the note whose file was written, and why it failed. */
interface WarnIndexFailureOptions {
  note: Note;
  reason: string;
}

/** Reports an index or reload failure after the file was written. */
function warnIndexFailure(setup: SaveNoteTextOptions, options: WarnIndexFailureOptions): void {
  setup.warn(
    `${options.note.path}: warning: zambil cannot add the note to the index for similar notes: ${options.reason}`,
  );
}

/**
 * The host's save for the browser editor. Replaces the note when its file still has the expected hash, then
 * indexes the repo as saved. A refusal writes nothing. A reload or index failure after the write is
 * reported with `warn` and does not fail the save.
 */
export function saveNoteText(setup: SaveNoteTextOptions): SaveNoteText {
  return async (note: Note, options: SaveNoteTextRequest) => {
    const loaded = setup.reload();
    if (!loaded.ok) return left({ kind: "refused", message: loaded.error });
    const repo = loaded.value;
    const replaced = replaceIfCurrent({
      repo,
      note,
      text: options.text,
      expectedHash: options.expectedHash,
      now: setup.now(),
      readText: setup.readText ?? ((path) => filesOf(repo).io.readText(path)),
    });
    if (!replaced.ok) return replaced;
    const reloaded = setup.reload();
    if (!reloaded.ok) {
      warnIndexFailure(setup, { note, reason: reloaded.error });
      return right(undefined);
    }
    const indexed = await wrap(setup.index(reloaded.value));
    if (!indexed.ok) {
      const reason = describeError(indexed.error);
      warnIndexFailure(setup, { note, reason });
    } else if (!indexed.value.ok) {
      warnIndexFailure(setup, { note, reason: indexed.value.error });
    }
    return right(undefined);
  };
}
