import { left, right, wrap } from "@zambil/core/either";
import type { SaveNoteText, SaveRefused } from "@zambil/host/host-types";
import type { ConfigurationRepo } from "@zambil/core/configuration-repo";
import { contentHash } from "@zambil/host/content-hash";
import type { Either } from "@zambil/core/either";
import { join } from "node:path";
import type { Note } from "@zambil/core/note";
import { readFileSync } from "node:fs";
import { saveNote } from "@zambil/core/save-note";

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
}

/** Reads a file at an absolute path; `undefined` when it cannot be read. */
type ReadFile = (absolutePath: string) => string | undefined;

function readNoteFile(absolutePath: string): string | undefined {
  try {
    return readFileSync(absolutePath, "utf8");
  } catch {
    return undefined;
  }
}

interface ReplaceOptions {
  repo: ConfigurationRepo;
  note: Note;
  text: string;
  expectedHash: string;
  now: Date;
  readFile: ReadFile;
}

/** Writes the text when the file still has `expectedHash`; a missing file counts as changed. */
function replaceIfCurrent(options: ReplaceOptions): Either<SaveRefused, void> {
  const { repo, note } = options;
  const reloadedNote = repo.notes.find((candidate) => candidate.name === note.name);
  if (reloadedNote === undefined || reloadedNote.path !== note.path) {
    return left({ kind: "stale" });
  }
  const current = options.readFile(join(repo.root, note.path));
  if (current === undefined || contentHash(current) !== options.expectedHash) {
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
      readFile: readNoteFile,
    });
    if (!replaced.ok) return replaced;
    const reloaded = setup.reload();
    if (!reloaded.ok) {
      warnIndexFailure(setup, { note, reason: reloaded.error });
      return right(undefined);
    }
    const indexed = await wrap(setup.index(reloaded.value));
    if (!indexed.ok) {
      const reason = indexed.error instanceof Error ? indexed.error.message : String(indexed.error);
      warnIndexFailure(setup, { note, reason });
    } else if (!indexed.value.ok) {
      warnIndexFailure(setup, { note, reason: indexed.value.error });
    }
    return right(undefined);
  };
}
