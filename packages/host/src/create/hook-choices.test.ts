import { describe, expect, test } from "vite-plus/test";
import { readHookChoices, renderHookChoices } from "./hook-choices.ts";

const head =
  '<fieldset class="hook-choices"><legend>Hooks: add the note&#39;s whole text to the agent at</legend>';
const tail = "</fieldset>";

function sessionStartLabel(tick: string): string {
  return `<label><input type="checkbox" name="hooks" value="session-start"${tick}> session-start <span class="hook-when">(new, cleared, compacted or resumed session)</span></label>`;
}

function promptLabel(tick: string): string {
  return `<label><input type="checkbox" name="hooks" value="prompt"${tick}> prompt <span class="hook-when">(every prompt)</span></label>`;
}

function subagentStartLabel(tick: string): string {
  return `<label><input type="checkbox" name="hooks" value="subagent-start"${tick}> subagent-start <span class="hook-when">(every subagent)</span></label>`;
}

describe("renderHookChoices", () => {
  test("ticking the last name leaves the other two unticked", () => {
    expect(renderHookChoices(["subagent-start"])).toStrictEqual(
      head + sessionStartLabel("") + promptLabel("") + subagentStartLabel(" checked") + tail,
    );
  });

  test("a checked list of duplicates renders the same as the unique list", () => {
    expect(renderHookChoices(["prompt", "prompt", "prompt"])).toStrictEqual(
      renderHookChoices(["prompt"]),
    );
  });

  test("an empty checked list renders no ticks at all", () => {
    expect(renderHookChoices([])).toStrictEqual(
      head + sessionStartLabel("") + promptLabel("") + subagentStartLabel("") + tail,
    );
  });

  test("the session-start when-text is new, cleared, compacted or resumed session", () => {
    expect(renderHookChoices(["session-start"])).toStrictEqual(
      head + sessionStartLabel(" checked") + promptLabel("") + subagentStartLabel("") + tail,
    );
  });

  test("the prompt when-text is every prompt", () => {
    expect(renderHookChoices(["prompt"])).toStrictEqual(
      head + sessionStartLabel("") + promptLabel(" checked") + subagentStartLabel("") + tail,
    );
  });

  test("the subagent-start when-text is every subagent", () => {
    expect(renderHookChoices(["subagent-start"])).toStrictEqual(
      head + sessionStartLabel("") + promptLabel("") + subagentStartLabel(" checked") + tail,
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
