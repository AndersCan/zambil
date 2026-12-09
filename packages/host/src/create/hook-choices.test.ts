import { describe, expect, test } from "vite-plus/test";
import { readHookChoices, renderHookChoices } from "./hook-choices.ts";

describe("renderHookChoices", () => {
  test("ticking the last name leaves the other two unticked", () => {
    expect(renderHookChoices(["subagent-start"])).toStrictEqual(
      '<fieldset class="hook-choices"><legend>Hooks: add the note&#39;s text at each</legend>' +
        '<label><input type="checkbox" name="hooks" value="session-start"> session-start</label>' +
        '<label><input type="checkbox" name="hooks" value="prompt"> prompt</label>' +
        '<label><input type="checkbox" name="hooks" value="subagent-start" checked> subagent-start</label>' +
        "</fieldset>",
    );
  });

  test("a checked list of duplicates renders the same as the unique list", () => {
    expect(renderHookChoices(["prompt", "prompt", "prompt"])).toStrictEqual(
      renderHookChoices(["prompt"]),
    );
  });

  test("an empty checked list renders no ticks at all", () => {
    expect(renderHookChoices([])).toStrictEqual(
      '<fieldset class="hook-choices"><legend>Hooks: add the note&#39;s text at each</legend>' +
        '<label><input type="checkbox" name="hooks" value="session-start"> session-start</label>' +
        '<label><input type="checkbox" name="hooks" value="prompt"> prompt</label>' +
        '<label><input type="checkbox" name="hooks" value="subagent-start"> subagent-start</label>' +
        "</fieldset>",
    );
  });
});

describe("readHookChoices", () => {
  test("a single valid value is read once, even when duplicated", () => {
    expect(readHookChoices(["subagent-start", "subagent-start"])).toStrictEqual({
      ok: true,
      value: ["subagent-start"],
    });
  });

  test("a leading valid value followed by an invalid one reports only the invalid one", () => {
    expect(readHookChoices(["session-start", "Prompt", "session-start"])).toStrictEqual({
      ok: false,
      error: "unknown hook: Prompt",
    });
  });

  test("a value with an inner space is an error with the value as posted", () => {
    expect(readHookChoices(["session start"])).toStrictEqual({
      ok: false,
      error: "unknown hook: session start",
    });
  });

  test("a value that is a hook name with a different separator is an error", () => {
    expect(readHookChoices(["session_start"])).toStrictEqual({
      ok: false,
      error: "unknown hook: session_start",
    });
  });
});
