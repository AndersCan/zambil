import { describe, expect, test } from "vite-plus/test";
import { dirname, join } from "node:path";
import type { FindSimilar, RunPreviewOptions } from "./run-preview.ts";
import type {
  FindSimilarNotesOptions,
  SimilarNotes,
  SimilarNotesError,
} from "../hook-engine/similar/find-similar-notes.ts";
import { left, right } from "@zambil/core/either";
import { mkdir, mkdtemp, readdir, writeFile } from "node:fs/promises";
import { answerHook } from "../hook-engine/answer-hook.ts";
import type { ConfigurationRepo } from "@zambil/core/configuration-repo";
import type { Either } from "@zambil/core/either";
import { findProjectPlace } from "@zambil/core/project-place";
import type { HookInput } from "@zambil/core/harness";
import { loadRepo } from "@zambil/core/load-repo";
import { runPreview } from "./run-preview.ts";
import { tmpdir } from "node:os";

const now = new Date(2026, 10, 27, 9, 0);
const sessionInput: HookInput = { kind: "plain", hook: "session-start", source: "startup" };
const scratch = join(tmpdir(), "zambil-test");
const rebase = "---\ndescription: How to rebase.\n---\nRun git rebase.\n";
const deploy = "---\ndescription: How to deploy.\n---\nRun make deploy.\n";

interface Fixture {
  base: string;
  home: string;
  folder: string;
  environment: { home: string; workingFolder: string };
  repo: ConfigurationRepo;
}

/** Writes a repo and a working folder under the scratch folder. `files` gets the project name of the folder. */
async function setup(files: (project: string) => Record<string, string>): Promise<Fixture> {
  await mkdir(scratch, { recursive: true });
  const base = await mkdtemp(join(scratch, "case-"));
  const home = join(base, "home");
  const folder = join(base, "work");
  const root = join(base, "repo");
  await mkdir(home);
  await mkdir(folder);
  await mkdir(root);
  const project = findProjectPlace(folder, { home }).projects[0] ?? "";
  await Promise.all(
    Object.entries(files(project)).map(async ([path, text]) => {
      await mkdir(dirname(join(root, path)), { recursive: true });
      await writeFile(join(root, path), text);
    }),
  );
  const loaded = loadRepo(root);
  if (!loaded.ok) throw new Error("repo did not load");
  return { base, home, folder, environment: { home, workingFolder: folder }, repo: loaded.value };
}

interface ClockOfOptions {
  log?: string[];
}

function clockOf(readings: number[], options: ClockOfOptions = {}): () => number {
  const log = options.log ?? [];
  let next = 0;
  return () => {
    log.push("clock");
    return readings[next++] ?? Number.NaN;
  };
}

interface FakeSimilarOptions {
  log?: string[];
}

function fakeSimilar(
  result: Either<SimilarNotesError, SimilarNotes>,
  options: FakeSimilarOptions = {},
) {
  const log = options.log ?? [];
  const calls: FindSimilarNotesOptions[] = [];
  const find: FindSimilar = (_repo, request) => {
    calls.push(request);
    log.push("find");
    return Promise.resolve(result);
  };
  return { find, calls };
}

const noMatches = right({ matches: [], skipped: 0 });

interface OptionsOfOptions {
  find: FindSimilar;
  extra?: Partial<RunPreviewOptions>;
}

function optionsOf(fixture: Fixture, options: OptionsOfOptions): RunPreviewOptions {
  return {
    prompt: "deploy notes",
    folder: fixture.folder,
    now,
    environment: fixture.environment,
    indexCommand: "zambil index",
    clock: clockOf([100, 110, 115, 145, 150]),
    startMs: 90,
    findSimilar: options.find,
    ...options.extra,
  };
}

describe("runPreview contract", () => {
  test("passes the place of the folder to findSimilar when a note is scoped, and the prompt as typed", async () => {
    const fixture = await setup((project) => ({
      "here.md": `---\nhooks: prompt\nprojects: [${project}]\n---\nHere line.\n`,
    }));
    const fake = fakeSimilar(noMatches);
    await runPreview(
      fixture.repo,
      optionsOf(fixture, { find: fake.find, extra: { prompt: "  deploy notes  " } }),
    );
    expect(fake.calls).toStrictEqual([
      {
        prompt: "  deploy notes  ",
        now,
        environment: fixture.environment,
        inContext: {},
        place: findProjectPlace(fixture.folder, { home: fixture.home }),
      },
    ]);
  });

  test("passes no place to findSimilar when no note is scoped", async () => {
    const fixture = await setup(() => ({ "rebase.md": rebase }));
    const fake = fakeSimilar(noMatches);
    await runPreview(fixture.repo, optionsOf(fixture, { find: fake.find }));
    expect(fake.calls).toStrictEqual([
      { prompt: "deploy notes", now, environment: fixture.environment, inContext: {} },
    ]);
  });

  test("gives findSimilar the notes that a new session already holds, from the session-start step", async () => {
    const fixture = await setup(() => ({
      "welcome.md": "---\nhooks: session-start\n---\nWelcome.\n",
    }));
    const fake = fakeSimilar(noMatches);
    await runPreview(fixture.repo, optionsOf(fixture, { find: fake.find }));
    const { shown } = answerHook(fixture.repo, { input: sessionInput, now });
    expect(fake.calls).toStrictEqual([
      { prompt: "deploy notes", now, environment: fixture.environment, inContext: shown },
    ]);
  });

  test("applies the place to the session-start step, so a scoped session note is in what findSimilar sees", async () => {
    const fixture = await setup((project) => ({
      "here-start.md": `---\nhooks: session-start\nprojects: [${project}]\n---\nStart here.\n`,
    }));
    const place = findProjectPlace(fixture.folder, { home: fixture.home });
    const fake = fakeSimilar(noMatches);
    await runPreview(fixture.repo, optionsOf(fixture, { find: fake.find }));
    const { shown } = answerHook(fixture.repo, { input: sessionInput, now, place });
    expect(fake.calls).toStrictEqual([
      { prompt: "deploy notes", now, environment: fixture.environment, inContext: shown, place },
    ]);
  });

  test("leaves a session note out of the preview, since the new session already holds it", async () => {
    const fixture = await setup(() => ({
      "welcome.md": "---\nhooks: [session-start, prompt]\n---\nWelcome line.\n",
    }));
    const fake = fakeSimilar(noMatches);
    const result = await runPreview(fixture.repo, optionsOf(fixture, { find: fake.find }));
    expect(result).toEqual({
      preview: { context: "", timing: { totalMs: 50, similarMs: 30 } },
      problems: [],
    });
  });

  test("adds a prompt note that applies in the place, and leaves out one for another project", async () => {
    const fixture = await setup((project) => ({
      "here.md": `---\nhooks: prompt\nprojects: [${project}]\n---\nHere line.\n`,
      "elsewhere.md": "---\nhooks: prompt\nprojects: [zz-other-project]\n---\nElsewhere line.\n",
    }));
    const fake = fakeSimilar(noMatches);
    const result = await runPreview(fixture.repo, optionsOf(fixture, { find: fake.find }));
    expect(result).toEqual({
      preview: {
        context: expect.stringMatching(/<zambil-(?:note|offer) name="here"[\s\S]*Here line\./),
        timing: { totalMs: 50, similarMs: 30 },
      },
      problems: [],
    });
    expect(result.preview.context).not.toMatch(/Elsewhere line/);
  });

  test("offers the similar notes in the order of the matches, best first", async () => {
    const fixture = await setup(() => ({
      "alpha.md": "---\ndescription: Alpha topic.\n---\nAlpha body.\n",
      "beta.md": "---\ndescription: Beta topic.\n---\nBeta body.\n",
    }));
    const alpha = fixture.repo.notes.find((note) => note.name === "alpha");
    const beta = fixture.repo.notes.find((note) => note.name === "beta");
    if (alpha === undefined || beta === undefined) throw new Error("note missing");
    const fake = fakeSimilar(
      right({
        matches: [
          { note: beta, score: 0.9, matched: { kind: "description", text: "" } },
          { note: alpha, score: 0.5, matched: { kind: "description", text: "" } },
        ],
        skipped: 0,
      }),
    );
    const result = await runPreview(fixture.repo, optionsOf(fixture, { find: fake.find }));
    expect(result).toEqual({
      preview: {
        context: expect.stringMatching(
          /<zambil-(?:note|offer) name="beta"[\s\S]*<zambil-(?:note|offer) name="alpha"/,
        ),
        timing: { totalMs: 50, similarMs: 30 },
      },
      problems: [],
    });
  });

  test("reports a no-model error with the index command, and gives no similar notes", async () => {
    const fixture = await setup(() => ({ "deploy.md": deploy, "rebase.md": rebase }));
    const fake = fakeSimilar(left({ kind: "no-model", message: "model file is missing" }));
    const result = await runPreview(fixture.repo, optionsOf(fixture, { find: fake.find }));
    expect(result).toEqual({
      preview: { context: "", timing: { totalMs: 50, similarMs: 30 } },
      problems: ["no similar notes, because model file is missing. Run `zambil index`."],
    });
  });

  test("reports a failed error without the index command", async () => {
    const fixture = await setup(() => ({ "deploy.md": deploy }));
    const fake = fakeSimilar(left({ kind: "failed", message: "search crashed" }));
    const result = await runPreview(fixture.repo, optionsOf(fixture, { find: fake.find }));
    expect(result).toEqual({
      preview: { context: "", timing: { totalMs: 50, similarMs: 30 } },
      problems: ["no similar notes, because search crashed."],
    });
  });

  test("puts the given index command into a no-model problem", async () => {
    const fixture = await setup(() => ({ "deploy.md": deploy }));
    const fake = fakeSimilar(left({ kind: "no-model", message: "model missing" }));
    const result = await runPreview(
      fixture.repo,
      optionsOf(fixture, { find: fake.find, extra: { indexCommand: "zambil index --all" } }),
    );
    expect(result).toEqual({
      preview: { context: "", timing: { totalMs: 50, similarMs: 30 } },
      problems: ["no similar notes, because model missing. Run `zambil index --all`."],
    });
  });

  test("reports one note that is not in the index, with singular is", async () => {
    const fixture = await setup(() => ({ "rebase.md": rebase }));
    const fake = fakeSimilar(right({ matches: [], skipped: 1 }));
    const result = await runPreview(fixture.repo, optionsOf(fixture, { find: fake.find }));
    expect(result).toEqual({
      preview: { context: "", timing: { totalMs: 50, similarMs: 30 } },
      problems: [
        "1 description, trigger or name is not in the index, so the similarity match did not score them. Run `zambil index`.",
      ],
    });
  });

  test("reports several notes that are not in the index, with plural are", async () => {
    const fixture = await setup(() => ({ "rebase.md": rebase }));
    const fake = fakeSimilar(right({ matches: [], skipped: 3 }));
    const result = await runPreview(fixture.repo, optionsOf(fixture, { find: fake.find }));
    expect(result).toEqual({
      preview: { context: "", timing: { totalMs: 50, similarMs: 30 } },
      problems: [
        "3 descriptions, triggers and names are not in the index, so the similarity match did not score them. Run `zambil index`.",
      ],
    });
  });

  test("reports no problem when no search text was skipped", async () => {
    const fixture = await setup(() => ({ "rebase.md": rebase }));
    const fake = fakeSimilar(right({ matches: [], skipped: 0 }));
    const result = await runPreview(fixture.repo, optionsOf(fixture, { find: fake.find }));
    expect(result).toEqual({
      preview: { context: "", timing: { totalMs: 50, similarMs: 30 } },
      problems: [],
    });
  });

  test("times the whole run minus the session-start step, and the similarity match alone", async () => {
    const fixture = await setup(() => ({ "rebase.md": rebase }));
    const fake = fakeSimilar(noMatches);
    const result = await runPreview(fixture.repo, optionsOf(fixture, { find: fake.find }));
    expect(result).toEqual({
      preview: { context: "", timing: { totalMs: 50, similarMs: 30 } },
      problems: [],
    });
  });

  test("reads the clock five times: around the session start, around findSimilar, then after the answer", async () => {
    const fixture = await setup(() => ({ "rebase.md": rebase }));
    const log: string[] = [];
    const fake = fakeSimilar(noMatches, { log });
    await runPreview(
      fixture.repo,
      optionsOf(fixture, {
        find: fake.find,
        extra: { clock: clockOf([100, 110, 115, 145, 150], { log }) },
      }),
    );
    expect(log).toEqual(["clock", "clock", "clock", "find", "clock", "clock"]);
  });

  test("times from the given start with its own readings", async () => {
    const fixture = await setup(() => ({ "rebase.md": rebase }));
    const fake = fakeSimilar(noMatches);
    const result = await runPreview(
      fixture.repo,
      optionsOf(fixture, {
        find: fake.find,
        extra: {
          clock: clockOf([1000, 1400, 1500, 1550, 1900]),
          startMs: 1000,
        },
      }),
    );
    expect(result).toEqual({
      preview: { context: "", timing: { totalMs: 500, similarMs: 50 } },
      problems: [],
    });
  });

  test("calls findSimilar once for a prompt with no letters", async () => {
    const fixture = await setup(() => ({ "rebase.md": rebase }));
    const fake = fakeSimilar(noMatches);
    await runPreview(
      fixture.repo,
      optionsOf(fixture, { find: fake.find, extra: { prompt: "  42 ?? " } }),
    );
    expect(fake.calls).toStrictEqual([
      { prompt: "  42 ?? ", now, environment: fixture.environment, inContext: {} },
    ]);
  });

  test("writes no file under the repo, the folder or the home folder", async () => {
    const fixture = await setup(() => ({ "rebase.md": rebase }));
    const before = (await readdir(fixture.base, { recursive: true })).sort();
    const fake = fakeSimilar(noMatches);
    await runPreview(fixture.repo, optionsOf(fixture, { find: fake.find }));
    const after = (await readdir(fixture.base, { recursive: true })).sort();
    expect(after).toEqual(before);
  });
});
