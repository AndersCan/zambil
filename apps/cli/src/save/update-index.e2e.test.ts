import { describe, expect, test } from "vite-plus/test";
import { mkdtemp } from "node:fs/promises";
import { join } from "node:path";
import { loadRepo } from "@zambil/core/load-repo";
import { left, right } from "@zambil/core/either";
import type { NoteSearch } from "@zambil/embed/open-note-search";
import { tmpdir } from "node:os";
import { updateIndex } from "./update-index.ts";
import { writeTestRepo } from "@zambil/core/write-test-repo";
import { writeTestSearchFiles } from "@zambil/embed/write-test-search-files";

const search: NoteSearch = {
  search: () => Promise.resolve(left("unused")),
  index: () => Promise.resolve(right({ path: "", texts: 0, embedded: 0 })),
};

/** A fake embedder loader that counts how many times the model is opened. */
function countingLoader() {
  const counts = { opened: 0 };
  function loadEmbedder() {
    counts.opened += 1;
    return Promise.resolve({
      openNoteSearch: () => Promise.resolve(right(search)),
    });
  }
  return { counts, loadEmbedder };
}

async function loadedRepo(files: Record<string, string>) {
  const root = await writeTestRepo(files);
  const repo = loadRepo(root);
  if (!repo.ok) throw new Error(repo.error.message);
  return repo.value;
}

describe("updateIndex", () => {
  test("opens the search model through loadEmbedder when the index lacks a text", async () => {
    const repo = await loadedRepo({ "for-loops.md": "---\ndescription: For loops.\n---\n" });
    const cacheHome = await mkdtemp(join(tmpdir(), "zambil-update-index-"));
    const environment = { home: "/home/ada", workingFolder: "/", cacheHome };
    await writeTestSearchFiles(environment, { root: repo.root, texts: [] });
    const { counts, loadEmbedder } = countingLoader();
    const result = await updateIndex(repo, { config: { environment }, loadEmbedder });
    expect({ result, opened: counts.opened }).toEqual({ result: right("updated"), opened: 1 });
  });

  test("does not open the search model when the model is not in the cache", async () => {
    const repo = await loadedRepo({ "for-loops.md": "---\ndescription: For loops.\n---\n" });
    const cacheHome = await mkdtemp(join(tmpdir(), "zambil-update-index-"));
    const environment = { home: "/home/ada", workingFolder: "/", cacheHome };
    const { counts, loadEmbedder } = countingLoader();
    const result = await updateIndex(repo, { config: { environment }, loadEmbedder });
    expect({ result, opened: counts.opened }).toEqual({ result: right("skipped"), opened: 0 });
  });
});
