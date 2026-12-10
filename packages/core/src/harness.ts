import type { Either } from "./either.ts";
/**
 * zambil's own hook names, as a note writes them in `hooks`. A harness connects each one to its own
 * hook event. `prompt` is always connected, so a note needs no name for it.
 */
export const hookNames = ["session-start", "prompt", "subagent-start"] as const;

export type HookName = (typeof hookNames)[number];

/**
 * What zambil reads from a hook call, in zambil's terms. A `plain` hook carries no prompt. `source` is
 * why a `session-start` runs, such as `startup` or `compact`.
 */
export type HookInput =
  | { kind: "plain"; hook: "session-start" | "subagent-start"; source?: string }
  | { kind: "prompt"; hook: "prompt"; prompt: string };

/**
 * The context window that a hook adds to: the session, and the subagent when the hook runs in one. A
 * subagent starts with a context of its own, so it has its own `agentId`.
 */
export interface HookSession {
  sessionId: string;
  agentId?: string;
}

/** The input to answer, its session, and the folder where the agent works, when the harness names them. */
export interface HookRequest {
  input: HookInput;
  session?: HookSession;
  folder?: string;
}

/** What zambil adds to the context at a hook, and a message for the user, such as a warning about the setup. */
export interface HookResult {
  context: string;
  systemMessage?: string;
}

/** What zambil writes at a hook: the result, and the hook call that it answers. */
export interface WriteOutputOptions {
  result: HookResult;
  input: HookInput;
}

/** A harness's settings as parsed JSON. zambil reads and changes only what its `connect` and `disconnect` change. */
export type HarnessSettings = Record<string, unknown>;

/**
 * The hooks that the settings connect, with the command lines of their handlers. A key is a zambil hook
 * name, or, for a handler at an event that has no zambil name (one an older zambil left), the harness's
 * own event name, so that `zambil doctor` can still report it.
 */
export type ConnectedHooks = Record<string, string[]>;

/**
 * Where a harness finds its files: the home folder, `XDG_CONFIG_HOME`, and the environment variables
 * that are set and not empty.
 */
export interface HarnessEnvironment {
  home: string;
  configHome?: string;
  variables: Readonly<Record<string, string>>;
}

/** A file that a harness needs next to its settings, such as a plugin that runs the hooks. */
export interface HarnessFile {
  /** What the file is, for a message, such as `plugin`. */
  noun: string;
  path: string;
  /** The text that zambil writes now. */
  text: string;
  /** Whether a text is one that zambil wrote, so that zambil may replace or remove it. */
  isZambils(text: string): boolean;
}

/** A file that an earlier version of zambil wrote for a harness. Install and uninstall remove it. */
export interface OldHarnessFile {
  /** What the file is, for a message, such as `the zambil-save skill`. */
  name: string;
  path: string;
  /** Whether a text is one that zambil wrote. Any other text is the user's, so the file stays. */
  isZambils(text: string): boolean;
}

/**
 * An adapter between zambil and one agent program (a harness). The engine of zambil knows only the
 * names above. A harness reads its own hook calls into them, writes the result in its own format, and
 * connects its hook events to them in its own settings.
 */
export interface Harness {
  /** The value of `--harness` that picks this harness. */
  id: string;
  /** The harness's name, for a message. */
  name: string;
  /** The settings file where its hooks go. */
  settingsPath(environment: HarnessEnvironment): string;
  /** Whether zambil owns the settings file, so that uninstall deletes it when nothing is left in it. */
  ownsSettingsFile: boolean;
  /** The files that zambil writes next to the settings and keeps up to date. */
  files(environment: HarnessEnvironment): HarnessFile[];
  /** The files that an earlier version of zambil wrote, which install and uninstall remove. */
  oldFiles(environment: HarnessEnvironment): OldHarnessFile[];
  /** Whether the harness shows `systemMessage` to the user. */
  showsMessage: boolean;
  /** Whether the harness adds the `session-start` notes at the first prompt, as it cannot add them earlier. */
  startsAtFirstPrompt: boolean;
  /** The zambil hook names that this harness connects. A note that names another one gets a warning. */
  hooks: readonly HookName[];
  /** Reads a hook call. `undefined` for a hook event that this harness connects to no zambil hook. */
  readInput(raw: string): Either<string, HookRequest | undefined>;
  /** The text the harness reads from a hook. It is empty when there is nothing to say. */
  writeOutput(options: WriteOutputOptions): string;
  /** The zambil hook name of one of the harness's own hook events, or `undefined` for any other name. */
  zambilNameOf(hookEvent: string): HookName | undefined;
  /** The settings with one handler, running `command`, at each named hook, and none at the other hooks. */
  connect(
    settings: HarnessSettings,
    options: { hooks: readonly HookName[]; command: string },
  ): Either<string, HarnessSettings>;
  /** The settings without any handler that runs `command`'s zambil program. Every other setting stays. */
  disconnect(settings: HarnessSettings): Either<string, HarnessSettings>;
  /** The hooks that the settings connect, with the command lines of their handlers. */
  report(settings: HarnessSettings): Either<string, ConnectedHooks>;
}
