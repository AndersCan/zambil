import { describe, expect, test } from "vite-plus/test";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const configFile = fileURLToPath(new URL("./config.ts", import.meta.url));

/** Runs `readCliConfig` in a child process that has only `environment`, and returns the config it read. */
function readConfigWith(environment: Record<string, string>): Record<string, string> {
  const script = `import { readCliConfig } from ${JSON.stringify(configFile)};\nprocess.stdout.write(JSON.stringify(readCliConfig()));`;
  const out = execFileSync(process.execPath, ["--input-type=module", "--eval", script], {
    env: environment,
    encoding: "utf8",
  });
  return JSON.parse(out);
}

describe("readCliConfig", () => {
  test("reads OPENCODE_CONFIG_DIR and CLAUDE_CONFIG_DIR as the two harness folders", () => {
    const config = readConfigWith({
      OPENCODE_CONFIG_DIR: "/x/opencode",
      CLAUDE_CONFIG_DIR: "/x/claude",
    });
    expect({
      opencode: config.opencodeConfigFolder,
      claude: config.claudeConfigFolder,
    }).toEqual({ opencode: "/x/opencode", claude: "/x/claude" });
  });

  test("leaves both folders unset when the variables are empty", () => {
    const config = readConfigWith({ OPENCODE_CONFIG_DIR: "", CLAUDE_CONFIG_DIR: "" });
    expect({
      opencode: config.opencodeConfigFolder,
      claude: config.claudeConfigFolder,
    }).toEqual({ opencode: undefined, claude: undefined });
  });
});
