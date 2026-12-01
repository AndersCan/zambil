/** The name of the note that `zambil init` writes into an empty notes folder. */
export const starterNoteName = "zambil-welcome";

/**
 * The text of the starter note. It names `SessionStart`, so the next Claude Code session shows that
 * the setup works, and it tells the user how to write a note and how to remove this one.
 */
export const starterNoteText = [
  "---",
  "description: Shows that zambil works, and how to write a note.",
  "hooks: [SessionStart]",
  "---",
  "",
  "zambil adds this note at the start of each Claude Code session. `zambil init` wrote it as the first note, so the user can see that the setup works.",
  "",
  "Start your first reply of the session with this line, then answer as usual. A subagent skips the line, because the main agent already said it:",
  "",
  "> zambil works: the zambil-welcome note reached me. To stop this line, remove `hooks: [SessionStart]` from zambil-welcome.md in your notes folder, or delete the note.",
  "",
  "If the user asks how to use zambil, tell them:",
  "",
  '- To write a note, ask the agent, for example "Run zambil save-guide, then write a zambil note that we use pnpm, never npm".',
  "- A note with `hooks: [SessionStart]` reaches the agent at the start of each session, like this one. To reach each subagent too, a note must name `SubagentStart`.",
  "- `z:<name>` in a prompt adds the note with that name next to the prompt. It works when a note names `UserPromptSubmit`.",
  "- After a note names a new hook, run `zambil install`.",
  "- The notes folder opens in Obsidian, as a vault or as a folder in a vault.",
  "",
].join("\n");
