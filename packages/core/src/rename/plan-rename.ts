import type { FileRewrite, RenamePlan } from "./apply-rename.ts";
import { left, right } from "../either.ts";
import { checkRenameName } from "./check-rename-name.ts";
import type { ConfigurationRepo } from "../repo/configuration-repo.ts";
import type { Either } from "../either.ts";
import { nameKey } from "../repo/index-names.ts";
import type { Note } from "../note/note.ts";
import type { NoteFile } from "../note/note-file.ts";
import { parseNote } from "../note/parse-note.ts";
import { rewriteLinks } from "../links/rewrite-links.ts";

/** The loaded repo, the name the note is to get, and how to read a file by its repo-relative path now (`undefined` when it cannot be read). */
export interface PlanRenameOptions {
  repo: ConfigurationRepo;
  newName: string;
  read: (path: string) => string | undefined;
}

interface PlannedFile {
  /** The file the text is read from before the rename. */
  fileBefore: NoteFile;
  /** The file the text is read as after the rename. */
  fileAfter: NoteFile;
  isRenamed: boolean;
  before: string;
  after: string;
}

interface FileNowOptions {
  isRenamed: boolean;
  renamedPath: string;
  newName: string;
}

function fileNow(note: Note): NoteFile {
  const kind = note.kind === "skill" ? "skill" : "note";
  return { path: note.path, name: note.name, kind };
}

function fileAfter(note: Note, options: FileNowOptions): NoteFile {
  if (options.isRenamed) return { path: options.renamedPath, name: options.newName, kind: "note" };
  return fileNow(note);
}

interface ErrorsOfOptions {
  text: string;
  file: NoteFile;
}

function errorMessages(options: ErrorsOfOptions): string[] {
  const messages: string[] = [];
  for (const problem of parseNote(options.text, { file: options.file }).problems) {
    if (problem.severity === "error") messages.push(problem.message);
  }
  return messages;
}

function addedErrors(planned: PlannedFile): string[] {
  const fromName = `"${planned.fileBefore.name}"`;
  const toName = `"${planned.fileAfter.name}"`;
  const existingMessages = errorMessages({ text: planned.before, file: planned.fileBefore });
  const existing = new Set([
    ...existingMessages,
    ...existingMessages.map((message) => message.split(fromName).join(toName)),
  ]);
  const errors = errorMessages({ text: planned.after, file: planned.fileAfter });
  return errors.filter((message) => !existing.has(message));
}

/**
 * Plans a rename of `note` to `newName` and checks it before anything is written. Returns the plan, or the
 * message to show as `left`. Nothing is written here; a caller hands the plan to `applyRename`.
 */
export function planRename(note: Note, options: PlanRenameOptions): Either<string, RenamePlan> {
  const { repo, newName, read } = options;
  const named = checkRenameName(note, { repo, newName });
  if (!named.ok) return left(named.error);
  const renamedPath = named.value;

  const planned: PlannedFile[] = [];
  for (const other of repo.notes) {
    const before = read(other.path);
    if (before === undefined) return left(`zambil cannot read ${other.path}.`);
    const isRenamed = other.path === note.path;
    const fileBefore = fileNow(other);
    const fileAfterRename = fileAfter(other, { isRenamed, renamedPath, newName });
    const after = rewriteLinks(before, {
      from: note.name,
      to: newName,
      markdown: { notePath: other.path, repo },
    });
    planned.push({ fileBefore, fileAfter: fileAfterRename, isRenamed, before, after });
  }

  for (const entry of planned) {
    const added = addedErrors(entry);
    if (added.length > 0) {
      const joined = added.join("; ");
      return left(`The rename would make ${entry.fileAfter.path} invalid: ${joined}.`);
    }
  }

  for (const entry of planned) {
    const whenExpired = parseNote(entry.after, { file: entry.fileAfter }).note.whenExpired;
    if (whenExpired !== undefined && nameKey(whenExpired) === nameKey(note.name)) {
      const path = entry.fileAfter.path;
      return left(
        `${path} names "${note.name}" in when-expired without [[ ]]. Write it as "[[${note.name}]]" first.`,
      );
    }
  }

  const rewrites: FileRewrite[] = [];
  let text = "";
  for (const entry of planned) {
    if (entry.isRenamed) {
      text = entry.after;
    } else if (entry.after !== entry.before) {
      rewrites.push({ path: entry.fileAfter.path, before: entry.before, after: entry.after });
    }
  }
  return right({ from: note.path, to: renamedPath, text, rewrites });
}
