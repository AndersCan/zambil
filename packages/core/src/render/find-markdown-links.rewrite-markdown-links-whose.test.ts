import { describe, expect, test } from "vite-plus/test";
import { findMarkdownLinks } from "./find-markdown-links.ts";
import { rewriteLinks } from "../links/rewrite-links.ts";
import { loadRepo } from "../repo/load-repo.ts";
import { writeTestRepo } from "../repo/write-test-repo.ts";

async function repoWithNotes() {
  const root = await writeTestRepo({
    "ops/guide.md": "guide\n",
    "ops/old.md": "old\n",
  });
  const loaded = loadRepo(root);
  if (!loaded.ok) throw loaded.error;
  return loaded.value;
}

describe("findMarkdownLinks with spaces around the destination", () => {
  test("finds a link padded with spaces inside its parentheses", async () => {
    const repo = await repoWithNotes();
    const links = findMarkdownLinks("See [x]( old.md ).", { notePath: "ops/guide.md", repo });
    expect(links.map((link) => link.target.name)).toEqual(["old"]);
  });

  test("finds a link with a space before its closing parenthesis", async () => {
    const repo = await repoWithNotes();
    const links = findMarkdownLinks("See [x](old.md ).", { notePath: "ops/guide.md", repo });
    expect(links.map((link) => link.target.name)).toEqual(["old"]);
  });
});

describe("rewriteLinks with spaces around the destination", () => {
  const options = { from: "old", to: "new" };

  test("rewrites a destination padded with spaces inside its parentheses", async () => {
    const repo = await repoWithNotes();
    const text = "See [x]( old.md ).\n";
    expect(rewriteLinks(text, { ...options, markdown: { notePath: "ops/guide.md", repo } })).toBe(
      "See [x]( new.md ).\n",
    );
  });

  test("rewrites a destination with a space before its closing parenthesis", async () => {
    const repo = await repoWithNotes();
    const text = "See [x](old.md ).\n";
    expect(rewriteLinks(text, { ...options, markdown: { notePath: "ops/guide.md", repo } })).toBe(
      "See [x](new.md ).\n",
    );
  });
});
