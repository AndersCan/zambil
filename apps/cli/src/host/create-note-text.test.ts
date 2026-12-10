import { describe, expect, test } from "vite-plus/test";
import { left, right } from "@zambil/core/either";
import type { ConfigurationRepo } from "@zambil/core/configuration-repo";
import { createNoteText } from "./create-note-text.ts";
import type { Either } from "@zambil/core/either";
import { join } from "node:path";
import { loadRepo } from "@zambil/core/load-repo";
import { readFileSync } from "node:fs";
import { writeTestRepo } from "@zambil/core/write-test-repo";

const deployPath = "ops/deploy.md";
const deployText = "---\ndescription: How to deploy the web app.\n---\n\nRun `make deploy`.\n";

function fixedNow(): Date {
  return new Date("2026-01-01T00:00:00Z");
}

function reloadFrom(root: string): Either<string, ConfigurationRepo> {
  const loaded = loadRepo(root);
  return loaded.ok ? right(loaded.value) : left(loaded.error.message);
}

describe("createNoteText", () => {
  test("indexes the repo as reloaded after the write, so the new note is in it", async () => {
    const root = await writeTestRepo({ [deployPath]: deployText });
    const seen: string[] = [];
    const result = await createNoteText(
      { folder: "cache", name: "refresh-today", description: "", body: "Body text.\n", hooks: [] },
      {
        reload: () => reloadFrom(root),
        index: (repo) => {
          seen.push(...repo.notes.map((note) => note.path));
          return Promise.resolve(right("skipped"));
        },
        now: fixedNow,
        hint: () => Promise.resolve(undefined),
        warn: () => {},
      },
    );
    expect({ result, seen: seen.includes("cache/refresh-today.md") }).toStrictEqual({
      result: right({ path: "cache/refresh-today.md" }),
      seen: true,
    });
  });

  test("a successful index writes no warning", async () => {
    const root = await writeTestRepo({ [deployPath]: deployText });
    const warnings: string[] = [];
    await createNoteText(
      { folder: "cache", name: "refresh-today", description: "", body: "Body text.\n", hooks: [] },
      {
        reload: () => reloadFrom(root),
        index: () => Promise.resolve(right("skipped")),
        now: fixedNow,
        hint: () => Promise.resolve(undefined),
        warn: (message) => warnings.push(message),
      },
    );
    expect(warnings).toStrictEqual([]);
  });

  test("a description of only spaces and a body without frontmatter saves the body as it is", async () => {
    const root = await writeTestRepo({ [deployPath]: deployText });
    const result = await createNoteText(
      {
        folder: "cache",
        name: "refresh-today",
        description: " \t ",
        body: "Body text.\n",
        hooks: [],
      },
      {
        reload: () => reloadFrom(root),
        index: () => Promise.resolve(right("skipped")),
        now: fixedNow,
        hint: () => Promise.resolve(undefined),
        warn: () => {},
      },
    );
    expect({
      result,
      text: readFileSync(join(root, "cache/refresh-today.md"), "utf8"),
    }).toStrictEqual({
      result: right({ path: "cache/refresh-today.md" }),
      text: "Body text.\n",
    });
  });

  test("a description with frontmatter in the body is refused before the clock is read", async () => {
    const root = await writeTestRepo({ [deployPath]: deployText });
    let clockReads = 0;
    const result = await createNoteText(
      {
        folder: "cache",
        name: "refresh-today",
        description: "Refresh today.",
        body: "---\ndescription: Other.\n---\nBody text.\n",
        hooks: [],
      },
      {
        reload: () => reloadFrom(root),
        index: () => Promise.resolve(right("skipped")),
        now: () => {
          clockReads += 1;
          return fixedNow();
        },
        hint: () => Promise.resolve(undefined),
        warn: () => {},
      },
    );
    expect({ result, clockReads }).toStrictEqual({
      result: left("Give the description in the form or in the frontmatter of the text, not both."),
      clockReads: 0,
    });
  });

  test("a reload failure after the write warns with the path and still gives it", async () => {
    const root = await writeTestRepo({ [deployPath]: deployText });
    let reloads = 0;
    const warnings: string[] = [];
    const result = await createNoteText(
      { folder: "", name: "refresh-today", description: "", body: "Body text.\n", hooks: [] },
      {
        reload: () => {
          reloads += 1;
          return reloads === 1 ? reloadFrom(root) : left("the repo is broken");
        },
        index: () => Promise.resolve(right("skipped")),
        now: fixedNow,
        hint: () => Promise.resolve(undefined),
        warn: (message) => warnings.push(message),
      },
    );
    expect({ result, warnings }).toStrictEqual({
      result: right({ path: "refresh-today.md" }),
      warnings: [
        "refresh-today.md: warning: zambil cannot add the note to the index for similar notes: the repo is broken",
      ],
    });
  });
});
