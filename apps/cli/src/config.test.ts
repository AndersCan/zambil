import { describe, expect, test } from "vite-plus/test";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const configFile = fileURLToPath(new URL("./config.ts", import.meta.url));

/** Runs `readCliConfig` in a child process that has only `environment`, and returns the config it read. */
function readConfigWith(environment: Record<string, string>): {
  variables?: Record<string, string>;
} {
  const script = `import { readCliConfig } from ${JSON.stringify(configFile)};\nprocess.stdout.write(JSON.stringify(readCliConfig()));`;
  const out = execFileSync(process.execPath, ["--input-type=module", "--eval", script], {
    env: environment,
    encoding: "utf8",
  });
  return JSON.parse(out);
}

describe("readCliConfig", () => {
  test("puts CLAUDE_CONFIG_DIR and OPENCODE_CONFIG_DIR in the variables", () => {
    const config = readConfigWith({
      OPENCODE_CONFIG_DIR: "/x/opencode",
      CLAUDE_CONFIG_DIR: "/x/claude",
    });
    expect(config.variables).toEqual({
      OPENCODE_CONFIG_DIR: "/x/opencode",
      CLAUDE_CONFIG_DIR: "/x/claude",
    });
  });

  test("leaves out the variables that are empty or blank", () => {
    const config = readConfigWith({
      OPENCODE_CONFIG_DIR: "",
      CLAUDE_CONFIG_DIR: "   ",
      KEEP_ME: "/k",
    });
    expect(config.variables).toEqual({ KEEP_ME: "/k" });
    expect(config.variables).not.toHaveProperty("OPENCODE_CONFIG_DIR");
    expect(config.variables).not.toHaveProperty("CLAUDE_CONFIG_DIR");
  });
});
