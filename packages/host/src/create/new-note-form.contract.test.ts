import { describe, expect, test } from "vite-plus/test";
import { newNotePage, parseNewNoteForm } from "./new-note-form.ts";

describe("newNotePage", () => {
  test("without a message, the heading and the form are joined with a newline", () => {
    const html = newNotePage(
      { name: "Trip plan", description: "Packing and dates", body: "Pack light", hooks: [] },
      {
        action: "/new/projects",
        cancelHref: "/projects/",
        token: "T1",
        message: undefined,
      },
    );
    expect(html).toStrictEqual(
      '<form class="editor new-note" method="post" action="/new/projects">' +
        '<input type="hidden" name="token" value="T1">' +
        '<p><label>Name <input name="name" value="Trip plan" required></label></p>' +
        '<p><label>Description <input name="description" value="Packing and dates"></label></p>' +
        '<fieldset class="hook-choices"><legend>Hooks: add the note&#39;s whole text to the agent at</legend><label><input type="checkbox" name="hooks" value="session-start"> session-start <span class="hook-when">(new, cleared, compacted or resumed session)</span></label><label><input type="checkbox" name="hooks" value="prompt"> prompt <span class="hook-when">(every prompt)</span></label><label><input type="checkbox" name="hooks" value="subagent-start"> subagent-start <span class="hook-when">(every subagent)</span></label></fieldset>' +
        '<textarea name="body" aria-label="Text of the new note" spellcheck="false">\nPack light</textarea>' +
        '<p class="editor-actions"><button type="submit">Create</button> <a href="/projects/">Cancel</a></p></form>',
    );
  });

  test("with a message, the error paragraph is put between the heading and the form", () => {
    const html = newNotePage(
      { name: "Trip plan", description: "Packing and dates", body: "Pack light", hooks: [] },
      {
        action: "/new/projects",
        cancelHref: "/projects/",
        token: "T1",
        message: "Name already used",
      },
    );
    expect(html).toStrictEqual(
      '<p class="error" role="alert">Name already used</p>\n' +
        '<form class="editor new-note" method="post" action="/new/projects">' +
        '<input type="hidden" name="token" value="T1">' +
        '<p><label>Name <input name="name" value="Trip plan" required></label></p>' +
        '<p><label>Description <input name="description" value="Packing and dates"></label></p>' +
        '<fieldset class="hook-choices"><legend>Hooks: add the note&#39;s whole text to the agent at</legend><label><input type="checkbox" name="hooks" value="session-start"> session-start <span class="hook-when">(new, cleared, compacted or resumed session)</span></label><label><input type="checkbox" name="hooks" value="prompt"> prompt <span class="hook-when">(every prompt)</span></label><label><input type="checkbox" name="hooks" value="subagent-start"> subagent-start <span class="hook-when">(every subagent)</span></label></fieldset>' +
        '<textarea name="body" aria-label="Text of the new note" spellcheck="false">\nPack light</textarea>' +
        '<p class="editor-actions"><button type="submit">Create</button> <a href="/projects/">Cancel</a></p></form>',
    );
  });

  test("empty fields give empty values, and the textarea keeps its newline after the opening tag", () => {
    const html = newNotePage(
      { name: "Ideas", description: "", body: "", hooks: [] },
      {
        action: "/new/",
        cancelHref: "/",
        token: "T2",
        message: undefined,
      },
    );
    expect(html).toStrictEqual(
      '<form class="editor new-note" method="post" action="/new/">' +
        '<input type="hidden" name="token" value="T2">' +
        '<p><label>Name <input name="name" value="Ideas" required></label></p>' +
        '<p><label>Description <input name="description" value=""></label></p>' +
        '<fieldset class="hook-choices"><legend>Hooks: add the note&#39;s whole text to the agent at</legend><label><input type="checkbox" name="hooks" value="session-start"> session-start <span class="hook-when">(new, cleared, compacted or resumed session)</span></label><label><input type="checkbox" name="hooks" value="prompt"> prompt <span class="hook-when">(every prompt)</span></label><label><input type="checkbox" name="hooks" value="subagent-start"> subagent-start <span class="hook-when">(every subagent)</span></label></fieldset>' +
        '<textarea name="body" aria-label="Text of the new note" spellcheck="false">\n</textarea>' +
        '<p class="editor-actions"><button type="submit">Create</button> <a href="/">Cancel</a></p></form>',
    );
  });

  test("a first blank line of the body is kept, because the newline after the textarea tag is not the body's", () => {
    const html = newNotePage(
      { name: "Trip plan", description: "Dates", body: "\nPack light", hooks: [] },
      {
        action: "/new/projects",
        cancelHref: "/projects/",
        token: "T1",
        message: undefined,
      },
    );
    expect(html).toStrictEqual(
      '<form class="editor new-note" method="post" action="/new/projects">' +
        '<input type="hidden" name="token" value="T1">' +
        '<p><label>Name <input name="name" value="Trip plan" required></label></p>' +
        '<p><label>Description <input name="description" value="Dates"></label></p>' +
        '<fieldset class="hook-choices"><legend>Hooks: add the note&#39;s whole text to the agent at</legend><label><input type="checkbox" name="hooks" value="session-start"> session-start <span class="hook-when">(new, cleared, compacted or resumed session)</span></label><label><input type="checkbox" name="hooks" value="prompt"> prompt <span class="hook-when">(every prompt)</span></label><label><input type="checkbox" name="hooks" value="subagent-start"> subagent-start <span class="hook-when">(every subagent)</span></label></fieldset>' +
        '<textarea name="body" aria-label="Text of the new note" spellcheck="false">\n\nPack light</textarea>' +
        '<p class="editor-actions"><button type="submit">Create</button> <a href="/projects/">Cancel</a></p></form>',
    );
  });

  test("a closing textarea tag and quotes in the body are escaped, so they stay text", () => {
    const html = newNotePage(
      { name: "Trip plan", description: "Dates", body: "It's </textarea><b>bold</b>", hooks: [] },
      {
        action: "/new/projects",
        cancelHref: "/projects/",
        token: "T1",
        message: undefined,
      },
    );
    expect(html).toStrictEqual(
      '<form class="editor new-note" method="post" action="/new/projects">' +
        '<input type="hidden" name="token" value="T1">' +
        '<p><label>Name <input name="name" value="Trip plan" required></label></p>' +
        '<p><label>Description <input name="description" value="Dates"></label></p>' +
        '<fieldset class="hook-choices"><legend>Hooks: add the note&#39;s whole text to the agent at</legend><label><input type="checkbox" name="hooks" value="session-start"> session-start <span class="hook-when">(new, cleared, compacted or resumed session)</span></label><label><input type="checkbox" name="hooks" value="prompt"> prompt <span class="hook-when">(every prompt)</span></label><label><input type="checkbox" name="hooks" value="subagent-start"> subagent-start <span class="hook-when">(every subagent)</span></label></fieldset>' +
        '<textarea name="body" aria-label="Text of the new note" spellcheck="false">\nIt&#39;s &lt;/textarea&gt;&lt;b&gt;bold&lt;/b&gt;</textarea>' +
        '<p class="editor-actions"><button type="submit">Create</button> <a href="/projects/">Cancel</a></p></form>',
    );
  });

  test("quotes and ampersands in the name and description are escaped in their value attributes", () => {
    const html = newNotePage(
      { name: `Tom's "list"`, description: "Q&A", body: "x", hooks: [] },
      {
        action: "/new/projects",
        cancelHref: "/projects/",
        token: "T1",
        message: undefined,
      },
    );
    expect(html).toStrictEqual(
      '<form class="editor new-note" method="post" action="/new/projects">' +
        '<input type="hidden" name="token" value="T1">' +
        '<p><label>Name <input name="name" value="Tom&#39;s &quot;list&quot;" required></label></p>' +
        '<p><label>Description <input name="description" value="Q&amp;A"></label></p>' +
        '<fieldset class="hook-choices"><legend>Hooks: add the note&#39;s whole text to the agent at</legend><label><input type="checkbox" name="hooks" value="session-start"> session-start <span class="hook-when">(new, cleared, compacted or resumed session)</span></label><label><input type="checkbox" name="hooks" value="prompt"> prompt <span class="hook-when">(every prompt)</span></label><label><input type="checkbox" name="hooks" value="subagent-start"> subagent-start <span class="hook-when">(every subagent)</span></label></fieldset>' +
        '<textarea name="body" aria-label="Text of the new note" spellcheck="false">\nx</textarea>' +
        '<p class="editor-actions"><button type="submit">Create</button> <a href="/projects/">Cancel</a></p></form>',
    );
  });

  test("the folder label, the message, the action, the cancel link and the token are escaped", () => {
    const html = newNotePage(
      { name: "a", description: "b", body: "c", hooks: [] },
      {
        action: "/new/R&D",
        cancelHref: "/R&D/",
        token: 'T"1',
        message: 'Name "x" taken',
      },
    );
    expect(html).toStrictEqual(
      '<p class="error" role="alert">Name &quot;x&quot; taken</p>\n' +
        '<form class="editor new-note" method="post" action="/new/R&amp;D">' +
        '<input type="hidden" name="token" value="T&quot;1">' +
        '<p><label>Name <input name="name" value="a" required></label></p>' +
        '<p><label>Description <input name="description" value="b"></label></p>' +
        '<fieldset class="hook-choices"><legend>Hooks: add the note&#39;s whole text to the agent at</legend><label><input type="checkbox" name="hooks" value="session-start"> session-start <span class="hook-when">(new, cleared, compacted or resumed session)</span></label><label><input type="checkbox" name="hooks" value="prompt"> prompt <span class="hook-when">(every prompt)</span></label><label><input type="checkbox" name="hooks" value="subagent-start"> subagent-start <span class="hook-when">(every subagent)</span></label></fieldset>' +
        '<textarea name="body" aria-label="Text of the new note" spellcheck="false">\nc</textarea>' +
        '<p class="editor-actions"><button type="submit">Create</button> <a href="/R&amp;D/">Cancel</a></p></form>',
    );
  });
});

describe("parseNewNoteForm", () => {
  test("reads name, description, body and token from the form body", () => {
    expect(parseNewNoteForm("name=Trip&description=Packing&body=Pack&token=tok")).toStrictEqual({
      ok: true,
      value: { name: "Trip", description: "Packing", body: "Pack", token: "tok", hooks: [] },
    });
  });

  test("a plus sign is read as a space and percent escapes are decoded in every field", () => {
    expect(
      parseNewNoteForm(
        "name=Trip+plan%20notes&description=100%25+done&body=Pack%2C+socks%20%26%20shoes&token=t%2B1",
      ),
    ).toStrictEqual({
      ok: true,
      value: {
        name: "Trip plan notes",
        description: "100% done",
        body: "Pack, socks & shoes",
        token: "t+1",
        hooks: [],
      },
    });
  });

  test("values are kept as posted, spaces at their ends included", () => {
    expect(
      parseNewNoteForm("name=%20Trip%20&description=Dates&body=%20x%20&token=t"),
    ).toStrictEqual({
      ok: true,
      value: { name: " Trip ", description: "Dates", body: " x ", token: "t", hooks: [] },
    });
  });

  test("empty fields are present and give empty values", () => {
    expect(parseNewNoteForm("name=&description=&body=&token=")).toStrictEqual({
      ok: true,
      value: { name: "", description: "", body: "", token: "", hooks: [] },
    });
  });

  test("each CRLF in body becomes LF", () => {
    expect(
      parseNewNoteForm("name=Trip&description=Packing&body=Pack%20light%0D%0Asocks%0D%0A&token=t"),
    ).toStrictEqual({
      ok: true,
      value: {
        name: "Trip",
        description: "Packing",
        body: "Pack light\nsocks\n",
        token: "t",
        hooks: [],
      },
    });
  });

  test("a lone LF in body is kept as it is", () => {
    expect(parseNewNoteForm("name=Trip&description=Packing&body=a%0Ab&token=t")).toStrictEqual({
      ok: true,
      value: { name: "Trip", description: "Packing", body: "a\nb", token: "t", hooks: [] },
    });
  });

  test("a CRLF in name, description or token is not changed", () => {
    expect(
      parseNewNoteForm("name=a%0D%0Ab&description=c%0D%0Ad&body=x&token=t%0D%0Ae"),
    ).toStrictEqual({
      ok: true,
      value: { name: "a\r\nb", description: "c\r\nd", body: "x", token: "t\r\ne", hooks: [] },
    });
  });

  test("a missing name gives the error missing name", () => {
    expect(parseNewNoteForm("description=d&body=b&token=t")).toStrictEqual({
      ok: false,
      error: "missing name",
    });
  });

  test("a missing description gives the error missing description", () => {
    expect(parseNewNoteForm("name=n&body=b&token=t")).toStrictEqual({
      ok: false,
      error: "missing description",
    });
  });

  test("a missing body gives the error missing body", () => {
    expect(parseNewNoteForm("name=n&description=d&token=t")).toStrictEqual({
      ok: false,
      error: "missing body",
    });
  });

  test("a missing token gives the error missing token", () => {
    expect(parseNewNoteForm("name=n&description=d&body=b")).toStrictEqual({
      ok: false,
      error: "missing token",
    });
  });

  test("with every field absent, name is the one reported", () => {
    expect(parseNewNoteForm("")).toStrictEqual({ ok: false, error: "missing name" });
  });

  test("with several fields absent, the earliest in the order name, description, body, token is reported", () => {
    expect(parseNewNoteForm("name=n&token=t")).toStrictEqual({
      ok: false,
      error: "missing description",
    });
  });
});

describe("newNotePage hooks", () => {
  test("a ticked hook is shown checked, in the place between the description and the textarea", () => {
    const html = newNotePage(
      {
        name: "Trip plan",
        description: "Packing and dates",
        body: "Pack light",
        hooks: ["prompt"],
      },
      {
        action: "/new/projects",
        cancelHref: "/projects/",
        token: "T1",
        message: undefined,
      },
    );
    expect(html).toStrictEqual(
      '<form class="editor new-note" method="post" action="/new/projects">' +
        '<input type="hidden" name="token" value="T1">' +
        '<p><label>Name <input name="name" value="Trip plan" required></label></p>' +
        '<p><label>Description <input name="description" value="Packing and dates"></label></p>' +
        '<fieldset class="hook-choices"><legend>Hooks: add the note&#39;s whole text to the agent at</legend><label><input type="checkbox" name="hooks" value="session-start"> session-start <span class="hook-when">(new, cleared, compacted or resumed session)</span></label><label><input type="checkbox" name="hooks" value="prompt" checked> prompt <span class="hook-when">(every prompt)</span></label><label><input type="checkbox" name="hooks" value="subagent-start"> subagent-start <span class="hook-when">(every subagent)</span></label></fieldset>' +
        '<textarea name="body" aria-label="Text of the new note" spellcheck="false">\nPack light</textarea>' +
        '<p class="editor-actions"><button type="submit">Create</button> <a href="/projects/">Cancel</a></p></form>',
    );
  });

  test("two ticked hooks are shown checked in the order of the hook names, not the order of the ticked list", () => {
    const html = newNotePage(
      {
        name: "Trip plan",
        description: "Packing and dates",
        body: "Pack light",
        hooks: ["subagent-start", "session-start"],
      },
      {
        action: "/new/projects",
        cancelHref: "/projects/",
        token: "T1",
        message: undefined,
      },
    );
    expect(html).toStrictEqual(
      '<form class="editor new-note" method="post" action="/new/projects">' +
        '<input type="hidden" name="token" value="T1">' +
        '<p><label>Name <input name="name" value="Trip plan" required></label></p>' +
        '<p><label>Description <input name="description" value="Packing and dates"></label></p>' +
        '<fieldset class="hook-choices"><legend>Hooks: add the note&#39;s whole text to the agent at</legend><label><input type="checkbox" name="hooks" value="session-start" checked> session-start <span class="hook-when">(new, cleared, compacted or resumed session)</span></label><label><input type="checkbox" name="hooks" value="prompt"> prompt <span class="hook-when">(every prompt)</span></label><label><input type="checkbox" name="hooks" value="subagent-start" checked> subagent-start <span class="hook-when">(every subagent)</span></label></fieldset>' +
        '<textarea name="body" aria-label="Text of the new note" spellcheck="false">\nPack light</textarea>' +
        '<p class="editor-actions"><button type="submit">Create</button> <a href="/projects/">Cancel</a></p></form>',
    );
  });

  test("a hook ticked twice is shown checked once, like a hook ticked once", () => {
    const html = newNotePage(
      {
        name: "Trip plan",
        description: "Packing and dates",
        body: "Pack light",
        hooks: ["prompt", "prompt"],
      },
      {
        action: "/new/projects",
        cancelHref: "/projects/",
        token: "T1",
        message: undefined,
      },
    );
    expect(html).toStrictEqual(
      '<form class="editor new-note" method="post" action="/new/projects">' +
        '<input type="hidden" name="token" value="T1">' +
        '<p><label>Name <input name="name" value="Trip plan" required></label></p>' +
        '<p><label>Description <input name="description" value="Packing and dates"></label></p>' +
        '<fieldset class="hook-choices"><legend>Hooks: add the note&#39;s whole text to the agent at</legend><label><input type="checkbox" name="hooks" value="session-start"> session-start <span class="hook-when">(new, cleared, compacted or resumed session)</span></label><label><input type="checkbox" name="hooks" value="prompt" checked> prompt <span class="hook-when">(every prompt)</span></label><label><input type="checkbox" name="hooks" value="subagent-start"> subagent-start <span class="hook-when">(every subagent)</span></label></fieldset>' +
        '<textarea name="body" aria-label="Text of the new note" spellcheck="false">\nPack light</textarea>' +
        '<p class="editor-actions"><button type="submit">Create</button> <a href="/projects/">Cancel</a></p></form>',
    );
  });

  test("with every hook ticked, all three checkboxes are shown checked", () => {
    const html = newNotePage(
      {
        name: "Trip plan",
        description: "Packing and dates",
        body: "Pack light",
        hooks: ["session-start", "prompt", "subagent-start"],
      },
      {
        action: "/new/projects",
        cancelHref: "/projects/",
        token: "T1",
        message: undefined,
      },
    );
    expect(html).toStrictEqual(
      '<form class="editor new-note" method="post" action="/new/projects">' +
        '<input type="hidden" name="token" value="T1">' +
        '<p><label>Name <input name="name" value="Trip plan" required></label></p>' +
        '<p><label>Description <input name="description" value="Packing and dates"></label></p>' +
        '<fieldset class="hook-choices"><legend>Hooks: add the note&#39;s whole text to the agent at</legend><label><input type="checkbox" name="hooks" value="session-start" checked> session-start <span class="hook-when">(new, cleared, compacted or resumed session)</span></label><label><input type="checkbox" name="hooks" value="prompt" checked> prompt <span class="hook-when">(every prompt)</span></label><label><input type="checkbox" name="hooks" value="subagent-start" checked> subagent-start <span class="hook-when">(every subagent)</span></label></fieldset>' +
        '<textarea name="body" aria-label="Text of the new note" spellcheck="false">\nPack light</textarea>' +
        '<p class="editor-actions"><button type="submit">Create</button> <a href="/projects/">Cancel</a></p></form>',
    );
  });
});

describe("parseNewNoteForm hooks", () => {
  test("one posted hook is read as the form's hooks", () => {
    expect(
      parseNewNoteForm("name=Trip&description=Packing&body=Pack&token=tok&hooks=prompt"),
    ).toStrictEqual({
      ok: true,
      value: {
        name: "Trip",
        description: "Packing",
        body: "Pack",
        token: "tok",
        hooks: ["prompt"],
      },
    });
  });

  test("posted hooks are given in the order of the hook names, not in the posted order", () => {
    expect(
      parseNewNoteForm(
        "name=Trip&description=Packing&body=Pack&token=tok&hooks=subagent-start&hooks=session-start",
      ),
    ).toStrictEqual({
      ok: true,
      value: {
        name: "Trip",
        description: "Packing",
        body: "Pack",
        token: "tok",
        hooks: ["session-start", "subagent-start"],
      },
    });
  });

  test("a hook posted twice is given once", () => {
    expect(
      parseNewNoteForm(
        "name=Trip&description=Packing&body=Pack&token=tok&hooks=prompt&hooks=prompt",
      ),
    ).toStrictEqual({
      ok: true,
      value: {
        name: "Trip",
        description: "Packing",
        body: "Pack",
        token: "tok",
        hooks: ["prompt"],
      },
    });
  });

  test("all three hooks posted are given in the order of the hook names", () => {
    expect(
      parseNewNoteForm(
        "name=Trip&description=Packing&body=Pack&token=tok&hooks=prompt&hooks=subagent-start&hooks=session-start",
      ),
    ).toStrictEqual({
      ok: true,
      value: {
        name: "Trip",
        description: "Packing",
        body: "Pack",
        token: "tok",
        hooks: ["session-start", "prompt", "subagent-start"],
      },
    });
  });

  test("a posted value that is not a hook name gives the error unknown hook with the value", () => {
    expect(
      parseNewNoteForm("name=Trip&description=Packing&body=Pack&token=tok&hooks=bogus"),
    ).toStrictEqual({
      ok: false,
      error: "unknown hook: bogus",
    });
  });

  test("the first unknown value in posted order is the one reported, even when a later value is also unknown", () => {
    expect(
      parseNewNoteForm(
        "name=Trip&description=Packing&body=Pack&token=tok&hooks=prompt&hooks=nope&hooks=other",
      ),
    ).toStrictEqual({ ok: false, error: "unknown hook: nope" });
  });

  test("hook names are case-sensitive", () => {
    expect(
      parseNewNoteForm("name=Trip&description=Packing&body=Pack&token=tok&hooks=Prompt"),
    ).toStrictEqual({
      ok: false,
      error: "unknown hook: Prompt",
    });
  });

  test("a hook value with a space at its start is not trimmed, so it is unknown", () => {
    expect(
      parseNewNoteForm("name=Trip&description=Packing&body=Pack&token=tok&hooks=%20prompt"),
    ).toStrictEqual({ ok: false, error: "unknown hook:  prompt" });
  });

  test("an empty posted hook value is unknown and gives the error with nothing after the colon", () => {
    expect(
      parseNewNoteForm("name=Trip&description=Packing&body=Pack&token=tok&hooks="),
    ).toStrictEqual({
      ok: false,
      error: "unknown hook: ",
    });
  });

  test("the unknown hook error gives the value as is, with no escaping", () => {
    expect(
      parseNewNoteForm("name=Trip&description=Packing&body=Pack&token=tok&hooks=a%26b"),
    ).toStrictEqual({
      ok: false,
      error: "unknown hook: a&b",
    });
  });

  test("a missing name is reported before an unknown hook", () => {
    expect(parseNewNoteForm("description=Packing&body=Pack&token=tok&hooks=bogus")).toStrictEqual({
      ok: false,
      error: "missing name",
    });
  });

  test("a missing token is reported before an unknown hook, when the other fields are present", () => {
    expect(parseNewNoteForm("name=Trip&description=Packing&body=Pack&hooks=bogus")).toStrictEqual({
      ok: false,
      error: "missing token",
    });
  });
});
