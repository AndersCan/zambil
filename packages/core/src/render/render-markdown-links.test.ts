import { describe, expect, test } from "vite-plus/test";
import type { ExpiredMode } from "./find-target.ts";
import { findMarkdownLinks } from "./find-markdown-links.ts";
import { loadRepo } from "../repo/load-repo.ts";
import { renderNote } from "./render-note.ts";
import { writeTestRepo } from "../repo/write-test-repo.ts";

const wording = {
  openNote: (target: string) => `Open ${target}.`,
  openExpired: (target: string) => `Open ${target} anyway.`,
  loadCommand: (target: string) => `load ${target}`,
};

interface RenderOptions {
  target: string;
  now?: Date;
  expired?: ExpiredMode;
}

async function render(files: Record<string, string>, options: RenderOptions) {
  const root = await writeTestRepo(files);
  const loaded = loadRepo(root);
  if (!loaded.ok) throw loaded.error;
  const now = options.now ?? new Date(2026, 10, 27);
  const rendered = renderNote(loaded.value, { ...options, now, wording });
  return { root, ...rendered };
}

const folderNote = "# Use\nRun it.\n# Other\nNot this.\n";

describe("renderNote with Markdown links to notes", () => {
  test("lists a Markdown link like a wikilink, with a path and a heading", async () => {
    const files = {
      "host.md":
        "---\ndescription: The host.\n---\nSee [the guest](guest.md) and [a part](folder/My%20note.md#Use).\n",
      "guest.md": "---\ndescription: A guest.\n---\nGuest content.\n",
      "folder/My note.md": folderNote,
    };
    expect((await render(files, { target: "host" })).text).toBe(
      [
        '<zambil-note name="host" kind="note" path="host.md">',
        "Description: The host.",
        "",
        "See [the guest](guest.md) and [a part](folder/My%20note.md#Use).",
        "",
        "Links:",
        "- [[guest]]: A guest. Open guest.",
        "- [[My note#Use]]: It has no description. Open My note#Use.",
        "</zambil-note>",
      ].join("\n"),
    );
  });

  test("embeds a Markdown embed as it embeds a wikilink", async () => {
    const files = {
      "host.md": "![embedded](embedded.md)\n![section](folder/My%20note.md#Use)\n",
      "embedded.md": "Embedded.\n",
      "folder/My note.md": folderNote,
    };
    expect((await render(files, { target: "host" })).text).toBe(
      [
        '<zambil-note name="host" kind="note" path="host.md">',
        '<zambil-note name="embedded" kind="note" path="embedded.md">',
        "Embedded.",
        "</zambil-note>",
        '<zambil-note name="My note" kind="note" path="folder/My note.md" section="#Use">',
        "# Use",
        "Run it.",
        "</zambil-note>",
        "</zambil-note>",
      ].join("\n"),
    );
  });

  test("detects a cycle made of Markdown embeds", async () => {
    const files = {
      "a.md": "---\ndescription: A.\n---\nLoop: ![b](b.md)\n",
      "b.md": "Back: ![a](a.md)\n",
    };
    expect((await render(files, { target: "a" })).text).toBe(
      [
        '<zambil-note name="a" kind="note" path="a.md">',
        "Description: A.",
        "",
        "Loop:",
        '<zambil-note name="b" kind="note" path="b.md">',
        "Back:",
        "Warning: zambil cannot show ![a](a.md), because it embeds itself: a > b > a.",
        "</zambil-note>",
        "</zambil-note>",
      ].join("\n"),
    );
  });

  test("warns about an expired note with the same wording as a wikilink", async () => {
    const files = {
      "today.md": "---\ndescription: The date.\nexpires: 2026-11-28\n---\nToday.\n",
      "host.md": "![today](today.md)\nSee [today](today.md).\n",
    };
    const now = new Date(2026, 10, 29);
    expect((await render(files, { target: "host", now })).text).toBe(
      [
        '<zambil-note name="host" kind="note" path="host.md">',
        '<zambil-note name="today" kind="note" path="today.md">',
        "Description: The date.",
        "Warning: this note expired on 2026-11-28, so its content can be out of date. It is not shown here.",
        "You can skip this note. Open today anyway.",
        "If its when-expired note says how to update it, follow it and save the result. Save any other change, or a new `expires` date, only when the user asks for it.",
        "</zambil-note>",
        "See [today](today.md).",
        "",
        "Links:",
        "- [[today]]: The date. Warning: it expired on 2026-11-28, so it can be out of date. Open today anyway.",
        "</zambil-note>",
      ].join("\n"),
    );
  });

  test("leaves links to other files, URLs, code and non-note files as written", async () => {
    const files = {
      "skills/release/SKILL.md": "---\ndescription: Release.\n---\nStep one.\n",
      "skills/release/reference.md": "Secret reference.\n",
      ".trash/old.md": "Old.\n",
      "host.md":
        "[old](.trash/old.md) [site](https://example.com/x.md) [pic](pic.png) `[x](guest.md)`\n" +
        "[ref](skills/release/reference.md) [skill](skills/release/SKILL.md) [s2](release/SKILL.md) [gone](missing.md)\n",
      "guest.md": "---\ndescription: A guest.\n---\n",
    };
    const host = await render(files, { target: "host" });
    expect(host.text).toBe(
      [
        '<zambil-note name="host" kind="note" path="host.md">',
        "[old](.trash/old.md) [site](https://example.com/x.md) [pic](pic.png) `[x](guest.md)`",
        "[ref](skills/release/reference.md) [skill](skills/release/SKILL.md) [s2](release/SKILL.md) [gone](missing.md)",
        "",
        "Links:",
        `- [[release]] (skill): Release. Open release.`,
        '- [[missing]]: Warning: no note has the name "missing".',
        "</zambil-note>",
      ].join("\n"),
    );
  });

  test("resolves a link to a note in another folder by its name when the path is missing", async () => {
    const files = {
      "host.md": "[deploy](deploy.md)\n",
      "ops/deploy.md": "---\ndescription: Deploy.\n---\n",
    };
    expect((await render(files, { target: "host" })).text).toBe(
      [
        '<zambil-note name="host" kind="note" path="host.md">',
        "[deploy](deploy.md)",
        "",
        "Links:",
        "- [[deploy]]: Deploy. Open deploy.",
        "</zambil-note>",
      ].join("\n"),
    );
  });

  test("matches a path with other capitalisation, so an expired note is still warned about", async () => {
    const files = {
      "old.md": "---\ndescription: Old.\nexpires: 2026-11-28\n---\nOld.\n",
      "host.md": "See [case](OLD.MD).\n",
    };
    const text = (await render(files, { target: "host", now: new Date(2026, 10, 29) })).text;
    expect(text).toContain("Warning: it expired on 2026-11-28");
  });

  test("finds links fast in a long line of brackets", () => {
    const started = performance.now();
    findMarkdownLinks(`${"[".repeat(120_000)}](a.md)`, {
      notePath: "n.md",
      repo: { root: "/nowhere", notes: [] },
    });
    expect(performance.now() - started).toBeLessThan(1000);
  });
});
