import { describe, expect, test } from "vite-plus/test";
import { harnessFlag, harnessHelp, harnessUsage, parseHarness, settingsPath } from "./harness.ts";
import { claudeCodeHarness } from "@zambil/claude-code/harness";
import type { CliConfig } from "./config.ts";
import { opencodeHarness } from "@zambil/opencode/harness";
import { piHarness } from "@zambil/pi/harness";

interface ConfigOptions {
  configHome?: string;
  variables?: Record<string, string>;
}

function configWith(options: ConfigOptions): CliConfig {
  const environment: CliConfig["environment"] = {
    home: "/home/ada",
    workingFolder: "/",
    cacheHome: "/cache",
  };
  if (options.configHome !== undefined) environment.configHome = options.configHome;
  return { environment, variables: options.variables ?? {} };
}

describe("parseHarness", () => {
  test("reads the harness ids and uses the default one without --harness", () => {
    expect({
      none: parseHarness(undefined),
      opencode: parseHarness("opencode"),
      claude: parseHarness("claude-code"),
      pi: parseHarness("pi"),
      unknown: parseHarness("foo"),
    }).toEqual({
      none: { ok: true, value: claudeCodeHarness },
      opencode: { ok: true, value: opencodeHarness },
      claude: { ok: true, value: claudeCodeHarness },
      pi: { ok: true, value: piHarness },
      unknown: { ok: false, error: '--harness takes claude-code or opencode or pi, not "foo".' },
    });
  });
});

describe("harnessFlag", () => {
  test("is empty for the default harness and names the others", () => {
    expect({
      claude: harnessFlag(claudeCodeHarness),
      opencode: harnessFlag(opencodeHarness),
    }).toEqual({ claude: "", opencode: " --harness opencode" });
  });
});

describe("harness help and usage", () => {
  test("list the harnesses, with the default one marked", () => {
    expect({ help: harnessHelp, usage: harnessUsage }).toEqual({
      help: "The harness: claude-code (default) or opencode or pi.",
      usage: "[--harness claude-code|opencode|pi]",
    });
  });
});

describe("settingsPath of the Claude Code harness", () => {
  test("is ~/.claude/settings.json without CLAUDE_CONFIG_DIR, and ignores XDG_CONFIG_HOME", () => {
    expect({
      plain: settingsPath(configWith({}), claudeCodeHarness),
      xdg: settingsPath(configWith({ configHome: "/xdg" }), claudeCodeHarness),
      defaulted: settingsPath(configWith({})),
    }).toEqual({
      plain: "/home/ada/.claude/settings.json",
      xdg: "/home/ada/.claude/settings.json",
      defaulted: "/home/ada/.claude/settings.json",
    });
  });

  test("is in CLAUDE_CONFIG_DIR when it is set", () => {
    const config = configWith({ variables: { CLAUDE_CONFIG_DIR: "/x/claude" } });
    expect(settingsPath(config, claudeCodeHarness)).toBe("/x/claude/settings.json");
  });
});

describe("settingsPath of the OpenCode harness", () => {
  test("OPENCODE_CONFIG_DIR wins, then XDG_CONFIG_HOME, then ~/.config", () => {
    const explicit = configWith({
      configHome: "/xdg",
      variables: { OPENCODE_CONFIG_DIR: "/oc" },
    });
    const xdg = configWith({ configHome: "/xdg" });
    const home = configWith({});
    expect({
      explicit: settingsPath(explicit, opencodeHarness),
      xdg: settingsPath(xdg, opencodeHarness),
      home: settingsPath(home, opencodeHarness),
    }).toEqual({
      explicit: "/oc/zambil.json",
      xdg: "/xdg/opencode/zambil.json",
      home: "/home/ada/.config/opencode/zambil.json",
    });
  });

  test("CLAUDE_CONFIG_DIR does not move it", () => {
    const config = configWith({ variables: { CLAUDE_CONFIG_DIR: "/x/claude" } });
    expect(settingsPath(config, opencodeHarness)).toBe("/home/ada/.config/opencode/zambil.json");
  });
});
