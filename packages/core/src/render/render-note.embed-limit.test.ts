import { describe, expect, test } from "vite-plus/test";
import { maxEmbeddedChars, renderNote } from "./render-note.ts";
import { loadRepo } from "../repo/load-repo.ts";
import { memoryRepoFiles } from "../repo/memory-repo-files.ts";

const wording = {
  openNote: (target: string) => `Open ${target}.`,
  openExpired: (target: string) => `Open ${target} anyway.`,
  loadCommand: (target: string) => `load ${target}`,
};

/** The rendered text of the note `host`. */
function renderHost(files: Record<string, string>): string {
  const loaded = loadRepo("/repo", { files: memoryRepoFiles("/repo", files) });
  if (!loaded.ok) throw new Error(loaded.error.message);
  return renderNote(loaded.value, { target: "host", now: new Date(2026, 10, 27), wording }).text;
}

function leftOut(name: string): string {
  return `Warning: zambil cannot show ![[${name}]], because with it "host" would pass the limit of 100,000 characters for a note with its embeds. Open ${name}.`;
}

interface BlockOptions {
  text: string;
}

function block(name: string, options: BlockOptions): string {
  return `<zambil-note name="${name}" kind="note">\n${options.text}\n</zambil-note>`;
}

describe("the size of a note with its embeds", () => {
  test("40 notes that each embed the next one twice stay near the limit", () => {
    const files: Record<string, string> = { "host.md": "![[n1]]\n![[n1]]\n", "n40.md": "End.\n" };
    for (let level = 1; level < 40; level += 1) {
      const next = level + 1;
      files[`n${level}.md`] = `Level ${level}.\n![[n${next}]]\n![[n${next}]]\n`;
    }
    const lines = renderHost(files).split("\n");
    const warnings = lines.filter((line) => line.startsWith("Warning: "));
    const others = lines.filter((line) => !line.startsWith("Warning: "));
    const size = others.join("\n").length;
    expect({
      isNearLimit: size > maxEmbeddedChars * 0.95 && size <= maxEmbeddedChars,
      areAllLeftOut: warnings.every((line) => line.includes('because with it "host" would pass')),
      isWarned: warnings.length > 0,
    }).toEqual({ isNearLimit: true, areAllLeftOut: true, isWarned: true });
  });

  test("an embed that does not fit gives a warning, and a smaller one after it still comes", () => {
    const big = "a".repeat(60_000);
    const files = {
      "host.md": "![[one]]\n![[two]]\n![[small]]\n",
      "one.md": big,
      "two.md": big,
      "small.md": "Small.",
    };
    expect(renderHost(files)).toBe(
      block("host", {
        text: [
          block("one", { text: big }),
          leftOut("two"),
          block("small", { text: "Small." }),
        ].join("\n"),
      }),
    );
  });

  test("a note exactly at the limit is whole, and one character more leaves its embed out", () => {
    const around = block("host", { text: block("big", { text: "" }) }).length;
    const fits = "a".repeat(maxEmbeddedChars - around);
    expect([
      renderHost({ "host.md": "![[big]]", "big.md": fits }),
      renderHost({ "host.md": "![[big]]", "big.md": `${fits}a` }),
    ]).toEqual([
      block("host", { text: block("big", { text: fits }) }),
      block("host", { text: leftOut("big") }),
    ]);
  });

  test("the text of the note itself is never cut", () => {
    const text = "a".repeat(maxEmbeddedChars * 2);
    expect(renderHost({ "host.md": text })).toBe(block("host", { text }));
  });
});
