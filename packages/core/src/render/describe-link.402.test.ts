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

describe("describeLink control characters", () => {
  test("a link target with ESC and BEL is escaped in the output", () => {
    const output = describe402({ text: "m#zz\x1b\x07q" });
    // eslint-disable-next-line no-control-regex -- the test asserts that no control character is present
    expect(output).not.toMatch(/[\x00-\x08\x0b-\x1f\x7f]/);
  });
});
