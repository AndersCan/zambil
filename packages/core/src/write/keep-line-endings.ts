import { isNever } from "../is-never.ts";
import { lineDiff } from "./line-diff.ts";

type LineEnding = "\r\n" | "\n";

/** A line without its ending. Only a last line can have no ending. */
interface Line {
  text: string;
  ending: LineEnding | undefined;
}

/** The text that is there now, whose line endings to keep. */
export interface KeepLineEndingsOptions {
  before: string;
}

function linesOf(text: string): Line[] {
  const lines: Line[] = [];
  for (const [line] of text.matchAll(/[^\n]*\n|[^\n]+$/g)) {
    if (line.endsWith("\r\n")) lines.push({ text: line.slice(0, -2), ending: "\r\n" });
    else if (line.endsWith("\n")) lines.push({ text: line.slice(0, -1), ending: "\n" });
    else lines.push({ text: line, ending: undefined });
  }
  return lines;
}

/** The other lines to compare with. */
interface CompareOptions {
  after: Line[];
}

/** How many lines the two texts share from the start. */
function sharedStart(before: Line[], options: CompareOptions): number {
  let count = 0;
  for (const [index, line] of before.entries()) {
    if (line.text !== options.after[index]?.text) break;
    count += 1;
  }
  return count;
}

function diffText(lines: Line[]): string {
  const ended = lines.map((line) => `${line.text}\n`);
  return ended.join("");
}

function endingsOf(lines: Line[]): (LineEnding | undefined)[] {
  return lines.map((line) => line.ending);
}

/** For each line of `after`, the ending of the line of `before` that it is or takes the place of. */
function matchedEndings(before: Line[], options: CompareOptions): (LineEnding | undefined)[] {
  const start = sharedStart(before, options);
  const oldRest = before.slice(start);
  const newRest = options.after.slice(start);
  const end = sharedStart(oldRest.toReversed(), { after: newRest.toReversed() });
  const oldMiddle = oldRest.slice(0, oldRest.length - end);
  const newMiddle = newRest.slice(0, newRest.length - end);
  const endings = endingsOf(before.slice(0, start));
  const oldEndings = endingsOf(oldMiddle);
  let removed: (LineEnding | undefined)[] = [];
  let added = 0;
  function closeChange(): void {
    for (let index = 0; index < added; index += 1) endings.push(removed[index]);
    removed = [];
    added = 0;
  }
  for (const { kind } of lineDiff(diffText(oldMiddle), { after: diffText(newMiddle) })) {
    switch (kind) {
      case "added":
        added += 1;
        break;
      case "removed":
        removed.push(oldEndings.shift());
        break;
      case "same":
        closeChange();
        endings.push(oldEndings.shift());
        break;
      default:
        isNever(kind);
    }
  }
  closeChange();
  return [...endings, ...endingsOf(oldRest.slice(oldRest.length - end))];
}

/**
 * The new text with the line endings of the text that is there now. A line that did not change keeps its
 * ending, and a changed line keeps the ending of the line it replaces. An added line takes the ending of the
 * line above it, or below it at the start. In a text with both endings, where one change covers more
 * lines than `lineDiff` compares, the lines in it are matched by their place.
 */
export function keepLineEndings(after: string, options: KeepLineEndingsOptions): string {
  const before = linesOf(options.before);
  const lines = linesOf(after);
  const kinds = new Set(endingsOf(before));
  const isMixed = kinds.has("\r\n") && kinds.has("\n");
  const endings = isMixed
    ? matchedEndings(before, { after: lines })
    : endingsOf(before.slice(0, 1));
  let above = endings.find((ending) => ending !== undefined) ?? "\n";
  let kept = "";
  for (const [index, line] of lines.entries()) {
    above = endings[index] ?? above;
    kept += line.ending === undefined ? line.text : line.text + above;
  }
  return kept;
}
