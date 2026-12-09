import { describe, expect, test } from "vite-plus/test";
import { newNotePage, parseNewNoteForm } from "./new-note-form.ts";

const options = {
  action: "/new/projects",
  cancelHref: "/projects/",
  token: "T1",
  message: undefined,
};

describe("newNotePage extra cases", () => {
  test("an empty error message still gets its error paragraph", () => {
    const html = newNotePage(
      { name: "a", description: "b", body: "c" },
      { ...options, message: "" },
    );
    expect(html).toStrictEqual(
      '<p class="error" role="alert"></p>\n' +
        '<form class="editor new-note" method="post" action="/new/projects">' +
        '<input type="hidden" name="token" value="T1">' +
        '<p><label>Name <input name="name" value="a" required></label></p>' +
        '<p><label>Description <input name="description" value="b"></label></p>' +
        '<textarea name="body" aria-label="Text of the new note" spellcheck="false">\nc</textarea>' +
        '<p class="editor-actions"><button type="submit">Create</button> <a href="/projects/">Cancel</a></p></form>',
    );
  });
});

describe("parseNewNoteForm extra cases", () => {
  test("a missing body is reported before a missing token", () => {
    expect(parseNewNoteForm("name=n&description=d")).toStrictEqual({
      ok: false,
      error: "missing body",
    });
  });

  test("a CR alone in body is kept", () => {
    expect(parseNewNoteForm("name=n&description=d&body=a%0Db&token=t")).toStrictEqual({
      ok: true,
      value: { name: "n", description: "d", body: "a\rb", token: "t" },
    });
  });
});
