import { describe, expect, test } from "vite-plus/test";
import type { FindSimilar, RunPreviewOptions } from "./run-preview.ts";
import { left, right } from "@zambil/core/either";
import type { ConfigurationRepo } from "@zambil/core/configuration-repo";
import { loadRepo } from "@zambil/core/load-repo";
import { memoryRepoFiles } from "@zambil/core/memory-repo-files";
import type { ProjectPlaceFiles } from "@zambil/core/project-place";
import { runPreview } from "./run-preview.ts";

const now = new Date(2026, 10, 27, 9, 0);
const folder = "/work/app";
const home = "/home/me";

function repoWith(files: Record<string, string>): ConfigurationRepo {
  const loaded = loadRepo("/repo", { files: memoryRepoFiles("/repo", files) });
  if (!loaded.ok) throw new Error("repo did not load");
  return loaded.value;
}

/** An in-memory project folder with no `.git` entry and no files, so the place is the folder's own name. */
const placeFiles: ProjectPlaceFiles = {
  lstat: () => undefined,
  readText: () => {
    throw new Error("no file");
  },
  realpath: (path) => path,
};

function clockOf(readings: number[]): () => number {
  let next = 0;
  return () => readings[next++] ?? Number.NaN;
}

function optionsWith(findSimilar: FindSimilar, extra: Partial<RunPreviewOptions> = {}) {
  const options: RunPreviewOptions = {
    prompt: "deploy notes",
    folder,
    now,
    environment: { home, workingFolder: folder },
    indexCommand: "zambil index",
    clock: clockOf([100, 110, 115, 145, 150]),
    startMs: 90,
    findSimilar,
    placeFiles,
    ...extra,
  };
  return options;
}

const noMatches: FindSimilar = () => Promise.resolve(right({ matches: [], skipped: 0 }));
const rebaseOnly = "---\ndescription: Rebase.\n---\nBody.\n";

describe("runPreview", () => {
  test("adds a prompt note and reports the timing", async () => {
    const repo = repoWith({ "rebase.md": "---\nhooks: prompt\n---\nRebase line.\n" });
    const result = await runPreview(repo, optionsWith(noMatches));
    expect(result.preview.context).toMatch(/Rebase line\./);
    expect(result).toEqual({
      preview: { context: result.preview.context, timing: { totalMs: 50, similarMs: 30 } },
      problems: [],
    });
  });

  test("gives an empty context and no problem when no note applies", async () => {
    const repo = repoWith({ "rebase.md": rebaseOnly });
    const result = await runPreview(repo, optionsWith(noMatches));
    expect(result).toEqual({
      preview: { context: "", timing: { totalMs: 50, similarMs: 30 } },
      problems: [],
    });
  });

  test("passes the similar notes to the prompt answer in match order", async () => {
    const repo = repoWith({
      "alpha.md": "---\ndescription: Alpha.\n---\nAlpha body.\n",
      "beta.md": "---\ndescription: Beta.\n---\nBeta body.\n",
    });
    const beta = repo.notes.find((note) => note.name === "beta");
    const alpha = repo.notes.find((note) => note.name === "alpha");
    if (beta === undefined || alpha === undefined) throw new Error("note missing");
    const findSimilar: FindSimilar = () =>
      Promise.resolve(
        right({
          matches: [
            { note: beta, score: 0.9, matched: { kind: "description", text: "" } },
            { note: alpha, score: 0.1, matched: { kind: "description", text: "" } },
          ],
          skipped: 0,
        }),
      );
    const result = await runPreview(repo, optionsWith(findSimilar));
    expect(result).toEqual({
      preview: {
        context: result.preview.context,
        timing: { totalMs: 50, similarMs: 30 },
      },
      problems: [],
    });
    expect(result.preview.context).toMatch(/beta[\s\S]*alpha/);
  });

  test("reports the no-model error with the given index command", async () => {
    const repo = repoWith({ "rebase.md": rebaseOnly });
    const findSimilar: FindSimilar = () =>
      Promise.resolve(left({ kind: "no-model", message: "model file is missing" }));
    const result = await runPreview(
      repo,
      optionsWith(findSimilar, { indexCommand: "zambil index --all" }),
    );
    expect(result).toEqual({
      preview: { context: "", timing: { totalMs: 50, similarMs: 30 } },
      problems: ["no similar notes, because model file is missing. Run `zambil index --all`."],
    });
  });

  test("reports a failed error without an index command", async () => {
    const repo = repoWith({ "rebase.md": rebaseOnly });
    const findSimilar: FindSimilar = () =>
      Promise.resolve(left({ kind: "failed", message: "crashed" }));
    const result = await runPreview(repo, optionsWith(findSimilar));
    expect(result).toEqual({
      preview: { context: "", timing: { totalMs: 50, similarMs: 30 } },
      problems: ["no similar notes, because crashed."],
    });
  });

  test("reports one skipped search text with is, and several with are", async () => {
    const repo = repoWith({ "rebase.md": rebaseOnly });
    const one = await runPreview(
      repo,
      optionsWith(() => Promise.resolve(right({ matches: [], skipped: 1 }))),
    );
    const many = await runPreview(
      repo,
      optionsWith(() => Promise.resolve(right({ matches: [], skipped: 2 }))),
    );
    expect([one.problems, many.problems]).toEqual([
      [
        "1 description, trigger or name is not in the index, so the similarity match did not score them. Run `zambil index`.",
      ],
      [
        "2 descriptions, triggers and names are not in the index, so the similarity match did not score them. Run `zambil index`.",
      ],
    ]);
  });

  test("times from the given start and skips the session-start readings", async () => {
    const repo = repoWith({ "rebase.md": rebaseOnly });
    const result = await runPreview(
      repo,
      optionsWith(noMatches, { clock: clockOf([1000, 1400, 1500, 1550, 1900]), startMs: 1000 }),
    );
    expect(result).toEqual({
      preview: { context: "", timing: { totalMs: 500, similarMs: 50 } },
      problems: [],
    });
  });
});
