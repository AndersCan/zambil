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
 * A trimmed log holds it nearer the start, and the lines after it are new. `undefined` when the log
 * lost the marked line: the caller decides where to go on from.
 */
function resumeAt(bytes: Uint8Array, mark: Mark): number | undefined {
  const { end, line } = mark;
  if (end === 0) return 0;
  if (asBuffer(bytes.subarray(end - line.length, end)).equals(line)) return end;
  const found = asBuffer(bytes).lastIndexOf(line);
  const isLineStart = found === 0 || bytes[found - 1] === newline;
  if (isLineStart) return found + line.length;
  return undefined;
}

/** Whether the log can be there although its size cannot be read, for example in a folder without permission. */
function isUnreadable(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code !== "ENOENT";
}

/**
 * Looks at the size of the log every `intervalMs` and calls `onEntries` with the whole lines added since
 * the last look. Lines from before the watch started are not reported, nor is a line still being written.
 * After an unreadable look, when the mark is gone or the log was missing at the last look, the log is read from its start
 * and only lines from the watch's start on are reported.
 * Returns the function that stops the watch.
 */
export function watchUsage(path: string, options: WatchUsageOptions): () => void {
  const files = options.files ?? unsafeWatchFiles;
  const startedAt = Date.now();
  let mark: Mark | undefined;
  let hasMissed = false;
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
    if (size === undefined) {
      hasMissed = true;
      return;
    }
    const isUnchanged = mark !== undefined && size === mark.end;
    if (isUnchanged && !hasMissed) return;
    const read = await currentBytes();
    // The log is there and the read failed: keep the mark, or the next look reports the old lines again.
    if (read === undefined && size > 0) {
      hasMissed = true;
      return;
    }
    const bytes = read ?? new Uint8Array();
    const wasMissed = hasMissed;
    hasMissed = false;
    const end = wholeEnd(bytes);
    if (mark === undefined && !wasMissed) {
      mark = markAt(bytes, { end });
      return;
    }
    const resumed = mark === undefined ? undefined : resumeAt(bytes, mark);
    // No place to go on from after a missed read: read the whole log, and keep only the lines of this run.
    // A mark at 0 is a log that was missing at the last look: after a missed read it holds no place either.
    const isFromStart = wasMissed && (resumed === undefined || mark?.end === 0);
    const start = resumed ?? (isFromStart ? 0 : end);
    mark = markAt(bytes, { end: Math.max(start, end) });
    const text = new TextDecoder().decode(bytes.subarray(start, mark.end));
    const entries = parseUsageLines(text).filter(
      (entry) => !isFromStart || Date.parse(entry.at) >= startedAt,
    );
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
