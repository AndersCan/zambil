import { describe, expect, it } from "vite-plus/test";
import { searchHelp, type SearchHit, searchPage } from "./search-page.ts";

const lentil: SearchHit = {
  name: "Lentil soup",
  href: "/note/cooking/lentil-soup.md",
  path: "cooking/lentil-soup.md",
  description: undefined,
  tags: [],
  snippet: undefined,
};

const oneMatchStart =
  '<p class="search-count" id="search-count">1 note matches.</p>\n<ol class="notes results" aria-labelledby="search-count">';

describe("searchPage", () => {
  it("a query of only spaces gives the help alone, even with hits", () => {
    expect(searchPage({ query: "   ", hits: [lentil], total: 1 })).toEqual(searchHelp);
  });

  it("a non-empty query with zero matches gives the no-match paragraph and the help", () => {
    expect(searchPage({ query: "kale", hits: [], total: 0 })).toEqual(
      `<p class="search-count">No notes match.</p>\n${searchHelp}`,
    );
  });

  it("a hit with only a name and path renders just the link and the path", () => {
    expect(searchPage({ query: "lentil", hits: [lentil], total: 1 })).toEqual(
      `${oneMatchStart}<li><a href="/note/cooking/lentil-soup.md">Lentil soup</a> <span class="path">cooking/lentil-soup.md</span></li></ol>`,
    );
  });

  it("a description is escaped", () => {
    expect(
      searchPage({
        query: "lentil",
        hits: [{ ...lentil, description: "<b>red</b> & green" }],
        total: 1,
      }),
    ).toEqual(
      `${oneMatchStart}<li><a href="/note/cooking/lentil-soup.md">Lentil soup</a> <span class="path">cooking/lentil-soup.md</span><p class="description">&lt;b&gt;red&lt;/b&gt; &amp; green</p></li></ol>`,
    );
  });

  it("an ampersand in a tag is escaped in the link text and percent-encoded in its query", () => {
    expect(searchPage({ query: "r", hits: [{ ...lentil, tags: ["R&D"] }], total: 1 })).toEqual(
      `${oneMatchStart}<li><a href="/note/cooking/lentil-soup.md">Lentil soup</a> <span class="path">cooking/lentil-soup.md</span><p class="tags"><a class="tag" href="/search?q=tag%3AR%26D">R&amp;D</a></p></li></ol>`,
    );
  });

  it("an apostrophe in a tag is escaped in its query, not left raw", () => {
    expect(searchPage({ query: "r", hits: [{ ...lentil, tags: ["it's"] }], total: 1 })).toEqual(
      `${oneMatchStart}<li><a href="/note/cooking/lentil-soup.md">Lentil soup</a> <span class="path">cooking/lentil-soup.md</span><p class="tags"><a class="tag" href="/search?q=tag%3Ait&#39;s">it&#39;s</a></p></li></ol>`,
    );
  });

  it("zero hits with a total of 1 says Showing the first 0.", () => {
    expect(searchPage({ query: "lentil", hits: [], total: 1 })).toEqual(
      '<p class="search-count" id="search-count">1 note matches. Showing the first 0.</p>\n<ol class="notes results" aria-labelledby="search-count"></ol>',
    );
  });
});
