import { describe, expect, it } from "vite-plus/test";
import { filterForm, noteListPage } from "./note-list-page.ts";
import { noteItems } from "../nav/folder-page.ts";
import type { NoteSummary } from "../server/host-types.ts";

describe("noteListPage contract", () => {
  it("undefined tag and hook filters list every note", () => {
    const notes: NoteSummary[] = [
      { name: "alpha", href: "/n/alpha", description: undefined, tags: ["x"], hooks: [] },
      { name: "beta", href: "/n/beta", description: undefined, tags: [], hooks: ["review"] },
    ];
    const body = noteListPage(notes, { tag: undefined, hook: undefined });
    expect(body).toMatch(/href="\/n\/alpha"/);
    expect(body).toMatch(/href="\/n\/beta"/);
  });

  it("an empty tag string does not filter", () => {
    const notes: NoteSummary[] = [
      { name: "alpha", href: "/n/alpha", description: undefined, tags: ["x"], hooks: [] },
      { name: "beta", href: "/n/beta", description: undefined, tags: [], hooks: [] },
    ];
    const body = noteListPage(notes, { tag: "", hook: undefined });
    expect(body).toMatch(/href="\/n\/alpha"/);
    expect(body).toMatch(/href="\/n\/beta"/);
  });

  it("an empty hook string does not filter", () => {
    const notes: NoteSummary[] = [
      { name: "alpha", href: "/n/alpha", description: undefined, tags: [], hooks: ["review"] },
      { name: "beta", href: "/n/beta", description: undefined, tags: [], hooks: [] },
    ];
    const body = noteListPage(notes, { tag: undefined, hook: "" });
    expect(body).toMatch(/href="\/n\/alpha"/);
    expect(body).toMatch(/href="\/n\/beta"/);
  });

  it("an empty note list gives the no notes paragraph", () => {
    const body = noteListPage([], { tag: undefined, hook: undefined });
    expect(body).toMatch(/<p>No notes\.<\/p>/);
  });

  it("no matching notes gives the no notes paragraph", () => {
    const notes: NoteSummary[] = [
      { name: "alpha", href: "/n/alpha", description: undefined, tags: ["misc"], hooks: [] },
    ];
    const body = noteListPage(notes, { tag: "project", hook: undefined });
    expect(body).toMatch(/<p>No notes\.<\/p>/);
    expect(body).not.toMatch(/href="\/n\/alpha"/);
  });

  it("the body opens with a GET form to slash that has tag and hook fields", () => {
    const notes: NoteSummary[] = [
      { name: "alpha", href: "/n/alpha", description: undefined, tags: [], hooks: [] },
    ];
    const body = noteListPage(notes, { tag: undefined, hook: undefined });
    expect(body).toMatch(/<form\b[^>]*\bmethod="get"/i);
    expect(body).toMatch(/<form\b[^>]*\baction="\/"/i);
    expect(body).toMatch(/name="tag"/);
    expect(body).toMatch(/name="hook"/);
  });

  it("a tag filter keeps a note that has the tag and drops one that does not", () => {
    const notes: NoteSummary[] = [
      { name: "alpha", href: "/n/alpha", description: undefined, tags: ["project"], hooks: [] },
      { name: "beta", href: "/n/beta", description: undefined, tags: ["misc"], hooks: [] },
    ];
    const body = noteListPage(notes, { tag: "project", hook: undefined });
    expect(body).toMatch(/href="\/n\/alpha"/);
    expect(body).not.toMatch(/href="\/n\/beta"/);
  });

  it("a tag filter keeps a note with a child tag written as tag slash something", () => {
    const notes: NoteSummary[] = [
      { name: "alpha", href: "/n/alpha", description: undefined, tags: ["project/web"], hooks: [] },
    ];
    const body = noteListPage(notes, { tag: "project", hook: undefined });
    expect(body).toMatch(/href="\/n\/alpha"/);
  });

  it("tag a does not match a note tagged ab", () => {
    const notes: NoteSummary[] = [
      { name: "alpha", href: "/n/alpha", description: undefined, tags: ["ab"], hooks: [] },
    ];
    const body = noteListPage(notes, { tag: "a", hook: undefined });
    expect(body).not.toMatch(/href="\/n\/alpha"/);
  });

  it("tag filter ignores letter case", () => {
    const notes: NoteSummary[] = [
      { name: "alpha", href: "/n/alpha", description: undefined, tags: ["Project"], hooks: [] },
    ];
    const body = noteListPage(notes, { tag: "PROJECT", hook: undefined });
    expect(body).toMatch(/href="\/n\/alpha"/);
  });

  it("tag filter ignores a leading hash", () => {
    const notes: NoteSummary[] = [
      { name: "alpha", href: "/n/alpha", description: undefined, tags: ["project"], hooks: [] },
    ];
    const body = noteListPage(notes, { tag: "#project", hook: undefined });
    expect(body).toMatch(/href="\/n\/alpha"/);
  });

  it("note tags ignore a leading hash", () => {
    const notes: NoteSummary[] = [
      { name: "alpha", href: "/n/alpha", description: undefined, tags: ["#project"], hooks: [] },
    ];
    const body = noteListPage(notes, { tag: "project", hook: undefined });
    expect(body).toMatch(/href="\/n\/alpha"/);
  });

  it("a hook filter keeps a note that has the hook and drops one that does not", () => {
    const notes: NoteSummary[] = [
      { name: "alpha", href: "/n/alpha", description: undefined, tags: [], hooks: ["review"] },
      { name: "beta", href: "/n/beta", description: undefined, tags: [], hooks: ["deploy"] },
    ];
    const body = noteListPage(notes, { tag: undefined, hook: "review" });
    expect(body).toMatch(/href="\/n\/alpha"/);
    expect(body).not.toMatch(/href="\/n\/beta"/);
  });

  it("a note is listed only when it has both the tag and the hook", () => {
    const notes: NoteSummary[] = [
      {
        name: "alpha",
        href: "/n/alpha",
        description: undefined,
        tags: ["project"],
        hooks: ["review"],
      },
      { name: "beta", href: "/n/beta", description: undefined, tags: ["project"], hooks: [] },
      { name: "gamma", href: "/n/gamma", description: undefined, tags: [], hooks: ["review"] },
    ];
    const body = noteListPage(notes, { tag: "project", hook: "review" });
    expect(body).toMatch(/href="\/n\/alpha"/);
    expect(body).not.toMatch(/href="\/n\/beta"/);
    expect(body).not.toMatch(/href="\/n\/gamma"/);
  });

  it("notes are sorted by name without case", () => {
    const notes: NoteSummary[] = [
      { name: "cherry", href: "/n/cherry", description: undefined, tags: [], hooks: [] },
      { name: "Banana", href: "/n/Banana", description: undefined, tags: [], hooks: [] },
      { name: "apple", href: "/n/apple", description: undefined, tags: [], hooks: [] },
    ];
    const body = noteListPage(notes, { tag: undefined, hook: undefined });
    expect(body).toMatch(/\/n\/apple[\s\S]*\/n\/Banana[\s\S]*\/n\/cherry/);
  });

  it("each listed note links to its href", () => {
    const notes: NoteSummary[] = [
      { name: "alpha", href: "/n/alpha", description: undefined, tags: [], hooks: [] },
    ];
    const body = noteListPage(notes, { tag: undefined, hook: undefined });
    expect(body).toMatch(/<a\b[^>]*href="\/n\/alpha"/);
  });

  it("each listed note shows its description", () => {
    const notes: NoteSummary[] = [
      {
        name: "alpha",
        href: "/n/alpha",
        description: "Weekly plan for the team",
        tags: [],
        hooks: [],
      },
    ];
    const body = noteListPage(notes, { tag: undefined, hook: undefined });
    expect(body).toMatch(/Weekly plan for the team/);
  });

  it("each listed note shows its tags", () => {
    const notes: NoteSummary[] = [
      {
        name: "alpha",
        href: "/n/alpha",
        description: undefined,
        tags: ["roadmap", "quarterly"],
        hooks: [],
      },
    ];
    const body = noteListPage(notes, { tag: undefined, hook: undefined });
    expect(body).toMatch(/roadmap/);
    expect(body).toMatch(/quarterly/);
  });

  it("escapes every note value and the typed filters", () => {
    const notes: NoteSummary[] = [
      {
        name: "a<b",
        href: '/path/x"y',
        description: "c&d",
        tags: ["t<u"],
        hooks: ["h"],
      },
    ];
    const body = noteListPage(notes, { tag: undefined, hook: '"><script>' });
    expect(body).not.toMatch(/<script>|a<b|c&d|t<u|x"y/);
    const shown = noteListPage(notes, { tag: undefined, hook: undefined });
    expect(shown).toMatch(/a&lt;b[\s\S]*c&amp;d[\s\S]*t&lt;u/);
    expect(shown).toMatch(/href="\/path\/x&quot;y"/);
  });
});

describe("noteListPage contract: list, ties and no notes", () => {
  it("the list follows the filter form directly and is the noteItems of the listed notes", () => {
    const notes: NoteSummary[] = [
      { name: "alpha", href: "/n/alpha", description: undefined, tags: ["x"], hooks: [] },
      { name: "beta", href: "/n/beta", description: undefined, tags: [], hooks: [] },
    ];
    const options = { tag: "x", hook: undefined };
    expect(noteListPage(notes, options)).toEqual(
      filterForm(options) +
        noteItems([
          { name: "alpha", href: "/n/alpha", description: undefined, tags: ["x"], hooks: [] },
        ]),
    );
  });

  it("a tag filter ignores case and a leading hash on both sides and matches child tags", () => {
    const notes: NoteSummary[] = [
      {
        name: "alpha",
        href: "/n/alpha",
        description: undefined,
        tags: ["#Project/Web"],
        hooks: [],
      },
      { name: "beta", href: "/n/beta", description: undefined, tags: ["misc"], hooks: [] },
      { name: "gamma", href: "/n/gamma", description: undefined, tags: ["PROJECT"], hooks: [] },
    ];
    const options = { tag: "#PROJECT", hook: undefined };
    expect(noteListPage(notes, options)).toEqual(
      filterForm(options) +
        noteItems([
          {
            name: "alpha",
            href: "/n/alpha",
            description: undefined,
            tags: ["#Project/Web"],
            hooks: [],
          },
          { name: "gamma", href: "/n/gamma", description: undefined, tags: ["PROJECT"], hooks: [] },
        ]),
    );
  });

  it("tag a matches a child tag a/b but not a-b or ab", () => {
    const notes: NoteSummary[] = [
      { name: "alpha", href: "/n/alpha", description: undefined, tags: ["a-b"], hooks: [] },
      { name: "beta", href: "/n/beta", description: undefined, tags: ["a/b"], hooks: [] },
      { name: "gamma", href: "/n/gamma", description: undefined, tags: ["ab"], hooks: [] },
    ];
    const options = { tag: "a", hook: undefined };
    expect(noteListPage(notes, options)).toEqual(
      filterForm(options) +
        noteItems([
          { name: "beta", href: "/n/beta", description: undefined, tags: ["a/b"], hooks: [] },
        ]),
    );
  });

  it("tag project/web matches project/web/ui and project/web but not project/webinar", () => {
    const notes: NoteSummary[] = [
      {
        name: "alpha",
        href: "/n/alpha",
        description: undefined,
        tags: ["project/webinar"],
        hooks: [],
      },
      {
        name: "beta",
        href: "/n/beta",
        description: undefined,
        tags: ["project/web/ui"],
        hooks: [],
      },
      { name: "gamma", href: "/n/gamma", description: undefined, tags: ["project/web"], hooks: [] },
    ];
    const options = { tag: "project/web", hook: undefined };
    expect(noteListPage(notes, options)).toEqual(
      filterForm(options) +
        noteItems([
          {
            name: "beta",
            href: "/n/beta",
            description: undefined,
            tags: ["project/web/ui"],
            hooks: [],
          },
          {
            name: "gamma",
            href: "/n/gamma",
            description: undefined,
            tags: ["project/web"],
            hooks: [],
          },
        ]),
    );
  });

  it("a hook filter is exact: review does not match Review or reviewer", () => {
    const notes: NoteSummary[] = [
      { name: "alpha", href: "/n/alpha", description: undefined, tags: [], hooks: ["review"] },
      { name: "beta", href: "/n/beta", description: undefined, tags: [], hooks: ["Review"] },
      { name: "gamma", href: "/n/gamma", description: undefined, tags: [], hooks: ["reviewer"] },
    ];
    const options = { tag: undefined, hook: "review" };
    expect(noteListPage(notes, options)).toEqual(
      filterForm(options) +
        noteItems([
          { name: "alpha", href: "/n/alpha", description: undefined, tags: [], hooks: ["review"] },
        ]),
    );
  });

  it("a hook filter with a leading hash is not stripped, so it matches no note", () => {
    const notes: NoteSummary[] = [
      { name: "alpha", href: "/n/alpha", description: undefined, tags: [], hooks: ["review"] },
    ];
    const options = { tag: undefined, hook: "#review" };
    expect(noteListPage(notes, options)).toEqual(filterForm(options) + "<p>No notes.</p>");
  });

  it("tied names keep the given order", () => {
    const upper = { name: "Note", href: "/n/Note", description: undefined, tags: [], hooks: [] };
    const lower = { name: "note", href: "/n/note", description: undefined, tags: [], hooks: [] };
    const options = { tag: undefined, hook: undefined };
    expect(noteListPage([upper, lower], options)).toEqual(
      filterForm(options) +
        noteItems([
          { name: "Note", href: "/n/Note", description: undefined, tags: [], hooks: [] },
          { name: "note", href: "/n/note", description: undefined, tags: [], hooks: [] },
        ]),
    );
    expect(noteListPage([lower, upper], options)).toEqual(
      filterForm(options) +
        noteItems([
          { name: "note", href: "/n/note", description: undefined, tags: [], hooks: [] },
          { name: "Note", href: "/n/Note", description: undefined, tags: [], hooks: [] },
        ]),
    );
  });

  it("accents are ignored when sorting, so café and cafe tie and keep the given order", () => {
    const notes: NoteSummary[] = [
      { name: "café", href: "/n/café", description: undefined, tags: [], hooks: [] },
      { name: "cafe", href: "/n/cafe", description: undefined, tags: [], hooks: [] },
      { name: "bar", href: "/n/bar", description: undefined, tags: [], hooks: [] },
    ];
    const options = { tag: undefined, hook: undefined };
    expect(noteListPage(notes, options)).toEqual(
      filterForm(options) +
        noteItems([
          { name: "bar", href: "/n/bar", description: undefined, tags: [], hooks: [] },
          { name: "café", href: "/n/café", description: undefined, tags: [], hooks: [] },
          { name: "cafe", href: "/n/cafe", description: undefined, tags: [], hooks: [] },
        ]),
    );
  });

  it("an empty note list gives the filter form then exactly the no notes paragraph", () => {
    const options = { tag: undefined, hook: undefined };
    expect(noteListPage([], options)).toEqual(filterForm(options) + "<p>No notes.</p>");
  });

  it("when no note matches, the filter form is followed by exactly the no notes paragraph", () => {
    const notes: NoteSummary[] = [
      { name: "alpha", href: "/n/alpha", description: undefined, tags: ["misc"], hooks: [] },
    ];
    const options = { tag: "project", hook: "review" };
    expect(noteListPage(notes, options)).toEqual(filterForm(options) + "<p>No notes.</p>");
  });
});

describe("filterForm contract", () => {
  it("opens with the GET form to slash with class filter", () => {
    expect(filterForm({ tag: undefined, hook: undefined })).toMatch(
      /^<form class="filter" method="get" action="\/">/,
    );
  });

  it("ends with the closing form tag", () => {
    expect(filterForm({ tag: undefined, hook: undefined })).toMatch(/<\/form>$/);
  });

  it("wraps a text input named tag in a Tag label", () => {
    const html = filterForm({ tag: undefined, hook: undefined });
    expect(html).toMatch(/<label>Tag <input\b(?=[^>]*\bname="tag")[^>]*><\/label>/);
  });

  it("wraps a text input named hook in a Hook label", () => {
    const html = filterForm({ tag: undefined, hook: undefined });
    expect(html).toMatch(/<label>Hook <input\b(?=[^>]*\bname="hook")[^>]*><\/label>/);
  });

  it("holds the typed tag and hook values in their inputs", () => {
    const html = filterForm({ tag: "project", hook: "review" });
    expect(html).toMatch(/<input\b(?=[^>]*\bname="tag")(?=[^>]*\bvalue="project")[^>]*>/);
    expect(html).toMatch(/<input\b(?=[^>]*\bname="hook")(?=[^>]*\bvalue="review")[^>]*>/);
  });

  it("escapes the typed values in the inputs", () => {
    const html = filterForm({ tag: '"<&', hook: '"><script>' });
    expect(html).toMatch(/<input\b(?=[^>]*\bname="tag")(?=[^>]*\bvalue="&quot;&lt;&amp;")[^>]*>/);
    expect(html).not.toMatch(/<script>/);
  });

  it("has a Filter submit button", () => {
    expect(filterForm({ tag: undefined, hook: undefined })).toMatch(
      /(<button\b[^>]*>\s*Filter\s*<\/button>|<input\b(?=[^>]*\btype="submit")(?=[^>]*\bvalue="Filter")[^>]*>)/,
    );
  });

  it("lists the Tag field, then the Hook field, then the Filter button, then the closing form tag", () => {
    expect(filterForm({ tag: undefined, hook: undefined })).toMatch(
      /Tag[\s\S]*Hook[\s\S]*Filter[\s\S]*<\/form>$/,
    );
  });

  it("filterForm gives the exact form with escaped values, empty for undefined", () => {
    expect([
      filterForm({ tag: 'a"<b>', hook: undefined }),
      filterForm({ tag: undefined, hook: " x " }),
    ]).toStrictEqual([
      '<form class="filter" method="get" action="/"><label>Tag <input name="tag" value="a&quot;&lt;b&gt;"></label> <label>Hook <input name="hook" value=""></label> <button type="submit">Filter</button></form>',
      '<form class="filter" method="get" action="/"><label>Tag <input name="tag" value=""></label> <label>Hook <input name="hook" value=" x "></label> <button type="submit">Filter</button></form>',
    ]);
  });
});
