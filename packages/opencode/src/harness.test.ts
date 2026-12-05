import { describe, expect, test } from "vite-plus/test";
import { opencodeHarness } from "./harness.ts";

const input = { kind: "prompt", hook: "prompt", prompt: "hi" } as const;

describe("the OpenCode output", () => {
  test("is empty when there is nothing to say", () => {
    expect(opencodeHarness.writeOutput({ result: { context: "" }, input })).toBe("");
    expect(opencodeHarness.writeOutput({ result: { context: "", systemMessage: "" }, input })).toBe(
      "",
    );
  });

  test("is the wire JSON, with systemMessage only when it is set", () => {
    expect(opencodeHarness.writeOutput({ result: { context: "Note A" }, input })).toBe(
      '{"v":1,"context":"Note A"}',
    );
    expect(
      opencodeHarness.writeOutput({ result: { context: "", systemMessage: "Setup" }, input }),
    ).toBe('{"v":1,"context":"","systemMessage":"Setup"}');
  });

  test("names zambil's own hook events and no others", () => {
    expect(opencodeHarness.zambilNameOf("prompt")).toBe("prompt");
    expect(opencodeHarness.zambilNameOf("stop")).toBeUndefined();
  });
});
