import { describe, expect, it } from "vite-plus/test";
import { searchHelp, type SearchHit, searchPage } from "./search-page.ts";

const sourdough: SearchHit = {
  name: "Sourdough bread",
  href: "/note/cooking/sourdough-bread.md",
  path: "cooking/sourdough-bread.md",
  description: "Weekend loaf with a long cold proof",
  tags: ["recipe"],
  snippet: "<mark>Sourdough</mark> starter, fed at 8am",
};

const lentil: SearchHit = {
  name: "Lentil soup",
  href: "/note/cooking/lentil-soup.md",
  path: "cooking/lentil-soup.md",
  description: undefined,
  tags: ["recipe", "slow cooking"],
  snippet: undefined,
};

const noMatchParagraph = '<p class="search-count">No notes match.</p>';

const sourdoughItem =
  '<li><a href="/note/cooking/sourdough-bread.md">Sourdough bread</a> <span class="path">cooking/sourdough-bread.md</span><p class="description">Weekend loaf with a long cold proof</p><p class="snippet"><mark>Sourdough</mark> starter, fed at 8am</p><p class="tags"><a class="tag" href="/search?q=tag%3Arecipe">recipe</a></p></li>';

const lentilItem =
  '<li><a href="/note/cooking/lentil-soup.md">Lentil soup</a> <span class="path">cooking/lentil-soup.md</span><p class="tags"><a class="tag" href="/search?q=tag%3Arecipe">recipe</a> <a class="tag" href="/search?q=tag%3A%22slow%20cooking%22">slow cooking</a></p></li>';

describe("searchPage contract", () => {
  it("a query empty after trim() gives the help paragraph alone", () => {
    expect(searchPage({ query: "  \t\n ", hits: [sourdough], total: 1 })).toEqual(searchHelp);
  });

  it("a query of only no-break spaces is empty after trim() too", () => {
    expect(searchPage({ query: "  ", hits: [sourdough], total: 1 })).toEqual(searchHelp);
  });

  it("an empty query gives the help alone even when total is 0", () => {
    expect(searchPage({ query: "", hits: [], total: 0 })).toEqual(searchHelp);
  });

  it("a query with text left after trim() is not treated as empty", () => {
    expect(searchPage({ query: " a ", hits: [], total: 0 })).toEqual(
      `${noMatchParagraph}\n${searchHelp}`,
    );
  });

  it("total 0 gives the no-match paragraph, then the help, joined by a newline", () => {
    expect(searchPage({ query: "quinoa <b>", hits: [], total: 0 })).toEqual(
      `${noMatchParagraph}\n${searchHelp}`,
    );
  });

  it("total 0 ignores hits that were passed in", () => {
    expect(searchPage({ query: "sourdough", hits: [sourdough], total: 0 })).toEqual(
      `${noMatchParagraph}\n${searchHelp}`,
    );
  });

  it("one match is counted as 1 note matches. with no showing clause", () => {
    expect(searchPage({ query: "lentil", hits: [lentil], total: 1 })).toEqual(
      `<p class="search-count" id="search-count">1 note matches.</p>\n<ol class="notes results" aria-labelledby="search-count">${lentilItem}</ol>`,
    );
  });

  it("several matches are counted as N notes match. with no showing clause", () => {
    expect(searchPage({ query: "recipe", hits: [sourdough, lentil], total: 2 })).toEqual(
      `<p class="search-count" id="search-count">2 notes match.</p>\n<ol class="notes results" aria-labelledby="search-count">${sourdoughItem}${lentilItem}</ol>`,
    );
  });

  it("hits are listed in the given order, not sorted", () => {
    expect(searchPage({ query: "recipe", hits: [lentil, sourdough], total: 2 })).toEqual(
      `<p class="search-count" id="search-count">2 notes match.</p>\n<ol class="notes results" aria-labelledby="search-count">${lentilItem}${sourdoughItem}</ol>`,
    );
  });

  it("fewer hits than total adds Showing the first N. inside the same paragraph", () => {
    expect(searchPage({ query: "recipe", hits: [sourdough, lentil], total: 5 })).toEqual(
      `<p class="search-count" id="search-count">5 notes match. Showing the first 2.</p>\n<ol class="notes results" aria-labelledby="search-count">${sourdoughItem}${lentilItem}</ol>`,
    );
  });

  it("one match with no hits passed still shows Showing the first 0. after 1 note matches.", () => {
    expect(searchPage({ query: "lentil", hits: [], total: 1 })).toEqual(
      '<p class="search-count" id="search-count">1 note matches. Showing the first 0.</p>\n<ol class="notes results" aria-labelledby="search-count"></ol>',
    );
  });

  it("zero hits under a total above 0 shows Showing the first 0. and an empty list", () => {
    expect(searchPage({ query: "recipe", hits: [], total: 3 })).toEqual(
      '<p class="search-count" id="search-count">3 notes match. Showing the first 0.</p>\n<ol class="notes results" aria-labelledby="search-count"></ol>',
    );
  });

  it("a li holds the name link, the path span, description, snippet and tags, in that order", () => {
    expect(searchPage({ query: "sourdough", hits: [sourdough], total: 1 })).toEqual(
      `<p class="search-count" id="search-count">1 note matches.</p>\n<ol class="notes results" aria-labelledby="search-count">${sourdoughItem}</ol>`,
    );
  });

  it("no description paragraph when description is undefined", () => {
    expect(
      searchPage({
        query: "sourdough",
        hits: [{ ...sourdough, description: undefined }],
        total: 1,
      }),
    ).toEqual(
      '<p class="search-count" id="search-count">1 note matches.</p>\n<ol class="notes results" aria-labelledby="search-count"><li><a href="/note/cooking/sourdough-bread.md">Sourdough bread</a> <span class="path">cooking/sourdough-bread.md</span><p class="snippet"><mark>Sourdough</mark> starter, fed at 8am</p><p class="tags"><a class="tag" href="/search?q=tag%3Arecipe">recipe</a></p></li></ol>',
    );
  });

  it("no description paragraph when description is the empty string", () => {
    expect(
      searchPage({
        query: "sourdough",
        hits: [{ ...sourdough, description: "" }],
        total: 1,
      }),
    ).toEqual(
      '<p class="search-count" id="search-count">1 note matches.</p>\n<ol class="notes results" aria-labelledby="search-count"><li><a href="/note/cooking/sourdough-bread.md">Sourdough bread</a> <span class="path">cooking/sourdough-bread.md</span><p class="snippet"><mark>Sourdough</mark> starter, fed at 8am</p><p class="tags"><a class="tag" href="/search?q=tag%3Arecipe">recipe</a></p></li></ol>',
    );
  });

  it("a description of only spaces is still shown", () => {
    expect(
      searchPage({
        query: "sourdough",
        hits: [{ ...sourdough, description: " ", snippet: undefined }],
        total: 1,
      }),
    ).toEqual(
      '<p class="search-count" id="search-count">1 note matches.</p>\n<ol class="notes results" aria-labelledby="search-count"><li><a href="/note/cooking/sourdough-bread.md">Sourdough bread</a> <span class="path">cooking/sourdough-bread.md</span><p class="description"> </p><p class="tags"><a class="tag" href="/search?q=tag%3Arecipe">recipe</a></p></li></ol>',
    );
  });

  it("no snippet paragraph when snippet is undefined", () => {
    expect(searchPage({ query: "lentil", hits: [lentil], total: 1 })).toEqual(
      `<p class="search-count" id="search-count">1 note matches.</p>\n<ol class="notes results" aria-labelledby="search-count">${lentilItem}</ol>`,
    );
  });

  it("no snippet paragraph when snippet is the empty string", () => {
    expect(
      searchPage({
        query: "sourdough",
        hits: [{ ...sourdough, snippet: "" }],
        total: 1,
      }),
    ).toEqual(
      '<p class="search-count" id="search-count">1 note matches.</p>\n<ol class="notes results" aria-labelledby="search-count"><li><a href="/note/cooking/sourdough-bread.md">Sourdough bread</a> <span class="path">cooking/sourdough-bread.md</span><p class="description">Weekend loaf with a long cold proof</p><p class="tags"><a class="tag" href="/search?q=tag%3Arecipe">recipe</a></p></li></ol>',
    );
  });

  it("no tags paragraph when tags is empty", () => {
    expect(
      searchPage({
        query: "sourdough",
        hits: [{ ...sourdough, tags: [] }],
        total: 1,
      }),
    ).toEqual(
      '<p class="search-count" id="search-count">1 note matches.</p>\n<ol class="notes results" aria-labelledby="search-count"><li><a href="/note/cooking/sourdough-bread.md">Sourdough bread</a> <span class="path">cooking/sourdough-bread.md</span><p class="description">Weekend loaf with a long cold proof</p><p class="snippet"><mark>Sourdough</mark> starter, fed at 8am</p></li></ol>',
    );
  });

  it("snippet is inserted as given, without escaping", () => {
    expect(
      searchPage({
        query: "bread",
        hits: [{ ...sourdough, snippet: "<mark>bread</mark> &amp; <b>x</b>" }],
        total: 1,
      }),
    ).toEqual(
      '<p class="search-count" id="search-count">1 note matches.</p>\n<ol class="notes results" aria-labelledby="search-count"><li><a href="/note/cooking/sourdough-bread.md">Sourdough bread</a> <span class="path">cooking/sourdough-bread.md</span><p class="description">Weekend loaf with a long cold proof</p><p class="snippet"><mark>bread</mark> &amp; <b>x</b></p><p class="tags"><a class="tag" href="/search?q=tag%3Arecipe">recipe</a></p></li></ol>',
    );
  });

  it("the query is not shown in the body of a results page", () => {
    expect(searchPage({ query: 'Quinoa <b>"x"</b>', hits: [sourdough], total: 1 })).toEqual(
      `<p class="search-count" id="search-count">1 note matches.</p>\n<ol class="notes results" aria-labelledby="search-count">${sourdoughItem}</ol>`,
    );
  });

  it("name, href, path and description are escaped with escapeHtml", () => {
    expect(
      searchPage({
        query: "bread",
        hits: [
          {
            name: "Bread & butter <draft>",
            href: "/note/bread?from=search&x=1",
            path: "cooking/Cook's notes",
            description: 'Tom & Jerry\'s "cake"',
            tags: [],
            snippet: undefined,
          },
        ],
        total: 1,
      }),
    ).toEqual(
      '<p class="search-count" id="search-count">1 note matches.</p>\n<ol class="notes results" aria-labelledby="search-count"><li><a href="/note/bread?from=search&amp;x=1">Bread &amp; butter &lt;draft&gt;</a> <span class="path">cooking/Cook&#39;s notes</span><p class="description">Tom &amp; Jerry&#39;s &quot;cake&quot;</p></li></ol>',
    );
  });

  it("a tag link's query is filterText then encodeURIComponent then escaped, and its text is escaped", () => {
    expect(
      searchPage({
        query: "cook",
        hits: [{ ...sourdough, description: undefined, snippet: undefined, tags: ["Cook's"] }],
        total: 1,
      }),
    ).toEqual(
      '<p class="search-count" id="search-count">1 note matches.</p>\n<ol class="notes results" aria-labelledby="search-count"><li><a href="/note/cooking/sourdough-bread.md">Sourdough bread</a> <span class="path">cooking/sourdough-bread.md</span><p class="tags"><a class="tag" href="/search?q=tag%3ACook&#39;s">Cook&#39;s</a></p></li></ol>',
    );
  });

  it("a tag with whitespace is quoted in its link query", () => {
    expect(
      searchPage({
        query: "cook",
        hits: [
          { ...sourdough, description: undefined, snippet: undefined, tags: ["slow cooking"] },
        ],
        total: 1,
      }),
    ).toEqual(
      '<p class="search-count" id="search-count">1 note matches.</p>\n<ol class="notes results" aria-labelledby="search-count"><li><a href="/note/cooking/sourdough-bread.md">Sourdough bread</a> <span class="path">cooking/sourdough-bread.md</span><p class="tags"><a class="tag" href="/search?q=tag%3A%22slow%20cooking%22">slow cooking</a></p></li></ol>',
    );
  });

  it("a double quote in a tag is removed from its link query, and kept in its text", () => {
    expect(
      searchPage({
        query: "say",
        hits: [{ ...sourdough, description: undefined, snippet: undefined, tags: ['Say "hi"'] }],
        total: 1,
      }),
    ).toEqual(
      '<p class="search-count" id="search-count">1 note matches.</p>\n<ol class="notes results" aria-labelledby="search-count"><li><a href="/note/cooking/sourdough-bread.md">Sourdough bread</a> <span class="path">cooking/sourdough-bread.md</span><p class="tags"><a class="tag" href="/search?q=tag%3A%22Say%20hi%22">Say &quot;hi&quot;</a></p></li></ol>',
    );
  });

  it("tags are joined with one space inside the tags paragraph", () => {
    expect(searchPage({ query: "recipe", hits: [lentil], total: 1 })).toEqual(
      `<p class="search-count" id="search-count">1 note matches.</p>\n<ol class="notes results" aria-labelledby="search-count">${lentilItem}</ol>`,
    );
  });

  it("never throws: a lone surrogate in a tag still gives a link with U+FFFD encoded", () => {
    expect(
      searchPage({
        query: "x",
        hits: [{ ...sourdough, description: undefined, snippet: undefined, tags: ["\uD83D"] }],
        total: 1,
      }),
    ).toEqual(
      '<p class="search-count" id="search-count">1 note matches.</p>\n<ol class="notes results" aria-labelledby="search-count"><li><a href="/note/cooking/sourdough-bread.md">Sourdough bread</a> <span class="path">cooking/sourdough-bread.md</span><p class="tags"><a class="tag" href="/search?q=tag%3A%EF%BF%BD">\uD83D</a></p></li></ol>',
    );
  });
});
