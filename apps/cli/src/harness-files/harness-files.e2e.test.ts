import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { checkFiles, removeFiles, removeOldFiles, writeFiles } from "./harness-files.ts";
import type { HarnessFile, OldHarnessFile } from "@zambil/core/harness";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import type { CommandOutput } from "../command.ts";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

const zambilText = "zambil text\n";
const install = "zambil install --harness opencode";

/** Output that keeps every message, so a test can read what was said. */
interface Collected {
  output: CommandOutput;
  written: string[];
  errors: string[];
}

function collect(): Collected {
  const written: string[] = [];
  const errors: string[] = [];
  const output: CommandOutput = {
    write: (text) => {
      written.push(text);
    },
    error: (text) => {
      errors.push(text);
    },
  };
  return { output, written, errors };
}

function pluginFile(path: string): HarnessFile {
  return {
    noun: "plugin",
    path,
    text: zambilText,
    isZambils: (text) => text.startsWith("zambil"),
  };
}

function oldFile(path: string): OldHarnessFile {
  return {
    name: "the old skill",
    path,
    isZambils: (text) => text.startsWith("zambil"),
  };
}

let folder: string;

beforeEach(async () => {
  await mkdir(join(tmpdir(), "zambil-test"), { recursive: true });
  folder = await mkdtemp(join(tmpdir(), "zambil-test", "harness-files-"));
});

afterEach(async () => {
  await rm(folder, { recursive: true, force: true });
});

describe("checkFiles", () => {
  test("a missing file is not up to date", async () => {
    const path = join(folder, "plugin.ts");
    const file = pluginFile(path);
    const result = await checkFiles([file], { install });
    expect(result).toEqual({ ok: true, value: [{ file, upToDate: false }] });
  });

  test("a file with the same text is up to date", async () => {
    const path = join(folder, "plugin.ts");
    const file = pluginFile(path);
    await writeFile(path, zambilText);
    const result = await checkFiles([file], { install });
    expect(result).toEqual({ ok: true, value: [{ file, upToDate: true }] });
  });

  test("a foreign file is an error that names the install command", async () => {
    const path = join(folder, "plugin.ts");
    await writeFile(path, "someone else\n");
    const result = await checkFiles([pluginFile(path)], { install });
    expect(result).toEqual({
      ok: false,
      error: expect.stringContaining(
        `${path} is not a plugin that zambil wrote. Move it, then run ${install} again.`,
      ),
    });
  });
});

describe("writeFiles", () => {
  test("writes a missing file and says where it went", async () => {
    const path = join(folder, "plugin.ts");
    const collected = collect();
    const result = await writeFiles([{ file: pluginFile(path), upToDate: false }], {
      settingsFile: join(folder, "settings.json"),
      install,
      output: collected.output,
    });
    expect({
      result,
      text: await readFile(path, "utf8"),
      written: collected.written,
    }).toEqual({
      result: { ok: true, value: undefined },
      text: zambilText,
      written: [`Installed the zambil plugin in ${path}.\n`],
    });
  });

  test("says each file in the order it was given, written or up to date", async () => {
    const first = join(folder, "first.ts");
    const second = join(folder, "second.ts");
    const collected = collect();
    await writeFiles(
      [
        { file: pluginFile(first), upToDate: false },
        { file: pluginFile(second), upToDate: true },
      ],
      { settingsFile: join(folder, "settings.json"), install, output: collected.output },
    );
    expect({ written: collected.written, errors: collected.errors }).toEqual({
      written: [
        `Installed the zambil plugin in ${first}.\n`,
        `In ${second}, the zambil plugin is up to date.\n`,
      ],
      errors: [],
    });
  });

  test("stops at a file it cannot write, and says to fix the folder", async () => {
    const blocker = join(folder, "blocker");
    await writeFile(blocker, "not a folder");
    const path = join(blocker, "plugin.ts");
    const collected = collect();
    const settingsFile = join(folder, "settings.json");
    const result = await writeFiles([{ file: pluginFile(path), upToDate: false }], {
      settingsFile,
      install,
      output: collected.output,
    });
    expect({ ok: result.ok, written: collected.written }).toEqual({ ok: false, written: [] });
  });

  test("says a file that is up to date was left as it is", async () => {
    const path = join(folder, "plugin.ts");
    const collected = collect();
    await writeFiles([{ file: pluginFile(path), upToDate: true }], {
      settingsFile: join(folder, "settings.json"),
      install,
      output: collected.output,
    });
    expect(collected.written).toEqual([`In ${path}, the zambil plugin is up to date.\n`]);
  });
});

describe("removeFiles", () => {
  test("removes zambil's file and says so", async () => {
    const path = join(folder, "plugin.ts");
    await writeFile(path, zambilText);
    const collected = collect();
    await removeFiles([pluginFile(path)], { output: collected.output });
    expect({ exists: existsSync(path), written: collected.written }).toEqual({
      exists: false,
      written: [`Removed the zambil plugin from ${path}.\n`],
    });
  });

  test("keeps a foreign file and says it kept it", async () => {
    const path = join(folder, "plugin.ts");
    await writeFile(path, "someone else\n");
    const collected = collect();
    await removeFiles([pluginFile(path)], { output: collected.output });
    expect({ exists: existsSync(path), written: collected.written }).toEqual({
      exists: true,
      written: [`Kept ${path}, because it is not the text that zambil wrote.\n`],
    });
  });

  test("prints nothing for a missing file", async () => {
    const collected = collect();
    await removeFiles([pluginFile(join(folder, "plugin.ts"))], { output: collected.output });
    expect({ written: collected.written, errors: collected.errors }).toEqual({
      written: [],
      errors: [],
    });
  });

  test("reports an error when the file cannot be removed", async () => {
    const path = join(folder, "plugin.ts");
    await writeFile(path, zambilText);
    const collected = collect();
    await removeFiles([pluginFile(path)], {
      output: collected.output,
      removeFile: () => Promise.reject(new Error("denied")),
    });
    expect(collected.errors).toEqual([`zambil cannot remove ${path}\n`]);
  });

  test("reports a file that cannot be read, and keeps it", async () => {
    const path = join(folder, "plugin.ts");
    await mkdir(path);
    const collected = collect();
    await removeFiles([pluginFile(path)], { output: collected.output });
    expect({ errors: collected.errors, written: collected.written }).toEqual({
      errors: [
        `zambil cannot read ${path}: cannot read ${path}: EISDIR: illegal operation on a directory, read\n`,
      ],
      written: [],
    });
  });
});

describe("removeOldFiles", () => {
  test("removes the file and its folder when the folder is then empty", async () => {
    const dir = join(folder, "old-skill");
    const path = join(dir, "SKILL.md");
    await mkdir(dir);
    await writeFile(path, zambilText);
    const collected = collect();
    await removeOldFiles([oldFile(path)], { output: collected.output });
    expect({
      file: existsSync(path),
      dir: existsSync(dir),
      written: collected.written,
    }).toEqual({
      file: false,
      dir: false,
      written: [`Removed the old skill from ${path}.\n`],
    });
  });

  test("keeps the folder when another file is in it", async () => {
    const dir = join(folder, "old-skill");
    const path = join(dir, "SKILL.md");
    const other = join(dir, "notes.md");
    await mkdir(dir);
    await writeFile(path, zambilText);
    await writeFile(other, "mine\n");
    const collected = collect();
    await removeOldFiles([oldFile(path)], { output: collected.output });
    expect({
      file: existsSync(path),
      dir: existsSync(dir),
      other: existsSync(other),
    }).toEqual({ file: false, dir: true, other: true });
  });

  test("keeps a foreign file and says it kept it", async () => {
    const dir = join(folder, "old-skill");
    const path = join(dir, "SKILL.md");
    await mkdir(dir);
    await writeFile(path, "someone else\n");
    const collected = collect();
    await removeOldFiles([oldFile(path)], { output: collected.output });
    expect({ exists: existsSync(path), written: collected.written }).toEqual({
      exists: true,
      written: [`Kept ${path}, because it is not the text that zambil wrote.\n`],
    });
  });
  test("prints nothing for a missing old file", async () => {
    const collected = collect();
    await removeOldFiles([oldFile(join(folder, "old-skill", "SKILL.md"))], {
      output: collected.output,
    });
    expect({ written: collected.written, errors: collected.errors }).toEqual({
      written: [],
      errors: [],
    });
  });

  test("reports a file that cannot be read, and keeps it", async () => {
    const path = join(folder, "SKILL.md");
    await mkdir(path);
    const collected = collect();
    await removeOldFiles([oldFile(path)], { output: collected.output });
    expect({ errors: collected.errors, written: collected.written }).toEqual({
      errors: [
        `zambil kept the old skill: cannot read ${path}: EISDIR: illegal operation on a directory, read\n`,
      ],
      written: [],
    });
  });

  test("reports an error when the file cannot be removed", async () => {
    const dir = join(folder, "old-skill");
    const path = join(dir, "SKILL.md");
    await mkdir(dir);
    await writeFile(path, zambilText);
    const collected = collect();
    await removeOldFiles([oldFile(path)], {
      output: collected.output,
      removeFile: () => Promise.reject(new Error("denied")),
    });
    expect({ errors: collected.errors, written: collected.written }).toEqual({
      errors: [`zambil cannot remove ${path}: Error: denied\n`],
      written: [],
    });
  });
});
