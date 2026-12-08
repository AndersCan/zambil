import { describe, expect, test } from "vite-plus/test";
import type { Note } from "@zambil/core/note";
import { routeSearch } from "./route-search.ts";
import { searchHelp } from "../page/search-page.ts";

interface PlainNoteOptions {
  path: string;
  tags?: string[];
}

function plainNote(name: string, options: PlainNoteOptions): Note {
  return {
    kind: "note",
    name,
    path: options.path,
    aliases: [],
    tags: options.tags ?? [],
    hooks: [],
    projects: [],
    paths: [],
    triggers: [],
    expiry: { kind: "never" },
    properties: {},
  };
}

const notes: Note[] = [
  plainNote("soup-stock", { path: "recipes/soup-stock.md", tags: ["recipe"] }),
  plainNote("stock", { path: "pantry/stock.md", tags: ["pantry"] }),
];
const bodies = new Map<string, string>([
  ["recipes/soup-stock.md", "Simmer the bones."],
  ["pantry/stock.md", "Keep a jar in the freezer."],
]);

describe("routeSearch", () => {
  test("opens the note whose exact name is the query", () => {
    expect(routeSearch("q=soup-stock", { notes, bodies })).toStrictEqual({
      kind: "open",
      location: "/path/recipes%2Fsoup-stock.md",
    });
  });

  test("gives a results page with the hit's snippet for a body match", () => {
    expect(routeSearch("q=bones", { notes, bodies })).toStrictEqual({
      kind: "page",
      title: "Search: bones",
      body: `<p class="search-count" id="search-count">1 note matches.</p>\n<ol class="notes results" aria-labelledby="search-count"><li><a href="/path/recipes%2Fsoup-stock.md">soup-stock</a> <span class="path">recipes/soup-stock.md</span><p class="snippet">Simmer the <mark>bones</mark>.</p><p class="tags"><a class="tag" href="/search?q=tag%3Arecipe">recipe</a></p></li></ol>`,
    });
  });

  test("gives the search help under the title Search when there is no q", () => {
    expect(routeSearch("", { notes, bodies })).toStrictEqual({
      kind: "page",
      title: "Search",
      body: searchHelp,
    });
  });

  test("reads only the first q when it repeats", () => {
    expect(routeSearch("q=stock&q=soup-stock", { notes, bodies })).toStrictEqual({
      kind: "open",
      location: "/path/pantry%2Fstock.md",
    });
  });

  test("does not throw on a malformed percent escape", () => {
    expect(() => routeSearch("q=%E0%A4%A", { notes, bodies })).not.toThrow();
  });

  test("a note with no body entry still matches on its name", () => {
    expect(routeSearch("q=soup", { notes, bodies: new Map() })).toStrictEqual({
      kind: "page",
      title: "Search: soup",
      body: expect.stringMatching(/^<p class="search-count" id="search-count">1 note matches\./),
    });
  });
});
