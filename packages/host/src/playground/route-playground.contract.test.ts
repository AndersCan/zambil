import { describe, expect, test } from "vite-plus/test";
import { maxHrefLength, maxSteps } from "./playground-query.ts";
import type { PlaygroundTurn, SimulateRequest, SimulateSession } from "../server/host-types.ts";
import { routePlayground, type RoutePlaygroundOptions } from "./route-playground.ts";
import type { ConfigurationRepo } from "@zambil/core/configuration-repo";
import { loadRepo } from "@zambil/core/load-repo";
import { writeTestRepo } from "@zambil/core/write-test-repo";

const sampleFiles: Record<string, string> = {
  "recipes/soup-stock.md": "---\ndescription: Long-simmered stock.\n---\nSimmer the stock.\n",
};

function loadOrFail(root: string): ConfigurationRepo {
  const loaded = loadRepo(root);
  if (!loaded.ok) {
    throw new Error(`loadRepo failed: ${loaded.error.message}`);
  }
  return loaded.value;
}

const repoReady = writeTestRepo(sampleFiles).then(loadOrFail);

interface SimulateCall {
  repo: ConfigurationRepo;
  request: SimulateRequest;
}

function fakeSimulate(turns: PlaygroundTurn[] = []): {
  simulate: SimulateSession;
  calls: SimulateCall[];
} {
  const calls: SimulateCall[] = [];
  const simulate: SimulateSession = (repo, request) => {
    calls.push({ repo, request });
    return Promise.resolve(turns);
  };
  return { simulate, calls };
}

function optionsFor(repo: ConfigurationRepo, simulate: SimulateSession): RoutePlaygroundOptions {
  return { repo, simulate };
}

const startTurn: PlaygroundTurn = {
  step: { kind: "session-start" },
  context: "",
  notes: [],
  matches: [],
  problem: undefined,
};

const promptTurn: PlaygroundTurn = {
  step: { kind: "prompt", prompt: "hi" },
  context: "Stock",
  notes: [{ name: "soup-stock", form: "content" }],
  matches: [
    { name: "soup-stock", score: 0.5 },
    { name: "ghost", score: 0.123 },
  ],
  problem: undefined,
};

describe("routePlayground: actions redirect", () => {
  test("start on an empty session redirects to the session with that step, and does not simulate", async () => {
    const repo = await repoReady;
    const { simulate, calls } = fakeSimulate();
    expect(await routePlayground("do=start", optionsFor(repo, simulate))).toStrictEqual({
      kind: "redirect",
      location: "/playground?step=start",
    });
    expect(calls).toStrictEqual([]);
  });

  test("compact appends a compact step", async () => {
    const repo = await repoReady;
    const { simulate } = fakeSimulate();
    expect(await routePlayground("do=compact", optionsFor(repo, simulate))).toStrictEqual({
      kind: "redirect",
      location: "/playground?step=compact",
    });
  });

  test("subagent appends a subagent step after the steps so far", async () => {
    const repo = await repoReady;
    const { simulate } = fakeSimulate();
    expect(
      await routePlayground("step=start&do=subagent", optionsFor(repo, simulate)),
    ).toStrictEqual({
      kind: "redirect",
      location: "/playground?step=start&step=subagent",
    });
  });

  test("prompt appends a prompt step, its colon encoded", async () => {
    const repo = await repoReady;
    const { simulate } = fakeSimulate();
    expect(await routePlayground("do=prompt&prompt=hi", optionsFor(repo, simulate))).toStrictEqual({
      kind: "redirect",
      location: "/playground?step=prompt%3Ahi",
    });
  });

  test("a prompt is kept as typed, colons and spaces included", async () => {
    const repo = await repoReady;
    const { simulate } = fakeSimulate();
    expect(
      await routePlayground("do=prompt&prompt=%20a%3A%20b%20", optionsFor(repo, simulate)),
    ).toStrictEqual({ kind: "redirect", location: "/playground?step=prompt%3A+a%3A+b+" });
  });

  test("CRLF and lone CR in a prompt become LF", async () => {
    const repo = await repoReady;
    const { simulate } = fakeSimulate();
    expect(
      await routePlayground("do=prompt&prompt=a%0D%0Ab%0Dc", optionsFor(repo, simulate)),
    ).toStrictEqual({ kind: "redirect", location: "/playground?step=prompt%3Aa%0Ab%0Ac" });
  });

  test("an add keeps the folder, after the steps", async () => {
    const repo = await repoReady;
    const { simulate } = fakeSimulate();
    expect(
      await routePlayground("step=start&cwd=%2Fwork%2Fa&do=compact", optionsFor(repo, simulate)),
    ).toStrictEqual({
      kind: "redirect",
      location: "/playground?step=start&step=compact&cwd=%2Fwork%2Fa",
    });
  });

  test("the folder's outer whitespace is trimmed in the redirect", async () => {
    const repo = await repoReady;
    const { simulate } = fakeSimulate();
    expect(
      await routePlayground("cwd=+%2Fwork%2Fa+&do=compact", optionsFor(repo, simulate)),
    ).toStrictEqual({
      kind: "redirect",
      location: "/playground?step=compact&cwd=%2Fwork%2Fa",
    });
  });

  test("undo drops the last step and keeps the others", async () => {
    const repo = await repoReady;
    const { simulate, calls } = fakeSimulate();
    expect(
      await routePlayground("step=start&step=compact&do=undo", optionsFor(repo, simulate)),
    ).toStrictEqual({ kind: "redirect", location: "/playground?step=start" });
    expect(calls).toStrictEqual([]);
  });

  test("undo with no step redirects with no step and keeps the folder", async () => {
    const repo = await repoReady;
    const { simulate } = fakeSimulate();
    expect(
      await routePlayground("cwd=%2Fwork%2Fa&do=undo", optionsFor(repo, simulate)),
    ).toStrictEqual({ kind: "redirect", location: "/playground?cwd=%2Fwork%2Fa" });
  });

  test("undo with no step and no folder redirects to the bare path", async () => {
    const repo = await repoReady;
    const { simulate } = fakeSimulate();
    expect(await routePlayground("do=undo", optionsFor(repo, simulate))).toStrictEqual({
      kind: "redirect",
      location: "/playground",
    });
  });

  test("reset drops every step and keeps the folder", async () => {
    const repo = await repoReady;
    const { simulate, calls } = fakeSimulate();
    expect(
      await routePlayground(
        "step=start&step=prompt%3Ahi&cwd=%2Fa&do=reset",
        optionsFor(repo, simulate),
      ),
    ).toStrictEqual({ kind: "redirect", location: "/playground?cwd=%2Fa" });
    expect(calls).toStrictEqual([]);
  });

  test("reset with a blank folder redirects to the bare path", async () => {
    const repo = await repoReady;
    const { simulate } = fakeSimulate();
    expect(
      await routePlayground("step=start&do=reset&cwd=%20%20", optionsFor(repo, simulate)),
    ).toStrictEqual({ kind: "redirect", location: "/playground" });
  });
});

describe("routePlayground: pages without an action", () => {
  test("an unknown action gives the page of the session, simulating its steps and folder", async () => {
    const repo = await repoReady;
    const { simulate, calls } = fakeSimulate();
    const answer = await routePlayground(
      "step=start&cwd=%2Fa&do=bogus",
      optionsFor(repo, simulate),
    );
    expect(answer).toStrictEqual({
      kind: "page",
      title: "Playground",
      body: expect.any(String),
    });
    expect(calls).toHaveLength(1);
    expect(calls[0]?.request).toStrictEqual({
      steps: [{ kind: "session-start" }],
      folder: "/a",
    });
  });

  test("no action gives the page with no notice and an empty draft", async () => {
    const repo = await repoReady;
    const { simulate } = fakeSimulate();
    const answer = await routePlayground("step=start&cwd=%2Fa", optionsFor(repo, simulate));
    expect(answer.kind).toBe("page");
    if (answer.kind !== "page") throw new Error("expected a page");
    expect(answer.body).not.toMatch(/class="playground-notice"/);
    expect(answer.body).toMatch(
      /<textarea id="playground-prompt" name="prompt" maxlength="2000"><\/textarea>/,
    );
  });

  test("a prompt action with an empty prompt is no action and gives the page", async () => {
    const repo = await repoReady;
    const { simulate, calls } = fakeSimulate();
    const answer = await routePlayground("do=prompt&prompt=", optionsFor(repo, simulate));
    expect(answer.kind).toBe("page");
    if (answer.kind !== "page") throw new Error("expected a page");
    expect({ body: answer.body, requests: calls.map((call) => call.request) }).toStrictEqual({
      body: expect.not.stringMatching(/class="playground-notice"/),
      requests: [{ steps: [], folder: undefined }],
    });
  });
});

describe("routePlayground: step limits", () => {
  test("an add at one step under maxSteps redirects with the step as the last one", async () => {
    const repo = await repoReady;
    const { simulate, calls } = fakeSimulate();
    const query = "step=compact&".repeat(maxSteps - 1) + "do=start";
    expect(await routePlayground(query, optionsFor(repo, simulate))).toStrictEqual({
      kind: "redirect",
      location: "/playground?" + "step=compact&".repeat(maxSteps - 1) + "step=start",
    });
    expect(calls).toStrictEqual([]);
  });

  test("an add when there are maxSteps steps gives the full page, without that step", async () => {
    const repo = await repoReady;
    const { simulate, calls } = fakeSimulate();
    const query = "step=compact&".repeat(maxSteps) + "do=start";
    expect(await routePlayground(query, optionsFor(repo, simulate))).toStrictEqual({
      kind: "page",
      title: "Playground",
      body: expect.stringMatching(
        /class="playground-notice">This session is full\. Undo or reset to go on\.</,
      ),
    });
    expect(calls).toHaveLength(1);
    expect(calls[0]?.request.steps).toHaveLength(maxSteps);
    expect(calls[0]?.request.steps.every((step) => step.kind === "compact")).toBe(true);
  });

  test("a full session's prompt add gives the prompt as the draft", async () => {
    const repo = await repoReady;
    const { simulate } = fakeSimulate();
    const query = "step=compact&".repeat(maxSteps) + "do=prompt&prompt=hi";
    const answer = await routePlayground(query, optionsFor(repo, simulate));
    expect(answer.kind).toBe("page");
    if (answer.kind !== "page") throw new Error("expected a page");
    expect(answer.body).toMatch(
      /<textarea id="playground-prompt" name="prompt" maxlength="2000">hi<\/textarea>/,
    );
  });

  test("a full session's non-prompt add gives an empty draft", async () => {
    const repo = await repoReady;
    const { simulate } = fakeSimulate();
    const query = "step=compact&".repeat(maxSteps) + "do=subagent";
    const answer = await routePlayground(query, optionsFor(repo, simulate));
    expect(answer.kind).toBe("page");
    if (answer.kind !== "page") throw new Error("expected a page");
    expect(answer.body).toMatch(
      /<textarea id="playground-prompt" name="prompt" maxlength="2000"><\/textarea>/,
    );
  });

  test("undo on a full session still redirects, with one step fewer", async () => {
    const repo = await repoReady;
    const { simulate } = fakeSimulate();
    const query = "step=compact&".repeat(maxSteps) + "do=undo";
    expect(await routePlayground(query, optionsFor(repo, simulate))).toStrictEqual({
      kind: "redirect",
      location:
        "/playground?" +
        Array(maxSteps - 1)
          .fill("step=compact")
          .join("&"),
    });
  });

  test("an href of exactly maxHrefLength characters still redirects", async () => {
    const repo = await repoReady;
    const { simulate } = fakeSimulate();
    const prompt = "a".repeat(maxHrefLength - "/playground?step=prompt%3A".length);
    const answer = await routePlayground(`do=prompt&prompt=${prompt}`, optionsFor(repo, simulate));
    expect(answer).toStrictEqual({
      kind: "redirect",
      location: "/playground?step=prompt%3A" + prompt,
    });
    if (answer.kind !== "redirect") throw new Error("expected a redirect");
    expect(answer.location).toHaveLength(maxHrefLength);
  });

  test("an href longer than maxHrefLength gives the page without that step, with the prompt as draft", async () => {
    const repo = await repoReady;
    const { simulate, calls } = fakeSimulate();
    const prompt = "a".repeat(maxHrefLength - "/playground?step=prompt%3A".length + 1);
    const answer = await routePlayground(`do=prompt&prompt=${prompt}`, optionsFor(repo, simulate));
    expect(answer).toStrictEqual({
      kind: "page",
      title: "Playground",
      body: expect.stringMatching(
        new RegExp(
          `class="playground-notice">This prompt does not fit in the address\\. Shorten it to go on\\.</[\\s\\S]*<textarea id="playground-prompt" name="prompt" maxlength="2000">a{${prompt.length}}</textarea>`,
        ),
      ),
    });
    expect(calls).toHaveLength(1);
    expect(calls[0]?.request).toStrictEqual({ steps: [], folder: undefined });
  });
});

describe("routePlayground: the page", () => {
  test("is titled Playground and simulates the repo, the steps and the folder once", async () => {
    const repo = await repoReady;
    const { simulate, calls } = fakeSimulate();
    const answer = await routePlayground("step=start&cwd=%2Fa", optionsFor(repo, simulate));
    expect({
      answer,
      calls: calls.map((call) => ({ sameRepo: call.repo === repo, request: call.request })),
    }).toStrictEqual({
      answer: { kind: "page", title: "Playground", body: expect.any(String) },
      calls: [
        {
          sameRepo: true,
          request: { steps: [{ kind: "session-start" }], folder: "/a" },
        },
      ],
    });
  });

  test("shows the turns in order, one per step", async () => {
    const repo = await repoReady;
    const { simulate } = fakeSimulate([startTurn, promptTurn]);
    const answer = await routePlayground("step=start&step=prompt%3Ahi", optionsFor(repo, simulate));
    expect(answer.kind).toBe("page");
    if (answer.kind !== "page") throw new Error("expected a page");
    expect(answer.body).toMatch(
      /<ol class="playground-turns">[\s\S]*<h2>Session start<\/h2>[\s\S]*<h2>Prompt<\/h2>[\s\S]*<\/ol>/,
    );
  });

  test("links a match to its note's page, and shows an unknown name as plain text with the score in two decimals", async () => {
    const repo = await repoReady;
    const { simulate } = fakeSimulate([promptTurn]);
    const answer = await routePlayground("step=prompt%3Ahi", optionsFor(repo, simulate));
    expect(answer.kind).toBe("page");
    if (answer.kind !== "page") throw new Error("expected a page");
    expect(answer.body).toMatch(
      /<a href="\/path\/recipes%2Fsoup-stock\.md">soup-stock<\/a> <span class="score">0\.50<\/span>/,
    );
    expect(answer.body).toMatch(/ghost <span class="score">0\.12<\/span>/);
    expect(answer.body).not.toMatch(/<a href="[^"]*">ghost<\/a>/);
  });

  test("starts with the intro paragraph", async () => {
    const repo = await repoReady;
    const { simulate } = fakeSimulate();
    const answer = await routePlayground("", optionsFor(repo, simulate));
    expect(answer.kind).toBe("page");
    if (answer.kind !== "page") throw new Error("expected a page");
    expect(answer.body).toMatch(/<p class="playground-intro">[^<]*<\/p>/);
  });

  test("has the form with one hidden step input per step, in order", async () => {
    const repo = await repoReady;
    const { simulate } = fakeSimulate();
    const answer = await routePlayground("step=start&step=prompt%3Ahi", optionsFor(repo, simulate));
    expect(answer.kind).toBe("page");
    if (answer.kind !== "page") throw new Error("expected a page");
    expect(answer.body).toMatch(
      /<form class="playground" method="get" action="\/playground">[\s\S]*<input type="hidden" name="step" value="start">[\s\S]*<input type="hidden" name="step" value="prompt:hi">/,
    );
  });

  test("shows the folder in the working folder input", async () => {
    const repo = await repoReady;
    const { simulate } = fakeSimulate();
    const answer = await routePlayground("cwd=%2Fwork%2Fa", optionsFor(repo, simulate));
    expect(answer.kind).toBe("page");
    if (answer.kind !== "page") throw new Error("expected a page");
    expect(answer.body).toMatch(
      /<label for="playground-cwd">Working folder<\/label>[\s\S]*<input id="playground-cwd" name="cwd" value="\/work\/a">/,
    );
  });

  test("shows an empty working folder input when there is no folder", async () => {
    const repo = await repoReady;
    const { simulate } = fakeSimulate();
    const answer = await routePlayground("", optionsFor(repo, simulate));
    expect(answer.kind).toBe("page");
    if (answer.kind !== "page") throw new Error("expected a page");
    expect(answer.body).toMatch(/<input id="playground-cwd" name="cwd" value="">/);
  });

  test("with no step, the buttons omit undo and reset", async () => {
    const repo = await repoReady;
    const { simulate } = fakeSimulate();
    const answer = await routePlayground("", optionsFor(repo, simulate));
    expect(answer.kind).toBe("page");
    if (answer.kind !== "page") throw new Error("expected a page");
    expect(answer.body).toMatch(
      /<button type="submit" name="do" value="prompt">Send prompt<\/button>/,
    );
    expect(answer.body).toMatch(
      /<button type="submit" name="do" value="start">Start session<\/button>/,
    );
    expect(answer.body).toMatch(
      /<button type="submit" name="do" value="subagent">Start subagent<\/button>/,
    );
    expect(answer.body).toMatch(
      /<button type="submit" name="do" value="compact">Compact<\/button>/,
    );
    expect(answer.body).not.toMatch(/name="do" value="undo"/);
    expect(answer.body).not.toMatch(/name="do" value="reset"/);
  });

  test("with a step, the buttons include undo and reset", async () => {
    const repo = await repoReady;
    const { simulate } = fakeSimulate();
    const answer = await routePlayground("step=start", optionsFor(repo, simulate));
    expect(answer.kind).toBe("page");
    if (answer.kind !== "page") throw new Error("expected a page");
    expect(answer.body).toMatch(
      /<button type="submit" name="do" value="undo">Undo last step<\/button>/,
    );
    expect(answer.body).toMatch(/<button type="submit" name="do" value="reset">Reset<\/button>/);
  });

  test("with no turn, says there are no steps yet and has no turn list", async () => {
    const repo = await repoReady;
    const { simulate } = fakeSimulate([]);
    const answer = await routePlayground("", optionsFor(repo, simulate));
    expect(answer.kind).toBe("page");
    if (answer.kind !== "page") throw new Error("expected a page");
    expect(answer.body).toMatch(
      /<p class="playground-empty">No steps yet\. Start a session or send a prompt\.<\/p>/,
    );
    expect(answer.body).not.toMatch(/class="playground-turns"/);
  });

  test("a turn with context lists its notes, the size in characters and the context text", async () => {
    const repo = await repoReady;
    const { simulate } = fakeSimulate([promptTurn]);
    const answer = await routePlayground("step=prompt%3Ahi", optionsFor(repo, simulate));
    expect(answer.kind).toBe("page");
    if (answer.kind !== "page") throw new Error("expected a page");
    expect(answer.body).toMatch(/<h3>Added to the context<\/h3>/);
    expect(answer.body).toMatch(
      /<ul class="playground-notes">[\s\S]*<a href="\/path\/recipes%2Fsoup-stock\.md">soup-stock<\/a> <span class="form">content<\/span>/,
    );
    expect(answer.body).toMatch(/<p class="playground-size">5 characters<\/p>/);
    expect(answer.body).toMatch(/<pre class="playground-context">Stock<\/pre>/);
  });

  test("a turn with empty context says nothing is added to the context", async () => {
    const repo = await repoReady;
    const { simulate } = fakeSimulate([startTurn]);
    const answer = await routePlayground("step=start", optionsFor(repo, simulate));
    expect(answer.kind).toBe("page");
    if (answer.kind !== "page") throw new Error("expected a page");
    expect(answer.body).toMatch(
      /<p class="playground-nothing">Nothing is added to the context\.<\/p>/,
    );
  });

  test("a refused add shows its notice above the form", async () => {
    const repo = await repoReady;
    const { simulate } = fakeSimulate();
    const query = "step=compact&".repeat(maxSteps) + "do=start";
    const answer = await routePlayground(query, optionsFor(repo, simulate));
    expect(answer.kind).toBe("page");
    if (answer.kind !== "page") throw new Error("expected a page");
    expect(answer.body).toMatch(
      /<p class="playground-notice">This session is full\. Undo or reset to go on\.<\/p>/,
    );
  });

  test("a draft is escaped", async () => {
    const repo = await repoReady;
    const { simulate } = fakeSimulate();
    const query = "step=compact&".repeat(maxSteps) + "do=prompt&prompt=%3Ci%3E";
    const answer = await routePlayground(query, optionsFor(repo, simulate));
    expect(answer.kind).toBe("page");
    if (answer.kind !== "page") throw new Error("expected a page");
    expect(answer.body).toMatch(
      /<textarea id="playground-prompt" name="prompt" maxlength="2000">&lt;i&gt;<\/textarea>/,
    );
    expect(answer.body).not.toMatch(/<i>/);
  });

  test("a rejecting simulate rejects the page", async () => {
    const repo = await repoReady;
    const simulate: SimulateSession = () => Promise.reject(new Error("simulate failed"));
    await expect(routePlayground("step=start", optionsFor(repo, simulate))).rejects.toThrow(
      "simulate failed",
    );
  });
});
