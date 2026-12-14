import type { CheckSearchFilesOptions, SearchFiles } from "@zambil/embed/check-search-files";
import { left, wrap } from "@zambil/core/either";
import { checkSearchFiles } from "@zambil/embed/check-search-files";
import type { CliConfig } from "../config.ts";
import type { ConfigurationRepo } from "@zambil/core/configuration-repo";
import type { Either } from "@zambil/core/either";
import type { NoteScore } from "@zambil/embed/score-notes";
import type { NoteSearch } from "@zambil/embed/open-note-search";

/**
 * The lowest score at which a new description repeats a current note, measured with `searchModel`
 * (multi-qa-minilm-l6-cos-v1): paraphrases of one note score 0.85 to 0.95, and most notes on another
 * subject score under 0.65. Measure it again when the model changes.
 */
export const duplicateScore = 0.8;

/** The repo before the save, the startup config, the moment that decides which notes are expired, and the I/O ports (the real ones when not given). */
export interface FindDuplicateNotesOptions {
  repo: ConfigurationRepo;
  config: CliConfig;
  now: Date;
  ports?: DuplicateSearchPorts;
}

/** The notes a description is scored against: the notes of `repo`. */
export interface ScoreOptions {
  repo: ConfigurationRepo;
}

/** Scores a description against the notes of `options.repo`, best first. A note never scores against itself. */
export type DuplicateSearch = (description: string, options: ScoreOptions) => Promise<NoteScore[]>;

/** The I/O that `openDuplicateSearch` uses: the model files, and the search that loads the model. */
export interface DuplicateSearchPorts {
  checkFiles: (repo: ConfigurationRepo, options: CheckSearchFilesOptions) => Promise<SearchFiles>;
  loadSearch: (environment: CliConfig["environment"]) => Promise<Either<unknown, NoteSearch>>;
}

/** The real ports. The search module is imported only when it is needed, so a check without the flag never loads it. */
export const realDuplicateSearchPorts: DuplicateSearchPorts = {
  checkFiles: checkSearchFiles,
  loadSearch: async (environment) => {
    const opened = await wrap(
      import("@zambil/embed/open-note-search").then((search) =>
        search.openNoteSearch(environment, { report: () => undefined, download: "never" }),
      ),
    );
    if (!opened.ok) return left(opened.error);
    return opened.value;
  },
};

/**
 * Opens the note search once, and returns a function that scores a description against the notes of a
 * repo, with the matches at `duplicateScore` or more. It loads the model only when the model is in the
 * cache, so it never waits for a download. It returns `undefined` when the model is missing, the search
 * does not open, or the index of the repo cannot be updated.
 */
export async function openDuplicateSearch(
  request: FindDuplicateNotesOptions,
  ports: DuplicateSearchPorts = realDuplicateSearchPorts,
): Promise<DuplicateSearch | undefined> {
  const { repo, config, now } = request;
  const { environment } = config;
  const files = await ports.checkFiles(repo, { environment });
  if (files.model === "missing") return undefined;
  const opened = await ports.loadSearch(environment);
  if (!opened.ok) return undefined;
  const noteSearch = opened.value;
  if (files.unindexed > 0) {
    const indexed = await wrap(noteSearch.index(repo, { removedTexts: "keep" }));
    if (!indexed.ok || !indexed.value.ok) return undefined;
  }
  return async (description: string, options: ScoreOptions) => {
    const descriptionsOnly = {
      ...options.repo,
      notes: options.repo.notes.map((note) => ({ ...note, triggers: [] })),
    };
    const text = description.replaceAll(/\s+/g, " ");
    const searched = await wrap(
      noteSearch.search(descriptionsOnly, { text, now, matchNames: false, unindexedLimit: 0 }),
    );
    if (!searched.ok || !searched.value.ok) return [];
    return searched.value.value.matches.filter((match) => match.score >= duplicateScore);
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
  const search = await openDuplicateSearch(options, options.ports);
  if (search === undefined) return [];
  return search(description, { repo: options.repo });
}
