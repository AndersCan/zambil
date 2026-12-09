import { checkRepoCanBeSaved, rememberRepo } from "../user-config/remember-repo.ts";
import type { Command, CommandRunOptions, ExitCode } from "../command.ts";
import { createNotesFolder, folderState } from "./notes-folder.ts";
import { harness, harnessOf, parseHarnessId } from "../harness.ts";
import { harnessOption, harnessOptionHelp, parseCommandArgs } from "../parse-command-args.ts";
import { join, relative } from "node:path";
import type { CliConfig } from "../config.ts";
import type { Either } from "@zambil/core/either";
import { findObsidianVault } from "./obsidian-vault.ts";
import { findOnPath } from "../install/find-on-path.ts";
import type { FolderState } from "./notes-folder.ts";
import { isNever } from "@zambil/core/is-never";
import { left } from "@zambil/core/either";
import { linkHint } from "../install/link-hint.ts";
import { loadRepo } from "@zambil/core/load-repo";
import { locateRepo } from "@zambil/core/locate-repo";
import type { ProblemLevel } from "../install/report-problems.ts";
import { reportProblems } from "../install/report-problems.ts";
import { right } from "@zambil/core/either";
import { savedRepoPath } from "../user-config/user-config-file.ts";
import { setUpHarness } from "../install/set-up-harness.ts";
import { sharedOptions } from "../parse-command-args.ts";
import { starterNoteName } from "./starter-note.ts";

const initOptions = {
  ...sharedOptions,
  ...harnessOption,
  offline: { type: "boolean" },
} as const;

const otherFolderHint = "To keep the notes in another folder, run zambil init <folder>.\n";

/** The folder name in the home folder when the user names no folder and zambil knows no repo. */
const defaultFolderName = "zambil-notes";

/** `given` when the user named the folder, `known` when zambil already knew it, `default` otherwise. */
type FolderSource = "given" | "known" | "default";

interface NotesFolder {
  root: string;
  source: FolderSource;
}

interface ChooseFolderOptions {
  config: CliConfig;
}

function chooseFolder(
  given: string | undefined,
  options: ChooseFolderOptions,
): Either<string, NotesFolder> {
  const { environment } = options.config;
  if (given !== undefined) {
    const located = locateRepo({ flag: given, environment });
    if (!located.ok) return left("The notes folder needs a path, but it is empty.");
    return right({ root: located.value.root, source: "given" });
  }
  const saved = savedRepoPath(environment);
  if (saved !== undefined) return right({ root: saved, source: "known" });
  const known = locateRepo({ environment });
  if (known.ok) return right({ root: known.value.root, source: "known" });
  return right({ root: join(environment.home, defaultFolderName), source: "default" });
}

/** `written` when the folder was new or empty. A folder with files gets no starter note. */
type StarterOutcome = "written" | "has-files";

function starterOutcome(state: FolderState): StarterOutcome {
  return state === "has-files" ? "has-files" : "written";
}

interface DescribeFolderOptions {
  root: string;
}

function describeFolder(outcome: StarterOutcome, options: DescribeFolderOptions): string {
  const { root } = options;
  switch (outcome) {
    case "written":
      return `Wrote the starter note ${starterNoteName}.md in ${root}.`;
    case "has-files":
      return `Kept ${root} as it is. It already has files, so zambil wrote no starter note.`;
    default:
      return isNever(outcome);
  }
}

interface NextStepsOptions {
  outcome: StarterOutcome;
  folder: NotesFolder;
  level: ProblemLevel;
  vault: string | undefined;
  harnessName: string;
}

/** A notes folder inside a vault opens with that vault. Opened alone, it would be a second vault. */
function obsidianStep(options: NextStepsOptions): string {
  const { root } = options.folder;
  const { vault } = options;
  if (vault === undefined || vault === root) {
    return `Open ${root} in Obsidian to read and edit the notes.`;
  }
  const folder = relative(vault, root);
  return `Open the Obsidian vault ${vault} to read and edit the notes. They are in its folder ${folder}.`;
}

function sessionStep(options: NextStepsOptions): string {
  const { harnessName } = options;
  if (options.outcome === "has-files") {
    return `Start a new ${harnessName} session. Each note that names a hook reaches the agent at that hook.`;
  }
  return `Start a new ${harnessName} session, and type z:${starterNoteName} in a prompt to add the ${starterNoteName} note to it.`;
}

function nextSteps(options: NextStepsOptions): string {
  const { folder } = options;
  const session = sessionStep(options);
  const obsidian = obsidianStep(options);
  const lines = [
    "",
    "Next:",
    `  1. ${session}`,
    '  2. Ask the agent for a note, for example: "Run zambil save-guide, then write a zambil note that we use pnpm, never npm."',
    `  3. ${obsidian}`,
  ];
  if (options.level === "errors") {
    lines.push("  4. Fix the errors above, then run zambil init again.");
  }
  lines.push("", "Run zambil init again after you change the version of Node.");
  if (folder.source !== "given") lines.push(otherFolderHint.trimEnd());
  lines.push("");
  return lines.join("\n");
}

/** The value of `--repo`, the other way to name the folder. */
interface GivenFolderOptions {
  repo: string | undefined;
}

function givenFolder(
  positionals: string[],
  options: GivenFolderOptions,
): Either<string, string | undefined> {
  const [folder, ...extra] = positionals;
  if (extra.length > 0) return left("zambil init takes one folder.");
  if (folder !== undefined && options.repo !== undefined) {
    return left("Give the notes folder once: as the argument or with --repo.");
  }
  return right(folder ?? options.repo);
}

async function runInit(options: CommandRunOptions): Promise<ExitCode> {
  const { output, config } = options;
  const parsed = parseCommandArgs({
    args: options.args,
    options: initOptions,
    allowPositionals: true,
  });
  if (!parsed.ok) {
    output.error(`${parsed.error}\n${initCommand.usage}\n`);
    return 2;
  }
  const { values, positionals } = parsed.value;
  const harnessId = parseHarnessId(values.harness);
  if (!harnessId.ok) {
    output.error(`${harnessId.error}\n${initCommand.usage}\n`);
    return 2;
  }
  const given = givenFolder(positionals, { repo: values.repo });
  if (!given.ok) {
    output.error(`${given.error}\n${initCommand.usage}\n`);
    return 2;
  }
  const folder = chooseFolder(given.value, { config });
  if (!folder.ok) {
    output.error(`${folder.error}\n${initCommand.usage}\n`);
    return 2;
  }
  const { root } = folder.value;
  const state = await folderState(root);
  if (!state.ok) {
    output.error(`${state.error}\n`);
    return 1;
  }
  if (state.value === "not-a-folder") {
    output.error(`${root} is a file, not a folder. Run zambil init <folder> with a folder.\n`);
    return 2;
  }
  const zambilPath = findOnPath("zambil", { searchPath: config.searchPath ?? [] });
  if (zambilPath === undefined) {
    output.error(`${linkHint({ command: "zambil init" })}\n`);
    return 2;
  }

  const canSave = await checkRepoCanBeSaved({ config, output });
  if (canSave === "failed") return 1;
  const outcome = starterOutcome(state.value);
  const starter = outcome === "written" ? "write" : "skip";
  const created = await createNotesFolder(root, { starter });
  if (!created.ok) {
    const other = folder.value.source === "given" ? "" : otherFolderHint;
    output.error(`${created.error}\n${other}`);
    return 1;
  }
  output.write(`${describeFolder(outcome, { root })}\n`);
  const remembered = await rememberRepo(root, { config, output });
  if (remembered === "failed") return 1;
  const repo = loadRepo(root);
  if (!repo.ok) {
    output.error(`zambil cannot read ${root}: ${repo.error.message}\n`);
    return 1;
  }

  const network = values.offline === true ? "offline" : "online";
  const setUp = await setUpHarness(repo.value, {
    zambilPath,
    network,
    harness: harnessId.value,
    run: options,
  });
  if (!setUp.ok) {
    output.error(`${setUp.error}\n`);
    return 1;
  }
  const level = reportProblems(repo.value, { output });
  const vault = await findObsidianVault(root);
  const harnessName = harnessOf(harnessId.value).name;
  output.write(nextSteps({ outcome, folder: folder.value, level, vault, harnessName }));
  return level === "errors" ? 1 : 0;
}

/** `zambil init`: sets up zambil for a new user in one run. */
export const initCommand: Command = {
  summary: `Set up zambil: a notes folder, the user config file and the ${harness.name} hooks.`,
  usage:
    "Usage: zambil init [<folder>] [--repo <folder>] [--offline] [--harness claude-code|opencode]",
  details: [
    "It uses <folder>, or the repo that zambil already knows, or ~/zambil-notes. It creates the folder if it is missing.",
    `In a new or empty folder, it writes one starter note that shows up in the next ${harness.name} session. Hidden entries such as .obsidian do not count.`,
    "A folder with notes or other files, such as an Obsidian vault in use, stays as it is.",
    "It saves the folder in the user config file and keeps the other keys, then does what `zambil install` does and checks the notes.",
    "It exits with 1 if a note has an error. The hooks are installed then too.",
    "It never changes an existing note, and it never asks a question, so it runs the same without a terminal. Run it again at any time.",
  ].join("\n"),
  options: [
    {
      flag: "--repo <folder>",
      text: "Another way to name <folder>. Give the folder once, in one of the two ways.",
    },
    {
      flag: "--offline",
      text: "Skip the hook list and the model download. Run zambil init again online for similar notes.",
    },
    harnessOptionHelp,
  ],
  run: runInit,
};
