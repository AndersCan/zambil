/** Where a table column's text sits, from its delimiter cell: `:--` left, `:-:` center, `--:` right, `---` none. */
export type Align = "left" | "center" | "right" | "none";

/** A checkbox at the start of a list item: `[ ]` is open, any other single character is done. */
export type Task = "open" | "done" | "none";

/**
 * One item of a list. `text` is the item's raw Markdown, without the marker or the checkbox, and
 * `ordered` is whether the item's own marker is a number.
 */
export interface ListItem {
  text: string;
  depth: number;
  ordered: boolean;
  task: Task;
}

/** Whether a foldable callout starts closed (`-`), open (`+`), or cannot fold (no sign). */
export type Fold = "closed" | "open" | "none";

/** One block of a note's body, as Obsidian shows it. Text fields hold raw Markdown, not HTML. */
export type Block =
  | { kind: "heading"; level: number; text: string }
  | { kind: "paragraph"; text: string }
  | { kind: "list"; ordered: boolean; start: number; items: ListItem[] }
  | { kind: "code"; language: string; code: string }
  | { kind: "math"; tex: string }
  | { kind: "quote"; body: string }
  | { kind: "callout"; type: string; title: string; fold: Fold; body: string }
  | { kind: "table"; header: string[]; align: Align[]; rows: string[][] }
  | { kind: "rule" };

/** A block read from a list of lines, and the index of the first line after it. */
export interface BlockRead {
  block: Block;
  next: number;
}

/**
 * The address a link to a note opens, given the note's name (`parseLinkTarget` of the link), or
 * `undefined` when no note has that name.
 */
export type LinkResolver = (name: string) => string | undefined;
