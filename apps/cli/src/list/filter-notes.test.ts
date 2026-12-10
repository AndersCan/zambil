import { describe, expect, test } from "vite-plus/test";
import { filterNotes } from "./filter-notes.ts";
import type { Note } from "@zambil/core/note";

interface NoteOptions {
  description: string;
}

function note(name: string, options: NoteOptions): Note {
  return {
    kind: "note",
    name,
    path: `${name}.md`,
    description: options.description,
    aliases: [],
    tags: [],
    hooks: [],
    projects: [],
    paths: [],
    triggers: [],
    expiry: { kind: "never" },
    properties: {},
  };
}

describe("filterNotes", () => {
  test("matches each text word as a whole word, not inside a longer word", () => {
    const notes = [note("internet-setup", { description: "Set up the router." })];
    expect(filterNotes(notes, { text: "net", tags: [] })).toEqual([]);
  });

  test("matches a word after a hyphen and a whole hyphenated word", () => {
    const notes = [note("internet-setup", { description: "Set up the router." })];
    expect(filterNotes(notes, { text: "setup", tags: [] })).toEqual(notes);
    expect(filterNotes(notes, { text: "internet-setup", tags: [] })).toEqual(notes);
  });

  test("finds a Japanese word inside a run of Japanese text without spaces", () => {
    const notes = [note("router", { description: "ルーターの設定" })];
    expect(filterNotes(notes, { text: "設定", tags: [] })).toEqual(notes);
  });

  test("finds a Thai word inside a run of Thai text without spaces", () => {
    const notes = [note("router", { description: "ติดตั้งโปรแกรม" })];
    expect(filterNotes(notes, { text: "โปรแกรม", tags: [] })).toEqual(notes);
  });

  test("finds a Latin word that touches Japanese text", () => {
    const notes = [note("router", { description: "wifi設定" })];
    expect(filterNotes(notes, { text: "wifi", tags: [] })).toEqual(notes);
  });

  test("finds a Latin word that touches Thai text", () => {
    const notes = [note("router", { description: "wifiตั้งค่า" })];
    expect(filterNotes(notes, { text: "wifi", tags: [] })).toEqual(notes);
  });

  test("finds a Thai word that touches Latin text", () => {
    const notes = [note("router", { description: "ตั้งค่าwifi" })];
    expect(filterNotes(notes, { text: "wifi", tags: [] })).toEqual(notes);
  });

  test("finds a Latin word that touches Japanese text through a prolonged sound mark", () => {
    const notes = [note("router", { description: "ルーターwifi" })];
    expect(filterNotes(notes, { text: "wifi", tags: [] })).toEqual(notes);
  });

  test("keeps a Latin word from matching when a digit touches it, even a digit of an unspaced script", () => {
    for (const description of [
      "wifi1",
      "wifi٣",
      "wifi๑",
      "wifi〇",
      "wifi໑",
      "wifi១",
      "wifi၁",
      "๑wifi",
    ]) {
      expect(filterNotes([note("router", { description })], { text: "wifi", tags: [] })).toEqual(
        [],
      );
    }
  });
});
