import { describe, expect, test } from "vite-plus/test";
import { editPage } from "./edit-page.ts";

describe("editPage", () => {
  test("a note name with an ampersand is escaped in the aria-label", () => {
    const html = editPage(
      { name: "a&b", path: "notes/a.md", text: "t", hash: "H" },
      { saveHref: "/s", noteHref: "/n", token: "T", message: undefined, diff: undefined },
    );
    expect(html).toMatch(/aria-label="Text of a&amp;b"/);
  });

  test("an ampersand in the text is escaped once", () => {
    const html = editPage(
      { name: "n", path: "notes/n.md", text: "&lt;", hash: "H" },
      { saveHref: "/s", noteHref: "/n", token: "T", message: undefined, diff: undefined },
    );
    expect(html).toMatch(/\n&amp;lt;<\/textarea>/);
  });

  test("an empty text gives an empty textarea body after the newline", () => {
    const html = editPage(
      { name: "n", path: "notes/n.md", text: "", hash: "H" },
      { saveHref: "/s", noteHref: "/n", token: "T", message: undefined, diff: undefined },
    );
    expect(html).toMatch(/spellcheck="false">\n<\/textarea>/);
  });

  test("a message and a diff come before the form, in that order", () => {
    const html = editPage(
      { name: "n", path: "notes/n.md", text: "t", hash: "H" },
      { saveHref: "/s", noteHref: "/n", token: "T", message: "M", diff: "<i>d</i>" },
    );
    expect(html.indexOf('class="error"')).toBeLessThan(html.indexOf('class="conflict"'));
    expect(html.indexOf('class="conflict"')).toBeLessThan(html.indexOf('class="editor"'));
  });

  test("a diff is inserted as is, not escaped", () => {
    const html = editPage(
      { name: "n", path: "notes/n.md", text: "t", hash: "H" },
      { saveHref: "/s", noteHref: "/n", token: "T", message: undefined, diff: "<b>x</b>" },
    );
    expect(html).toMatch(
      /<section class="conflict" aria-label="Changes on disk"><b>x<\/b><\/section>/,
    );
  });
});
