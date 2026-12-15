/** How zambil treats a note: plain text, a skill the agent can load, a script it can run, or an agent. */
export type NoteKind = "note" | "skill" | "script" | "agent";

/** When a note stops being current. An unreadable `expires` value counts as expired. */
export type Expiry =
  | { kind: "never" }
  | { kind: "at"; time: Date }
  | { kind: "unreadable"; text: string };

/** Where a script note's script is, relative to the repo root, and the program that runs it. */
export interface Script {
  path: string;
  runWith?: string;
}

interface NoteFields {
  name: string;
  path: string;
  description?: string;
  aliases: string[];
  tags: string[];
  hooks: string[];
  projects: string[];
  paths: string[];
  triggers: string[];
  expiry: Expiry;
  whenExpired?: string;
  properties: Record<string, unknown>;
}

/** A plain note: text that zambil adds to the context. `values` marks a note whose headings hold values. */
export interface PlainNote extends NoteFields {
  kind: "note";
  values?: true;
}

/** A `SKILL.md` file. Its name is the name of its folder. */
export interface SkillNote extends NoteFields {
  kind: "skill";
}

/** A note with a `script` property. zambil never reads the script itself. */
export interface ScriptNote extends NoteFields {
  kind: "script";
  script: Script;
}

/**
 * A note with `agent: true`: an agent file of the agent tool. Its `hooks` belong to that tool, so the
 * list is empty here.
 */
export interface AgentNote extends NoteFields {
  kind: "agent";
}

/**
 * One Markdown note of a configuration repo. `path` is relative to the repo root and uses `/`. The text
 * of the note is not here: rendering reads it from the file when it shows the note.
 */
export type Note = PlainNote | SkillNote | ScriptNote | AgentNote;
