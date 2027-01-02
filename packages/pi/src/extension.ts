import { pluginHookSource } from "@zambil/core/plugin-hook-source";

/** The first line of every extension that zambil writes. A file without it is the user's, and zambil never touches it. */
export const ZAMBIL_EXTENSION_MARKER =
  "// zambil: brings up your notes in Pi. Written by `zambil install --harness pi`; edits are overwritten.";

export interface PiExtensionOptions {
  /** The `zambil.json` file that holds the hook commands. */
  settingsPath: string;
}

/**
 * The extension source that `zambil install --harness pi` writes. It imports only Node built-ins. Pi
 * has no hook that runs before the first prompt, so zambil's `session-start` notes come with the first
 * prompt of each session, as its `before_agent_start` message, followed by the `prompt` notes. It fails
 * open: any error leaves the prompt as it was.
 */
export function piExtension(options: PiExtensionOptions): string {
  return `${ZAMBIL_EXTENSION_MARKER}
${pluginHookSource(options.settingsPath)}

const startedSessions = new Set();

function lender(ctx) {
  if (!ctx.hasUI) return async () => () => {};
  if (!process.stdin.isTTY) return undefined;
  return () =>
    new Promise((resolve) => {
      ctx.ui.custom((tui, _theme, _keys, done) => {
        tui.stop();
        resolve(() => {
          tui.start();
          tui.requestRender(true);
          done();
        });
        return { render: () => [], invalidate: () => {} };
      });
    });
}

async function notesFor(hooks, name, request, cwd, lendTerminal) {
  const commands = commandsOf(hooks, name);
  if (commands.length === 0) return { text: "", answered: true };
  // A command that does not answer (for example one that Node cannot spawn) hands over to the next one.
  for (const command of commands) {
    const stdout = await runHook(command, request, cwd, lendTerminal);
    if (stdout !== undefined) return { text: contextOf(stdout), answered: true };
  }
  return { text: "", answered: false };
}

export default function zambil(pi) {
  pi.on("before_agent_start", async (event, ctx) => {
    if (typeof event.prompt !== "string") return undefined;
    try {
      const hooks = readHooks();
      if (hooks === undefined) return undefined;
      const sessionId = ctx.sessionManager.getSessionId();
      const cwd = ctx.cwd;
      const texts = [];
      if (!startedSessions.has(sessionId)) {
        const start = await notesFor(hooks, "session-start", { v: WIRE_VERSION, hook: "session-start", sessionId, source: "startup", cwd }, cwd, lender(ctx));
        texts.push(start.text);
        // A session counts as started only once its start hook has answered, so a failed start is run again.
        if (start.answered) {
          if (startedSessions.size >= MAX_REMEMBERED) startedSessions.delete(startedSessions.values().next().value);
          startedSessions.add(sessionId);
        }
      }
      const prompt = await notesFor(hooks, "prompt", { v: WIRE_VERSION, hook: "prompt", sessionId, prompt: event.prompt, cwd }, cwd, lender(ctx));
      texts.push(prompt.text);
      const content = texts.filter((text) => text !== "").join("\\n\\n");
      if (content === "") return undefined;
      return { message: { customType: "zambil", content, display: false } };
    } catch {
      // The prompt goes on unchanged when zambil cannot answer.
      return undefined;
    }
  });
}
`;
}

/** Whether an extension file's text is one that zambil wrote, by its first line. */
export function isZambilExtension(text: string): boolean {
  return text.split("\n", 1)[0] === ZAMBIL_EXTENSION_MARKER;
}
