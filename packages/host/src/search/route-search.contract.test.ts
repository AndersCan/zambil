import { describe, expect, test } from "vite-plus/test";
import { maxResults, routeSearch } from "./route-search.ts";
import type { Note } from "@zambil/core/note";
import { searchHelp } from "../page/search-page.ts";

interface PlainNoteOptions {
  name: string;
  path: string;
  description?: string;
  tags?: string[];
}

function plainNote(options: PlainNoteOptions): Note {
  return {
    kind: "note",
    name: options.name,
    path: options.path,
    ...(options.description === undefined ? {} : { description: options.description }),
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

function batchNotes(count: number): Note[] {
  return Array.from({ length: count }, (_, index) => {
    const number = String(index + 1).padStart(2, "0");
    return plainNote({
      name: `batch-${number}`,
      path: `batches/batch-${number}.md`,
      tags: ["batch"],
    });
  });
}

const soupStock = plainNote({
  name: "soup-stock",
  path: "recipes/soup-stock.md",
  description: "Long-simmered stock.",
  tags: ["recipe", "stock"],
});
const sourdoughStarter = plainNote({
  name: "sourdough-starter",
  path: "recipes/sourdough-starter.md",
  description: "Feed it daily.",
  tags: ["recipe", "baking"],
});
const vegetableStock = plainNote({
  name: "vegetable-stock",
  path: "recipes/vegetable-stock.md",
  tags: ["recipe"],
});
const pantryStock = plainNote({ name: "stock", path: "pantry/stock.md", tags: ["pantry"] });
const minestrone = plainNote({
  name: "minestrone",
  path: "recipes/minestrone.md",
  tags: ["recipe"],
});

const notes: Note[] = [soupStock, sourdoughStarter, vegetableStock, pantryStock, minestrone];

// vegetable-stock has no entry, so its body reads as "".
const bodies = new Map<string, string>([
  [soupStock.path, "Simmer the soup stock slowly.\nSkim the fat after an hour."],
  [sourdoughStarter.path, "Feed the starter with flour and water."],
  [pantryStock.path, "Keep a jar in the freezer."],
  [minestrone.path, "A soup with beans."],
]);

describe("routeSearch contract", () => {
  test("reads a plus sign in the query as a space", () => {
    expect(routeSearch("q=simmer+soup", { notes, bodies })).toStrictEqual({
      kind: "page",
      title: "Search: simmer soup",
      body: expect.stringMatching(
        /^<p class="search-count" id="search-count">1 note matches\.<\/p>\s*<ol class="notes results" aria-labelledby="search-count">\s*<li><a href="\/path\/recipes%2Fsoup-stock\.md">soup-stock<\/a> <span class="path">recipes\/soup-stock\.md<\/span><p class="description">Long-simmered stock\.<\/p><p class="snippet"><mark>Simmer<\/mark> the <mark>soup<\/mark> stock slowly\.<\/p><p class="tags"><a class="tag" href="\/search\?q=tag%3Arecipe">recipe<\/a> <a class="tag" href="\/search\?q=tag%3Astock">stock<\/a><\/p><\/li>\s*<\/ol>$/,
      ),
    });
  });

  test("decodes percent escapes in the query", () => {
    expect(routeSearch("q=tag%3Astock", { notes, bodies })).toStrictEqual({
      kind: "page",
      title: "Search: tag:stock",
      body: expect.stringMatching(
        /^<p class="search-count" id="search-count">1 note matches\.<\/p>\s*<ol class="notes results" aria-labelledby="search-count">\s*<li><a href="\/path\/recipes%2Fsoup-stock\.md">soup-stock<\/a> <span class="path">recipes\/soup-stock\.md<\/span><p class="description">Long-simmered stock\.<\/p><p class="tags"><a class="tag" href="\/search\?q=tag%3Arecipe">recipe<\/a> <a class="tag" href="\/search\?q=tag%3Astock">stock<\/a><\/p><\/li>\s*<\/ol>$/,
      ),
    });
  });

  test("gives the search help under the title Search when there is no q", () => {
    expect(routeSearch("", { notes, bodies })).toStrictEqual({
      kind: "page",
      title: "Search",
      body: searchHelp,
    });
  });

  test("gives the search help under the title Search for a query of only spaces", () => {
    expect(routeSearch("q=+++", { notes, bodies })).toStrictEqual({
      kind: "page",
      title: "Search",
      body: searchHelp,
    });
  });

  test("searches only the first q when the query repeats it, as URLSearchParams.get reads it", () => {
    expect(routeSearch("q=stock&q=sourdough-starter", { notes, bodies })).toStrictEqual({
      kind: "open",
      location: "/path/pantry%2Fstock.md",
    });
  });

  test("opens the one note whose name is the query, ignoring case and reading a dash as a space", () => {
    expect(routeSearch("q=Sourdough+Starter", { notes, bodies })).toStrictEqual({
      kind: "open",
      location: "/path/recipes%2Fsourdough-starter.md",
    });
  });

  test("trims spaces around the query before it looks for an exact name", () => {
    expect(routeSearch("q=%20sourdough-starter%20", { notes, bodies })).toStrictEqual({
      kind: "open",
      location: "/path/recipes%2Fsourdough-starter.md",
    });
  });

  test("opens an exact name even when other notes also match the query", () => {
    expect(routeSearch("q=stock", { notes, bodies })).toStrictEqual({
      kind: "open",
      location: "/path/pantry%2Fstock.md",
    });
  });

  test("gives the page, not an open, for a part of a note name, with the marked snippet", () => {
    expect(routeSearch("q=starter", { notes, bodies })).toStrictEqual({
      kind: "page",
      title: "Search: starter",
      body: expect.stringMatching(
        /^<p class="search-count" id="search-count">1 note matches\.<\/p>\s*<ol class="notes results" aria-labelledby="search-count">\s*<li><a href="\/path\/recipes%2Fsourdough-starter\.md">sourdough-starter<\/a> <span class="path">recipes\/sourdough-starter\.md<\/span><p class="description">Feed it daily\.<\/p><p class="snippet">Feed the <mark>starter<\/mark> with flour and water\.<\/p><p class="tags"><a class="tag" href="\/search\?q=tag%3Arecipe">recipe<\/a> <a class="tag" href="\/search\?q=tag%3Abaking">baking<\/a><\/p><\/li>\s*<\/ol>$/,
      ),
    });
  });

  test("gives the page when two notes have the exact name", () => {
    const twins = [
      plainNote({ name: "dinner-plan", path: "meals/dinner-plan.md" }),
      plainNote({ name: "dinner-plan", path: "archive/dinner-plan.md" }),
    ];
    expect(routeSearch("q=Dinner+Plan", { notes: twins, bodies: new Map() })).toStrictEqual({
      kind: "page",
      title: "Search: Dinner Plan",
      body: expect.stringMatching(
        /^<p class="search-count" id="search-count">2 notes match\.<\/p>\s*<ol class="notes results" aria-labelledby="search-count">\s*<li><a href="\/path\/archive%2Fdinner-plan\.md">dinner-plan<\/a> <span class="path">archive\/dinner-plan\.md<\/span><\/li>\s*<li><a href="\/path\/meals%2Fdinner-plan\.md">dinner-plan<\/a> <span class="path">meals\/dinner-plan\.md<\/span><\/li>\s*<\/ol>$/,
      ),
    });
  });

  test("gives the no-match body when no note holds the term in its name, tags, description or body", () => {
    expect(routeSearch("q=onions", { notes, bodies })).toStrictEqual({
      kind: "page",
      title: "Search: onions",
      body: `<p class="search-count">No notes match.</p>\n${searchHelp}`,
    });
  });

  test("gives a hit with no snippet when no body line holds a term", () => {
    expect(routeSearch("q=vegetable", { notes, bodies })).toStrictEqual({
      kind: "page",
      title: "Search: vegetable",
      body: expect.stringMatching(
        /^<p class="search-count" id="search-count">1 note matches\.<\/p>\s*<ol class="notes results" aria-labelledby="search-count">\s*<li><a href="\/path\/recipes%2Fvegetable-stock\.md">vegetable-stock<\/a> <span class="path">recipes\/vegetable-stock\.md<\/span><p class="tags"><a class="tag" href="\/search\?q=tag%3Arecipe">recipe<\/a><\/p><\/li>\s*<\/ol>$/,
      ),
    });
  });

  test("lists the hits best first, so a name match comes before a body match", () => {
    expect(routeSearch("q=soup", { notes, bodies })).toStrictEqual({
      kind: "page",
      title: "Search: soup",
      body: expect.stringMatching(
        /^<p class="search-count" id="search-count">2 notes match\.<\/p>[\s\S]*<a href="\/path\/recipes%2Fsoup-stock\.md">soup-stock<\/a>[\s\S]*<a href="\/path\/recipes%2Fminestrone\.md">minestrone<\/a>/,
      ),
    });
  });

  test("lists a filter-only query's notes by name, with no snippets", () => {
    expect(routeSearch("q=tag%3Arecipe", { notes, bodies })).toStrictEqual({
      kind: "page",
      title: "Search: tag:recipe",
      body: expect.stringMatching(
        /^<p class="search-count" id="search-count">4 notes match\.<\/p>[\s\S]*href="\/path\/recipes%2Fminestrone\.md"[\s\S]*href="\/path\/recipes%2Fsoup-stock\.md"[\s\S]*href="\/path\/recipes%2Fsourdough-starter\.md"[\s\S]*href="\/path\/recipes%2Fvegetable-stock\.md"[\s\S]*<\/ol>$/,
      ),
    });
  });

  test("lists the first maxResults hits and counts every match in the total", () => {
    const total = maxResults + 1;
    const answer = routeSearch("q=batch", { notes: batchNotes(total), bodies: new Map() });
    expect(answer).toStrictEqual({
      kind: "page",
      title: "Search: batch",
      body: expect.stringMatching(
        new RegExp(
          `^<p class="search-count" id="search-count">${total} notes match\\. Showing the first ${maxResults}\\.</p>\\s*<ol class="notes results" aria-labelledby="search-count">(\\s*<li>[\\s\\S]*?</li>){${maxResults}}\\s*</ol>$`,
        ),
      ),
    });
    expect(answer.kind === "page" ? answer.body : "").not.toMatch(/batch-51/);
  });

  test("gives no Showing note when the matches are exactly maxResults", () => {
    expect(
      routeSearch("q=batch", { notes: batchNotes(maxResults), bodies: new Map() }),
    ).toStrictEqual({
      kind: "page",
      title: "Search: batch",
      body: expect.stringMatching(
        new RegExp(
          `^<p class="search-count" id="search-count">${maxResults} notes match\\.</p>\\s*<ol class="notes results" aria-labelledby="search-count">(\\s*<li>[\\s\\S]*?</li>){${maxResults}}\\s*</ol>$`,
        ),
      ),
    });
  });

  test("gives the title with the trimmed query, not escaped, and the no-match body", () => {
    expect(routeSearch("q=+salt+%26+pepper+", { notes, bodies })).toStrictEqual({
      kind: "page",
      title: "Search: salt & pepper",
      body: `<p class="search-count">No notes match.</p>\n${searchHelp}`,
    });
  });
});
