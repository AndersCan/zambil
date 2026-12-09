import type {
  FindSimilarNotesOptions,
  SimilarNotes,
  SimilarNotesError,
} from "../hook-engine/similar/find-similar-notes.ts";
import { answerHook } from "../hook-engine/answer-hook.ts";
import type { ConfigurationRepo } from "@zambil/core/configuration-repo";
import { countSearchTexts } from "../index/count-search-texts.ts";
import type { Either } from "@zambil/core/either";
import { findProjectPlace } from "@zambil/core/project-place";
import type { HookInput } from "@zambil/core/harness";
import { isScoped } from "@zambil/core/applies-in-place";
import type { Note } from "@zambil/core/note";
import type { Preview } from "./format-preview.ts";
import type { UserEnvironment } from "@zambil/core/locate-repo";

const sessionStart: HookInput = { kind: "plain", hook: "session-start", source: "startup" };

interface SimilarProblemOptions {
  indexCommand: string;
}

interface SkippedProblemOptions {
  indexCommand: string;
}

function similarProblem(error: SimilarNotesError, options: SimilarProblemOptions): string {
  const reason = `no similar notes, because ${error.message}.`;
  return error.kind === "no-model" ? `${reason} Run \`${options.indexCommand}\`.` : reason;
}

function skippedProblem(skipped: number, options: SkippedProblemOptions): string {
  const verb = skipped === 1 ? "is" : "are";
  return `${countSearchTexts(skipped)} ${verb} not in the index, so the similarity match did not score them. Run \`${options.indexCommand}\`.`;
}

/** The similarity match, as `findSimilarNotes` (find-similar-notes.ts) does it. A test passes its own. */
export type FindSimilar = (
  repo: ConfigurationRepo,
  options: FindSimilarNotesOptions,
) => Promise<Either<SimilarNotesError, SimilarNotes>>;

/**
 * The prompt as typed, the folder where the agent works, the moment that decides which notes are
 * expired, the user's folders, the `zambil index` command to suggest, a clock that reads
 * milliseconds, the clock reading taken before the repo was read, and the similarity match.
 */
export interface RunPreviewOptions {
  prompt: string;
  folder: string;
  now: Date;
  environment: UserEnvironment;
  indexCommand: string;
  clock: () => number;
  startMs: number;
  findSimilar: FindSimilar;
}

/** The preview, and the problems to show the user, each one sentence with no `zambil preview:` prefix. */
export interface PreviewResult {
  preview: Preview;
  problems: string[];
}

/**
 * What `zambil hook` would add at a new session's first prompt, computed without reading or writing
 * any session file. It reads the clock five times, so the caller's `clock` must return a reading each time.
 */
export async function runPreview(
  repo: ConfigurationRepo,
  options: RunPreviewOptions,
): Promise<PreviewResult> {
  const { now, clock, startMs, environment, indexCommand } = options;
  const place = repo.notes.some((note) => isScoped(note))
    ? findProjectPlace(options.folder, { home: environment.home })
    : undefined;
  const placed = place === undefined ? {} : { place };

  const beforeStart = clock();
  const session = answerHook(repo, { input: sessionStart, now, shown: {}, ...placed });
  const afterStart = clock();

  const beforeSimilar = clock();
  const similar = await options.findSimilar(repo, {
    prompt: options.prompt,
    now,
    environment,
    inContext: session.shown,
    ...placed,
  });
  const afterSimilar = clock();

  const problems: string[] = [];
  let similarNotes: Note[] = [];
  if (similar.ok) {
    similarNotes = similar.value.matches.map((score) => score.note);
    if (similar.value.skipped > 0) {
      problems.push(skippedProblem(similar.value.skipped, { indexCommand }));
    }
  } else {
    problems.push(similarProblem(similar.error, { indexCommand }));
  }

  const answer = answerHook(repo, {
    input: { kind: "prompt", hook: "prompt", prompt: options.prompt },
    now,
    similarNotes,
    shown: session.shown,
    ...placed,
  });
  const afterAnswer = clock();

  return {
    preview: {
      context: answer.result.context,
      timing: {
        totalMs: afterAnswer - startMs - (afterStart - beforeStart),
        similarMs: afterSimilar - beforeSimilar,
      },
    },
    problems,
  };
}
