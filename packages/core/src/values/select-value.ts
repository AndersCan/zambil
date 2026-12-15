import { headingKey, removeBlockId, selectSection } from "../render/select-section.ts";
import type { MarkdownLine } from "../render/scan-lines.ts";
import type { Subpath } from "../render/parse-wikilink-target.ts";

/**
 * What a link subpath finds in the lines of a values note. `value`: the one line of text under a key.
 * `invalid`: the heading is a key, but what is under it is not one line of text. `missing`: no heading
 * matches. `other`: the subpath is not a key (the whole note, a block, or a heading that holds sub-headings).
 */
export type ValueSelection =
  | { kind: "value"; text: string }
  | { kind: "invalid"; reason: string }
  | { kind: "missing" }
  | { kind: "other" };

type HeadingLine = Extract<MarkdownLine, { kind: "heading" }>;

interface ReachOptions {
  index: number;
  heading: HeadingLine;
}

/** Reads a section (its heading line first) as a value: one text line, or a reason it is not. */
function judgeSection(section: MarkdownLine[]): ValueSelection {
  const heading = section[0];
  if (heading?.kind !== "heading") return { kind: "missing" };
  const body = section.slice(1);
  if (body.some((line) => line.kind === "heading")) return { kind: "other" };
  const title = JSON.stringify(heading.title);
  if (body.some((line) => line.kind === "code")) {
    return { kind: "invalid", reason: `heading ${title} holds code; a value is one line of text` };
  }
  const texts: string[] = [];
  for (const line of body) {
    if (line.kind !== "text") continue;
    const text = removeBlockId(line.text).trim();
    if (text !== "") texts.push(text);
  }
  const [first] = texts;
  if (first === undefined) {
    return {
      kind: "invalid",
      reason: `heading ${title} has no value; a value is one line of text`,
    };
  }
  if (texts.length > 1) {
    return {
      kind: "invalid",
      reason: `heading ${title} has ${texts.length} lines; a value is one line of text`,
    };
  }
  return { kind: "value", text: first };
}

interface KeyEndOptions {
  index: number;
  level: number;
}

/** The index of the line after a heading's section, or undefined when a sub-heading sits inside it. */
function keyEnd(lines: MarkdownLine[], options: KeyEndOptions): number | undefined {
  for (let next = options.index + 1; next < lines.length; next += 1) {
    const line = lines[next];
    if (line?.kind !== "heading") continue;
    return line.level <= options.level ? next : undefined;
  }
  return lines.length;
}

/** The titles of the headings above a heading that contain it, outermost first, then its own title. */
function reachablePath(lines: MarkdownLine[], options: ReachOptions): string[] {
  const titles = [options.heading.title];
  let level = options.heading.level;
  for (let above = options.index - 1; above >= 0; above -= 1) {
    const line = lines[above];
    if (line?.kind === "heading" && line.level < level) {
      titles.unshift(line.title);
      level = line.level;
    }
  }
  return titles;
}

interface SelectsLineOptions {
  index: number;
  headings: string[];
}

/** Whether a heading path selects the section that starts at the line at `index`. */
function selectsLine(lines: MarkdownLine[], options: SelectsLineOptions): boolean {
  const section = selectSection(lines, {
    kind: "heading",
    headings: options.headings,
    text: options.headings.join("#"),
  });
  return section?.[0] === lines[options.index];
}

/** A key is reachable when its own title alone, or its full heading path, finds this very line. */
function isReachable(lines: MarkdownLine[], options: ReachOptions): boolean {
  const { index } = options;
  return (
    selectsLine(lines, { index, headings: [options.heading.title] }) ||
    selectsLine(lines, { index, headings: reachablePath(lines, options) })
  );
}

/**
 * The value that a subpath points to in the lines of a values note. Only a heading subpath can give a
 * value; a whole or block subpath gives `other`, and a heading holding sub-headings also gives `other`.
 * `invalid` carries the reason to show, and the value is kept as written.
 */
export function selectValue(lines: MarkdownLine[], subpath: Subpath): ValueSelection {
  if (subpath.kind !== "heading") return { kind: "other" };
  const section = selectSection(lines, subpath);
  if (section === undefined) return { kind: "missing" };
  return judgeSection(section);
}

/**
 * The problems of the keys of a values note, one message per key at most, in line order. A key is a
 * heading whose section holds no other heading. A key with no usable name or that a link cannot reach
 * is reported as such; otherwise its body is judged as `selectValue` judges it. A key is reachable when
 * a link to its own title alone, or to its full heading path, selects its own line.
 */
export function valuesNoteProblems(lines: MarkdownLine[]): string[] {
  const problems: string[] = [];
  for (const [index, line] of lines.entries()) {
    if (line.kind !== "heading") continue;
    const end = keyEnd(lines, { index, level: line.level });
    if (end === undefined) continue;
    const title = JSON.stringify(line.title);
    if (headingKey(line.title) === "") {
      problems.push(`heading ${title} has no name a link can use`);
      continue;
    }
    if (!isReachable(lines, { index, heading: line })) {
      problems.push(`heading ${title} cannot be reached; a link to it finds an earlier heading`);
      continue;
    }
    const judged = judgeSection(lines.slice(index, end));
    if (judged.kind === "invalid") problems.push(judged.reason);
  }
  return problems;
}
