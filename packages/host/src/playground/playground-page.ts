import { maxPromptLength, stepValue } from "./playground-query.ts";
import type { PlaygroundStep, PlaygroundTurn } from "../server/host-types.ts";
import { escapeHtml } from "../inline/escape-html.ts";
import { isNever } from "@zambil/core/is-never";
import type { PlaygroundState } from "./playground-query.ts";

/**
 * The session so far, the turn of each step in the same order, each note's page by its name, the text to
 * put back in the prompt box (`""` for none), and why the last button added nothing (`undefined`: it did).
 */
export interface PlaygroundView {
  state: PlaygroundState;
  turns: PlaygroundTurn[];
  noteHrefs: ReadonlyMap<string, string>;
  draft: string;
  notice: string | undefined;
}

/**
 * The body HTML of the playground page. Every value from the view is escaped with `escapeHtml`, and nothing
 * else is inserted from it; a note name is a link only when `noteHrefs` has it.
 */
export function playgroundPage(view: PlaygroundView): string {
  return [introHtml(view.notice), formHtml(view), turnsHtml(view)].join("\n");
}

interface TurnOptions {
  turn: PlaygroundTurn;
  noteHrefs: ReadonlyMap<string, string>;
}

interface NameOptions {
  name: string;
  noteHrefs: ReadonlyMap<string, string>;
}

function introHtml(notice: string | undefined): string {
  const intro =
    '<p class="playground-intro">This page replays a pretend session through the same hooks as a real one, and shows what each hook adds to the agent context. It writes nothing, and it runs again when a note changes.</p>';
  if (notice === undefined) {
    return intro;
  }
  return `${intro}\n<p class="playground-notice">${escapeHtml(notice)}</p>`;
}

function formHtml(view: PlaygroundView): string {
  const hiddenSteps: string[] = [];
  for (const step of view.state.steps) {
    const escapedStepValue = escapeHtml(stepValue(step));
    hiddenSteps.push(`<input type="hidden" name="step" value="${escapedStepValue}">`);
  }
  const folder = escapeHtml(view.state.folder ?? "");
  const draft = escapeHtml(view.draft);
  const lines = [
    '<form class="playground" method="get" action="/playground">',
    ...hiddenSteps,
    '<label for="playground-prompt">Prompt</label>',
    `<textarea id="playground-prompt" name="prompt" maxlength="${maxPromptLength}">${draft}</textarea>`,
    '<label for="playground-cwd">Working folder</label>',
    `<input id="playground-cwd" name="cwd" value="${folder}">`,
    '<div class="buttons">',
    ...buttonsHtml(view.state.steps.length > 0),
    "</div>",
    "</form>",
  ];
  return lines.join("\n");
}

function buttonsHtml(hasSteps: boolean): string[] {
  const buttons: Array<[string, string]> = [
    ["prompt", "Send prompt"],
    ["start", "Start session"],
    ["subagent", "Start subagent"],
    ["compact", "Compact"],
  ];
  if (hasSteps) {
    buttons.push(["undo", "Undo last step"], ["reset", "Reset"]);
  }
  const html: string[] = [];
  for (const [action, label] of buttons) {
    html.push(`<button type="submit" name="do" value="${action}">${label}</button>`);
  }
  return html;
}

function turnsHtml(view: PlaygroundView): string {
  if (view.turns.length === 0) {
    return '<p class="playground-empty">No steps yet. Start a session or send a prompt.</p>';
  }
  const items: string[] = [];
  for (const turn of view.turns) {
    items.push(turnHtml({ turn, noteHrefs: view.noteHrefs }));
  }
  const body = items.join("\n");
  return `<ol class="playground-turns">\n${body}\n</ol>`;
}

function turnHtml(options: TurnOptions): string {
  const { turn } = options;
  const lines = ['<li class="playground-turn">', `<h2>${stepLabel(turn.step)}</h2>`];
  if (turn.step.kind === "prompt") {
    const prompt = escapeHtml(turn.step.prompt);
    lines.push(`<blockquote class="playground-prompt">${prompt}</blockquote>`);
  }
  if (turn.problem !== undefined) {
    lines.push(`<p class="playground-problem">${escapeHtml(turn.problem)}</p>`);
  }
  if (turn.matches.length > 0) {
    lines.push("<h3>Similar notes</h3>", matchesHtml(options));
  }
  lines.push(contextHtml(options), "</li>");
  return lines.join("\n");
}

function stepLabel(step: PlaygroundStep): string {
  switch (step.kind) {
    case "session-start":
      return "Session start";
    case "compact":
      return "Compact";
    case "subagent-start":
      return "Subagent start";
    case "prompt":
      return "Prompt";
    default:
      return isNever(step);
  }
}

function matchesHtml(options: TurnOptions): string {
  const items: string[] = [];
  for (const match of options.turn.matches) {
    const link = nameHtml({ name: match.name, noteHrefs: options.noteHrefs });
    const score = match.score.toFixed(2);
    items.push(`<li>${link} <span class="score">${score}</span></li>`);
  }
  const body = items.join("\n");
  return `<ul class="playground-matches">\n${body}\n</ul>`;
}

function contextHtml(options: TurnOptions): string {
  const { turn } = options;
  if (turn.context === "") {
    return '<p class="playground-nothing">Nothing is added to the context.</p>';
  }
  const lines = ["<h3>Added to the context</h3>"];
  if (turn.notes.length > 0) {
    lines.push(notesHtml(options));
  }
  const size = turn.context.length;
  const unit = size === 1 ? "character" : "characters";
  lines.push(`<p class="playground-size">${size} ${unit}</p>`);
  const text = escapeHtml(turn.context);
  lines.push(`<pre class="playground-context">${text}</pre>`);
  return lines.join("\n");
}

function notesHtml(options: TurnOptions): string {
  const items: string[] = [];
  for (const note of options.turn.notes) {
    const link = nameHtml({ name: note.name, noteHrefs: options.noteHrefs });
    const form = escapeHtml(note.form);
    items.push(`<li>${link} <span class="form">${form}</span></li>`);
  }
  const body = items.join("\n");
  return `<ul class="playground-notes">\n${body}\n</ul>`;
}

function nameHtml(options: NameOptions): string {
  const name = escapeHtml(options.name);
  const href = options.noteHrefs.get(options.name);
  if (href === undefined) {
    return name;
  }
  return `<a href="${escapeHtml(href)}">${name}</a>`;
}
