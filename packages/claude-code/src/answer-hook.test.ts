import { describe, expect, test } from "vite-plus/test";
import type { HookInput, HookRequest } from "./hook-input/parse-hook-input.ts";
import { hookPayload, preToolUse } from "./hook-input/hook-payloads.ts";
import { answerHook } from "./answer-hook.ts";
import { loadRepo } from "@zambil/core/load-repo";
import { offerKey } from "./session/shown-notes.ts";
import { parseHookInput } from "./hook-input/parse-hook-input.ts";
import { writeTestRepo } from "@zambil/core/write-test-repo";

const now = new Date(2026, 10, 27, 9, 0);

const notes = {
  "session/welcome.md": "---\ndescription: Session start.\nhooks: SessionStart\n---\nWelcome.\n",
  "session/old.md": "---\nhooks: SessionStart\nexpires: 2026-11-01\n---\nOld news.\n",
  "coding/style.md":
    "---\ndescription: Style.\nhooks: [PreToolUse, PostToolBatch]\ntools: [Edit, Write]\n---\nUse function declarations.\n",
  "shell.md": "---\ndescription: Shell.\nhooks: [PreToolUse, PostToolBatch]\n---\nQuote paths.\n",
  "language.md": "---\ndescription: Language.\nhooks: UserPromptSubmit\n---\nAnswer in English.\n",
  "deploy.md":
    '---\ndescription: How to deploy.\nhooks: UserPromptSubmit\nexpires: 2026-12-31\nwhen-expired: "[[check deploy]]"\n---\n# Steps\nRun make deploy.\n',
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
    "---\nagent: true\ndescription: Reviews.\nhooks:\n  SessionStart: []\n  PreToolUse: []\ntools: Read\n---\nAGENT-BODY\n",
  "agents/listed.md":
    "---\nagent: true\ndescription: Listed.\nhooks: [SessionStart, SubagentStart, PreToolUse]\n---\nAGENT-BODY\n",
  "finish.md": "---\ndescription: Finish.\nhooks: Stop\n---\nSay done.\n",
  "subagents.md": "---\nhooks: SubagentStart\n---\nReport in short lines.\n",
  "rebase.md":
    "---\ndescription: How to rebase.\n---\n# Steps\nRun git rebase.\n# Conflicts\nFix them.\n",
};

/** The names of the notes that a similarity search found, best first. */
interface AnswerOptions {
  similar: string[];
}

async function answer(payload: string, options: AnswerOptions = { similar: [] }) {
  const root = await writeTestRepo(notes);
  const repo = loadRepo(root);
  const request = parseHookInput(payload);
  if (!repo.ok || !request.ok) return { root, stdout: "not answered" };
  if (request.value.kind === "ignore") return { root, stdout: "not answered" };
  const { input } = request.value;
  const similarNotes = options.similar.flatMap((name) =>
    repo.value.notes.filter((note) => note.name === name),
  );
  return { root, stdout: answerHook(repo.value, { input, now, similarNotes }).output };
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

function batch(toolNames: string[]): string {
  const calls = toolNames.map((name) => ({ tool_name: name, tool_input: {}, tool_use_id: name }));
  return hookPayload("PostToolBatch", { tool_calls: calls });
}

function inputOf(payload: string): HookInput {
  const request = parseHookInput(payload);
  const input = request.ok && request.value.kind === "answer" ? request.value.input : undefined;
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
      "one.md": "---\nhooks: SessionStart\n---\nBefore.\n</zambil-note>\nAfter.\n",
      "two.md": "---\nhooks: SessionStart\n---\nTwo.\n",
    });
    const input = inputOf(hookPayload("SessionStart", { source: "startup" }));
    const { output } = answerHook(repo, { input, now });
    expect(JSON.parse(output).hookSpecificOutput.additionalContext).toBe(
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

  test("filters tool hooks with tools, and a note without tools applies to every tool", async () => {
    const names = await Promise.all([
      namesAt(preToolUse("Edit")),
      namesAt(preToolUse("Bash")),
      namesAt(batch(["Read", "Write"])),
      namesAt(batch(["Read"])),
      namesAt(hookPayload("Stop", { stop_hook_active: false })),
    ]);
    expect(names).toEqual([
      ["style", "shell"],
      ["shell"],
      ["style", "shell"],
      ["shell"],
      ["finish"],
    ]);
  });

  test("stays silent when no note applies", async () => {
    const outputs = await Promise.all([
      answer(hookPayload("SubagentStop", { stop_hook_active: false, agent_type: "Explore" })),
      answer(hookPayload("PostToolUse", { tool_name: "Bash", tool_input: {}, tool_response: {} })),
    ]);
    const stdouts = outputs.map((output) => output.stdout);
    expect(stdouts).toEqual(["", ""]);
  });

  test("gives a subagent the current SessionStart notes and the notes that name SubagentStart", async () => {
    const { stdout } = await answer(
      hookPayload("SubagentStart", { agent_id: "a1", agent_type: "Explore" }),
    );
    expect(contextOf(stdout)).toEqual({
      hookSpecificOutput: {
        hookEventName: "SubagentStart",
        additionalContext: [
          '<zambil-note name="welcome" kind="note" reason="subagent-start" path="session/welcome.md">',
          "Description: Session start.",
          "",
          "Welcome.",
          "</zambil-note>",
          "",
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
          "You can offer the user an update. Save a change, or a new `expires` date, only when the user asks for it.",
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
    expect(answerHook(repo, { input, now })).toEqual({ output: "", shown: {} });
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
      first: namesIn(first.output),
      again: namesIn(again.output),
      after: namesIn(after.output),
      recalled: namesIn(recalled.output),
      held: namesIn(held.output),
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
    expect(namesIn(answerHook(repo, { input, now, shown }).output)).toEqual(["welcome"]);
  });

  test("puts an offer in place of a note that does not fit, and does not keep it", async () => {
    const long = "word ".repeat(2000);
    const files = { "long.md": `---\ndescription: Long.\n---\n${long}\n` };
    const { root, repo } = await loadFiles(files);
    const input = inputOf(hookPayload("UserPromptSubmit", { prompt: "z:long" }));
    const { output, shown } = answerHook(repo, { input, now });
    const offer = `<zambil-offer name="long" kind="note" reason="z" load="zambil load long --repo ${root}">Long.</zambil-offer>`;
    expect([JSON.parse(output).hookSpecificOutput.additionalContext, shown]).toEqual([offer, {}]);
  });

  test("adds a similar note once: not after its hook, a SessionStart hook, or a z:<name> of it or a part of it", async () => {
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
    const request = parseHookInput(hookPayload("UserPromptSubmit", { prompt: "z:rebase" }));
    const answered: HookRequest = request.ok ? request.value : { kind: "ignore" };
    if (!repo.ok || answered.kind !== "answer") throw new Error("no answer");
    const { input } = answered;
    const similarNotes = repo.value.notes.filter((note) => note.name === "check deploy");
    const first = answerHook(repo.value, { input, now, similarNotes });
    const again = answerHook(repo.value, { input, now, similarNotes, shown: first.shown });
    const changed = { ...first.shown, language: "an older version" };
    const afterChange = answerHook(repo.value, { input, now, similarNotes, shown: changed });
    expect({
      first: namesIn(first.output),
      shown: Object.keys(first.shown),
      again: namesIn(again.output),
      againShown: Object.keys(again.shown),
      afterChange: namesIn(afterChange.output),
    }).toEqual({
      first: ["rebase", "deploy", "language", "check deploy"],
      shown: ["rebase", "deploy", "language", offerKey("check deploy")],
      again: ["rebase"],
      againShown: ["rebase"],
      afterChange: ["rebase", "language"],
    });
  });

  test("never adds an agent at a hook, whatever its `hooks` of Claude Code name", async () => {
    const payloads = [
      hookPayload("SessionStart", { source: "startup" }),
      hookPayload("SubagentStart", {}),
      preToolUse("Read"),
    ];
    const names = await Promise.all(payloads.map((payload) => namesAt(payload)));
    const hasAgent = names.map((atHook) =>
      atHook.some((name) => name === "reviewer" || name === "listed"),
    );
    expect(hasAgent).toEqual([false, false, false]);
  });
});
