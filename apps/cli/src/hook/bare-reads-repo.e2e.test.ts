import { describe, expect, test } from "vite-plus/test";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { bareReadsRepo } from "./bare-reads-repo.ts";

const root = "/notes/shop";

async function configHomeWith(repo: string): Promise<string> {
  const configHome = await mkdtemp(join(tmpdir(), "zambil-config-"));
  await mkdir(join(configHome, "zambil"));
  await writeFile(join(configHome, "zambil", "config.json"), JSON.stringify({ repo }));
  return configHome;
}

describe("bareReadsRepo, user config file", () => {
  test("is true when the user config file names the root", async () => {
    const configHome = await configHomeWith(root);
    const environment = { home: "/home/ada", workingFolder: "/", configHome };
    expect(bareReadsRepo(root, environment)).toBe(true);
  });

  test("is false when the user config file names another folder", async () => {
    const configHome = await configHomeWith("/notes/other");
    const environment = { home: "/home/ada", workingFolder: "/", configHome };
    expect(bareReadsRepo(root, environment)).toBe(false);
  });
});
