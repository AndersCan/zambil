import { caseLabel, matchCases, noMatchCases, proseRepo } from "../measure/prose-cases.ts";
import { describe, expect, test } from "vite-plus/test";
import { cacheFolder } from "../model/cache-folder.ts";
import { indexNotes } from "../index/index-notes.ts";
import { join } from "node:path";
import { loadRepo } from "@zambil/core/load-repo";
import { memoryRepoFiles } from "@zambil/core/memory-repo-files";
import { memoryIndexDisks } from "../index/memory-index-disks.ts";
import { openEmbedder } from "../embed/open-embedder.ts";
import { readMeasureEnvironment } from "../measure/config.ts";
import { searchModel } from "../model/search-model.ts";
import { searchNotes } from "./search-notes.ts";

async function openSearchModel() {
  const models = cacheFolder(readMeasureEnvironment());
  const embedder = await openEmbedder(searchModel, {
    cacheFolder: models,
    report: () => {},
    download: "allow",
  });
  if (!embedder.ok) throw new Error(embedder.error);
  return embedder.value;
}

describe("searchNotes", () => {
  test(
    'finds 66 of the 107 expected notes on 55 notes, "iterating" included, with 28 known false matches',
    { timeout: 120_000 },
    async () => {
      const repo = loadRepo(proseRepo);
      if (!repo.ok) throw new Error(repo.error.message);
      const embedder = await openSearchModel();
      const disks = memoryIndexDisks();
      const emptyCache = "/cache";
      const indexed = await indexNotes(repo.value, {
        embedder,
        cacheFolder: emptyCache,
        removedTexts: "drop",
        indexDisk: disks.indexDisk,
        lockDisk: disks.lockDisk,
      });
      if (!indexed.ok) throw new Error(indexed.error);
      const found: string[] = [];
      const falseMatches: string[] = [];
      const options = {
        embedder,
        now: new Date(),
        cacheFolder: emptyCache,
        indexDisk: disks.indexDisk,
      };
      const cases = [...matchCases, ...noMatchCases];
      const results = await Promise.all(
        cases.map((proseCase) => searchNotes(repo.value, { ...options, text: proseCase.query })),
      );
      for (const [position, result] of results.entries()) {
        const proseCase = cases[position] ?? { query: "", expected: [] };
        if (!result.ok) throw new Error(result.error);
        for (const match of result.value.matches) {
          const isExpected = proseCase.expected.includes(match.note.name);
          const label = caseLabel(proseCase.query);
          if (isExpected) found.push(label);
          else falseMatches.push(`${label} -> ${match.note.name}`);
        }
      }
      expect({
        found: found.length,
        findsIterating: found.includes("iterating"),
        // two notes of one prompt score 0.0005 apart, and their order differs between machines
        falseMatches: falseMatches.toSorted(),
      }).toEqual({
        found: 66,
        findsIterating: true,
        falseMatches: [
          "my branch is behind main -> branches",
          "describe my changes for git -> branches",
          "install the dependencies of a Python script -> dependencies",
          "the server is slow, find out why -> web-performance",
          "where do I keep the database password -> backups",
          "print what the service does so I can debug it -> monitoring",
          "In src/cart/total.ts the function sums the prices with a while loop and a manual index counter. Rewrite it so that it iterates over the items in a cleaner way, keep the same behaviour, and run the tests afterwards. -> counter",
          "I opened a PR yesterday, but main moved on and GitHub now says that my branch is out of date and has conflicts in package.json. Bring my branch up to date with main and sort out the conflicts so that CI runs again. -> branches",
          "The function in utils.ts is called doStuff and its arguments are a, b and c. Rename them so that the code says what they do. -> counter",
          "squash my last three commits and put them on top of the latest main -> git-bisect",
          "squash my last three commits and put them on top of the latest main -> commit-messages",
          "write a good commit message for these changes -> git-bisect",
          "cut a new release of the package -> dependencies",
          "We cannot tell which request failed in the logs. Add a request id to every log line of the api service and log the start and end of each request. -> rate-limiting",
          "the tests in cart.spec.ts pass on my machine but fail every third run in CI -> unit-tests",
          "write up what happened during yesterday's outage -> time-off",
          "how do I submit my hotel receipt from the conference? -> commit-messages",
          "where can I see the stack trace of the error that the customer hit? -> incident-reports",
          "Explain what this repository does and how its folders are organised. I am new to the project. -> pantry",
          "Explain what this repository does and how its folders are organised. I am new to the project. -> lighthouse",
          "Explain what this repository does and how its folders are organised. I am new to the project. -> counter",
          "Draw a diagram of how the order service talks to the payment service and the stock service. -> ferry",
          "Write a cover letter for a job as a nurse at the city hospital. I have five years of experience in the emergency room. -> incident-reports",
          "Set up a GitHub Actions workflow that runs the linter on each pull request. -> pull-requests",
          "Set up a GitHub Actions workflow that runs the linter on each pull request. -> code-review",
          "Convert this JavaScript file to TypeScript and add the types. -> for-loops",
          "Read the spec in docs/checkout.md and implement the coupon field on the checkout page. Coupons are validated by the existing /coupons endpoint. Show an inline message when a coupon is invalid, and update the total when it is valid. -> input-validation",
          "who designed the lighthouse of Alexandria? -> lighthouse",
        ].toSorted(),
      });
    },
  );

  test(
    "finds a note by its name or alias in a task prompt, with no trigger, and no note for an unrelated prompt",
    { timeout: 120_000 },
    async () => {
      const description = 'What "counter" means, the file src/tally.ts in the repository xyz.';
      const root = "/repo";
      const files = memoryRepoFiles(root, {
        "counter.md": `---\ndescription: ${description}\naliases: [tally]\n---\n`,
      });
      const repo = loadRepo(root, { files });
      if (!repo.ok) throw new Error(repo.error.message);
      const embedder = await openSearchModel();
      const counterIndex = "/cache";
      const { indexDisk } = memoryIndexDisks();
      const prompts = [
        "I want to increase my counter by 5",
        "increase the counter",
        "What is the capital of France?",
        "fix the failing login test",
      ];
      const results = await Promise.all(
        prompts.map((text) =>
          searchNotes(repo.value, {
            embedder,
            now: new Date(),
            cacheFolder: counterIndex,
            text,
            indexDisk,
          }),
        ),
      );
      const found = results.map((result) =>
        result.ok ? result.value.matches.map((match) => match.note.name) : result.error,
      );
      expect(found).toEqual([["counter"], ["counter"], [], []]);
    },
  );

  test(
    "finds a note for a question at the end of a long pasted log",
    { timeout: 120_000 },
    async () => {
      const root = "/repo";
      const files = memoryRepoFiles(root, {
        "blog.md": "---\ndescription: How to deploy the blog.\n---\n",
      });
      const repo = loadRepo(root, { files });
      if (!repo.ok) throw new Error(repo.error.message);
      const embedder = await openSearchModel();
      const { indexDisk } = memoryIndexDisks();
      const log = Array.from({ length: 40 }, (_, line) => {
        const second = String(line).padStart(2, "0");
        return `2026-12-08T10:00:${second} ERROR worker-${line} timeout after 30s`;
      }).join("\n");
      const text = `${log}\nhow do I deploy the blog?`;
      const result = await searchNotes(repo.value, {
        embedder,
        now: new Date(),
        cacheFolder: "/cache",
        text,
        indexDisk,
      });
      expect(
        result.ok ? result.value.matches.map((match) => match.note.name) : result.error,
      ).toEqual(["blog"]);
    },
  );

  test(
    "finds a note through a trigger when its description scores under the threshold",
    { timeout: 120_000 },
    async () => {
      const description = "description: How to open a pull request and write its description.";
      const triggers = "triggers: [open a PR, create a pull request]";
      const root = "/repo";
      const files = memoryRepoFiles(root, {
        "plain/pull-requests.md": `---\n${description}\n---\n`,
        "with-triggers/pull-requests.md": `---\n${description}\n${triggers}\n---\n`,
      });
      const embedder = await openSearchModel();
      const { indexDisk } = memoryIndexDisks();
      async function matches(folder: string) {
        const repo = loadRepo(join(root, folder), { files });
        if (!repo.ok) throw new Error(repo.error.message);
        const text = "open a PR for this";
        const result = await searchNotes(repo.value, {
          embedder,
          now: new Date(),
          cacheFolder: "/cache",
          text,
          indexDisk,
        });
        return result.ok ? result.value.matches.map((match) => match.note.path) : result.error;
      }
      expect({
        plain: await matches("plain"),
        withTriggers: await matches("with-triggers"),
      }).toEqual({ plain: [], withTriggers: ["pull-requests.md"] });
    },
  );
});
