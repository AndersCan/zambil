import { describe, expect, test } from "vite-plus/test";
import { type Either, left, right } from "@zambil/core/either";
import type { FindSimilarNotes, SimulateHandlerOptions } from "./simulate-handler.ts";
import type {
  FindSimilarNotesOptions,
  SimilarNotes,
  SimilarNotesError,
} from "../hook-engine/similar/find-similar-notes.ts";
import type { ConfigurationRepo } from "@zambil/core/configuration-repo";
import { loadRepo } from "@zambil/core/load-repo";
import type { ProjectPlace } from "@zambil/core/project-place";
import { simulateHandler } from "./simulate-handler.ts";
import type { UserEnvironment } from "@zambil/core/locate-repo";
import { memoryRepoFiles } from "@zambil/core/memory-repo-files";

const home = "/home/tester";
const environment: UserEnvironment = { home, workingFolder: "/work/project" };
const now = new Date("2026-12-09T10:00:00Z");
const prompt = "how do I deploy";

interface SimilarCall {
  repo: ConfigurationRepo;
  options: FindSimilarNotesOptions;
}

/** What the fakes saw: the folders given to `findPlace`, the calls to `findSimilarNotes`, and the clock reads. */
interface Recorder {
  places: string[];
  similar: SimilarCall[];
  clockReads: number;
}

interface FakeOptions {
  place?: ProjectPlace;
  similar?: Either<SimilarNotesError, SimilarNotes>;
}

interface FakeSimilarOptions {
  recorder: Recorder;
  result: Either<SimilarNotesError, SimilarNotes>;
}

interface FakePlaceOptions {
  recorder: Recorder;
  place: ProjectPlace | undefined;
}

/** A fake `findSimilarNotes` that records its call and gives `result`. */
function fakeSimilarNotes(fake: FakeSimilarOptions): FindSimilarNotes {
  return (repo, options: FindSimilarNotesOptions) => {
    fake.recorder.similar.push({ repo, options });
    return Promise.resolve(fake.result);
  };
}

/** A fake `findPlace` that records the folder and gives `place`, or a place built from the folder. */
function fakePlace(fake: FakePlaceOptions): (folder: string) => ProjectPlace {
  return (folder) => {
    fake.recorder.places.push(folder);
    return fake.place ?? { folder, projects: ["tester-project"], home };
  };
}

function handlerWith(recorder: Recorder, options: FakeOptions): SimulateHandlerOptions {
  return {
    indexHint: "zambil index",
    environment,
    now: () => {
      recorder.clockReads += 1;
      return now;
    },
    findPlace: fakePlace({ recorder, place: options.place }),
    findSimilarNotes: fakeSimilarNotes({
      recorder,
      result: options.similar ?? right({ matches: [], skipped: 0 }),
    }),
  };
}

function emptyRecorder(): Recorder {
  return { places: [], similar: [], clockReads: 0 };
}

function loadedRepo(): ConfigurationRepo {
  const loaded = loadRepo("/repo", {
    files: memoryRepoFiles("/repo", {
      "deploy.md": "---\ndescription: How to deploy.\n---\nRun make deploy.\n",
    }),
  });
  if (!loaded.ok) throw new Error(`loadRepo failed: ${loaded.error.message}`);
  return loaded.value;
}

interface PromptRun {
  folder: string | undefined;
  options: FakeOptions;
  repo: ConfigurationRepo;
  recorder: Recorder;
}

/** Runs one prompt step through the handler for the folder in `run`. */
function runPrompt(run: PromptRun) {
  const session = simulateHandler(handlerWith(run.recorder, run.options));
  return session(run.repo, { steps: [{ kind: "prompt", prompt }], folder: run.folder });
}

describe("simulateHandler (contract)", () => {
  test("with no folder, findPlace is not called", async () => {
    const recorder = emptyRecorder();
    await runPrompt({ folder: undefined, options: {}, repo: loadedRepo(), recorder });
    expect({ places: recorder.places }).toStrictEqual({ places: [] });
  });

  test("with the folder ~, findPlace is called with the environment's home", async () => {
    const recorder = emptyRecorder();
    await runPrompt({ folder: "~", options: {}, repo: loadedRepo(), recorder });
    expect({ places: recorder.places }).toStrictEqual({ places: [home] });
  });

  test("with a folder starting with ~/, findPlace is called with the home joined to the rest", async () => {
    const recorder = emptyRecorder();
    await runPrompt({ folder: "~/projects/app", options: {}, repo: loadedRepo(), recorder });
    expect({ places: recorder.places }).toStrictEqual({ places: [`${home}/projects/app`] });
  });

  test("with an absolute folder, findPlace is called with that folder", async () => {
    const recorder = emptyRecorder();
    await runPrompt({ folder: "/work/app", options: {}, repo: loadedRepo(), recorder });
    expect({ places: recorder.places }).toStrictEqual({ places: ["/work/app"] });
  });

  test("with a relative folder, findPlace is not called", async () => {
    const recorder = emptyRecorder();
    await runPrompt({ folder: "projects/app", options: {}, repo: loadedRepo(), recorder });
    expect({ places: recorder.places }).toStrictEqual({ places: [] });
  });

  test("the place that findPlace gives is the place of the findSimilarNotes options", async () => {
    const recorder = emptyRecorder();
    const place: ProjectPlace = { folder: "/work/app", projects: ["app"], home };
    await runPrompt({
      folder: "/work/app",
      options: { place },
      repo: loadedRepo(),
      recorder,
    });
    expect({ place: recorder.similar[0]?.options.place }).toStrictEqual({ place });
  });

  test("the clock is read once per call, and its time is the now of the findSimilarNotes options", async () => {
    const recorder = emptyRecorder();
    await runPrompt({ folder: undefined, options: {}, repo: loadedRepo(), recorder });
    expect({
      clockReads: recorder.clockReads,
      now: recorder.similar[0]?.options.now,
    }).toStrictEqual({
      clockReads: 1,
      now,
    });
  });

  test("findSimilarNotes gets the repo, the prompt, the environment and the place", async () => {
    const recorder = emptyRecorder();
    const repo = loadedRepo();
    const place: ProjectPlace = { folder: "/work/app", projects: ["app"], home };
    await runPrompt({ folder: "/work/app", options: { place }, repo, recorder });
    const call = recorder.similar[0];
    expect({
      count: recorder.similar.length,
      repo: call?.repo,
      options: { ...call?.options, inContext: undefined },
    }).toStrictEqual({
      count: 1,
      repo,
      options: { prompt, now, environment, place, inContext: undefined, bareReadsRepo: false },
    });
  });

  test("bareReadsRepo is true when the environment's repo is the repo's absolute path", async () => {
    const recorder = emptyRecorder();
    const repo = loadedRepo();
    const absolute = { ...environment, repo: "/repo" };
    const session = simulateHandler({ ...handlerWith(recorder, {}), environment: absolute });
    await session(repo, { steps: [{ kind: "prompt", prompt }], folder: undefined });
    expect(recorder.similar[0]?.options.bareReadsRepo).toBe(true);
  });

  test("without a place, the findSimilarNotes options have no place property", async () => {
    const recorder = emptyRecorder();
    await runPrompt({ folder: undefined, options: {}, repo: loadedRepo(), recorder });
    const options = recorder.similar[0]?.options ?? {};
    expect({ hasPlace: "place" in options }).toStrictEqual({ hasPlace: false });
  });

  test("when findSimilarNotes gives no-model, the turn has no matches and says to run zambil index", async () => {
    const recorder = emptyRecorder();
    const turns = await runPrompt({
      folder: undefined,
      options: { similar: left({ kind: "no-model", message: "model missing" }) },
      repo: loadedRepo(),
      recorder,
    });
    expect({ matches: turns[0]?.matches, problem: turns[0]?.problem }).toStrictEqual({
      matches: [],
      problem: "no similar notes, because model missing. Run `zambil index`.",
    });
  });

  test("when findSimilarNotes gives failed, the turn has no matches and no zambil index advice", async () => {
    const recorder = emptyRecorder();
    const turns = await runPrompt({
      folder: undefined,
      options: { similar: left({ kind: "failed", message: "search broke" }) },
      repo: loadedRepo(),
      recorder,
    });
    expect({ matches: turns[0]?.matches, problem: turns[0]?.problem }).toStrictEqual({
      matches: [],
      problem: "no similar notes, because search broke.",
    });
  });

  test("when skipped is 0, the problem is undefined and the matches are the name and score of each match", async () => {
    const recorder = emptyRecorder();
    const repo = loadedRepo();
    const note = repo.notes[0];
    if (note === undefined) throw new Error("the test repo has no note");
    const turns = await runPrompt({
      folder: undefined,
      options: {
        similar: right({
          matches: [
            { note, score: 0.9, matched: { kind: "description" as const, text: "a description" } },
          ],
          skipped: 0,
        }),
      },
      repo,
      recorder,
    });
    expect({ matches: turns[0]?.matches, problem: turns[0]?.problem }).toStrictEqual({
      matches: [{ name: note.name, score: 0.9 }],
      problem: undefined,
    });
  });

  test("when skipped is 1, the problem says that 1 description, trigger or name is not in the index", async () => {
    const recorder = emptyRecorder();
    const turns = await runPrompt({
      folder: undefined,
      options: { similar: right({ matches: [], skipped: 1 }) },
      repo: loadedRepo(),
      recorder,
    });
    expect({ problem: turns[0]?.problem }).toStrictEqual({
      problem:
        "1 description, trigger or name is not in the index, so the similarity match did not score them. Run `zambil index`.",
    });
  });

  test("when skipped is 2, the problem says that 2 descriptions, triggers and names are not in the index", async () => {
    const recorder = emptyRecorder();
    const turns = await runPrompt({
      folder: undefined,
      options: { similar: right({ matches: [], skipped: 2 }) },
      repo: loadedRepo(),
      recorder,
    });
    expect({ problem: turns[0]?.problem }).toStrictEqual({
      problem:
        "2 descriptions, triggers and names are not in the index, so the similarity match did not score them. Run `zambil index`.",
    });
  });
});
