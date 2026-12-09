import { describe, expect, test } from "vite-plus/test";
import { backlinksSection } from "./backlinks-section.ts";

describe("backlinksSection", () => {
  test("no notes give the empty line inside the section", () => {
    expect(backlinksSection([])).toBe(
      '<section class="backlinks" aria-label="Linked from"><h2>Linked from</h2><p>No notes link here.</p></section>',
    );
  });

  test("notes are listed as escaped links with their descriptions", () => {
    const notes = [
      { name: "a<b", href: "/path/a.md", description: "Says why.", tags: [], hooks: [] },
      { name: "c", href: "/path/c.md", description: undefined, tags: [], hooks: [] },
    ];
    expect(backlinksSection(notes)).toBe(
      '<section class="backlinks" aria-label="Linked from"><h2>Linked from</h2><ul class="notes">' +
        '<li><a href="/path/a.md">a&lt;b</a><p class="description">Says why.</p></li>' +
        '<li><a href="/path/c.md">c</a></li></ul></section>',
    );
  });
});
