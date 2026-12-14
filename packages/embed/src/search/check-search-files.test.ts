import { describe, expect, test } from "vite-plus/test";
import type { SearchFilesDisk } from "./check-search-files.ts";
import { checkSearchFiles } from "./check-search-files.ts";
import { join } from "node:path";
import { loadRepo } from "@zambil/core/load-repo";
import { memoryRepoFiles } from "@zambil/core/memory-repo-files";
import { modelFilePath } from "../model/fetch-model.ts";
import { noteIndexPath } from "../index/note-index-file.ts";
import { searchModel } from "../model/search-model.ts";

describe("checkSearchFiles", () => {
  test("reports a missing model, then the descriptions that the index lacks", async () => {
    const root = "/repo";
    const repo = loadRepo(root, {
      files: memoryRepoFiles(root, {
        "a.md": "---\ndescription: Pay with a card\n---\nA.\n",
        "b.md": "---\ndescription: Ship an order\n---\nB.\n",
      }),
    });
    if (!repo.ok) throw new Error(repo.error.kind);
    const cacheHome = "/cache";
    const environment = { home: "/home/ada", workingFolder: "/", cacheHome };
    const cacheFolder = join(cacheHome, "zambil");
    const weights = modelFilePath(searchModel, { file: searchModel.weights, cacheFolder });
    const vocabulary = modelFilePath(searchModel, { file: searchModel.vocabulary, cacheFolder });
    const modelFolder = join(weights, "..");
    const indexPath = noteIndexPath(root, { cacheFolder });

    const sizes = new Map<string, number>();
    const vectors = new Map<string, Float32Array>();
    const disk: SearchFilesDisk = {
      fileSize: (path) => Promise.resolve(sizes.get(path)),
      readIndex: (indexRoot, options) => ({
        modelKey: options.modelKey,
        root: indexRoot,
        vectors,
      }),
    };

    const before = await checkSearchFiles(repo.value, { environment, disk });
    sizes.set(weights, searchModel.weights.bytes);
    sizes.set(vocabulary, searchModel.vocabulary.bytes);
    vectors.set("Pay with a card", new Float32Array([1, 0]));
    vectors.set("a", new Float32Array([1, 0]));
    const after = await checkSearchFiles(repo.value, { environment, disk });

    const shared = { modelFolder, indexPath, texts: 4 };
    expect({ before, after }).toEqual({
      before: { ...shared, model: "missing", unindexed: 4 },
      after: { ...shared, model: "ready", unindexed: 2 },
    });
  });
});
