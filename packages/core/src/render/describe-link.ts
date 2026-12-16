import type { ConfigurationRepo } from "../repo/configuration-repo.ts";
import { expiredPhrase } from "./describe-expiry.ts";
import { findTarget } from "./find-target.ts";
import { findValue } from "../values/find-value.ts";
import type { ValueLines } from "../values/find-value.ts";
import { isNever } from "../is-never.ts";
import type { Note } from "../note/note.ts";
import { parseWikilinkTarget } from "./parse-wikilink-target.ts";
import type { RenderWording } from "./render-wording.ts";
import type { WikilinkTarget } from "./parse-wikilink-target.ts";

/** What every part of a rendering needs: the repo, the clock and the wording of the agent tool. */
export interface RenderContext {
  repo: Pick<ConfigurationRepo, "files" | "root" | "names" | "notes">;
  now: Date;
  wording: RenderWording;
}

/** `follow` also describes the when-expired note of an expired note. `stop` only names it, so a chain ends. */
export type WhenExpiredDepth = "follow" | "stop";

/** The context to describe a link in, and how far to follow when-expired notes. */
export interface DescribeLinkOptions {
  context: RenderContext;
  depth?: WhenExpiredDepth;
  /** The lines of the values notes that the rendering read already. */
  values?: ValueLines;
}

export function oneLineDescription(note: Note): string {
  const description = note.description?.replaceAll(/\s*\n\s*/g, " ");
  return description ?? "It has no description.";
}

function kindLabel(note: Note): string {
  switch (note.kind) {
    case "note":
      return "";
    case "skill":
      return " (skill)";
    case "script":
      return " (script)";
    case "agent":
      return " (agent)";
    default:
      return isNever(note);
  }
}

/** Escapes the control characters, C1 controls and line or paragraph separators as `\uXXXX`, so the line stays one line. */
function escapeControls(text: string): string {
  return Array.from(text, (char) => {
    const code = char.charCodeAt(0);
    const control =
      code < 0x20 || (code >= 0x7f && code <= 0x9f) || code === 0x2028 || code === 0x2029;
    return control ? `\\u${code.toString(16).padStart(4, "0")}` : char;
  }).join("");
}

/**
 * What a `[[link]]` brings in: the name and description of the note and how to open it, never its
 * content. An expired note gets a warning, the name of its when-expired note and how to read it anyway.
 * Control characters in it are escaped.
 */
export function describeLink(target: WikilinkTarget, options: DescribeLinkOptions): string {
  return escapeControls(describeLinkText(target, options));
}

function describeLinkText(target: WikilinkTarget, options: DescribeLinkOptions): string {
  const { repo, now, wording } = options.context;
  const link = `[[${target.text}]]`;
  const lookedUp = findValue(target, { repo, now, cache: options.values ?? new Map() });
  if (lookedUp.kind === "invalid") return `${link}: Warning: ${lookedUp.reason}.`;
  const lookup = findTarget(target, { repo, now, expired: "warn", suggest: "none" });
  switch (lookup.kind) {
    case "unresolved":
      return `${link}: Warning: ${lookup.reason}.`;
    case "found": {
      const { note } = lookup;
      const label = kindLabel(note);
      const description = oneLineDescription(note);
      const open = wording.openNote(target.text);
      return `${link}${label}: ${description} ${open}`;
    }
    case "expired": {
      const { note } = lookup;
      const sentences = [`${link}${kindLabel(note)}: ${oneLineDescription(note)}`];
      sentences.push(`Warning: it ${expiredPhrase(note)}, so it can be out of date.`);
      if (note.whenExpired !== undefined && options.depth !== "stop") {
        const whenExpired = parseWikilinkTarget(note.whenExpired);
        const described = describeLink(whenExpired, { context: options.context, depth: "stop" });
        sentences.push(`To update or verify it, read ${described}`);
      }
      sentences.push(wording.openExpired(target.text));
      return sentences.join(" ");
    }
    default:
      return isNever(lookup);
  }
}
