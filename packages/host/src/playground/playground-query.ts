import { isNever } from "@zambil/core/is-never";
import type { PlaygroundStep } from "../server/host-types.ts";

/** The path of the playground page. */
export const playgroundPath = "/playground";

/** The most steps one playground session holds. */
export const maxSteps = 50;

/** The most characters the prompt box takes, so a prompt cannot make the next request too long for the host. */
export const maxPromptLength = 2000;

/** The longest `playgroundHref` that a button may lead to, so the browser's next request stays under Node's header limit. */
export const maxHrefLength = 8000;

/** What a button of the playground form asks for: add a step, drop the last step, or drop every step. */
export type PlaygroundAction =
  | { kind: "add"; step: PlaygroundStep }
  | { kind: "undo" }
  | { kind: "reset" };

/** The steps so far, in order, the folder where the agent works (`undefined`: none), and the button pressed (`undefined`: none). */
export interface PlaygroundQuery {
  steps: PlaygroundStep[];
  folder: string | undefined;
  action: PlaygroundAction | undefined;
}

const promptPrefix = "prompt:";

/** The `step` parameter value for a step; a prompt is `prompt:` followed by the prompt exactly as typed. */
export function stepValue(step: PlaygroundStep): string {
  switch (step.kind) {
    case "session-start":
      return "start";
    case "compact":
      return "compact";
    case "subagent-start":
      return "subagent";
    case "prompt":
      return `${promptPrefix}${step.prompt}`;
    default:
      return isNever(step);
  }
}

/**
 * Reads a query string without its `?`, as `URLSearchParams` reads it (so `+` is a space).
 * Steps are the first `maxSteps` readable `step` values, folder is the trimmed first `cwd`, and action
 * is the first `do`, with a prompt taken from the first `prompt`. Line breaks in prompts become `\n`.
 */
export function parsePlaygroundQuery(query: string): PlaygroundQuery {
  const parameters = new URLSearchParams(query);
  return {
    steps: readSteps(parameters.getAll("step")),
    folder: readFolder(parameters.get("cwd") ?? undefined),
    action: readAction(parameters),
  };
}

function readSteps(values: string[]): PlaygroundStep[] {
  const steps: PlaygroundStep[] = [];
  for (const value of values) {
    if (steps.length >= maxSteps) {
      break;
    }
    const step = readStep(value);
    if (step !== undefined) {
      steps.push(step);
    }
  }
  return steps;
}

function readStep(value: string): PlaygroundStep | undefined {
  switch (value) {
    case "start":
      return { kind: "session-start" };
    case "compact":
      return { kind: "compact" };
    case "subagent":
      return { kind: "subagent-start" };
    default:
      break;
  }
  if (!value.startsWith(promptPrefix)) {
    return undefined;
  }
  return { kind: "prompt", prompt: normalizeLineBreaks(value.slice(promptPrefix.length)) };
}

function readFolder(value: string | undefined): string | undefined {
  const folder = value?.trim();
  return folder === undefined || folder === "" ? undefined : folder;
}

function readAction(parameters: URLSearchParams): PlaygroundAction | undefined {
  const button = parameters.get("do");
  switch (button) {
    case "start":
      return { kind: "add", step: { kind: "session-start" } };
    case "compact":
      return { kind: "add", step: { kind: "compact" } };
    case "subagent":
      return { kind: "add", step: { kind: "subagent-start" } };
    case "prompt":
      return readPromptAction(parameters.get("prompt") ?? undefined);
    case "undo":
      return { kind: "undo" };
    case "reset":
      return { kind: "reset" };
    default:
      return undefined;
  }
}

function readPromptAction(value: string | undefined): PlaygroundAction | undefined {
  if (value === undefined || value.trim() === "") {
    return undefined;
  }
  return { kind: "add", step: { kind: "prompt", prompt: normalizeLineBreaks(value) } };
}

function normalizeLineBreaks(text: string): string {
  return text.replace(/\r\n|\r/g, "\n");
}

/** A playground session to link to: its steps and its folder. */
export interface PlaygroundState {
  steps: PlaygroundStep[];
  folder: string | undefined;
}

/**
 * The URL of a playground session: `playgroundPath`, then, when there is any parameter, `?` and the
 * parameters, one `step` per step and then `cwd` when there is a folder. Steps are not capped here.
 */
export function playgroundHref(state: PlaygroundState): string {
  const parameters = new URLSearchParams();
  for (const step of state.steps) {
    parameters.append("step", stepValue(step));
  }
  if (state.folder !== undefined) {
    parameters.append("cwd", state.folder);
  }
  const query = parameters.toString();
  return query === "" ? playgroundPath : `${playgroundPath}?${query}`;
}
