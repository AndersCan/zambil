import type { HookName } from "../harness.ts";
import { isHookName } from "../is-hook-name.ts";

/**
 * Why a note reached the agent: `load` (the agent ran `zambil load`), `named` (the prompt named it with
 * `z:<name>`), `hook` (the note names the hook in `hooks`) or `offer` (a match offered its description).
 */
export type UsageReason = "load" | "named" | "hook" | "offer";

/** Every reason, in the order that counts and lists show them. */
export const usageReasons: readonly UsageReason[] = ["load", "named", "hook", "offer"];

/**
 * One time a note reached the agent: when (an ISO time from `Date.prototype.toISOString`), the absolute
 * root of its configuration repo as the CLI resolved it, the note's name, why, and the hook during which
 * it happened: a `prompt` hook can give `named` and `offer` entries. A `load` has no hook.
 */
export interface UsageEntry {
  at: string;
  repo: string;
  note: string;
  reason: UsageReason;
  hook?: HookName;
}

/** The usage log text for `entries`: one JSON line per entry, each ending in `\n`; no entries gives `""`. */
export function formatUsageLines(entries: readonly UsageEntry[]): string {
  let text = "";
  for (const entry of entries) {
    const line: UsageEntry = {
      at: entry.at,
      repo: entry.repo,
      note: entry.note,
      reason: entry.reason,
    };
    if (entry.hook !== undefined) {
      line.hook = entry.hook;
    }
    text += `${JSON.stringify(line)}\n`;
  }
  return text;
}

/** The entries of a usage log text, in line order. Lines that are not valid entries are skipped, never an error. */
export function parseUsageLines(text: string): UsageEntry[] {
  const entries: UsageEntry[] = [];
  for (const rawLine of text.split("\n")) {
    const line = rawLine.endsWith("\r") ? rawLine.slice(0, -1) : rawLine;
    const entry = entryFromValue(parseJsonLine(line));
    if (entry !== undefined) {
      entries.push(entry);
    }
  }
  return entries;
}

function parseJsonLine(line: string): unknown {
  try {
    return JSON.parse(line);
  } catch {
    return undefined;
  }
}

function entryFromValue(value: unknown): UsageEntry | undefined {
  if (!isRecord(value)) {
    return undefined;
  }
  const { at, repo, note, reason, hook } = value;
  if (!isIsoTimeText(at) || typeof repo !== "string") {
    return undefined;
  }
  if (typeof note !== "string" || note === "") {
    return undefined;
  }
  if (!isUsageReason(reason)) {
    return undefined;
  }
  const entry: UsageEntry = { at, repo, note, reason };
  if (hook !== undefined) {
    if (!isHookValue(hook)) {
      return undefined;
    }
    entry.hook = hook;
  }
  return entry;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isIsoTimeText(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-/.test(value)) {
    return false;
  }
  const time = new Date(value);
  return !Number.isNaN(time.getTime()) && time.toISOString() === value;
}

function isUsageReason(value: unknown): value is UsageReason {
  return usageReasons.some((reason) => reason === value);
}

function isHookValue(value: unknown): value is HookName {
  return typeof value === "string" && isHookName(value);
}
