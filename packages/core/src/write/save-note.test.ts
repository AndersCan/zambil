import { describe, expect, test } from "vite-plus/test";
import { memoryRepoFiles } from "../repo/memory-repo-files.ts";
import type { RepoFiles } from "../repo/repo-file-access.ts";
import { loadRepo } from "../repo/load-repo.ts";
import { saveNote } from "./save-note.ts";
import type { SaveRequest } from "./save-note.ts";

const now = new Date(2026, 10, 27);

const root = "/repo";

const deploy = [
  "---",
  "description: How to deploy the web app.",
  "# kept as it is",
  "aliases:",
  "- ship",
  "hooks: [session-start]",
  "owner: ada",
  "expires: 2026-12-01",
  'when-expired: "[[check-deploy]]"',
  "---",
  "",
  "Run `make deploy`.",
  "",
].join("\n");

const files = {
  "ops/deploy.md": deploy,
  "ops/check-deploy.md":
    "---\ndescription: How to check the deploy note.\n---\n\nRead the Makefile.\n",
  "skills/release/SKILL.md": "---\ndescription: Release a package.\n---\n\nSteps.\n",
};

interface SaveOptions {
  repoFiles?: RepoFiles;
}

function save(request: SaveRequest, options: SaveOptions = {}) {
  const repoFiles = options.repoFiles ?? memoryRepoFiles(root, files);
  const repo = loadRepo(root, { files: repoFiles });
  if (!repo.ok) throw new Error(repo.error.message);
  const result = saveNote(request, { repo: repo.value, now });
  const summary = result.ok
    ? { saved: result.value.note.path, mode: result.value.mode, warnings: result.value.warnings }
    : { refused: result.error };
  return { repoFiles, summary };
}

interface ReadOptions {
  path: string;
}

function read(repoFiles: RepoFiles, options: ReadOptions): string {
  const text = repoFiles.io.readText(`${root}/${options.path}`);
  if (!text.ok) throw new Error(String(text.error));
  return text.value;
}

describe("saveNote", () => {
  test("creates a note in a new folder with the expiry that the writer chose", () => {
    const text =
      "---\ndescription: The test commands.\ntags: [testing]\n---\n\n\nRun `pnpm test`.\n\n";
    const request: SaveRequest = {
      mode: "create",
      name: "testing",
      folder: "coding/node",
      text,
      expiry: { kind: "expires", text: "2027-01-15" },
      whenExpired: "[[check-deploy]]",
    };
    const { repoFiles, summary } = save(request);
    expect({ summary, text: read(repoFiles, { path: "coding/node/testing.md" }) }).toEqual({
      summary: { saved: "coding/node/testing.md", mode: "create", warnings: [] },
      text: [
        "---",
        "description: The test commands.",
        "tags: [testing]",
        "expires: 2027-01-15",
        'when-expired: "[[check-deploy]]"',
        "---",
        "",
        "Run `pnpm test`.",
        "",
      ].join("\n"),
    });
  });

  test("creates a note without frontmatter when it has no properties and no expiry", () => {
    const request: SaveRequest = {
      mode: "create",
      name: "tabs",
      text: "I indent with two spaces.",
      expiry: { kind: "none" },
    };
    const { repoFiles, summary } = save(request);
    expect({ summary, text: read(repoFiles, { path: "tabs.md" }) }).toEqual({
      summary: { saved: "tabs.md", mode: "create", warnings: [] },
      text: "I indent with two spaces.\n",
    });
  });

  test("rewrites the content and the named properties, and keeps every other line", () => {
    const request: SaveRequest = {
      mode: "rewrite",
      name: "Deploy",
      text: "---\ndescription: >-\n  How to deploy\n  the web app.\n---\nRun `pnpm deploy`.\n",
      expiry: { kind: "expires", text: "2027-02-01T09:30" },
    };
    const { repoFiles, summary } = save(request);
    expect({ summary, text: read(repoFiles, { path: "ops/deploy.md" }) }).toEqual({
      summary: { saved: "ops/deploy.md", mode: "rewrite", warnings: [] },
      text: [
        "---",
        "description: >-",
        "  How to deploy",
        "  the web app.",
        "# kept as it is",
        "aliases:",
        "- ship",
        "hooks: [session-start]",
        "owner: ada",
        "expires: 2027-02-01T09:30",
        'when-expired: "[[check-deploy]]"',
        "---",
        "",
        "Run `pnpm deploy`.",
        "",
      ].join("\n"),
    });
  });

  test("keeps the content of a rewrite without text, and removes expires and when-expired for none", () => {
    const request: SaveRequest = {
      mode: "rewrite",
      name: "deploy",
      text: "",
      expiry: { kind: "none" },
    };
    const { repoFiles, summary } = save(request);
    const expected = deploy.replace('expires: 2026-12-01\nwhen-expired: "[[check-deploy]]"\n', "");
    expect({ summary, text: read(repoFiles, { path: "ops/deploy.md" }) }).toEqual({
      summary: { saved: "ops/deploy.md", mode: "rewrite", warnings: [] },
      text: expected,
    });
  });

  test("sets properties that Obsidian writes as block lists, in a create and a rewrite", () => {
    const repoFiles = memoryRepoFiles(root, {
      "ops.md": "---\ntags:\n  - old\nowner: ada\n---\nText.\n",
    });
    const none = { kind: "none" } as const;
    const text = "---\ntags:\n  - ops\naliases:\n  - first\n---\nText.\n";
    const created = save({ mode: "create", name: "first", text, expiry: none }, { repoFiles });
    const newTags = "---\ntags:\n  - new\n---\n";
    const rewritten = save(
      { mode: "rewrite", name: "ops", text: newTags, expiry: none },
      { repoFiles },
    );
    expect({
      summaries: [created.summary, rewritten.summary],
      first: read(repoFiles, { path: "first.md" }),
      ops: read(repoFiles, { path: "ops.md" }),
    }).toEqual({
      summaries: [
        { saved: "first.md", mode: "create", warnings: [] },
        { saved: "ops.md", mode: "rewrite", warnings: [] },
      ],
      first: "---\ntags:\n  - ops\naliases:\n  - first\n---\n\nText.\n",
      ops: "---\ntags:\n  - new\nowner: ada\n---\nText.\n",
    });
  });

  test("verify keeps the CRLF line endings of a CRLF note", () => {
    const repoFiles = memoryRepoFiles(root, {
      "crlf.md": "---\r\ndescription: Old.\r\nowner: ada\r\n---\r\n\r\nBody line.\r\n",
    });
    const { summary } = save(
      { mode: "verify", name: "crlf", expires: "2027-01-01" },
      { repoFiles },
    );
    expect({
      summary,
      text: read(repoFiles, { path: "crlf.md" }),
    }).toEqual({
      summary: { saved: "crlf.md", mode: "verify", warnings: [] },
      text: "---\r\ndescription: Old.\r\nowner: ada\r\nexpires: 2027-01-01\r\n---\r\n\r\nBody line.\r\n",
    });
  });

  test("verify keeps the LF frontmatter of a note whose body is CRLF", () => {
    const repoFiles = memoryRepoFiles(root, {
      "mixed.md": "---\ndescription: Old.\nowner: ada\n---\r\n\r\nBody line.\r\n",
    });
    const { summary } = save(
      { mode: "verify", name: "mixed", expires: "2027-01-01" },
      { repoFiles },
    );
    expect({
      summary,
      text: read(repoFiles, { path: "mixed.md" }),
    }).toEqual({
      summary: { saved: "mixed.md", mode: "verify", warnings: [] },
      text: "---\ndescription: Old.\nowner: ada\nexpires: 2027-01-01\n---\r\n\r\nBody line.\r\n",
    });
  });

  test("a rewrite and a verify of a note with a mixed body change no other line", () => {
    const repoFiles = memoryRepoFiles(root, {
      "mixed.md": "---\ndescription: A.\n---\n\nline one\nline two\r\nline three\r\n",
    });
    save(
      {
        mode: "rewrite",
        name: "mixed",
        text: "line one\nline 2\nline three\n",
        expiry: { kind: "none" },
      },
      { repoFiles },
    );
    const rewritten = read(repoFiles, { path: "mixed.md" });
    save({ mode: "verify", name: "mixed", expires: "2027-01-01" }, { repoFiles });
    expect({ rewritten, verified: read(repoFiles, { path: "mixed.md" }) }).toEqual({
      rewritten: "---\ndescription: A.\n---\n\nline one\nline 2\r\nline three\r\n",
      verified:
        "---\ndescription: A.\nexpires: 2027-01-01\n---\n\nline one\nline 2\r\nline three\r\n",
    });
  });

  test("verify adds frontmatter in the CRLF ending of a note without frontmatter", () => {
    const repoFiles = memoryRepoFiles(root, {
      "plain.md": "Body line.\r\nSecond line.\r\n",
    });
    const { summary } = save(
      { mode: "verify", name: "plain", expires: "2027-01-01" },
      { repoFiles },
    );
    expect({
      summary,
      text: read(repoFiles, { path: "plain.md" }),
    }).toEqual({
      summary: { saved: "plain.md", mode: "verify", warnings: [] },
      text: "---\r\nexpires: 2027-01-01\r\n---\r\nBody line.\r\nSecond line.\r\n",
    });
  });

  test("rewrites an all-CRLF note with LF text, and writes the text in CRLF", () => {
    const repoFiles = memoryRepoFiles(root, {
      "crlf.md": "---\r\ndescription: Old.\r\n---\r\n\r\nBody line.\r\n",
    });
    const { summary } = save(
      {
        mode: "rewrite",
        name: "crlf",
        text: "New line.\nSecond line.\n",
        expiry: { kind: "none" },
      },
      { repoFiles },
    );
    expect({
      summary,
      text: read(repoFiles, { path: "crlf.md" }),
    }).toEqual({
      summary: { saved: "crlf.md", mode: "rewrite", warnings: [] },
      text: "---\r\ndescription: Old.\r\n---\r\n\r\nNew line.\r\nSecond line.\r\n",
    });
  });

  test("rewrites an LF note with CRLF text, and writes the text in LF", () => {
    const repoFiles = memoryRepoFiles(root, {
      "lf.md": "---\ndescription: Old.\n---\n\nBody line.\n",
    });
    const { summary } = save(
      {
        mode: "rewrite",
        name: "lf",
        text: "New line.\r\nSecond line.\r\n",
        expiry: { kind: "none" },
      },
      { repoFiles },
    );
    expect({
      summary,
      text: read(repoFiles, { path: "lf.md" }),
    }).toEqual({
      summary: { saved: "lf.md", mode: "rewrite", warnings: [] },
      text: "---\ndescription: Old.\n---\n\nNew line.\nSecond line.\n",
    });
  });

  test("verifies a note whose alias another note already shares", () => {
    const repoFiles = memoryRepoFiles(root, {
      "a.md": "---\naliases: [same]\n---\nA.\n",
      "b.md": "---\naliases: [same]\n---\nB.\n",
    });
    const { summary } = save({ mode: "verify", name: "a", expires: "2027-01-01" }, { repoFiles });
    expect(summary).toEqual({ saved: "a.md", mode: "verify", warnings: [] });
  });

  test("records a verified note with a new expires date and the same content", () => {
    const request: SaveRequest = { mode: "verify", name: "deploy", expires: "2027-03-01" };
    const { repoFiles, summary } = save(request);
    expect({ summary, text: read(repoFiles, { path: "ops/deploy.md" }) }).toEqual({
      summary: { saved: "ops/deploy.md", mode: "verify", warnings: [] },
      text: deploy.replace("expires: 2026-12-01", "expires: 2027-03-01"),
    });
  });

  test("refuses a verify that keeps the expires date, because it changes nothing", () => {
    const dates = ["2026-12-01", "2026-12-01T00:00", "2026-12-01T09:30"];
    const results = dates.map((expires) => save({ mode: "verify", name: "deploy", expires }));
    function refusal(expires: string) {
      const message = `ops/deploy.md already expires on ${expires}, so a verify with that date changes nothing. Give the date when its claims are likely to change next.`;
      return { refused: { reason: "invalid", message } };
    }
    expect(results.map((result) => result.summary)).toEqual([
      refusal("2026-12-01"),
      refusal("2026-12-01T00:00"),
      { saved: "ops/deploy.md", mode: "verify", warnings: [] },
    ]);
  });

  test("rewrites a skill in its SKILL.md", () => {
    const request: SaveRequest = {
      mode: "rewrite",
      name: "release",
      text: "New steps.",
      expiry: { kind: "none" },
    };
    const { repoFiles, summary } = save(request);
    expect({ summary, text: read(repoFiles, { path: "skills/release/SKILL.md" }) }).toEqual({
      summary: { saved: "skills/release/SKILL.md", mode: "rewrite", warnings: [] },
      text: "---\ndescription: Release a package.\n---\n\nNew steps.\n",
    });
  });

  test("refuses a create or a rewrite that picked the wrong mode", () => {
    const write = { text: "Text.", expiry: { kind: "none" } } as const;
    const results = [
      save({ mode: "create", name: "DEPLOY", ...write }),
      save({ mode: "create", name: "ship", ...write }),
      save({ mode: "rewrite", name: "deploy", ...write, whenExpired: "check-deploy" }),
      save({ mode: "rewrite", name: "missing", ...write }),
      save({ mode: "verify", name: "missing", expires: "2027-01-01" }),
    ];
    expect(results.map((result) => result.summary)).toEqual([
      {
        refused: {
          reason: "taken",
          message: 'The name "DEPLOY" is already used by ops/deploy.md.',
        },
      },
      {
        refused: {
          reason: "invalid",
          message:
            '"ship" is an alias of ops/deploy.md. Pick another name, or rewrite that note by its name, "deploy".',
        },
      },
      {
        refused: { reason: "invalid", message: "A note without expires has no when-expired note." },
      },
      { refused: { reason: "missing", message: 'No note has the name "missing".' } },
      { refused: { reason: "missing", message: 'No note has the name "missing".' } },
    ]);
  });

  test("refuses an expiry that is not a future date, a missing when-expired note and expiry in the text", () => {
    const write = { mode: "rewrite", name: "deploy", text: "Text." } as const;
    const results = [
      save({ ...write, expiry: { kind: "expires", text: "2026-11-27" } }),
      save({ ...write, expiry: { kind: "expires", text: "next week" } }),
      save({ ...write, expiry: { kind: "expires", text: "2027-01-01" }, whenExpired: "nowhere" }),
      save({ ...write, text: "---\nexpires: 2027-01-01\n---\nText.", expiry: { kind: "none" } }),
      save({ mode: "verify", name: "deploy", expires: "2026-01-01" }),
    ];
    const messages = results.map((result) => result.summary);
    expect(messages).toEqual([
      {
        refused: {
          reason: "invalid",
          message: "The expires date 2026-11-27 is not in the future.",
        },
      },
      {
        refused: {
          reason: "invalid",
          message: '`expires`: "next week" is not a date. Write 2026-11-28 or 2026-11-28T09:30.',
        },
      },
      {
        refused: {
          reason: "invalid",
          message: 'No note has the name "nowhere" for when-expired. Save that note first.',
        },
      },
      {
        refused: {
          reason: "invalid",
          message: "Set expires with its option, not in the frontmatter of the text.",
        },
      },
      {
        refused: {
          reason: "invalid",
          message: "The expires date 2026-01-01 is not in the future.",
        },
      },
    ]);
  });

  test("refuses names that are not unique, not linkable or not notes, and an empty note", () => {
    const none = { kind: "none" } as const;
    const results = [
      save({ mode: "rewrite", name: "ship", text: "Text.", expiry: none }),
      save({
        mode: "rewrite",
        name: "check-deploy",
        text: "---\naliases: [Ship]\n---\n",
        expiry: none,
      }),
      save({ mode: "create", name: "a#b", text: "Text.", expiry: none }),
      save({ mode: "create", name: "skill", text: "Text.", expiry: none }),
      save({ mode: "create", name: "open", text: "---\ndescription: Open.\nText.", expiry: none }),
      save({
        mode: "create",
        name: "empty",
        text: "---\ndescription: Empty.\n---\n\n",
        expiry: none,
      }),
    ];
    expect(results.map((result) => result.summary)).toEqual([
      {
        refused: {
          reason: "invalid",
          message: '"ship" is an alias of ops/deploy.md. Use its name, "deploy".',
        },
      },
      {
        refused: {
          reason: "invalid",
          message:
            'The alias "Ship" in the text is already used by ops/deploy.md. Pick another alias.',
        },
      },
      {
        refused: {
          reason: "invalid",
          message:
            'The name "a#b" has a character that a filename or an Obsidian link cannot have: \\ / : * " < > ? # ^ [ ] | or a control character.',
        },
      },
      {
        refused: {
          reason: "invalid",
          message: "A SKILL.md file makes a skill folder. zambil does not create skills.",
        },
      },
      {
        refused: {
          reason: "invalid",
          message: "The frontmatter of the new text has no closing --- line.",
        },
      },
      { refused: { reason: "invalid", message: "The note has no text." } },
    ]);
  });

  test("leaves a note with broken frontmatter as it is", () => {
    const broken = "---\ndescription: [unclosed\n---\nText.\n";
    const repoFiles = memoryRepoFiles(root, { "broken.md": broken });
    const { summary } = save(
      { mode: "verify", name: "broken", expires: "2027-01-01" },
      { repoFiles },
    );
    expect({ summary, text: read(repoFiles, { path: "broken.md" }) }).toEqual({
      summary: {
        refused: {
          reason: "invalid",
          message:
            "The frontmatter of broken.md does not parse, so zambil cannot keep its properties. Fix it by hand first.",
        },
      },
      text: broken,
    });
  });
});

describe("saveNote and the errors that zambil check reports across notes", () => {
  test("refuses a missing script file and an alias that the when-expired note of another note uses", () => {
    const repoFiles = memoryRepoFiles(root, {
      "a.md": '---\nexpires: 2026-12-01\nwhen-expired: "[[old-b]]"\n---\nA.\n',
      "b.md": "---\naliases: [old-b]\n---\nB.\n",
    });
    const none = { kind: "none" } as const;
    const script = "---\nscript: missing.sh\n---\nRun it.\n";
    const results = [
      save({ mode: "create", name: "runner", text: script, expiry: none }, { repoFiles }),
      save(
        { mode: "rewrite", name: "b", text: "---\naliases: [new-b]\n---\n", expiry: none },
        { repoFiles },
      ),
    ];
    expect(results.map((result) => result.summary)).toEqual([
      {
        refused: {
          reason: "invalid",
          message:
            "The repo would get an error: runner.md: `script` points to missing.sh, but no file is there.",
        },
      },
      {
        refused: {
          reason: "invalid",
          message:
            'The repo would get an error: a.md: `when-expired` names "old-b", but no note has that name.',
        },
      },
    ]);
  });

  test("creates a note whose when-expired note is the note itself", () => {
    const repoFiles = memoryRepoFiles(root, {});
    const request: SaveRequest = {
      mode: "create",
      name: "today",
      text: "Today is 2026-11-27.",
      expiry: { kind: "expires", text: "2026-11-28" },
      whenExpired: "today",
    };
    const { summary } = save(request, { repoFiles });
    expect(summary).toEqual({ saved: "today.md", mode: "create", warnings: [] });
  });
});

describe("saveNote with frontmatter that it cannot edit line by line", () => {
  test("refuses and leaves the note as it is", () => {
    const flow = "---\n{description: Deploy., expires: 2026-12-01}\n---\nText.\n";
    const repoFiles = memoryRepoFiles(root, { "flow.md": flow });
    const { summary } = save(
      { mode: "verify", name: "flow", expires: "2027-01-01" },
      { repoFiles },
    );
    expect({ summary, text: read(repoFiles, { path: "flow.md" }) }).toEqual({
      summary: {
        refused: {
          reason: "invalid",
          message:
            "zambil cannot change the frontmatter of flow.md line by line without changing other properties. Edit it by hand.",
        },
      },
      text: flow,
    });
  });

  test("keeps an agent an agent in a rewrite, with its Claude Code properties", () => {
    const repoFiles = memoryRepoFiles(root, {
      "reviewer.md": "---\nagent: true\ndescription: D.\nhooks:\n  Stop: []\n---\n\nOld.\n",
    });
    const request: SaveRequest = {
      mode: "rewrite",
      name: "reviewer",
      text: "New.\n",
      expiry: { kind: "none" },
    };
    const { summary } = save(request, { repoFiles });
    expect([summary, read(repoFiles, { path: "reviewer.md" })]).toEqual([
      { saved: "reviewer.md", mode: "rewrite", warnings: [] },
      "---\nagent: true\ndescription: D.\nhooks:\n  Stop: []\n---\n\nNew.\n",
    ]);
  });
});

describe("saveNote in replace mode", () => {
  test("writes the whole text as given and drops a property that the text does not keep", () => {
    const text = [
      "---",
      "description: How to deploy the web app.",
      "owner: grace",
      "---",
      "",
      "",
      "Run `make deploy` twice.",
    ].join("\n");
    const { repoFiles, summary } = save({ mode: "replace", name: "deploy", text });
    expect({ summary, text: read(repoFiles, { path: "ops/deploy.md" }) }).toEqual({
      summary: { saved: "ops/deploy.md", mode: "replace", warnings: [] },
      text,
    });
  });

  test("keeps a future expires date and a when-expired link that the text states", () => {
    const text =
      '---\ndescription: How to deploy.\nexpires: 2027-01-15\nwhen-expired: "[[check-deploy]]"\n---\n\nRun `make deploy`.\n';
    const { repoFiles, summary } = save({ mode: "replace", name: "deploy", text });
    expect({ summary, text: read(repoFiles, { path: "ops/deploy.md" }) }).toEqual({
      summary: { saved: "ops/deploy.md", mode: "replace", warnings: [] },
      text,
    });
  });

  const refusals: [string, string, string][] = [
    [
      "frontmatter without a closing line",
      "---\ndescription: Open.\nText.",
      "The frontmatter of the new text has no closing --- line.",
    ],
    [
      "frontmatter that is not YAML",
      "---\ndescription: [unclosed\n---\nText.",
      "The frontmatter of the new text is wrong: the frontmatter is not valid YAML: deficient indentation (2:1).",
    ],
    [
      "expires that is not a date",
      "---\nexpires: next week\n---\nText.",
      '`expires`: "next week" is not a date. Write 2026-11-28 or 2026-11-28T09:30.',
    ],
    [
      "expires that has passed",
      "---\nexpires: 2026-11-01\n---\nText.",
      "The expires date 2026-11-01 is not in the future.",
    ],
    [
      "when-expired without expires",
      '---\nwhen-expired: "[[check-deploy]]"\n---\nText.',
      "A note without expires has no when-expired note.",
    ],
    [
      "when-expired that names no note",
      '---\nexpires: 2027-01-01\nwhen-expired: "[[nowhere]]"\n---\nText.',
      'No note has the name "nowhere" for when-expired. Save that note first.',
    ],
    ["text that is empty", "---\ndescription: Empty.\n---\n\n", "The note has no text."],
    [
      "alias that another note uses",
      "---\naliases:\n- release\n---\nText.",
      'The alias "release" in the text is already used by skills/release/SKILL.md. Pick another alias.',
    ],
  ];

  test.each(refusals)(
    "refuses a replace with %s and leaves the note as it is",
    (_rule, text, message) => {
      const { repoFiles, summary } = save({ mode: "replace", name: "deploy", text });
      expect({ summary, text: read(repoFiles, { path: "ops/deploy.md" }) }).toEqual({
        summary: { refused: { reason: "invalid", message } },
        text: deploy,
      });
    },
  );

  test("refuses a replace of a name that no note has", () => {
    const { repoFiles, summary } = save({ mode: "replace", name: "missing", text: "Text." });
    expect({ summary, text: read(repoFiles, { path: "ops/deploy.md" }) }).toEqual({
      summary: { refused: { reason: "missing", message: 'No note has the name "missing".' } },
      text: deploy,
    });
  });

  test("names the expires key in front of a date that is not a date", () => {
    const { summary } = save({
      mode: "rewrite",
      name: "deploy",
      text: "Text.",
      expiry: { kind: "expires", text: "next week" },
    });
    expect(summary).toEqual({
      refused: {
        reason: "invalid",
        message: '`expires`: "next week" is not a date. Write 2026-11-28 or 2026-11-28T09:30.',
      },
    });
  });

  test("keeps an expires date that has passed when the note already has it", () => {
    const old = "---\ndescription: Old.\nexpires: 2026-11-01\n---\n\nText.\n";
    const repoFiles = memoryRepoFiles(root, { "old.md": old });
    const text = "---\ndescription: Old and kept.\nexpires: 2026-11-01\n---\n\nText.\n";
    const { summary } = save({ mode: "replace", name: "old", text }, { repoFiles });
    expect({ summary, text: read(repoFiles, { path: "old.md" }) }).toEqual({
      summary: { saved: "old.md", mode: "replace", warnings: [] },
      text,
    });
  });

  test("refuses a replace whose new expires date is the current moment, and writes a content line of dashes", () => {
    const repoFiles = memoryRepoFiles(root, { "old.md": "---\ndescription: Old.\n---\n\nText.\n" });
    const dashes = "---\ndescription: Dashes.\n---\n---\nText.\n";
    const atNow = save(
      { mode: "replace", name: "old", text: "---\nexpires: 2026-11-27\n---\nText." },
      { repoFiles },
    );
    const kept = save({ mode: "replace", name: "old", text: dashes }, { repoFiles });
    expect({
      atNow: atNow.summary,
      kept: kept.summary,
      text: read(repoFiles, { path: "old.md" }),
    }).toEqual({
      atNow: {
        refused: {
          reason: "invalid",
          message: "The expires date 2026-11-27 is not in the future.",
        },
      },
      kept: { saved: "old.md", mode: "replace", warnings: [] },
      text: dashes,
    });
  });

  test("refuses an expires date that has passed when it moves to another past date", () => {
    const repoFiles = memoryRepoFiles(root, {
      "old.md": "---\ndescription: Old.\nexpires: 2026-11-01\n---\n\nText.\n",
    });
    const text = "---\ndescription: Old and moved.\nexpires: 2026-10-01\n---\n\nText.\n";
    const { summary } = save({ mode: "replace", name: "old", text }, { repoFiles });
    expect({ summary, text: read(repoFiles, { path: "old.md" }) }).toEqual({
      summary: {
        refused: {
          reason: "invalid",
          message: "The expires date 2026-10-01 is not in the future.",
        },
      },
      text: "---\ndescription: Old.\nexpires: 2026-11-01\n---\n\nText.\n",
    });
  });

  test("keeps a passed expires date only when when-expired stays as it is on disk", () => {
    const old =
      '---\ndescription: Old.\nexpires: 2026-11-01\nwhen-expired: "[[check]]"\n---\n\nText.\n';
    const repoFiles = memoryRepoFiles(root, {
      "old.md": old,
      "check.md": "---\ndescription: Check.\n---\n\nRead.\n",
      "other.md": "---\ndescription: Other.\n---\n\nRead.\n",
    });
    const head = "---\ndescription: Old and kept.\nexpires: 2026-11-01\n";
    const moved = save(
      { mode: "replace", name: "old", text: `${head}when-expired: "[[other]]"\n---\n\nText.\n` },
      { repoFiles },
    );
    const dropped = save(
      { mode: "replace", name: "old", text: `${head}---\n\nText.\n` },
      { repoFiles },
    );
    const kept = save(
      { mode: "replace", name: "old", text: `${head}when-expired: "[[check]]"\n---\n\nText.\n` },
      { repoFiles },
    );
    expect({
      moved: moved.summary,
      dropped: dropped.summary,
      kept: kept.summary,
    }).toEqual({
      moved: {
        refused: {
          reason: "invalid",
          message: "The expires date 2026-11-01 is not in the future.",
        },
      },
      dropped: {
        refused: {
          reason: "invalid",
          message: "The expires date 2026-11-01 is not in the future.",
        },
      },
      kept: { saved: "old.md", mode: "replace", warnings: [] },
    });
  });

  test("names the field that has the wrong shape when a property is a list or a number", () => {
    const lists = '---\nwhen-expired: ["[[a]]", "[[b]]"]\n---\nText.';
    const number = "---\nexpires: 5\n---\nText.";
    const results = [
      save({ mode: "replace", name: "deploy", text: lists }),
      save({ mode: "replace", name: "deploy", text: number }),
    ];
    expect(results.map(({ summary }) => summary)).toEqual([
      {
        refused: {
          reason: "invalid",
          message: "when-expired must name one note, as in [[name]].",
        },
      },
      {
        refused: {
          reason: "invalid",
          message: "expires must be a date, as in 2027-01-31.",
        },
      },
    ]);
  });
});
