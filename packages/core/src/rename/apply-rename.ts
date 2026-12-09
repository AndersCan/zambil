import { left, right } from "../either.ts";
import type { Either } from "../either.ts";

/** A file's repo-relative path and its whole text. */
export interface FileText {
  path: string;
  text: string;
}

/** The writes a rename makes, by repo-relative path. Each call gives the reason as `left` when it fails. */
export interface RenameFiles {
  /** Writes a new file, with its missing folders; fails when a file is already at the path. */
  create: (file: FileText) => Either<string, void>;
  /** Writes the whole text of a file that is there. */
  replace: (file: FileText) => Either<string, void>;
  /** Deletes a file. */
  remove: (path: string) => Either<string, void>;
}

/** One note file whose links change: its repo-relative path, its text now, and its text after the rename. */
export interface FileRewrite {
  path: string;
  before: string;
  after: string;
}

/**
 * A checked rename: the note's path now (`from`) and after (`to`), the renamed note's whole new text, and the
 * other files whose links change, in the order to write them.
 */
export interface RenamePlan {
  from: string;
  to: string;
  text: string;
  rewrites: FileRewrite[];
}

/** Where the writes go. */
export interface ApplyRenameOptions {
  files: RenameFiles;
}

/**
 * Carries out a plan all or nothing: creates the new note, rewrites the linking notes in plan order, then removes
 * the old note. A failed step is undone in reverse; the left message says whether every undo succeeded, and
 * names the files that could not be put back when one did not.
 */
export function applyRename(plan: RenamePlan, options: ApplyRenameOptions): Either<string, void> {
  const { files } = options;
  const created = files.create({ path: plan.to, text: plan.text });
  if (!created.ok) {
    return stopped(`zambil cannot write ${plan.to}: ${created.error}`, { undoFailures: [] });
  }

  const written: FileRewrite[] = [];
  for (const rewrite of plan.rewrites) {
    const replaced = files.replace({ path: rewrite.path, text: rewrite.after });
    if (!replaced.ok) {
      const undoFailures = rollBack({ files, newPath: plan.to, written, failed: rewrite });
      return stopped(`zambil cannot write ${rewrite.path}: ${replaced.error}`, { undoFailures });
    }
    written.push(rewrite);
  }

  const removed = files.remove(plan.from);
  if (!removed.ok) {
    const undoFailures = rollBack({ files, newPath: plan.to, written });
    return stopped(`zambil cannot remove ${plan.from}: ${removed.error}`, { undoFailures });
  }
  return right(undefined);
}

interface RollBackOptions {
  files: RenameFiles;
  newPath: string;
  written: readonly FileRewrite[];
  failed?: FileRewrite;
}

/** Restores the failed rewrite first, then the written ones latest first, then deletes the new note; returns the undo calls that failed. */
function rollBack(options: RollBackOptions): string[] {
  const { files, newPath, written, failed } = options;
  const restore: FileRewrite[] = [];
  if (failed !== undefined) restore.push(failed);
  restore.push(...[...written].reverse());

  const undoFailures: string[] = [];
  for (const rewrite of restore) {
    const restored = files.replace({ path: rewrite.path, text: rewrite.before });
    if (!restored.ok) undoFailures.push(`${rewrite.path} (${restored.error})`);
  }
  const removed = files.remove(newPath);
  if (!removed.ok) undoFailures.push(`${newPath} (${removed.error})`);
  return undoFailures;
}

interface StoppedOptions {
  undoFailures: readonly string[];
}

function stopped(failure: string, options: StoppedOptions): Either<string, void> {
  const { undoFailures } = options;
  if (undoFailures.length === 0) return left(`${failure}. Nothing was changed.`);
  const names = undoFailures.join(", ");
  return left(`${failure}. These files could not be put back: ${names}.`);
}
