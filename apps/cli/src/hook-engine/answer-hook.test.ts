import { answerHook, type HookAnswer } from "./answer-hook.ts";
import { describe, expect, test } from "vite-plus/test";
import { harness } from "../harness.ts";
import type { HookInput } from "@zambil/core/harness";
import { hookPayload } from "./hook-payloads.ts";
import { loadRepo } from "@zambil/core/load-repo";
import { offerKey } from "./session/shown-notes.ts";
import { writeTestRepo } from "@zambil/core/write-test-repo";
const now = new Date(2026, 10, 27, 9, 0);

const notes = {
  "session/welcome.md": "---\ndescription: Session start.\nhooks: session-start\n---\nWelcome.\n",
  "session/old.md": "---\nhooks: session-start\nexpires: 2026-11-01\n---\nOld news.\n",
  "language.md": "---\ndescription: Language.\nhooks: prompt\n---\nAnswer in English.\n",
  "deploy.md":
    '---\ndescription: How to deploy.\nhooks: prompt\nexpires: 2026-12-31\nwhen-expired: "[[check deploy]]"\n---\n# Steps\nRun make deploy.\n',
  "check deploy.md": "---\ndescription: How to check the deploy note.\n---\nRun make status.\n",
  "today.md":
    '---\ndescription: The date.\nexpires: 2026-11-20\nwhen-expired: "[[check deploy]]"\n---\nToday is 2026-11-19.\n',
  "skills/release/SKILL.md": "---\ndescription: Release a package.\n---\nRun the release.\n",
  "backup.md":
    "---\ndescription: Back up the notes.\nscript: backup.sh\nrun-with: bash\n---\nPass a folder.\n",
  "backup.sh": "echo SCRIPT-SOURCE\n",
  "a/twin.md": "One twin.\n",
  "b/twin.md": "Other twin.\n",
  "agents/reviewer.md":
    "---\nagent: true\ndescription: Reviews.\nhooks:\n  SessionStart: []\ntools: Read\n---\nAGENT-BODY\n",
  "agents/listed.md":
    "---\nagent: true\ndescription: Listed.\nhooks: [session-start, subagent-start]\n---\nAGENT-BODY\n",
  "subagents.md": "---\nhooks: subagent-start\n---\nReport in short lines.\n",
  "rebase.md":
    "---\ndescription: How to rebase.\n---\n# Steps\nRun git rebase.\n# Conflicts\nFix them.\n",
};

/** The standard output of the harness for one answer, as the hook prints it. */
function write(answered: HookAnswer, input: HookInput): string {
  return harness.writeOutput({ result: answered.result, input: input });
}

/** The names of the notes that a similarity search found, best first. */
interface AnswerOptions {
  similar: string[];
}

async function answer(payload: string, options: AnswerOptions = { similar: [] }) {
  const root = await writeTestRepo(notes);
  const repo = loadRepo(root);
  const request = harness.readInput(payload);
  if (!repo.ok) return { root, stdout: "not answered" };
  if (!request.ok || request.value === undefined) return { root, stdout: "not answered" };
  const { input } = request.value;
  const similarNotes = options.similar.flatMap((name) =>
    repo.value.notes.filter((note) => note.name === name),
  );
  const answered = answerHook(repo.value, { input, now, similarNotes });
  return { root, stdout: harness.writeOutput({ result: answered.result, input: input }) };
}

function contextOf(stdout: string): unknown {
  if (stdout === "") return "";
  return JSON.parse(stdout);
}

async function namesAt(
  payload: string,
  options: AnswerOptions = { similar: [] },
): Promise<string[]> {
  const { stdout } = await answer(payload, options);
  return namesIn(stdout);
}

function namesIn(stdout: string): string[] {
  const names: string[] = [];
  for (const match of stdout.matchAll(/<zambil-(?:note|offer) name=\\"(?<name>[^\\]+)\\"/g)) {
    names.push(match.groups?.name ?? "");
  }
  return names;
}

function inputOf(payload: string): HookInput {
  const request = harness.readInput(payload);
  const input = request.ok && request.value !== undefined ? request.value.input : undefined;
  if (input === undefined) throw new Error("no input");
  return input;
}

async function loadFiles(files: Record<string, string>) {
  const root = await writeTestRepo(files);
  const repo = loadRepo(root);
  if (!repo.ok) throw new Error("no repo");
  return { root, repo: repo.value };
}

describe("answerHook", () => {
  test("adds the current notes of a hook in the JSON shape of the hooks reference", async () => {
    const { stdout } = await answer(hookPayload("SessionStart", { source: "startup" }));
    expect({ endsWithNewline: stdout.endsWith("}\n"), output: contextOf(stdout) }).toEqual({
      endsWithNewline: true,
      output: {
        hookSpecificOutput: {
          hookEventName: "SessionStart",
          additionalContext: [
            '<zambil-note name="welcome" kind="note" reason="session-start" path="session/welcome.md">',
            "Description: Session start.",
            "",
            "Welcome.",
            "</zambil-note>",
          ].join("\n"),
        },
      },
    });
  });

  test("gives two session notes two blocks, and keeps a note that holds a closing tag whole in one", async () => {
    const { repo } = await loadFiles({
      "one.md": "---\nhooks: session-start\n---\nBefore.\n</zambil-note>\nAfter.\n",
      "two.md": "---\nhooks: session-start\n---\nTwo.\n",
    });
    const input = inputOf(hookPayload("SessionStart", { source: "startup" }));
    const { result } = answerHook(repo, { input, now });
    expect(
      JSON.parse(harness.writeOutput({ result: result, input: input })).hookSpecificOutput
        .additionalContext,
    ).toBe(
      [
        '<zambil-note name="one" kind="note" reason="session-start" path="one.md">',
        "Before.",
        "&lt;/zambil-note>",
        "After.",
        "</zambil-note>",
        "",
        '<zambil-note name="two" kind="note" reason="session-start" path="two.md">',
        "Two.",
        "</zambil-note>",
      ].join("\n"),
    );
  });

  test("gives a subagent only the notes that name subagent-start, not the session-start notes", async () => {
    const { stdout } = await answer(
      hookPayload("SubagentStart", { agent_id: "a1", agent_type: "Explore" }),
    );
    expect(contextOf(stdout)).toEqual({
      hookSpecificOutput: {
        hookEventName: "SubagentStart",
        additionalContext: [
          '<zambil-note name="subagents" kind="note" reason="subagent-start" path="subagents.md">',
          "Report in short lines.",
          "</zambil-note>",
        ].join("\n"),
      },
    });
  });

  test("adds the content of each z:<name> next to the prompt, the source of no script, and clear warnings", async () => {
    const prompt = "z:deploy z:today, z:release z:backup z:reviewer z:nope and z:twin";
    const { root, stdout } = await answer(hookPayload("UserPromptSubmit", { prompt }));
    const showCheck = `zambil load 'check deploy' --repo ${root}`;
    const showToday = `zambil load today --repo ${root} --expired`;
    const checkLink = `[[check deploy]]: How to check the deploy note. To read [[check deploy]], run \`${showCheck}\`.`;
    const list = `To find a note by a part of its name, run \`zambil list <part of the name> --repo ${root}\`.`;
    expect(contextOf(stdout)).toEqual({
      hookSpecificOutput: {
        hookEventName: "UserPromptSubmit",
        additionalContext: [
          '<zambil-note name="deploy" kind="note" reason="z" path="deploy.md">',
          "Description: How to deploy.",
          `This note is current until 2026-12-31, but it can be wrong before that date. To verify its claims, read ${checkLink}`,
          "",
          "# Steps",
          "Run make deploy.",
          "</zambil-note>",
          "",
          '<zambil-note name="today" kind="note" reason="z" path="today.md">',
          "Description: The date.",
          "Warning: this note expired on 2026-11-20, so its content can be out of date. It is not shown here.",
          `To update or verify it, read ${checkLink}`,
          `You can skip this note. To read [[today]] anyway, run \`${showToday}\`.`,
          "If its when-expired note says how to update it, follow it and save the result. Save any other change, or a new `expires` date, only when the user asks for it.",
          "</zambil-note>",
          "",
          '<zambil-note name="release" kind="skill" reason="z" path="skills/release/SKILL.md">',
          "Description: Release a package.",
          `Paths in it are relative to ${root}/skills/release.`,
          "",
          "Run the release.",
          "</zambil-note>",
          "",
          '<zambil-note name="backup" kind="script" reason="z" path="backup.md">',
          "Description: Back up the notes.",
          `The script is ${root}/backup.sh. Run it with \`bash ${root}/backup.sh\`.`,
          "",
          "Pass a folder.",
          "</zambil-note>",
          "",
          '<zambil-note name="reviewer" kind="agent" reason="z" path="agents/reviewer.md">',
          "Description: Reviews.",
          "",
          "AGENT-BODY",
          "</zambil-note>",
          "",
          '<zambil-note name="nope" reason="z">',
          `Warning: zambil cannot show "nope", because no note has the name "nope". ${list}`,
          "</zambil-note>",
          "",
          '<zambil-note name="twin" reason="z">',
          `Warning: zambil cannot show "twin", because 2 notes use the name "twin": a/twin.md, b/twin.md. ${list}`,
          "</zambil-note>",
          "",
          '<zambil-note name="language" kind="note" reason="prompt" path="language.md">',
          "Description: Language.",
          "",
          "Answer in English.",
          "</zambil-note>",
        ].join("\n"),
      },
    });
    expect(stdout.includes("SCRIPT-SOURCE")).toBe(false);
  });

  test("reads names with spaces and parts of notes, and a part keeps the whole hook note", async () => {
    const prompt = "z:[[check deploy]] z:deploy#Steps `z:release`";
    const names = await namesAt(hookPayload("UserPromptSubmit", { prompt }));
    expect(names).toEqual(["check deploy", "deploy", "deploy", "language"]);
  });

  test("points a missing heading to the note, not to the list of names", async () => {
    const { root, stdout } = await answer(
      hookPayload("UserPromptSubmit", { prompt: "z:deploy#Nope" }),
    );
    const context = JSON.stringify(contextOf(stdout)).split("\\n").slice(0, 3);
    expect(context.slice(1)).toEqual([
      `Warning: zambil cannot show \\"deploy#Nope\\", because [[deploy]] has no heading \\"Nope\\". To read [[deploy]], run \`zambil load deploy --repo ${root}\`.`,
      "</zambil-note>",
    ]);
  });

  test("offers each similar note with its description and load command, never a line of it, after the other notes", async () => {
    const prompt = "make a backup and ship a new version";
    const similar = ["release", "backup", "reviewer", "check deploy"];
    const { root, stdout } = await answer(hookPayload("UserPromptSubmit", { prompt }), { similar });
    expect(contextOf(stdout)).toEqual({
      hookSpecificOutput: {
        hookEventName: "UserPromptSubmit",
        additionalContext: [
          '<zambil-note name="deploy" kind="note" reason="prompt" path="deploy.md">',
          "Description: How to deploy.",
          `This note is current until 2026-12-31, but it can be wrong before that date. To verify its claims, read [[check deploy]]: How to check the deploy note. To read [[check deploy]], run \`zambil load 'check deploy' --repo ${root}\`.`,
          "",
          "# Steps",
          "Run make deploy.",
          "</zambil-note>",
          "",
          '<zambil-note name="language" kind="note" reason="prompt" path="language.md">',
          "Description: Language.",
          "",
          "Answer in English.",
          "</zambil-note>",
          "",
          `<zambil-offer name="release" kind="skill" reason="match" load="zambil load release --repo ${root}">Release a package.</zambil-offer>`,
          "",
          `<zambil-offer name="backup" kind="script" reason="match" load="zambil load backup --repo ${root}">Back up the notes.</zambil-offer>`,
          "",
          `<zambil-offer name="reviewer" kind="agent" reason="match" load="zambil load reviewer --repo ${root}">Reviews.</zambil-offer>`,
          "",
          `<zambil-offer name="check deploy" kind="note" reason="match" load="zambil load 'check deploy' --repo ${root}">How to check the deploy note.</zambil-offer>`,
        ].join("\n"),
      },
    });
  });

  test("gives an empty output for a prompt that matches and names no note", async () => {
    const { repo } = await loadFiles({ "a.md": "---\ndescription: A.\n---\nOne.\n" });
    const input = inputOf(hookPayload("UserPromptSubmit", { prompt: "What is the capital?" }));
    expect(answerHook(repo, { input, now })).toStrictEqual({
      result: { context: "" },
      shown: {},
      used: [],
    });
  });

  test("offers a note once in each version, and then still adds it for a z:<name>", async () => {
    const { repo } = await loadFiles(notes);
    const asked = inputOf(hookPayload("UserPromptSubmit", { prompt: "rebase it" }));
    const named = inputOf(hookPayload("UserPromptSubmit", { prompt: "z:rebase" }));
    const similarNotes = repo.notes.filter((note) => note.name === "rebase");
    const options = { input: asked, now, similarNotes };
    const first = answerHook(repo, options);
    const { shown } = first;
    const again = answerHook(repo, { ...options, shown });
    const changed = { ...shown, [offerKey("rebase")]: "an older version" };
    const after = answerHook(repo, { ...options, shown: changed });
    const recalled = answerHook(repo, { ...options, input: named, shown });
    const inContext = { ...shown, ...recalled.shown, [offerKey("rebase")]: "an older version" };
    const held = answerHook(repo, { ...options, shown: inContext });
    expect({
      first: namesIn(write(first, asked)),
      again: namesIn(write(again, asked)),
      after: namesIn(write(after, asked)),
      recalled: namesIn(write(recalled, named)),
      held: namesIn(write(held, asked)),
    }).toEqual({
      first: ["deploy", "language", "rebase"],
      again: [],
      after: ["rebase"],
      recalled: ["rebase"],
      held: [],
    });
  });

  test("adds a note at its hook after it offered the note", async () => {
    const { repo } = await loadFiles(notes);
    const input = inputOf(hookPayload("SessionStart", { source: "startup" }));
    const version = answerHook(repo, { input, now }).shown.welcome ?? "";
    const shown = { [offerKey("welcome")]: version };
    expect(namesIn(write(answerHook(repo, { input, now, shown }), input))).toEqual(["welcome"]);
  });

  test("puts an offer in place of a note that does not fit, and does not keep it", async () => {
    const long = "word ".repeat(2000);
    const files = { "long.md": `---\ndescription: Long.\n---\n${long}\n` };
    const { root, repo } = await loadFiles(files);
    const input = inputOf(hookPayload("UserPromptSubmit", { prompt: "z:long" }));
    const { result, shown } = answerHook(repo, { input, now });
    const output = harness.writeOutput({ result: result, input: input });
    const offer = `<zambil-offer name="long" kind="note" reason="z" load="zambil load long --repo ${root}">Long.</zambil-offer>`;
    expect([JSON.parse(output).hookSpecificOutput.additionalContext, shown]).toEqual([offer, {}]);
  });

  test("adds a similar note once: not after its hook, a session-start hook, or a z:<name> of it or a part of it", async () => {
    const prompt = "z:deploy#Steps and z:[[check deploy]]";
    const similar = ["language", "deploy", "check deploy", "welcome"];
    const names = await namesAt(hookPayload("UserPromptSubmit", { prompt }), { similar });
    expect(names).toEqual(["deploy", "check deploy", "deploy", "language"]);
  });

  test("leaves out a similar note that the prompt names in part, though no hook adds it", async () => {
    const prompt = "rebase it the way z:rebase#Steps says";
    const names = await namesAt(hookPayload("UserPromptSubmit", { prompt }), {
      similar: ["rebase"],
    });
    expect(names).toEqual(["rebase", "deploy", "language"]);
  });

  test("leaves out a note that the context holds in the same version, but a z:<name> and a changed note come again", async () => {
    const repo = loadRepo(await writeTestRepo(notes));
    const request = harness.readInput(hookPayload("UserPromptSubmit", { prompt: "z:rebase" }));
    if (!repo.ok) throw new Error("no repo");
    if (!request.ok || request.value === undefined) throw new Error("no answer");
    const { input } = request.value;
    const similarNotes = repo.value.notes.filter((note) => note.name === "check deploy");
    const first = answerHook(repo.value, { input, now, similarNotes });
    const again = answerHook(repo.value, { input, now, similarNotes, shown: first.shown });
    const changed = { ...first.shown, language: "an older version" };
    const afterChange = answerHook(repo.value, { input, now, similarNotes, shown: changed });
    expect({
      first: namesIn(write(first, input)),
      shown: Object.keys(first.shown),
      again: namesIn(write(again, input)),
      againShown: Object.keys(again.shown),
      afterChange: namesIn(write(afterChange, input)),
    }).toEqual({
      first: ["rebase", "deploy", "language", "check deploy"],
      shown: ["rebase", "deploy", "language", offerKey("check deploy")],
      again: ["rebase"],
      againShown: ["rebase"],
      afterChange: ["rebase", "language"],
    });
  });

  test("never adds an agent at a hook, whatever its `hooks` name", async () => {
    const payloads = [
      hookPayload("SessionStart", { source: "startup" }),
      hookPayload("SubagentStart", {}),
    ];
    const names = await Promise.all(payloads.map((payload) => namesAt(payload)));
    const hasAgent = names.map((atHook) =>
      atHook.some((name) => name === "reviewer" || name === "listed"),
    );
    expect(hasAgent).toEqual([false, false]);
  });

  test("reports a session-start note as used by the hook", async () => {
    const { repo } = await loadFiles(notes);
    const input = inputOf(hookPayload("SessionStart", { source: "startup" }));
    expect(answerHook(repo, { input, now }).used).toEqual([{ note: "welcome", reason: "hook" }]);
  });

  test("reports a z:<name> as named, with the note's own name, in another case or by an alias", async () => {
    const { repo } = await loadFiles({
      ...notes,
      "release-steps.md": "---\ndescription: Release steps.\naliases: [ship]\n---\nShip it.\n",
    });
    const byCase = inputOf(hookPayload("UserPromptSubmit", { prompt: "z:WELCOME" }));
    const byAlias = inputOf(hookPayload("UserPromptSubmit", { prompt: "z:SHIP" }));
    expect({
      byCase: answerHook(repo, { input: byCase, now }).used,
      byAlias: answerHook(repo, { input: byAlias, now }).used,
    }).toEqual({
      byCase: [
        { note: "welcome", reason: "named" },
        { note: "deploy", reason: "hook" },
        { note: "language", reason: "hook" },
      ],
      byAlias: [
        { note: "release-steps", reason: "named" },
        { note: "deploy", reason: "hook" },
        { note: "language", reason: "hook" },
      ],
    });
  });

  test("gives no use for a z:<name> of an expired note or of a name that no note has", async () => {
    const { repo } = await loadFiles(notes);
    const expired = inputOf(hookPayload("UserPromptSubmit", { prompt: "z:today" }));
    const missing = inputOf(hookPayload("UserPromptSubmit", { prompt: "z:nope" }));
    expect({
      expired: answerHook(repo, { input: expired, now }).used,
      missing: answerHook(repo, { input: missing, now }).used,
    }).toEqual({
      expired: [
        { note: "deploy", reason: "hook" },
        { note: "language", reason: "hook" },
      ],
      missing: [
        { note: "deploy", reason: "hook" },
        { note: "language", reason: "hook" },
      ],
    });
  });

  test("reports a similar note that is offered as an offer", async () => {
    const { repo } = await loadFiles(notes);
    const input = inputOf(
      hookPayload("UserPromptSubmit", { prompt: "make a backup and ship a new version" }),
    );
    const similarNotes = repo.notes.filter((note) => note.name === "release");
    expect(answerHook(repo, { input, now, similarNotes }).used).toEqual([
      { note: "deploy", reason: "hook" },
      { note: "language", reason: "hook" },
      { note: "release", reason: "offer" },
    ]);
  });

  test("does not report a note that the context already holds in the same version", async () => {
    const { repo } = await loadFiles(notes);
    const input = inputOf(hookPayload("SessionStart", { source: "startup" }));
    const { shown } = answerHook(repo, { input, now });
    expect(answerHook(repo, { input, now, shown }).used).toEqual([]);
  });

  test("reports a note that does not fit the budget as used when its offer reaches the agent", async () => {
    const long = "word ".repeat(2000);
    const { repo } = await loadFiles({ "long.md": `---\ndescription: Long.\n---\n${long}\n` });
    const input = inputOf(hookPayload("UserPromptSubmit", { prompt: "z:long" }));
    expect(answerHook(repo, { input, now }).used).toEqual([{ note: "long", reason: "named" }]);
  });

  test("reports the uses in the order of the blocks that the context holds", async () => {
    const { repo } = await loadFiles(notes);
    const input = inputOf(hookPayload("UserPromptSubmit", { prompt: "z:welcome z:deploy" }));
    expect(answerHook(repo, { input, now }).used).toEqual([
      { note: "welcome", reason: "named" },
      { note: "deploy", reason: "named" },
      { note: "language", reason: "hook" },
    ]);
  });
});
