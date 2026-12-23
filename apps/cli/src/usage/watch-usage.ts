import { readFile, stat } from "node:fs/promises";
import { parseUsageLines } from "@zambil/core/usage-entry";
import type { UsageEntry } from "@zambil/core/usage-entry";
import { wrap } from "@zambil/core/either";

/** How the watch reads the log. A test passes a fake. */
export interface WatchUsageFiles {
  /** The size of a file in bytes. */
  size: (path: string) => Promise<number>;
  readBytes: (path: string) => Promise<Uint8Array>;
}

async function unsafeFileSize(path: string): Promise<number> {
  return (await stat(path)).size;
}

function unsafeReadBytes(path: string): Promise<Uint8Array> {
  return readFile(path);
}

/** The real files. */
export const unsafeWatchFiles: WatchUsageFiles = {
  size: unsafeFileSize,
  readBytes: unsafeReadBytes,
};

/** What to call with new entries, how often to look, and how to read the log; the real disk when not given. */
export interface WatchUsageOptions {
  onEntries: (entries: readonly UsageEntry[]) => void;
  intervalMs: number;
  files?: WatchUsageFiles;
}

const newline = 0x0a;

/** Where the reported lines end, and the last of them with its newline: empty at the start of the log. */
interface Mark {
  end: number;
  line: Uint8Array;
}

function asBuffer(bytes: Uint8Array): Buffer {
  return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}

/** Just past the last newline of `bytes`: where its whole lines end. */
function wholeEnd(bytes: Uint8Array): number {
  return bytes.lastIndexOf(newline) + 1;
}

/** Where the mark goes: 0, or just past a newline. */
interface MarkAtOptions {
  end: number;
}

/** The mark at `end` in `bytes`. */
function markAt(bytes: Uint8Array, options: MarkAtOptions): Mark {
  const { end } = options;
  if (end === 0) return { end, line: new Uint8Array() };
  const start = bytes.subarray(0, end - 1).lastIndexOf(newline) + 1;
  return { end, line: bytes.slice(start, end) };
}

/**
 * Where the lines not yet reported start. A log that only grew still holds the marked line at the mark.
 * A trimmed log holds it nearer the start, and the lines after it are new. A log that lost it goes on
 * from its end.
 */
function resumeAt(bytes: Uint8Array, mark: Mark): number {
  const { end, line } = mark;
  if (end === 0) return 0;
  if (asBuffer(bytes.subarray(end - line.length, end)).equals(line)) return end;
  const found = asBuffer(bytes).lastIndexOf(line);
  const isLineStart = found === 0 || bytes[found - 1] === newline;
  if (isLineStart) return found + line.length;
  return wholeEnd(bytes);
}

/** Whether the log can be there although its size cannot be read, for example in a folder without permission. */
function isUnreadable(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code !== "ENOENT";
}

/**
 * Looks at the size of the log every `intervalMs` and calls `onEntries` with the whole lines added since
 * the last look. Lines that were there when the watch started are not reported, and neither is a line
 * still being written. A trimmed log is read from just after the last line reported. A missing log
 * counts as empty. Returns the function that stops the watch.
 */
export function watchUsage(path: string, options: WatchUsageOptions): () => void {
  const files = options.files ?? unsafeWatchFiles;
  let mark: Mark | undefined;
  let isBusy = false;

  /** 0 for a missing log, and `undefined` for one that cannot be read now. */
  async function currentSize(): Promise<number | undefined> {
    const size = await wrap(files.size(path));
    if (size.ok) return size.value;
    return isUnreadable(size.error) ? undefined : 0;
  }

  async function currentBytes(): Promise<Uint8Array | undefined> {
    const bytes = await wrap(files.readBytes(path));
    return bytes.ok ? bytes.value : undefined;
  }

  async function look(): Promise<void> {
    const size = await currentSize();
    if (size === undefined) return;
    if (mark !== undefined && size === mark.end) return;
    const read = await currentBytes();
    // The log is there and the read failed: keep the mark, or the next look reports the old lines again.
    if (read === undefined && size > 0) return;
    const bytes = read ?? new Uint8Array();
    const end = wholeEnd(bytes);
    if (mark === undefined) {
      mark = markAt(bytes, { end });
      return;
    }
    const start = resumeAt(bytes, mark);
    mark = markAt(bytes, { end: Math.max(start, end) });
    const entries = parseUsageLines(new TextDecoder().decode(bytes.subarray(start, mark.end)));
    if (entries.length > 0) options.onEntries(entries);
  }

  function tick(): void {
    if (isBusy) return;
    isBusy = true;
    void look().finally(() => {
      isBusy = false;
    });
  }

  tick();
  const timer = setInterval(tick, options.intervalMs);
  return () => {
    clearInterval(timer);
  };
}
