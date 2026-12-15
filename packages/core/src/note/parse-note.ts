import type { AgentNote, Expiry, Note, PlainNote } from "./note.ts";
import type { KnownProperties, PropertyReading } from "../properties/read-properties.ts";
import type { NoteProblem, ProblemSeverity } from "./note-problem.ts";
import { hasUnclosedComment } from "../properties/scan-visible-lines.ts";
import { findInlineTags } from "../properties/find-inline-tags.ts";
import { isScopePath } from "../scope/applies-in-place.ts";
import { isRemoteId } from "../scope/remote-id.ts";
import type { NoteFile } from "./note-file.ts";
import { parseExpires } from "../expiry/parse-expires.ts";
import { parseFrontmatter } from "../properties/parse-frontmatter.ts";
import { posix } from "node:path";
import { readProperties } from "../properties/read-properties.ts";
import { splitFrontmatter } from "../properties/split-frontmatter.ts";

/** The file that the text came from. */
export interface ParseNoteOptions {
  file: NoteFile;
}

/** A note and the problems that its own file has. Problems across notes, such as duplicates, are not here. */
export interface ParsedNote {
  note: Note;
  problems: NoteProblem[];
}

interface Finding {
  severity: ProblemSeverity;
  message: string;
}

interface KindOptions {
  file: NoteFile;
  known: KnownProperties;
  findings: Finding[];
}

const unlinkableCharacters = /[[\]#^|]/;
const expiresLine = /(?:^|[{,])[ \t]*["']?expires["']?[ \t]*:(?<text>[^\n]*)$/m;

interface ExpiryOptions {
  frontmatter: string | undefined;
  properties: Record<string, unknown> | undefined;
  known: KnownProperties;
}

function expiryMessage(expiry: Expiry, options: ExpiryOptions): string | undefined {
  if (expiry.kind !== "unreadable") return undefined;
  if (options.properties === undefined) {
    return "the note has `expires`, but its frontmatter does not parse, so it counts as expired";
  }
  const forms = "write 2026-11-28 or 2026-11-28T09:30";
  return `\`expires\` is not a date: ${JSON.stringify(expiry.text)}; ${forms}. The note counts as expired`;
}

function readExpiry(options: ExpiryOptions): Expiry {
  const { properties, known } = options;
  if (properties === undefined) {
    const line = expiresLine.exec(options.frontmatter ?? "")?.groups?.text;
    return line === undefined ? { kind: "never" } : { kind: "unreadable", text: line.trim() };
  }
  const raw = properties.expires;
  const hasWrongShape = known.expires === undefined && raw !== undefined && raw !== null;
  if (hasWrongShape) return { kind: "unreadable", text: JSON.stringify(raw) };
  return parseExpires(known.expires);
}

function uniqueTags(tags: string[]): string[] {
  const seen = new Set<string>();
  const unique: string[] = [];
  for (const tag of tags) {
    const key = tag.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(tag);
  }
  return unique;
}

function scriptPath(options: KindOptions): string | undefined {
  const script = options.known.script ?? "";
  const resolved = posix.normalize(posix.join(posix.dirname(options.file.path), script));
  const isOutside = posix.isAbsolute(script) || resolved === ".." || resolved.startsWith("../");
  return isOutside ? undefined : resolved;
}

function skillFindings(plain: PlainNote, options: KindOptions): void {
  const { known, findings } = options;
  if (known.name !== undefined && known.name !== plain.name) {
    const message = `\`name\` is "${known.name}", but a skill takes its folder name: "${plain.name}"`;
    findings.push({ severity: "error", message });
  }
  if (known.script !== undefined) {
    findings.push({
      severity: "error",
      message: "a skill cannot have `script`; describe its scripts in SKILL.md",
    });
  }
  // Any other value is the `agent` field of Claude Code, for a skill with `context: fork`.
  if (known.agent === "true") {
    findings.push({ severity: "error", message: "a skill cannot have `agent: true`" });
  }
  if (plain.description === undefined) {
    const message = "a skill needs a `description`, so that the agent knows when to load it";
    findings.push({ severity: "warning", message });
  }
}

function runWithFindings(options: KindOptions): void {
  const { known, findings } = options;
  if (known.script !== undefined || known.runWith === undefined) return;
  findings.push({ severity: "warning", message: "`run-with` has no effect without `script`" });
}

function asAgent(plain: PlainNote, options: KindOptions): AgentNote {
  const { known, findings } = options;
  if (known.name !== undefined && known.name !== plain.name) {
    const message = `\`name\` is "${known.name}", but an agent takes its filename: "${plain.name}"`;
    findings.push({ severity: "error", message });
  }
  if (known.script !== undefined) {
    findings.push({ severity: "error", message: "an agent cannot have `script`" });
  }
  runWithFindings(options);
  if (plain.description === undefined) {
    const message = "an agent needs a `description`, so that the main agent knows when to start it";
    findings.push({ severity: "warning", message });
  }
  return { ...plain, kind: "agent" };
}

function withKind(plain: PlainNote, options: KindOptions): Note {
  const { known, findings } = options;
  if (options.file.kind === "skill") {
    skillFindings(plain, options);
    return { ...plain, kind: "skill" };
  }
  if (known.agent === "true") return asAgent(plain, options);
  if (known.agent !== undefined && known.agent !== "false") {
    findings.push({ severity: "error", message: "`agent` must be true or false" });
    return plain;
  }
  if (known.script === undefined) {
    runWithFindings(options);
    return plain;
  }
  const path = scriptPath(options);
  if (path === undefined) {
    const script = JSON.stringify(known.script);
    const message = `\`script\` is ${script}, but it must be a path inside the repo, relative to the folder of the note`;
    findings.push({ severity: "error", message });
    return plain;
  }
  const script = known.runWith === undefined ? { path } : { path, runWith: known.runWith };
  return { ...plain, kind: "script", script };
}

/** A plain note with `values: true` holds a value under each heading; any other kind keeps its kind and gets an error. */
function withValues(note: Note, options: KindOptions): Note {
  const { known, findings } = options;
  if (known.values === undefined || known.values === "false") return note;
  if (known.values !== "true") {
    findings.push({ severity: "error", message: "`values` must be true or false" });
    return note;
  }
  if (note.kind !== "note") {
    const message = `\`values: true\` works only in a plain note, so zambil ignores it in this ${note.kind}`;
    findings.push({ severity: "error", message });
    return note;
  }
  return { ...note, values: true };
}

function propertyFindings(plain: PlainNote, options: KindOptions): void {
  const { known, findings } = options;
  if (known.whenExpired !== undefined && plain.expiry.kind === "never") {
    findings.push({
      severity: "warning",
      message: "`when-expired` has no effect without `expires`",
    });
  }
  for (const path of known.paths) {
    if (isScopePath(path)) continue;
    findings.push({
      severity: "warning",
      message: `\`paths\` holds "${path}", but each path must be a full path or start with ~/. The path matches no folder, so the note applies only through its other paths or projects`,
    });
  }
  for (const project of known.projects) {
    const pathLike = project.includes("/") && !isRemoteId(project);
    if (!pathLike) continue;
    findings.push({
      severity: "warning",
      message: `\`projects\` holds "${project}", but a project is the name of a repo or a folder, or a remote as owner/name, so it matches no project. Put a path in \`paths\``,
    });
  }
  for (const name of [plain.name, ...known.aliases]) {
    if (!unlinkableCharacters.test(name)) continue;
    findings.push({
      severity: "warning",
      message: `Obsidian cannot link to "${name}": it has #, ^, [, ] or |`,
    });
  }
}

interface ReadOptions {
  file: NoteFile;
}

function isMapping(property: unknown): boolean {
  return typeof property === "object" && property !== null && !Array.isArray(property);
}

/**
 * In an agent file, `hooks` and `tools` belong to the agent tool, so zambil does not read them. So does
 * a `hooks` map in a `SKILL.md`.
 */
function readOwnProperties(
  properties: Record<string, unknown>,
  options: ReadOptions,
): PropertyReading {
  const isHarnessHooks = options.file.kind === "skill" && isMapping(properties.hooks);
  const own = isHarnessHooks ? { ...properties, hooks: undefined } : properties;
  const reading = readProperties(own);
  const isAgent = options.file.kind === "note" && reading.known.agent === "true";
  return isAgent ? readProperties({ ...own, hooks: undefined }) : reading;
}

/**
 * Reads one note file. The note always comes back, so that a broken note still has a name. Each
 * property with the wrong shape is left out and reported.
 */
export function parseNote(text: string, options: ParseNoteOptions): ParsedNote {
  const { file } = options;
  const findings: Finding[] = [];
  const split = splitFrontmatter(text);
  const parsed = split.frontmatter === undefined ? undefined : parseFrontmatter(split.frontmatter);
  if (parsed?.ok === false) findings.push({ severity: "error", message: parsed.error });
  const parsedProperties = parsed?.ok === false ? undefined : (parsed?.value ?? {});
  const properties = parsedProperties ?? {};
  const reading = readOwnProperties(properties, { file });
  for (const message of reading.problems) findings.push({ severity: "error", message });
  const known = reading.known;

  const plain: PlainNote = {
    kind: "note",
    name: file.name,
    path: file.path,
    aliases: known.aliases,
    tags: uniqueTags([...known.tags, ...findInlineTags(split.content)]),
    hooks: known.hooks,
    projects: known.projects,
    paths: known.paths,
    triggers: known.triggers,
    expiry: readExpiry({ frontmatter: split.frontmatter, properties: parsedProperties, known }),
    properties,
  };
  if (known.description !== undefined) plain.description = known.description;
  if (known.whenExpired !== undefined) plain.whenExpired = known.whenExpired;

  const expiryOptions = { frontmatter: split.frontmatter, properties: parsedProperties, known };
  const message = expiryMessage(plain.expiry, expiryOptions);
  if (message !== undefined) findings.push({ severity: "error", message });
  const kindOptions = { file, known, findings };
  propertyFindings(plain, kindOptions);
  if (hasUnclosedComment(split.content)) {
    const message =
      "A `%%` opens an Obsidian comment that is never closed, so it hides the rest of the note";
    findings.push({ severity: "warning", message });
  }
  const note = withValues(withKind(plain, kindOptions), kindOptions);
  const problems = findings.map((finding) => ({ ...finding, path: file.path }));
  return { note, problems };
}
