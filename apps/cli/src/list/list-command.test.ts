import { describe, expect, test } from "vite-plus/test";
import { listCommand } from "./list-command.ts";
import type { RepoFiles } from "@zambil/core/repo-file-access";
import { memoryRepoFiles } from "@zambil/core/memory-repo-files";

async function run(args: string[], files: RepoFiles) {
  const printed = { stdout: "", stderr: "" };
  const output = {
    write: (text: string) => {
      printed.stdout += text;
    },
    error: (text: string) => {
      printed.stderr += text;
    },
  };
  const code = await listCommand.run({
    args,
    config: { environment: { home: "/home/ada", workingFolder: "/" } },
    input: { readAll: () => Promise.reject(new Error("read standard input")) },
    output,
    now: new Date(2026, 10, 27),
    files,
  });
  return { code, ...printed };
}

interface NoteOptions {
  aliases?: string;
}

function note(description: string, options: NoteOptions = {}): string {
  const aliases = options.aliases ?? "[]";
  return `---\ndescription: ${description}\naliases: ${aliases}\n---\nText.\n`;
}

function lines(text: string): string[] {
  return text.trimEnd().split("\n");
}

describe("listCommand", () => {
  const root = "/repo";

  test("keeps the notes that have each word in the name, an alias or the description", async () => {
    const files = memoryRepoFiles(root, {
      "deploy-blog.md": note("How to publish the blog."),
      "deploy-webshop.md": note("How to ship the shop.", { aliases: "[release-shop]" }),
      "commit-messages.md": note("How to write a commit message."),
    });
    const results = await Promise.all([
      run(["DEPLOY", "--repo", root], files),
      run(["release", "shop", "--repo", root], files),
      run(["commit", "blog", "--repo", root], files),
      run(["publish", "--repo", root], files),
    ]);
    expect(results).toEqual([
      {
        code: 0,
        stdout: [
          "NAME            KIND  PATH               DESCRIPTION",
          "deploy-blog     note  deploy-blog.md     How to publish the blog.",
          "deploy-webshop  note  deploy-webshop.md  How to ship the shop.",
          "",
        ].join("\n"),
        stderr: "",
      },
      {
        code: 0,
        stdout: [
          "NAME            KIND  PATH               DESCRIPTION",
          "deploy-webshop  note  deploy-webshop.md  How to ship the shop.",
          "",
        ].join("\n"),
        stderr: "",
      },
      {
        code: 0,
        stdout: [
          'No note has each word of "commit blog" in its name, an alias or its description.',
          `To find notes with a similar description, run \`zambil search 'commit blog' --repo ${root}\`. To see every name, run \`zambil list --repo ${root}\`.`,
          "",
        ].join("\n"),
        stderr: "",
      },
      {
        code: 0,
        stdout: [
          "NAME         KIND  PATH            DESCRIPTION",
          "deploy-blog  note  deploy-blog.md  How to publish the blog.",
          "",
        ].join("\n"),
        stderr: "",
      },
    ]);
  });

  test("lists at most 100 notes and says how to find the rest, unless --all is given", async () => {
    const notes: Record<string, string> = {};
    for (let number = 100; number < 205; number += 1) {
      notes[`note-${number}.md`] = note(`Note ${number}.`);
    }
    const files = memoryRepoFiles(root, notes);
    const limited = await run(["--repo", root], files);
    const all = await run(["--all", "--repo", root], files);
    const filtered = await run(["note", "--repo", root], files);
    expect({
      limited: { code: limited.code, last: lines(limited.stdout).at(-1), stderr: limited.stderr },
      all: { code: all.code, count: lines(all.stdout).length, stderr: all.stderr },
      filtered: filtered.stderr,
    }).toEqual({
      limited: {
        code: 0,
        last: "note-199  note  note-199.md  Note 199.",
        stderr: [
          `zambil listed 100 of 105 notes. To find a note, run \`zambil list <word> --repo ${root}\` or \`zambil search "<what the note is about>" --repo ${root}\`.`,
          "To list every note, add --all.",
          "",
        ].join("\n"),
      },
      all: { code: 0, count: 106, stderr: "" },
      filtered: [
        'zambil listed 100 of the 105 notes that have each word of "note".',
        "To narrow the list, add a word. To list every match, add --all.",
        "",
      ].join("\n"),
    });
  });

  test("lists the kind of an agent", async () => {
    const files = memoryRepoFiles(root, { "ux.md": "---\nagent: true\ndescription: D.\n---\n" });
    const result = await run(["--repo", root], files);
    expect(lines(result.stdout)[1]).toBe("ux    agent  ux.md  D.");
  });

  test("finds notes by a whole tag or a nested tag, from the properties and the text", async () => {
    const files = memoryRepoFiles(root, {
      "agreed.md": "---\ntags: [JIRA-1234, plan]\n---\nText.\n",
      "review.md": "Found in review of #jira-1234.\n",
      "other.md": "---\ntags: [JIRA-12345]\n---\nText.\n",
      "nested.md": "---\ntags: [jira/web]\nexpires: 2026-01-01\n---\nText.\n",
    });
    async function names(args: string[]) {
      const { stdout } = await run([...args, "--repo", root], files);
      const rows = lines(stdout).slice(1);
      const found: string[] = [];
      for (const row of rows) found.push(row.split(" ")[0] ?? "");
      return found;
    }
    expect({
      whole: await names(["--tag", "#Jira-1234"]),
      prefix: (await run(["--tag", "JIRA-123", "--repo", root], files)).stdout,
      nested: (await run(["--tag", "jira", "--repo", root], files)).stdout,
      both: await names(["--tag", "JIRA-1234", "--tag", "plan"]),
      withText: await names(["review", "--tag", "JIRA-1234"]),
      empty: (await run(["--tag", "#", "--repo", root], files)).code,
    }).toEqual({
      whole: ["agreed", "review"],
      prefix: "No note has #JIRA-123.\n",
      nested: [
        "NAME    KIND  PATH       DESCRIPTION",
        "nested  note  nested.md  (expired)",
        "",
      ].join("\n"),
      both: ["agreed"],
      withText: ["review"],
      empty: 2,
    });
  });

  test("says how many tagged notes it left out", async () => {
    const notes: Record<string, string> = {};
    for (let number = 100; number < 205; number += 1) {
      notes[`note-${number}.md`] = "#JIRA-1234\n";
    }
    const files = memoryRepoFiles(root, notes);
    const { stderr } = await run(["--tag", "JIRA-1234", "--repo", root], files);
    expect(stderr).toBe(
      "zambil listed 100 of the 105 notes that have #JIRA-1234.\nTo list every match, add --all.\n",
    );
  });
});
