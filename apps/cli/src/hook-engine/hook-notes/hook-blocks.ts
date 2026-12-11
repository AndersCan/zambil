import { isTargetShown, renderBlock, targetVersion } from "../context/render-block.ts";
import type { ConfigurationRepo } from "@zambil/core/configuration-repo";
import type { ContextBlock } from "../context/fit-context.ts";
import type { HookInput } from "@zambil/core/harness";
import { nameKey } from "@zambil/core/index-names";
import { noteOffer } from "@zambil/core/note-tags";
import type { ProjectPlace } from "@zambil/core/project-place";
import type { RenderWording } from "@zambil/core/render-wording";
import { selectHookNotes } from "./select-hook-notes.ts";
import type { SelectHookNotesOptions } from "./select-hook-notes.ts";
/** The hook that runs, the clock, the wording, and where the agent works. */
export interface HookBlocksOptions {
  input: HookInput;
  now: Date;
  wording: RenderWording;
  place?: ProjectPlace;
}

/** Every current note that names the hook that runs, as blocks for the context. */
export function hookBlocks(
  repo: Pick<ConfigurationRepo, "root" | "names" | "notes">,
  options: HookBlocksOptions,
): ContextBlock[] {
  const { input, now, wording } = options;
  const reason = input.hook;
  const selectOptions: SelectHookNotesOptions = { input, now };
  if (options.place !== undefined) selectOptions.place = options.place;
  return selectHookNotes(repo.notes, selectOptions).map((note) => {
    const target = { target: note.name, now, wording };
    const text = renderBlock(repo, { ...target, reason });
    const load = wording.loadCommand(note.name);
    const pointer = noteOffer(note, { name: note.name, reason, load });
    const version = targetVersion(repo, target);
    const block: ContextBlock = {
      key: nameKey(note.name),
      form: "content",
      text,
      pointer,
      version,
    };
    if (isTargetShown(repo, target)) block.use = { note: note.name, reason: "hook" };
    return block;
  });
}
