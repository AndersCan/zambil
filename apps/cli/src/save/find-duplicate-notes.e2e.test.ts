import { describe, expect, test } from "vite-plus/test";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { realHome } from "../config.ts";
import { mkdir, mkdtemp, symlink } from "node:fs/promises";
import { realDuplicateSearchPorts } from "./find-duplicate-notes.ts";

describe("realDuplicateSearchPorts.loadSearch", () => {
  test("opens the search when the model is in the cache", async () => {
    const home = await mkdtemp(join(tmpdir(), "zambil-load-home-"));
    const cache = join(home, "cache", "zambil");
    await mkdir(cache, { recursive: true });
    await symlink(join(realHome(), ".cache", "zambil", "models"), join(cache, "models"));
    const opened = await realDuplicateSearchPorts.loadSearch({
      home,
      workingFolder: home,
      cacheHome: join(home, "cache"),
    });
    expect(opened.ok).toBe(true);
  });

  test("does not open the search when the model is not in the cache", async () => {
    const opened = await realDuplicateSearchPorts.loadSearch({
      home: "/home/ada-no-model",
      workingFolder: "/",
    });
    expect(opened.ok).toBe(false);
  });
});
