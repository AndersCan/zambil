import { describe, expect, test } from "vite-plus/test";
import { loadRepo } from "../repo/load-repo.ts";
import { memoryRepoFiles } from "../repo/memory-repo-files.ts";
import { renderNote } from "./render-note.ts";

const wording = {
  openNote: (target: string) => `Open ${target}.`,
  openExpired: (target: string) => `Open ${target} anyway.`,
  loadCommand: (target: string) => `load ${target}`,
};

interface RenderOptions {
  target: string;
}

function render(files: Record<string, string>, options: RenderOptions): string {
  const loaded = loadRepo("/repo", { files: memoryRepoFiles("/repo", files) });
  if (!loaded.ok) throw new Error(loaded.error.message);
  return renderNote(loaded.value, { ...options, now: new Date(2026, 10, 27), wording }).text;
}

const folderLine = "Paths in it are relative to /repo/ops.";

describe("the folder of a note that links to a file", () => {
  test.each([
    { name: "a file", body: "See [runbook](./runbook.pdf)." },
    { name: "an image in another folder", body: "![flow](../img/flow%20a.png)" },
    { name: "a file with a title and a fragment", body: '[p](a.pdf#page=2 "Page 2")' },
    { name: "a path in angle brackets", body: "[p](<my file.pdf>)" },
    { name: "a Markdown file that is not a note", body: "[p](.hidden/a.md)" },
    { name: "a definition", body: "See [the runbook][a].\n\n[a]: ./runbook.pdf" },
    { name: "a definition with a title", body: '[a b]: <my file.pdf> "Title"' },
    { name: "a definition in a list item", body: "- [p][a]\n\n  [a]: a.pdf 'Title'" },
    { name: "a definition as a list item", body: "[p][a]\n\n- [a]: a.pdf" },
    // CommonMark allows a definition in a list item, and a task item needs a space after the `]`.
    { name: "a definition with the name x in a list item", body: "[p][x]\n\n- [x]: a.pdf" },
    { name: "a link after a comment", body: "<!-- why --> [p](a.pdf)" },
    { name: "a file under a heading", body: "# Files\n\n- [p](a.sh)" },
  ])("$name: the block says where its paths start", ({ body }) => {
    const text = render(
      { "ops/deploy.md": `---\ndescription: Deploy.\n---\n${body}\n` },
      { target: "deploy" },
    );
    expect(text).toBe(
      `<zambil-note name="deploy" kind="note">\nDescription: Deploy.\n${folderLine}\n\n${body}\n</zambil-note>`,
    );
  });

  test.each([
    { name: "a URL", body: "[p](https://example.com/a.pdf) [m](mailto:a@example.com)" },
    { name: "an anchor", body: "[p](#steps)" },
    { name: "an absolute path", body: "[p](/etc/hosts) [q](//host/a.pdf) [r](~/a.pdf)" },
    { name: "inline code", body: "`[p](a.pdf)`" },
    { name: "a fenced code block", body: "```md\n[p](a.pdf)\n```" },
    { name: "an indented code block", body: "Text.\n\n    [p](a.pdf)" },
    { name: "an escaped bracket", body: "\\[p](a.pdf)" },
    { name: "a definition of a URL", body: "[p][a]\n\n[a]: https://example.com/a.pdf" },
    { name: "a definition of an anchor", body: "[p][a]\n\n[a]: #steps" },
    { name: "a definition in a code block", body: "```md\n[a]: a.pdf\n```" },
    { name: "a definition of a note", body: "[p][a]\n\n[a]: deploy.md" },
    { name: "a definition with a blank name", body: "[ ]: a.pdf" },
    { name: "a task", body: "- [ ] task: a.pdf" },
    { name: "a footnote", body: "Text.[^a]\n\n[^a]: a.pdf" },
    { name: "a paragraph that looks like a definition", body: "[user]: Photos stay locked." },
    { name: "a comment", body: "<!-- [p](a.pdf) -->" },
    { name: "a comment over some lines", body: "<!--\n[p](a.pdf)\n\n[a]: a.pdf\n-->\nText." },
    { name: "a done task", body: "- [x] a.pdf" },
    { name: "a path that is no link", body: "Read ./runbook.pdf" },
  ])("$name: the block has no folder", ({ body }) => {
    const text = render(
      { "ops/deploy.md": `---\ndescription: Deploy.\n---\n${body}\n` },
      { target: "deploy" },
    );
    expect(text).toBe(
      `<zambil-note name="deploy" kind="note">\nDescription: Deploy.\n\n${body}\n</zambil-note>`,
    );
  });

  test("a link to a note gives no folder", () => {
    const files = { "ops/deploy.md": "See [plan](plan.md).\n", "ops/plan.md": "Plan.\n" };
    expect(render(files, { target: "deploy" })).toBe(
      '<zambil-note name="deploy" kind="note">\nSee [plan](plan.md).\n\nLinks:\n- [[plan]]: It has no description. Open plan.\n</zambil-note>',
    );
  });

  test("an embedded note gives its own folder, and a section only when it has such a link", () => {
    const files = {
      "host.md": "![[deploy#Files]]\n![[deploy#Steps]]\n",
      "ops/deploy.md": "# Files\n[p](a.pdf)\n# Steps\nRun it.\n",
    };
    expect(render(files, { target: "host" })).toBe(
      [
        '<zambil-note name="host" kind="note">',
        '<zambil-note name="deploy" kind="note" section="#Files">',
        folderLine,
        "",
        "# Files",
        "[p](a.pdf)",
        "</zambil-note>",
        '<zambil-note name="deploy" kind="note" section="#Steps">',
        "# Steps",
        "Run it.",
        "</zambil-note>",
        "</zambil-note>",
      ].join("\n"),
    );
  });
});
