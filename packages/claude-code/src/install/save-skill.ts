import { quoteArgument } from "@zambil/core/quote-argument";

/** The folder name of the skill in the `skills` folder of Claude Code. */
export const saveSkillName = "zambil-save";

/** The configuration repo that the skill writes to, as a full path. */
export interface SaveSkillOptions {
  repoRoot: string;
}

/**
 * The `SKILL.md` that earlier versions of zambil wrote. zambil writes it no more. It keeps the text to
 * know which file it can remove.
 */
export function saveSkillText(options: SaveSkillOptions): string {
  const repo = quoteArgument(options.repoRoot);
  return [
    "---",
    `name: ${saveSkillName}`,
    "description: Write, rewrite or verify a note in the user's zambil notes. Use it when the user asks you to write, save, change or verify a note, or to keep something as a note. Also use it to update an expired note when its when-expired note, saved at the user's request, says how to update it.",
    "---",
    "",
    `The notes of the user are in the zambil configuration repo ${options.repoRoot}. zambil never writes a note on its own. Write a note only when the user asks for it, or update an expired note only as its when-expired note, saved at the user's request, says.`,
    "",
    `1. Run \`zambil save-guide --repo ${repo}\` and follow it.`,
    `2. Look for a note that covers it already: run \`zambil search "<what the note is about>" --repo ${repo}\` and \`zambil list <word> --repo ${repo}\`. If one does, change that note with --rewrite instead of saving a second note.`,
    `3. Save the note with \`zambil save <name> --repo ${repo}\` and the options that the guide gives.`,
    "",
    "Do not change the files of the repo with other tools. `zambil save` checks the names, the links and the expiry before it writes.",
    "",
    "If the new note names a hook in `hooks` that the zambil hooks do not run at yet, `zambil save` prints the `zambil install` command that connects it. Pass that command on to the user. Do not tell the user to run `zambil install` for any other note. For other problems with the setup, `zambil doctor` gives the fix.",
    "",
  ].join("\n");
}

const namedRepo = /zambil configuration repo (?<root>.+)\. zambil never writes a note on its own\./;

/** Whether this is the text that zambil wrote, for any notes folder, with no change by the user. */
export function isWrittenSaveSkill(text: string): boolean {
  const repoRoot = namedRepo.exec(text)?.groups?.root;
  return repoRoot !== undefined && text === saveSkillText({ repoRoot });
}
