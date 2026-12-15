import { describe, expect, test } from "vite-plus/test";
import { checkValues } from "./check-values.ts";
import { loadRepo } from "../repo/load-repo.ts";
import { memoryRepoFiles } from "../repo/memory-repo-files.ts";

const root = "/repo";
const now = new Date(2026, 11, 15);

interface WithFrontmatterOptions {
  body: string;
}

interface CheckNoteOptions {
  path: string;
}

function withFrontmatter(properties: string, options: WithFrontmatterOptions): string {
  return `---\n${properties}---\n${options.body}`;
}

function bodyOf(text: string): string {
  return text.replace(/^---\n[\s\S]*?\n---\n/, "");
}

function checkNote(files: Record<string, string>, options: CheckNoteOptions) {
  const { path } = options;
  const loaded = loadRepo(root, { files: memoryRepoFiles(root, files) });
  if (!loaded.ok) throw new Error("the memory repo did not load");
  const note = loaded.value.notes.find((candidate) => candidate.path === path);
  if (note === undefined) throw new Error(`the note ${path} was not loaded`);
  const content = bodyOf(files[path] ?? "");
  return checkValues(note, { content, repo: loaded.value, now, cache: new Map() });
}

const models = withFrontmatter("description: Models.\nvalues: true\n", {
  body: "# Models\n\n## workhorse\nhaiku\n\n## top-tier\nopus\nor fable\n",
});

const notFoundInModels =
  /^\[\[models#nope\]\] points to no value: \[\[models\]\] has no heading "nope"$/;

describe("checkValues: keys of a values note", () => {
  test("a key whose body is two lines is an error on the values note, with its title in quotes", () => {
    const problems = checkNote({ "models.md": models }, { path: "models.md" });
    expect(problems).toEqual([
      {
        severity: "error",
        path: "models.md",
        message: 'heading "top-tier" has 2 lines; a value is one line of text',
      },
    ]);
  });

  test("a key with no body is an error that says it has no value", () => {
    const files = {
      "models.md": withFrontmatter("description: Models.\nvalues: true\n", {
        body: "## workhorse\nhaiku\n\n## empty\n\n## top-tier\nopus\n",
      }),
    };
    expect(checkNote(files, { path: "models.md" })).toEqual([
      {
        severity: "error",
        path: "models.md",
        message: 'heading "empty" has no value; a value is one line of text',
      },
    ]);
  });

  test("a key whose body holds fenced code is an error that says it holds code", () => {
    const files = {
      "models.md": withFrontmatter("description: Models.\nvalues: true\n", {
        body: "## snippet\n```\nconst a = 1;\nconst b = 2;\n```\n",
      }),
    };
    expect(checkNote(files, { path: "models.md" })).toEqual([
      {
        severity: "error",
        path: "models.md",
        message: 'heading "snippet" holds code; a value is one line of text',
      },
    ]);
  });

  test("values-note errors come in the line order of their headings", () => {
    const files = {
      "models.md": withFrontmatter("description: Models.\nvalues: true\n", {
        body: "## first\nx\ny\n\n## second\n\n## third\nok\n",
      }),
    };
    expect(checkNote(files, { path: "models.md" })).toEqual([
      {
        severity: "error",
        path: "models.md",
        message: 'heading "first" has 2 lines; a value is one line of text',
      },
      {
        severity: "error",
        path: "models.md",
        message: 'heading "second" has no value; a value is one line of text',
      },
    ]);
  });

  test("a heading that holds sub-headings is a group, and text before the first heading adds nothing", () => {
    const files = {
      "groups.md": withFrontmatter("description: Groups.\nvalues: true\n", {
        body: "Intro line.\nSecond intro line.\n\n## group\n### child\nval\n",
      }),
    };
    expect(checkNote(files, { path: "groups.md" })).toEqual([]);
  });

  test("a heading that repeats an earlier heading's name cannot be reached, and its body is not judged", () => {
    const files = {
      "models.md": withFrontmatter("description: Models.\nvalues: true\n", {
        body: "## key\na\n## key\nb\nc\n",
      }),
    };
    expect(checkNote(files, { path: "models.md" })).toEqual([
      {
        severity: "error",
        path: "models.md",
        message: 'heading "key" cannot be reached; a link to it finds an earlier heading',
      },
    ]);
  });

  test("a nested heading whose full path an earlier heading already takes cannot be reached", () => {
    const files = {
      "models.md": withFrontmatter("description: Models.\nvalues: true\n", {
        body: "## top\n### x\nfirst\n## top\n### x\nsecond\n",
      }),
    };
    expect(checkNote(files, { path: "models.md" })).toEqual([
      {
        severity: "error",
        path: "models.md",
        message: 'heading "x" cannot be reached; a link to it finds an earlier heading',
      },
    ]);
  });

  test("a values note whose keys are all valid, with a link to one of them, has no problems", () => {
    const files = {
      "models.md": withFrontmatter("description: Models.\nvalues: true\n", {
        body: "Use [[models#workhorse]].\n\n## workhorse\nhaiku\n",
      }),
    };
    expect(checkNote(files, { path: "models.md" })).toEqual([]);
  });

  test("a plain note with two-line headings has no values problems", () => {
    const files = {
      "plain.md": withFrontmatter("description: Plain.\n", {
        body: "# Plain\n\n## top-tier\nopus\nor fable\n",
      }),
    };
    expect(checkNote(files, { path: "plain.md" })).toEqual([]);
  });
});

describe("checkValues: links to values", () => {
  test("a link to a key that the values note lacks is a warning on the linking note, with the reason", () => {
    const files = {
      "models.md": models,
      "team.md": withFrontmatter("description: Team.\n", {
        body: "Spawn a [[models#workhorse]] team; [[models#top-tier]] judges; ask [[models#nope]].\n",
      }),
    };
    expect(checkNote(files, { path: "team.md" })).toEqual([
      {
        severity: "warning",
        path: "team.md",
        message: '[[models#nope]] points to no value: [[models]] has no heading "nope"',
      },
    ]);
  });

  test("a link to a key whose value is invalid is not a warning on the linking note", () => {
    const files = {
      "models.md": models,
      "team.md": withFrontmatter("description: Team.\n", { body: "[[models#top-tier]] judges.\n" }),
    };
    expect(checkNote(files, { path: "team.md" })).toEqual([]);
  });

  test("a link to a key of a note that does not exist is not reported", () => {
    const files = {
      "team.md": withFrontmatter("description: Team.\n", { body: "[[nowhere#key]].\n" }),
    };
    expect(checkNote(files, { path: "team.md" })).toEqual([]);
  });

  test("a link to a missing heading of a note that is not a values note is not reported", () => {
    const files = {
      "plain.md": withFrontmatter("description: Plain.\n", { body: "# Plain\n\n## key\nvalue\n" }),
      "team.md": withFrontmatter("description: Team.\n", { body: "[[plain#nope]].\n" }),
    };
    expect(checkNote(files, { path: "team.md" })).toEqual([]);
  });

  test("a link to a missing key of an expired values note is not reported", () => {
    const files = {
      "old.md": withFrontmatter("description: Old.\nvalues: true\nexpires: 2026-01-01\n", {
        body: "## a\nx\n",
      }),
      "team.md": withFrontmatter("description: Team.\n", { body: "[[old#nope]].\n" }),
    };
    expect(checkNote(files, { path: "team.md" })).toEqual([]);
  });

  test("a link to a key of a note name that two notes share is not reported", () => {
    const files = {
      "a/models.md": models,
      "b/models.md": models,
      "team.md": withFrontmatter("description: Team.\n", { body: "[[models#nope]].\n" }),
    };
    expect(checkNote(files, { path: "team.md" })).toEqual([]);
  });

  test("a link to a whole note or to a block is not reported", () => {
    const files = {
      "models.md": models,
      "team.md": withFrontmatter("description: Team.\n", {
        body: "[[models]] and [[models#^tier]].\n",
      }),
    };
    expect(checkNote(files, { path: "team.md" })).toEqual([]);
  });

  test("an embed of a missing key is not reported", () => {
    const files = {
      "models.md": models,
      "team.md": withFrontmatter("description: Team.\n", { body: "![[models#nope]]\n" }),
    };
    expect(checkNote(files, { path: "team.md" })).toEqual([]);
  });

  test("a link inside a fenced code block is not reported", () => {
    const files = {
      "models.md": models,
      "team.md": withFrontmatter("description: Team.\n", { body: "```\n[[models#nope]]\n```\n" }),
    };
    expect(checkNote(files, { path: "team.md" })).toEqual([]);
  });

  test("a link inside a heading line is reported", () => {
    const files = {
      "models.md": models,
      "team.md": withFrontmatter("description: Team.\n", {
        body: "## See [[models#nope]]\n\nText.\n",
      }),
    };
    expect(checkNote(files, { path: "team.md" })).toEqual([
      {
        severity: "warning",
        path: "team.md",
        message: '[[models#nope]] points to no value: [[models]] has no heading "nope"',
      },
    ]);
  });

  test("a link on a line that ends in a block id is reported", () => {
    const files = {
      "models.md": models,
      "team.md": withFrontmatter("description: Team.\n", {
        body: "Spawn [[models#nope]] ^team-line\n",
      }),
    };
    expect(checkNote(files, { path: "team.md" })).toEqual([
      {
        severity: "warning",
        path: "team.md",
        message: '[[models#nope]] points to no value: [[models]] has no heading "nope"',
      },
    ]);
  });

  test("a Markdown link to a missing key is reported", () => {
    const files = {
      "models.md": models,
      "team.md": withFrontmatter("description: Team.\n", {
        body: "Read [the list](models.md#nope).\n",
      }),
    };
    expect(checkNote(files, { path: "team.md" })).toEqual([
      {
        severity: "warning",
        path: "team.md",
        message: expect.stringMatching(notFoundInModels),
      },
    ]);
  });

  test("a missing target linked more than once is reported once, at its first occurrence", () => {
    const files = {
      "models.md": models,
      "team.md": withFrontmatter("description: Team.\n", {
        body: "See [[models#nope]].\nAlso [[models#nope]] and [[models#nope]].\n",
      }),
    };
    expect(checkNote(files, { path: "team.md" })).toEqual([
      {
        severity: "warning",
        path: "team.md",
        message: '[[models#nope]] points to no value: [[models]] has no heading "nope"',
      },
    ]);
  });

  test("link warnings come in the order of each target's first occurrence in the note", () => {
    const files = {
      "models.md": models,
      "team.md": withFrontmatter("description: Team.\n", {
        body: "Line [[models#zeta]].\nNext [[models#alpha]] and [[models#zeta]].\n",
      }),
    };
    expect(checkNote(files, { path: "team.md" })).toEqual([
      {
        severity: "warning",
        path: "team.md",
        message: '[[models#zeta]] points to no value: [[models]] has no heading "zeta"',
      },
      {
        severity: "warning",
        path: "team.md",
        message: '[[models#alpha]] points to no value: [[models]] has no heading "alpha"',
      },
    ]);
  });

  test("a missing nested key reports the whole heading path in its reason", () => {
    const files = {
      "models.md": models,
      "team.md": withFrontmatter("description: Team.\n", { body: "[[models#group#child]].\n" }),
    };
    expect(checkNote(files, { path: "team.md" })).toEqual([
      {
        severity: "warning",
        path: "team.md",
        message:
          '[[models#group#child]] points to no value: [[models]] has no heading "group#child"',
      },
    ]);
  });

  test("an empty-name link in a values note is checked against that note, after its values-note errors", () => {
    const files = {
      "models.md": withFrontmatter("description: Models.\nvalues: true\n", {
        body: "See [[#nope]] first.\n\n# Models\n\n## workhorse\nhaiku\n\n## top-tier\nopus\nor fable\n",
      }),
    };
    expect(checkNote(files, { path: "models.md" })).toEqual([
      {
        severity: "error",
        path: "models.md",
        message: 'heading "top-tier" has 2 lines; a value is one line of text',
      },
      {
        severity: "warning",
        path: "models.md",
        message: expect.stringMatching(notFoundInModels),
      },
    ]);
  });

  test("each problem carries the path of the note it is in", () => {
    const files = {
      "models.md": models,
      "notes/team.md": withFrontmatter("description: Team.\n", { body: "[[models#nope]].\n" }),
    };
    expect(checkNote(files, { path: "notes/team.md" })).toEqual([
      {
        severity: "warning",
        path: "notes/team.md",
        message: '[[models#nope]] points to no value: [[models]] has no heading "nope"',
      },
    ]);
  });

  test("a link with display text, a Markdown link and an empty-name link all name the target after inNote", () => {
    const valuesBody = "See [[#nope]].\n\n## workhorse\nhaiku\n";
    const files = {
      "models.md": withFrontmatter("description: Models.\nvalues: true\n", { body: valuesBody }),
      "team.md": withFrontmatter("description: Team.\n", {
        body: "[[models#nope|shown]] and [x](models.md#nope).\n",
      }),
    };
    const warning = {
      severity: "warning",
      message: '[[models#nope]] points to no value: [[models]] has no heading "nope"',
    };
    expect([
      checkNote(files, { path: "team.md" }),
      checkNote(files, { path: "models.md" }),
    ]).toEqual([[{ ...warning, path: "team.md" }], [{ ...warning, path: "models.md" }]]);
  });

  test("a link in an inline code span is no link", () => {
    const files = {
      "models.md": models,
      "team.md": withFrontmatter("description: Team.\n", { body: "Write `[[models#nope]]`.\n" }),
    };
    expect(checkNote(files, { path: "team.md" })).toEqual([]);
  });
});
