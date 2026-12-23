import type { Demo, DemoNote } from "./demo.ts";

/** How a note reached the agent in the demo: the `reason` zambil gave, or `none` for a note that stayed in the folder. */
export type Route = "session-start" | "z" | "match" | "none";

/** One block that zambil added to the agent's context, and the step of the story it belongs to. */
export interface ContextBlock {
  step: string;
  route: Route;
  text: string;
}

const REASON = /reason="([^"]+)"/;
const NAME = /name="([^"]+)"/;

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

const KNOWN_ROUTES: Route[] = ["session-start", "z", "match"];

function routeOf(reason: string | undefined): Route {
  return KNOWN_ROUTES.find((route) => route === reason) ?? "none";
}

/**
 * Splits zambil output into its top-level `<zambil-…>` blocks. A blank line ends a block only outside
 * every tag, because a note's body can hold the blocks of embedded notes. Attribute values escape `>`
 * and note text escapes `<zambil-`, so each tag found here is real.
 */
function blocksOf(output: string): string[] {
  const blocks: string[] = [];
  let depth = 0;
  let start = 0;
  for (const match of output.matchAll(/<(\/?)zambil-[^>]*>|\n\n(?=<zambil-)/g)) {
    if (match[0].startsWith("\n")) {
      if (depth === 0) {
        blocks.push(output.slice(start, match.index));
        start = match.index + 2;
      }
    } else if (match[1] === "/") {
      // A closing tag with no opening one must not join the blocks after it.
      depth = Math.max(0, depth - 1);
    } else {
      depth += 1;
    }
  }
  blocks.push(output.slice(start));
  return blocks.filter((block) => block.trim() !== "");
}

/** The route of each note: how it first reached the agent in the recorded session. */
export function routes(demo: Demo): Map<string, Route> {
  const found = new Map<string, Route>();
  for (const block of [...blocksOf(demo.sessionStart), ...blocksOf(demo.promptContext)]) {
    const name = NAME.exec(block)?.[1];
    if (name !== undefined && !found.has(name)) found.set(name, routeOf(REASON.exec(block)?.[1]));
  }
  return found;
}

/** The blocks the agent's context fills with, in the order the story shows them. */
export function contextBlocks(demo: Demo): ContextBlock[] {
  const atStart = blocksOf(demo.sessionStart).map((text) => ({
    step: "s2",
    route: routeOf(REASON.exec(text)?.[1]),
    text,
  }));
  const atPrompt = blocksOf(demo.promptContext).map((text) => {
    const route = routeOf(REASON.exec(text)?.[1]);
    return { step: route === "match" ? "s5" : "s4", route, text };
  });
  return [...atStart, ...atPrompt];
}

/** Escapes zambil output and dims its `<zambil-…>` tags, so the note text stands out. */
export function highlight(output: string): string {
  return escapeHtml(output).replaceAll(
    /&lt;\/?zambil-[^]*?&gt;/g,
    (tag) => `<span class="tag">${tag}</span>`,
  );
}

/** A note's frontmatter properties other than its description, and its body. */
function partsOf(note: DemoNote): { description: string; properties: string[]; body: string } {
  const [, frontmatter = "", body = note.text] =
    /^---\n([^]*?)\n---\n*([^]*)$/.exec(note.text) ?? [];
  const lines = frontmatter.split("\n");
  const description =
    lines
      .find((line) => line.startsWith("description:"))
      ?.slice("description:".length)
      .trim() ?? "";
  const properties = lines.filter((line) => !line.startsWith("description:") && line.trim() !== "");
  return { description, properties, body: body.trim() };
}

const ROUTE_LABELS: Record<Route, string> = {
  "session-start": "hook: session-start",
  z: "you named it",
  match: "matched your prompt",
  none: "not needed",
};

function noteCard(note: DemoNote, route: Route): string {
  const { description, properties, body } = partsOf(note);
  const chipList = properties.map(
    (property) => `<code class="prop">${escapeHtml(property)}</code>`,
  );
  const chips = chipList.join(" ");
  return [
    `<article class="note route-${route}" data-note="${escapeHtml(note.name)}">`,
    `<header><span class="file">${escapeHtml(note.name)}.md</span><span class="why">${ROUTE_LABELS[route]}</span></header>`,
    `<p class="desc">${escapeHtml(description)}</p>`,
    chips === "" ? "" : `<p class="props">${chips}</p>`,
    `<p class="body">${escapeHtml(body)}</p>`,
    `</article>`,
  ].join("");
}

/** The step whose blocks to draw. */
interface StepOptions {
  step: string;
}

function blocksHtml(blocks: ContextBlock[], options: StepOptions): string {
  const inStep = blocks.filter((block) => block.step === options.step);
  const html = inStep.map(
    (block) =>
      `<pre class="block ${block.step} route-${block.route}">${highlight(block.text)}</pre>`,
  );
  return html.join("\n");
}

/** Fills each `<!--demo:key-->` marker in the template with the recorded demo. */
export function renderPage(template: string, demo: Demo): string {
  const noteRoutes = routes(demo);
  const order: Route[] = [...KNOWN_ROUTES, "none"];
  const routed = demo.notes.map((note) => ({ note, route: noteRoutes.get(note.name) ?? "none" }));
  const inStoryOrder = routed.toSorted(
    (left, right) => order.indexOf(left.route) - order.indexOf(right.route),
  );
  const cards = inStoryOrder.map(({ note, route }) => noteCard(note, route));
  const blocks = contextBlocks(demo);
  const prompt = escapeHtml(demo.prompt).replaceAll(/z:[\w-]+/g, (name) => `<mark>${name}</mark>`);
  const fills: Record<string, string> = {
    notes: cards.join("\n"),
    "session-start": blocksHtml(blocks, { step: "s2" }),
    prompt,
    "named-context": blocksHtml(blocks, { step: "s4" }),
    "offer-context": blocksHtml(blocks, { step: "s5" }),
    "load-command": escapeHtml(demo.load.command),
    "load-output": highlight(demo.load.output),
    "note-count": String(demo.notes.length),
  };
  return template.replaceAll(
    /<!--demo:([\w-]+)-->/g,
    (marker, key: string) => fills[key] ?? marker,
  );
}
