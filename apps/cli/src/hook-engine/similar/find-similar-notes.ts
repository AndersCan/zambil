import { appliesInPlace, isScoped } from "@zambil/core/applies-in-place";
import { left, right, wrap } from "@zambil/core/either";
import { agentWording } from "../context/agent-wording.ts";
import type { ConfigurationRepo } from "@zambil/core/configuration-repo";
import type { Either } from "@zambil/core/either";
import { findNote } from "@zambil/core/find-note";
import { nameKey } from "@zambil/core/index-names";
import type { Note } from "@zambil/core/note";
import type { NoteScore } from "@zambil/embed/score-notes";
import { offerKey } from "../session/shown-notes.ts";
import type { ProjectPlace } from "@zambil/core/project-place";
import type * as NoteSearchModule from "@zambil/embed/open-note-search";
import { searchTextsOf } from "@zambil/core/search-texts";
import type { ShownNotes } from "../session/shown-notes.ts";
import { targetVersion } from "../context/render-block.ts";
import type { UserEnvironment } from "@zambil/core/locate-repo";
/**
 * The prompt as typed, the clock that decides which notes are expired, where the cache folder is, the
 * notes that the context already holds, by name key, and where the agent works.
 */
export interface FindSimilarNotesOptions {
  prompt: string;
  now: Date;
  environment: UserEnvironment;
  inContext?: ShownNotes;
  place?: ProjectPlace;
  /** A command with no `--repo` reads the repo, so the offers that the context holds leave its path out. */
  bareReadsRepo?: boolean;
  /** Loads the note-search module. The real embedder, loaded on first use, when not given. */
  loadEmbedder?: () => Promise<Pick<typeof NoteSearchModule, "openNoteSearch">>;
}

/** The notes that match the prompt, best first, and how many notes were left out because they are not in the index. */
export interface SimilarNotes {
  matches: NoteScore[];
  skipped: number;
}

/**
 * Why there are no similar notes. `no-model`: the model is missing or cannot load, which a run of
 * `zambil index` downloads or reports. `failed`: the embedder or the search failed.
 */
export interface SimilarNotesError {
  kind: "no-model" | "failed";
  message: string;
}

/** What a prompt holds: text to match, a slash command for the harness, or no letter at all. */
export type PromptKind = "text" | "command" | "no-text";

/**
 * The most search texts that are not in the index to embed on one prompt. Each takes a few
 * milliseconds, so a few new notes still match before the next `zambil index`, and a repo that was
 * never indexed does not stall the prompt.
 */
export const unindexedLimit = 10;

const letter = /\p{L}/u;

/** A first word such as `/compact` or `/review:pr`. A path such as `/work/app.ts` has a second `/`. */
const slashCommand = /^\/[^\s/]+(?:\s|$)/u;

/** A slash command is for the harness, not a question for the notes, and a prompt with no letter carries no topic. */
export function readPrompt(prompt: string): PromptKind {
  const trimmed = prompt.trim();
  if (slashCommand.test(trimmed)) return "command";
  return letter.test(trimmed) ? "text" : "no-text";
}

/**
 * The notes and offers that the context already holds, the clock, where the agent works, and whether
 * the printed commands leave the path of the repo out.
 */
export interface SearchableNotesOptions {
  inContext: ShownNotes;
  now: Date;
  place: ProjectPlace | undefined;
  bareReadsRepo?: boolean;
}

type SearchRepo = Pick<ConfigurationRepo, "root" | "notes" | "names">;

/**
 * The notes that tell how to verify another note: each `when-expired` target of a note with `expires`,
 * other than the note itself. Such a note is for the agent that reads the expiry warning, not for a
 * prompt about the topic.
 */
function expiryHelpers(repo: SearchRepo): Set<Note> {
  const helpers = new Set<Note>();
  for (const note of repo.notes) {
    if (note.whenExpired === undefined || note.expiry.kind === "never") continue;
    const lookup = findNote(repo, { name: note.whenExpired });
    if (lookup.kind === "found" && lookup.note !== note) helpers.add(lookup.note);
  }
  return helpers;
}

interface OfferedOptions extends SearchableNotesOptions {
  repo: SearchRepo;
}

/** Whether the context holds the offer of the note as the note is now. */
function isOffered(note: Note, options: OfferedOptions): boolean {
  const offered = options.inContext[offerKey(nameKey(note.name))];
  if (offered === undefined) return false;
  const { repo, now } = options;
  const wording = agentWording({ root: repo.root, bareReadsRepo: options.bareReadsRepo === true });
  return offered === targetVersion(repo, { target: note.name, now, wording });
}

/**
 * The notes that a prompt can match. A note or an offer that the context holds, a `session-start` note
 * without scope, a note for another place and an expiry helper with no hook take no match.
 */
export function searchableNotes(repo: SearchRepo, options: SearchableNotesOptions): Note[] {
  const helpers = expiryHelpers(repo);
  return repo.notes.filter((note) => {
    const isSessionNote = note.hooks.includes("session-start") && !isScoped(note);
    const isInContext = isSessionNote || Object.hasOwn(options.inContext, nameKey(note.name));
    const isHelper = note.hooks.length === 0 && helpers.has(note);
    const isElsewhere = !appliesInPlace(note, { place: options.place });
    const isNeverOffered = isInContext || isHelper || isElsewhere;
    return !isNeverOffered && !isOffered(note, { ...options, repo });
  });
}

function describe(reason: unknown): string {
  return reason instanceof Error ? reason.message : String(reason);
}

function failed(message: string): Either<SimilarNotesError, never> {
  return left({ kind: "failed", message });
}

/** Loads the real embedder. A prompt with no text to search never loads it. */
function unsafeLoadEmbedder(): Promise<typeof NoteSearchModule> {
  return import("@zambil/embed/open-note-search");
}

/**
 * Finds the current notes whose description, a trigger, a name or an alias is similar to the prompt. It never downloads the model,
 * so a missing model is an error. Every failure, a thrown one too, is an error value, so that the hook
 * still adds its other notes. It writes nothing. It loads the embedder only for a prompt with text, in
 * a repo with at least one description or trigger. It searches only the `searchableNotes`.
 */
export async function findSimilarNotes(
  repo: ConfigurationRepo,
  options: FindSimilarNotesOptions,
): Promise<Either<SimilarNotesError, SimilarNotes>> {
  const none = right({ matches: [], skipped: 0 });
  if (readPrompt(options.prompt) !== "text") return none;
  const hasSearchText = repo.notes.some((note) => searchTextsOf(note).length > 0);
  if (!hasSearchText) return none;
  const loadEmbedder = options.loadEmbedder ?? unsafeLoadEmbedder;
  const loaded = await wrap(loadEmbedder());
  if (!loaded.ok) return failed(`cannot load the embedder: ${describe(loaded.error)}`);
  const opened = await wrap(
    loaded.value.openNoteSearch(options.environment, { report: () => {}, download: "never" }),
  );
  if (!opened.ok) return failed(`the embedder failed: ${describe(opened.error)}`);
  const noteSearch = opened.value;
  if (!noteSearch.ok) return left({ kind: "no-model", message: noteSearch.error });
  const { prompt, now } = options;
  const notes = searchableNotes(repo, {
    inContext: options.inContext ?? {},
    now: options.now,
    place: options.place,
    bareReadsRepo: options.bareReadsRepo === true,
  });
  const searchOptions = { text: prompt, now, unindexedLimit };
  const searched = await wrap(noteSearch.value.search({ ...repo, notes }, searchOptions));
  if (!searched.ok) return failed(`the search failed: ${describe(searched.error)}`);
  const result = searched.value;
  if (!result.ok) return failed(result.error);
  return right({ matches: result.value.matches, skipped: result.value.skipped });
}
