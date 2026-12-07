import { describe, expect, it } from "vite-plus/test";
import { noteListPage } from "./note-list-page.ts";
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
