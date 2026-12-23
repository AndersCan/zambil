import type { Note } from "../note/note.ts";
import { oneLineDescription } from "../render/describe-link.ts";

// A `<` that ends a line can open a tag on the next one, so it is escaped too.
const tagStart = /<(?=[\s/]*(?:zambil-|$))/gi;

/** Text of a note, or text that quotes one, in which no zambil tag can close or open a block. */
export function escapeTags(text: string): string {
  return text.replace(tagStart, "&lt;");
}

function escapeAttribute(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll("\r", "&#13;")
    .replaceAll("\n", "&#10;");
}

/** The attributes of a tag, in order. One without a value is left out. */
export type TagAttributes = Record<string, string | undefined>;

function openTag(tag: string, attributes: TagAttributes): string {
  let open = `<${tag}`;
  for (const [name, value] of Object.entries(attributes)) {
    if (value !== undefined) open += ` ${name}="${escapeAttribute(value)}"`;
  }
  return `${open}>`;
}

/** The tags of a block. */
export interface NoteBlockOptions {
  attributes: TagAttributes;
}

/** One block of content. The body is escaped already, because it can hold the blocks of embedded notes. */
export function noteBlock(body: string, options: NoteBlockOptions): string {
  return `${openTag("zambil-note", options.attributes)}\n${body}\n</zambil-note>`;
}

/** Why the note is offered, and the command that prints its content. */
export interface NoteOfferOptions {
  name: string;
  reason: string;
  load: string;
  /** A sentence to tell the agent before the description, such as to load the note now. */
  request?: string;
  /** Leaves out the description, for a place with no room for it. */
  omitDescription?: boolean;
}

/** The offer of a note: its description and how to load it, never its content. */
export function noteOffer(note: Note | undefined, options: NoteOfferOptions): string {
  const { name, reason, load, request, omitDescription } = options;
  const open = openTag("zambil-offer", { name, kind: note?.kind, reason, load });
  const lead = request === undefined ? "" : `${escapeTags(request)} `;
  const isDescribed = note !== undefined && omitDescription !== true;
  const description = isDescribed ? escapeTags(oneLineDescription(note)) : "";
  const text = `${lead}${description}`.trimEnd();
  return `${open}${text}</zambil-offer>`;
}

/** Where a value comes from: the resolved link target, `<note name or alias as written>#<subpath>`, such as `models#workhorse`. */
export interface ValueTagOptions {
  from: string;
}

/** A value that a link brings in, inline, between tags that name the link it came from. */
export function valueTag(value: string, options: ValueTagOptions): string {
  return `${openTag("zambil-value", { from: options.from })}${escapeTags(value)}</zambil-value>`;
}
