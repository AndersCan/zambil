import type { Command, CommandRunOptions, ExitCode } from "../command.ts";
import { noteSize, type NoteSize } from "@zambil/core/note-size";
import { parseCommandArgs, repoOptionHelp, sharedOptions } from "../parse-command-args.ts";
import { readUsage, usageLogPath } from "../usage/usage-log.ts";
import { summarizeUsage, usageRows } from "@zambil/core/summarize-usage";
import type { ConfigurationRepo } from "@zambil/core/configuration-repo";
import { loadWording } from "../load/load-wording.ts";
import type { Note } from "@zambil/core/note";
import { openRepo } from "../open-repo.ts";
import { renderNote } from "@zambil/core/render-note";
import type { RenderWording } from "@zambil/core/render-wording";
import { statsText } from "./stats-text.ts";

/** The repo, the clock and the agent tool's words that `zambil load` would print a note with. */
export interface LoadedSizeOptions {
  repo: ConfigurationRepo;
  now: Date;
  wording: RenderWording;
}

/** The size of what `zambil load <name> --expired` prints for the note: what the agent reads when it loads it. */
export function loadedSize(note: Note, options: LoadedSizeOptions): NoteSize {
  const { repo, now, wording } = options;
  return noteSize(renderNote(repo, { target: note.name, now, wording, expired: "show" }).text);
}

async function runStats(options: CommandRunOptions): Promise<ExitCode> {
  const { output } = options;
  const parsed = parseCommandArgs({ args: options.args, options: sharedOptions });
  if (!parsed.ok) {
    output.error(`${parsed.error}\n${statsCommand.usage}\n`);
    return 2;
  }
  const repoFlag = parsed.value.values.repo;
  const repo = openRepo({ flag: repoFlag, config: options.config, files: options.files });
  if (!repo.ok) {
    output.error(`${repo.error}\n`);
    return 2;
  }
  const { now } = options;
  const wording = loadWording({ repo: repoFlag === undefined ? undefined : repo.value.root });
  const entries = await readUsage(usageLogPath(options.config.environment));
  const usage = summarizeUsage(entries, { root: repo.value.root });
  const loaded = repo.value;
  function sizeOf(note: Note): NoteSize {
    return loadedSize(note, { repo: loaded, now, wording });
  }
  const rows = usageRows(repo.value.notes, { usage, sizeOf });
  output.write(statsText(rows, { now }));
  return 0;
}

/** `zambil stats`: how often each note reached the agent, and why, the most recently used first. */
export const statsCommand: Command = {
  summary: "Show how often each note reached the agent, the most recently used first.",
  usage: "Usage: zambil stats [--repo <path>]",
  details: [
    "USES counts the times a note's content reached the agent: `zambil load`, a `z:<name>` in a prompt, or a hook the note names. OFFERS counts the times a match offered it.",
    "WORDS and TOKENS are the size of what `zambil load` prints for the note. TOKENS is an estimate: one token for each four characters.",
    "zambil keeps the log in $XDG_CACHE_HOME/zambil/usage.jsonl or ~/.cache/zambil/usage.jsonl, on this machine only. Past 1 MiB, the log keeps only its newest half.",
  ].join("\n"),
  options: [repoOptionHelp],
  run: runStats,
};
