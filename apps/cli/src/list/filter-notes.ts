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

const unspaced =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;
const unspacedClass = "[\\p{Script=Han}\\p{Script=Hiragana}\\p{Script=Katakana}]";
const wordClass = "[\\p{L}\\p{M}\\p{N}]";

/**
 * True when the word occurs in the text with no letter, mark or digit on either side.
 * Japanese, Chinese, Thai and similar scripts do not put spaces between words, so a word with those characters matches as a plain substring.
 * Ideographs and kana next to a word do not count as part of it, so `wifi` is found in `wifi設定`.
 */
function containsWord(options: ContainsWordOptions): boolean {
  const { text, word } = options;
  if (unspaced.test(word)) return text.includes(word);
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const before = `(?<!(?!${unspacedClass})${wordClass})`;
  const after = `(?!(?!${unspacedClass})${wordClass})`;
  return new RegExp(`${before}${escaped}${after}`, "u").test(text);
}
