import { describe, expect, test } from "vite-plus/test";
import { readHookChoices, renderHookChoices } from "./hook-choices.ts";

const head =
  '<fieldset class="hook-choices"><legend>Hooks: add the note&#39;s whole text to the agent at</legend>';
const tail = "</fieldset>";

describe("renderHookChoices", () => {
  test("with nothing checked, every name is an unticked checkbox in hookNames order", () => {
    expect(renderHookChoices([])).toStrictEqual(
      head +
        '<label><input type="checkbox" name="hooks" value="session-start"> session-start <span class="hook-when">(new, cleared, compacted or resumed session)</span></label>' +
        '<label><input type="checkbox" name="hooks" value="prompt"> prompt <span class="hook-when">(every prompt)</span></label>' +
        '<label><input type="checkbox" name="hooks" value="subagent-start"> subagent-start <span class="hook-when">(every subagent)</span></label>' +
        tail,
    );
  });

  test("a name in checked is ticked, with ' checked' right before the input's '>'", () => {
    expect(renderHookChoices(["prompt"])).toStrictEqual(
      head +
        '<label><input type="checkbox" name="hooks" value="session-start"> session-start <span class="hook-when">(new, cleared, compacted or resumed session)</span></label>' +
        '<label><input type="checkbox" name="hooks" value="prompt" checked> prompt <span class="hook-when">(every prompt)</span></label>' +
        '<label><input type="checkbox" name="hooks" value="subagent-start"> subagent-start <span class="hook-when">(every subagent)</span></label>' +
        tail,
    );
  });

  test("with every name checked, all three boxes are ticked", () => {
    expect(renderHookChoices(["session-start", "prompt", "subagent-start"])).toStrictEqual(
      head +
        '<label><input type="checkbox" name="hooks" value="session-start" checked> session-start <span class="hook-when">(new, cleared, compacted or resumed session)</span></label>' +
        '<label><input type="checkbox" name="hooks" value="prompt" checked> prompt <span class="hook-when">(every prompt)</span></label>' +
        '<label><input type="checkbox" name="hooks" value="subagent-start" checked> subagent-start <span class="hook-when">(every subagent)</span></label>' +
        tail,
    );
  });

  test("the order of checked does not change the order of the labels", () => {
    expect(renderHookChoices(["subagent-start", "session-start"])).toStrictEqual(
      head +
        '<label><input type="checkbox" name="hooks" value="session-start" checked> session-start <span class="hook-when">(new, cleared, compacted or resumed session)</span></label>' +
        '<label><input type="checkbox" name="hooks" value="prompt"> prompt <span class="hook-when">(every prompt)</span></label>' +
        '<label><input type="checkbox" name="hooks" value="subagent-start" checked> subagent-start <span class="hook-when">(every subagent)</span></label>' +
        tail,
    );
  });

  test("a name listed twice in checked is ticked once", () => {
    expect(renderHookChoices(["prompt", "prompt"])).toStrictEqual(
      head +
        '<label><input type="checkbox" name="hooks" value="session-start"> session-start <span class="hook-when">(new, cleared, compacted or resumed session)</span></label>' +
        '<label><input type="checkbox" name="hooks" value="prompt" checked> prompt <span class="hook-when">(every prompt)</span></label>' +
        '<label><input type="checkbox" name="hooks" value="subagent-start"> subagent-start <span class="hook-when">(every subagent)</span></label>' +
        tail,
    );
  });
});

describe("readHookChoices", () => {
  test("no posted values give an empty list", () => {
    expect(readHookChoices([])).toStrictEqual({ ok: true, value: [] });
  });

  test("one valid value gives that hook", () => {
    expect(readHookChoices(["prompt"])).toStrictEqual({ ok: true, value: ["prompt"] });
  });

  test("the result follows hookNames order, not posted order", () => {
    expect(readHookChoices(["subagent-start", "session-start"])).toStrictEqual({
      ok: true,
      value: ["session-start", "subagent-start"],
    });
  });

  test("all three values posted in reverse give them in hookNames order", () => {
    expect(readHookChoices(["subagent-start", "prompt", "session-start"])).toStrictEqual({
      ok: true,
      value: ["session-start", "prompt", "subagent-start"],
    });
  });

  test("a value posted twice is given once", () => {
    expect(readHookChoices(["prompt", "session-start", "prompt"])).toStrictEqual({
      ok: true,
      value: ["session-start", "prompt"],
    });
  });

  test("a value that is not a hook name gives the error with the value", () => {
    expect(readHookChoices(["bogus"])).toStrictEqual({
      ok: false,
      error: "unknown hook: bogus",
    });
  });

  test("matching is case-sensitive", () => {
    expect(readHookChoices(["Prompt"])).toStrictEqual({
      ok: false,
      error: "unknown hook: Prompt",
    });
  });

  test("a value with a leading space is not trimmed and is an error", () => {
    expect(readHookChoices([" prompt"])).toStrictEqual({
      ok: false,
      error: "unknown hook:  prompt",
    });
  });

  test("a value with a trailing space is not trimmed and is an error", () => {
    expect(readHookChoices(["prompt "])).toStrictEqual({
      ok: false,
      error: "unknown hook: prompt ",
    });
  });

  test("an empty value is not a hook name and is an error", () => {
    expect(readHookChoices([""])).toStrictEqual({
      ok: false,
      error: "unknown hook: ",
    });
  });

  test("the first invalid value in posted order is the one reported", () => {
    expect(readHookChoices(["zzz", "bogus"])).toStrictEqual({
      ok: false,
      error: "unknown hook: zzz",
    });
  });

  test("a valid value before an invalid one does not hide the error", () => {
    expect(readHookChoices(["prompt", "bogus"])).toStrictEqual({
      ok: false,
      error: "unknown hook: bogus",
    });
  });

  test("the value in the error is as posted, without escaping", () => {
    expect(readHookChoices(["<b>"])).toStrictEqual({
      ok: false,
      error: "unknown hook: <b>",
    });
  });
});

describe("renderHookChoices and readHookChoices together", () => {
  test("the values of the ticked boxes, read back, give the checked hooks in hookNames order", () => {
    const html = renderHookChoices(["subagent-start", "prompt"]);
    const posted = [...html.matchAll(/value="([^"]*)" checked>/g)].map((match) => match[1] ?? "");
    expect(posted).toStrictEqual(["prompt", "subagent-start"]);
    expect(readHookChoices(posted)).toStrictEqual({
      ok: true,
      value: ["prompt", "subagent-start"],
    });
  });
});
