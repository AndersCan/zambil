// @vitest-environment happy-dom
import { afterEach, describe, expect, test } from "vite-plus/test";
import { mountEditor } from "./mount-editor.ts";
import { parseSaveForm } from "../edit/parse-save-form.ts";

const LINE_140 = "line 140 é </textarea>\tend  ";
const LINE_140_PREFIX = "line 140";

function noteText(): string {
  const lines = Array.from({ length: 200 }, (_, i) => {
    const number = i + 1;
    return `line ${number}\tcol\tend  `;
  });
  lines[139] = LINE_140;
  return lines.join("\n");
}

function formWith(text: string): { form: HTMLFormElement; textarea: HTMLTextAreaElement } {
  const form = document.createElement("form");
  const textarea = document.createElement("textarea");
  textarea.name = "text";
  textarea.setAttribute("aria-label", "Text of note");
  textarea.value = text;
  form.append(textarea);
  document.body.append(form);
  return { form, textarea };
}

afterEach(() => {
  document.body.innerHTML = "";
});

describe("mountEditor", () => {
  test("mounting without an edit leaves the textarea text identical", () => {
    const text = noteText();
    const { form, textarea } = formWith(text);
    expect(mountEditor(form)).toBeDefined();
    expect(textarea.value).toBe(text);
  });

  test("a change on line 140 reaches the textarea and saves byte for byte", () => {
    const text = noteText();
    const { form, textarea } = formWith(text);
    const mounted = mountEditor(form);
    const at = text.indexOf(LINE_140) + LINE_140_PREFIX.length;
    const head = text.slice(0, at);
    const tail = text.slice(at);
    const expected = `${head} fixed${tail}`;
    mounted?.view.dispatch({ changes: { from: at, insert: " fixed" } });
    expect(textarea.value).toBe(expected);
    const fields = new URLSearchParams({ text: textarea.value, hash: "h", token: "t" });
    const body = fields.toString();
    expect(parseSaveForm(body)).toStrictEqual({
      ok: true,
      value: { text: expected, hash: "h", token: "t" },
    });
  });

  test("Mod-s submits the form once; a second press does not submit again", () => {
    const { form } = formWith(noteText());
    const mounted = mountEditor(form);
    let submits = 0;
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      submits++;
    });
    function press(): KeyboardEvent {
      const event = new KeyboardEvent("keydown", {
        key: "s",
        ctrlKey: true,
        bubbles: true,
        cancelable: true,
      });
      mounted?.view.contentDOM.dispatchEvent(event);
      return event;
    }
    const first = press();
    press();
    expect(submits).toBe(1);
    expect(first.defaultPrevented).toBe(true);
  });

  test("the textarea is hidden and the editor carries its aria-label", () => {
    const { form, textarea } = formWith(noteText());
    const mounted = mountEditor(form);
    const label = mounted?.view.contentDOM.getAttribute("aria-label");
    expect({ hidden: textarea.hidden, label }).toStrictEqual({
      hidden: true,
      label: "Text of note",
    });
  });

  test("a form without a text textarea mounts nothing", () => {
    expect(mountEditor(document.createElement("form"))).toBeUndefined();
  });
});
