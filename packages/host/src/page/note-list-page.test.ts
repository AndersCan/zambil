import { describe, expect, it } from "vite-plus/test";
import { noteListPage } from "./note-list-page.ts";
import type { NoteSummary } from "../server/host-types.ts";

const emptyForm = `<form method="get" action="/"><label>Tag <input name="tag" value=""></label> <label>Hook <input name="hook" value=""></label> <button type="submit">Filter</button></form>`;

describe("noteListPage branches", () => {
  it("a tag of only a hash does not filter", () => {
    const notes: NoteSummary[] = [
      { name: "alpha", href: "/n/alpha", description: undefined, tags: [], hooks: [] },
    ];
    const body = noteListPage(notes, { tag: "#", hook: undefined });
    const hashForm = emptyForm.replace('name="tag" value=""', 'name="tag" value="#"');
    expect(body).toStrictEqual(`${hashForm}<ul><li><a href="/n/alpha">alpha</a></li></ul>`);
  });

  it("a note without description or tags renders only its link", () => {
    const notes: NoteSummary[] = [
      { name: "alpha", href: "/n/alpha", description: undefined, tags: [], hooks: [] },
    ];
    const body = noteListPage(notes, { tag: undefined, hook: undefined });
    expect(body).toStrictEqual(`${emptyForm}<ul><li><a href="/n/alpha">alpha</a></li></ul>`);
  });

  it("a note with a description and tags renders them after its link in order", () => {
    const notes: NoteSummary[] = [
      {
        name: "alpha",
        href: "/n/alpha",
        description: "Plan",
        tags: ["roadmap", "quarterly"],
        hooks: [],
      },
    ];
    const body = noteListPage(notes, { tag: undefined, hook: undefined });
    expect(body).toStrictEqual(
      `${emptyForm}<ul><li><a href="/n/alpha">alpha</a> <span class="description">Plan</span> <span class="tags">roadmap quarterly</span></li></ul>`,
    );
  });

  it("a tag filter keeps a note whose matching tag is not its first", () => {
    const notes: NoteSummary[] = [
      {
        name: "alpha",
        href: "/n/alpha",
        description: undefined,
        tags: ["misc", "project"],
        hooks: [],
      },
    ];
    const body = noteListPage(notes, { tag: "project", hook: undefined });
    expect(body).toMatch(/href="\/n\/alpha"/);
  });

  it("a tag filter drops a note none of whose tags match", () => {
    const notes: NoteSummary[] = [
      {
        name: "alpha",
        href: "/n/alpha",
        description: undefined,
        tags: ["misc", "notes"],
        hooks: [],
      },
    ];
    const body = noteListPage(notes, { tag: "project", hook: undefined });
    expect(body).toMatch(/<p>No notes\.<\/p>/);
  });

  it("a tag filter drops a tag that only shares a prefix without a slash", () => {
    const notes: NoteSummary[] = [
      { name: "alpha", href: "/n/alpha", description: undefined, tags: ["projects"], hooks: [] },
    ];
    const body = noteListPage(notes, { tag: "project", hook: undefined });
    expect(body).not.toMatch(/href="\/n\/alpha"/);
  });

  it("a hook filter matches the whole hook name, not a prefix of it", () => {
    const notes: NoteSummary[] = [
      { name: "alpha", href: "/n/alpha", description: undefined, tags: [], hooks: ["reviews"] },
    ];
    const body = noteListPage(notes, { tag: undefined, hook: "review" });
    expect(body).toMatch(/<p>No notes\.<\/p>/);
  });

  it("a hook filter drops a note with no hooks", () => {
    const notes: NoteSummary[] = [
      { name: "alpha", href: "/n/alpha", description: undefined, tags: ["project"], hooks: [] },
    ];
    const body = noteListPage(notes, { tag: undefined, hook: "review" });
    expect(body).not.toMatch(/href="\/n\/alpha"/);
  });

  it("a note matching the tag but not the hook is dropped when both filters are set", () => {
    const notes: NoteSummary[] = [
      {
        name: "alpha",
        href: "/n/alpha",
        description: undefined,
        tags: ["project"],
        hooks: ["deploy"],
      },
    ];
    const body = noteListPage(notes, { tag: "project", hook: "review" });
    expect(body).toMatch(/<p>No notes\.<\/p>/);
  });

  it("the typed filters are escaped in the form fields", () => {
    const body = noteListPage([], { tag: 'a&b"', hook: "<i>" });
    expect(body).toStrictEqual(
      `<form method="get" action="/"><label>Tag <input name="tag" value="a&amp;b&quot;"></label> <label>Hook <input name="hook" value="&lt;i&gt;"></label> <button type="submit">Filter</button></form><p>No notes.</p>`,
    );
  });

  it("notes are sorted by name ignoring case, with the earlier name first", () => {
    const notes: NoteSummary[] = [
      { name: "b", href: "/n/b", description: undefined, tags: [], hooks: [] },
      { name: "A", href: "/n/A", description: undefined, tags: [], hooks: [] },
    ];
    const body = noteListPage(notes, { tag: undefined, hook: undefined });
    expect(body).toMatch(/\/n\/A[\s\S]*\/n\/b/);
    expect(body).not.toMatch(/\/n\/b[\s\S]*\/n\/A/);
  });
});
