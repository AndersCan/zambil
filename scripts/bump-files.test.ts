import { describe, expect, test } from "vite-plus/test";
import { join, resolve } from "node:path";
import { readdir, readFile } from "node:fs/promises";

const bumpDir = resolve(import.meta.dirname, "..", ".bumpy");

/** A line of the frontmatter, for example `"zambil": minor`. */
const releaseLine = /^["']?(?<name>[^"':]+)["']?:\s*(?<q>["']?)(?<level>[a-z]+)\k<q>$/;

/** The lines of the frontmatter of a bump file that do not release zambil. */
function badLines(content: string): string[] {
  const frontmatter = /^---\n(?<lines>[\s\S]*?)\n?---/.exec(content)?.groups?.lines;
  if (frontmatter === undefined) return ["no frontmatter"];
  return frontmatter.split("\n").filter((line) => {
    if (line.trim() === "") return false;
    const groups = releaseLine.exec(line)?.groups;
    return groups?.name !== "zambil" || !/^(major|minor|patch|none)$/.test(groups.level ?? "");
  });
}

describe("bump files", () => {
  test("accept a quoted level, which bumpy reads", () => {
    expect(badLines('---\n"zambil": "minor"\n---\n\nQuoted level.\n')).toEqual([]);
  });

  test("reject a level whose quotes do not match", () => {
    expect(badLines('---\nzambil: "minor\n---\n\nMismatched quotes.\n')).toEqual([
      'zambil: "minor',
    ]);
  });

  // bumpy ignores a wrong name without a message, so the change would not be released.
  test("name only the published package, zambil", async () => {
    const files = await readdir(bumpDir);
    const bumpFiles = files.filter((file) => file.endsWith(".md") && file !== "README.md");
    const problems = await Promise.all(
      bumpFiles.map(async (file) => {
        const content = await readFile(join(bumpDir, file), "utf8");
        return badLines(content).map((line) => `.bumpy/${file}: ${line}`);
      }),
    );
    expect(problems.flat()).toEqual([]);
  });
});
