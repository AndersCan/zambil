import { describe, expect, test } from "vite-plus/test";
import { memoryRepoFiles } from "@zambil/core/memory-repo-files";
import type { RepoFiles } from "@zambil/core/repo-file-access";
import { saveCommand } from "./save-command.ts";

interface RunOptions {
  /** Whether the bytes of `input` were valid UTF-8. They were when not given. */
  isUtf8?: boolean;
  files: RepoFiles;
  input?: string;
}

const defaultConfig = { environment: { home: "/home/ada", workingFolder: "/" } };

async function run(args: string[], options: RunOptions) {
  const printed = { stdout: "", stderr: "" };
  const output = {
    write: (text: string) => {
      printed.stdout += text;
    },
    error: (text: string) => {
      printed.stderr += text;
    },
  };
  const text = options.input;
  const input = {
    readAll: () =>
      text === undefined ? Promise.reject(new Error("read standard input")) : Promise.resolve(text),
    isUtf8: () => options.isUtf8 ?? true,
  };
  const code = await saveCommand.run({
    args,
    config: defaultConfig,
    input,
    output,
    now: new Date(2026, 10, 27),
    files: options.files,
  });
  return { code, ...printed };
}

interface TextOfOptions {
  path: string;
}

/** The text of a file in the memory repo. */
function textOf(files: RepoFiles, options: TextOfOptions): string {
  const read = files.io.readText(options.path);
  if (!read.ok) throw new Error(String(read.error));
  return read.value;
}

const note = "---\ndescription: How to deploy.\n---\n\nRun `make deploy`.\n";

describe("saveCommand", () => {
  test("creates a note from standard input and reminds about the when-expired note", async () => {
    const files = memoryRepoFiles("/repo", {});
    const result = await run(
      ["deploy", "--repo", "/repo", "--expires", "2027-01-15", "--folder", "ops"],
      { files, input: note },
    );
    expect({ result, text: textOf(files, { path: "/repo/ops/deploy.md" }) }).toEqual({
      result: {
        code: 0,
        stdout: "Created ops/deploy.md.\n",
        stderr: [
          "Reminder: ops/deploy.md expires, but it has no when-expired note.",
          "Save a note that tells how to update this note or verify its claims. Then link it:",
          "  zambil save deploy --rewrite --expires 2027-01-15 --when-expired <that note> --repo /repo < /dev/null",
          "",
        ].join("\n"),
      },
      text: "---\ndescription: How to deploy.\nexpires: 2027-01-15\n---\n\nRun `make deploy`.\n",
    });
  });

  test.each([
    { name: "a new note", args: ["plan"] },
    { name: "a rewrite", args: ["deploy", "--rewrite"] },
  ])("refuses text that is not UTF-8 for $name, and writes nothing", async ({ args }) => {
    const files = memoryRepoFiles("/repo", { "deploy.md": note });
    const result = await run([...args, "--repo", "/repo", "--no-expires"], {
      files,
      input: "caf\ufffd\n",
      isUtf8: false,
    });
    expect({
      code: result.code,
      stdout: result.stdout,
      problem: result.stderr.split("\n")[0],
      deploy: textOf(files, { path: "/repo/deploy.md" }),
      hasPlan: files.isFile("/repo/plan.md"),
    }).toEqual({
      code: 2,
      stdout: "",
      problem:
        "The text on standard input is not valid UTF-8, so zambil cannot save it. Convert it to UTF-8 first.",
      deploy: note,
      hasPlan: false,
    });
  });

  test("records a verified note without reading standard input", async () => {
    const files = memoryRepoFiles("/repo", {
      "deploy.md": "---\nexpires: 2026-12-01\nwhen-expired: deploy\n---\nText.\n",
    });
    const result = await run(
      ["deploy", "--verified", "--expires", "2027-03-01", "--repo", "/repo"],
      {
        files,
      },
    );
    expect({ result, text: textOf(files, { path: "/repo/deploy.md" }) }).toEqual({
      result: {
        code: 0,
        stdout: "Verified deploy.md. It now expires on 2027-03-01.\n",
        stderr: "",
      },
      text: "---\nexpires: 2027-03-01\nwhen-expired: deploy\n---\nText.\n",
    });
  });

  test("makes the writer choose about expiry and the mode", async () => {
    const files = memoryRepoFiles("/repo", { "deploy.md": note });
    const results = await Promise.all([
      run(["deploy", "--repo", "/repo"], { files, input: note }),
      run(["deploy", "--repo", "/repo", "--no-expires"], { files, input: note }),
      run(["new", "--repo", "/repo", "--no-expires"], { files, input: "" }),
      run(["deploy", "--repo", "/repo", "--verified", "--no-expires"], { files }),
      run(["new", "--repo", "/repo", "--no-expires", "--when-expired", "deploy"], {
        files,
        input: note,
      }),
      run(["new", "--repo", "/repo", "--no-expires"], {
        files,
        input: "---\naliases: [deploy]\n---\nText.",
      }),
      run(["deploy", "--repo", "/repo", "--rewrite", "--no-expires", "--allow-similar"], {
        files,
        input: note,
      }),
      run(
        ["deploy", "--repo", "/repo", "--verified", "--expires", "2027-01-01", "--allow-similar"],
        {
          files,
        },
      ),
    ]);
    const messages = results.map((result) => {
      const lines = result.stderr.split("\n");
      return [result.code, ...lines.filter((line) => line !== "" && !/^(Usage:| )/.test(line))];
    });
    expect(messages).toEqual([
      [
        2,
        "Choose an expiry: add --expires <date>, or add --no-expires for a note that makes no claims that go out of date.",
      ],
      [
        1,
        'zambil did not save "deploy". The name "deploy" is already used by deploy.md.',
        "To change that note, add --rewrite.",
      ],
      [2, "Give the text of the new note on standard input."],
      [2, "--verified sets a new expires date only. Use --rewrite to change more."],
      [2, "--when-expired needs --expires. A note without expires has no when-expired note."],
      [
        1,
        'zambil did not save "new". The alias "deploy" in the text is already used by deploy.md. Pick another alias.',
      ],
      [2, "--allow-similar is only for a new note."],
      [2, "--verified sets a new expires date only. Use --rewrite to change more."],
    ]);
  });

  test("warns about a name that z: cannot recall plainly and about a note without description", async () => {
    const files = memoryRepoFiles("/repo", {});
    const spaced = await run(["My Note", "--no-expires", "--repo", "/repo"], {
      files,
      input: "Hello.\n",
    });
    const described = "---\ndescription: The end.\n---\nBye.\n";
    const dotted = await run(["end.", "--no-expires", "--repo", "/repo"], {
      files,
      input: described,
    });
    const plain = await run(["it-is", "--no-expires", "--repo", "/repo"], {
      files,
      input: described,
    });
    expect([spaced, dotted, plain]).toEqual([
      {
        code: 0,
        stdout: "Created My Note.md.\n",
        stderr: [
          'My Note.md: warning: A plain z:My Note in a prompt recalls "My", not this note. Write z:[[My Note]] to recall it.',
          "My Note.md: warning: The note has no description, so zambil search and the similar notes in a prompt never find it. Add `description: <one sentence>` to its frontmatter.",
          "",
        ].join("\n"),
      },
      {
        code: 0,
        stdout: "Created end..md.\n",
        stderr:
          'end..md: warning: A plain z:end. in a prompt recalls "end", not this note. Write z:[[end.]] to recall it.\n',
      },
      { code: 0, stdout: "Created it-is.md.\n", stderr: "" },
    ]);
  });
});
