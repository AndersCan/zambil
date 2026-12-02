import { left, right } from "@zambil/core/either";
import { asRecord } from "@zambil/core/as-record";
import type { Either } from "@zambil/core/either";

/**
 * What zambil reads from the JSON that Claude Code sends to a hook it connects. A `plain` hook carries no
 * prompt. `source` is why a `SessionStart` runs, such as `startup` or `compact`.
 */
export type HookInput =
  | { kind: "plain"; hookEventName: "SessionStart" | "SubagentStart"; source?: string }
  | { kind: "prompt"; hookEventName: "UserPromptSubmit"; prompt: string };

/**
 * The context window that a hook adds to: the session, and the subagent when the hook runs in one. A
 * subagent starts with a context of its own, so it has its own `agentId`.
 */
export interface HookSession {
  sessionId: string;
  agentId?: string;
}

/** The input to answer, its session, and the folder where the agent works (`cwd`), when the payload names them. */
export interface HookAnswerRequest {
  kind: "answer";
  input: HookInput;
  session?: HookSession;
  folder?: string;
}

/** `ignore`: the hook is not one that zambil connects. zambil then prints nothing. */
export type HookRequest = HookAnswerRequest | { kind: "ignore" };

function unsafeParseJson(text: string): unknown {
  return JSON.parse(text);
}

function parseJson(text: string): Either<string, unknown> {
  try {
    return right(unsafeParseJson(text));
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    return left(`the input is not JSON: ${message}`);
  }
}

/** The Claude Code hooks that zambil connects, which are the only ones it reads. */
const connectedEvents = ["SessionStart", "SubagentStart", "UserPromptSubmit"] as const;

type ConnectedEvent = (typeof connectedEvents)[number];

function isConnected(hookEventName: string): hookEventName is ConnectedEvent {
  return (connectedEvents as readonly string[]).includes(hookEventName);
}

interface ReadRequestOptions {
  hookEventName: ConnectedEvent;
}

function readRequest(
  record: Record<string, unknown>,
  options: ReadRequestOptions,
): Either<string, HookAnswerRequest["input"]> {
  const { hookEventName } = options;
  if (hookEventName === "UserPromptSubmit") {
    const { prompt } = record;
    if (typeof prompt !== "string") return left("UserPromptSubmit input has no prompt");
    return right({ kind: "prompt", hookEventName, prompt });
  }
  const input: HookInput = { kind: "plain", hookEventName };
  if (typeof record.source === "string") input.source = record.source;
  return right(input);
}

function readSession(record: Record<string, unknown>): HookSession | undefined {
  const { session_id: sessionId, agent_id: agentId } = record;
  if (typeof sessionId !== "string" || sessionId === "") return undefined;
  const session: HookSession = { sessionId };
  if (typeof agentId === "string" && agentId !== "") session.agentId = agentId;
  return session;
}

/**
 * Reads the JSON that Claude Code sends on standard input. A hook that zambil does not connect, such as
 * `Stop`, is `ignore`.
 */
export function parseHookInput(text: string): Either<string, HookRequest> {
  const parsed = parseJson(text);
  if (!parsed.ok) return parsed;
  const record = asRecord(parsed.value);
  if (record === undefined) return left("the input is not a JSON object");
  const hookEventName = record.hook_event_name;
  if (typeof hookEventName !== "string") return left("the input has no hook_event_name");
  if (!isConnected(hookEventName)) return right({ kind: "ignore" });
  const input = readRequest(record, { hookEventName });
  if (!input.ok) return input;
  const answer: HookAnswerRequest = { kind: "answer", input: input.value };
  const session = readSession(record);
  if (session !== undefined) answer.session = session;
  if (typeof record.cwd === "string" && record.cwd !== "") answer.folder = record.cwd;
  return right(answer);
}
