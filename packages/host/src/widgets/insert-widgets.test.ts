import { expect, test } from "vite-plus/test";
import { escapeHtml } from "../inline/escape-html.ts";
import { insertWidgets } from "./insert-widgets.ts";

const colourBody = [
  "- id: colour",
  "  ask: Pick a colour",
  "  options: [red, green, blue]",
  "  recommend: green",
].join("\n");

function questionsFence(body: string): string {
  return ["```zambil-questions", body, "```"].join("\n");
}

interface WidgetPreOptions {
  widget: string;
  body: string;
}

function widgetPre(options: WidgetPreOptions): string {
  const { widget, body } = options;
  return `<pre class="zambil-widget" data-widget="${widget}"><code>${escapeHtml(body)}</code></pre>`;
}

test("a zambil-other block with a parseable body does not take a questions pre", () => {
  const content = "```zambil-other\n" + colourBody + "\n```\n";
  const html = widgetPre({ widget: "zambil-questions", body: colourBody });
  expect(insertWidgets(html, { content })).toStrictEqual(html);
});

test("a pre with another data-widget is not matched by a questions block", () => {
  const content = `${questionsFence(colourBody)}\n`;
  const html = widgetPre({ widget: "zambil-other", body: colourBody });
  expect(insertWidgets(html, { content })).toStrictEqual(html);
});

test("a non-matching questions pre before the matching one is skipped and kept", () => {
  const content = `${questionsFence(colourBody)}\n`;
  const otherPre = widgetPre({
    widget: "zambil-questions",
    body: "- id: size\n  ask: Size\n  options: [s, l]",
  });
  const matchingPre = widgetPre({ widget: "zambil-questions", body: colourBody });
  const single = insertWidgets(matchingPre, { content });
  expect(insertWidgets(otherPre + matchingPre, { content })).toStrictEqual(otherPre + single);
});
