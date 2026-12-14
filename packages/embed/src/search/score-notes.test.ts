import { describe, expect, test } from "vite-plus/test";
import type { Embedder } from "../embed/open-embedder.ts";
import { indexNotes } from "../index/index-notes.ts";
import type { NoteIndexDisk } from "../index/note-index-file.ts";
import { noteIndexPath } from "../index/note-index-file.ts";
import { loadRepo } from "@zambil/core/load-repo";
import { memoryIndexDisks } from "../index/memory-index-disks.ts";
import { memoryRepoFiles } from "@zambil/core/memory-repo-files";
import { right } from "@zambil/core/either";
import { scoreNotes } from "./score-notes.ts";

const topics = ["loop", "git", "deploy"];

/** Puts each text on the axes of the topic words that it holds. */
const topicEmbedder: Embedder = {
  modelKey: "topics@1",
  embed: (texts) => {
    const vectors = texts.map((text) => {
      const axes = topics.map((topic) => (text.includes(topic) ? 1 : 0));
      const length = Math.hypot(...axes) || 1;
      return Float32Array.from(axes, (axis) => axis / length);
    });
    return Promise.resolve(right(vectors));
  },
};

describe("scoreNotes", () => {
  test("checks expiry at query time, so a note that expires after indexing is left out", async () => {
    const root = "/repo";
    const files = memoryRepoFiles(root, {
      "for-loops.md": "---\ndescription: How to write a loop.\nexpires: 2026-12-01\n---\n",
      "loop-style.md": "---\ndescription: Which loop and git style to use.\n---\n",
      "no-description.md": "A loop without a description.\n",
    });
    const repo = loadRepo(root, { files });
    if (!repo.ok) throw new Error(repo.error.message);
    const cacheFolder = "/cache";
    const disks = memoryIndexDisks();
    await indexNotes(repo.value, {
      embedder: topicEmbedder,
      cacheFolder,
      removedTexts: "drop",
      indexDisk: disks.indexDisk,
      lockDisk: disks.lockDisk,
    });
    const options = {
      text: "a loop",
      embedder: topicEmbedder,
      cacheFolder,
      indexDisk: disks.indexDisk,
    };
    const before = await scoreNotes(repo.value, { ...options, now: new Date(2026, 10, 30) });
    const after = await scoreNotes(repo.value, { ...options, now: new Date(2026, 11, 1) });
    function names(result: typeof before) {
      return result.ok
        ? result.value.scores.map((score) => [score.note.name, score.score.toFixed(2)])
        : [];
    }
    expect({ before: names(before), after: names(after) }).toEqual({
      before: [
        ["for-loops", "1.00"],
        ["loop-style", "1.00"],
      ],
      after: [["loop-style", "1.00"]],
    });
  });

  test("scores a note by the best of its description and triggers", async () => {
    const root = "/repo";
    const files = memoryRepoFiles(root, {
      "loops.md": "---\ndescription: How to write a loop.\n---\n",
      "release.md": "---\ndescription: How to cut a release.\ntriggers: [deploy it]\n---\n",
    });
    const repo = loadRepo(root, { files });
    if (!repo.ok) throw new Error(repo.error.message);
    const cacheFolder = "/cache";
    const { indexDisk } = memoryIndexDisks();
    const text = "deploy it now";
    const options = { text, embedder: topicEmbedder, cacheFolder, now: new Date(), indexDisk };
    const scored = await scoreNotes(repo.value, options);
    if (!scored.ok) throw new Error(scored.error);
    const scores = scored.value.scores.map((score) => [score.note.name, score.score.toFixed(2)]);
    expect({ scores, unindexed: scored.value.unindexed }).toEqual({
      scores: [
        ["release", "1.00"],
        ["loops", "0.00"],
      ],
      unindexed: 5,
    });
  });

  test("embeds a description that is not in the index at query time", async () => {
    const root = "/repo";
    const files = memoryRepoFiles(root, { "deploy.md": "---\ndescription: How to deploy.\n---\n" });
    const repo = loadRepo(root, { files });
    if (!repo.ok) throw new Error(repo.error.message);
    const cacheFolder = "/cache";
    const { indexDisk } = memoryIndexDisks();
    const options = {
      text: "deploy it",
      embedder: topicEmbedder,
      cacheFolder,
      now: new Date(),
      indexDisk,
    };
    const scored = await scoreNotes(repo.value, options);
    const scores = scored.ok ? scored.value.scores.map((score) => score.score) : [];
    expect({ scores, unindexed: scored.ok ? scored.value.unindexed : -1 }).toEqual({
      scores: [1],
      unindexed: 2,
    });
  });

  test("embeds at most unindexedLimit descriptions that are not in the index, and leaves out the rest", async () => {
    const root = "/repo";
    const files = memoryRepoFiles(root, {
      "deploy.md": "---\ndescription: How to deploy.\n---\n",
      "deploy-checks.md": "---\ndescription: What to check before a deploy.\n---\n",
      "git-deploy.md": "---\ndescription: How git starts a deploy.\n---\n",
    });
    const repo = loadRepo(root, { files });
    if (!repo.ok) throw new Error(repo.error.message);
    const cacheFolder = "/cache";
    const { indexDisk } = memoryIndexDisks();
    const options = {
      text: "deploy it",
      embedder: topicEmbedder,
      cacheFolder,
      now: new Date(),
      indexDisk,
    };
    const scored = await scoreNotes(repo.value, { ...options, unindexedLimit: 2 });
    if (!scored.ok) throw new Error(scored.error);
    const { scores, unindexed, skipped } = scored.value;
    const names = scores.map((score) => score.note.name);
    expect({ names, unindexed, skipped }).toEqual({
      names: ["deploy-checks", "deploy"],
      unindexed: 6,
      skipped: 4,
    });
  });

  test("leaves out the names before any description when unindexedLimit is reached", async () => {
    const root = "/repo";
    const files = memoryRepoFiles(root, {
      "deploy.md": "---\ndescription: Steps.\n---\n",
      "git.md": "---\ndescription: Rules.\n---\n",
    });
    const repo = loadRepo(root, { files });
    if (!repo.ok) throw new Error(repo.error.message);
    const cacheFolder = "/cache";
    const { indexDisk } = memoryIndexDisks();
    const options = {
      text: "deploy it",
      embedder: topicEmbedder,
      cacheFolder,
      now: new Date(),
      indexDisk,
    };
    const scored = await scoreNotes(repo.value, { ...options, unindexedLimit: 2 });
    if (!scored.ok) throw new Error(scored.error);
    const scores = scored.value.scores.map((score) => [score.note.name, score.score.toFixed(2)]);
    expect({ scores, skipped: scored.value.skipped }).toEqual({
      scores: [
        ["deploy", "0.00"],
        ["git", "0.00"],
      ],
      skipped: 2,
    });
  });
});

/** Whether names and aliases score, which is the default. */
interface NameOptions {
  matchNames?: boolean;
}

describe("scoreNotes index disk", () => {
  test("reads the index of the repo through the injected indexDisk", async () => {
    const root = "/repo";
    const files = memoryRepoFiles(root, { "deploy.md": "---\ndescription: How to deploy.\n---\n" });
    const repo = loadRepo(root, { files });
    if (!repo.ok) throw new Error(repo.error.message);
    const cacheFolder = "/cache";
    const disks = memoryIndexDisks();
    const reads: string[] = [];
    const recording: NoteIndexDisk = {
      ...disks.indexDisk,
      readBytes: (path) => {
        reads.push(path);
        return disks.indexDisk.readBytes(path);
      },
    };
    await scoreNotes(repo.value, {
      text: "deploy it",
      embedder: topicEmbedder,
      cacheFolder,
      now: new Date(),
      indexDisk: recording,
    });
    expect(reads).toEqual([noteIndexPath(root, { cacheFolder })]);
  });
});

describe("scoreNotes and names", () => {
  async function scoresOf(text: string, extra: NameOptions = {}) {
    const root = "/repo";
    const files = memoryRepoFiles(root, {
      "deploy-it.md": "---\ndescription: Steps.\n---\n",
      "ship.md": "---\ndescription: Rules.\naliases: [deploy]\n---\n",
      "other.md": "---\ndescription: Notes.\n---\n",
      "git-deploy-loop.md": "---\ndescription: Many.\n---\n",
      "no-description.md": "Deploy.\n",
    });
    const repo = loadRepo(root, { files });
    if (!repo.ok) throw new Error(repo.error.message);
    const cacheFolder = "/cache";
    const { indexDisk } = memoryIndexDisks();
    const options = {
      text,
      embedder: topicEmbedder,
      cacheFolder,
      now: new Date(),
      indexDisk,
      ...extra,
    };
    const scored = await scoreNotes(repo.value, options);
    if (!scored.ok) throw new Error(scored.error);
    return scored.value.scores.map((score) => [score.note.name, score.score.toFixed(2)]);
  }

  test("a name or an alias scores from minimumNameScore, a lower name score is left out, and a note with no description is not scored by its name", async () => {
    expect(await scoresOf("deploy")).toEqual([
      ["deploy-it", "1.00"],
      ["ship", "1.00"],
      ["git-deploy-loop", "0.00"],
      ["other", "0.00"],
    ]);
  });

  test("scores no name or alias with matchNames: false", async () => {
    const scores = await scoresOf("deploy", { matchNames: false });
    expect(
      scores.toSorted((first, second) => (first[0] ?? "").localeCompare(second[0] ?? "")),
    ).toEqual([
      ["deploy-it", "0.00"],
      ["git-deploy-loop", "0.00"],
      ["other", "0.00"],
      ["ship", "0.00"],
    ]);
  });

  test("reports the text that gave the best score: a name, an alias or a trigger", async () => {
    const root = "/repo";
    const files = memoryRepoFiles(root, {
      "deploy-it.md": "---\ndescription: Steps.\n---\n",
      "ship.md": "---\ndescription: Rules.\naliases: [deploy]\n---\n",
      "release.md": "---\ndescription: How to cut a release.\ntriggers: [deploy it]\n---\n",
      "deploy-notes.md": "---\ndescription: Deploy.\ntriggers: [deploy]\n---\n",
    });
    const repo = loadRepo(root, { files });
    if (!repo.ok) throw new Error(repo.error.message);
    // The index is empty, so every text is embedded now and nothing is written.
    const { indexDisk } = memoryIndexDisks();
    const options = {
      text: "deploy",
      embedder: topicEmbedder,
      cacheFolder: root,
      now: new Date(),
      indexDisk,
    };
    const scored = await scoreNotes(repo.value, options);
    if (!scored.ok) throw new Error(scored.error);
    const found = scored.value.scores.map((score) => ({
      name: score.note.name,
      matched: score.matched,
    }));
    expect(found.toSorted((first, second) => first.name.localeCompare(second.name))).toEqual([
      { name: "deploy-it", matched: { kind: "name", text: "deploy it" } },
      { name: "deploy-notes", matched: { kind: "trigger", text: "deploy" } },
      { name: "release", matched: { kind: "trigger", text: "deploy it" } },
      { name: "ship", matched: { kind: "alias", text: "deploy" } },
    ]);
  });

  test("a note keeps the score of its description when its name scores lower", async () => {
    const root = "/repo";
    const files = memoryRepoFiles(root, {
      "git-deploy.md": "---\ndescription: How to deploy.\n---\n",
    });
    const repo = loadRepo(root, { files });
    if (!repo.ok) throw new Error(repo.error.message);
    const cacheFolder = "/cache";
    const { indexDisk } = memoryIndexDisks();
    const options = {
      text: "deploy",
      embedder: topicEmbedder,
      cacheFolder,
      now: new Date(),
      indexDisk,
    };
    const scored = await scoreNotes(repo.value, options);
    expect(scored.ok ? scored.value.scores.map(({ score }) => score.toFixed(2)) : []).toEqual([
      "1.00",
    ]);
  });

  test("on a tie the description is named before a trigger, and a name before an alias", async () => {
    const root = "/repo";
    const files = memoryRepoFiles(root, {
      "deploy-it.md": "---\ndescription: deploy steps.\ntriggers: [deploy]\n---\n",
      "deploy-notes.md": "---\ntriggers: [deploy]\n---\n",
      "ship.md": "---\ndescription: Rules.\naliases: [deploy, deploy later]\n---\n",
    });
    const repo = loadRepo(root, { files });
    if (!repo.ok) throw new Error(repo.error.message);
    const { indexDisk } = memoryIndexDisks();
    const options = {
      text: "deploy",
      embedder: topicEmbedder,
      cacheFolder: root,
      now: new Date(),
      indexDisk,
    };
    const scored = await scoreNotes(repo.value, options);
    if (!scored.ok) throw new Error(scored.error);
    const found = scored.value.scores.map((score) => ({
      name: score.note.name,
      matched: score.matched,
    }));
    expect(found.toSorted((first, second) => first.name.localeCompare(second.name))).toEqual([
      { name: "deploy-it", matched: { kind: "description", text: "deploy steps." } },
      { name: "deploy-notes", matched: { kind: "trigger", text: "deploy" } },
      { name: "ship", matched: { kind: "alias", text: "deploy" } },
    ]);
  });

  test("keeps a name that scores exactly minimumNameScore, and leaves out one that scores below it", async () => {
    // 0.6 is not a float32 value, so the score is the sum of three float32 parts that add up to 0.6.
    const first = Math.fround(0.6);
    const second = Math.fround(0.6 - first);
    const third = 0.6 - first - second;
    const exactEmbedder: Embedder = {
      modelKey: "exact@1",
      embed: (texts) =>
        Promise.resolve(
          right(
            texts.map((text) =>
              Float32Array.from(
                text === "query" ? [1, 1, 1] : text === "hit" ? [first, second, third] : [0, 0, 0],
              ),
            ),
          ),
        ),
    };
    const root = "/repo";
    const files = memoryRepoFiles(root, {
      "hit.md": "---\ndescription: nothing here\n---\n",
    });
    const repo = loadRepo(root, { files });
    if (!repo.ok) throw new Error(repo.error.message);
    const { indexDisk } = memoryIndexDisks();
    const scored = await scoreNotes(repo.value, {
      text: "query",
      embedder: exactEmbedder,
      cacheFolder: "/cache",
      now: new Date(),
      indexDisk,
    });
    if (!scored.ok) throw new Error(scored.error);
    expect(
      scored.value.scores.map((score) => [score.note.name, score.score.toFixed(2), score.matched]),
    ).toEqual([["hit", "0.60", { kind: "name", text: "hit" }]]);
  });
});
