import { describe, expect, test } from "vite-plus/test";
import { readCliConfig } from "./config.ts";

describe("readCliConfig", () => {
  test("puts CLAUDE_CONFIG_DIR and OPENCODE_CONFIG_DIR in the variables", () => {
    const config = readCliConfig({
      OPENCODE_CONFIG_DIR: "/x/opencode",
      CLAUDE_CONFIG_DIR: "/x/claude",
    });
    expect(config.variables).toStrictEqual({
      OPENCODE_CONFIG_DIR: "/x/opencode",
      CLAUDE_CONFIG_DIR: "/x/claude",
    });
  });

  test("leaves out the variables that are empty or blank", () => {
    const config = readCliConfig({
      OPENCODE_CONFIG_DIR: "",
      CLAUDE_CONFIG_DIR: "   ",
      KEEP_ME: "/k",
    });
    expect(config.variables).toStrictEqual({ KEEP_ME: "/k" });
  });
});
