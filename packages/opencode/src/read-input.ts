import type { HookInput, HookName, HookRequest } from "@zambil/core/harness";
import { left, right } from "@zambil/core/either";
import { asRecord } from "@zambil/core/as-record";
import type { Either } from "@zambil/core/either";
import { isHookName } from "@zambil/core/is-hook-name";

/** The version of the JSON that the plugin sends to `zambil hook` and that `zambil hook` writes back. */
export const wireVersion = 1;

function parseJson(text: string): Either<string, unknown> {
  try {
    return right(JSON.parse(text));
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    return left(`the input is not JSON: ${message}`);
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

/**
 * Reads the JSON that the plugin sends on standard input, in zambil's terms. A `hook` that zambil does
 * not connect gives `undefined`.
 */
export function readInput(text: string): Either<string, HookRequest | undefined> {
  const parsed = parseJson(text);
  if (!parsed.ok) return parsed;
  const record = asRecord(parsed.value);
  if (record === undefined) return left("the input is not a JSON object");
  if (record.v !== wireVersion) {
    return left(
      `the plugin sends wire version ${String(record.v)}, and this zambil reads ${wireVersion}. Run zambil install --harness opencode.`,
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
