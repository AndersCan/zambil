import { describe, expect, test } from "vite-plus/test";
import { maxHrefLength, maxSteps, playgroundHref } from "./playground-query.ts";
import type {
  PlaygroundStep,
  PlaygroundTurn,
  SimulateRequest,
  SimulateSession,
} from "../server/host-types.ts";
import { routePlayground, type RoutePlaygroundOptions } from "./route-playground.ts";
import type { ConfigurationRepo } from "@zambil/core/configuration-repo";
import type { Note } from "@zambil/core/note";

const note: Note = {
  kind: "note",
  name: "soup-stock",
  path: "recipes/soup-stock.md",
  aliases: [],
  tags: [],
  hooks: [],
  projects: [],
  paths: [],
  triggers: [],
  expiry: { kind: "never" },
  properties: {},
};

const noteRepo: ConfigurationRepo = {
  root: "/repo",
  notes: [note],
  names: new Map(),
  problems: [],
};

function fakeOptions(turns: PlaygroundTurn[] = []): {
  options: RoutePlaygroundOptions;
  requests: SimulateRequest[];
} {
  const requests: SimulateRequest[] = [];
  const simulate: SimulateSession = (_repo, request) => {
    requests.push(request);
    return Promise.resolve(turns);
  };
  return { options: { repo: noteRepo, simulate }, requests };
}

function bodyOf(answer: Awaited<ReturnType<typeof routePlayground>>): string {
  if (answer.kind !== "page") throw new Error("expected a page");
  return answer.body;
}

const promptTurn: PlaygroundTurn = {
  step: { kind: "prompt", prompt: "hi" },
  context: "Stock",
  notes: [{ name: "soup-stock", form: "content" }],
  matches: [{ name: "ghost", score: 0.5 }],
  problem: undefined,
};

describe("routePlayground: redirects", () => {
  test("start on an empty session adds a session-start step and redirects without simulating", async () => {
    const { options, requests } = fakeOptions();
    expect(await routePlayground("do=start", options)).toStrictEqual({
      kind: "redirect",
      location: "/playground?step=start",
    });
    expect(requests).toStrictEqual([]);
  });

  test("a prompt add encodes the prompt's colon and keeps its spaces", async () => {
    const { options } = fakeOptions();
    expect(await routePlayground("do=prompt&prompt=a%3A+b", options)).toStrictEqual({
      kind: "redirect",
      location: "/playground?step=prompt%3Aa%3A+b",
    });
  });

  test("undo on a session with one step redirects to the bare path", async () => {
    const { options } = fakeOptions();
    expect(await routePlayground("step=start&do=undo", options)).toStrictEqual({
      kind: "redirect",
      location: "/playground",
    });
  });

  test("reset keeps the folder and drops the steps, with no simulation", async () => {
    const { options, requests } = fakeOptions();
    expect(await routePlayground("step=compact&cwd=%2Fa&do=reset", options)).toStrictEqual({
      kind: "redirect",
      location: "/playground?cwd=%2Fa",
    });
    expect(requests).toStrictEqual([]);
  });
});

describe("routePlayground: limits", () => {
  test("an add that makes the href exactly maxHrefLength still redirects", async () => {
    const { options } = fakeOptions();
    const prefix = "/playground?step=prompt%3A";
    const prompt = "a".repeat(maxHrefLength - prefix.length);
    const answer = await routePlayground(`do=prompt&prompt=${prompt}`, options);
    expect(answer).toStrictEqual({ kind: "redirect", location: prefix + prompt });
  });

  test("a full session's add gives the page with the notice and the step's draft, simulating the steps without it", async () => {
    const { options, requests } = fakeOptions();
    const query = "step=compact&".repeat(maxSteps) + "do=subagent";
    const answer = await routePlayground(query, options);
    expect(bodyOf(answer)).toMatch(
      /<p class="playground-notice">This session is full\. Undo or reset to go on\.<\/p>/,
    );
    expect(requests).toHaveLength(1);
    expect(requests[0]?.steps).toHaveLength(maxSteps);
  });

  test("undo on a full session redirects with one step fewer", async () => {
    const { options } = fakeOptions();
    const query = "step=compact&".repeat(maxSteps) + "do=undo";
    expect(await routePlayground(query, options)).toStrictEqual({
      kind: "redirect",
      location:
        "/playground?" +
        Array(maxSteps - 1)
          .fill("step=compact")
          .join("&"),
    });
  });
});

describe("routePlayground: pages", () => {
  test("a bare query gives the page with the simulated session and an empty folder", async () => {
    const { options, requests } = fakeOptions();
    const answer = await routePlayground("", options);
    expect(answer).toStrictEqual({ kind: "page", title: "Playground", body: expect.any(String) });
    expect(requests).toStrictEqual([{ steps: [], folder: undefined }]);
  });

  test("the page links a note by its name to its page", async () => {
    const { options } = fakeOptions([promptTurn]);
    const body = bodyOf(await routePlayground("step=prompt%3Ahi", options));
    expect(body).toMatch(/<a href="\/path\/recipes%2Fsoup-stock\.md">soup-stock<\/a>/);
    expect(body).toMatch(/ghost <span class="score">0\.50<\/span>/);
  });

  test("an undo that keeps the folder redirects to the folder alone", async () => {
    const { options } = fakeOptions();
    expect(await routePlayground("cwd=%2Fwork&do=undo", options)).toStrictEqual({
      kind: "redirect",
      location: "/playground?cwd=%2Fwork",
    });
  });
});

describe("routePlayground: errors", () => {
  test("a rejecting simulate rejects the answer for a page", async () => {
    const simulate: SimulateSession = () => Promise.reject(new Error("simulate failed"));
    await expect(routePlayground("step=start", { repo: noteRepo, simulate })).rejects.toThrow(
      "simulate failed",
    );
  });

  test("a rejecting simulate also rejects a full session's page", async () => {
    const simulate: SimulateSession = () => Promise.reject(new Error("simulate failed"));
    const query = "step=compact&".repeat(maxSteps) + "do=compact";
    await expect(routePlayground(query, { repo: noteRepo, simulate })).rejects.toThrow(
      "simulate failed",
    );
  });
});

describe("routePlayground: long prompt notice", () => {
  const repo: ConfigurationRepo = { root: "/repo", notes: [], names: new Map(), problems: [] };

  test("a prompt too long for the address on an empty session does not point to Undo or Reset buttons the page lacks", async () => {
    const prompt = "a".repeat(8500);
    const answer = await routePlayground(`do=prompt&prompt=${prompt}`, {
      repo,
      simulate: () => Promise.resolve([]),
    });
    if (answer.kind !== "page") throw new Error("expected a page");
    const offersUndo = answer.body.includes('value="undo"');
    expect({ offersUndo, mentionsUndo: answer.body.includes("Undo or reset") }).toEqual({
      offersUndo,
      mentionsUndo: offersUndo,
    });
  });

  test("an add that makes the href too long gives the long-prompt notice and keeps the prompt as the draft", async () => {
    const { options } = fakeOptions();
    const prompt = "b".repeat(maxHrefLength);
    const body = bodyOf(await routePlayground(`do=prompt&prompt=${prompt}`, options));
    expect({
      notice: body.match(/<p class="playground-notice">([^<]*)<\/p>/)?.[1],
      draft: body.match(/<textarea id="playground-prompt"[^>]*>([^<]*)<\/textarea>/)?.[1],
    }).toEqual({
      notice: "This prompt does not fit in the address. Shorten it to go on.",
      draft: prompt,
    });
  });

  test("an add whose plain address fits but whose CRLF form does not gets the long-prompt notice", async () => {
    const { options } = fakeOptions();
    // Three prompts, each with 799 line breaks: plain, the address is under maxHrefLength; sent as CRLF by the form, it is over.
    const lineBreaks = "\n".repeat(799);
    const prompt = `x${lineBreaks}`;
    const steps: PlaygroundStep[] = [
      { kind: "prompt", prompt },
      { kind: "prompt", prompt },
      { kind: "prompt", prompt },
    ];
    const plainHref = playgroundHref({ steps, folder: undefined });
    expect(plainHref.length).toBeLessThan(maxHrefLength);
    const encoded = encodeURIComponent(`prompt:${prompt}`);
    const query = `step=${encoded}&step=${encoded}&step=${encoded}&do=prompt&prompt=hello`;
    const body = bodyOf(await routePlayground(query, options));
    expect(body.match(/<p class="playground-notice">([^<]*)<\/p>/)?.[1]).toBe(
      "This prompt does not fit in the address. Shorten it to go on.",
    );
  });

  test("an add refused for a full session keeps the full notice and the prompt as the draft", async () => {
    const { options } = fakeOptions();
    const query = "step=compact&".repeat(maxSteps) + "do=prompt&prompt=hello";
    const body = bodyOf(await routePlayground(query, options));
    expect({
      notice: body.match(/<p class="playground-notice">([^<]*)<\/p>/)?.[1],
      draft: body.match(/<textarea id="playground-prompt"[^>]*>([^<]*)<\/textarea>/)?.[1],
    }).toEqual({ notice: "This session is full. Undo or reset to go on.", draft: "hello" });
  });
});
