import { describe, expect, test } from "vite-plus/test";
import { findBacklinks } from "./find-backlinks.ts";
import { loadRepo } from "@zambil/core/load-repo";
import type { Note } from "@zambil/core/note";
import type { ReadNoteFile } from "../server/host-types.ts";
import { writeTestRepo } from "@zambil/core/write-test-repo";

interface NoteAtOptions {
  path: string;
}

function noteAt(notes: readonly Note[], options: NoteAtOptions): Note {
  const found = notes.find((note) => note.path === options.path);
  if (found === undefined) throw new Error(`no note at ${options.path}`);
  return found;
}

interface BacklinkPathsOptions {
  target: string;
  unreadable?: string[];
  order?: string[];
}

/** The paths of the backlinks of the note at `target`, for a repo with these files. */
async function backlinkPaths(
  files: Record<string, string>,
  options: BacklinkPathsOptions,
): Promise<string[]> {
  const root = await writeTestRepo(files);
  const loaded = loadRepo(root);
  if (!loaded.ok) throw new Error(loaded.error.message);
  const { notes, names } = loaded.value;
  const contents = new Map(Object.entries(files));
  const unreadable = new Set(options.unreadable ?? []);
  const read: ReadNoteFile = (path) => (unreadable.has(path) ? undefined : contents.get(path));
  const ordered =
    options.order === undefined ? notes : options.order.map((path) => noteAt(notes, { path }));
  const found = findBacklinks(noteAt(notes, { path: options.target }), {
    repo: { notes: ordered, names },
    read,
  });
  return found.map((note) => note.path);
}

describe("findBacklinks contract", () => {
  test("by name: a [[name]] link in another note makes that note a backlink", async () => {
    expect(
      await backlinkPaths(
        { "deploy.md": "Deploy.\n", "notes/a.md": "See [[deploy]].\n", "notes/b.md": "No link.\n" },
        { target: "deploy.md" },
      ),
    ).toStrictEqual(["notes/a.md"]);
  });

  test("by alias: a [[alias]] from the frontmatter makes the note a backlink", async () => {
    expect(
      await backlinkPaths(
        {
          "deploy.md": "---\naliases: [ship]\n---\nDeploy.\n",
          "a.md": "See [[ship]].\n",
        },
        { target: "deploy.md" },
      ),
    ).toStrictEqual(["a.md"]);
  });

  test("any case: a name or alias matches in any case", async () => {
    expect(
      await backlinkPaths(
        {
          "deploy.md": "---\naliases: [Ship]\n---\nDeploy.\n",
          "a.md": "[[DEPLOY]] and [[sHiP]].\n",
        },
        { target: "deploy.md" },
      ),
    ).toStrictEqual(["a.md"]);
  });

  test("heading form: [[name#Heading]] counts as a link to the note", async () => {
    expect(
      await backlinkPaths(
        { "deploy.md": "Deploy.\n", "a.md": "See [[deploy#Steps]].\n" },
        { target: "deploy.md" },
      ),
    ).toStrictEqual(["a.md"]);
  });

  test("block form: [[name#^id]] counts as a link to the note", async () => {
    expect(
      await backlinkPaths(
        { "deploy.md": "Deploy.\n", "a.md": "See [[deploy#^intro]].\n" },
        { target: "deploy.md" },
      ),
    ).toStrictEqual(["a.md"]);
  });

  test("label form: [[name|label]] counts as a link to the note", async () => {
    expect(
      await backlinkPaths(
        { "deploy.md": "Deploy.\n", "a.md": "See [[deploy|the deploy note]].\n" },
        { target: "deploy.md" },
      ),
    ).toStrictEqual(["a.md"]);
  });

  test("embeds: ![[name]] counts as a backlink", async () => {
    expect(
      await backlinkPaths(
        { "deploy.md": "Deploy.\n", "a.md": "![[deploy]]\n" },
        { target: "deploy.md" },
      ),
    ).toStrictEqual(["a.md"]);
  });

  test("fenced code: a link inside a fenced code block does not count", async () => {
    expect(
      await backlinkPaths(
        { "deploy.md": "Deploy.\n", "a.md": "```\n[[deploy]]\n```\n" },
        { target: "deploy.md" },
      ),
    ).toStrictEqual([]);
  });

  test("inline code: a link inside an inline code span does not count", async () => {
    expect(
      await backlinkPaths(
        { "deploy.md": "Deploy.\n", "a.md": "Write `[[deploy]]` here.\n" },
        { target: "deploy.md" },
      ),
    ).toStrictEqual([]);
  });

  test("markdown links: [see](deploy.md) does not count as a link", async () => {
    expect(
      await backlinkPaths(
        { "deploy.md": "Deploy.\n", "a.md": "[see](deploy.md)\n" },
        { target: "deploy.md" },
      ),
    ).toStrictEqual([]);
  });

  test("frontmatter: a [[name]] in a frontmatter property counts", async () => {
    expect(
      await backlinkPaths(
        { "deploy.md": "Deploy.\n", "a.md": '---\nwhen-expired: "[[deploy]]"\n---\nBody.\n' },
        { target: "deploy.md" },
      ),
    ).toStrictEqual(["a.md"]);
  });

  test("obsidian comments: a link inside a %% comment counts", async () => {
    expect(
      await backlinkPaths(
        { "deploy.md": "Deploy.\n", "a.md": "%%[[deploy]]%%\n" },
        { target: "deploy.md" },
      ),
    ).toStrictEqual(["a.md"]);
  });

  test("indented code: a link in an indented code block counts", async () => {
    expect(
      await backlinkPaths(
        { "deploy.md": "Deploy.\n", "a.md": "Text.\n\n    [[deploy]]\n" },
        { target: "deploy.md" },
      ),
    ).toStrictEqual(["a.md"]);
  });

  test("line breaks: a link never spans two lines", async () => {
    expect(
      await backlinkPaths(
        { "deploy.md": "Deploy.\n", "a.md": "[[dep\nloy]]\n" },
        { target: "deploy.md" },
      ),
    ).toStrictEqual([]);
  });

  test("empty name: a link with no name, such as [[#Steps]], counts for no note", async () => {
    expect(
      await backlinkPaths(
        { "deploy.md": "Deploy.\n", "a.md": "See [[#Steps]].\n" },
        { target: "deploy.md" },
      ),
    ).toStrictEqual([]);
  });

  test("the note itself is never listed, even when it links to itself", async () => {
    expect(
      await backlinkPaths(
        { "deploy.md": "Self [[deploy]].\n", "a.md": "See [[deploy]].\n" },
        { target: "deploy.md" },
      ),
    ).toStrictEqual(["a.md"]);
  });

  test("unreadable notes: a note that read gives undefined for is skipped", async () => {
    expect(
      await backlinkPaths(
        {
          "deploy.md": "Deploy.\n",
          "a.md": "See [[deploy]].\n",
          "b.md": "See [[deploy]].\n",
        },
        { target: "deploy.md", unreadable: ["a.md"] },
      ),
    ).toStrictEqual(["b.md"]);
  });

  test("shared name: a name that two notes use counts for neither", async () => {
    expect(
      await backlinkPaths(
        {
          "deploy.md": "Deploy.\n",
          "ops/deploy.md": "Other deploy.\n",
          "a.md": "See [[deploy]].\n",
        },
        { target: "deploy.md" },
      ),
    ).toStrictEqual([]);
  });

  test("each note once: several links from one note list it once", async () => {
    expect(
      await backlinkPaths(
        {
          "deploy.md": "Deploy.\n",
          "a.md": "[[deploy]], [[deploy#Steps]] and ![[deploy|x]].\n",
        },
        { target: "deploy.md" },
      ),
    ).toStrictEqual(["a.md"]);
  });

  test("order of repo.notes: backlinks come in the order of the notes, not of the files", async () => {
    expect(
      await backlinkPaths(
        {
          "deploy.md": "Deploy.\n",
          "a.md": "[[deploy]]\n",
          "b.md": "[[deploy]]\n",
          "c.md": "[[deploy]]\n",
        },
        { target: "deploy.md", order: ["c.md", "deploy.md", "b.md", "a.md"] },
      ),
    ).toStrictEqual(["c.md", "b.md", "a.md"]);
  });
});
