import { describe, expect, test } from "vite-plus/test";
import { dirname, join, resolve } from "node:path";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";

const repo = resolve(import.meta.dirname, "..");
const bumpy = join(repo, "node_modules", ".bin", "bumpy");

function git(cwd: string, ...args: string[]): void {
  spawnSync("git", ["-c", "user.name=test", "-c", "user.email=test@example.com", ...args], {
    cwd,
    encoding: "utf8",
    // spawnSync blocks the event loop, so the test timeout cannot stop a hung child; kill it first.
    timeout: 25_000,
    killSignal: "SIGKILL",
  });
}

/** The exit code of `bumpy check` in a scratch repo with the real .bumpy config, after `changed` files change. */
async function bumpCheckExitCode(changed: string[]): Promise<number> {
  const dir = await mkdtemp(join(tmpdir(), "bumpy-check-"));
  try {
    const files: Record<string, string> = {
      "package.json": JSON.stringify({
        name: "root",
        private: true,
        packageManager: "pnpm@11.22.0",
      }),
      "pnpm-workspace.yaml": "packages:\n  - apps/*\n",
      "apps/cli/package.json": JSON.stringify({ name: "zambil", version: "0.0.0" }),
      "apps/cli/README.md": "# zambil\n",
      "apps/cli/CHANGELOG.md": "# Changelog\n",
      "apps/cli/src/main.ts": "export {};\n",
      "apps/cli/src/notes/README.md": "# notes\n",
      ".bumpy/_config.json": await readFile(join(repo, ".bumpy", "_config.json"), "utf8"),
    };
    await Promise.all(
      Object.entries(files).map(async ([path, content]) => {
        await mkdir(dirname(join(dir, path)), { recursive: true });
        await writeFile(join(dir, path), content);
      }),
    );
    git(dir, "init", "-q", "-b", "main");
    git(dir, "add", "-A");
    git(dir, "commit", "-q", "-m", "base");
    git(dir, "update-ref", "refs/remotes/origin/main", "HEAD");
    git(dir, "checkout", "-q", "-b", "change");
    await Promise.all(
      changed.map((path) => writeFile(join(dir, path), "changed\n", { flag: "a" })),
    );
    git(dir, "commit", "-q", "-am", "change");
    // A killed process has no status; -1 keeps it from matching any expected exit code.
    return (
      spawnSync(bumpy, ["check", "--base", "main"], {
        cwd: dir,
        encoding: "utf8",
        // spawnSync blocks the event loop, so the test timeout cannot stop a hung child; kill it first.
        timeout: 25_000,
        killSignal: "SIGKILL",
      }).status ?? -1
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

describe("bump check for apps/cli", { timeout: 30_000 }, () => {
  // Docs-only changes under apps/cli must not fail CI; source changes still need a bump file.
  test("a README or CHANGELOG change at the package root needs no bump file", async () => {
    const [readme, changelog] = await Promise.all([
      bumpCheckExitCode(["apps/cli/README.md"]),
      bumpCheckExitCode(["apps/cli/CHANGELOG.md"]),
    ]);
    expect([readme, changelog]).toEqual([0, 0]);
  });

  test("a source change in apps/cli needs a bump file", async () => {
    expect(await bumpCheckExitCode(["apps/cli/src/main.ts"])).toBe(1);
  });

  test("a README inside a source folder still needs a bump file", async () => {
    expect(await bumpCheckExitCode(["apps/cli/src/notes/README.md"])).toBe(1);
  });
});
