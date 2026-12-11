import type { ConfigurationRepo } from "@zambil/core/configuration-repo";
import type { Either } from "@zambil/core/either";
import type { HookName } from "@zambil/core/harness";
import type { Note } from "@zambil/core/note";
import type { NoteProblem } from "@zambil/core/note-problem";
import type { NoteSize } from "@zambil/core/note-size";
import type { RenderStatus } from "@zambil/core/render-note";
import type { UsageEntry } from "@zambil/core/usage-entry";

/** A note as the list page shows it. `href` is the note's page. */
export interface NoteSummary {
  name: string;
  href: string;
  description: string | undefined;
  tags: string[];
  hooks: string[];
}

/**
 * What the note page shows. `html` is the rendered body with widgets in place; `agentText` and
 * `agentStatus` are what `zambil load <name>` gives; `expiry` is `never`, an ISO time or
 * `unreadable: <text>`.
 */
export interface NoteView {
  name: string;
  path: string;
  html: string;
  agentText: string;
  agentStatus: RenderStatus;
  hooks: string[];
  triggers: string[];
  expiry: string;
  problems: NoteProblem[];
}

/** One HTTP request: its method, its path with the query, its Host header, and its Sec-Fetch-Site header. */
export interface HostRequest {
  method: string;
  url: string;
  host: string | undefined;
  fetchSite?: string | undefined;
}

/** The answer to a request. A redirect sets `location`. */
export interface HostResponse {
  status: number;
  contentType: string;
  body: string;
  location?: string;
}

/** Reads a file by its path relative to the repo root, at request time; `undefined` when it is gone. */
export type ReadNoteFile = (path: string) => string | undefined;

/** Why a save wrote nothing: the file changed since `expectedHash`, or the text was refused with a message. */
export type SaveRefused = { kind: "stale" } | { kind: "refused"; message: string };

/** The whole new text of a note, and the `contentHash` of the file it was edited from. */
export interface SaveNoteOptions {
  text: string;
  expectedHash: string;
}

/**
 * Saves a note's whole new text on purpose, as `zambil save` would (checked, written, then indexed). It
 * reads the file first and gives `stale` when its hash is not `expectedHash`. Nothing is written on a
 * refusal.
 */
export type SaveNoteText = (
  note: Note,
  options: SaveNoteOptions,
) => Promise<Either<SaveRefused, void>>;

/**
 * The new-note form: the folder relative to the repo root (`""` is the root), the name, the description (`""`
 * for none), the text, and the hooks ticked on the form.
 */
export interface NewNoteRequest {
  folder: string;
  name: string;
  description: string;
  body: string;
  hooks: HookName[];
}

/** A created note: its repo-relative path. */
export interface CreatedNote {
  path: string;
}

/**
 * Creates a note on purpose, as `zambil save` would (checked, written, then indexed). Gives the new note's
 * repo-relative path, or the message that says why nothing was written.
 */
export type CreateNoteText = (request: NewNoteRequest) => Promise<Either<string, CreatedNote>>;

/** The note's new name, and the `contentHash` of its file when the rename page was loaded. */
export interface RenameNoteOptions {
  newName: string;
  expectedHash: string;
}

/**
 * Renames a note on purpose and rewrites the links to it in every note, all or nothing. Gives the note's new
 * repo-relative path; `stale` when its file's hash is not `expectedHash`. Nothing is left changed on a
 * refusal.
 */
export type RenameNoteText = (
  note: Note,
  options: RenameNoteOptions,
) => Promise<Either<SaveRefused, string>>;

/**
 * One step of a playground session, as a harness would send it: a session starts, the context is
 * compacted (the context starts again, with the `compact` source), a subagent starts, or the user sends a
 * prompt, kept as typed.
 */
export type PlaygroundStep =
  | { kind: "session-start" }
  | { kind: "compact" }
  | { kind: "subagent-start" }
  | { kind: "prompt"; prompt: string };

/** A note that one hook put in the context: its whole content, or only the offer to load it. */
export interface PlaygroundNote {
  name: string;
  form: "content" | "offer";
}

/** A note similar to a prompt, and its similarity score from the search. */
export interface PlaygroundMatch {
  name: string;
  score: number;
}

/**
 * What one step's hook gives: the step; the text it adds to the context, as `answerHook` gives it before a
 * harness adapter wraps it (`""` adds nothing); the notes that text holds in full or offers (a note that did
 * not fit and is only listed by name is not among them); the similar notes of a prompt (none for other
 * steps); and a sentence on why the match is missing or partial (`undefined` when there is none).
 */
export interface PlaygroundTurn {
  step: PlaygroundStep;
  context: string;
  notes: PlaygroundNote[];
  matches: PlaygroundMatch[];
  problem: string | undefined;
}

/** The steps to replay, in order, and the folder where the agent works (`undefined`: none). */
export interface SimulateRequest {
  steps: PlaygroundStep[];
  folder: string | undefined;
}

/**
 * Replays the steps through the hook engine, as one session would run them, and gives one turn per step,
 * in order. It writes nothing: no note, no index and no session file.
 */
export type SimulateSession = (
  repo: ConfigurationRepo,
  request: SimulateRequest,
) => Promise<PlaygroundTurn[]>;

/** The repo as loaded now. */
export interface SizeOfOptions {
  repo: ConfigurationRepo;
}

/** The size of what `zambil load` prints for a note. */
export type NoteSizeOf = (note: Note, options: SizeOfOptions) => NoteSize;

/**
 * The usage log: `read` gives its entries now, `watch` calls `onEntries` with the entries added after
 * the watch starts, until the function it returns is called, and `sizeOf` measures a note.
 */
export interface UsageSource {
  read: () => Promise<readonly UsageEntry[]>;
  watch: (onEntries: (entries: readonly UsageEntry[]) => void) => () => void;
  sizeOf: NoteSizeOf;
}

/** The usage log's entries as the host last read them, and how to measure a note. */
export interface HostUsage {
  entries: readonly UsageEntry[];
  sizeOf: NoteSizeOf;
}
