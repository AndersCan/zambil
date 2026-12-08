import { describe, expect, test } from "vite-plus/test";
import type { NoteFolder, PlacedNote } from "./note-tree.ts";
import { renderNoteTree, type RenderNoteTreeOptions } from "./render-note-tree.ts";

interface NoteOptions {
  name: string;
  href: string;
}

function note(path: string, options: NoteOptions): PlacedNote {
  return {
    path,
    name: options.name,
    href: options.href,
    description: undefined,
    tags: [],
    hooks: [],
  };
}

interface FolderOptions {
  path: string;
  folders: NoteFolder[];
  notes: PlacedNote[];
}

function folder(name: string, options: FolderOptions): NoteFolder {
  return { name, path: options.path, folders: options.folders, notes: options.notes };
}

interface ViewOptions {
  currentHref?: string;
  currentFolder?: string;
}

function view(options: ViewOptions): RenderNoteTreeOptions {
  return { currentHref: options.currentHref, currentFolder: options.currentFolder };
}

const NAV = '<nav class="tree" aria-label="Notes">';

// Flat tree: folder b (Bee), folder a (Ay), then root note Zed. Tree order is b before a.
const flat = folder("", {
  path: "",
  folders: [
    folder("b", {
      path: "b",
      folders: [],
      notes: [note("b/bee.md", { name: "Bee", href: "/b/bee" })],
    }),
    folder("a", {
      path: "a",
      folders: [],
      notes: [note("a/ay.md", { name: "Ay", href: "/a/ay" })],
    }),
  ],
  notes: [note("zed.md", { name: "Zed", href: "/zed" })],
});

// Nested tree: a contains folder b (Deep) and note Top.
const deep = note("a/b/deep.md", { name: "Deep", href: "/a/b/deep" });
const top = note("a/top.md", { name: "Top", href: "/a/top" });
const nested = folder("", {
  path: "",
  folders: [
    folder("a", {
      path: "a",
      folders: [folder("b", { path: "a/b", folders: [], notes: [deep] })],
      notes: [top],
    }),
  ],
  notes: [],
});

describe("renderNoteTree", () => {
  test("a root with no folder and no note gives the No notes paragraph", () => {
    expect(
      renderNoteTree(folder("", { path: "", folders: [], notes: [] }), view({})),
    ).toStrictEqual(`${NAV}<p>No notes.</p></nav>`);
  });

  test("a root with one note and no folder gives a list with one file item", () => {
    const tree = folder("", {
      path: "",
      folders: [],
      notes: [note("alpha.md", { name: "Alpha", href: "/alpha" })],
    });
    expect(renderNoteTree(tree, view({}))).toStrictEqual(
      `${NAV}<ul><li class="file"><a href="/alpha">Alpha</a></li></ul></nav>`,
    );
  });

  test("folders come first, then notes, each in the tree's order (not re-sorted)", () => {
    expect(renderNoteTree(flat, view({}))).toStrictEqual(
      `${NAV}<ul>` +
        `<li class="folder"><details><summary>b</summary><ul><li class="file"><a href="/b/bee">Bee</a></li></ul></details></li>` +
        `<li class="folder"><details><summary>a</summary><ul><li class="file"><a href="/a/ay">Ay</a></li></ul></details></li>` +
        `<li class="file"><a href="/zed">Zed</a></li>` +
        `</ul></nav>`,
    );
  });

  test("a folder's LIST is its own list: child folder, then its notes, inside the folder", () => {
    expect(renderNoteTree(nested, view({}))).toStrictEqual(
      `${NAV}<ul>` +
        `<li class="folder"><details><summary>a</summary><ul>` +
        `<li class="folder"><details><summary>b</summary><ul><li class="file"><a href="/a/b/deep">Deep</a></li></ul></details></li>` +
        `<li class="file"><a href="/a/top">Top</a></li>` +
        `</ul></details></li>` +
        `</ul></nav>`,
    );
  });

  test("the note at currentHref opens its own folder and every folder above it", () => {
    expect(renderNoteTree(nested, view({ currentHref: "/a/b/deep" }))).toStrictEqual(
      `${NAV}<ul>` +
        `<li class="folder"><details open><summary>a</summary><ul>` +
        `<li class="folder"><details open><summary>b</summary><ul><li class="file"><a href="/a/b/deep" aria-current="page">Deep</a></li></ul></details></li>` +
        `<li class="file"><a href="/a/top">Top</a></li>` +
        `</ul></details></li>` +
        `</ul></nav>`,
    );
  });

  test("a note directly in folder a opens a but not the folder b below it", () => {
    expect(renderNoteTree(nested, view({ currentHref: "/a/top" }))).toStrictEqual(
      `${NAV}<ul>` +
        `<li class="folder"><details open><summary>a</summary><ul>` +
        `<li class="folder"><details><summary>b</summary><ul><li class="file"><a href="/a/b/deep">Deep</a></li></ul></details></li>` +
        `<li class="file"><a href="/a/top" aria-current="page">Top</a></li>` +
        `</ul></details></li>` +
        `</ul></nav>`,
    );
  });

  test("currentFolder equal to a folder's path opens that folder and the folders above it", () => {
    expect(renderNoteTree(nested, view({ currentFolder: "a/b" }))).toStrictEqual(
      `${NAV}<ul>` +
        `<li class="folder"><details open><summary>a</summary><ul>` +
        `<li class="folder"><details open><summary>b</summary><ul><li class="file"><a href="/a/b/deep">Deep</a></li></ul></details></li>` +
        `<li class="file"><a href="/a/top">Top</a></li>` +
        `</ul></details></li>` +
        `</ul></nav>`,
    );
  });

  test("a folder path above currentFolder opens, even when currentFolder is not in the tree", () => {
    expect(renderNoteTree(nested, view({ currentFolder: "a/c" }))).toStrictEqual(
      `${NAV}<ul>` +
        `<li class="folder"><details open><summary>a</summary><ul>` +
        `<li class="folder"><details><summary>b</summary><ul><li class="file"><a href="/a/b/deep">Deep</a></li></ul></details></li>` +
        `<li class="file"><a href="/a/top">Top</a></li>` +
        `</ul></details></li>` +
        `</ul></nav>`,
    );
  });

  test("a is above a/b but not above ab: folder ab opens for currentFolder ab, folder a stays closed", () => {
    const tree = folder("", {
      path: "",
      folders: [
        folder("a", {
          path: "a",
          folders: [],
          notes: [note("a/x.md", { name: "X", href: "/a/x" })],
        }),
        folder("ab", {
          path: "ab",
          folders: [],
          notes: [note("ab/y.md", { name: "Y", href: "/ab/y" })],
        }),
      ],
      notes: [],
    });
    expect(renderNoteTree(tree, view({ currentFolder: "ab" }))).toStrictEqual(
      `${NAV}<ul>` +
        `<li class="folder"><details><summary>a</summary><ul><li class="file"><a href="/a/x">X</a></li></ul></details></li>` +
        `<li class="folder"><details open><summary>ab</summary><ul><li class="file"><a href="/ab/y">Y</a></li></ul></details></li>` +
        `</ul></nav>`,
    );
  });

  test("a note at the root opens no folder, and gets aria-current when its href is currentHref", () => {
    expect(renderNoteTree(flat, view({ currentHref: "/zed" }))).toStrictEqual(
      `${NAV}<ul>` +
        `<li class="folder"><details><summary>b</summary><ul><li class="file"><a href="/b/bee">Bee</a></li></ul></details></li>` +
        `<li class="folder"><details><summary>a</summary><ul><li class="file"><a href="/a/ay">Ay</a></li></ul></details></li>` +
        `<li class="file"><a href="/zed" aria-current="page">Zed</a></li>` +
        `</ul></nav>`,
    );
  });

  test("aria-current goes after the href inside a folder, and only on the matching note", () => {
    expect(renderNoteTree(flat, view({ currentHref: "/b/bee" }))).toStrictEqual(
      `${NAV}<ul>` +
        `<li class="folder"><details open><summary>b</summary><ul><li class="file"><a href="/b/bee" aria-current="page">Bee</a></li></ul></details></li>` +
        `<li class="folder"><details><summary>a</summary><ul><li class="file"><a href="/a/ay">Ay</a></li></ul></details></li>` +
        `<li class="file"><a href="/zed">Zed</a></li>` +
        `</ul></nav>`,
    );
  });

  test("currentHref is compared exactly: a different letter case does not match", () => {
    expect(renderNoteTree(flat, view({ currentHref: "/B/BEE" }))).toStrictEqual(
      `${NAV}<ul>` +
        `<li class="folder"><details><summary>b</summary><ul><li class="file"><a href="/b/bee">Bee</a></li></ul></details></li>` +
        `<li class="folder"><details><summary>a</summary><ul><li class="file"><a href="/a/ay">Ay</a></li></ul></details></li>` +
        `<li class="file"><a href="/zed">Zed</a></li>` +
        `</ul></nav>`,
    );
  });

  test("NAME and HREF are escaped once, with no entity added or removed beyond escapeHtml", () => {
    const tree = folder("", {
      path: "",
      folders: [],
      notes: [note("x.md", { name: `Tom & "Jerry" <1> it's &lt;`, href: `/a?x=1&y="2"'` })],
    });
    expect(renderNoteTree(tree, view({}))).toStrictEqual(
      `${NAV}<ul>` +
        `<li class="file"><a href="/a?x=1&amp;y=&quot;2&quot;&#39;">Tom &amp; &quot;Jerry&quot; &lt;1&gt; it&#39;s &amp;lt;</a></li>` +
        `</ul></nav>`,
    );
  });

  test("a folder's NAME in its summary is escaped", () => {
    const tree = folder("", {
      path: "",
      folders: [
        folder("R&D <x>", {
          path: "R&D <x>",
          folders: [],
          notes: [note("R&D <x>/n.md", { name: "N", href: "/n" })],
        }),
      ],
      notes: [],
    });
    expect(renderNoteTree(tree, view({}))).toStrictEqual(
      `${NAV}<ul>` +
        `<li class="folder"><details><summary>R&amp;D &lt;x&gt;</summary><ul><li class="file"><a href="/n">N</a></li></ul></details></li>` +
        `</ul></nav>`,
    );
  });

  test("currentHref matches the raw href, before escaping, and the escaped href is still printed", () => {
    const tree = folder("", {
      path: "",
      folders: [],
      notes: [note("x.md", { name: "Tom", href: `/a?x=1&y="2"'` })],
    });
    expect(renderNoteTree(tree, view({ currentHref: `/a?x=1&y="2"'` }))).toStrictEqual(
      `${NAV}<ul>` +
        `<li class="file"><a href="/a?x=1&amp;y=&quot;2&quot;&#39;" aria-current="page">Tom</a></li>` +
        `</ul></nav>`,
    );
  });

  test("the output has no newlines", () => {
    expect(renderNoteTree(nested, view({ currentHref: "/a/b/deep" }))).toMatch(/^[^\r\n]*$/);
  });
});
