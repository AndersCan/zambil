import { left, right } from "@zambil/core/either";
import type { SaveNoteText, SaveRefused } from "@zambil/host/host-types";
import type { CliConfig } from "../config.ts";
import type { ConfigurationRepo } from "@zambil/core/configuration-repo";
import { contentHash } from "@zambil/host/content-hash";
import type { Either } from "@zambil/core/either";
import { join } from "node:path";
import type { Note } from "@zambil/core/note";
import { readFileSync } from "node:fs";
import { saveNote } from "@zambil/core/save-note";
import { updateIndex } from "../save/update-index.ts";

/** The new text of a note, and the `contentHash` of the file it was edited from. */
interface SaveNoteTextRequest {
  text: string;
  expectedHash: string;
}

/** How to load the repo as it is now, the CLI's settings (for the index), the clock, and where to report. */
export interface SaveNoteTextOptions {
  reload: () => Either<string, ConfigurationRepo>;
  config: CliConfig;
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

/**
 * The host's save for the browser editor: loads the repo again, then replaces the note only when its file
 * still has the expected hash. A refusal writes nothing. An index failure is reported with `warn` and does
 * not fail the save.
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
    const indexed = await updateIndex(repo, { config: setup.config });
    if (!indexed.ok) {
      setup.warn(
        `${note.path}: warning: zambil cannot add the note to the index for similar notes: ${indexed.error}`,
      );
    }
    return right(undefined);
  };
}
