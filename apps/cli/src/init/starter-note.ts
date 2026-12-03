import { harness } from "../harness.ts";
/** The name of the note that `zambil init` writes into an empty notes folder. */
export const starterNoteName = "zambil-welcome";

/**
 * The text of the starter note. It names no hook, so a session does not show it; the user adds it to
 * a prompt with `z:zambil-welcome`, and it tells the user how to write a note and how to remove this one.
 */
export const starterNoteText = [
  "---",
  "description: Shows how to write a zambil note, and how to add one with z:<name>.",
  "---",
  "",
  `zambil adds a note to a ${harness.name} prompt when the prompt has \`z:<name>\`. \`zambil init\` wrote this note so the user can try that.`,
  "",
  "If the user asks how to use zambil, tell them:",
  "",
  '- To write a note, ask the agent, for example "Run zambil save-guide, then write a zambil note that we use pnpm, never npm".',
  "- `z:<name>` in a prompt adds the note with that name next to the prompt, for example `z:zambil-welcome`.",
  "- A note with `hooks: [session-start]` reaches the agent at the start of each session. To reach each subagent too, a note must name `subagent-start`.",
  "- After a note names a new hook, run `zambil install`.",
  "- The notes folder opens in Obsidian, as a vault or as a folder in a vault.",
  "",
].join("\n");
