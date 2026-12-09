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

const ROOT_CRUMB = `<nav class="crumbs" aria-label="Folder"><span aria-current="page">Notes</span></nav>`;

describe("folderPage", () => {
  test("a root with a note gives the root crumb and the notes", () => {
    const root = folder("", {
      path: "",
      parts: { notes: [note("a", { path: "a.md" })] },
    });
    expect(folderPage(root, { folderHref })).toBe(
      `${ROOT_CRUMB}\n<ul class="notes"><li><a href="/n/a.md">a</a></li></ul>`,
    );
  });

  test("a new-note href puts an escaped New note link right after the crumbs", () => {
    const root = folder("", { path: "" });
    expect(folderPage(root, { folderHref, newNoteHref: '/new/"x"' })).toBe(
      `${ROOT_CRUMB}\n<p class="note-actions"><a href="/new/&quot;x&quot;">New note</a></p>\n<p>No notes.</p>`,
    );
  });

  test("an empty root gives the root crumb and No notes", () => {
    const root = folder("", { path: "" });
    expect(folderPage(root, { folderHref })).toBe(`${ROOT_CRUMB}\n<p>No notes.</p>`);
  });

  test("a deep folder links each ancestor and leaves itself as a span", () => {
    const deep = folder("c", { path: "a/b/c" });
    expect(folderPage(deep, { folderHref })).toBe(
      `<nav class="crumbs" aria-label="Folder"><a href="/n/">Notes</a> / <a href="/n/a">a</a> / <a href="/n/a/b">b</a> / <span aria-current="page">c</span></nav>\n<p>No notes.</p>`,
    );
  });

  test("a one-segment folder links only Notes before its own span", () => {
    const ops = folder("ops", {
      path: "ops",
      parts: { notes: [note("x", { path: "ops/x.md" })] },
    });
    expect(folderPage(ops, { folderHref })).toBe(
      `<nav class="crumbs" aria-label="Folder"><a href="/n/">Notes</a> / <span aria-current="page">ops</span></nav>\n<ul class="notes"><li><a href="/n/ops/x.md">x</a></li></ul>`,
    );
  });

  test("crumb text and hrefs are escaped", () => {
    const odd = folder("x<y", { path: "x<y" });
    const options = {
      folderHref: (path: string): string => `/n/${path}?a=1&b=2`,
    };
    expect(folderPage(odd, options)).toBe(
      `<nav class="crumbs" aria-label="Folder"><a href="/n/?a=1&amp;b=2">Notes</a> / <span aria-current="page">x&lt;y</span></nav>\n<p>No notes.</p>`,
    );
  });

  test("subfolders become cards in order, counting notes below each, with no No notes line", () => {
    const root = folder("", {
      path: "",
      parts: {
        folders: [
          folder("docs", {
            path: "docs",
            parts: {
              notes: [note("d1", { path: "docs/d1.md" })],
              folders: [
                folder("sub", {
                  path: "docs/sub",
                  parts: { notes: [note("d2", { path: "docs/sub/d2.md" })] },
                }),
              ],
            },
          }),
          folder("ops", {
            path: "ops",
            parts: { notes: [note("o1", { path: "ops/o1.md" })] },
          }),
        ],
      },
    });
    expect(folderPage(root, { folderHref })).toBe(
      `${ROOT_CRUMB}\n<ul class="cards"><li><a class="card" href="/n/docs"><span class="card-name">docs</span><span class="card-count">2 notes</span></a></li><li><a class="card" href="/n/ops"><span class="card-name">ops</span><span class="card-count">1 note</span></a></li></ul>`,
    );
  });

  test("cards come before the notes when a folder has both", () => {
    const root = folder("", {
      path: "",
      parts: {
        folders: [
          folder("ops", {
            path: "ops",
            parts: { notes: [note("o1", { path: "ops/o1.md" })] },
          }),
        ],
        notes: [note("readme", { path: "readme.md" })],
      },
    });
    expect(folderPage(root, { folderHref })).toBe(
      `${ROOT_CRUMB}\n<ul class="cards"><li><a class="card" href="/n/ops"><span class="card-name">ops</span><span class="card-count">1 note</span></a></li></ul>\n<ul class="notes"><li><a href="/n/readme.md">readme</a></li></ul>`,
    );
  });

  test("card names and hrefs are escaped", () => {
    const root = folder("", {
      path: "",
      parts: {
        folders: [
          folder("<b>", {
            path: "ops",
            parts: { notes: [note("o1", { path: "ops/o1.md" })] },
          }),
        ],
      },
    });
    const options = {
      folderHref: (path: string): string => `/n/${path}?x=1&y=2`,
    };
    expect(folderPage(root, options)).toBe(
      `${ROOT_CRUMB}\n<ul class="cards"><li><a class="card" href="/n/ops?x=1&amp;y=2"><span class="card-name">&lt;b&gt;</span><span class="card-count">1 note</span></a></li></ul>`,
    );
  });
});

describe("noteItems", () => {
  test("an empty list gives an empty ul", () => {
    expect(noteItems([])).toBe(`<ul class="notes"></ul>`);
  });

  test("description and tags follow the link in order, tags space-separated", () => {
    const notes = [
      note("A", {
        path: "a.md",
        extra: { href: "/n/a.md", description: "Desc", tags: ["x", "y"] },
      }),
    ];
    expect(noteItems(notes)).toBe(
      `<ul class="notes"><li><a href="/n/a.md">A</a><p class="description">Desc</p><p class="tags"><span class="tag">x</span> <span class="tag">y</span></p></li></ul>`,
    );
  });

  test("an undefined description and no tags give only the link", () => {
    const notes = [
      note("A", { path: "a.md", extra: { href: "/n/a.md", description: undefined, tags: [] } }),
    ];
    expect(noteItems(notes)).toBe(`<ul class="notes"><li><a href="/n/a.md">A</a></li></ul>`);
  });

  test("an undefined description with one tag gives only the tags paragraph", () => {
    const notes = [
      note("A", { path: "a.md", extra: { href: "/n/a.md", description: undefined, tags: ["x"] } }),
    ];
    expect(noteItems(notes)).toBe(
      `<ul class="notes"><li><a href="/n/a.md">A</a><p class="tags"><span class="tag">x</span></p></li></ul>`,
    );
  });

  test("an empty description string still gives a description paragraph", () => {
    const notes = [note("A", { path: "a.md", extra: { href: "/n/a.md", description: "" } })];
    expect(noteItems(notes)).toBe(
      `<ul class="notes"><li><a href="/n/a.md">A</a><p class="description"></p></li></ul>`,
    );
  });

  test("name, href, description and tags are escaped", () => {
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
    expect(noteItems(notes)).toBe(
      `<ul class="notes"><li><a href="/n/a?x=1&amp;y=2">&lt;A &amp; &#39;B&#39;&gt;&amp;lt;</a><p class="description">&quot;quoted&quot;</p><p class="tags"><span class="tag">&lt;t&gt;</span></p></li></ul>`,
    );
  });

  test("notes keep the given order", () => {
    const notes = [
      note("B", { path: "b.md", extra: { href: "/n/b.md" } }),
      note("A", { path: "a.md", extra: { href: "/n/a.md" } }),
    ];
    expect(noteItems(notes)).toBe(
      `<ul class="notes"><li><a href="/n/b.md">B</a></li><li><a href="/n/a.md">A</a></li></ul>`,
    );
  });
});
