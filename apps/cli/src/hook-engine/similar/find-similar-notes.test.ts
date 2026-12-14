import { describe, expect, test } from "vite-plus/test";
import { findSimilarNotes, readPrompt, searchableNotes } from "./find-similar-notes.ts";
import { agentWording } from "../context/agent-wording.ts";
import { loadRepo } from "@zambil/core/load-repo";
import { memoryRepoFiles } from "@zambil/core/memory-repo-files";
import { offerKey } from "../session/shown-notes.ts";
import { targetVersion } from "../context/render-block.ts";
describe("readPrompt", () => {
  test("matches text and paths, and skips a slash command and a prompt without a letter", () => {
    const prompts = [
      "iterating",
      "  /compact keep the plan",
      "/review:pr",
      "/work/app/loop.ts: how do I iterate here?",
      "?!",
      "42",
      "",
      "écrire une boucle",
    ];
    expect(prompts.map((prompt) => readPrompt(prompt))).toEqual([
      "text",
      "command",
      "command",
      "text",
      "no-text",
      "no-text",
      "no-text",
      "text",
    ]);
  });
});

/** An embedder whose search cannot open, as a locked model folder would make it. */
function fakeEmbedder() {
  return Promise.resolve({
    openNoteSearch: () => Promise.reject(new Error("the model folder is locked")),
  });
}

describe("findSimilarNotes", () => {
  test("loads nothing for a skipped prompt, and turns a thrown error into an error value", async () => {
    const root = "/repo";
    const repo = loadRepo(root, {
      files: memoryRepoFiles(root, { "for-loops.md": "---\ndescription: For loops.\n---\n" }),
    });
    if (!repo.ok) throw new Error(repo.error.message);
    const environment = { home: "/home/ada", workingFolder: "/", cacheHome: "/home/ada/cache" };
    const now = new Date(2026, 10, 27);
    // A fake embedder that fails to open, so the text prompt reports the failure as an error value.
    const options = { now, environment, loadEmbedder: fakeEmbedder };
    const [command, noText, text] = await Promise.all([
      findSimilarNotes(repo.value, { ...options, prompt: "/clear" }),
      findSimilarNotes(repo.value, { ...options, prompt: "?!" }),
      findSimilarNotes(repo.value, { ...options, prompt: "iterating" }),
    ]);
    expect({ command, noText, text: text.ok ? "matched" : text.error.kind }).toEqual({
      command: { ok: true, value: { matches: [], skipped: 0 } },
      noText: { ok: true, value: { matches: [], skipped: 0 } },
      text: "failed",
    });
  });
});

describe("searchableNotes", () => {
  test("leaves out a SessionStart note, a note that the context holds, and a when-expired helper with no hook", () => {
    const root = "/repo";
    const files = memoryRepoFiles(root, {
      "Deploy.md": "---\ndescription: How to deploy.\n---\nRun make deploy.\n",
      "rebase.md": "---\ndescription: How to rebase.\n---\nRun git rebase.\n",
      "welcome.md": "---\ndescription: Welcome.\nhooks: session-start\n---\nHi.\n",
      "constructor.md": "---\ndescription: How to build a class.\n---\nUse functions.\n",
      "billing.md":
        '---\ndescription: How billing works.\nexpires: 2026-12-31\nwhen-expired: "[[verify billing]]"\n---\nTaxes.\n',
      "check-billing.md":
        "---\ndescription: How to check the billing note.\naliases: [verify billing]\n---\nRead the code.\n",
      "check-deploy.md":
        "---\ndescription: How to check the deploy note.\nhooks: prompt\n---\nRun make status.\n",
      "today.md":
        '---\ndescription: The date.\nexpires: 2026-11-28\nwhen-expired: "[[check-deploy]]"\n---\nFriday.\n',
      "deploy-blog.md":
        '---\ndescription: How to deploy the blog.\nexpires: 2027-06-01\nwhen-expired: "[[deploy-blog]]"\n---\nRun make blog.\n',
    });
    const repo = loadRepo(root, { files });
    if (!repo.ok) throw new Error(repo.error.message);
    const inContext = { deploy: "an older version" };
    const notes = searchableNotes(repo.value, {
      inContext,
      now: new Date(2026, 10, 27),
      place: undefined,
    });
    expect(notes.map((note) => note.name)).toEqual([
      "billing",
      "check-deploy",
      "constructor",
      "deploy-blog",
      "rebase",
      "today",
    ]);
  });

  test("leaves out a note whose offer the context holds, until the note changes", () => {
    const root = "/repo";
    const files = memoryRepoFiles(root, {
      "a.md": "---\ndescription: A.\n---\nOne.\n",
      "b.md": "---\ndescription: B.\n---\nTwo.\n",
    });
    const repo = loadRepo(root, { files });
    if (!repo.ok) throw new Error(repo.error.message);
    const now = new Date(2026, 10, 27);
    const wording = agentWording({ root });
    const current = targetVersion(repo.value, { target: "a", now, wording });
    const inContext = { [offerKey("a")]: current, [offerKey("b")]: "an older version" };
    const notes = searchableNotes(repo.value, { inContext, now, place: undefined });
    expect(notes.map((note) => note.name)).toEqual(["b"]);
  });

  test("leaves out the deploy notes of other projects, so a deploy prompt in a third project gets neither", () => {
    const root = "/repo";
    const files = memoryRepoFiles(root, {
      "deploy-blog.md":
        "---\ndescription: How to deploy the blog.\nprojects: [blog]\n---\nmake blog\n",
      "deploy-webshop.md":
        '---\ndescription: How to deploy the webshop.\npaths: ["~/git/webshop"]\n---\nmake shop\n',
      "deploy-checklist.md":
        "---\ndescription: What to check before any deploy.\n---\nTests pass.\n",
      "blog-start.md":
        "---\ndescription: The blog setup.\nhooks: session-start\nprojects: blog\n---\nHugo.\n",
      "start.md": "---\ndescription: The general setup.\nhooks: session-start\n---\npnpm.\n",
    });
    const repo = loadRepo(root, { files });
    if (!repo.ok) throw new Error(repo.error.message);
    const home = "/home/ada";
    const places = [
      { folder: "/home/ada/git/notes-app", projects: ["notes-app"], home },
      { folder: "/home/ada/git/blog/posts", projects: ["blog", "posts"], home },
      { folder: "/home/ada/git/webshop", projects: ["webshop"], home },
    ];
    const names: string[][] = [];
    for (const place of places) {
      const notes = searchableNotes(repo.value, {
        inContext: {},
        now: new Date(2026, 10, 27),
        place,
      });
      names.push(notes.map((note) => note.name));
    }
    expect(names).toEqual([
      ["deploy-checklist"],
      ["blog-start", "deploy-blog", "deploy-checklist"],
      ["deploy-checklist", "deploy-webshop"],
    ]);
  });
});
