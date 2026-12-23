import { describe, expect, test } from "vite-plus/test";
import { findMarkdownLinks } from "./find-markdown-links.ts";
import { loadRepo } from "../repo/load-repo.ts";
import { memoryRepoFiles } from "../repo/memory-repo-files.ts";

function linksIn(text: string) {
  const root = "/repo";
  const files = memoryRepoFiles(root, { "Sub/host.md": "host\n", "Sub/other.md": "other\n" });
  const loaded = loadRepo(root, { files });
  if (!loaded.ok) throw loaded.error;
  return findMarkdownLinks(text, { notePath: "Sub/host.md", repo: loaded.value });
}

describe("findMarkdownLinks with a code span in the label", () => {
  test("skips a link whose label opens a code span that ends after the link", () => {
    expect(linksIn("[a `](other.md)`")).toEqual([]);
  });

  test("keeps a link whose label holds a whole code span", () => {
    expect(linksIn("[`a`](other.md)").map((link) => link.target.name)).toEqual(["other"]);
  });
});
