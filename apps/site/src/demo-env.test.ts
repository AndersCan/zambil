import { describe, expect, test } from "vite-plus/test";
import { demoEnvironment } from "./demo-env.ts";

describe("demoEnvironment", () => {
  const shell: NodeJS.ProcessEnv = {
    PATH: "/usr/bin",
    HOME: "/home/user",
    XDG_CONFIG_HOME: "/home/user/.config",
    XDG_CACHE_HOME: "/home/user/.cache",
  };

  test("keeps config and cache inside the temporary home, not the user's shell paths", () => {
    const env = demoEnvironment(shell, "/tmp/repo", "/tmp/home");
    expect(env.HOME).toBe("/tmp/home");
    expect(env.XDG_CONFIG_HOME).toBe("/tmp/home/config");
    expect(env.XDG_CACHE_HOME).toBe("/tmp/home/cache");
  });

  test("points the default repo at the temporary repo and keeps the other variables", () => {
    const env = demoEnvironment(shell, "/tmp/repo", "/tmp/home");
    expect(env.ZAMBIL_REPO).toBe("/tmp/repo");
    expect(env.PATH).toBe("/usr/bin");
  });
});
