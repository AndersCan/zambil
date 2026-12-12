import {
  readShownNotes,
  removeOldSessionFiles,
  removeShownNotes,
  sessionFilePath,
  sessionFolder,
  writeShownNotes,
} from "./session-file.ts";
import type { Either } from "@zambil/core/either";
import type { HookRequest } from "@zambil/core/harness";
import { right } from "@zambil/core/either";
import type { ShownNotes } from "./shown-notes.ts";
import type { SessionFileDisk } from "./session-file.ts";
import type { UserEnvironment } from "@zambil/core/locate-repo";
/** Where the cache folder is, and the clock that decides which session files are old. */
export interface SessionNotesOptions {
  environment: UserEnvironment;
  now: Date;
  /** The disk of the session files. The real disk when none is given. */
  disk?: SessionFileDisk;
}

/**
 * `session-start` starts a context window, or fills it again after `clear`, `compact` or a resume, and
 * `subagent-start` starts the context of a subagent. Each starts with no note.
 */
function startsContext(request: HookRequest): boolean {
  const { hook } = request.input;
  return hook === "session-start" || hook === "subagent-start";
}

/** A `subagent-start` without `agent_id` cannot name the context of its subagent, so it gets no file. */
function pathOf(request: HookRequest, options: SessionNotesOptions): string | undefined {
  const { session } = request;
  if (session === undefined) return undefined;
  const isUnnamedSubagent =
    request.input.hook === "subagent-start" && session.agentId === undefined;
  if (isUnnamedSubagent) return undefined;
  return sessionFilePath(session, options);
}

/**
 * The notes that the context window of the hook already holds. A hook without a session has none. At
 * the start of a context, it removes the file of that context first, and `session-start` also removes
 * the files of old sessions, so that the reset holds even when the hook stops after this.
 */
export async function readSessionNotes(
  request: HookRequest,
  options: SessionNotesOptions,
): Promise<Either<string, ShownNotes>> {
  const path = pathOf(request, options);
  if (path === undefined) return right({});
  if (!startsContext(request)) return right(await readShownNotes(path, options));
  if (request.input.hook === "session-start") {
    await removeOldSessionFiles(sessionFolder(options.environment), options);
  }
  const removed = await removeShownNotes(path, options);
  return removed.ok ? right({}) : removed;
}

/** The notes that the context held before the hook, and the notes that the hook added. */
export interface KeepSessionNotesOptions extends SessionNotesOptions {
  before: ShownNotes;
  added: ShownNotes;
}

/** Writes the notes of the context window after a hook. A hook that adds nothing writes nothing. */
export function keepSessionNotes(
  request: HookRequest,
  options: KeepSessionNotesOptions,
): Promise<Either<string, undefined>> {
  const path = pathOf(request, options);
  const hasAdded = Object.keys(options.added).length > 0;
  if (path === undefined || !hasAdded) return Promise.resolve(right(undefined));
  const shown = { ...options.before, ...options.added };
  return writeShownNotes(
    path,
    options.disk === undefined ? { shown } : { shown, disk: options.disk },
  );
}
