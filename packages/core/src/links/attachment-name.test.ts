import { describe, expect, test } from "vite-plus/test";
import { isAttachmentName } from "./attachment-name.ts";

describe("isAttachmentName", () => {
  test("says yes to Obsidian attachment extensions in any case, and no to notes and other files", () => {
    const names = [
      "diagram.png",
      "SPEC.PDF",
      "board.canvas",
      "data.base",
      "clip.Mp4",
      "a.b.jpeg",
      "plan.md",
      "backup.sh",
      "v1.2",
      "plain",
      "x.",
    ];
    const results = names.map((name) => isAttachmentName(name));
    expect(results).toEqual([
      true,
      true,
      true,
      true,
      true,
      true,
      false,
      false,
      false,
      false,
      false,
    ]);
  });
});
