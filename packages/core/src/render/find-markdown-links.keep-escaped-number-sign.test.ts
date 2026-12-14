import { describe, expect, test } from "vite-plus/test";
import { findMarkdownLinks } from "./find-markdown-links.ts";
import { loadRepo } from "../repo/load-repo.ts";
import { memoryRepoFiles } from "../repo/memory-repo-files.ts";

function linksIn(text: string) {
  const root = "/repo";
  const files = memoryRepoFiles(root, {
    "Sub/host.md": "host\n",
    "Sub/x#y.md": "hash\n",
  });
  const loaded = loadRepo(root, { files });
  if (!loaded.ok) throw loaded.error;
  return findMarkdownLinks(text, { notePath: "Sub/host.md", repo: loaded.value });
}

describe("findMarkdownLinks with an escaped number sign in the destination", () => {
  test("resolves an escaped number sign as part of the note name", () => {
    const links = linksIn(String.raw`[a](<Sub/x\#y.md>)`);
    expect(links.map((link) => link.target.name)).toEqual(["x#y"]);
  });

  test("resolves an escaped number sign in an unbracketed destination", () => {
    const links = linksIn(String.raw`[a](Sub/x\#y.md)`);
    expect(links.map((link) => link.target.name)).toEqual(["x#y"]);
  });

  test("keeps the whole name as the link text when there is no fragment", () => {
    const links = linksIn(String.raw`[a](Sub/x\#y.md)`);
    expect(links.map((link) => link.target.text)).toEqual(["x#y"]);
  });

  test("still treats an unescaped number sign as a fragment", () => {
    const links = linksIn("[a](<Sub/x#y.md>)");
    expect(links.map((link) => link.target.name)).toEqual([]);
  });

  test("treats a number sign after an escaped backslash as a fragment", () => {
    const links = linksIn(String.raw`[a](Sub/x\\#y.md)`);
    expect(links).toEqual([]);
  });
});
