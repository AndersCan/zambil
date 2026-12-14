import { describe, expect, test } from "vite-plus/test";
import { findMarkdownLinks } from "./find-markdown-links.ts";
import { loadRepo } from "../repo/load-repo.ts";
import { memoryRepoFiles } from "../repo/memory-repo-files.ts";

function linksIn(text: string) {
  const root = "/repo";
  const files = memoryRepoFiles(root, {
    "Sub/host.md": "host\n",
    "Sub/other.md": "other\n",
  });
  const loaded = loadRepo(root, { files });
  if (!loaded.ok) throw loaded.error;
  return findMarkdownLinks(text, { notePath: "Sub/host.md", repo: loaded.value });
}

describe("findMarkdownLinks with backslash escapes in the destination", () => {
  test("unescapes an escaped < in an angle destination", () => {
    const links = linksIn(String.raw`[a](<Sub/other\<.md>) [b](<Sub/x.md>)`);
    expect(links.map((link) => link.target.name)).toEqual(["other<", "x"]);
  });

  test("keeps a backslash before a non-punctuation character", () => {
    const links = linksIn(String.raw`[d](<Sub/a\b.md>)`);
    expect(links.map((link) => link.target.name)).toEqual([String.raw`a\b`]);
  });
});
