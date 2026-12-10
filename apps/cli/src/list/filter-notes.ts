import { nameKey } from "@zambil/core/index-names";
import type { Note } from "@zambil/core/note";

/** The text and the tags to look for. Empty text and no tags keep every note. A tag has no leading `#`. */
export interface FilterNotesOptions {
  text: string;
  tags: string[];
}

function searchableText(note: Note): string {
  const text = [note.name, ...note.aliases, note.description ?? ""].join("\n");
  return nameKey(text);
}

interface HasTagOptions {
  tag: string;
}

/** As in Obsidian, a tag also finds the tags nested under it: `jira` finds `jira/web`, but not `jira-web`. */
function hasTag(note: Note, options: HasTagOptions): boolean {
  const wanted = nameKey(options.tag);
  return note.tags.some((own) => {
    const key = nameKey(own);
    return key === wanted || key.startsWith(`${wanted}/`);
  });
}

/**
 * The notes that have every tag, and each word of the text in the name, an alias or the description.
 * Both compare in any case.
 */
export function filterNotes(notes: Note[], options: FilterNotesOptions): Note[] {
  const words = nameKey(options.text)
    .split(/\s+/)
    .filter((word) => word !== "");
  const tagged = notes.filter((note) => options.tags.every((tag) => hasTag(note, { tag })));
  if (words.length === 0) return tagged;
  return tagged.filter((note) => {
    const text = searchableText(note);
    return words.every((word) => containsWord({ text, word }));
  });
}

interface ContainsWordOptions {
  text: string;
  word: string;
}

const unspacedScripts = ["Han", "Hiragana", "Katakana", "Thai", "Lao", "Khmer", "Myanmar"];
const wordClass = "[\\p{L}\\p{M}]";

/** A character class of the scripts that do not put spaces between words. `scx` (script extensions) also takes in shared marks such as the prolonged sound mark `ー`. */
function unspacedClass(): string {
  let properties = "";
  for (const script of unspacedScripts) properties += `\\p{scx=${script}}`;
  return `[${properties}]`;
}

/**
 * True when the word occurs in the text with no letter, mark or digit on either side.
 * Japanese, Chinese, Thai and similar scripts do not put spaces between words, so a word with those characters matches as a plain substring.
 * Ideographs and kana next to a word do not count as part of it, so `wifi` is found in `wifi設定`.
 */
function containsWord(options: ContainsWordOptions): boolean {
  const { text, word } = options;
  const unspaced = unspacedClass();
  if (new RegExp(unspaced, "u").test(word)) return text.includes(word);
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const before = `(?<!\\p{N}|(?!${unspaced})${wordClass})`;
  const after = `(?!\\p{N}|(?!${unspaced})${wordClass})`;
  return new RegExp(`${before}${escaped}${after}`, "u").test(text);
}
