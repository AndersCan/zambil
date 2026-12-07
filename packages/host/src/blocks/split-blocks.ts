import type { Block, BlockRead } from "./block.ts";
import { headingOf, isRule } from "./line-kind.ts";
import { readList } from "./read-list.ts";
import { readQuote } from "./read-quote.ts";
import { readTable } from "./read-table.ts";
import type { VisibleLine } from "@zambil/core/scan-visible-lines";

interface StartOptions {
  start: number;
}

const trailingBlockId = / \^[A-Za-z0-9-]+$/;
const fenceCharacters = /^[`~]+/;
const mathDelimiter = "$$";

/**
 * Splits a note's body, as `scanVisibleLines` gives it, into blocks, top to bottom. Text lines lose a
 * trailing block id first, so a line holding only an id is blank. Code lines are kept as written.
 */
export function splitBlocks(lines: readonly VisibleLine[]): Block[] {
  const visible = lines.map(withoutBlockId);
  const blocks: Block[] = [];
  let skipUntil = 0;
  for (const [index] of visible.entries()) {
    if (index < skipUntil) continue;
    const read = readBlockAt(visible, { start: index });
    if (read === undefined) continue;
    blocks.push(read.block);
    skipUntil = read.next;
  }
  return blocks;
}

function withoutBlockId(line: VisibleLine): VisibleLine {
  if (line.kind !== "text") return line;
  return { kind: "text", text: line.text.replace(trailingBlockId, "") };
}

function readBlockAt(lines: readonly VisibleLine[], options: StartOptions): BlockRead | undefined {
  const line = lines[options.start];
  if (line === undefined) return undefined;
  if (line.kind === "code") {
    return line.fence === "open" ? readCode(lines, options) : undefined;
  }
  if (line.text.trim() === "") return undefined;
  return readMath(lines, options) ?? readStructure(lines, options) ?? readParagraph(lines, options);
}

function readCode(lines: readonly VisibleLine[], options: StartOptions): BlockRead {
  const language = languageOf(lines[options.start]?.text ?? "");
  const code: string[] = [];
  let next = options.start + 1;
  for (const line of lines.slice(options.start + 1)) {
    next += 1;
    if (line.kind === "code" && line.fence === "close") break;
    code.push(line.text);
  }
  return { block: { kind: "code", language, code: code.join("\n") }, next };
}

function languageOf(fenceLine: string): string {
  const info = fenceLine.trim().replace(fenceCharacters, "").trim();
  return info.split(/\s+/)[0] ?? "";
}

function readMath(lines: readonly VisibleLine[], options: StartOptions): BlockRead | undefined {
  const line = lines[options.start];
  if (line?.kind !== "text") return undefined;
  const inline = inlineMathTex(line.text);
  if (inline !== undefined) {
    return { block: { kind: "math", tex: inline }, next: options.start + 1 };
  }
  if (!isMathDelimiter(line.text)) return undefined;
  const tex: string[] = [];
  let next = options.start + 1;
  for (const current of lines.slice(options.start + 1)) {
    next += 1;
    if (current.kind === "text" && isMathDelimiter(current.text)) break;
    tex.push(current.text);
  }
  return { block: { kind: "math", tex: tex.join("\n") }, next };
}

function isMathDelimiter(text: string): boolean {
  return text.trim() === mathDelimiter;
}

function inlineMathTex(text: string): string | undefined {
  const trimmed = text.trim();
  const isWrapped = trimmed.startsWith(mathDelimiter) && trimmed.endsWith(mathDelimiter);
  if (trimmed.length < 4 || !isWrapped) return undefined;
  const tex = trimmed.slice(mathDelimiter.length, -mathDelimiter.length);
  if (tex.includes(mathDelimiter)) return undefined;
  return tex.trim();
}

function readStructure(
  lines: readonly VisibleLine[],
  options: StartOptions,
): BlockRead | undefined {
  const line = lines[options.start];
  if (line?.kind !== "text") return undefined;
  const heading = headingOf(line.text);
  if (heading !== undefined) {
    const block: Block = { kind: "heading", level: heading.level, text: heading.text };
    return { block, next: options.start + 1 };
  }
  if (isRule(line.text)) return { block: { kind: "rule" }, next: options.start + 1 };
  return readQuote(lines, options) ?? readList(lines, options) ?? readTable(lines, options);
}

function readParagraph(lines: readonly VisibleLine[], options: StartOptions): BlockRead {
  const parts: string[] = [];
  let next = options.start;
  do {
    parts.push(lines[next]?.text.trim() ?? "");
    next += 1;
  } while (continuesParagraph(lines, { start: next }));
  return { block: { kind: "paragraph", text: parts.join("\n") }, next };
}

function continuesParagraph(lines: readonly VisibleLine[], options: StartOptions): boolean {
  const line = lines[options.start];
  if (line?.kind !== "text" || line.text.trim() === "") return false;
  if (isMathDelimiter(line.text) || inlineMathTex(line.text) !== undefined) return false;
  if (headingOf(line.text) !== undefined || isRule(line.text)) return false;
  return readQuote(lines, options) === undefined && readList(lines, options) === undefined;
}
