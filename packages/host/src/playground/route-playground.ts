import {
  maxHrefLength,
  maxSteps,
  parsePlaygroundQuery,
  playgroundHref,
  type PlaygroundState,
} from "./playground-query.ts";
import { playgroundPage, type PlaygroundView } from "./playground-page.ts";
import type { PlaygroundStep, SimulateSession } from "../server/host-types.ts";
import type { ConfigurationRepo } from "@zambil/core/configuration-repo";
import { isNever } from "@zambil/core/is-never";
import { notePath } from "../server/route-notes.ts";

/** The loaded repo, and how to replay a session through the hook engine. */
export interface RoutePlaygroundOptions {
  repo: ConfigurationRepo;
  simulate: SimulateSession;
}

/** The playground answers with a redirect to the session after a button, or with a page's title and body HTML. */
export type PlaygroundAnswer =
  | { kind: "redirect"; location: string }
  | { kind: "page"; title: string; body: string };

const fullNotice = "This session is full. Undo or reset to go on.";

/** Answers `GET /playground` for a query string: a button redirects to the new session, anything else gives its page. */
export function routePlayground(
  query: string,
  options: RoutePlaygroundOptions,
): Promise<PlaygroundAnswer> {
  const parsed = parsePlaygroundQuery(query);
  const state: PlaygroundState = { steps: parsed.steps, folder: parsed.folder };
  const action = parsed.action;
  if (action === undefined) {
    return pageFor(options, { state, draft: "", notice: undefined });
  }
  switch (action.kind) {
    case "add":
      return addStep(action.step, { state, options });
    case "undo":
      return Promise.resolve(redirectTo({ steps: state.steps.slice(0, -1), folder: state.folder }));
    case "reset":
      return Promise.resolve(redirectTo({ steps: [], folder: state.folder }));
    default:
      return isNever(action);
  }
}

interface AddStepOptions {
  state: PlaygroundState;
  options: RoutePlaygroundOptions;
}

/** Redirects to the session with the step added, or gives the page without it when the session is full. */
function addStep(step: PlaygroundStep, options: AddStepOptions): Promise<PlaygroundAnswer> {
  const { state } = options;
  if (state.steps.length < maxSteps) {
    const next: PlaygroundState = { steps: [...state.steps, step], folder: state.folder };
    if (playgroundHref(next).length <= maxHrefLength) {
      return Promise.resolve(redirectTo(next));
    }
  }
  const draft = step.kind === "prompt" ? step.prompt : "";
  return pageFor(options.options, { state, draft, notice: fullNotice });
}

function redirectTo(state: PlaygroundState): PlaygroundAnswer {
  return { kind: "redirect", location: playgroundHref(state) };
}

interface PageForOptions {
  state: PlaygroundState;
  draft: string;
  notice: string | undefined;
}

/** Replays the session once and gives its page, with the draft and the notice. */
async function pageFor(
  options: RoutePlaygroundOptions,
  page: PageForOptions,
): Promise<PlaygroundAnswer> {
  const turns = await options.simulate(options.repo, {
    steps: page.state.steps,
    folder: page.state.folder,
  });
  const view: PlaygroundView = {
    state: page.state,
    turns,
    noteHrefs: noteHrefsOf(options.repo),
    draft: page.draft,
    notice: page.notice,
  };
  return { kind: "page", title: "Playground", body: playgroundPage(view) };
}

/** Each note's page by its name. Names are unique in a repo. */
function noteHrefsOf(repo: ConfigurationRepo): Map<string, string> {
  const hrefs = new Map<string, string>();
  for (const note of repo.notes) hrefs.set(note.name, notePath(note));
  return hrefs;
}
