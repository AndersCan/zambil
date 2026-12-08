import { describe, expect, test } from "vite-plus/test";
import { folderPage, noteItems } from "./folder-page.ts";
import type { NoteFolder, PlacedNote } from "./note-tree.ts";

function folderHref(path: string): string {
  return `/n/${path}`;
}

interface NoteOptions {
  path: string;
  extra?: Partial<PlacedNote>;
}

function note(name: string, options: NoteOptions): PlacedNote {
  return {
    name,
    href: `/n/${options.path}`,
    description: undefined,
    tags: [],
    hooks: [],
    path: options.path,
    ...options.extra,
  };
}

interface FolderOptions {
  path: string;
  parts?: Partial<NoteFolder>;
}

function folder(name: string, options: FolderOptions): NoteFolder {
  return { name, path: options.path, folders: [], notes: [], ...options.parts };
}

describe("folderPage contract", () => {
  test("root with one note joins filter form, root crumb and notes with newlines", () => {
    const root = folder("", {
      path: "",
      parts: { notes: [note("a.md", { path: "a.md", extra: { name: "a" } })] },
    });
    expect(folderPage(root, { folderHref, filterForm: "FORM" })).toEqual(
      `FORM\n<nav class="crumbs" aria-label="Folder"><span aria-current="page">Notes</span></nav>\n<ul class="notes"><li><a href="/n/a.md">a</a></li></ul>`,
    );
  });

  test("an empty filter form is still the first part, so the result starts with a newline", () => {
    const root = folder("", {
      path: "",
      parts: { notes: [note("a.md", { path: "a.md", extra: { name: "a" } })] },
    });
    expect(folderPage(root, { folderHref, filterForm: "" })).toEqual(
      `\n<nav class="crumbs" aria-label="Folder"><span aria-current="page">Notes</span></nav>\n<ul class="notes"><li><a href="/n/a.md">a</a></li></ul>`,
    );
  });

  test("an empty root with no children gives No notes in place of the cards and notes", () => {
    const root = folder("", { path: "" });
    expect(folderPage(root, { folderHref, filterForm: "FORM" })).toEqual(
      `FORM\n<nav class="crumbs" aria-label="Folder"><span aria-current="page">Notes</span></nav>\n<p>No notes.</p>`,
    );
  });

  test("breadcrumb links each ancestor to folderHref of the path up to it, the folder itself is a span", () => {
    const deep = folder("c", { path: "a/b/c" });
    expect(folderPage(deep, { folderHref, filterForm: "FORM" })).toEqual(
      `FORM\n<nav class="crumbs" aria-label="Folder"><a href="/n/">Notes</a> / <a href="/n/a">a</a> / <a href="/n/a/b">b</a> / <span aria-current="page">c</span></nav>\n<p>No notes.</p>`,
    );
  });

  test("a one-segment folder links only Notes before its own span", () => {
    const ops = folder("ops", {
      path: "ops",
      parts: { notes: [note("x.md", { path: "ops/x.md", extra: { name: "x" } })] },
    });
    expect(folderPage(ops, { folderHref, filterForm: "" })).toEqual(
      `\n<nav class="crumbs" aria-label="Folder"><a href="/n/">Notes</a> / <span aria-current="page">ops</span></nav>\n<ul class="notes"><li><a href="/n/ops/x.md">x</a></li></ul>`,
    );
  });

  test("breadcrumb text and hrefs are escaped with escapeHtml", () => {
    const odd = folder("x<y", { path: "x<y" });
    const options = {
      folderHref: (path: string): string => `/n/${path}?a=1&b=2`,
      filterForm: "",
    };
    expect(folderPage(odd, options)).toEqual(
      `\n<nav class="crumbs" aria-label="Folder"><a href="/n/?a=1&amp;b=2">Notes</a> / <span aria-current="page">x&lt;y</span></nav>\n<p>No notes.</p>`,
    );
  });

  test("subfolders become cards in the given order, with 1 note or N notes counted below them", () => {
    const root = folder("", {
      path: "",
      parts: {
        folders: [
          folder("docs", {
            path: "docs",
            parts: {
              notes: [note("d1.md", { path: "docs/d1.md" })],
              folders: [
                folder("sub", {
                  path: "docs/sub",
                  parts: { notes: [note("d2.md", { path: "docs/sub/d2.md" })] },
                }),
              ],
            },
          }),
          folder("ops", {
            path: "ops",
            parts: { notes: [note("o1.md", { path: "ops/o1.md" })] },
          }),
        ],
      },
    });
    const html = folderPage(root, { folderHref, filterForm: "" });
    expect(html).toMatch(
      /^\n<nav class="crumbs" aria-label="Folder"><span aria-current="page">Notes<\/span><\/nav>\n<ul class="cards">\s*<li><a class="card" href="\/n\/docs"><span class="card-name">docs<\/span><span class="card-count">2 notes<\/span><\/a><\/li>\s*<li><a class="card" href="\/n\/ops"><span class="card-name">ops<\/span><span class="card-count">1 note<\/span><\/a><\/li>\s*<\/ul>$/,
    );
    expect(html).not.toMatch(/No notes/);
  });

  test("cards come before the notes list when a folder has both", () => {
    const root = folder("", {
      path: "",
      parts: {
        folders: [
          folder("ops", {
            path: "ops",
            parts: { notes: [note("o1.md", { path: "ops/o1.md" })] },
          }),
        ],
        notes: [note("readme.md", { path: "readme.md", extra: { name: "readme" } })],
      },
    });
    expect(folderPage(root, { folderHref, filterForm: "" })).toMatch(
      /^\n<nav class="crumbs" aria-label="Folder"><span aria-current="page">Notes<\/span><\/nav>\n<ul class="cards">\s*<li>.*<\/li>\s*<\/ul>\n<ul class="notes"><li><a href="\/n\/readme\.md">readme<\/a><\/li><\/ul>$/s,
    );
  });

  test("card names and hrefs are escaped", () => {
    const root = folder("", {
      path: "",
      parts: {
        folders: [
          folder("<b>", {
            path: "ops",
            parts: { notes: [note("o1.md", { path: "ops/o1.md" })] },
          }),
        ],
      },
    });
    const options = {
      folderHref: (path: string): string => `/n/${path}?x=1&y=2`,
      filterForm: "",
    };
    expect(folderPage(root, options)).toMatch(
      /<a class="card" href="\/n\/ops\?x=1&amp;y=2"><span class="card-name">&lt;b&gt;<\/span><span class="card-count">1 note<\/span><\/a>/,
    );
  });
});

describe("noteItems contract", () => {
  test("an empty list gives an empty ul", () => {
    expect(noteItems([])).toEqual(`<ul class="notes"></ul>`);
  });

  test("a note with a description and two tags gives its link, description and tags in order", () => {
    const notes = [
      note("A", {
        path: "a.md",
        extra: { href: "/n/a.md", description: "Desc", tags: ["x", "y"] },
      }),
    ];
    expect(noteItems(notes)).toEqual(
      `<ul class="notes"><li><a href="/n/a.md">A</a><p class="description">Desc</p><p class="tags"><span class="tag">x</span> <span class="tag">y</span></p></li></ul>`,
    );
  });

  test("an undefined description gives no description paragraph", () => {
    const notes = [
      note("A", {
        path: "a.md",
        extra: { href: "/n/a.md", description: undefined, tags: ["x"] },
      }),
    ];
    expect(noteItems(notes)).toEqual(
      `<ul class="notes"><li><a href="/n/a.md">A</a><p class="tags"><span class="tag">x</span></p></li></ul>`,
    );
  });

  test("an empty description string is still a description paragraph, and no tags give no tags paragraph", () => {
    const notes = [
      note("A", { path: "a.md", extra: { href: "/n/a.md", description: "", tags: [] } }),
    ];
    expect(noteItems(notes)).toEqual(
      `<ul class="notes"><li><a href="/n/a.md">A</a><p class="description"></p></li></ul>`,
    );
  });

  test("name, href, description and tags are escaped, and existing entities are escaped too", () => {
    const notes = [
      note("<A & 'B'>&lt;", {
        path: "a.md",
        extra: {
          href: "/n/a?x=1&y=2",
          description: `"quoted"`,
          tags: ["<t>"],
        },
      }),
    ];
    expect(noteItems(notes)).toEqual(
      `<ul class="notes"><li><a href="/n/a?x=1&amp;y=2">&lt;A &amp; &#39;B&#39;&gt;&amp;lt;</a><p class="description">&quot;quoted&quot;</p><p class="tags"><span class="tag">&lt;t&gt;</span></p></li></ul>`,
    );
  });

  test("notes appear in the given order", () => {
    const notes = [
      note("B", { path: "b.md", extra: { href: "/n/b.md" } }),
      note("A", { path: "a.md", extra: { href: "/n/a.md" } }),
    ];
    expect(noteItems(notes)).toMatch(
      /^<ul class="notes">\s*<li><a href="\/n\/b\.md">B<\/a><\/li>\s*<li><a href="\/n\/a\.md">A<\/a><\/li>\s*<\/ul>$/,
    );
  });
});
