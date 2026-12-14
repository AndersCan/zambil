import { describe, expect, test } from "vite-plus/test";
import type { Embedder } from "../embed/open-embedder.ts";
import { indexNotes } from "./index-notes.ts";
import { loadRepo } from "@zambil/core/load-repo";
import { memoryRepoFiles } from "@zambil/core/memory-repo-files";
import { memoryIndexDisks } from "./memory-index-disks.ts";
import { readNoteIndex } from "./note-index-file.ts";
import { right } from "@zambil/core/either";

/** Gives each text a vector of its length, so a test can tell the vectors apart. */
const lengthEmbedder: Embedder = {
  modelKey: "length@1",
  embed: (texts) => Promise.resolve(right(texts.map((text) => Float32Array.of(text.length, 1)))),
};

describe("indexNotes", () => {
  test("embeds only new descriptions and writes to the cache, never to the repo", async () => {
    const deploy = "---\ndescription: How to deploy.\n---\n";
    const files = memoryRepoFiles("/repo", {
      "deploy.md": deploy,
      "git.md": "---\ndescription: Git.\n---\n",
    });
    const cacheFolder = "/cache";
    const disks = memoryIndexDisks();
    function repoTexts(): string[] {
      return ["deploy.md", "git.md"].map((name) => {
        const text = files.io.readText(`/repo/${name}`);
        return text.ok ? text.value : String(text.error);
      });
    }
    async function index() {
      const repo = loadRepo("/repo", { files });
      if (!repo.ok) throw new Error(repo.error.message);
      const summary = await indexNotes(repo.value, {
        embedder: lengthEmbedder,
        cacheFolder,
        removedTexts: "drop",
        indexDisk: disks.indexDisk,
        lockDisk: disks.lockDisk,
      });
      return summary.ok ? [summary.value.texts, summary.value.embedded] : summary.error;
    }
    const first = await index();
    files.io.writeText("/repo/git.md", "---\ndescription: How to use git.\n---\n");
    const repoAfterEdit = repoTexts();
    const second = await index();
    const repoAfterIndexing = repoTexts();
    const vectors = readNoteIndex("/repo", {
      cacheFolder,
      modelKey: "length@1",
      disk: disks.indexDisk,
    }).vectors;
    const indexed = [...vectors].map(([description, vector]) => [description, [...vector]]);
    const other = readNoteIndex("/repo", {
      cacheFolder,
      modelKey: "other@1",
      disk: disks.indexDisk,
    }).vectors.size;
    expect({
      first,
      second,
      indexed,
      other,
      deploy: repoAfterIndexing[0],
      repo: repoAfterIndexing,
      repoChangedByIndexing: repoAfterIndexing.some(
        (text, position) => text !== repoAfterEdit[position],
      ),
    }).toEqual({
      first: [4, 4],
      second: [4, 1],
      indexed: [
        ["How to deploy.", [14, 1]],
        ["deploy", [6, 1]],
        ["How to use git.", [15, 1]],
        ["git", [3, 1]],
      ],
      other: 0,
      deploy,
      repo: [deploy, "---\ndescription: How to use git.\n---\n"],
      repoChangedByIndexing: false,
    });
  });
});
