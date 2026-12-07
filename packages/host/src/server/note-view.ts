import type { ConfigurationRepo, NameIndex } from "@zambil/core/configuration-repo";
import type { Expiry, Note } from "@zambil/core/note";
import { checkWidgets } from "@zambil/core/check-widgets";
import { insertWidgets } from "../widgets/insert-widgets.ts";
import { nameKey } from "@zambil/core/index-names";
import { notePath } from "./route-notes.ts";
import type { NoteView } from "./host-types.ts";
import { renderMarkdown } from "../html/render-blocks.ts";
import { renderNote } from "@zambil/core/render-note";
import type { RenderWording } from "@zambil/core/render-wording";

/** The loaded repo, the note file's text as read now, the clock and the agent tool's words. */
export interface NoteViewOptions {
  repo: ConfigurationRepo;
  content: string;
  now: Date;
  wording: RenderWording;
}

/**
 * The note page's data. A link goes to `notePath` of the note its name resolves to in `repo.names`
 * when exactly one does, else it is unresolved. The agent view is `renderNote` of the name with expired
 * `warn`; problems are the repo's for the note's path, then `checkWidgets` of `content`.
 */
export function noteView(note: Note, options: NoteViewOptions): NoteView {
  const { repo, content, now, wording } = options;
  function links(name: string): string | undefined {
    return linkAddress(name, { names: repo.names });
  }
  const html = insertWidgets(renderMarkdown(content, { links }), { content });
  const rendered = renderNote(repo, { target: note.name, now, wording, expired: "warn" });
  const repoProblems = repo.problems.filter((problem) => problem.path === note.path);
  const problems = [...repoProblems, ...checkWidgets(content, { path: note.path })];
  return {
    name: note.name,
    path: note.path,
    html,
    agentText: rendered.text,
    agentStatus: rendered.status,
    hooks: note.hooks,
    triggers: note.triggers,
    expiry: expiryText(note.expiry),
    problems,
  };
}

/** The names of the repo, for resolving a link. */
interface LinkAddressOptions {
  names: NameIndex;
}

function linkAddress(name: string, options: LinkAddressOptions): string | undefined {
  const entries = options.names.get(nameKey(name)) ?? [];
  const [only, ...others] = entries;
  if (only === undefined || others.length > 0) return undefined;
  return notePath(only.note);
}

function expiryText(expiry: Expiry): string {
  if (expiry.kind === "at") return expiry.time.toISOString();
  if (expiry.kind === "unreadable") return `unreadable: ${expiry.text}`;
  return "never";
}
