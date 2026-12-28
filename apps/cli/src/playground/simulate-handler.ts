import type { FindSimilar, FindSimilarOptions, SimilarFound } from "./simulate-session.ts";
import type {
  FindSimilarNotesOptions,
  SimilarNotes,
  SimilarNotesError,
} from "../hook-engine/similar/find-similar-notes.ts";
import { similarProblem, skippedProblem } from "../hook-engine/similar/similar-problems.ts";
import type { SimulateRequest, SimulateSession } from "@zambil/host/host-types";
import type { ConfigurationRepo } from "@zambil/core/configuration-repo";
import type { Either } from "@zambil/core/either";
import { isAbsolute } from "node:path";
import type { ProjectPlace } from "@zambil/core/project-place";
import { bareReadsRepo } from "../hook/bare-reads-repo.ts";
import { simulateSession } from "./simulate-session.ts";
import type { UserEnvironment } from "@zambil/core/locate-repo";

/** Finds the notes similar to a prompt in a repo, as `findSimilarNotes` (`hook-engine/similar/find-similar-notes.ts`) does. */
export type FindSimilarNotes = (
  repo: ConfigurationRepo,
  options: FindSimilarNotesOptions,
) => Promise<Either<SimilarNotesError, SimilarNotes>>;

/**
 * Where the cache folder and the home folder are, the clock, how to find where the agent works for a
 * folder (`findProjectPlace` in `@zambil/core/project-place`, with the environment's `home`), and how to find
 * similar notes.
 */
export interface SimulateHandlerOptions {
  environment: UserEnvironment;
  now: () => Date;
  findPlace: (folder: string) => ProjectPlace;
  findSimilarNotes: FindSimilarNotes;
  /** The command that builds the index, as the sentences that name it say it. */
  indexHint: string;
}

/** What one call of the session searches with: the repo, the time, the handler's options and the place. */
interface SimilarSearch {
  repo: ConfigurationRepo;
  now: Date;
  deps: SimulateHandlerOptions;
  place: ProjectPlace | undefined;
}

/** Gives the place of a request's folder, or `undefined` when there is no folder or it is not absolute. */
function placeOf(
  folder: string | undefined,
  deps: SimulateHandlerOptions,
): ProjectPlace | undefined {
  if (folder === undefined) return undefined;
  const home = deps.environment.home;
  const resolved = folder === "~" || folder.startsWith("~/") ? home + folder.slice(1) : folder;
  if (!isAbsolute(resolved)) return undefined;
  return deps.findPlace(resolved);
}

/** What `similarFound` needs besides the result: the command that builds the index. */
interface SimilarFoundOptions {
  hint: string;
}

/** Turns a `findSimilarNotes` result into matches and the sentence that says what is missing. */
function similarFound(
  result: Either<SimilarNotesError, SimilarNotes>,
  options: SimilarFoundOptions,
): SimilarFound {
  const problemOptions = { indexCommand: options.hint };
  if (!result.ok) return { matches: [], problem: similarProblem(result.error, problemOptions) };
  const { matches, skipped } = result.value;
  if (skipped === 0) return { matches, problem: undefined };
  return { matches, problem: skippedProblem(skipped, problemOptions) };
}

/** The `findSimilar` of one call: it searches with the call's clock and place, and the prompt's own context. */
function similarSearch(search: SimilarSearch): FindSimilar {
  return (prompt: string, options: FindSimilarOptions) => {
    const similarOptions: FindSimilarNotesOptions = {
      prompt,
      now: search.now,
      environment: search.deps.environment,
      inContext: options.inContext,
      bareReadsRepo: bareReadsRepo(search.repo.root, search.deps.environment),
    };
    if (search.place !== undefined) similarOptions.place = search.place;
    const found = { hint: search.deps.indexHint };
    return search.deps
      .findSimilarNotes(search.repo, similarOptions)
      .then((result) => similarFound(result, found));
  };
}

/**
 * The `SimulateSession` that `zambil host` gives the playground. Each call reads the clock once and replays the
 * steps with `simulateSession`. A missing, relative or non-absolute folder gives no place, without `findPlace`.
 */
export function simulateHandler(options: SimulateHandlerOptions): SimulateSession {
  return (repo: ConfigurationRepo, request: SimulateRequest) => {
    const now = options.now();
    const place = placeOf(request.folder, options);
    return simulateSession(repo, {
      steps: request.steps,
      now,
      place,
      environment: options.environment,
      findSimilar: similarSearch({ repo, now, deps: options, place }),
    });
  };
}
