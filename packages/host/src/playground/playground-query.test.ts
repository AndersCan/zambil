import { describe, expect, test } from "vite-plus/test";
import {
  maxHrefLength,
  maxPromptLength,
  maxSteps,
  parsePlaygroundQuery,
  playgroundHref,
  stepValue,
} from "./playground-query.ts";
import type { PlaygroundStep } from "../server/host-types.ts";

describe("stepValue", () => {
  test("each kind is its word, and a prompt is prompt: then the prompt", () => {
    expect(stepValue({ kind: "session-start" })).toStrictEqual("start");
    expect(stepValue({ kind: "compact" })).toStrictEqual("compact");
    expect(stepValue({ kind: "subagent-start" })).toStrictEqual("subagent");
    expect(stepValue({ kind: "prompt", prompt: "x" })).toStrictEqual("prompt:x");
  });

  test("a prompt keeps colons, line breaks and spaces", () => {
    expect(stepValue({ kind: "prompt", prompt: " a:b\n" })).toStrictEqual("prompt: a:b\n");
  });
});

describe("parsePlaygroundQuery edges", () => {
  test("a malformed percent escape does not throw, and invalid bytes become U+FFFD", () => {
    expect(parsePlaygroundQuery("step=prompt:%E0%A4%A&cwd=%ZZ")).toStrictEqual({
      steps: [{ kind: "prompt", prompt: "�%A" }],
      folder: "%ZZ",
      action: undefined,
    });
  });

  test("a prompt step with a lone carriage return inside a longer value is normalized", () => {
    expect(parsePlaygroundQuery("step=prompt:a%0D%0D%0Ab")).toStrictEqual({
      steps: [{ kind: "prompt", prompt: "a\n\nb" }],
      folder: undefined,
      action: undefined,
    });
  });

  test("a non-prompt step value containing a line break is skipped", () => {
    expect(parsePlaygroundQuery("step=start%0A&step=compact")).toStrictEqual({
      steps: [{ kind: "compact" }],
      folder: undefined,
      action: undefined,
    });
  });

  test("an action prompt of only whitespace is no action", () => {
    expect(parsePlaygroundQuery("do=prompt&prompt=%20%0D%0A%20")).toStrictEqual({
      steps: [],
      folder: undefined,
      action: undefined,
    });
  });

  test("the first do decides even when it is an add of a plain step", () => {
    expect(parsePlaygroundQuery("do=compact&do=reset")).toStrictEqual({
      steps: [],
      folder: undefined,
      action: { kind: "add", step: { kind: "compact" } },
    });
  });

  test("an action does not add to the steps", () => {
    expect(parsePlaygroundQuery("do=start&step=compact")).toStrictEqual({
      steps: [{ kind: "compact" }],
      folder: undefined,
      action: { kind: "add", step: { kind: "session-start" } },
    });
  });
});

describe("parsePlaygroundQuery limits", () => {
  test("exactly maxSteps steps are all kept", () => {
    const query = Array.from({ length: maxSteps }, () => "step=start").join("&");
    expect(parsePlaygroundQuery(query).steps).toHaveLength(maxSteps);
  });

  test("a blank first cwd leaves the folder undefined even with a later non-blank one", () => {
    expect(parsePlaygroundQuery("cwd=%20%20&cwd=/z").folder).toStrictEqual(undefined);
  });
});

describe("playgroundHref edges", () => {
  test("a folder with spaces and symbols is percent-encoded", () => {
    expect(playgroundHref({ steps: [], folder: "/a b&c" })).toStrictEqual(
      "/playground?cwd=%2Fa+b%26c",
    );
  });

  test("a prompt holding only spaces is written with its spaces", () => {
    const steps: PlaygroundStep[] = [{ kind: "prompt", prompt: "  " }];
    expect(playgroundHref({ steps, folder: undefined })).toStrictEqual(
      "/playground?step=prompt%3A++",
    );
  });

  test("an empty folder is written as cwd= and reads back as no folder", () => {
    const href = playgroundHref({ steps: [], folder: "" });
    expect(parsePlaygroundQuery(href.slice("/playground?".length))).toStrictEqual({
      steps: [],
      folder: undefined,
      action: undefined,
    });
  });
});

/** Node's default limit on the bytes of a request's head, which holds the URL. */
const nodeHeaderLimit = 16384;

/** A browser percent-encodes one CJK character in a form field as 9 bytes. */
const bytesPerCjkCharacter = 9;

/** Room for the request line's method, the other parameters and the headers. */
const requestOverhead = 512;

test("a full prompt box of CJK text on a session at maxHrefLength stays under Node's header limit", () => {
  const requestBytes = maxHrefLength + bytesPerCjkCharacter * maxPromptLength + requestOverhead;
  expect({ fits: requestBytes < nodeHeaderLimit }).toEqual({ fits: true });
});
