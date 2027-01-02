import { describe, expect, test } from "vite-plus/test";
import { loadRepo } from "../repo/load-repo.ts";
import { memoryRepoFiles } from "../repo/memory-repo-files.ts";
import { renderNote } from "./render-note.ts";

const wording = {
  openNote: (target: string) => `Open ${target}.`,
  openExpired: (target: string) => `Open ${target} anyway.`,
  loadCommand: (target: string) => `load ${target}`,
};

/** The text that the block of a note with this body holds, next to the note `plan` with the text `Plan.` */
function renderBody(body: string): string {
  const files = {
    "host.md": body,
    "plan.md": "Plan.",
    "models.md": "---\nvalues: true\n---\n# big\nM1\n",
  };
  const loaded = loadRepo("/repo", { files: memoryRepoFiles("/repo", files) });
  if (!loaded.ok) throw new Error(loaded.error.message);
  const options = { target: "host", now: new Date(2026, 10, 27), wording };
  const { text } = renderNote(loaded.value, options);
  return text
    .replace('<zambil-note name="host" kind="note">\n', "")
    .replace(/\n<\/zambil-note>$/, "");
}

const plan = '<zambil-note name="plan" kind="note">\nPlan.\n</zambil-note>';

describe("HTML comments in a note", () => {
  test.each([
    { name: "one line", body: "Text. <!-- ![[plan]] [[plan]] [p](plan.md) [[models#big]] -->" },
    { name: "some lines", body: "<!--\n![[plan]]\n[[plan]]\n-->\nText." },
    { name: "a blank line inside", body: "<!--\n![[plan]]\n\n[[plan]]\n-->" },
    { name: "in the middle of a paragraph", body: "Text <!-- one\n[[plan]] --> text." },
    { name: "two comments on a line", body: "<!-- [[plan]] --> and <!-- [[plan]] -->" },
    { name: "a code block inside", body: "<!--\n```\ncode\n```\n[[plan]]\n-->" },
    {
      name: "a line that continues a paragraph, indented by four spaces",
      body: "Text\n    <!-- one\n[[plan]] -->",
    },
    { name: "indented by three spaces", body: "   <!--\n\n![[plan]]\n-->" },
    { name: "one line in a list item", body: "- <!-- ![[plan]] -->" },
    { name: "one line in a quote", body: "> <!-- [[plan]] -->" },
    { name: "right after a list", body: "- a\n<!--\n![[plan]]\n-->" },
    { name: "indented lines inside", body: "<!--\n\n    ![[plan]]\n-->" },
    { name: "a stray backtick before it", body: "Use ` to quote <!-- ![[plan]] -->" },
    {
      name: "a backtick run closed on the line before",
      body: "Use ` here`\nand <!-- ![[plan]] -->",
    },
    { name: "a backtick run of two, not closed", body: "Use `` a ` <!-- ![[plan]] -->" },
    {
      name: "a backtick run closed on a later line, after a code line",
      body: "Use ` a\n```\ncode\n```\nb <!-- c ` ![[plan]] -->",
    },
    {
      name: "a backtick run closed on a later line, after a blank line",
      body: "Use ` a\n\nb <!-- c ` ![[plan]] -->",
    },
    {
      name: "a backtick run closed on a later line, after an indented line",
      body: "Use ` a\n\n    code\nb <!-- c ` ![[plan]] -->",
    },
    {
      name: "a backtick run pair on the line before does not close a run after the mark",
      body: "Use ` a`\nb <!-- c ` ![[plan]] -->",
    },
    {
      name: "a complete code span on the line before, a stray backtick after the mark",
      body: "`a`\nb <!-- c ` ![[plan]] -->",
    },
    {
      name: "a stray backtick in a heading, not paired with the line after",
      body: "# Use ` a`\nb <!-- c ` ![[plan]] -->",
    },
    {
      name: "a stray backtick in a list item, not paired with the next item",
      body: "- a `\n- b <!-- c ` ![[plan]] -->",
    },
    {
      name: "a stray backtick in a numbered item, not paired with the next item",
      body: "1. a `\n2. b <!-- c ` ![[plan]] -->",
    },
    {
      name: "a stray backtick in an item, not paired with a `1.` item after it",
      body: "- a `\n1. b <!-- c ` ![[plan]] -->",
    },
    {
      name: "a stray backtick in a `+` item, not paired with the next item",
      body: "- a `\n+ b <!-- c ` ![[plan]] -->",
    },
    {
      name: "a stray backtick in a `*` item, not paired with the next item",
      body: "- a `\n* b <!-- c ` ![[plan]] -->",
    },
    {
      name: "a stray backtick in an item, not paired with a number other than 1 that follows it",
      body: "- a\n2. b <!-- c ` ![[plan]] -->",
    },
    {
      name: "a stray backtick in an item, not paired with a number after it on a comment line",
      body: "- a `\n2. b <!-- c ![[plan]] ` -->",
    },
    {
      name: "a stray backtick above a quote, not paired with it",
      body: "a `\n> b <!-- c ` ![[plan]] -->",
    },
    {
      name: "a stray backtick in a quote, with a comment that a later backtick does not close",
      body: "a ` b\nc ` <!-- ![[plan]]\nd ` -->",
    },
    {
      name: "a numbered item that is not 1, with a comment, after an item with a stray backtick",
      body: "- a `\n 2. <!-- ![[plan]] -->\nc `",
    },
    {
      name: "a stray backtick above a comment line, not paired with the line after it",
      body: "a `\n<!-- b ![[plan]] -->\nc `",
    },
    {
      name: "a stray backtick above a setext underline, not paired with the line after it",
      body: "a `\n===\nb <!-- c ` ![[plan]] -->",
    },
    {
      name: "a stray backtick above a thematic break, not paired with the line after it",
      body: "a `\n***\nb <!-- c ` ![[plan]] -->",
    },
    {
      name: "a stray backtick in a quote that a bare > ends, not paired with the line after it",
      body: "> a `\n>\nb <!-- c ` ![[plan]] -->",
    },
  ])("$name: links and embeds in it stay as written", ({ body }) => {
    expect(renderBody(body)).toBe(body);
  });

  test.each([
    { name: "after a comment", body: "<!-- why -->\n![[plan]]", text: `<!-- why -->\n${plan}` },
    {
      name: "on the line of its end",
      body: "<!--\nwhy --> ![[plan]]",
      text: `<!--\nwhy -->\n${plan}`,
    },
    {
      name: "a comment that is never closed",
      body: "<!-- why\n![[plan]]",
      text: `<!-- why\n${plan}`,
    },
    {
      name: "a comment mark in inline code",
      body: "`<!--`\n![[plan]]\n`-->`",
      text: `\`<!--\`\n${plan}\n\`-->\``,
    },
    {
      name: "a comment mark in a code block",
      body: "```\n<!--\n```\n![[plan]]\n-->",
      text: `\`\`\`\n<!--\n\`\`\`\n${plan}\n-->`,
    },
    {
      name: "past the end of its paragraph",
      body: "Text <!-- why\n\n![[plan]]\n-->",
      text: `Text <!-- why\n\n${plan}\n-->`,
    },
    {
      name: "after an end of the comment in a code block",
      body: "<!--\n```\na --> b\n```\n![[plan]]",
      text: `<!--\n\`\`\`\na --> b\n\`\`\`\n${plan}`,
    },
    {
      name: "a comment mark in indented code",
      body: "Text.\n\n    <!-- code\n\n![[plan]]\n\nDone -->",
      text: `Text.\n\n    <!-- code\n\n${plan}\n\nDone -->`,
    },
    {
      name: "a comment mark in code indented by a tab",
      body: "Text.\n\n\t<!-- code\n\n![[plan]]\n-->",
      text: `Text.\n\n\t<!-- code\n\n${plan}\n-->`,
    },
    {
      name: "a comment mark in indented code of a list item",
      body: "- a\n\n      <!-- code\n\n![[plan]]\n-->",
      text: `- a\n\n      <!-- code\n\n${plan}\n-->`,
    },
    {
      name: "a comment mark in code of a list item, indented by tabs",
      body: "- a\n\n\t\t<!-- code\n\n![[plan]]\n-->",
      text: `- a\n\n\t\t<!-- code\n\n${plan}\n-->`,
    },
    {
      name: "past the end of a paragraph that goes on indented",
      body: "Text\n    <!-- why\n\n![[plan]]\n-->",
      text: `Text\n    <!-- why\n\n${plan}\n-->`,
    },
    {
      name: "past the end of a list item",
      body: "- a <!-- why\n\n![[plan]]\n-->",
      text: `- a <!-- why\n\n${plan}\n-->`,
    },
    {
      name: "in the next list item",
      body: "- a <!-- why\n- b\n![[plan]]\n-->",
      text: `- a <!-- why\n- b\n${plan}\n-->`,
    },
    {
      name: "past the end of a quote",
      body: "> <!-- why\n![[plan]]\n-->",
      text: `> <!-- why\n${plan}\n-->`,
    },
    {
      name: "past a heading",
      body: "# A <!-- why\n![[plan]]\n-->",
      text: `# A <!-- why\n${plan}\n-->`,
    },
    {
      name: "past the paragraph before a heading",
      body: "a <!-- why\n# H\n![[plan]]\n-->",
      text: `a <!-- why\n# H\n${plan}\n-->`,
    },
    {
      name: "past a table row",
      body: "| a <!-- | b |\n![[plan]]\n-->",
      text: `| a <!-- | b |\n${plan}\n-->`,
    },
    {
      name: "past the end of an HTML block",
      body: "<details>\n<!-- why\n\n![[plan]]\n-->",
      text: `<details>\n<!-- why\n\n${plan}\n-->`,
    },
    {
      name: "past a table row with no | at its start",
      body: "a | b <!-- why\n--- | ---\n![[plan]]\n-->",
      text: `a | b <!-- why\n--- | ---\n${plan}\n-->`,
    },
    {
      name: "a comment mark in inline code over two lines",
      body: "`a\nb <!-- c`\n![[plan]]\n-->",
      text: `\`a\nb <!-- c\`\n${plan}\n-->`,
    },
    {
      name: "a backtick run after the comment mark closes it",
      body: "Use ` a <!-- b ` ![[plan]] -->",
      text: `Use \` a <!-- b \`\n${plan}\n-->`,
    },
    {
      name: "a backtick run after the comment mark on the next line closes it",
      body: "Use ` a\nb <!-- c ` ![[plan]] -->",
      text: `Use \` a\nb <!-- c \`\n${plan}\n-->`,
    },
    {
      name: "a code span on the line before, then a comment mark in code",
      body: "`` `a` here ``\n`x <!-- y ` ![[plan]] -->`",
      text: `\`\` \`a\` here \`\`\n\`x <!-- y \`\n${plan}\n-->\``,
    },
    {
      name: "a stray backtick in a quote, paired with the next quote line",
      body: "> Use ` a\n> b <!-- c ` ![[plan]] -->",
      text: `> Use \` a\n> b <!-- c \`\n${plan}\n-->`,
    },
    {
      name: "a stray backtick in an item, paired with the line after it",
      body: "- Use ` a\nb <!-- c ` ![[plan]] -->",
      text: `- Use \` a\nb <!-- c \`\n${plan}\n-->`,
    },
    {
      name: "a stray backtick in a quote, paired with the line after it",
      body: "> Use ` a\nb <!-- c ` ![[plan]] -->",
      text: `> Use \` a\nb <!-- c \`\n${plan}\n-->`,
    },
    {
      name: "a stray backtick before a numbered item that is not 1, paired with it",
      body: "a `\n2. b <!-- c ` ![[plan]] -->",
      text: `a \`\n2. b <!-- c \`\n${plan}\n-->`,
    },
    {
      name: "a backtick run after the comment mark on a later line, not on the mark's line",
      body: "Use ` a <!-- b\nc ` ![[plan]] -->",
      text: `Use \` a <!-- b\nc \`\n${plan}\n-->`,
    },
    {
      name: "a stray backtick in a quote, paired with a backtick in a lazy line, before a comment",
      body: "> q\nlazy `\n> x <!-- c ` ![[plan]] -->",
      text: `> q\nlazy \`\n> x <!-- c \`\n${plan}\n-->`,
    },
    {
      name: "a lazy number line that is not 1, after a quote with a stray backtick",
      body: "> a `\n2. <!-- x ` ![[plan]] -->",
      text: `> a \`\n2. <!-- x \`\n${plan}\n-->`,
    },
    {
      name: "a numbered item that is not 1, after an item with text and a stray backtick",
      body: "- a `\n  2. b <!-- c ` ![[plan]] -->",
      text: `- a \`\n  2. b <!-- c \`\n${plan}\n-->`,
    },
  ])("$name: the embed is filled in", ({ body, text }) => {
    expect(renderBody(body)).toBe(text);
  });
});
