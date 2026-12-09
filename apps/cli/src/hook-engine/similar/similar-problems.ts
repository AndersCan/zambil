import { countSearchTexts } from "../../index/count-search-texts.ts";
import type { SimilarNotesError } from "./find-similar-notes.ts";

/** The `zambil index` command to suggest, as the hook and the preview each name it. */
export interface ProblemOptions {
  indexCommand: string;
}

/**
 * The sentence that says why no similar notes were found, with the index command to run when the
 * model is missing. No prefix.
 */
export function similarProblem(error: SimilarNotesError, options: ProblemOptions): string {
  const reason = `no similar notes, because ${error.message}.`;
  return error.kind === "no-model" ? `${reason} Run \`${options.indexCommand}\`.` : reason;
}

/** The sentence that says some search texts are not in the index and so were not scored. No prefix. */
export function skippedProblem(skipped: number, options: ProblemOptions): string {
  const verb = skipped === 1 ? "is" : "are";
  return `${countSearchTexts(skipped)} ${verb} not in the index, so the similarity match did not score them. Run \`${options.indexCommand}\`.`;
}
