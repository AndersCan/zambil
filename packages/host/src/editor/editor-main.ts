/// <reference lib="dom" />
import { mountEditor } from "./mount-editor.ts";

function main(): void {
  const form = document.querySelector("form.editor");
  if (form instanceof HTMLFormElement) mountEditor(form);
}

main();
