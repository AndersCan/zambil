import { describe, expect, test } from "vite-plus/test";
import { editPage } from "./edit-page.ts";

describe("editPage", () => {
  test("whole page with a message, a diff and the form, joined with newlines", () => {
    const html = editPage(
      { name: "n1", path: "notes/n1.md", text: "line one\nline two", hash: "H1" },
      {
        saveHref: "/save/n1",
        editHref: "/edit/n1",
        noteHref: "/notes/n1",
        token: "T1",
        message: "Oops",
        diff: "<del>x</del>",
      },
    );
    expect(html).toStrictEqual(
      '<p class="error" role="alert">Oops</p>\n' +
        '<section class="conflict" aria-label="Changes on disk"><del>x</del>' +
        '<p><a href="/edit/n1">Discard my text and reload the note</a></p></section>\n' +
        '<form class="editor" method="post" action="/save/n1">' +
        '<input type="hidden" name="hash" value="H1">' +
        '<input type="hidden" name="token" value="T1">' +
        '<textarea name="text" aria-label="Text of n1" spellcheck="false">\n' +
        "line one\nline two</textarea>" +
        '<p class="editor-actions"><button type="submit">Save</button> <a href="/notes/n1">Cancel</a></p></form>',
    );
  });

  test("with no message and no diff, the page is only the form", () => {
    const html = editPage(
      { name: "n1", path: "notes/n1.md", text: "t", hash: "H" },
      {
        saveHref: "/s",
        editHref: "/edit",
        noteHref: "/n",
        token: "T",
        message: undefined,
        diff: undefined,
      },
    );
    expect(html).toStrictEqual(
      '<form class="editor" method="post" action="/s">' +
        '<input type="hidden" name="hash" value="H">' +
        '<input type="hidden" name="token" value="T">' +
        '<textarea name="text" aria-label="Text of n1" spellcheck="false">\nt</textarea>' +
        '<p class="editor-actions"><button type="submit">Save</button> <a href="/n">Cancel</a></p></form>',
    );
  });

  test("with a message only, the error paragraph is put before the form", () => {
    const html = editPage(
      { name: "n1", path: "notes/n1.md", text: "t", hash: "H" },
      {
        saveHref: "/s",
        editHref: "/edit",
        noteHref: "/n",
        token: "T",
        message: "Refused",
        diff: undefined,
      },
    );
    expect(html).toStrictEqual(
      '<p class="error" role="alert">Refused</p>\n' +
        '<form class="editor" method="post" action="/s">' +
        '<input type="hidden" name="hash" value="H">' +
        '<input type="hidden" name="token" value="T">' +
        '<textarea name="text" aria-label="Text of n1" spellcheck="false">\nt</textarea>' +
        '<p class="editor-actions"><button type="submit">Save</button> <a href="/n">Cancel</a></p></form>',
    );
  });

  test("with a diff only, the conflict section is put before the form", () => {
    const html = editPage(
      { name: "n1", path: "notes/n1.md", text: "t", hash: "H" },
      {
        saveHref: "/s",
        editHref: "/e",
        noteHref: "/n",
        token: "T",
        message: undefined,
        diff: "<ins>y</ins>",
      },
    );
    expect(html).toStrictEqual(
      '<section class="conflict" aria-label="Changes on disk"><ins>y</ins>' +
        '<p><a href="/e">Discard my text and reload the note</a></p></section>\n' +
        '<form class="editor" method="post" action="/s">' +
        '<input type="hidden" name="hash" value="H">' +
        '<input type="hidden" name="token" value="T">' +
        '<textarea name="text" aria-label="Text of n1" spellcheck="false">\nt</textarea>' +
        '<p class="editor-actions"><button type="submit">Save</button> <a href="/n">Cancel</a></p></form>',
    );
  });

  test("a first blank line of the text is kept by the newline after the textarea tag", () => {
    const html = editPage(
      { name: "n1", path: "notes/n1.md", text: "\nabc", hash: "H" },
      {
        saveHref: "/s",
        editHref: "/edit",
        noteHref: "/n",
        token: "T",
        message: undefined,
        diff: undefined,
      },
    );
    expect(html).toStrictEqual(
      '<form class="editor" method="post" action="/s">' +
        '<input type="hidden" name="hash" value="H">' +
        '<input type="hidden" name="token" value="T">' +
        '<textarea name="text" aria-label="Text of n1" spellcheck="false">\n\nabc</textarea>' +
        '<p class="editor-actions"><button type="submit">Save</button> <a href="/n">Cancel</a></p></form>',
    );
  });

  test("a closing textarea tag in the text is escaped, so it stays text", () => {
    const html = editPage(
      { name: "n1", path: "notes/n1.md", text: "a</textarea><b>", hash: "H" },
      {
        saveHref: "/s",
        editHref: "/edit",
        noteHref: "/n",
        token: "T",
        message: undefined,
        diff: undefined,
      },
    );
    expect(html).toStrictEqual(
      '<form class="editor" method="post" action="/s">' +
        '<input type="hidden" name="hash" value="H">' +
        '<input type="hidden" name="token" value="T">' +
        '<textarea name="text" aria-label="Text of n1" spellcheck="false">\n' +
        "a&lt;/textarea&gt;&lt;b&gt;</textarea>" +
        '<p class="editor-actions"><button type="submit">Save</button> <a href="/n">Cancel</a></p></form>',
    );
  });

  test("a double quote in the text is escaped, so it stays text", () => {
    const html = editPage(
      { name: "n1", path: "notes/n1.md", text: 'say "hi"', hash: "H" },
      {
        saveHref: "/s",
        editHref: "/edit",
        noteHref: "/n",
        token: "T",
        message: undefined,
        diff: undefined,
      },
    );
    expect(html).toMatch(/\nsay (?:&quot;|&#34;)hi(?:&quot;|&#34;)<\/textarea>/);
  });

  test("a double quote in the note name is escaped inside the aria-label", () => {
    const html = editPage(
      { name: 'a"b', path: "notes/a.md", text: "t", hash: "H" },
      {
        saveHref: "/s",
        editHref: "/edit",
        noteHref: "/n",
        token: "T",
        message: undefined,
        diff: undefined,
      },
    );
    expect(html).toMatch(/aria-label="Text of a(?:&quot;|&#34;)b" spellcheck="false">/);
    expect(html).not.toMatch(/aria-label="Text of a"b"/);
  });

  test("a double quote in the save href is escaped inside the action attribute", () => {
    const html = editPage(
      { name: "n1", path: "notes/n1.md", text: "t", hash: "H" },
      {
        saveHref: '/s?x="1"',
        editHref: "/edit",
        noteHref: "/n",
        token: "T",
        message: undefined,
        diff: undefined,
      },
    );
    expect(html).toMatch(/action="\/s\?x=(?:&quot;|&#34;)1(?:&quot;|&#34;)"/);
  });

  test("a double quote in the note href is escaped inside the Cancel link", () => {
    const html = editPage(
      { name: "n1", path: "notes/n1.md", text: "t", hash: "H" },
      {
        saveHref: "/s",
        editHref: "/edit",
        noteHref: '/n?x="1"',
        token: "T",
        message: undefined,
        diff: undefined,
      },
    );
    expect(html).toMatch(/<a href="\/n\?x=(?:&quot;|&#34;)1(?:&quot;|&#34;)">Cancel<\/a>/);
  });

  test("a double quote in the token is escaped inside its hidden input", () => {
    const html = editPage(
      { name: "n1", path: "notes/n1.md", text: "t", hash: "H" },
      {
        saveHref: "/s",
        editHref: "/edit",
        noteHref: "/n",
        token: 'T"x',
        message: undefined,
        diff: undefined,
      },
    );
    expect(html).toMatch(/<input type="hidden" name="token" value="T(?:&quot;|&#34;)x">/);
  });

  test("a double quote in the hash is escaped inside its hidden input", () => {
    const html = editPage(
      { name: "n1", path: "notes/n1.md", text: "t", hash: 'H"x' },
      {
        saveHref: "/s",
        editHref: "/edit",
        noteHref: "/n",
        token: "T",
        message: undefined,
        diff: undefined,
      },
    );
    expect(html).toMatch(/<input type="hidden" name="hash" value="H(?:&quot;|&#34;)x">/);
  });

  test("a message is escaped inside the error paragraph", () => {
    const html = editPage(
      { name: "n1", path: "notes/n1.md", text: "t", hash: "H" },
      {
        saveHref: "/s",
        editHref: "/edit",
        noteHref: "/n",
        token: "T",
        message: "<b>No</b>",
        diff: undefined,
      },
    );
    expect(html).toStrictEqual(
      '<p class="error" role="alert">&lt;b&gt;No&lt;/b&gt;</p>\n' +
        '<form class="editor" method="post" action="/s">' +
        '<input type="hidden" name="hash" value="H">' +
        '<input type="hidden" name="token" value="T">' +
        '<textarea name="text" aria-label="Text of n1" spellcheck="false">\nt</textarea>' +
        '<p class="editor-actions"><button type="submit">Save</button> <a href="/n">Cancel</a></p></form>',
    );
  });
});
