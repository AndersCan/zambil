import { describe, expect, test } from "vite-plus/test";
import { type FindSimilar, simulateSession } from "./simulate-session.ts";
import type { ConfigurationRepo } from "@zambil/core/configuration-repo";
import { loadRepo } from "@zambil/core/load-repo";
import type { PlaygroundStep } from "@zambil/host/host-types";
import { memoryRepoFiles } from "@zambil/core/memory-repo-files";
import type { UserEnvironment } from "@zambil/core/locate-repo";

const now = new Date(2026, 10, 27, 9, 0);
const environment: UserEnvironment = { home: "/home/ada", workingFolder: "/" };

const notes = {
  "greet.md": "---\ndescription: Greets the user.\nhooks: session-start\n---\nSay hello.\n",
  "topic.md": "---\ndescription: A topic about rebasing.\n---\nRebase notes.\n",
};

function repoOf(files: Record<string, string>): ConfigurationRepo {
  const repo = loadRepo("/repo", { files: memoryRepoFiles("/repo", files) });
  if (!repo.ok) throw new Error("the test repo did not load");
  return repo.value;
}

function loadTestRepo(): ConfigurationRepo {
  return repoOf(notes);
}

const noSimilar: FindSimilar = () => Promise.resolve({ matches: [], problem: undefined });

describe("simulateSession", () => {
  test("no steps give no turns", async () => {
    const repo = loadTestRepo();
    const turns = await simulateSession(repo, {
      environment,
      steps: [],
      now,
      place: undefined,
      findSimilar: noSimilar,
    });
    expect(turns).toEqual([]);
  });

  test("one turn per step, in order", async () => {
    const repo = loadTestRepo();
    const steps: PlaygroundStep[] = [
      { kind: "session-start" },
      { kind: "subagent-start" },
      { kind: "compact" },
    ];
    const turns = await simulateSession(repo, {
      environment,
      steps,
      now,
      place: undefined,
      findSimilar: noSimilar,
    });
    expect(turns.map((turn) => turn.step)).toEqual(steps);
  });

  test("a note offered by a prompt is named as an offer", async () => {
    const repo = loadTestRepo();
    const topic = repo.notes.find((note) => note.name === "topic");
    if (topic === undefined) throw new Error("topic is missing");
    const findSimilar: FindSimilar = () =>
      Promise.resolve({
        matches: [
          {
            note: topic,
            score: 0.9,
            matched: { kind: "description" as const, text: "a description" },
          },
        ],
        problem: undefined,
      });
    const turns = await simulateSession(repo, {
      environment,
      steps: [{ kind: "prompt", prompt: "rebase" }],
      now,
      place: undefined,
      findSimilar,
    });
    expect(turns[0]).toEqual({
      step: { kind: "prompt", prompt: "rebase" },
      context: turns[0]?.context,
      notes: [{ name: "topic", form: "offer" }],
      matches: [{ name: "topic", score: 0.9 }],
      problem: undefined,
    });
  });

  test("a section recall names its note, not the section", async () => {
    const repo = loadTestRepo();
    const turns = await simulateSession(repo, {
      environment,
      steps: [{ kind: "prompt", prompt: "read z:[[topic#part]] now" }],
      now,
      place: undefined,
      findSimilar: noSimilar,
    });
    expect(turns[0]?.notes).toEqual([{ name: "topic", form: "content" }]);
  });

  test("an empty session-start after compact is the same as a fresh one", async () => {
    const repo = loadTestRepo();
    const fresh = await simulateSession(repo, {
      environment,
      steps: [{ kind: "session-start" }],
      now,
      place: undefined,
      findSimilar: noSimilar,
    });
    const afterCompact = await simulateSession(repo, {
      environment,
      steps: [{ kind: "prompt", prompt: "x" }, { kind: "compact" }],
      now,
      place: undefined,
      findSimilar: noSimilar,
    });
    expect(afterCompact[1]?.notes).toEqual(fresh[0]?.notes);
  });

  test("a scoped session-start note is added only where the place is under its path", async () => {
    const repo = repoOf({
      "scoped.md":
        '---\ndescription: Scoped to the webshop.\nhooks: [session-start]\npaths: ["~/git/webshop"]\n---\nScoped text.\n',
    });
    const home = "/home/zambil-test";
    const inside = { folder: `${home}/git/webshop/app`, projects: [], home };
    async function notesAt(place: typeof inside | undefined) {
      const turns = await simulateSession(repo, {
        environment,
        steps: [{ kind: "session-start" }],
        now,
        place,
        findSimilar: noSimilar,
      });
      return turns[0]?.notes;
    }
    expect(await notesAt(inside)).toEqual([{ name: "scoped", form: "content" }]);
    expect(await notesAt(undefined)).toEqual([]);
  });

  test("a failed similar search gives the problem and no matches", async () => {
    const repo = loadTestRepo();
    const findSimilar: FindSimilar = () =>
      Promise.resolve({ matches: [], problem: "no index yet" });
    const turns = await simulateSession(repo, {
      environment,
      steps: [{ kind: "prompt", prompt: "x" }],
      now,
      place: undefined,
      findSimilar,
    });
    expect({ matches: turns[0]?.matches, problem: turns[0]?.problem }).toEqual({
      matches: [],
      problem: "no index yet",
    });
  });

  test("a subagent starts with no note, so a note the session start added is added to the subagent too", async () => {
    const repo = repoOf({
      "both.md":
        "---\ndescription: For both.\nhooks:\n  - session-start\n  - subagent-start\n---\nBoth.\n",
    });
    const turns = await simulateSession(repo, {
      environment,
      steps: [{ kind: "session-start" }, { kind: "subagent-start" }],
      now,
      place: undefined,
      findSimilar: () => Promise.resolve({ matches: [], problem: undefined }),
    });
    expect(turns[1]?.notes).toEqual([{ name: "both", form: "content" }]);
  });

  test("a name that no note has is not among the notes of the turn", async () => {
    const repo = repoOf({ "topic.md": "---\ndescription: A topic.\n---\nBody.\n" });
    const turns = await simulateSession(repo, {
      environment,
      steps: [{ kind: "prompt", prompt: "z:topic z:deplyo" }],
      now,
      place: undefined,
      findSimilar: noSimilar,
    });
    expect(turns[0]?.notes).toEqual([{ name: "topic", form: "content" }]);
  });

  test("a prompt's missing-note warning leaves out --repo when a bare command reads the repo", async () => {
    const repo = repoOf({ "topic.md": "---\ndescription: A topic.\n---\nBody.\n" });
    async function contextOf(env: UserEnvironment): Promise<string | undefined> {
      const turns = await simulateSession(repo, {
        environment: env,
        steps: [{ kind: "prompt", prompt: "z:deplyo" }],
        now,
        place: undefined,
        findSimilar: noSimilar,
      });
      return turns[0]?.context;
    }
    function warning(list: string): string {
      return [
        '<zambil-note name="deplyo" reason="z">',
        `Warning: zambil cannot show "deplyo", because no note has the name "deplyo". To find a note by a part of its name, run \`zambil list ${list}\`.`,
        "</zambil-note>",
      ].join("\n");
    }
    expect(await contextOf({ home: "/home/ada", workingFolder: "/", repo: "/repo" })).toEqual(
      warning("<part of the name>"),
    );
    expect(await contextOf({ home: "/home/ada", workingFolder: "/" })).toEqual(
      warning("<part of the name> --repo /repo"),
    );
  });

  test("a name that two notes use is not listed as a note the agent got", async () => {
    const repo = repoOf({
      "deploy.md": "---\ndescription: How to deploy.\n---\nRun the deploy.\n",
      "other.md": "---\ndescription: Another note.\naliases: [deploy]\n---\nBody.\n",
    });
    const turns = await simulateSession(repo, {
      environment,
      steps: [{ kind: "prompt", prompt: "z:deploy" }],
      now,
      place: undefined,
      findSimilar: noSimilar,
    });
    expect(turns[0]).toEqual({
      step: { kind: "prompt", prompt: "z:deploy" },
      context: [
        '<zambil-note name="deploy" reason="z">',
        'Warning: zambil cannot show "deploy", because 2 notes use the name "deploy": deploy.md, other.md. To find a note by a part of its name, run `zambil list <part of the name> --repo /repo`.',
        "</zambil-note>",
      ].join("\n"),
      notes: [],
      matches: [],
      problem: undefined,
    });
  });

  describe("a name that two notes use", () => {
    function ambiguousRepo(): ConfigurationRepo {
      return repoOf({
        "deploy.md": "---\ndescription: How to deploy.\n---\n## Steps\nRun the deploy.\n",
        "other.md": "---\ndescription: Another note.\naliases: [deploy]\n---\nBody.\n",
        "notes.md": "---\ndescription: Another note.\n---\nBody.\n",
      });
    }

    test("a section link to it lists no note", async () => {
      const turns = await simulateSession(ambiguousRepo(), {
        environment,
        steps: [{ kind: "prompt", prompt: "Do z:[[deploy#Steps]] now" }],
        now,
        place: undefined,
        findSimilar: noSimilar,
      });
      expect(turns[0]?.notes).toStrictEqual([]);
    });

    test("a section link to a name that is not ambiguous still lists its note", async () => {
      const turns = await simulateSession(ambiguousRepo(), {
        environment,
        steps: [{ kind: "prompt", prompt: "Do z:other now" }],
        now,
        place: undefined,
        findSimilar: noSimilar,
      });
      expect(turns[0]?.notes).toStrictEqual([{ name: "other", form: "content" }]);
    });

    test("a section link whose longer name is ambiguous lists the note before the first #, which the hook adds", async () => {
      const repo = repoOf({
        "C.md": "---\ndescription: The C note.\n---\n# notes\n## Steps\nBody.\n",
        "C# notes.md": "---\ndescription: Notes on C#.\n---\n## Steps\nBody.\n",
        "other.md": "---\ndescription: Another note.\naliases: [C# notes]\n---\nBody.\n",
      });
      const turns = await simulateSession(repo, {
        environment,
        steps: [{ kind: "prompt", prompt: "Do z:[[C# notes#Steps]] now" }],
        now,
        place: undefined,
        findSimilar: noSimilar,
      });
      expect(turns[0]?.notes).toStrictEqual([{ name: "C", form: "content" }]);
    });

    test("a section link whose longer name is ambiguous lists no note when the note before the first # has no such section", async () => {
      const repo = repoOf({
        "C.md": "---\ndescription: The C note.\n---\n## Other\nBody.\n",
        "C# notes.md": "---\ndescription: Notes on C#.\n---\n## Steps\nBody.\n",
        "other.md": "---\ndescription: Another note.\naliases: [C# notes]\n---\nBody.\n",
      });
      const turns = await simulateSession(repo, {
        environment,
        steps: [{ kind: "prompt", prompt: "Do z:[[C# notes#Steps]] now" }],
        now,
        place: undefined,
        findSimilar: noSimilar,
      });
      expect(turns[0]?.notes).toStrictEqual([]);
    });

    test("an offer of one of the notes lists no note", async () => {
      const repo = ambiguousRepo();
      const deploy = repo.notes.find((note) => note.name === "deploy");
      if (deploy === undefined) throw new Error("deploy is missing");
      const findSimilar: FindSimilar = () =>
        Promise.resolve({
          matches: [
            {
              note: deploy,
              score: 0.9,
              matched: { kind: "description" as const, text: "How to deploy." },
            },
          ],
          problem: undefined,
        });
      const turns = await simulateSession(repo, {
        environment,
        steps: [{ kind: "prompt", prompt: "deploy" }],
        now,
        place: undefined,
        findSimilar,
      });
      expect(turns[0]?.notes).toStrictEqual([]);
    });
  });

  test("a section recalled by the note's alias is named by the note, not by the alias", async () => {
    const repo = repoOf({
      "Deploy.md":
        "---\ndescription: How to deploy.\naliases: [ship]\n---\n## Steps\nRun the deploy.\n",
    });
    const turns = await simulateSession(repo, {
      environment,
      steps: [{ kind: "prompt", prompt: "Do z:ship#Steps now" }],
      now,
      place: undefined,
      findSimilar: noSimilar,
    });
    expect(turns[0]?.notes).toEqual([{ name: "Deploy", form: "content" }]);
  });

  describe("a section link with a space before the #", () => {
    function deployRepo(): ConfigurationRepo {
      return repoOf({
        "ops/Deploy.md":
          "---\ndescription: How to deploy.\naliases: [ship]\n---\n## Steps\nRun the deploy.\n",
      });
    }

    for (const target of ["Deploy #Steps", "ops/Deploy.md #Steps", "Ship #Steps"]) {
      test(`z:[[${target}]] lists the note and gives its section`, async () => {
        const turns = await simulateSession(deployRepo(), {
          environment,
          steps: [{ kind: "prompt", prompt: `Do z:[[${target}]] now` }],
          now,
          place: undefined,
          findSimilar: noSimilar,
        });
        expect({
          notes: turns[0]?.notes,
          hasSection: turns[0]?.context.includes("Run the deploy.") === true,
        }).toStrictEqual({
          notes: [{ name: "Deploy", form: "content" }],
          hasSection: true,
        });
      });
    }

    test("z:[[C# notes]] is still listed as C# notes", async () => {
      const repo = repoOf({ "C# notes.md": "Body text.\n" });
      const turns = await simulateSession(repo, {
        environment,
        steps: [{ kind: "prompt", prompt: "Do z:[[C# notes]] now" }],
        now,
        place: undefined,
        findSimilar: noSimilar,
      });
      expect(turns[0]?.notes).toStrictEqual([{ name: "C# notes", form: "content" }]);
    });

    test("z:[[Deploy #Steps]] lists the note named Deploy #Steps before Deploy", async () => {
      const repo = repoOf({
        "Deploy.md": "## Steps\nRun the deploy.\n",
        "Deploy #Steps.md": "Body text.\n",
      });
      const turns = await simulateSession(repo, {
        environment,
        steps: [{ kind: "prompt", prompt: "Do z:[[Deploy #Steps]] now" }],
        now,
        place: undefined,
        findSimilar: noSimilar,
      });
      expect(turns[0]?.notes).toStrictEqual([{ name: "Deploy #Steps", form: "content" }]);
    });

    test("z:[[C# notes#Steps]] lists C# notes, whose name holds a #", async () => {
      const repo = repoOf({ "C# notes.md": "## Steps\nRun the notes.\n" });
      const turns = await simulateSession(repo, {
        environment,
        steps: [{ kind: "prompt", prompt: "Do z:[[C# notes#Steps]] now" }],
        now,
        place: undefined,
        findSimilar: noSimilar,
      });
      expect(turns[0]?.notes).toStrictEqual([{ name: "C# notes", form: "content" }]);
    });
  });

  describe("a note that has expired", () => {
    function expiredRepo(): ConfigurationRepo {
      return repoOf({
        "old.md": "---\ndescription: An old note.\nexpires: 2020-01-01\n---\nOld body.\n",
        "part.md": "---\ndescription: A note with a section.\n---\n## Steps\nBody.\n",
        "part-old.md":
          "---\ndescription: An old note with a section.\nexpires: 2020-01-01\n---\n## Steps\nBody.\n",
      });
    }

    test("a prompt that names it lists no note", async () => {
      const turns = await simulateSession(expiredRepo(), {
        environment,
        steps: [{ kind: "prompt", prompt: "do z:old now" }],
        now,
        place: undefined,
        findSimilar: noSimilar,
      });
      expect(turns[0]?.notes).toStrictEqual([]);
    });

    test("a section link to it lists no note", async () => {
      const turns = await simulateSession(expiredRepo(), {
        environment,
        steps: [{ kind: "prompt", prompt: "do z:[[part-old#Steps]] now" }],
        now,
        place: undefined,
        findSimilar: noSimilar,
      });
      expect(turns[0]?.notes).toStrictEqual([]);
    });

    test("a note that has not expired is still listed", async () => {
      const turns = await simulateSession(expiredRepo(), {
        environment,
        steps: [{ kind: "prompt", prompt: "do z:[[part#Steps]] now" }],
        now,
        place: undefined,
        findSimilar: noSimilar,
      });
      expect(turns[0]?.notes).toStrictEqual([{ name: "part", form: "content" }]);
    });
  });
});
