import { describeLink, oneLineDescription } from "./describe-link.ts";
import { dirname, join } from "node:path";
import { escapeTags, noteBlock, valueTag } from "../tags/note-tags.ts";
import { findValue } from "../values/find-value.ts";
import type { ValueLines } from "../values/find-value.ts";
import type { ExpiredMode, TargetLookup } from "./find-target.ts";
import type { Note, ScriptNote } from "../note/note.ts";
import { removeBlockId, sectionKey } from "./select-section.ts";
import type { RenderWording } from "./render-wording.ts";
import type { ConfigurationRepo } from "../repo/configuration-repo.ts";
import { expiredPhrase } from "./describe-expiry.ts";
import { findTarget } from "./find-target.ts";
import { hasFileLink } from "./find-markdown-links.ts";
import { inNote, linksInLine } from "../links/links-in-line.ts";
import { formatMoment } from "./describe-expiry.ts";
import { filesOf } from "../repo/load-repo.ts";
import { isNever } from "../is-never.ts";
import type { MarkdownLine } from "./scan-lines.ts";
import { nameKey } from "../repo/index-names.ts";
import { parseTargetInRepo, parseWikilinkTarget } from "./parse-wikilink-target.ts";
import { quoteArgument } from "../quote-argument.ts";
import type { RenderContext } from "./describe-link.ts";
import type { Wikilink } from "./find-wikilinks.ts";
import type { WikilinkTarget } from "./parse-wikilink-target.ts";

/**
 * What to show, the clock, the wording of the agent tool, whether to read an expired note anyway, and
 * why the note is in the context, which each block gives in its tag.
 */
export interface RenderNoteOptions {
  target: string;
  now: Date;
  wording: RenderWording;
  expired?: ExpiredMode;
  reason?: string;
}

/** `shown`: the content is in the text. `expired`: a warning stands in its place. `unresolved`: no such note or part. */
export type RenderStatus = "shown" | "expired" | "unresolved";

/** The text for the agent, and what it holds. */
export interface RenderedNote {
  status: RenderStatus;
  text: string;
}

interface TrailEntry {
  key: string;
  label: string;
}

interface EmbedContext extends RenderContext {
  trail: TrailEntry[];
  reason: string | undefined;
  /** The lines of the values notes read so far in this rendering. */
  values: ValueLines;
}

interface BlockOptions {
  target: WikilinkTarget;
  context: EmbedContext;
}

function updateSentence(note: Note): string {
  if (note.whenExpired === undefined) return "";
  return "If its when-expired note says how to update it, follow it and save the result. Save any other change, or a new `expires` date, only when the user asks for it.";
}

interface CannotShowOptions {
  reason: string;
}

function cannotShow(subject: string, options: CannotShowOptions): string {
  return escapeTags(`Warning: zambil cannot show ${subject}, because ${options.reason}.`);
}

interface WrapOptions extends BlockOptions {
  parts: string[];
}

function wrap(note: Note, options: WrapOptions): string {
  const body: string[] = [];
  for (const part of options.parts) {
    if (part !== "") body.push(part);
  }
  const { subpath } = options.target;
  const section = subpath.kind === "whole" ? undefined : subpath.text;
  const { reason } = options.context;
  const attributes = { name: note.name, kind: note.kind, reason, section };
  return noteBlock(body.join("\n\n"), { attributes });
}

interface LeadOptions extends BlockOptions {
  lead: string;
}

function whenExpiredSentence(note: Note, options: LeadOptions): string {
  if (note.whenExpired === undefined) return "";
  const target = parseWikilinkTarget(note.whenExpired);
  const link = describeLink(target, { context: options.context });
  return `${options.lead} ${link}`;
}

function descriptionLine(note: Note): string {
  return note.description === undefined ? "" : `Description: ${oneLineDescription(note)}`;
}

function expiredBlock(note: Note, options: BlockOptions): string {
  const readAnyway = options.context.wording.openExpired(options.target.text);
  const head = [
    descriptionLine(note),
    `Warning: this note ${expiredPhrase(note)}, so its content can be out of date. It is not shown here.`,
    whenExpiredSentence(note, { ...options, lead: "To update or verify it, read" }),
    `You can skip this note. ${readAnyway}`,
    updateSentence(note),
  ];
  return wrap(note, { ...options, parts: [escapeTags(joinLines(head))] });
}

function joinLines(lines: string[]): string {
  const kept: string[] = [];
  for (const line of lines) {
    if (line !== "") kept.push(line);
  }
  return kept.join("\n");
}

function verifySentence(note: Note, options: BlockOptions): string {
  const lead =
    note.expiry.kind === "at"
      ? `This note is current until ${formatMoment(note.expiry.time)}, but it can be wrong before that date. To verify its claims, read`
      : "This note can be wrong. To verify its claims, read";
  return whenExpiredSentence(note, { ...options, lead });
}

function readAnywayLines(note: Note, options: BlockOptions): string[] {
  return [
    `Warning: this note ${expiredPhrase(note)}, so its content can be out of date. It is shown because you chose to read it anyway.`,
    whenExpiredSentence(note, { ...options, lead: "To update or verify it, read" }),
    updateSentence(note),
  ];
}

function scriptSentence(note: ScriptNote, options: BlockOptions): string {
  const path = join(options.context.repo.root, note.script.path);
  if (!filesOf(options.context.repo).isFile(path)) {
    return `Warning: no file is at ${path}, so the script cannot run.`;
  }
  const quoted = quoteArgument(path);
  const command = note.script.runWith === undefined ? quoted : `${note.script.runWith} ${quoted}`;
  return `The script is ${path}. Run it with \`${command}\`.`;
}

/** The folder that the paths in a note start from: for a skill, and for a note that links to a file by such a path. */
function folderSentence(note: Note, options: ShownOptions): string {
  const { repo } = options.context;
  const linksToFile = options.lookup.lines.some((line) => {
    const isCode = line.kind === "code" || (line.kind === "text" && line.isIndentedCode === true);
    return !isCode && hasFileLink(line.text, { notePath: note.path, repo });
  });
  if (note.kind !== "skill" && !linksToFile) return "";
  const folder = dirname(join(repo.root, note.path));
  return `Paths in it are relative to ${folder}.`;
}

function kindLine(note: Note, options: ShownOptions): string {
  const folder = folderSentence(note, options);
  return note.kind === "script" ? joinLines([scriptSentence(note, options), folder]) : folder;
}

interface EmbedOptions {
  note: Note;
  context: EmbedContext;
}

function renderEmbed(link: Wikilink, options: EmbedOptions): string {
  const { note, context } = options;
  const target = inNote(link.target, { note });
  const lookup = findTarget(target, {
    repo: context.repo,
    now: context.now,
    expired: "warn",
    suggest: "none",
  });
  return renderLookup(lookup, { target, context, subject: link.raw });
}

interface ContentOptions {
  lines: MarkdownLine[];
  context: EmbedContext;
}

interface RenderedContent {
  text: string;
  links: WikilinkTarget[];
}

function renderContent(note: Note, options: ContentOptions): RenderedContent {
  const output: string[] = [];
  const links = new Map<string, WikilinkTarget>();
  for (const line of options.lines) {
    if (line.kind === "code") {
      output.push(escapeTags(line.text));
      continue;
    }
    const source = removeBlockId(line.text);
    let text = "";
    let cursor = 0;
    const found = linksInLine(source, { notePath: note.path, repo: options.context.repo });
    for (const link of found) {
      text += escapeTags(source.slice(cursor, link.start));
      cursor = link.end;
      if (link.kind === "embed") {
        const rest = source.slice(link.end);
        const before = text.trim() === "" ? "" : "\n";
        const after = rest.trim() === "" ? "" : "\n";
        const embedded = renderEmbed(link, { note, context: options.context });
        const lead = text.trimEnd();
        text = `${lead}${before}${embedded}${after}`;
        cursor += rest.length - rest.trimStart().length;
        continue;
      }
      const target = inNote(link.target, { note });
      const { repo, now, values } = options.context;
      const lookedUp = findValue(target, { repo, now, cache: values });
      if (lookedUp.kind === "value") {
        text += valueTag(lookedUp.text, { from: target.text });
        continue;
      }
      text += escapeTags(link.raw);
      const key = nameKey(target.text);
      if (!links.has(key)) links.set(key, target);
    }
    output.push(text + escapeTags(source.slice(cursor)));
  }
  const text = output
    .join("\n")
    .replace(/^(?:[ \t]*\n)+/, "")
    .trimEnd();
  return { text, links: [...links.values()] };
}

function linksSection(links: WikilinkTarget[], options: BlockOptions): string {
  if (links.length === 0) return "";
  const lines = ["Links:"];
  const { context } = options;
  const { values } = context;
  for (const target of links) lines.push(`- ${describeLink(target, { context, values })}`);
  return escapeTags(lines.join("\n"));
}

interface ShownOptions extends BlockOptions {
  lookup: Extract<TargetLookup, { kind: "found" }>;
}

function shownBlock(note: Note, options: ShownOptions): string {
  const { lookup } = options;
  const entry = { key: trailKey(note, options), label: trailLabel(note, options) };
  const context = { ...options.context, trail: [...options.context.trail, entry] };
  const inner = { ...options, context };
  const head = [descriptionLine(note)];
  if (lookup.expiry === "expired") head.push(...readAnywayLines(note, inner));
  else head.push(verifySentence(note, inner));
  head.push(kindLine(note, inner));
  const content = renderContent(note, { lines: lookup.lines, context });
  const links = linksSection(content.links, inner);
  return wrap(note, { ...inner, parts: [escapeTags(joinLines(head)), content.text, links] });
}

function trailKey(note: Note, options: BlockOptions): string {
  const { subpath } = options.target;
  return `${nameKey(note.name)}${sectionKey(subpath)}`;
}

function trailLabel(note: Note, options: BlockOptions): string {
  const { subpath } = options.target;
  return subpath.kind === "whole" ? note.name : `${note.name}${subpath.text}`;
}

interface LookupOptions extends BlockOptions {
  subject: string;
}

function renderLookup(lookup: TargetLookup, options: LookupOptions): string {
  switch (lookup.kind) {
    case "unresolved":
      return cannotShow(options.subject, { reason: lookup.reason });
    case "expired":
      return expiredBlock(lookup.note, options);
    case "found": {
      const key = trailKey(lookup.note, options);
      const isCycle = options.context.trail.some((entry) => entry.key === key);
      if (!isCycle) return shownBlock(lookup.note, { ...options, lookup });
      const labels = options.context.trail.map((entry) => entry.label);
      const path = [...labels, trailLabel(lookup.note, options)].join(" > ");
      return cannotShow(options.subject, { reason: `it embeds itself: ${path}` });
    }
    default:
      return isNever(lookup);
  }
}

/**
 * Turns a link target, such as `deploy`, `deploy#Steps` or `deploy#^intro`, into the text an agent
 * gets. Embeds are filled in, links bring in only a name and a description, and an expired note gets a
 * warning in place of its content unless `expired` is `show`. A script note gives how to run the script,
 * never its source.
 */
export function renderNote(
  repo: Pick<ConfigurationRepo, "root" | "names" | "notes">,
  options: RenderNoteOptions,
): RenderedNote {
  const target = parseTargetInRepo(options.target, repo);
  const { now, wording, reason } = options;
  const context = { repo, now, wording, reason, trail: [], values: new Map() };
  const expired = options.expired ?? "warn";
  const lookup = findTarget(target, { repo, now: options.now, expired, suggest: "closest" });
  const subject = JSON.stringify(target.text);
  const text = renderLookup(lookup, { target, context, subject });
  switch (lookup.kind) {
    case "found":
      return { status: "shown", text };
    case "expired":
      return { status: "expired", text };
    case "unresolved":
      return { status: "unresolved", text };
    default:
      return isNever(lookup);
  }
}
