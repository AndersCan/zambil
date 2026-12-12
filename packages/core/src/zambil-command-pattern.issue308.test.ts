import { describe, expect, test } from "vite-plus/test";
import { zambilCommandPattern } from "./zambil-command-pattern.ts";

describe("zambilCommandPattern with a backslash-newline before the program", () => {
  test.each([
    ["a backslash-newline at the start", "\\\nzambil hook --repo /x"],
    ["a backslash-newline after a ;", "echo x;\\\nzambil hook --repo /x"],
    ["a backslash-newline after a newline", "echo x\n\\\nzambil hook --repo /x"],
  ])("finds the zambil hook after %s", (_case, command) => {
    expect(zambilCommandPattern.test(command)).toBe(true);
  });
});
