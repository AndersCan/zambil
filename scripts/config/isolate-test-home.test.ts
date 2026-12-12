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
