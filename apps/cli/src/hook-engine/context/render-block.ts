import { escapeTags, noteBlock } from "@zambil/core/note-tags";
import type { ConfigurationRepo } from "@zambil/core/configuration-repo";
import { noteVersion } from "../session/shown-notes.ts";
import { renderNote } from "@zambil/core/render-note";
import type { RenderWording } from "@zambil/core/render-wording";
type BlockRepo = Pick<ConfigurationRepo, "root" | "names" | "notes">;

/** The link target to render, the clock and the wording. */
export interface TargetOptions {
  target: string;
  now: Date;
  wording: RenderWording;
}

/** The version of a note as `zambil load` prints it, so that the reason in its tag never makes it new. */
export function targetVersion(repo: BlockRepo, options: TargetOptions): string {
  return noteVersion(renderNote(repo, options).text);
}

/** Whether the target renders to the note's content, not to a warning in its place. */
export function isTargetShown(repo: BlockRepo, options: TargetOptions): boolean {
  return renderNote(repo, options).status === "shown";
}

/** Why the note is added, and a sentence to add after a warning about a target that does not resolve. */
export interface RenderBlockOptions extends TargetOptions {
  reason: string;
  unresolvedHint?: string;
}

/** The block of a link target. A warning about a target that does not resolve gets a block of its own too. */
export function renderBlock(repo: BlockRepo, options: RenderBlockOptions): string {
  const { target, reason, unresolvedHint = "" } = options;
  const rendered = renderNote(repo, options);
  if (rendered.status !== "unresolved") return rendered.text;
  const hint = escapeTags(unresolvedHint);
  const body = `${rendered.text}${hint}`;
  return noteBlock(body, { attributes: { name: target, reason } });
}
