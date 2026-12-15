import { describe, expect, test } from "vite-plus/test";
import { loadRepo } from "../repo/load-repo.ts";
import { memoryRepoFiles } from "../repo/memory-repo-files.ts";
import { parseWikilinkTarget } from "../render/parse-wikilink-target.ts";
import { findValue } from "./find-value.ts";
import type { ValueLines } from "./find-value.ts";

const root = "/repo";
const now = new Date("2026-12-15T12:00:00Z");

const models = ["---", "values: true", "---", "## top", "opus", "## two", "a", "b", ""].join("\n");

function setup(files: Record<string, string>) {
  const memory = memoryRepoFiles(root, files);
  const loaded = loadRepo(root, { files: memory });
  if (!loaded.ok) throw new Error("the memory repo did not load");
  return { ...loaded.value, files: memory };
}

describe("findValue", () => {
  test("a heading of a values note gives its one line of text", () => {
    const repo = setup({ "models.md": models });
    const result = findValue(parseWikilinkTarget("models#top"), { repo, now, cache: new Map() });
    expect(result).toEqual({ kind: "value", text: "opus" });
  });

  test("a heading with two lines of text is invalid", () => {
    const repo = setup({ "models.md": models });
    const result = findValue(parseWikilinkTarget("models#two"), { repo, now, cache: new Map() });
    expect(result).toEqual({
      kind: "invalid",
      reason: `heading "two" has 2 lines; a value is one line of text`,
    });
  });

  test("a heading that is not in the values note is missing, with the section reason", () => {
    const repo = setup({ "models.md": models });
    const result = findValue(parseWikilinkTarget("models#nope"), { repo, now, cache: new Map() });
    expect(result).toEqual({ kind: "missing", reason: `[[models]] has no heading "nope"` });
  });

  test("a whole-note link is other", () => {
    const repo = setup({ "models.md": models });
    const result = findValue(parseWikilinkTarget("models"), { repo, now, cache: new Map() });
    expect(result).toEqual({ kind: "other" });
  });

  test("a heading link to a note that is not a values note is other", () => {
    const plain = "---\ndescription: Plain.\n---\n## top\nopus\n";
    const repo = setup({ "plain.md": plain });
    const result = findValue(parseWikilinkTarget("plain#top"), { repo, now, cache: new Map() });
    expect(result).toEqual({ kind: "other" });
  });

  test("a heading link to a name no note has is other", () => {
    const repo = setup({ "models.md": models });
    const result = findValue(parseWikilinkTarget("ghost#top"), { repo, now, cache: new Map() });
    expect(result).toEqual({ kind: "other" });
  });

  test("a second link in the same cache gives the value from the cache", () => {
    const repo = setup({ "models.md": models });
    const cache: ValueLines = new Map();
    findValue(parseWikilinkTarget("models#top"), { repo, now, cache });
    const again = findValue(parseWikilinkTarget("models#top"), { repo, now, cache });
    expect(again).toEqual({ kind: "value", text: "opus" });
    expect(Array.from(cache.keys())).toEqual(["models.md"]);
  });
});
