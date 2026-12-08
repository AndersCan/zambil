import { codeSpans, isInSpan } from "../properties/code-spans.ts";
import { join, posix } from "node:path";
import type { ConfigurationRepo } from "../repo/configuration-repo.ts";
import { isFile } from "../repo/is-file.ts";
import { parseWikilinkTarget } from "./parse-wikilink-target.ts";
import type { Wikilink } from "./find-wikilinks.ts";
import type { WikilinkTarget } from "./parse-wikilink-target.ts";

/** `[text](target)` links, and `![text](target)` embeds. The target is a destination, with an optional title. */
const markdownLinkPattern =
  /(?<bang>!?)\[(?<text>[^\]\n]{0,500})\]\((?<dest><[^>\n]*>|(?:[^\s()<>]|\((?:[^\s()<>]|\((?:[^\s()<>]|\([^\s()<>]*\))*\))*\))+)(?:[ \t]+(?:"[^"\n]*"|'[^'\n]*'))?\)/g;
const schemePattern = /^[a-z][a-z0-9+.-]*:/i;

/** The repo that the links resolve in, and the path of the note that holds them. */
export interface MarkdownLinkOptions {
  notePath: string;
  repo: Pick<ConfigurationRepo, "root" | "notes">;
}

function decode(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

/** A folder that Obsidian and zambil skip, such as `.trash` or `node_modules`, holds no note. */
function isSkippedPlace(path: string): boolean {
  return path.split("/").some((part) => part.startsWith(".") || part === "node_modules");
}

/** A file in a skill folder, other than its `SKILL.md`, is part of the skill, not a note. */
function isInSkillFolder(path: string, options: MarkdownLinkOptions): boolean {
  return options.repo.notes.some((note) => {
    if (note.kind !== "skill" || note.path === path) return false;
    const dir = posix.dirname(note.path);
    const folder = `${dir}/`;
    return path.startsWith(folder);
  });
}

/** The name that a link to a file with no note gives: its filename, or for a `SKILL.md` its folder. */
function nameOfPath(path: string): string {
  const base = posix.basename(path);
  return base === "SKILL.md" ? posix.basename(posix.dirname(path)) : base.slice(0, -".md".length);
}

/**
 * The note that a local Markdown destination points to, as a link target, or `undefined` when it is not a
 * link to a note. Only a relative path that ends in `.md` counts. A path that is a note resolves to that
 * note. A path that is not a note file, such as `reference.md` in a skill, gives nothing, and zambil
 * never reads it. A path with no note at all resolves by its name, as an Obsidian link does.
 */
function targetOf(dest: string, options: MarkdownLinkOptions): WikilinkTarget | undefined {
  const inner = dest.startsWith("<") && dest.endsWith(">") ? dest.slice(1, -1) : dest;
  const hash = inner.indexOf("#");
  const pathPart = hash === -1 ? inner : inner.slice(0, hash);
  const fragmentPart = hash === -1 ? "" : inner.slice(hash + 1);
  const isLocal = pathPart !== "" && !schemePattern.test(pathPart) && !pathPart.startsWith("/");
  if (!isLocal || pathPart.startsWith("//")) return undefined;
  const path = decode(pathPart);
  const fragment = decode(fragmentPart);
  if (!path.toLowerCase().endsWith(".md")) return undefined;
  const candidate = posix.normalize(posix.join(posix.dirname(options.notePath), path));
  if (candidate === ".." || candidate.startsWith("../")) return undefined;
  const lowered = candidate.toLowerCase();
  const note =
    options.repo.notes.find((known) => known.path === candidate) ??
    options.repo.notes.find((known) => known.path.toLowerCase() === lowered);
  if (note === undefined) {
    if (isSkippedPlace(candidate) || isInSkillFolder(candidate, options)) return undefined;
    if (isFile(join(options.repo.root, candidate))) return undefined;
  }
  const name = note?.name ?? nameOfPath(candidate);
  const sub = parseWikilinkTarget(fragment === "" ? "" : `#${fragment}`);
  return { text: `${name}${sub.text}`, name, subpath: sub.subpath };
}

/**
 * Finds the Markdown links to notes in one line of text, as links and embeds of the same kind as
 * `[[name]]`. A link in an inline code span is plain text. Links with a scheme, other file types and
 * files that are not notes are left out.
 */
export function findMarkdownLinks(text: string, options: MarkdownLinkOptions): Wikilink[] {
  if (!text.includes("](")) return [];
  const spans = codeSpans(text);
  const links: Wikilink[] = [];
  for (const match of text.matchAll(markdownLinkPattern)) {
    const start = match.index;
    if (isInSpan(spans, start)) continue;
    const target = targetOf(match.groups?.dest ?? "", options);
    if (target === undefined) continue;
    const kind = match.groups?.bang === "!" ? "embed" : "link";
    links.push({ kind, raw: match[0], start, end: start + match[0].length, target });
  }
  return links;
}
