import { describe, expect, test } from "vite-plus/test";
import { locateRepo } from "./locate-repo.ts";
import type { UserEnvironment } from "./locate-repo.ts";

const base: UserEnvironment = { home: "/home/ada", workingFolder: "/work/project" };

describe("locateRepo", () => {
  test("prefers the flag, then the environment variable, and expands the home folder", () => {
    const environment = { ...base, repo: "~/notes" };
    expect([locateRepo({ flag: "../notes", environment }), locateRepo({ environment })]).toEqual([
      { ok: true, value: { root: "/work/notes", source: "flag", written: "../notes" } },
      { ok: true, value: { root: "/home/ada/notes", source: "environment", written: "~/notes" } },
    ]);
  });

  test("rejects a blank flag instead of using the working folder", () => {
    expect(locateRepo({ flag: " ", environment: base })).toEqual({
      ok: false,
      error: { kind: "empty-flag" },
    });
  });
});
