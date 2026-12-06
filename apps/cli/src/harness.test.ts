import {
  defaultHarnessId,
  harnessOf,
  isClaudeCode,
  isOpenCode,
  parseHarnessId,
  pluginPath,
  settingsPath,
} from "./harness.ts";
import { describe, expect, test } from "vite-plus/test";
import { claudeCodeHarness } from "@zambil/claude-code/harness";
import type { CliConfig } from "./config.ts";
import { opencodeHarness } from "@zambil/opencode/harness";

interface ConfigOptions {
  configHome?: string;
  opencodeConfigFolder?: string;
}

function configWith(options: ConfigOptions): CliConfig {
  const environment: CliConfig["environment"] = {
    home: "/home/ada",
    workingFolder: "/",
    cacheHome: "/cache",
  };
  if (options.configHome !== undefined) environment.configHome = options.configHome;
  const config: CliConfig = { environment };
  if (options.opencodeConfigFolder !== undefined) {
    config.opencodeConfigFolder = options.opencodeConfigFolder;
  }
  return config;
}

describe("the OpenCode folder", () => {
  test("OPENCODE_CONFIG_DIR wins, then XDG_CONFIG_HOME, then ~/.config", () => {
    const explicit = configWith({ configHome: "/xdg", opencodeConfigFolder: "/oc" });
    const xdg = configWith({ configHome: "/xdg" });
    const home = configWith({});
    expect({
      explicit: [settingsPath(explicit, "opencode"), pluginPath(explicit)],
      xdg: [settingsPath(xdg, "opencode"), pluginPath(xdg)],
      home: [settingsPath(home, "opencode"), pluginPath(home)],
      claude: settingsPath(home),
    }).toEqual({
      explicit: ["/oc/zambil.json", "/oc/plugins/zambil.ts"],
      xdg: ["/xdg/opencode/zambil.json", "/xdg/opencode/plugins/zambil.ts"],
      home: [
        "/home/ada/.config/opencode/zambil.json",
        "/home/ada/.config/opencode/plugins/zambil.ts",
      ],
      claude: "/home/ada/.claude/settings.json",
    });
  });
});

describe("parseHarnessId", () => {
  test("reads the harness names and uses the default one without --harness", () => {
    expect({
      none: parseHarnessId(undefined),
      opencode: parseHarnessId("opencode"),
      unknown: parseHarnessId("foo"),
    }).toEqual({
      none: { ok: true, value: "claude-code" },
      opencode: { ok: true, value: "opencode" },
      unknown: { ok: false, error: '--harness takes claude-code or opencode, not "foo".' },
    });
  });
});

describe("harnessOf", () => {
  test("gives the adapter of each harness name", () => {
    expect({
      claude: harnessOf("claude-code") === claudeCodeHarness,
      opencode: harnessOf("opencode") === opencodeHarness,
    }).toEqual({ claude: true, opencode: true });
  });
});

describe("harness id predicates", () => {
  test("isClaudeCode and isOpenCode tell the two harnesses apart", () => {
    expect({
      claudeIsClaude: isClaudeCode("claude-code"),
      claudeIsOpenCode: isOpenCode("claude-code"),
      openIsClaude: isClaudeCode("opencode"),
      openIsOpenCode: isOpenCode("opencode"),
      defaultIsClaude: isClaudeCode(defaultHarnessId),
    }).toEqual({
      claudeIsClaude: true,
      claudeIsOpenCode: false,
      openIsClaude: false,
      openIsOpenCode: true,
      defaultIsClaude: true,
    });
  });
});
