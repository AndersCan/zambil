import { chmod, mkdir, mkdtemp, symlink, writeFile } from "node:fs/promises";
import { describe, expect, test } from "vite-plus/test";
import { hookCommandLine } from "./hook-command-line.ts";
import { join } from "node:path";
import { npmInstallCommand } from "./npm-install-command.ts";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
interface ScriptOptions {
  text: string;
}

async function writeScript(path: string, options: ScriptOptions): Promise<void> {
  await writeFile(path, options.text);
  await chmod(path, 0o755);
}

describe("hookCommandLine in a real shell", () => {
  test("runs zambil with a shell whose PATH has no node", async () => {
    const folder = await mkdtemp(join(tmpdir(), "zambil-node-"));
    const nodeFolder = join(folder, "node bin");
    await mkdir(nodeFolder);
    await writeScript(join(nodeFolder, "node"), { text: '#!/bin/sh\necho "node $*"\n' });
    const zambilPath = join(folder, "zambil");
    await writeScript(zambilPath, { text: "#!/usr/bin/env node\n" });
    const command = hookCommandLine({
      zambilPath,
      repoRoot: join(folder, "notes"),
      compileCache: join(folder, "cache"),
      nodeFolders: [join(folder, "gone"), nodeFolder],
    });
    const result = spawnSync("/bin/sh", ["-c", command], {
      encoding: "utf8",
      env: { PATH: "/usr/bin:/bin" },
    });
    expect({ status: result.status, stdout: result.stdout }).toEqual({
      status: 0,
      stdout: `node ${zambilPath} hook --repo ${folder}/notes\n`,
    });
  });

  test("tells the user to install zambil again when the zambil link points to a removed install", async () => {
    const folder = await mkdtemp(join(tmpdir(), "zambil-moved-"));
    const zambilPath = join(folder, "bin", "zambil");
    await mkdir(join(folder, "bin"));
    await symlink(join(folder, "gone", "main.ts"), zambilPath);
    const command = hookCommandLine({
      zambilPath,
      repoRoot: join(folder, "notes"),
      compileCache: join(folder, "cache"),
      nodeFolders: [],
    });
    const result = spawnSync("/bin/sh", ["-c", command], {
      encoding: "utf8",
      env: { PATH: "/usr/bin:/bin" },
    });
    expect({
      status: result.status,
      output: JSON.parse(result.stdout),
      stderr: result.stderr,
    }).toEqual({
      status: 0,
      output: {
        systemMessage: `zambil cannot start, so no note reaches this session. To install zambil again, run: ${npmInstallCommand}, then run: zambil install`,
      },
      stderr: "",
    });
  });
});
