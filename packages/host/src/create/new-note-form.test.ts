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
      { name: "a", description: "b", body: "c", hooks: [] },
      { ...options, message: "" },
    );
    expect(html).toStrictEqual(
      '<p class="error" role="alert"></p>\n' +
        '<form class="editor new-note" method="post" action="/new/projects">' +
        '<input type="hidden" name="token" value="T1">' +
        '<p><label>Name <input name="name" value="a" required></label></p>' +
        '<p><label>Description <input name="description" value="b"></label></p>' +
        '<fieldset class="hook-choices"><legend>Hooks: add the note&#39;s whole text to the agent at</legend><label><input type="checkbox" name="hooks" value="session-start"> session-start <span class="hook-when">(new, cleared, compacted or resumed session)</span></label><label><input type="checkbox" name="hooks" value="prompt"> prompt <span class="hook-when">(every prompt)</span></label><label><input type="checkbox" name="hooks" value="subagent-start"> subagent-start <span class="hook-when">(every subagent)</span></label></fieldset>' +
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
      value: { name: "n", description: "d", body: "a\rb", token: "t", hooks: [] },
    });
  });
});

describe("newNotePage hook choices", () => {
  test("no hooks ticked leaves every checkbox unchecked, between the description and the textarea", () => {
    const html = newNotePage({ name: "a", description: "b", body: "c", hooks: [] }, options);
    expect(html).toStrictEqual(
      '<form class="editor new-note" method="post" action="/new/projects">' +
        '<input type="hidden" name="token" value="T1">' +
        '<p><label>Name <input name="name" value="a" required></label></p>' +
        '<p><label>Description <input name="description" value="b"></label></p>' +
        '<fieldset class="hook-choices"><legend>Hooks: add the note&#39;s whole text to the agent at</legend><label><input type="checkbox" name="hooks" value="session-start"> session-start <span class="hook-when">(new, cleared, compacted or resumed session)</span></label><label><input type="checkbox" name="hooks" value="prompt"> prompt <span class="hook-when">(every prompt)</span></label><label><input type="checkbox" name="hooks" value="subagent-start"> subagent-start <span class="hook-when">(every subagent)</span></label></fieldset>' +
        '<textarea name="body" aria-label="Text of the new note" spellcheck="false">\nc</textarea>' +
        '<p class="editor-actions"><button type="submit">Create</button> <a href="/projects/">Cancel</a></p></form>',
    );
  });
});

describe("parseNewNoteForm hooks extra cases", () => {
  test("an unknown hook is reported only after the required fields are present", () => {
    expect(parseNewNoteForm("name=n&description=d&body=b&hooks=bogus")).toStrictEqual({
      ok: false,
      error: "missing token",
    });
  });

  test("a form with no hooks field gives an empty hooks list", () => {
    expect(parseNewNoteForm("name=n&description=d&body=b&token=t")).toStrictEqual({
      ok: true,
      value: { name: "n", description: "d", body: "b", token: "t", hooks: [] },
    });
  });
});
