import { describe, expect, test } from "vite-plus/test";
import { describeLink } from "./describe-link.ts";
import { loadRepo } from "../repo/load-repo.ts";
import { memoryRepoFiles } from "../repo/memory-repo-files.ts";
import { parseWikilinkTarget } from "./parse-wikilink-target.ts";

const wording = {
  openNote: (target: string) => `Open ${target}.`,
  openExpired: (target: string) => `Open ${target} anyway.`,
  loadCommand: (target: string) => `load ${target}`,
};

const root = "/repo";
const now = new Date(2026, 10, 27);

const files = {
  "host.md": "---\ndescription: The host.\n---\nSee [[m#zz\x1b\x07q]].\n",
  "m.md": "---\nvalues: true\n---\n## a\nopus\n",
  "n.md": "---\ndescription: The n note.\n---\n## a\nbody\n",
};

interface DescribeOptions {
  text: string;
}

function describe402(options: DescribeOptions): string {
  const memory = memoryRepoFiles(root, files);
  const loaded = loadRepo(root, { files: memory });
  if (!loaded.ok) throw new Error("the memory repo did not load");
  const repo = { ...loaded.value, files: memory };
  return describeLink(parseWikilinkTarget(options.text), {
    context: { repo, now, wording },
  });
}

/** True when the text has a control character, a C1 control, or a line or paragraph separator. */
function hasControl(text: string): boolean {
  return Array.from(text).some((char) => {
    const code = char.charCodeAt(0);
    return code < 0x20 || (code >= 0x7f && code <= 0x9f) || code === 0x2028 || code === 0x2029;
  });
}

describe("describeLink control characters", () => {
  test("a link target with ESC and BEL is escaped in the output", () => {
    expect(hasControl(describe402({ text: "m#zz\x1b\x07q" }))).toBe(false);
  });

  test("a missing block with a raw ESC in its name is escaped in the reason", () => {
    expect(hasControl(describe402({ text: "n#^blk\x1b" }))).toBe(false);
  });

  test("a tab in a section name is escaped in the Open line", () => {
    expect(hasControl(describe402({ text: "n# \t#" }))).toBe(false);
  });

  test("C1 controls and line separators are escaped", () => {
    expect(hasControl(describe402({ text: "m#a\u009b b " }))).toBe(false);
  });

  test("a normal target is unchanged", () => {
    expect(describe402({ text: "m#zz" })).toBe('[[m#zz]]: Warning: [[m]] has no heading "zz".');
  });
});
