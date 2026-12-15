import { describe, expect, test } from "vite-plus/test";
import { left } from "../either.ts";
import { loadRepo } from "../repo/load-repo.ts";
import { memoryRepoFiles } from "../repo/memory-repo-files.ts";
import { missingSection } from "../render/find-target.ts";
import type { Note } from "../note/note.ts";
import { parseWikilinkTarget } from "../render/parse-wikilink-target.ts";
import { findValue } from "./find-value.ts";
import type { ValueLines } from "./find-value.ts";

const root = "/repo";
const now = new Date("2026-12-15T12:00:00Z");

const modelsNote = [
  "---",
  "values: true",
  "---",
  "## default model",
  "haiku",
  "## top-tier",
  "opus",
  "## two lines",
  "haiku",
  "sonnet",
  "## empty",
  "",
  "## fenced",
  "```",
  "x",
  "```",
  "## Group",
  "### Child",
  "val",
  "## indented",
  "    opus",
  "## commented",
  "<!-- why -->",
  "## linked",
  "[[ops/deploy]] **bold**",
  "## long",
  "x".repeat(300),
  "",
].join("\n");

/**
 * The repo built from `files`, and the paths its files are read by through `findValue`. `failing` names
 * a file whose read fails. The load itself is not counted.
 */
interface SetupOptions {
  failing?: string;
}

function setup(files: Record<string, string>, options: SetupOptions = {}) {
  const memory = memoryRepoFiles(root, files);
  const loaded = loadRepo(root, { files: memory });
  if (!loaded.ok) throw new Error("the memory repo did not load");
  const paths: string[] = [];
  const io = {
    ...memory.io,
    readText(path: string) {
      paths.push(path);
      if (options.failing !== undefined && path === `${root}/${options.failing}`) {
        return left(Object.assign(new Error("EACCES: permission denied"), { code: "EACCES" }));
      }
      return memory.io.readText(path);
    },
  };
  return { repo: { ...loaded.value, files: { ...memory, io } }, paths };
}

interface NamedNotes {
  notes: Note[];
}

interface NoteNamedOptions {
  name: string;
}

function noteNamed(repo: NamedNotes, options: NoteNamedOptions) {
  const note = repo.notes.find((candidate) => candidate.name === options.name);
  if (note === undefined) throw new Error(`the note ${options.name} was not loaded`);
  return note;
}

describe("findValue", () => {
  describe("links that are not a heading of a values note are other, and no file is read", () => {
    test("a whole-note link is other", () => {
      const { repo, paths } = setup({ "models.md": modelsNote });
      const result = findValue(parseWikilinkTarget("models"), { repo, now, cache: new Map() });
      expect({ result, reads: paths }).toEqual({ result: { kind: "other" }, reads: [] });
    });

    test("a block link is other", () => {
      const { repo, paths } = setup({ "models.md": modelsNote });
      const result = findValue(parseWikilinkTarget("models#^tier"), {
        repo,
        now,
        cache: new Map(),
      });
      expect({ result, reads: paths }).toEqual({ result: { kind: "other" }, reads: [] });
    });

    test("a link to a name no note has is other", () => {
      const { repo, paths } = setup({ "models.md": modelsNote });
      const result = findValue(parseWikilinkTarget("ghost#top-tier"), {
        repo,
        now,
        cache: new Map(),
      });
      expect({ result, reads: paths }).toEqual({ result: { kind: "other" }, reads: [] });
    });

    test("a link to a name that two notes use is other", () => {
      const { repo, paths } = setup({
        "a/models.md": modelsNote,
        "b/models.md": modelsNote,
      });
      const result = findValue(parseWikilinkTarget("models#top-tier"), {
        repo,
        now,
        cache: new Map(),
      });
      expect({ result, reads: paths }).toEqual({ result: { kind: "other" }, reads: [] });
    });

    test("a link to an expired note is other", () => {
      const expired = ["---", "values: true", "expires: 2026-11-28", "---", "## key", "haiku", ""];
      const { repo, paths } = setup({ "old.md": expired.join("\n") });
      const result = findValue(parseWikilinkTarget("old#key"), { repo, now, cache: new Map() });
      expect({ result, reads: paths }).toEqual({ result: { kind: "other" }, reads: [] });
    });

    test("a link to a note that has not expired yet gives its value", () => {
      const open = ["---", "values: true", "expires: 2027-06-01", "---", "## key", "haiku", ""];
      const { repo } = setup({ "open.md": open.join("\n") });
      const result = findValue(parseWikilinkTarget("open#key"), { repo, now, cache: new Map() });
      expect(result).toEqual({ kind: "value", text: "haiku" });
    });

    test("a link to a plain note that is not a values note is other", () => {
      const plain = "---\ndescription: Plain.\n---\n## key\nhaiku\n";
      const { repo, paths } = setup({ "plain.md": plain });
      const result = findValue(parseWikilinkTarget("plain#key"), { repo, now, cache: new Map() });
      expect({ result, reads: paths }).toEqual({ result: { kind: "other" }, reads: [] });
    });
  });

  describe("the value of a heading of a values note", () => {
    test("a heading with one line of text gives that line as the value", () => {
      const { repo } = setup({ "models.md": modelsNote });
      const result = findValue(parseWikilinkTarget("models#top-tier"), {
        repo,
        now,
        cache: new Map(),
      });
      expect(result).toEqual({ kind: "value", text: "opus" });
    });

    test("an indented line is one line of text, given trimmed", () => {
      const { repo } = setup({ "models.md": modelsNote });
      const result = findValue(parseWikilinkTarget("models#indented"), {
        repo,
        now,
        cache: new Map(),
      });
      expect(result).toEqual({ kind: "value", text: "opus" });
    });

    test("an HTML comment line is an ordinary line of text", () => {
      const { repo } = setup({ "models.md": modelsNote });
      const result = findValue(parseWikilinkTarget("models#commented"), {
        repo,
        now,
        cache: new Map(),
      });
      expect(result).toEqual({ kind: "value", text: "<!-- why -->" });
    });

    test("inline Markdown and links in the value are kept as written", () => {
      const { repo } = setup({ "models.md": modelsNote });
      const result = findValue(parseWikilinkTarget("models#linked"), {
        repo,
        now,
        cache: new Map(),
      });
      expect(result).toEqual({ kind: "value", text: "[[ops/deploy]] **bold**" });
    });

    test("a value is not limited in length", () => {
      const { repo } = setup({ "models.md": modelsNote });
      const result = findValue(parseWikilinkTarget("models#long"), {
        repo,
        now,
        cache: new Map(),
      });
      expect(result).toEqual({ kind: "value", text: "x".repeat(300) });
    });

    test("a heading that holds only a sub-heading is other", () => {
      const { repo } = setup({ "models.md": modelsNote });
      const result = findValue(parseWikilinkTarget("models#Group"), {
        repo,
        now,
        cache: new Map(),
      });
      expect(result).toEqual({ kind: "other" });
    });

    test("a heading with two lines of text is invalid, with the reason to show", () => {
      const { repo } = setup({ "models.md": modelsNote });
      const result = findValue(parseWikilinkTarget("models#two lines"), {
        repo,
        now,
        cache: new Map(),
      });
      expect(result).toEqual({
        kind: "invalid",
        reason: `heading "two lines" has 2 lines; a value is one line of text`,
      });
    });

    test("a heading with no text under it is invalid, with the reason to show", () => {
      const { repo } = setup({ "models.md": modelsNote });
      const result = findValue(parseWikilinkTarget("models#empty"), {
        repo,
        now,
        cache: new Map(),
      });
      expect(result).toEqual({
        kind: "invalid",
        reason: `heading "empty" has no value; a value is one line of text`,
      });
    });

    test("a heading with a fenced code block is invalid, with the reason to show", () => {
      const { repo } = setup({ "models.md": modelsNote });
      const result = findValue(parseWikilinkTarget("models#fenced"), {
        repo,
        now,
        cache: new Map(),
      });
      expect(result).toEqual({
        kind: "invalid",
        reason: `heading "fenced" holds code; a value is one line of text`,
      });
    });

    test("a heading that no heading of the note matches is missing, with the section reason", () => {
      const { repo } = setup({ "models.md": modelsNote });
      const target = parseWikilinkTarget("models#Nope");
      const result = findValue(target, { repo, now, cache: new Map() });
      expect(result).toEqual({
        kind: "missing",
        reason: missingSection(noteNamed(repo, { name: "models" }), target),
      });
    });
  });

  describe("the lines of a values note are read at most once per cache", () => {
    test("a second link to the same note with the same cache reads no file", () => {
      const { repo, paths } = setup({ "models.md": modelsNote });
      const cache: ValueLines = new Map();
      const first = findValue(parseWikilinkTarget("models#top-tier"), { repo, now, cache });
      const second = findValue(parseWikilinkTarget("models#default model"), { repo, now, cache });
      expect({ first, second, reads: paths }).toEqual({
        first: { kind: "value", text: "opus" },
        second: { kind: "value", text: "haiku" },
        reads: ["/repo/models.md"],
      });
    });

    test("a different cache reads the note again", () => {
      const { repo, paths } = setup({ "models.md": modelsNote });
      findValue(parseWikilinkTarget("models#top-tier"), { repo, now, cache: new Map() });
      findValue(parseWikilinkTarget("models#top-tier"), { repo, now, cache: new Map() });
      expect(paths).toEqual(["/repo/models.md", "/repo/models.md"]);
    });

    test("a note that reads well is stored in the cache under its path", () => {
      const { repo } = setup({ "models.md": modelsNote });
      const cache: ValueLines = new Map();
      findValue(parseWikilinkTarget("models#top-tier"), { repo, now, cache });
      expect(Array.from(cache.keys())).toEqual(["models.md"]);
    });

    test("a failed read gives other and stores nothing, so the next link reads again", () => {
      const { repo, paths } = setup({ "models.md": modelsNote }, { failing: "models.md" });
      const cache: ValueLines = new Map();
      const first = findValue(parseWikilinkTarget("models#top-tier"), { repo, now, cache });
      const second = findValue(parseWikilinkTarget("models#top-tier"), { repo, now, cache });
      expect({ first, second, cached: cache.size, reads: paths }).toEqual({
        first: { kind: "other" },
        second: { kind: "other" },
        cached: 0,
        reads: ["/repo/models.md", "/repo/models.md"],
      });
    });
  });
});
