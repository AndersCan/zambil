import { readUsage, type UsageLogFiles, usageLogPath } from "./usage-log.ts";
import { watchUsage, type WatchUsageFiles } from "./watch-usage.ts";
import { loadedSize } from "../stats/stats-command.ts";
import type { RenderWording } from "@zambil/core/render-wording";
import type { SizeOfOptions, UsageSource } from "@zambil/host/host-types";
import type { Note } from "@zambil/core/note";
import type { NoteSize } from "@zambil/core/note-size";
import type { UserEnvironment } from "@zambil/core/locate-repo";

/** How often the host looks for new lines in the usage log. */
export const usageWatchMs = 500;

/** Where the cache folder is, the agent tool's words, and how the log is read; the real disk when not given. */
export interface HostUsageOptions {
  environment: UserEnvironment;
  wording: RenderWording;
  logFiles?: UsageLogFiles;
  watchFiles?: WatchUsageFiles;
}

/** The usage log as `zambil host` reads it: the same log and sizes as `zambil stats`. */
export function hostUsage(options: HostUsageOptions): UsageSource {
  const { wording } = options;
  function sizeOf(note: Note, sizeOptions: SizeOfOptions): NoteSize {
    return loadedSize(note, { repo: sizeOptions.repo, now: new Date(), wording });
  }
  const path = usageLogPath(options.environment);
  const logOptions = options.logFiles === undefined ? {} : { files: options.logFiles };
  const watchOptions = options.watchFiles === undefined ? {} : { files: options.watchFiles };
  return {
    read: () => readUsage(path, logOptions),
    watch: (onEntries) =>
      watchUsage(path, { onEntries, intervalMs: usageWatchMs, ...watchOptions }),
    sizeOf,
  };
}
