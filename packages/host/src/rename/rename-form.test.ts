import { describe, expect, test } from "vite-plus/test";
import { parseRenameForm, renamePage } from "./rename-form.ts";

const note = { name: "meeting-notes", path: "notes/meeting-notes.md", hash: "9f2c41ab" };

describe("renamePage extra cases", () => {
  test("an empty new name still renders the input with an empty value", () => {
    const html = renamePage(note, {
      action: "/rename/x",
      noteHref: "/notes/x",
      token: "t",
      newName: "",
      message: undefined,
    });
    expect(html).toStrictEqual(
      '<form class="rename" method="post" action="/rename/x">' +
        '<input type="hidden" name="hash" value="9f2c41ab">' +
        '<input type="hidden" name="token" value="t">' +
        "<p>Rename <strong>meeting-notes</strong> (<code>notes/meeting-notes.md</code>). Each link and embed to it by this name is changed too.</p>" +
        '<p><label>New name <input name="name" value="" required></label></p>' +
        '<p class="editor-actions"><button type="submit">Rename</button> <a href="/notes/x">Cancel</a></p></form>',
    );
  });
});

describe("parseRenameForm extra cases", () => {
  test("fields other than name, hash and token are ignored", () => {
    expect(parseRenameForm("extra=1&name=n&hash=h&token=t")).toStrictEqual({
      ok: true,
      value: { name: "n", hash: "h", token: "t" },
    });
  });

  test("an escaped newline in a value is kept as a newline", () => {
    expect(parseRenameForm("name=a%0Ab&hash=h&token=t")).toStrictEqual({
      ok: true,
      value: { name: "a\nb", hash: "h", token: "t" },
    });
  });
});
