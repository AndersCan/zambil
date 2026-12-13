import { describe, expect, test } from "vite-plus/test";
import { parseNote } from "../note/parse-note.ts";
import { loadRepo } from "../repo/load-repo.ts";
import { renderNote } from "./render-note.ts";
import { writeTestRepo } from "../repo/write-test-repo.ts";

const wording = {
  openNote: (target: string) => `Open ${target}.`,
  openExpired: (target: string) => `Open ${target} anyway.`,
  loadCommand: (target: string) => `load ${target}`,
};

async function render(files: Record<string, string>, target: string): Promise<string> {
  const root = await writeTestRepo(files);
  const loaded = loadRepo(root);
  if (!loaded.ok) return loaded.error.message;
  return renderNote(loaded.value, { target, now: new Date(2026, 10, 27), wording }).text;
}

const guest = { "guest.md": "---\ndescription: A guest.\n---\nGuest.\n" };

describe("renderNote with Obsidian comments", () => {
  test("removes an inline comment, with the links in it", async () => {
    const files = { ...guest, "host.md": "Shown %%hidden [[guest]]%% text.\n" };
    expect(await render(files, "host")).toBe(
      '<zambil-note name="host" kind="note" path="host.md">\nShown  text.\n</zambil-note>',
    );
  });

  test("removes a comment over many lines, with its embeds, headings and block ids", async () => {
    const files = { ...guest, "host.md": "Before.\n%%\n![[guest]]\n## Hidden\nText ^tip\n%%\n" };
    expect([
      await render(files, "host"),
      await render(files, "host#Hidden"),
      await render(files, "host#^tip"),
    ]).toEqual([
      '<zambil-note name="host" kind="note" path="host.md">\nBefore.\n</zambil-note>',
      'Warning: zambil cannot show "host#Hidden", because [[host]] has no heading "Hidden".',
      'Warning: zambil cannot show "host#^tip", because [[host]] has no block "^tip".',
    ]);
  });

  test("hides everything after a comment that is not closed", async () => {
    const files = { ...guest, "host.md": "Start.\n%% open\n# Hidden\n![[guest]]\n" };
    expect([await render(files, "host"), await render(files, "host#Hidden")]).toEqual([
      '<zambil-note name="host" kind="note" path="host.md">\nStart.\n</zambil-note>',
      'Warning: zambil cannot show "host#Hidden", because [[host]] has no heading "Hidden".',
    ]);
  });

  test("keeps a comment mark in inline code and in a code block", async () => {
    const files = { "host.md": "Use `%%` here.\n```\n%% kept\n```\nVisible %%x%% end\n" };
    expect(await render(files, "host")).toBe(
      '<zambil-note name="host" kind="note" path="host.md">\nUse `%%` here.\n```\n%% kept\n```\nVisible  end\n</zambil-note>',
    );
  });

  test("does not open a code block for a fence inside a comment", async () => {
    const files = { ...guest, "host.md": "%%\n```\n%%\n[[guest]]\n" };
    expect(await render(files, "host")).toBe(
      '<zambil-note name="host" kind="note" path="host.md">\n[[guest]]\n\nLinks:\n- [[guest]]: A guest. Open guest.\n</zambil-note>',
    );
  });

  test("keeps a comment mark in an indented code block, also under a list item", async () => {
    const files = { "host.md": "- item\n\n        %% code\n\n    %% more %%\n\nAfter.\n" };
    const text = await render(files, "host");
    expect(text).toContain("%% code");
    expect(text).toContain("After.");
  });

  test("warns about a comment that is never closed", () => {
    const warn = (text: string) =>
      parseNote(text, { file: { kind: "note", name: "n", path: "n.md" } }).problems.map(
        (problem) => problem.message,
      );
    expect(warn("50%% of users\n")).toEqual([expect.stringContaining("never closed")]);
    expect(warn("%%a%% and `%%`\n")).toEqual([]);
  });
});
