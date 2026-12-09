import { checkSearchFiles } from "@zambil/embed/check-search-files";
import type { CliConfig } from "../config.ts";
import type { ConfigurationRepo } from "@zambil/core/configuration-repo";
import type { NoteScore } from "@zambil/embed/score-notes";
import { wrap } from "@zambil/core/either";

/**
 * The lowest score at which a new description repeats a current note, measured with `searchModel`
 * (multi-qa-minilm-l6-cos-v1): paraphrases of one note score 0.85 to 0.95, and most notes on another
 * subject score under 0.65. Measure it again when the model changes.
 */
export const duplicateScore = 0.8;

/** The repo before the save, the startup config, and the moment that decides which notes are expired. */
export interface FindDuplicateNotesOptions {
  repo: ConfigurationRepo;
  config: CliConfig;
  now: Date;
}

/** The notes a description is scored against: the notes of `repo`. */
export interface ScoreOptions {
  repo: ConfigurationRepo;
}

/** Scores a description against the notes of `options.repo`, best first. A note never scores against itself. */
export type DuplicateSearch = (description: string, options: ScoreOptions) => Promise<NoteScore[]>;

/**
 * Opens the note search once, and returns a function that scores a description against the notes of a
 * repo, with the matches at `duplicateScore` or more. It loads the model only when the model is in the
 * cache, so it never waits for a download. It returns `undefined` when the model is missing or the
 * search does not open.
 */
export async function openDuplicateSearch(
  request: FindDuplicateNotesOptions,
): Promise<DuplicateSearch | undefined> {
  const { repo, config, now } = request;
  const { environment } = config;
  const files = await checkSearchFiles(repo, { environment });
  if (files.model === "missing") return undefined;
  const loaded = await wrap(import("@zambil/embed/open-note-search"));
  if (!loaded.ok) return undefined;
  const opened = await wrap(
    loaded.value.openNoteSearch(environment, { report: () => undefined, download: "never" }),
  );
  const noteSearch = opened.ok ? opened.value : opened;
  if (!noteSearch.ok) return undefined;
  if (files.unindexed > 0) await wrap(noteSearch.value.index(repo, { removedTexts: "keep" }));
  return async (description: string, options: ScoreOptions) => {
    const descriptionsOnly = {
      ...options.repo,
      notes: options.repo.notes.map((note) => ({ ...note, triggers: [] })),
    };
    const text = description.replaceAll(/\s+/g, " ");
    const searched = await wrap(
      noteSearch.value.search(descriptionsOnly, { text, now, matchNames: false }),
    );
    const result = searched.ok ? searched.value : searched;
    if (!result.ok) return [];
    return result.value.matches.filter((match) => match.score >= duplicateScore);
  };
}

/**
 * The current notes whose description scores `duplicateScore` or more against the description, best
 * first. Triggers, names and aliases are left out, and a description on more than one line counts as one, as measured.
 * When the model does not load, or the search fails or throws, it finds no notes and the save goes on.
 */
export async function findDuplicateNotes(
  description: string,
  options: FindDuplicateNotesOptions,
): Promise<NoteScore[]> {
  const search = await openDuplicateSearch(options);
  if (search === undefined) return [];
  return search(description, { repo: options.repo });
}
