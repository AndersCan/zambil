import { describe, expect, test } from "vite-plus/test";
import { dirname, join } from "node:path";
import type { FindSimilar, RunPreviewOptions } from "./run-preview.ts";
import type {
  FindSimilarNotesOptions,
  SimilarNotes,
  SimilarNotesError,
} from "../hook-engine/similar/find-similar-notes.ts";
import { right } from "@zambil/core/either";
import { mkdir, mkdtemp, readdir, writeFile } from "node:fs/promises";
import type { ConfigurationRepo } from "@zambil/core/configuration-repo";
import type { Either } from "@zambil/core/either";
import { findProjectPlace } from "@zambil/core/project-place";
import { loadRepo } from "@zambil/core/load-repo";
import { runPreview } from "./run-preview.ts";
import { tmpdir } from "node:os";

const now = new Date(2026, 10, 27, 9, 0);
const scratch = join(tmpdir(), "zambil-test");
const rebase = "---\ndescription: How to rebase.\n---\nRun git rebase.\n";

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

/**
 * Real disk: the run must write no file. The other cases of this file run in memory, in run-preview.contract.test.ts.
 */
describe("runPreview contract, on disk", () => {
  test("writes no file under the repo, the folder or the home folder", async () => {
    const fixture = await setup(() => ({ "rebase.md": rebase }));
    const before = (await readdir(fixture.base, { recursive: true })).sort();
    const fake = fakeSimilar(noMatches);
    await runPreview(fixture.repo, optionsOf(fixture, { find: fake.find }));
    const after = (await readdir(fixture.base, { recursive: true })).sort();
    expect(after).toEqual(before);
  });
});
