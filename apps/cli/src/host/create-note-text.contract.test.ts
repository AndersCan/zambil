import { describe, expect, test } from "vite-plus/test";
import { existsSync, readFileSync } from "node:fs";
import { left, right } from "@zambil/core/either";
import type { ConfigurationRepo } from "@zambil/core/configuration-repo";
import { createNoteText } from "./create-note-text.ts";
import type { Either } from "@zambil/core/either";
import { join } from "node:path";
import { loadRepo } from "@zambil/core/load-repo";
import { saveNote } from "@zambil/core/save-note";
import { writeTestRepo } from "@zambil/core/write-test-repo";

const newNotePath = "cache/refresh-today.md";
const deployPath = "ops/deploy.md";
const deployText = "---\ndescription: How to deploy the web app.\n---\n\nRun `make deploy`.\n";
const body = "Body text.\n";
const bodyWithFrontmatter = "---\ndescription: Refresh today.\n---\nBody text.\n";

function fixedNow(): Date {
  return new Date("2026-01-01T00:00:00Z");
}

function indexOk() {
  return Promise.resolve(right("skipped" as const));
}

function reloadFrom(root: string): Either<string, ConfigurationRepo> {
  const loaded = loadRepo(root);
  return loaded.ok ? right(loaded.value) : left(loaded.error.message);
}

function loadOrFail(root: string): ConfigurationRepo {
  const loaded = loadRepo(root);
  if (!loaded.ok) {
    throw new Error(`loadRepo failed: ${loaded.error.message}`);
  }
  return loaded.value;
}

describe("createNoteText (contract)", () => {
  test("when the repo fails to load, the result is that message and nothing is written", async () => {
    const root = await writeTestRepo({ [deployPath]: deployText });
    const result = await createNoteText(
      { folder: "cache", name: "refresh-today", description: "Refresh today.", body, hooks: [] },
      {
        reload: () => left("the repo is broken"),
        index: indexOk,
        now: fixedNow,
        hint: () => Promise.resolve(undefined),
        warn: () => {},
      },
    );
    expect({ result, written: existsSync(join(root, newNotePath)) }).toStrictEqual({
      result: left("the repo is broken"),
      written: false,
    });
  });

  test("a description together with frontmatter in the body is refused and nothing is written", async () => {
    const root = await writeTestRepo({ [deployPath]: deployText });
    const result = await createNoteText(
      {
        folder: "cache",
        name: "refresh-today",
        description: "Refresh today.",
        body: bodyWithFrontmatter,
        hooks: [],
      },
      {
        reload: () => reloadFrom(root),
        index: indexOk,
        now: fixedNow,
        hint: () => Promise.resolve(undefined),
        warn: () => {},
      },
    );
    expect({ result, written: existsSync(join(root, newNotePath)) }).toStrictEqual({
      result: left("Give the description in the form or in the frontmatter of the text, not both."),
      written: false,
    });
  });

  test("a description that is only spaces does not conflict with frontmatter in the body", async () => {
    const root = await writeTestRepo({ [deployPath]: deployText });
    const warnings: string[] = [];
    const result = await createNoteText(
      {
        folder: "cache",
        name: "refresh-today",
        description: "   ",
        body: bodyWithFrontmatter,
        hooks: [],
      },
      {
        reload: () => reloadFrom(root),
        index: indexOk,
        now: fixedNow,
        hint: () => Promise.resolve(undefined),
        warn: (message) => warnings.push(message),
      },
    );
    expect({
      result,
      text: readFileSync(join(root, newNotePath), "utf8"),
      warnings,
    }).toStrictEqual({
      result: right({ path: newNotePath }),
      text: "---\ndescription: Refresh today.\n---\n\nBody text.\n",
      warnings: [],
    });
  });

  test("a refusal from saveNote gives its message and writes nothing", async () => {
    const root = await writeTestRepo({ [deployPath]: deployText });
    const refused = saveNote(
      { mode: "create", name: "deploy", folder: "cache", text: body, expiry: { kind: "none" } },
      { repo: loadOrFail(root), now: fixedNow() },
    );
    if (refused.ok) {
      throw new Error("saveNote accepted a name that is already taken");
    }
    const result = await createNoteText(
      { folder: "cache", name: "deploy", description: "", body, hooks: [] },
      {
        reload: () => reloadFrom(root),
        index: indexOk,
        now: fixedNow,
        hint: () => Promise.resolve(undefined),
        warn: () => {},
      },
    );
    expect({
      result,
      writtenNew: existsSync(join(root, "cache/deploy.md")),
      existing: readFileSync(join(root, deployPath), "utf8"),
    }).toStrictEqual({
      result: left(refused.error.message),
      writtenNew: false,
      existing: deployText,
    });
  });

  test("a description and a body save the note with the description as frontmatter and give its path", async () => {
    const root = await writeTestRepo({ [deployPath]: deployText });
    const warnings: string[] = [];
    const result = await createNoteText(
      { folder: "cache", name: "refresh-today", description: "Refresh today.", body, hooks: [] },
      {
        reload: () => reloadFrom(root),
        index: indexOk,
        now: fixedNow,
        hint: () => Promise.resolve(undefined),
        warn: (message) => warnings.push(message),
      },
    );
    expect({
      result,
      text: readFileSync(join(root, newNotePath), "utf8"),
      warnings,
    }).toStrictEqual({
      result: right({ path: newNotePath }),
      text: '---\ndescription: "Refresh today."\n---\n\nBody text.\n',
      warnings: [],
    });
  });

  test("a description that is spaces around the text is trimmed before it is quoted", async () => {
    const root = await writeTestRepo({ [deployPath]: deployText });
    const result = await createNoteText(
      {
        folder: "cache",
        name: "refresh-today",
        description: "  Refresh today.  ",
        body,
        hooks: [],
      },
      {
        reload: () => reloadFrom(root),
        index: indexOk,
        now: fixedNow,
        hint: () => Promise.resolve(undefined),
        warn: () => {},
      },
    );
    expect({
      result,
      text: readFileSync(join(root, newNotePath), "utf8"),
    }).toStrictEqual({
      result: right({ path: newNotePath }),
      text: '---\ndescription: "Refresh today."\n---\n\nBody text.\n',
    });
  });

  test("a description with quotes and a colon is written as a JSON string", async () => {
    const root = await writeTestRepo({ [deployPath]: deployText });
    const result = await createNoteText(
      {
        folder: "cache",
        name: "refresh-today",
        description: 'Use "quotes" and a colon: yes',
        body,
        hooks: [],
      },
      {
        reload: () => reloadFrom(root),
        index: indexOk,
        now: fixedNow,
        hint: () => Promise.resolve(undefined),
        warn: () => {},
      },
    );
    expect({
      result,
      text: readFileSync(join(root, newNotePath), "utf8"),
    }).toStrictEqual({
      result: right({ path: newNotePath }),
      text: '---\ndescription: "Use \\"quotes\\" and a colon: yes"\n---\n\nBody text.\n',
    });
  });

  test("an empty description saves the body as the whole text, with no frontmatter added", async () => {
    const root = await writeTestRepo({ [deployPath]: deployText });
    const result = await createNoteText(
      { folder: "cache", name: "refresh-today", description: "", body, hooks: [] },
      {
        reload: () => reloadFrom(root),
        index: indexOk,
        now: fixedNow,
        hint: () => Promise.resolve(undefined),
        warn: () => {},
      },
    );
    expect({
      result,
      text: readFileSync(join(root, newNotePath), "utf8"),
    }).toStrictEqual({
      result: right({ path: newNotePath }),
      text: "Body text.\n",
    });
  });

  test("an empty folder saves the note at the repo root", async () => {
    const root = await writeTestRepo({ [deployPath]: deployText });
    const result = await createNoteText(
      { folder: "", name: "refresh-today", description: "", body, hooks: [] },
      {
        reload: () => reloadFrom(root),
        index: indexOk,
        now: fixedNow,
        hint: () => Promise.resolve(undefined),
        warn: () => {},
      },
    );
    expect({
      result,
      text: readFileSync(join(root, "refresh-today.md"), "utf8"),
    }).toStrictEqual({
      result: right({ path: "refresh-today.md" }),
      text: "Body text.\n",
    });
  });

  test("the clock is read for the save", async () => {
    const root = await writeTestRepo({ [deployPath]: deployText });
    let clockReads = 0;
    const result = await createNoteText(
      { folder: "cache", name: "refresh-today", description: "", body, hooks: [] },
      {
        reload: () => reloadFrom(root),
        index: indexOk,
        now: () => {
          clockReads += 1;
          return fixedNow();
        },
        hint: () => Promise.resolve(undefined),
        warn: () => {},
      },
    );
    expect({ result, clockRead: clockReads > 0 }).toStrictEqual({
      result: right({ path: newNotePath }),
      clockRead: true,
    });
  });

  test("a reload failure after the write is warned with the note path and the create still succeeds", async () => {
    const root = await writeTestRepo({ [deployPath]: deployText });
    let reloads = 0;
    const warnings: string[] = [];
    const result = await createNoteText(
      { folder: "cache", name: "refresh-today", description: "", body, hooks: [] },
      {
        reload: () => {
          reloads += 1;
          return reloads === 1 ? reloadFrom(root) : left("the repo is broken");
        },
        index: indexOk,
        now: fixedNow,
        hint: () => Promise.resolve(undefined),
        warn: (message) => warnings.push(message),
      },
    );
    expect({
      result,
      text: readFileSync(join(root, newNotePath), "utf8"),
      warnings,
    }).toStrictEqual({
      result: right({ path: newNotePath }),
      text: "Body text.\n",
      warnings: [
        "cache/refresh-today.md: warning: zambil cannot add the note to the index for similar notes: the repo is broken",
      ],
    });
  });

  test("an index failure given as left is warned with its reason and the create still succeeds", async () => {
    const root = await writeTestRepo({ [deployPath]: deployText });
    const warnings: string[] = [];
    const result = await createNoteText(
      { folder: "cache", name: "refresh-today", description: "", body, hooks: [] },
      {
        reload: () => reloadFrom(root),
        index: () => Promise.resolve(left("the embedding model is not loaded")),
        now: fixedNow,
        hint: () => Promise.resolve(undefined),
        warn: (message) => warnings.push(message),
      },
    );
    expect({
      result,
      text: readFileSync(join(root, newNotePath), "utf8"),
      warnings,
    }).toStrictEqual({
      result: right({ path: newNotePath }),
      text: "Body text.\n",
      warnings: [
        "cache/refresh-today.md: warning: zambil cannot add the note to the index for similar notes: the embedding model is not loaded",
      ],
    });
  });

  test("an index promise that rejects is warned with its reason and the create still succeeds", async () => {
    const root = await writeTestRepo({ [deployPath]: deployText });
    const warnings: string[] = [];
    const result = await createNoteText(
      { folder: "cache", name: "refresh-today", description: "", body, hooks: [] },
      {
        reload: () => reloadFrom(root),
        index: () => Promise.reject("the index file is locked"),
        now: fixedNow,
        hint: () => Promise.resolve(undefined),
        warn: (message) => warnings.push(message),
      },
    );
    expect({
      result,
      text: readFileSync(join(root, newNotePath), "utf8"),
      warnings,
    }).toStrictEqual({
      result: right({ path: newNotePath }),
      text: "Body text.\n",
      warnings: [
        "cache/refresh-today.md: warning: zambil cannot add the note to the index for similar notes: the index file is locked",
      ],
    });
  });

  test("a description and hooks save the note with both in its frontmatter, description first, and give its path", async () => {
    const root = await writeTestRepo({ [deployPath]: deployText });
    const warnings: string[] = [];
    const result = await createNoteText(
      {
        folder: "cache",
        name: "refresh-today",
        description: "Refresh today.",
        body,
        hooks: ["session-start", "subagent-start"],
      },
      {
        reload: () => reloadFrom(root),
        index: indexOk,
        now: fixedNow,
        hint: () => Promise.resolve(undefined),
        warn: (message) => warnings.push(message),
      },
    );
    expect({
      result,
      text: readFileSync(join(root, newNotePath), "utf8"),
      warnings,
    }).toStrictEqual({
      result: right({ path: newNotePath }),
      text: '---\ndescription: "Refresh today."\nhooks: ["session-start", "subagent-start"]\n---\n\nBody text.\n',
      warnings: [],
    });
  });

  test("hooks with no description save the note with only the hooks in its frontmatter", async () => {
    const root = await writeTestRepo({ [deployPath]: deployText });
    const warnings: string[] = [];
    const result = await createNoteText(
      { folder: "cache", name: "refresh-today", description: "", body, hooks: ["session-start"] },
      {
        reload: () => reloadFrom(root),
        index: indexOk,
        now: fixedNow,
        hint: () => Promise.resolve(undefined),
        warn: (message) => warnings.push(message),
      },
    );
    expect({
      result,
      text: readFileSync(join(root, newNotePath), "utf8"),
      warnings,
    }).toStrictEqual({
      result: right({ path: newNotePath }),
      text: '---\nhooks: ["session-start"]\n---\n\nBody text.\n',
      warnings: [],
    });
  });

  test("hooks with a body that has its own frontmatter are refused with the hooks message and nothing is written", async () => {
    const root = await writeTestRepo({ [deployPath]: deployText });
    const result = await createNoteText(
      {
        folder: "cache",
        name: "refresh-today",
        description: "",
        body: bodyWithFrontmatter,
        hooks: ["session-start"],
      },
      {
        reload: () => reloadFrom(root),
        index: indexOk,
        now: fixedNow,
        hint: () => Promise.resolve(undefined),
        warn: () => {},
      },
    );
    expect({ result, written: existsSync(join(root, newNotePath)) }).toStrictEqual({
      result: left("Give the hooks in the form or in the frontmatter of the text, not both."),
      written: false,
    });
  });

  test("a failed reload is reported before the hooks refusal, and nothing is written", async () => {
    const root = await writeTestRepo({ [deployPath]: deployText });
    const result = await createNoteText(
      {
        folder: "cache",
        name: "refresh-today",
        description: "",
        body: bodyWithFrontmatter,
        hooks: ["session-start"],
      },
      {
        reload: () => left("the repo is broken"),
        index: indexOk,
        now: fixedNow,
        hint: () => Promise.resolve(undefined),
        warn: () => {},
      },
    );
    expect({ result, written: existsSync(join(root, newNotePath)) }).toStrictEqual({
      result: left("the repo is broken"),
      written: false,
    });
  });
});
