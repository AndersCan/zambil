import { describe, expect, it } from "vite-plus/test";
import { filterForm, noteListPage } from "./note-list-page.ts";
import type { NoteSummary } from "../server/host-types.ts";

interface NoteOptions {
  tags: string[];
  hooks: string[];
}

function note(name: string, options: NoteOptions): NoteSummary {
  return {
    name,
    href: `/n/${name}`,
    description: undefined,
    tags: options.tags,
    hooks: options.hooks,
  };
}

describe("noteListPage", () => {
  it("lists the filter form then the notes sorted by name", () => {
    const notes = [note("beta", { tags: [], hooks: [] }), note("alpha", { tags: [], hooks: [] })];
    const options = { tag: undefined, hook: undefined };
    expect(noteListPage(notes, options)).toStrictEqual(
      filterForm(options) +
        '<ul class="notes"><li><a href="/n/alpha">alpha</a></li><li><a href="/n/beta">beta</a></li></ul>',
    );
  });

  it("filters by tag, including child tags, ignoring case and a leading hash", () => {
    const notes = [
      note("a", { tags: ["#Project/Web"], hooks: [] }),
      note("b", { tags: ["misc"], hooks: [] }),
      note("c", { tags: ["projectile"], hooks: [] }),
    ];
    const body = noteListPage(notes, { tag: "#PROJECT", hook: undefined });
    expect(body).toMatch(/href="\/n\/a"/);
    expect(body).not.toMatch(/href="\/n\/b"/);
    expect(body).not.toMatch(/href="\/n\/c"/);
  });

  it("a tag that is only a hash does not filter", () => {
    const notes = [note("a", { tags: [], hooks: [] })];
    expect(noteListPage(notes, { tag: "#", hook: undefined })).toMatch(/href="\/n\/a"/);
  });

  it("a hook filter is exact and case sensitive", () => {
    const notes = [
      note("a", { tags: [], hooks: ["review"] }),
      note("b", { tags: [], hooks: ["Review"] }),
    ];
    const body = noteListPage(notes, { tag: undefined, hook: "review" });
    expect(body).toMatch(/href="\/n\/a"/);
    expect(body).not.toMatch(/href="\/n\/b"/);
  });

  it("a note needs both the tag and the hook", () => {
    const notes = [note("a", { tags: ["p"], hooks: ["h"] }), note("b", { tags: ["p"], hooks: [] })];
    const body = noteListPage(notes, { tag: "p", hook: "h" });
    expect(body).toMatch(/href="\/n\/a"/);
    expect(body).not.toMatch(/href="\/n\/b"/);
  });

  it("no notes, or none matching, gives the no notes paragraph after the form", () => {
    const options = { tag: "x", hook: undefined };
    expect(noteListPage([], options)).toStrictEqual(filterForm(options) + "<p>No notes.</p>");
    expect(noteListPage([note("a", { tags: ["y"], hooks: [] })], options)).toStrictEqual(
      filterForm(options) + "<p>No notes.</p>",
    );
  });

  it("keeps the given order for names that tie", () => {
    const lower = note("note", { tags: [], hooks: [] });
    const upper = note("Note", { tags: [], hooks: [] });
    const body = noteListPage([upper, lower], { tag: undefined, hook: undefined });
    expect(body.indexOf('href="/n/Note"')).toBeLessThan(body.indexOf('href="/n/note"'));
  });
});

describe("filterForm", () => {
  it("writes the typed values escaped, and empty for undefined", () => {
    expect(filterForm({ tag: 'a"<b', hook: undefined })).toStrictEqual(
      '<form class="filter" method="get" action="/"><label>Tag <input name="tag" value="a&quot;&lt;b"></label> <label>Hook <input name="hook" value=""></label> <button type="submit">Filter</button></form>',
    );
  });

  it("keeps spaces, since the typed value is not trimmed", () => {
    expect(filterForm({ tag: undefined, hook: " x " })).toMatch(/name="hook" value=" x "/);
  });
});
