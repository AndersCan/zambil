import { describe, expect, test } from "vite-plus/test";
import { findMarkdownLinks, type MarkdownLinkOptions } from "./find-markdown-links.ts";
import { loadRepo } from "../repo/load-repo.ts";
import { memoryRepoFiles } from "../repo/memory-repo-files.ts";
import { rewriteLinks } from "../links/rewrite-links.ts";

function optionsFor(files: Record<string, string>): MarkdownLinkOptions {
  const root = "/repo";
  const loaded = loadRepo(root, { files: memoryRepoFiles(root, files) });
  if (!loaded.ok) throw loaded.error;
  return { notePath: "Sub/host.md", repo: loaded.value };
}

function namesIn(text: string, files: Record<string, string>): string[] {
  const links = findMarkdownLinks(text, optionsFor(files));
  return links.map((link) => link.target.name);
}

describe("findMarkdownLinks with backslash escapes", () => {
  test("an escaped > in an angle destination is a literal >", () => {
    const names = namesIn(String.raw`[a](<Sub/x\>y.md>)`, {
      "Sub/host.md": "host\n",
      "Sub/x>y.md": "xy\n",
    });
    expect(names).toEqual(["x>y"]);
  });

  test("an escaped % is a literal %, not the start of an encoded character", () => {
    const files = {
      "Sub/host.md": "host\n",
      "Sub/a b.md": "space\n",
      "Sub/a%20b.md": "percent\n",
    };
    expect(namesIn(String.raw`[a](Sub/a\%20b.md)`, files)).toEqual(["a%20b"]);
  });

  test("a plain percent-encoded space still decodes to a space", () => {
    const files = {
      "Sub/host.md": "host\n",
      "Sub/a b.md": "space\n",
      "Sub/a%20b.md": "percent\n",
    };
    expect(namesIn("[a](Sub/a%20b.md)", files)).toEqual(["a b"]);
  });

  test("a rewritten angle destination with # resolves back to the new name", () => {
    const files = { "Sub/host.md": "host\n", "Sub/old.md": "old\n" };
    const options = optionsFor(files);
    const rewritten = rewriteLinks("[x](<old.md>)", { from: "old", to: "a#b", markdown: options });
    expect(findMarkdownLinks(rewritten, options).map((link) => link.target.name)).toEqual(["a#b"]);
  });

  test("a rewritten angle destination with > resolves back to the new name", () => {
    const files = { "Sub/host.md": "host\n", "Sub/old.md": "old\n" };
    const options = optionsFor(files);
    const rewritten = rewriteLinks("[x](<old.md>)", { from: "old", to: "a>b", markdown: options });
    expect(findMarkdownLinks(rewritten, options).map((link) => link.target.name)).toEqual(["a>b"]);
  });
});
