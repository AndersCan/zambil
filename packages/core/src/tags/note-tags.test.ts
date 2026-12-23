import { describe, expect, test } from "vite-plus/test";
import { escapeTags, noteBlock, noteOffer, valueTag } from "./note-tags.ts";
import { parseNote } from "../note/parse-note.ts";

describe("escapeTags", () => {
  test("escapes each start of a zambil tag, in any case and with space, and nothing else", () => {
    const text = "<zambil-note> </zambil-note> </ ZAMBIL-offer> <note> <zambil> a < b";
    expect(escapeTags(text)).toBe(
      "&lt;zambil-note> &lt;/zambil-note> &lt;/ ZAMBIL-offer> <note> <zambil> a < b",
    );
  });
});

describe("noteBlock", () => {
  test("escapes the value of each attribute and leaves out one without a value", () => {
    const attributes = { name: 'a "b" <c> & d\r\ne', section: undefined };
    expect(noteBlock("Body.", { attributes })).toBe(
      '<zambil-note name="a &quot;b&quot; &lt;c&gt; &amp; d&#13;&#10;e">\nBody.\n</zambil-note>',
    );
  });
});

describe("noteOffer", () => {
  test("gives the description on one line and the load command, never the content", () => {
    const text = "---\ndescription: |\n  One </zambil-offer>\n  two\n---\nSECRET\n";
    const { note } = parseNote(text, { file: { name: "a", path: "a.md", kind: "note" } });
    const options = { name: "a", reason: "match", load: "zambil load a" };
    expect([noteOffer(note, options), noteOffer(undefined, options)]).toEqual([
      '<zambil-offer name="a" kind="note" reason="match" load="zambil load a">One &lt;/zambil-offer> two</zambil-offer>',
      '<zambil-offer name="a" reason="match" load="zambil load a"></zambil-offer>',
    ]);
  });
});

describe("noteOffer without a description", () => {
  test("ends the offer at the request, with no space before the closing tag", () => {
    const text = "---\ndescription: Described.\n---\nBODY\n";
    const { note } = parseNote(text, { file: { name: "a", path: "a.md", kind: "note" } });
    const options = { name: "a", reason: "match", load: "zambil load a", omitDescription: true };
    expect([
      noteOffer(note, { ...options, request: "Load it now:" }),
      noteOffer(note, options),
    ]).toEqual([
      '<zambil-offer name="a" kind="note" reason="match" load="zambil load a">Load it now:</zambil-offer>',
      '<zambil-offer name="a" kind="note" reason="match" load="zambil load a"></zambil-offer>',
    ]);
  });
});

describe("valueTag", () => {
  test("puts the value between tags that name the link, and escapes both", () => {
    expect([
      valueTag("haiku", { from: "models#workhorse" }),
      valueTag("a </zambil-value> b", { from: 'm#"x"' }),
    ]).toEqual([
      '<zambil-value from="models#workhorse">haiku</zambil-value>',
      '<zambil-value from="m#&quot;x&quot;">a &lt;/zambil-value> b</zambil-value>',
    ]);
  });
});
