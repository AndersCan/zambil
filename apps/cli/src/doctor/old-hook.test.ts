import { describe, expect, test } from "vite-plus/test";
import { mkdir, mkdtemp, readFile, symlink, writeFile } from "node:fs/promises";
import { doctorCommand } from "./doctor-command.ts";
import { installCommand } from "../install/install-command.ts";
import { join } from "node:path";
import { mainPath } from "../install/link-hint.ts";
import { tmpdir } from "node:os";
import { writeTestRepo } from "@zambil/core/write-test-repo";

const silent = { write: () => {}, error: () => {} };
const input = { readAll: () => Promise.resolve("") };
const now = new Date(2026, 10, 27);

describe("zambil doctor after an upgrade from 0.1", () => {
  test("reports the zambil handler that an older zambil left at PreToolUse", async () => {
    const home = await mkdtemp(join(tmpdir(), "zambil-doctor-"));
    const bin = join(home, ".local", "bin");
    await mkdir(bin, { recursive: true });
    await symlink(mainPath(), join(bin, "zambil"));
    const claude = join(home, ".claude");
    const repo = await writeTestRepo({ "welcome.md": "---\nhooks: session-start\n---\nHello.\n" });
    const environment = { home, workingFolder: home, cacheHome: join(home, ".cache") };
    const config = { environment, variables: { CLAUDE_CONFIG_DIR: claude }, searchPath: [bin] };
    const args = ["--repo", repo, "--offline"];
    expect(await installCommand.run({ args, config, input, output: silent, now })).toBe(0);
    const path = join(claude, "settings.json");
    const settings = JSON.parse(await readFile(path, "utf8"));
    settings.hooks.PreToolUse = settings.hooks.UserPromptSubmit;
    await writeFile(path, JSON.stringify(settings));
    let stdout = "";
    const output = { write: (text: string) => void (stdout += text), error: () => {} };
    const code = await doctorCommand.run({ args: [], config, input, output, now });
    expect({ code, stale: stdout.includes("runs at PreToolUse") }).toEqual({
      code: 1,
      stale: true,
    });
  });
});
