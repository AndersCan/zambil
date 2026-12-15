import { describe, expect, test } from "vite-plus/test";
import type { NoteFile } from "./note-file.ts";
import { parseNote } from "./parse-note.ts";

const noteFile: NoteFile = { path: "ops/deploy.md", name: "deploy", kind: "note" };
const skillFile: NoteFile = { path: "skills/release/SKILL.md", name: "release", kind: "skill" };

describe("parseNote", () => {
  test("reads a plain note with its properties and inline tags", () => {
    const text =
      "---\ndescription: Deploy steps.\naliases: ship\ntags: [ops]\nhooks: [session-start]\n---\nRun it. #ops #prod\n";
    expect(parseNote(text, { file: noteFile })).toEqual({
      note: {
        kind: "note",
        name: "deploy",
        path: "ops/deploy.md",
        description: "Deploy steps.",
        aliases: ["ship"],
        tags: ["ops", "prod"],
        hooks: ["session-start"],
        projects: [],
        paths: [],
        triggers: [],
        expiry: { kind: "never" },
        properties: {
          description: "Deploy steps.",
          aliases: "ship",
          tags: ["ops"],
          hooks: ["session-start"],
        },
      },
      problems: [],
    });
  });

  test("makes a note with `script` a script note, with the path relative to the repo root", () => {
    const text = "---\nscript: ../bin/backup.sh\nrun-with: bash\n---\nBacks up.\n";
    const parsed = parseNote(text, { file: noteFile });
    expect({ kind: parsed.note.kind, note: parsed.note, problems: parsed.problems }).toMatchObject({
      kind: "script",
      note: { script: { path: "bin/backup.sh", runWith: "bash" } },
      problems: [],
    });
  });

  test("keeps a note plain when its script points outside the repo", () => {
    const parsed = parseNote("---\nscript: ../../secret.sh\n---\n", { file: noteFile });
    expect({ kind: parsed.note.kind, problems: parsed.problems }).toEqual({
      kind: "note",
      problems: [
        {
          severity: "error",
          path: "ops/deploy.md",
          message:
            '`script` is "../../secret.sh", but it must be a path inside the repo, relative to the folder of the note',
        },
      ],
    });
  });

  test("names a skill after its folder and reports what a skill cannot have", () => {
    const parsed = parseNote("---\nname: ship\nscript: run.sh\n---\n", { file: skillFile });
    expect({ kind: parsed.note.kind, name: parsed.note.name, problems: parsed.problems }).toEqual({
      kind: "skill",
      name: "release",
      problems: [
        {
          severity: "error",
          path: "skills/release/SKILL.md",
          message: '`name` is "ship", but a skill takes its folder name: "release"',
        },
        {
          severity: "error",
          path: "skills/release/SKILL.md",
          message: "a skill cannot have `script`; describe its scripts in SKILL.md",
        },
        {
          severity: "warning",
          path: "skills/release/SKILL.md",
          message: "a skill needs a `description`, so that the agent knows when to load it",
        },
      ],
    });
  });

  test("leaves a `hooks` map in a skill to Claude Code, and reports one in a note", () => {
    const text = "---\ndescription: D.\nhooks:\n  PreToolUse: []\n---\n";
    const parsed = [skillFile, noteFile].map((file) => parseNote(text, { file }));
    expect(parsed.map((result) => [result.note.hooks, result.problems.length])).toEqual([
      [[], 0],
      [[], 1],
    ]);
  });

  test("keeps the note and reports broken frontmatter and an unreadable expiry", () => {
    const broken = parseNote("---\ntags: [a\n---\nBody\n", { file: noteFile });
    const unreadable = parseNote("---\nexpires: soon\n---\n", { file: noteFile });
    expect({
      broken: {
        name: broken.note.name,
        severity: broken.problems.map((problem) => problem.severity),
      },
      unreadable: { expiry: unreadable.note.expiry, problems: unreadable.problems },
    }).toEqual({
      broken: { name: "deploy", severity: ["error"] },
      unreadable: {
        expiry: { kind: "unreadable", text: "soon" },
        problems: [
          {
            severity: "error",
            path: "ops/deploy.md",
            message:
              '`expires` is not a date: "soon"; write 2026-11-28 or 2026-11-28T09:30. The note counts as expired',
          },
        ],
      },
    });
  });

  test("warns about properties that do nothing and names that Obsidian cannot link", () => {
    const parsed = parseNote(
      "---\nwhen-expired: '[[refresh]]'\nrun-with: node\naliases: [a|b]\npaths: [git/shop, ~/git/blog, '~']\nprojects: [~/git/shop, acme/webshop, a/b/c]\n---\n",
      {
        file: noteFile,
      },
    );
    expect(parsed.problems.map((problem) => problem.message)).toEqual([
      "`when-expired` has no effect without `expires`",
      '`paths` holds "git/shop", but each path must be a full path or start with ~/. The path matches no folder, so the note applies only through its other paths or projects',
      '`projects` holds "~/git/shop", but a project is the name of a repo or a folder, or a remote as owner/name, so it matches no project. Put a path in `paths`',
      '`projects` holds "a/b/c", but a project is the name of a repo or a folder, or a remote as owner/name, so it matches no project. Put a path in `paths`',
      'Obsidian cannot link to "a|b": it has #, ^, [, ] or |',
      "`run-with` has no effect without `script`",
    ]);
  });

  test("makes a note with `agent: true` an agent, and leaves the properties of Claude Code alone", () => {
    const text = [
      "---",
      "agent: true",
      "name: deploy",
      "description: Deploys.",
      "tools: Read, Grep",
      "model: haiku",
      "skills: [release]",
      "hooks:",
      "  PreToolUse:",
      "    - matcher: Bash",
      "---",
      "You deploy.",
    ].join("\n");
    const parsed = parseNote(text, { file: noteFile });
    expect(parsed).toMatchObject({
      note: { kind: "agent", name: "deploy", hooks: [] },
      problems: [],
    });
  });

  test("gives no shape finding for `hooks` of any shape in an agent", () => {
    const text = "---\nagent: true\ndescription: D.\ntools: {a: 1}\nhooks: [{b: 2}]\n---\n";
    expect(parseNote(text, { file: noteFile }).problems).toEqual([]);
  });

  test.each(["false", "", "null"])(
    "keeps a note plain, with its hooks, at `agent: %s`",
    (written) => {
      const text = `---\nagent: ${written}\nhooks: [session-start]\n---\n`;
      expect(parseNote(text, { file: noteFile })).toMatchObject({
        note: { kind: "note", hooks: ["session-start"] },
        problems: [],
      });
    },
  );

  test.each(["yes", "1", "[true]", "{a: 1}"])(
    "reports `agent: %s` and does not make an agent",
    (written) => {
      const text = `---\nagent: ${written}\nhooks: [session-start]\nscript: run.sh\n---\n`;
      const parsed = parseNote(text, { file: noteFile });
      expect({
        kind: parsed.note.kind,
        hooks: parsed.note.hooks,
        messages: parsed.problems.map((problem) => `${problem.severity}: ${problem.message}`),
      }).toEqual({
        kind: "note",
        hooks: ["session-start"],
        messages: ["error: `agent` must be true or false"],
      });
    },
  );

  test("reports what an agent cannot have, and a missing description", () => {
    const text = "---\nagent: true\nname: ship\nscript: run.sh\nrun-with: bash\n---\n";
    const parsed = parseNote(text, { file: noteFile });
    expect({
      kind: parsed.note.kind,
      messages: parsed.problems.map((problem) => `${problem.severity}: ${problem.message}`),
    }).toEqual({
      kind: "agent",
      messages: [
        'error: `name` is "ship", but an agent takes its filename: "deploy"',
        "error: an agent cannot have `script`",
        "warning: an agent needs a `description`, so that the main agent knows when to start it",
      ],
    });
  });

  test("warns that `run-with` has no effect in an agent without a script", () => {
    const text = "---\nagent: true\ndescription: D.\nrun-with: bash\n---\n";
    expect(parseNote(text, { file: noteFile }).problems).toEqual([
      {
        severity: "warning",
        path: "ops/deploy.md",
        message: "`run-with` has no effect without `script`",
      },
    ]);
  });

  test("reports `agent: true` in a SKILL.md, which stays a skill with its own hooks", () => {
    const text = "---\nagent: true\ndescription: D.\nhooks: [session-start]\n---\n";
    expect(parseNote(text, { file: skillFile })).toMatchObject({
      note: { kind: "skill", hooks: ["session-start"] },
      problems: [{ severity: "error", message: "a skill cannot have `agent: true`" }],
    });
  });

  test.each(["false", "", "Explore", "my-agent", "[a]", "{a: 1}"])(
    "leaves `agent: %s` in a SKILL.md to Claude Code",
    (written) => {
      const text = `---\nagent: ${written}\ncontext: fork\ndescription: D.\n---\n`;
      expect(parseNote(text, { file: skillFile })).toMatchObject({
        note: { kind: "skill" },
        problems: [],
      });
    },
  );
});

describe("parseNote, values", () => {
  function messages(text: string, file: NoteFile = noteFile): string[] {
    return parseNote(text, { file }).problems.map(
      (problem) => `${problem.severity}: ${problem.message}`,
    );
  }

  test("marks a plain note with `values: true`", () => {
    const parsed = parseNote("---\nvalues: true\n---\n## workhorse\nhaiku\n", { file: noteFile });
    expect({
      kind: parsed.note.kind,
      values: parsed.note.kind === "note" && parsed.note.values,
      problems: parsed.problems,
    }).toEqual({
      kind: "note",
      values: true,
      problems: [],
    });
  });

  test.each(["false", "", "null"])("leaves a note unmarked at `values: %s`", (written) => {
    const parsed = parseNote(`---\nvalues: ${written}\n---\n`, { file: noteFile });
    expect({ values: "values" in parsed.note, problems: parsed.problems }).toEqual({
      values: false,
      problems: [],
    });
  });

  test.each(["yes", "[true]", "{a: 1}"])(
    "reports `values: %s` and leaves the note unmarked",
    (written) => {
      const text = `---\nvalues: ${written}\n---\n`;
      expect({
        values: "values" in parseNote(text, { file: noteFile }).note,
        messages: messages(text),
      }).toEqual({
        values: false,
        messages: ["error: `values` must be true or false"],
      });
    },
  );

  test("reports `values: true` in an agent, a script and a skill, and keeps their kind", () => {
    expect([
      messages("---\nagent: true\ndescription: D.\nvalues: true\n---\n"),
      messages("---\nscript: run.sh\nvalues: true\n---\n"),
      messages("---\ndescription: D.\nvalues: true\n---\n", skillFile),
    ]).toEqual([
      ["error: `values: true` works only in a plain note, so zambil ignores it in this agent"],
      ["error: `values: true` works only in a plain note, so zambil ignores it in this script"],
      ["error: `values: true` works only in a plain note, so zambil ignores it in this skill"],
    ]);
  });
});
