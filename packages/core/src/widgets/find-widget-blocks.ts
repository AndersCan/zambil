import { isNever } from "../is-never.ts";
import { scanVisibleLines } from "../properties/scan-visible-lines.ts";

/** A fenced block whose language names a zambil widget, and where it sits in the note file. */
export interface WidgetBlock {
  widget: string;
  body: string;
  line: number;
  closed: boolean;
}

interface OpenBlock {
  widget: string | undefined;
  line: number;
  body: string[];
}

const widgetPrefix = "zambil-";
const fenceInfoPattern = /^ {0,3}(?:`{3,}|~{3,})(?<info>.*)$/;

/**
 * Returns the widget named by an opening fence's info string, or `undefined` when its first word is not
 * `zambil-` followed by at least one character.
 */
function widgetName(openingLine: string): string | undefined {
  const info = fenceInfoPattern.exec(openingLine)?.groups?.info ?? "";
  const word = info.trim().split(/[ \t]+/)[0] ?? "";
  if (!word.startsWith(widgetPrefix) || word.length === widgetPrefix.length) return undefined;
  return word.slice(widgetPrefix.length);
}

/**
 * Every fenced code block in a note file whose info string's first word is `zambil-` and at least one
 * more character, top to bottom. `content` is the whole file, frontmatter included.
 * Fences and `%%` comments follow `scanVisibleLines`; `body` holds the lines between the fences, and an
 * unclosed block runs to the end of the file with `closed: false`.
 */
export function findWidgetBlocks(content: string): WidgetBlock[] {
  const lines = scanVisibleLines(content);
  if (content.endsWith("\n")) lines.pop();
  const blocks: WidgetBlock[] = [];
  let current: OpenBlock | undefined;
  for (const [index, line] of lines.entries()) {
    if (line.kind === "text") continue;
    switch (line.fence) {
      case "open":
        current = { widget: widgetName(line.text), line: index + 1, body: [] };
        break;
      case "inside":
        current?.body.push(line.text);
        break;
      case "close":
        if (current?.widget !== undefined) {
          blocks.push({
            widget: current.widget,
            body: current.body.join("\n"),
            line: current.line,
            closed: true,
          });
        }
        current = undefined;
        break;
      default:
        isNever(line.fence);
    }
  }
  if (current?.widget !== undefined) {
    blocks.push({
      widget: current.widget,
      body: current.body.join("\n"),
      line: current.line,
      closed: false,
    });
  }
  return blocks;
}
