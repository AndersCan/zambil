import { describe, expect, test } from "vite-plus/test";
import { memoryRepoFiles } from "../repo/memory-repo-files.ts";
import { checkFolder } from "./check-folder.ts";

const root = "/zambil/repo";

describe("checkFolder", () => {
  test("refuses a folder path that is a file, and accepts a missing folder", () => {
    const files = memoryRepoFiles(root, { "notes.md": "N", "coding/ts.md": "T" });
    const onFile = checkFolder("notes.md", { root, files });
    const onMissing = checkFolder("new/folder", { root, files });
    expect({
      onFile: onFile.ok ? "accepted" : onFile.error,
      onMissing: onMissing.ok ? onMissing.value : onMissing.error,
    }).toEqual({
      onFile: "notes.md is not a folder",
      onMissing: "new/folder",
    });
  });

  test("refuses a skill folder, and accepts a plain folder", () => {
    const files = memoryRepoFiles(root, {
      "skills/release/SKILL.md": "S",
      "guides/a.md": "A",
    });
    const onSkill = checkFolder("skills/release", { root, files });
    const onPlain = checkFolder("guides", { root, files });
    expect({
      onSkill: onSkill.ok ? "accepted" : onSkill.error,
      onPlain: onPlain.ok ? onPlain.value : onPlain.error,
    }).toEqual({
      onSkill: expect.stringContaining("is a skill folder"),
      onPlain: "guides",
    });
  });
});
