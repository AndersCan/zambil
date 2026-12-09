import type { FindSimilar, FindSimilarOptions, SimilarFound } from "./simulate-session.ts";
import type {
  FindSimilarNotesOptions,
  SimilarNotes,
  SimilarNotesError,
} from "../hook-engine/similar/find-similar-notes.ts";
import type { SimulateRequest, SimulateSession } from "@zambil/host/host-types";
import type { ConfigurationRepo } from "@zambil/core/configuration-repo";
import { countSearchTexts } from "../index/count-search-texts.ts";
import type { Either } from "@zambil/core/either";
import { isAbsolute } from "node:path";
import type { ProjectPlace } from "@zambil/core/project-place";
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

/** Turns a `findSimilarNotes` result into matches and the sentence that says what is missing. */
function similarFound(result: Either<SimilarNotesError, SimilarNotes>): SimilarFound {
  if (!result.ok) {
    const advice = result.error.kind === "no-model" ? " Run zambil index." : "";
    return {
      matches: [],
      problem: `No similar notes, because ${result.error.message}.${advice}`,
    };
  }
  const { matches, skipped } = result.value;
  if (skipped === 0) return { matches, problem: undefined };
  const verb = skipped === 1 ? "is" : "are";
  return {
    matches,
    problem: `${countSearchTexts(skipped)} ${verb} not in the index, so the match did not score them. Run zambil index.`,
  };
}

/** The `findSimilar` of one call: it searches with the call's clock and place, and the prompt's own context. */
function similarSearch(search: SimilarSearch): FindSimilar {
  return (prompt: string, options: FindSimilarOptions) => {
    const similarOptions: FindSimilarNotesOptions = {
      prompt,
      now: search.now,
      environment: search.deps.environment,
      inContext: options.inContext,
    };
    if (search.place !== undefined) similarOptions.place = search.place;
    return search.deps.findSimilarNotes(search.repo, similarOptions).then(similarFound);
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
      findSimilar: similarSearch({ repo, now, deps: options, place }),
    });
  };
}
