import { describe, expect, test } from "vite-plus/test";
import { parsePlaygroundQuery, playgroundHref, stepValue } from "./playground-query.ts";
import type { PlaygroundStep } from "../server/host-types.ts";

describe("stepValue", () => {
  test("session-start is start", () => {
    expect(stepValue({ kind: "session-start" })).toStrictEqual("start");
  });

  test("compact is compact", () => {
    expect(stepValue({ kind: "compact" })).toStrictEqual("compact");
  });

  test("subagent-start is subagent", () => {
    expect(stepValue({ kind: "subagent-start" })).toStrictEqual("subagent");
  });

  test("a prompt is prompt: followed by the prompt", () => {
    expect(stepValue({ kind: "prompt", prompt: "Fix the bug" })).toStrictEqual(
      "prompt:Fix the bug",
    );
  });

  test("an empty prompt is prompt: alone", () => {
    expect(stepValue({ kind: "prompt", prompt: "" })).toStrictEqual("prompt:");
  });

  test("a prompt is kept exactly, with its colons, line breaks and outer spaces", () => {
    expect(stepValue({ kind: "prompt", prompt: "  a: b\nc  " })).toStrictEqual(
      "prompt:  a: b\nc  ",
    );
  });
});

describe("parsePlaygroundQuery steps", () => {
  test("an empty query has no steps, no folder and no action", () => {
    expect(parsePlaygroundQuery("")).toStrictEqual({
      steps: [],
      folder: undefined,
      action: undefined,
    });
  });

  test("subagent, start and compact are read as their steps, in order", () => {
    expect(parsePlaygroundQuery("step=subagent&step=start&step=compact")).toStrictEqual({
      steps: [{ kind: "subagent-start" }, { kind: "session-start" }, { kind: "compact" }],
      folder: undefined,
      action: undefined,
    });
  });

  test("prompt: takes the rest of the value after its first colon, colons and line breaks included", () => {
    expect(parsePlaygroundQuery("step=prompt:a:b%0Ac:d")).toStrictEqual({
      steps: [{ kind: "prompt", prompt: "a:b\nc:d" }],
      folder: undefined,
      action: undefined,
    });
  });

  test("a bare prompt: is a prompt step with an empty prompt", () => {
    expect(parsePlaygroundQuery("step=prompt:")).toStrictEqual({
      steps: [{ kind: "prompt", prompt: "" }],
      folder: undefined,
      action: undefined,
    });
  });

  test("a step prompt keeps its spaces, and + reads as a space", () => {
    expect(parsePlaygroundQuery("step=prompt:%20a+b%20")).toStrictEqual({
      steps: [{ kind: "prompt", prompt: " a b " }],
      folder: undefined,
      action: undefined,
    });
  });

  test("other step values are skipped", () => {
    expect(parsePlaygroundQuery("step=Start&step=&step=prompt&step=junk&step=start")).toStrictEqual(
      {
        steps: [{ kind: "session-start" }],
        folder: undefined,
        action: undefined,
      },
    );
  });

  test("only the first 50 read steps are kept", () => {
    const query = Array.from({ length: 51 }, () => "step=compact").join("&");
    expect(parsePlaygroundQuery(query)).toStrictEqual({
      steps: Array.from({ length: 50 }, () => ({ kind: "compact" })),
      folder: undefined,
      action: undefined,
    });
  });

  test("skipped values do not count toward the 50", () => {
    const query = [
      "step=junk",
      ...Array.from({ length: 50 }, () => "step=start"),
      "step=compact",
    ].join("&");
    expect(parsePlaygroundQuery(query)).toStrictEqual({
      steps: Array.from({ length: 50 }, () => ({ kind: "session-start" })),
      folder: undefined,
      action: undefined,
    });
  });

  test("a CRLF line break in a step prompt becomes a line feed", () => {
    expect(parsePlaygroundQuery("step=prompt:a%0D%0Ab")).toStrictEqual({
      steps: [{ kind: "prompt", prompt: "a\nb" }],
      folder: undefined,
      action: undefined,
    });
  });

  test("a lone carriage return in a step prompt becomes a line feed", () => {
    expect(parsePlaygroundQuery("step=prompt:a%0Db")).toStrictEqual({
      steps: [{ kind: "prompt", prompt: "a\nb" }],
      folder: undefined,
      action: undefined,
    });
  });
});

describe("parsePlaygroundQuery folder", () => {
  test("cwd is the folder", () => {
    expect(parsePlaygroundQuery("cwd=%2Fwork%2Frepo")).toStrictEqual({
      steps: [],
      folder: "/work/repo",
      action: undefined,
    });
  });

  test("outer whitespace of the folder is trimmed, and inner whitespace is kept", () => {
    expect(parsePlaygroundQuery("cwd=%20%20%2Fmy+dir%0A%09")).toStrictEqual({
      steps: [],
      folder: "/my dir",
      action: undefined,
    });
  });

  test("a missing cwd is an undefined folder", () => {
    expect(parsePlaygroundQuery("step=start")).toStrictEqual({
      steps: [{ kind: "session-start" }],
      folder: undefined,
      action: undefined,
    });
  });

  test("a blank cwd, empty or only whitespace, is an undefined folder", () => {
    expect(parsePlaygroundQuery("cwd=%20%20%09")).toStrictEqual({
      steps: [],
      folder: undefined,
      action: undefined,
    });
    expect(parsePlaygroundQuery("cwd=")).toStrictEqual({
      steps: [],
      folder: undefined,
      action: undefined,
    });
  });

  test("the first cwd decides: a later cwd is ignored", () => {
    expect(parsePlaygroundQuery("cwd=/a&cwd=/b")).toStrictEqual({
      steps: [],
      folder: "/a",
      action: undefined,
    });
  });

  test("the first cwd decides even when it is blank", () => {
    expect(parsePlaygroundQuery("cwd=%20&cwd=/b")).toStrictEqual({
      steps: [],
      folder: undefined,
      action: undefined,
    });
  });
});

describe("parsePlaygroundQuery action", () => {
  test("do=start adds a session-start step", () => {
    expect(parsePlaygroundQuery("do=start")).toStrictEqual({
      steps: [],
      folder: undefined,
      action: { kind: "add", step: { kind: "session-start" } },
    });
  });

  test("do=compact adds a compact step", () => {
    expect(parsePlaygroundQuery("do=compact")).toStrictEqual({
      steps: [],
      folder: undefined,
      action: { kind: "add", step: { kind: "compact" } },
    });
  });

  test("do=subagent adds a subagent-start step", () => {
    expect(parsePlaygroundQuery("do=subagent")).toStrictEqual({
      steps: [],
      folder: undefined,
      action: { kind: "add", step: { kind: "subagent-start" } },
    });
  });

  test("do=undo is the undo action", () => {
    expect(parsePlaygroundQuery("do=undo")).toStrictEqual({
      steps: [],
      folder: undefined,
      action: { kind: "undo" },
    });
  });

  test("do=reset is the reset action", () => {
    expect(parsePlaygroundQuery("do=reset")).toStrictEqual({
      steps: [],
      folder: undefined,
      action: { kind: "reset" },
    });
  });

  test("do=prompt adds a prompt step with the prompt as typed", () => {
    expect(parsePlaygroundQuery("do=prompt&prompt=%20Fix:%20it%20")).toStrictEqual({
      steps: [],
      folder: undefined,
      action: { kind: "add", step: { kind: "prompt", prompt: " Fix: it " } },
    });
  });

  test("a CRLF or lone carriage return in an action prompt becomes a line feed", () => {
    expect(parsePlaygroundQuery("do=prompt&prompt=a%0D%0Ab%0Dc")).toStrictEqual({
      steps: [],
      folder: undefined,
      action: { kind: "add", step: { kind: "prompt", prompt: "a\nb\nc" } },
    });
  });

  test("do=prompt with no prompt parameter is no action", () => {
    expect(parsePlaygroundQuery("do=prompt")).toStrictEqual({
      steps: [],
      folder: undefined,
      action: undefined,
    });
  });

  test("do=prompt with an empty prompt is no action", () => {
    expect(parsePlaygroundQuery("do=prompt&prompt=")).toStrictEqual({
      steps: [],
      folder: undefined,
      action: undefined,
    });
  });

  test("the first prompt parameter decides: a blank first prompt is no action", () => {
    expect(parsePlaygroundQuery("do=prompt&prompt=&prompt=x")).toStrictEqual({
      steps: [],
      folder: undefined,
      action: undefined,
    });
  });

  test("an unknown do value is no action", () => {
    expect(parsePlaygroundQuery("do=Undo")).toStrictEqual({
      steps: [],
      folder: undefined,
      action: undefined,
    });
  });

  test("a query with no do is no action", () => {
    expect(parsePlaygroundQuery("prompt=x&cwd=/a")).toStrictEqual({
      steps: [],
      folder: "/a",
      action: undefined,
    });
  });

  test("the first do parameter decides: a later undo after an unknown do is ignored", () => {
    expect(parsePlaygroundQuery("do=bogus&do=undo")).toStrictEqual({
      steps: [],
      folder: undefined,
      action: undefined,
    });
  });

  test("the first do parameter decides: a later reset after undo is ignored", () => {
    expect(parsePlaygroundQuery("do=undo&do=reset")).toStrictEqual({
      steps: [],
      folder: undefined,
      action: { kind: "undo" },
    });
  });

  test("steps, folder and action are read together from one query", () => {
    expect(parsePlaygroundQuery("step=start&cwd=%2Fx&do=undo&step=prompt:hi")).toStrictEqual({
      steps: [{ kind: "session-start" }, { kind: "prompt", prompt: "hi" }],
      folder: "/x",
      action: { kind: "undo" },
    });
  });
});

describe("playgroundHref", () => {
  test("no step and no folder is the page path alone", () => {
    expect(playgroundHref({ steps: [], folder: undefined })).toStrictEqual("/playground");
  });

  test("a folder alone is a cwd parameter", () => {
    expect(playgroundHref({ steps: [], folder: "/work/x" })).toStrictEqual(
      "/playground?cwd=%2Fwork%2Fx",
    );
  });

  test("an empty folder is still a cwd parameter", () => {
    expect(playgroundHref({ steps: [], folder: "" })).toStrictEqual("/playground?cwd=");
  });

  test("one step is one step parameter", () => {
    expect(playgroundHref({ steps: [{ kind: "session-start" }], folder: undefined })).toStrictEqual(
      "/playground?step=start",
    );
  });

  test("steps come in order, then the cwd parameter", () => {
    const steps: PlaygroundStep[] = [
      { kind: "session-start" },
      { kind: "prompt", prompt: "a:b c" },
      { kind: "compact" },
    ];
    expect(playgroundHref({ steps, folder: "/work/x" })).toStrictEqual(
      "/playground?step=start&step=prompt%3Aa%3Ab+c&step=compact&cwd=%2Fwork%2Fx",
    );
  });

  test("an empty prompt is written as prompt%3A", () => {
    expect(
      playgroundHref({ steps: [{ kind: "prompt", prompt: "" }], folder: undefined }),
    ).toStrictEqual("/playground?step=prompt%3A");
  });

  test("a prompt's line break and plus sign are percent-encoded", () => {
    expect(
      playgroundHref({ steps: [{ kind: "prompt", prompt: "x\ny+z" }], folder: undefined }),
    ).toStrictEqual("/playground?step=prompt%3Ax%0Ay%2Bz");
  });

  test("every step is written, with no cap", () => {
    const steps: PlaygroundStep[] = Array.from({ length: 51 }, () => ({ kind: "compact" }));
    const params = Array.from({ length: 51 }, () => "step=compact").join("&");
    expect(playgroundHref({ steps, folder: undefined })).toStrictEqual(`/playground?${params}`);
  });
});

describe("round trips", () => {
  test("stepValue then parsePlaygroundQuery gives the steps back", () => {
    const steps: PlaygroundStep[] = [
      { kind: "session-start" },
      { kind: "compact" },
      { kind: "subagent-start" },
      { kind: "prompt", prompt: "a: b\nc+d " },
      { kind: "prompt", prompt: "" },
    ];
    const query = new URLSearchParams(steps.map((step) => ["step", stepValue(step)])).toString();
    expect(parsePlaygroundQuery(query).steps).toStrictEqual(steps);
  });

  test("playgroundHref then parsePlaygroundQuery gives the state back", () => {
    const steps: PlaygroundStep[] = [
      { kind: "session-start" },
      { kind: "prompt", prompt: "a:b\nc d+e" },
      { kind: "compact" },
    ];
    const href = playgroundHref({ steps, folder: "/work/x" });
    expect(parsePlaygroundQuery(href.slice("/playground?".length))).toStrictEqual({
      steps,
      folder: "/work/x",
      action: undefined,
    });
  });

  test("a state of more than 50 steps comes back with its first 50", () => {
    const steps: PlaygroundStep[] = Array.from({ length: 51 }, () => ({ kind: "compact" }));
    const href = playgroundHref({ steps, folder: undefined });
    expect(parsePlaygroundQuery(href.slice("/playground?".length))).toStrictEqual({
      steps: Array.from({ length: 50 }, () => ({ kind: "compact" })),
      folder: undefined,
      action: undefined,
    });
  });
});
