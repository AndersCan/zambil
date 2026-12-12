import { join } from "node:path";
import { expect, test } from "vite-plus/test";
import { isolateTestHome } from "./isolate-test-home.ts";

test("points the config folders at the temp folder and unsets ZAMBIL_REPO", () => {
  const variables: NodeJS.ProcessEnv = { ZAMBIL_REPO: "/home/me/notes", PATH: "/bin" };
  isolateTestHome({ variables, makeTempFolder: () => "/t", removeFolder: () => {} });
  expect(variables).toEqual({
    PATH: "/bin",
    XDG_CONFIG_HOME: join("/t", "config"),
    XDG_CACHE_HOME: join("/t", "cache"),
    CLAUDE_CONFIG_DIR: join("/t", "claude"),
    OPENCODE_CONFIG_DIR: join("/t", "opencode"),
    PI_CODING_AGENT_DIR: join("/t", "pi"),
  });
});

test("the returned function removes the temp folder", () => {
  const removed: string[] = [];
  const teardown = isolateTestHome({
    variables: {},
    makeTempFolder: () => "/t",
    removeFolder: (path) => removed.push(path),
  });
  expect(removed).toEqual([]);
  teardown();
  expect(removed).toEqual(["/t"]);
});

test("without a variables option it writes to process.env and restores it afterwards", () => {
  const keys = [
    "XDG_CONFIG_HOME",
    "XDG_CACHE_HOME",
    "CLAUDE_CONFIG_DIR",
    "OPENCODE_CONFIG_DIR",
    "PI_CODING_AGENT_DIR",
    "ZAMBIL_REPO",
  ];
  const saved = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  try {
    process.env.ZAMBIL_REPO = "/home/me/notes";
    isolateTestHome({ makeTempFolder: () => "/t", removeFolder: () => {} });
    expect(Object.fromEntries(keys.map((key) => [key, process.env[key]]))).toEqual({
      XDG_CONFIG_HOME: join("/t", "config"),
      XDG_CACHE_HOME: join("/t", "cache"),
      CLAUDE_CONFIG_DIR: join("/t", "claude"),
      OPENCODE_CONFIG_DIR: join("/t", "opencode"),
      PI_CODING_AGENT_DIR: join("/t", "pi"),
      ZAMBIL_REPO: undefined,
    });
  } finally {
    for (const key of keys) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
  }
});
