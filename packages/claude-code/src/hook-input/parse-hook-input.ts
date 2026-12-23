import type { HookInput, HookName, HookRequest } from "@zambil/core/harness";
import { left, right } from "@zambil/core/either";
import { asRecord } from "@zambil/core/as-record";
import type { Either } from "@zambil/core/either";
import { nameOf } from "../hook-names/hook-names.ts";
import { describeError } from "@zambil/core/describe-error";
function unsafeParseJson(text: string): unknown {
  return JSON.parse(text);
}

function parseJson(text: string): Either<string, unknown> {
  try {
    return right(unsafeParseJson(text));
  } catch (error: unknown) {
    const message = describeError(error);
    return left(`the input is not JSON: ${message}`);
  }
}

interface ReadInputOptions {
  hook: HookName;
  hookEvent: string;
}

function readInput(
  record: Record<string, unknown>,
  options: ReadInputOptions,
): Either<string, HookInput> {
  const { hook, hookEvent } = options;
  if (hook === "prompt") {
    const { prompt } = record;
    if (typeof prompt !== "string") return left(`${hookEvent} input has no prompt`);
    return right({ kind: "prompt", hook, prompt });
  }
  const input: HookInput = { kind: "plain", hook };
  if (typeof record.source === "string") input.source = record.source;
  return right(input);
}

function readSession(record: Record<string, unknown>): HookRequest["session"] {
  const { session_id: sessionId, agent_id: agentId } = record;
  if (typeof sessionId !== "string" || sessionId === "") return undefined;
  const session: { sessionId: string; agentId?: string } = { sessionId };
  if (typeof agentId === "string" && agentId !== "") session.agentId = agentId;
  return session;
}

/**
 * Reads the JSON that Claude Code sends on standard input, in zambil's terms. A hook event that zambil
 * does not connect, such as `Stop`, gives `undefined`.
 */
export function parseHookInput(text: string): Either<string, HookRequest | undefined> {
  const parsed = parseJson(text);
  if (!parsed.ok) return parsed;
  const record = asRecord(parsed.value);
  if (record === undefined) return left("the input is not a JSON object");
  const hookEvent = record.hook_event_name;
  if (typeof hookEvent !== "string") return left("the input has no hook_event_name");
  const hook = nameOf(hookEvent);
  if (hook === undefined) return right(undefined);
  const input = readInput(record, { hook, hookEvent });
  if (!input.ok) return input;
  const request: HookRequest = { input: input.value };
  const session = readSession(record);
  if (session !== undefined) request.session = session;
  if (typeof record.cwd === "string" && record.cwd !== "") request.folder = record.cwd;
  return right(request);
}
