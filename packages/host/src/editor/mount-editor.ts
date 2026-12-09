/// <reference lib="dom" />
import { defaultHighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
import {
  drawSelection,
  EditorView,
  highlightActiveLine,
  keymap,
  lineNumbers,
} from "@codemirror/view";
import { search, searchKeymap } from "@codemirror/search";
import { markdown } from "@codemirror/lang-markdown";

/** The CodeMirror view that replaces the note's textarea, and a way to put the textarea back. */
export interface MountedEditor {
  view: EditorView;
  destroy(): void;
}

/**
 * Hides the form's `textarea[name=text]` and puts a CodeMirror editor before it. The editor mirrors every
 * change into the textarea, so the form posts what the editor shows. Ctrl-S (Cmd-S) submits the form once.
 * Undefined when the form has no such textarea.
 */
export function mountEditor(form: HTMLFormElement): MountedEditor | undefined {
  const textarea = form.querySelector("textarea[name=text]");
  if (!(textarea instanceof HTMLTextAreaElement)) return undefined;

  let submitted = false;
  const saveBinding = {
    key: "Mod-s",
    preventDefault: true,
    run: (view: EditorView) => {
      textarea.value = view.state.doc.toString();
      if (!submitted) form.requestSubmit();
      return true;
    },
  };
  const label = textarea.getAttribute("aria-label");
  const view = new EditorView({
    doc: textarea.value,
    extensions: [
      lineNumbers(),
      history(),
      drawSelection(),
      highlightActiveLine(),
      EditorView.lineWrapping,
      markdown(),
      syntaxHighlighting(defaultHighlightStyle),
      search({ top: true }),
      keymap.of([saveBinding, ...searchKeymap, ...historyKeymap, ...defaultKeymap]),
      EditorView.contentAttributes.of({
        spellcheck: "false",
        autocapitalize: "off",
        autocorrect: "off",
        ...(label === null ? {} : { "aria-label": label }),
      }),
      EditorView.updateListener.of((update) => {
        if (update.docChanged) textarea.value = update.state.doc.toString();
      }),
    ],
  });
  form.addEventListener("submit", () => {
    textarea.value = view.state.doc.toString();
    submitted = true;
  });

  textarea.before(view.dom);
  textarea.hidden = true;
  view.focus();

  return {
    view,
    destroy() {
      view.destroy();
      view.dom.remove();
      textarea.hidden = false;
    },
  };
}
