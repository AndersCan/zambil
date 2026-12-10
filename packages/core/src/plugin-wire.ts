import type { HookInput, HookName, HookRequest, WriteOutputOptions } from "./harness.ts";
import { left, right } from "./either.ts";
import { asRecord } from "./as-record.ts";
import type { Either } from "./either.ts";
import { isHookName } from "./is-hook-name.ts";

/**
 * The version of the JSON that a plugin sends to `zambil hook` and that `zambil hook` writes back. The
 * OpenCode and Pi plugins share it.
 */
export const wireVersion = 1;

function parseJson(text: string): Either<string, unknown> {
  try {
    return right(JSON.parse(text));
  } catch (error: unknown) {
    return left(`the input is not JSON: ${String(error)}`);
  }
}

function readHookInput(record: Record<string, unknown>, hook: HookName): Either<string, HookInput> {
  if (hook === "prompt") {
    const { prompt } = record;
    if (typeof prompt !== "string") return left("prompt input has no prompt");
    return right({ kind: "prompt", hook, prompt });
  }
  const input: HookInput = { kind: "plain", hook };
  if (typeof record.source === "string") input.source = record.source;
  return right(input);
}

function readSession(record: Record<string, unknown>): HookRequest["session"] {
  const { sessionId, agentId } = record;
  if (typeof sessionId !== "string" || sessionId === "") return undefined;
  const session: { sessionId: string; agentId?: string } = { sessionId };
  if (typeof agentId === "string" && agentId !== "") session.agentId = agentId;
  return session;
}

/** The options of `readPluginInput`. `installHint` is the command that the message names when the plugin is older than this zambil. */
export interface ReadPluginInputOptions {
  installHint: string;
}

/**
 * Reads the JSON that a plugin sends on standard input, in zambil's terms. A `hook` that zambil does
 * not connect gives `undefined`.
 */
export function readPluginInput(
  text: string,
  options: ReadPluginInputOptions,
): Either<string, HookRequest | undefined> {
  const { installHint } = options;
  const parsed = parseJson(text);
  if (!parsed.ok) return parsed;
  const record = asRecord(parsed.value);
  if (record === undefined) return left("the input is not a JSON object");
  if (record.v !== wireVersion) {
    return left(
      `the plugin sends wire version ${String(record.v)}, and this zambil reads ${wireVersion}. Run ${installHint}.`,
    );
  }
  const { hook } = record;
  if (typeof hook !== "string" || !isHookName(hook)) return right(undefined);
  const input = readHookInput(record, hook);
  if (!input.ok) return input;
  const request: HookRequest = { input: input.value };
  const session = readSession(record);
  if (session !== undefined) request.session = session;
  if (typeof record.cwd === "string" && record.cwd !== "") request.folder = record.cwd;
  return right(request);
}

/** The JSON that a plugin reads back. It is empty when there is nothing to say. */
export function writeWireOutput(options: WriteOutputOptions): string {
  const { context, systemMessage = "" } = options.result;
  if (context === "" && systemMessage === "") return "";
  const output: Record<string, unknown> = { v: wireVersion, context };
  if (systemMessage !== "") output.systemMessage = systemMessage;
  return JSON.stringify(output);
}
