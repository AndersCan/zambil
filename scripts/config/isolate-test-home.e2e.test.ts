import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { expect, test } from "vite-plus/test";
import { setup } from "./isolate-test-home.ts";

const keys = [
  "XDG_CONFIG_HOME",
  "XDG_CACHE_HOME",
  "CLAUDE_CONFIG_DIR",
  "OPENCODE_CONFIG_DIR",
  "PI_CODING_AGENT_DIR",
  "ZAMBIL_REPO",
];

test("setup points process.env at a real temp folder, and its teardown removes that folder", () => {
  const saved = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  try {
    process.env.ZAMBIL_REPO = "/home/me/notes";
    const teardown = setup();
    const root = dirname(process.env.XDG_CONFIG_HOME ?? "");
    expect(root.startsWith(tmpdir())).toBe(true);
    expect(existsSync(root)).toBe(true);
    expect(Object.fromEntries(keys.map((key) => [key, process.env[key]]))).toEqual({
      XDG_CONFIG_HOME: join(root, "config"),
      XDG_CACHE_HOME: join(root, "cache"),
      CLAUDE_CONFIG_DIR: join(root, "claude"),
      OPENCODE_CONFIG_DIR: join(root, "opencode"),
      PI_CODING_AGENT_DIR: join(root, "pi"),
      ZAMBIL_REPO: undefined,
    });
    teardown();
    expect(existsSync(root)).toBe(false);
  } finally {
    for (const key of keys) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
  }
});
