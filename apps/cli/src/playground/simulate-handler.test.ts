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
import type { PlaygroundStep } from "@zambil/host/host-types";
import type { ProjectPlace } from "@zambil/core/project-place";
import { simulateHandler } from "./simulate-handler.ts";
import type { UserEnvironment } from "@zambil/core/locate-repo";
import { writeTestRepo } from "@zambil/core/write-test-repo";

const home = "/home/tester";
const environment: UserEnvironment = { home, workingFolder: "/work/project" };
const now = new Date("2026-12-09T10:00:00Z");
const prompt = "how do I deploy";
const promptStep: PlaygroundStep = { kind: "prompt", prompt };

interface Recorder {
  places: string[];
  similar: FindSimilarNotesOptions[];
  clockReads: number;
}

interface Fakes {
  similar?: Either<SimilarNotesError, SimilarNotes>;
}

function emptyRecorder(): Recorder {
  return { places: [], similar: [], clockReads: 0 };
}

function handlerWith(recorder: Recorder, fakes: Fakes): SimulateHandlerOptions {
  const findSimilarNotes: FindSimilarNotes = (_repo, options) => {
    recorder.similar.push(options);
    return Promise.resolve(fakes.similar ?? right({ matches: [], skipped: 0 }));
  };
  return {
    indexHint: "zambil index",
    environment,
    now: () => {
      recorder.clockReads += 1;
      return now;
    },
    findPlace: (folder) => {
      recorder.places.push(folder);
      const place: ProjectPlace = { folder, projects: ["tester-project"], home };
      return place;
    },
    findSimilarNotes,
  };
}

async function repoOf(files: Record<string, string>): Promise<ConfigurationRepo> {
  const root = await writeTestRepo(files);
  const loaded = loadRepo(root);
  if (!loaded.ok) throw new Error(`loadRepo failed: ${loaded.error.message}`);
  return loaded.value;
}

function loadedRepo(): Promise<ConfigurationRepo> {
  return repoOf({
    "deploy.md": "---\ndescription: How to deploy.\n---\nRun make deploy.\n",
    "rollback.md": "---\ndescription: How to roll back.\n---\nRun make rollback.\n",
  });
}

/** Runs the handler once with one prompt step for `folder`, and gives the turns with the recorder. */
interface RunOptions {
  fakes: Fakes;
  folder: string | undefined;
}

function run(options: RunOptions) {
  return runSteps(options.fakes, { steps: [promptStep], folder: options.folder });
}

interface StepsRun {
  steps: PlaygroundStep[];
  folder: string | undefined;
}

/** Runs the handler once with the given steps and folder, and gives the turns with the recorder. */
async function runSteps(fakes: Fakes, request: StepsRun) {
  const recorder = emptyRecorder();
  const session = simulateHandler(handlerWith(recorder, fakes));
  const turns = await session(await loadedRepo(), request);
  return { turns, recorder };
}

describe("simulateHandler", () => {
  describe("folder to place", () => {
    test("no folder gives no place and no findPlace call", async () => {
      const { recorder } = await run({ fakes: {}, folder: undefined });
      expect(recorder.places).toStrictEqual([]);
    });

    test("~ gives the home folder", async () => {
      const { recorder } = await run({ fakes: {}, folder: "~" });
      expect(recorder.places).toStrictEqual([home]);
    });

    test("~/ joins the rest of the folder to the home folder", async () => {
      const { recorder } = await run({ fakes: {}, folder: "~/projects/app" });
      expect(recorder.places).toStrictEqual([`${home}/projects/app`]);
    });

    test("an absolute folder is passed unchanged", async () => {
      const { recorder } = await run({ fakes: {}, folder: "/work/app" });
      expect(recorder.places).toStrictEqual(["/work/app"]);
    });

    test("a relative folder gives no place and no findPlace call", async () => {
      const { recorder } = await run({ fakes: {}, folder: "projects/app" });
      expect(recorder.places).toStrictEqual([]);
    });

    test("an empty folder gives no place and no findPlace call", async () => {
      const { recorder } = await run({ fakes: {}, folder: "" });
      expect(recorder.places).toStrictEqual([]);
    });

    test("a folder named like ~user is not replaced by home", async () => {
      const { recorder } = await run({ fakes: {}, folder: "~bob/app" });
      expect(recorder.places).toStrictEqual([]);
    });

    test("the place is passed to findSimilarNotes", async () => {
      const { recorder } = await run({ fakes: {}, folder: "/work/app" });
      expect(recorder.similar[0]?.place).toStrictEqual({
        folder: "/work/app",
        projects: ["tester-project"],
        home,
      });
    });

    test("without a place, findSimilarNotes gets no place property", async () => {
      const { recorder } = await run({ fakes: {}, folder: undefined });
      expect("place" in (recorder.similar[0] ?? {})).toBe(false);
    });
  });

  describe("clock and similar notes", () => {
    test("the clock is read once per call, and that time is given to findSimilarNotes", async () => {
      const recorder = emptyRecorder();
      const session = simulateHandler(handlerWith(recorder, {}));
      const repo = await loadedRepo();
      await session(repo, { steps: [promptStep, promptStep], folder: undefined });
      await session(repo, { steps: [promptStep], folder: undefined });
      expect({
        reads: recorder.clockReads,
        times: recorder.similar.map((o) => o.now),
      }).toStrictEqual({
        reads: 2,
        times: [now, now, now],
      });
    });

    test("findSimilarNotes gets the prompt, the environment and the context", async () => {
      const { recorder } = await run({ fakes: {}, folder: undefined });
      const options = recorder.similar[0];
      expect({
        prompt: options?.prompt,
        environment: options?.environment,
        inContext: options?.inContext,
      }).toStrictEqual({
        prompt,
        environment,
        inContext: {},
      });
    });

    test("a session with no prompt step does not call findSimilarNotes", async () => {
      const { recorder, turns } = await runSteps(
        {},
        { steps: [{ kind: "session-start" }], folder: undefined },
      );
      expect({ calls: recorder.similar.length, turns: turns.length }).toStrictEqual({
        calls: 0,
        turns: 1,
      });
    });

    test("a prompt after a session start searches with the notes the session start added in context", async () => {
      const repo = await repoOf({
        "greet.md": "---\ndescription: Greets.\nhooks: session-start\n---\nHi.\n",
      });
      const seen: FindSimilarNotesOptions[] = [];
      const session = simulateHandler({
        environment: { home: "/home/t", workingFolder: "/w" },
        now: () => now,
        findPlace: (folder) => ({ folder, projects: [], home: "/home/t" }),
        findSimilarNotes: (_repo, options) => {
          seen.push(options);
          return Promise.resolve(right({ matches: [], skipped: 0 }));
        },
        indexHint: "zambil index",
      });
      await session(repo, {
        steps: [{ kind: "session-start" }, { kind: "prompt", prompt: "hi" }],
        folder: undefined,
      });
      expect(Object.keys(seen[0]?.inContext ?? {})).toEqual(["greet"]);
    });
  });

  describe("errors", () => {
    test("no-model gives no matches and says to run zambil index", async () => {
      const { turns } = await run({
        fakes: { similar: left({ kind: "no-model", message: "model missing" }) },
        folder: undefined,
      });
      expect({ matches: turns[0]?.matches, problem: turns[0]?.problem }).toStrictEqual({
        matches: [],
        problem: "no similar notes, because model missing. Run `zambil index`.",
      });
    });

    test("failed gives no matches and no zambil index advice", async () => {
      const { turns } = await run({
        fakes: { similar: left({ kind: "failed", message: "search broke" }) },
        folder: undefined,
      });
      expect({ matches: turns[0]?.matches, problem: turns[0]?.problem }).toStrictEqual({
        matches: [],
        problem: "no similar notes, because search broke.",
      });
    });
  });

  describe("successful search", () => {
    test("with skipped 0, there is no problem and the matches are name and score", async () => {
      const repo = await loadedRepo();
      const note = repo.notes[0];
      if (note === undefined) throw new Error("the test repo has no note");
      const recorder = emptyRecorder();
      const session = simulateHandler(
        handlerWith(recorder, {
          similar: right({
            matches: [
              {
                note,
                score: 0.9,
                matched: { kind: "description" as const, text: "a description" },
              },
            ],
            skipped: 0,
          }),
        }),
      );
      const turns = await session(repo, { steps: [promptStep], folder: undefined });
      expect({ matches: turns[0]?.matches, problem: turns[0]?.problem }).toStrictEqual({
        matches: [{ name: note.name, score: 0.9 }],
        problem: undefined,
      });
    });

    test("with skipped 1, the problem says 1 description, trigger or name is not in the index", async () => {
      const { turns } = await run({
        fakes: { similar: right({ matches: [], skipped: 1 }) },
        folder: undefined,
      });
      expect(turns[0]?.problem).toBe(
        "1 description, trigger or name is not in the index, so the similarity match did not score them. Run `zambil index`.",
      );
    });

    test("with skipped 2, the problem says 2 descriptions, triggers and names are not in the index", async () => {
      const { turns } = await run({
        fakes: { similar: right({ matches: [], skipped: 2 }) },
        folder: undefined,
      });
      expect(turns[0]?.problem).toBe(
        "2 descriptions, triggers and names are not in the index, so the similarity match did not score them. Run `zambil index`.",
      );
    });

    test("the turn of a non-prompt step has no matches and no problem", async () => {
      const { turns } = await runSteps(
        {},
        { steps: [{ kind: "session-start" }], folder: undefined },
      );
      expect({ matches: turns[0]?.matches, problem: turns[0]?.problem }).toStrictEqual({
        matches: [],
        problem: undefined,
      });
    });
  });
});
