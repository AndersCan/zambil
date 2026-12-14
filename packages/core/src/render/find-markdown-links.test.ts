import { describe, expect, test } from "vite-plus/test";
import { findMarkdownLinks } from "./find-markdown-links.ts";
import { loadRepo } from "../repo/load-repo.ts";
import { memoryRepoFiles } from "../repo/memory-repo-files.ts";

function linksIn(text: string) {
  const root = "/repo";
  const files = memoryRepoFiles(root, {
    "Sub/host.md": "host\n",
    "Sub/other.md": "other\n",
    "Sub/with (paren).md": "paren\n",
    "Sub/Ticket 1.md": "ticket\n",
  });
  const loaded = loadRepo(root, { files });
  if (!loaded.ok) throw loaded.error;
  return findMarkdownLinks(text, { notePath: "Sub/host.md", repo: loaded.value });
}

describe("findMarkdownLinks with parentheses in the destination", () => {
  test("resolves an encoded parenthesis in a note name", () => {
    const links = linksIn("see [p](Sub/with%20(paren).md)");
    expect(links.map((link) => link.target.name)).toEqual(["with (paren)"]);
  });

  test("resolves a destination with nested balanced parentheses", () => {
    const links = linksIn("see [p](Sub/a(b(c)).md)");
    expect(links.map((link) => link.target.name)).toEqual(["a(b(c))"]);
  });

  test("resolves a destination nested five parentheses deep", () => {
    const links = linksIn("see [p](Sub/a(b(c(d(e)))).md)");
    expect(links.map((link) => link.target.name)).toEqual(["a(b(c(d(e))))"]);
  });

  test("ends a run of ten thousand unbalanced opening parentheses without finding a link", () => {
    const openings = "(".repeat(10000);
    const links = linksIn(`see [p](Sub/${openings}.md)`);
    expect(links).toEqual([]);
  });

  test("scans a line of fifty thousand unclosed link heads in linear time", () => {
    const links = linksIn("[a](".repeat(50000));
    expect(links).toEqual([]);
  });

  test("finds fifty thousand links on one line in linear time", () => {
    const links = linksIn("[a](Sub/host.md) ".repeat(50000));
    expect(links).toHaveLength(50000);
  });

  test("still resolves an angle-bracketed destination", () => {
    const links = linksIn("see [p](<Sub/with (paren).md>)");
    expect(links.map((link) => link.target.name)).toEqual(["with (paren)"]);
  });

  test("ends an angle destination at a < after an escaped backslash", () => {
    const links = linksIn(String.raw`[a](<x\\<Sub/other.md>) [b](<Sub/other.md>)`);
    expect(links.map((link) => link.raw)).toEqual(["[b](<Sub/other.md>)"]);
  });

  test("keeps a < escaped by an odd run of backslashes inside the destination", () => {
    const links = linksIn(String.raw`[a](<Sub/oth\\\<er.md>)`);
    expect(links.map((link) => link.raw)).toEqual([String.raw`[a](<Sub/oth\\\<er.md>)`]);
  });

  test("keeps a < escaped by one backslash inside the destination", () => {
    const links = linksIn(String.raw`[a](<Sub/oth\<er.md>) [b](<Sub/other.md>)`);
    expect(links.map((link) => link.raw)).toEqual([
      String.raw`[a](<Sub/oth\<er.md>)`,
      "[b](<Sub/other.md>)",
    ]);
  });

  test("ends an angle destination at a > even after an escaped backslash", () => {
    const links = linksIn(String.raw`[a](<Sub/host.md\>) [b](<Sub/other.md>)`);
    expect(links.map((link) => link.raw)).toEqual(["[b](<Sub/other.md>)"]);
  });

  test("keeps a stray angle opener from hiding a later valid link", () => {
    const text = "[a](<x) [b](<Sub/other.md>)";
    const links = linksIn(text);
    expect(links.map((link) => link.raw)).toEqual(["[b](<Sub/other.md>)"]);
    expect(links.map((link) => [link.start, link.end])).toEqual([
      [text.indexOf("[b]"), text.length],
    ]);
  });

  test("ends an angle destination at a newline without a closing bracket", () => {
    const links = linksIn("[a](<Sub/host.md\n[b](Sub/other.md)");
    expect(links.map((link) => link.raw)).toEqual(["[b](Sub/other.md)"]);
  });

  test("still resolves a plain destination", () => {
    const links = linksIn("see [t](Sub/Ticket%201.md)");
    expect(links.map((link) => link.target.name)).toEqual(["Ticket 1"]);
  });

  test("ignores a destination with a scheme, an absolute path, another host, or no path", () => {
    const texts = [
      "[a](https://x.example/Sub/host.md)",
      "[a](/Sub/host.md)",
      "[a](//x.example/Sub/host.md)",
      "[a](<#top>)",
    ];
    const found = texts.map((text) => linksIn(text));
    expect(found.map((links) => links.length)).toEqual([0, 0, 0, 0]);
  });
});
