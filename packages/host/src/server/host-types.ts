import type { NoteProblem } from "@zambil/core/note-problem";
import type { RenderStatus } from "@zambil/core/render-note";

/** A note as the list page shows it. `href` is the note's page. */
export interface NoteSummary {
  name: string;
  href: string;
  description: string | undefined;
  tags: string[];
  hooks: string[];
}

/**
 * What the note page shows. `html` is the rendered body with widgets in place; `agentText` and
 * `agentStatus` are what `zambil load <name>` gives; `expiry` is `never`, an ISO time or
 * `unreadable: <text>`.
 */
export interface NoteView {
  name: string;
  path: string;
  html: string;
  agentText: string;
  agentStatus: RenderStatus;
  hooks: string[];
  triggers: string[];
  expiry: string;
  problems: NoteProblem[];
}

/** One HTTP request: its method, its path with the query, and its Host header. */
export interface HostRequest {
  method: string;
  url: string;
  host: string | undefined;
}

/** The answer to a request. A redirect sets `location`. */
export interface HostResponse {
  status: number;
  contentType: string;
  body: string;
  location?: string;
}

/** Reads a file by its path relative to the repo root, at request time; `undefined` when it is gone. */
export type ReadNoteFile = (path: string) => string | undefined;
