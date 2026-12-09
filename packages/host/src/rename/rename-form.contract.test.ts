import { describe, expect, test } from "vite-plus/test";
import { parseRenameForm, renamePage } from "./rename-form.ts";

const note = { name: "meeting-notes", path: "notes/meeting-notes.md", hash: "9f2c41ab" };

describe("renamePage", () => {
  test("with a message, the error paragraph and the form are joined with a newline", () => {
    const html = renamePage(note, {
      action: "/rename/notes%2Fmeeting-notes.md",
      noteHref: "/notes/meeting-notes",
      token: "tok-7Hq2",
      newName: "meeting-notes",
      message: "Could not rename: name already used",
    });
    expect(html).toStrictEqual(
      '<p class="error" role="alert">Could not rename: name already used</p>\n' +
        '<form class="rename" method="post" action="/rename/notes%2Fmeeting-notes.md">' +
        '<input type="hidden" name="hash" value="9f2c41ab">' +
        '<input type="hidden" name="token" value="tok-7Hq2">' +
        "<p>Rename <strong>meeting-notes</strong> (<code>notes/meeting-notes.md</code>). Each link and embed to it by this name is changed too.</p>" +
        '<p><label>New name <input name="name" value="meeting-notes" required></label></p>' +
        '<p class="editor-actions"><button type="submit">Rename</button> <a href="/notes/meeting-notes">Cancel</a></p></form>',
    );
  });

  test("with no message, the page is only the form, with no leading newline", () => {
    const html = renamePage(note, {
      action: "/rename/notes%2Fmeeting-notes.md",
      noteHref: "/notes/meeting-notes",
      token: "tok-7Hq2",
      newName: "meeting-notes",
      message: undefined,
    });
    expect(html).toStrictEqual(
      '<form class="rename" method="post" action="/rename/notes%2Fmeeting-notes.md">' +
        '<input type="hidden" name="hash" value="9f2c41ab">' +
        '<input type="hidden" name="token" value="tok-7Hq2">' +
        "<p>Rename <strong>meeting-notes</strong> (<code>notes/meeting-notes.md</code>). Each link and embed to it by this name is changed too.</p>" +
        '<p><label>New name <input name="name" value="meeting-notes" required></label></p>' +
        '<p class="editor-actions"><button type="submit">Rename</button> <a href="/notes/meeting-notes">Cancel</a></p></form>',
    );
  });

  test("every value is escaped with escapeHtml, including the message", () => {
    const html = renamePage(
      { name: 'R&D "plan"', path: "notes/R&D's plan.md", hash: "a<b" },
      {
        action: "/rename/R&D",
        noteHref: "/notes/R&D",
        token: "t&1",
        newName: 'R&D "plan" 2',
        message: 'Name "R&D" <taken>',
      },
    );
    expect(html).toStrictEqual(
      '<p class="error" role="alert">Name &quot;R&amp;D&quot; &lt;taken&gt;</p>\n' +
        '<form class="rename" method="post" action="/rename/R&amp;D">' +
        '<input type="hidden" name="hash" value="a&lt;b">' +
        '<input type="hidden" name="token" value="t&amp;1">' +
        "<p>Rename <strong>R&amp;D &quot;plan&quot;</strong> (<code>notes/R&amp;D&#39;s plan.md</code>). Each link and embed to it by this name is changed too.</p>" +
        '<p><label>New name <input name="name" value="R&amp;D &quot;plan&quot; 2" required></label></p>' +
        '<p class="editor-actions"><button type="submit">Rename</button> <a href="/notes/R&amp;D">Cancel</a></p></form>',
    );
  });
});

describe("parseRenameForm", () => {
  test("reads name, hash and token from the posted form", () => {
    expect(parseRenameForm("name=meeting-notes&hash=9f2c41ab&token=tok-7Hq2")).toStrictEqual({
      ok: true,
      value: { name: "meeting-notes", hash: "9f2c41ab", token: "tok-7Hq2" },
    });
  });

  test("a plus sign is read as a space and percent escapes are decoded", () => {
    expect(parseRenameForm("name=R%26D+plan&hash=9f2c41ab&token=t")).toStrictEqual({
      ok: true,
      value: { name: "R&D plan", hash: "9f2c41ab", token: "t" },
    });
  });

  test("values are kept as posted, so leading and trailing spaces stay", () => {
    expect(parseRenameForm("name=+Draft+&hash=h&token=t")).toStrictEqual({
      ok: true,
      value: { name: " Draft ", hash: "h", token: "t" },
    });
  });

  test("empty fields are present and give empty values", () => {
    expect(parseRenameForm("name=&hash=&token=")).toStrictEqual({
      ok: true,
      value: { name: "", hash: "", token: "" },
    });
  });

  test("a missing name gives the message missing name", () => {
    expect(parseRenameForm("hash=h&token=t")).toStrictEqual({
      ok: false,
      error: "missing name",
    });
  });

  test("with all three missing, name is the one reported", () => {
    expect(parseRenameForm("")).toStrictEqual({ ok: false, error: "missing name" });
  });

  test("a missing hash gives the message missing hash", () => {
    expect(parseRenameForm("name=x&token=t")).toStrictEqual({
      ok: false,
      error: "missing hash",
    });
  });

  test("with hash and token both missing, hash is the one reported", () => {
    expect(parseRenameForm("name=x")).toStrictEqual({ ok: false, error: "missing hash" });
  });

  test("a missing token gives the message missing token", () => {
    expect(parseRenameForm("name=x&hash=h")).toStrictEqual({
      ok: false,
      error: "missing token",
    });
  });

  test("an empty name still counts as present, so a missing hash is reported", () => {
    expect(parseRenameForm("name=&token=t")).toStrictEqual({
      ok: false,
      error: "missing hash",
    });
  });
});
