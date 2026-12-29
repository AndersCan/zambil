import { describe, expect, test } from "vite-plus/test";
import { scanVisibleLines } from "./scan-visible-lines.ts";

describe("scanVisibleLines fences under a list item", () => {
  test("a fence indented to the item's content column is code, so its embed is not shown", () => {
    expect(scanVisibleLines("1. step\n\n    ```\n    ![[secret]]\n    ```\n")).toEqual([
      { kind: "text", text: "1. step" },
      { kind: "text", text: "" },
      { kind: "code", text: "    ```", fence: "open" },
      { kind: "code", text: "    ![[secret]]", fence: "inside" },
      { kind: "code", text: "    ```", fence: "close" },
      { kind: "text", text: "" },
    ]);
  });

  test("a fence indented less than the item's text ends the item, so a fence indented by four spaces after it is not one", () => {
    expect(scanVisibleLines("1. step\n\n```\na\n```\n\n    ```\n")).toEqual([
      { kind: "text", text: "1. step" },
      { kind: "text", text: "" },
      { kind: "code", text: "```", fence: "open" },
      { kind: "code", text: "a", fence: "inside" },
      { kind: "code", text: "```", fence: "close" },
      { kind: "text", text: "" },
      { kind: "text", text: "    ```" },
      { kind: "text", text: "" },
    ]);
  });

  test("a line of backticks indented by four spaces but less than the item's text opens no fence", () => {
    const lines = scanVisibleLines("   1. step\n\n    ```\n#tag");
    expect(lines.map((line) => line.kind)).toEqual(["text", "text", "text", "text"]);
  });

  test("a line of backticks four spaces past the item's text does not close the fence", () => {
    expect(scanVisibleLines("- step\n  ```\n      ```\n  ```").map((line) => line.kind)).toEqual([
      "text",
      "code",
      "code",
      "code",
    ]);
    expect(scanVisibleLines("- step\n  ```\n      ```\n  ```").at(-1)).toEqual({
      kind: "code",
      text: "  ```",
      fence: "close",
    });
  });
});

describe("scanVisibleLines tab-indented fences", () => {
  test("a fence indented by a tab under a list item is code, so its embed is not shown", () => {
    expect(scanVisibleLines("1. step\n\n\t```\n\t![[secret]]\n\t```\n")).toEqual([
      { kind: "text", text: "1. step" },
      { kind: "text", text: "" },
      { kind: "code", text: "\t```", fence: "open" },
      { kind: "code", text: "\t![[secret]]", fence: "inside" },
      { kind: "code", text: "\t```", fence: "close" },
      { kind: "text", text: "" },
    ]);
  });

  test("a tab-indented fence after a tab-indented paragraph under a list item is code", () => {
    expect(
      scanVisibleLines("1. step\n\tmore\n\n\t```\n\t![[secret]]\n\t```\n").map((line) => line.kind),
    ).toEqual(["text", "text", "text", "code", "code", "code", "text"]);
  });

  test("a tab-indented fence outside a list stays text", () => {
    expect(scanVisibleLines("\t```\n\t![[secret]]\n\t```\n").map((line) => line.kind)).toEqual([
      "text",
      "text",
      "text",
      "text",
    ]);
  });
});
