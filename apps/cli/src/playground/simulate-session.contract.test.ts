import { describe, expect, test } from "vite-plus/test";
import {
  type FindSimilar,
  type FindSimilarOptions,
  type SimilarFound,
  simulateSession,
} from "./simulate-session.ts";
import { answerHook } from "../hook-engine/answer-hook.ts";
import type { ConfigurationRepo } from "@zambil/core/configuration-repo";
import type { HookInput } from "@zambil/core/harness";
import { loadRepo } from "@zambil/core/load-repo";
import type { Note } from "@zambil/core/note";
import type { PlaygroundStep } from "@zambil/host/host-types";
import type { ProjectPlace } from "@zambil/core/project-place";
import type { ShownNotes } from "../hook-engine/session/shown-notes.ts";
import { memoryRepoFiles } from "@zambil/core/memory-repo-files";
import type { UserEnvironment } from "@zambil/core/locate-repo";

const now = new Date(2026, 10, 27, 9, 0);
const environment: UserEnvironment = { home: "/home/ada", workingFolder: "/" };

const notes = {
  "greet.md": "---\ndescription: Greets the user.\nhooks: session-start\n---\nSay hello.\n",
  "helper.md":
    "---\ndescription: Helps a subagent.\nhooks: subagent-start\n---\nHelp in short lines.\n",
  "topic.md": "---\ndescription: A topic about rebasing.\n---\nRebase notes.\n",
};

const startupInput: HookInput = { kind: "plain", hook: "session-start", source: "startup" };

function loadTestRepo(): ConfigurationRepo {
  const repo = loadRepo("/repo", { files: memoryRepoFiles("/repo", notes) });
  if (!repo.ok) throw new Error("the test repo did not load");
  return repo.value;
}

function topicNotes(repo: ConfigurationRepo): Note[] {
  return repo.notes.filter((note) => note.name === "topic");
}

function promptInput(prompt: string): HookInput {
  return { kind: "prompt", hook: "prompt", prompt };
}

interface AnswerWithOptions {
  input: HookInput;
  shown?: ShownNotes;
  similarNotes?: Note[];
}

function answerWith(repo: ConfigurationRepo, options: AnswerWithOptions) {
  return answerHook(repo, { now, ...options });
}

function sessionShown(repo: ConfigurationRepo): ShownNotes {
  return answerWith(repo, { input: startupInput }).shown;
}

interface ReplayOptions {
  steps: PlaygroundStep[];
  similar?: SimilarFound;
  place?: ProjectPlace;
}

async function replay(repo: ConfigurationRepo, options: ReplayOptions) {
  const calls: Array<{ prompt: string; options: FindSimilarOptions }> = [];
  const similar: SimilarFound = options.similar ?? {
    matches: topicNotes(repo).map((note) => ({
      note,
      score: 0.5,
      matched: { kind: "description" as const, text: "a description" },
    })),
    problem: undefined,
  };
  const findSimilar: FindSimilar = (prompt, findOptions) => {
    calls.push({ prompt, options: findOptions });
    return Promise.resolve(similar);
  };
  const turns = await simulateSession(repo, {
    environment,
    steps: options.steps,
    now,
    place: options.place,
    findSimilar,
  });
  return { turns, calls };
}

describe("simulateSession contract", () => {
  test("empty steps give no turns", async () => {
    const repo = loadTestRepo();
    const { turns } = await replay(repo, { steps: [] });
    expect(turns).toEqual([]);
  });

  test("a session-start turn lists greet as content", async () => {
    const repo = loadTestRepo();
    const { turns } = await replay(repo, { steps: [{ kind: "session-start" }] });
    expect(turns[0]).toEqual({
      step: { kind: "session-start" },
      context: answerWith(repo, { input: startupInput }).result.context,
      notes: [{ name: "greet", form: "content" }],
      matches: [],
      problem: undefined,
    });
  });

  test("a prompt after session-start does not repeat greet and offers topic", async () => {
    const repo = loadTestRepo();
    const { turns } = await replay(repo, {
      steps: [{ kind: "session-start" }, { kind: "prompt", prompt: "how do I rebase" }],
    });
    expect(turns[1]).toEqual({
      step: { kind: "prompt", prompt: "how do I rebase" },
      context: answerWith(repo, {
        input: promptInput("how do I rebase"),
        shown: sessionShown(repo),
        similarNotes: topicNotes(repo),
      }).result.context,
      notes: [{ name: "topic", form: "offer" }],
      matches: [{ name: "topic", score: 0.5 }],
      problem: undefined,
    });
  });

  test("findSimilar gets the prompt, the main context and the place", async () => {
    const repo = loadTestRepo();
    const { calls } = await replay(repo, {
      steps: [{ kind: "session-start" }, { kind: "prompt", prompt: "how do I rebase" }],
    });
    expect(calls).toEqual([
      {
        prompt: "how do I rebase",
        options: { inContext: sessionShown(repo), place: undefined },
      },
    ]);
  });

  test("compact starts the main context again and gives greet again", async () => {
    const repo = loadTestRepo();
    const { turns } = await replay(repo, {
      steps: [
        { kind: "session-start" },
        { kind: "prompt", prompt: "how do I rebase" },
        { kind: "compact" },
      ],
    });
    expect(turns[2]).toEqual({
      step: { kind: "compact" },
      context: answerWith(repo, {
        input: { kind: "plain", hook: "session-start", source: "compact" },
      }).result.context,
      notes: [{ name: "greet", form: "content" }],
      matches: [],
      problem: undefined,
    });
  });

  test("subagent-start lists helper and leaves the main context unchanged", async () => {
    const repo = loadTestRepo();
    const { turns, calls } = await replay(repo, {
      steps: [
        { kind: "session-start" },
        { kind: "subagent-start" },
        { kind: "prompt", prompt: "how do I rebase" },
      ],
    });
    expect({ turn: turns[1], inContext: calls[0]?.options.inContext }).toEqual({
      turn: {
        step: { kind: "subagent-start" },
        context: answerWith(repo, { input: { kind: "plain", hook: "subagent-start" } }).result
          .context,
        notes: [{ name: "helper", form: "content" }],
        matches: [],
        problem: undefined,
      },
      inContext: sessionShown(repo),
    });
  });

  test("a second prompt with the same match does not offer topic again", async () => {
    const repo = loadTestRepo();
    const { turns } = await replay(repo, {
      steps: [
        { kind: "session-start" },
        { kind: "prompt", prompt: "first" },
        { kind: "prompt", prompt: "second" },
      ],
    });
    const afterFirst: ShownNotes = {
      ...sessionShown(repo),
      ...answerWith(repo, {
        input: promptInput("first"),
        shown: sessionShown(repo),
        similarNotes: topicNotes(repo),
      }).shown,
    };
    expect(turns[2]).toEqual({
      step: { kind: "prompt", prompt: "second" },
      context: answerWith(repo, {
        input: promptInput("second"),
        shown: afterFirst,
        similarNotes: topicNotes(repo),
      }).result.context,
      notes: [],
      matches: [{ name: "topic", score: 0.5 }],
      problem: undefined,
    });
  });

  test("a findSimilar problem is the turn problem with no matches", async () => {
    const repo = loadTestRepo();
    const { turns } = await replay(repo, {
      steps: [{ kind: "prompt", prompt: "how do I rebase" }],
      similar: { matches: [], problem: "the index is missing" },
    });
    expect(turns[0]).toEqual({
      step: { kind: "prompt", prompt: "how do I rebase" },
      context: answerWith(repo, {
        input: promptInput("how do I rebase"),
        similarNotes: [],
      }).result.context,
      notes: [],
      matches: [],
      problem: "the index is missing",
    });
  });

  test("non-prompt turns have no matches and no problem", async () => {
    const repo = loadTestRepo();
    const { turns } = await replay(repo, {
      steps: [{ kind: "session-start" }, { kind: "compact" }, { kind: "subagent-start" }],
      similar: { matches: [], problem: "the index is missing" },
    });
    expect(turns.map((turn) => ({ matches: turn.matches, problem: turn.problem }))).toEqual([
      { matches: [], problem: undefined },
      { matches: [], problem: undefined },
      { matches: [], problem: undefined },
    ]);
  });

  test("place is passed through to findSimilar", async () => {
    const repo = loadTestRepo();
    const place: ProjectPlace = {
      folder: "/work/zambil",
      projects: ["zambil"],
      home: "/home/sandbox",
    };
    const { calls } = await replay(repo, {
      steps: [{ kind: "prompt", prompt: "how do I rebase" }],
      place,
    });
    expect(calls[0]?.options.place).toEqual(place);
  });
});
