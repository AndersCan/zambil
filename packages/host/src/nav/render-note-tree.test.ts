import { describe, expect, test } from "vite-plus/test";
import type { NoteFolder, PlacedNote } from "./note-tree.ts";
import { renderNoteTree } from "./render-note-tree.ts";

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
  folders?: NoteFolder[];
  notes?: PlacedNote[];
}

function folder(name: string, options: FolderOptions): NoteFolder {
  return {
    name,
    path: options.path,
    folders: options.folders ?? [],
    notes: options.notes ?? [],
  };
}

const NAV = '<nav class="tree" aria-label="Notes">';
const NONE = { currentHref: undefined, currentFolder: undefined };

describe("renderNoteTree happy path", () => {
  test("a folder with a note renders a closed details with its own list", () => {
    const tree = folder("", {
      path: "",
      folders: [
        folder("docs", {
          path: "docs",
          notes: [note("docs/a.md", { name: "A", href: "/docs/a" })],
        }),
      ],
    });
    expect(renderNoteTree(tree, NONE)).toStrictEqual(
      `${NAV}<ul><li class="folder"><details><summary>docs</summary>` +
        `<ul><li class="file"><a href="/docs/a">A</a></li></ul></details></li></ul></nav>`,
    );
  });

  test("the current note marks aria-current and opens every folder above it", () => {
    const deep = note("a/b/d.md", { name: "D", href: "/a/b/d" });
    const tree = folder("", {
      path: "",
      folders: [
        folder("a", {
          path: "a",
          folders: [folder("b", { path: "a/b", notes: [deep] })],
        }),
      ],
    });
    expect(renderNoteTree(tree, { currentHref: "/a/b/d", currentFolder: undefined })).toStrictEqual(
      `${NAV}<ul><li class="folder"><details open><summary>a</summary><ul>` +
        `<li class="folder"><details open><summary>b</summary><ul>` +
        `<li class="file"><a href="/a/b/d" aria-current="page">D</a></li>` +
        `</ul></details></li></ul></details></li></ul></nav>`,
    );
  });

  test("currentFolder opens that folder and its ancestors but not siblings", () => {
    const tree = folder("", {
      path: "",
      folders: [
        folder("a", {
          path: "a",
          folders: [
            folder("b", { path: "a/b", notes: [note("a/b/x.md", { name: "X", href: "/x" })] }),
          ],
        }),
        folder("c", { path: "c", notes: [note("c/y.md", { name: "Y", href: "/y" })] }),
      ],
    });
    expect(renderNoteTree(tree, { currentHref: undefined, currentFolder: "a/b" })).toStrictEqual(
      `${NAV}<ul><li class="folder"><details open><summary>a</summary><ul>` +
        `<li class="folder"><details open><summary>b</summary><ul>` +
        `<li class="file"><a href="/x">X</a></li></ul></details></li></ul></details></li>` +
        `<li class="folder"><details><summary>c</summary><ul>` +
        `<li class="file"><a href="/y">Y</a></li></ul></details></li></ul></nav>`,
    );
  });

  test("a name is escaped, and currentHref is compared against the raw href", () => {
    const tree = folder("", {
      path: "",
      notes: [note("q.md", { name: "A&B", href: "/q?x=<1>" })],
    });
    expect(
      renderNoteTree(tree, { currentHref: "/q?x=<1>", currentFolder: undefined }),
    ).toStrictEqual(
      `${NAV}<ul><li class="file"><a href="/q?x=&lt;1&gt;" aria-current="page">A&amp;B</a></li></ul></nav>`,
    );
  });
});

describe("renderNoteTree edges", () => {
  test("an empty root gives the No notes paragraph", () => {
    expect(renderNoteTree(folder("", { path: "" }), NONE)).toStrictEqual(
      `${NAV}<p>No notes.</p></nav>`,
    );
  });

  test("an empty subfolder renders an empty list", () => {
    const tree = folder("", { path: "", folders: [folder("empty", { path: "empty" })] });
    expect(renderNoteTree(tree, NONE)).toStrictEqual(
      `${NAV}<ul><li class="folder"><details><summary>empty</summary><ul></ul></details></li></ul></nav>`,
    );
  });

  test("currentFolder of the root opens nothing", () => {
    const tree = folder("", {
      path: "",
      folders: [folder("a", { path: "a", notes: [note("a/x.md", { name: "X", href: "/x" })] })],
    });
    expect(renderNoteTree(tree, { currentHref: undefined, currentFolder: "" })).toStrictEqual(
      `${NAV}<ul><li class="folder"><details><summary>a</summary>` +
        `<ul><li class="file"><a href="/x">X</a></li></ul></details></li></ul></nav>`,
    );
  });

  test("a folder is not opened by a currentFolder that only shares its leading characters", () => {
    const tree = folder("", {
      path: "",
      folders: [folder("a", { path: "a", notes: [note("a/x.md", { name: "X", href: "/x" })] })],
    });
    expect(renderNoteTree(tree, { currentHref: undefined, currentFolder: "ab" })).toStrictEqual(
      `${NAV}<ul><li class="folder"><details><summary>a</summary>` +
        `<ul><li class="file"><a href="/x">X</a></li></ul></details></li></ul></nav>`,
    );
  });
});

describe("renderNoteTree errors", () => {
  test("an unmatched currentHref marks nothing and does not throw", () => {
    const tree = folder("", { path: "", notes: [note("x.md", { name: "X", href: "/x" })] });
    expect(
      renderNoteTree(tree, { currentHref: "/missing", currentFolder: undefined }),
    ).toStrictEqual(`${NAV}<ul><li class="file"><a href="/x">X</a></li></ul></nav>`);
  });
});
