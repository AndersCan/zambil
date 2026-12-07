import type { Block, BlockRead, Fold } from "./block.ts";
import type { VisibleLine } from "@zambil/core/scan-visible-lines";

/** Where to start reading: the index of the first line. */
export interface ReadQuoteOptions {
  start: number;
}

const quoteMarker = /^ {0,3}>/;
const calloutHead = /^\[!(?<type>[\w-]+)\](?<sign>[-+]?)(?<title>.*)$/;

/**
 * Reads a block quote or a callout starting at `lines[options.start]`, or `undefined` when that line is not a
 * `text` line starting with up to 3 spaces and `>`. Check `kind` before reading a callout's `type`, `title`
 * or `fold`.
 */
export function readQuote(
  lines: readonly VisibleLine[],
  options: ReadQuoteOptions,
): BlockRead | undefined {
  const contents: string[] = [];
  let next = options.start;
  if (options.start < 0) return undefined;
  for (const line of lines.slice(options.start)) {
    const content = quoteContent(line);
    if (content === undefined) break;
    contents.push(content);
    next += 1;
  }
  if (contents.length === 0) return undefined;
  return { block: quoteBlock(contents), next };
}

function quoteContent(line: VisibleLine | undefined): string | undefined {
  if (line?.kind !== "text" || !quoteMarker.test(line.text)) return undefined;
  const rest = line.text.replace(quoteMarker, "");
  return rest.startsWith(" ") ? rest.slice(1) : rest;
}

function quoteBlock(contents: readonly string[]): Block {
  const [head = "", ...tail] = contents;
  const match = calloutHead.exec(head)?.groups;
  if (match === undefined) return { kind: "quote", body: contents.join("\n") };
  const type = (match.type ?? "").toLowerCase();
  const title = (match.title ?? "").trim();
  return {
    kind: "callout",
    type,
    title: title === "" ? capitalize(type) : title,
    fold: foldOf(match.sign ?? ""),
    body: tail.join("\n"),
  };
}

function capitalize(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1);
}

function foldOf(sign: string): Fold {
  if (sign === "-") return "closed";
  if (sign === "+") return "open";
  return "none";
}
