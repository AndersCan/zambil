import { describe, expect, test } from "vite-plus/test";
import type { Note } from "../note/note.ts";
import { isValuesNote } from "./is-values-note.ts";

const fields = {
  name: "models",
  path: "models.md",
  aliases: [],
  tags: [],
  hooks: [],
  projects: [],
  paths: [],
  triggers: [],
  expiry: { kind: "never" },
  properties: {},
} satisfies Omit<Note, "kind">;

describe("isValuesNote", () => {
  test("is true only for a plain note with `values: true`", () => {
    const notes: Note[] = [
      { ...fields, kind: "note", values: true },
      { ...fields, kind: "note" },
      { ...fields, kind: "agent" },
    ];
    expect(notes.map((note) => isValuesNote(note))).toEqual([true, false, false]);
  });
});
