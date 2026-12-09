import { left, right, wrap } from "@zambil/core/either";
import type { ConfigurationRepo } from "@zambil/core/configuration-repo";
import type { Either } from "@zambil/core/either";
import type { NewNoteRequest } from "@zambil/host/host-types";
import { saveNote } from "@zambil/core/save-note";
import type { SaveRequest } from "@zambil/core/save-note";
import { splitFrontmatter } from "@zambil/core/split-frontmatter";

/** How to load the repo, index it after a write, read the clock, and where to report. */
export interface CreateNoteTextOptions {
  reload: () => Either<string, ConfigurationRepo>;
  index: (repo: ConfigurationRepo) => Promise<Either<string, unknown>>;
  now: () => Date;
  warn: (message: string) => void;
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** The created note's path, and why the index could not take it. */
interface WarnIndexFailureOptions {
  path: string;
  reason: string;
}

function warnIndexFailure(
  warn: CreateNoteTextOptions["warn"],
  options: WarnIndexFailureOptions,
): void {
  warn(
    `${options.path}: warning: zambil cannot add the note to the index for similar notes: ${options.reason}`,
  );
}

/** The new note's text: the trimmed description as frontmatter, then the body. */
interface WithDescriptionOptions {
  body: string;
}

function withDescription(description: string, options: WithDescriptionOptions): string {
  return `---\ndescription: ${JSON.stringify(description)}\n---\n${options.body}`;
}

/**
 * Creates a new note from the new-note form and indexes the repo, as `saveNoteText` does. Gives the new
 * note's repo-relative path, or why nothing was written. A failed reload or index after the write is
 * reported with `warn` and still gives the path.
 */
export async function createNoteText(
  request: NewNoteRequest,
  options: CreateNoteTextOptions,
): Promise<Either<string, string>> {
  const loaded = options.reload();
  if (!loaded.ok) return left(loaded.error);
  const description = request.description.trim();
  const bodyHasFrontmatter = splitFrontmatter(request.body).frontmatter !== undefined;
  if (description !== "" && bodyHasFrontmatter) {
    return left("Give the description in the form or in the frontmatter of the text, not both.");
  }
  const text =
    description === "" ? request.body : withDescription(description, { body: request.body });
  const create: Extract<SaveRequest, { mode: "create" }> = {
    mode: "create",
    name: request.name,
    text,
    expiry: { kind: "none" },
  };
  if (request.folder !== "") create.folder = request.folder;
  const saved = saveNote(create, { repo: loaded.value, now: options.now() });
  if (!saved.ok) return left(saved.error.message);
  const path = saved.value.note.path;
  const reloaded = options.reload();
  if (!reloaded.ok) {
    warnIndexFailure(options.warn, { path, reason: reloaded.error });
    return right(path);
  }
  const indexed = await wrap(options.index(reloaded.value));
  if (!indexed.ok) {
    warnIndexFailure(options.warn, { path, reason: describeError(indexed.error) });
  } else if (!indexed.value.ok) {
    warnIndexFailure(options.warn, { path, reason: indexed.value.error });
  }
  return right(path);
}
