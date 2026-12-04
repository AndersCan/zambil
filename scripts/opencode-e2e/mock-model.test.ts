import { describe, expect, test } from "vite-plus/test";
import { offers, startMockModel, textReply, toolCallReply, toolResultCount } from "./mock-model.ts";

describe("mock model request guards", () => {
  test("offers is false when tools is missing or not an array", () => {
    expect(offers({}, "task")).toBe(false);
    expect(offers({ tools: "task" }, "task")).toBe(false);
  });

  test("offers ignores tool entries that are not records with a string name", () => {
    const body = {
      tools: [
        null,
        "task",
        { function: null },
        { function: { name: 7 } },
        { function: { name: "task" } },
      ],
    };
    expect(offers(body, "task")).toBe(true);
    expect(offers({ tools: [null, { function: { name: 7 } }] }, "task")).toBe(false);
  });

  test("toolResultCount is 0 when messages is not an array", () => {
    expect(toolResultCount({})).toBe(0);
    expect(toolResultCount({ messages: { role: "tool" } })).toBe(0);
  });

  test("toolResultCount counts only tool-role messages", () => {
    const messages = [{ role: "user" }, null, { role: "tool" }, { role: "tool" }];
    expect(toolResultCount({ messages })).toBe(2);
  });
});

describe("mock model replies", () => {
  test("a text reply streams the text and ends with the done marker", () => {
    const stream = textReply("hi");
    expect(stream).toContain('"content":"hi"');
    expect(stream).toContain('"finish_reason":"stop"');
    expect(stream.endsWith("data: [DONE]\n\n")).toBe(true);
  });

  test("a tool-call reply carries the name and JSON arguments", () => {
    const stream = toolCallReply({ name: "task", args: { prompt: "look" } });
    expect(stream).toContain('"name":"task"');
    expect(stream).toContain('"arguments":"{\\"prompt\\":\\"look\\"}"');
    expect(stream).toContain('"finish_reason":"tool_calls"');
  });
});

describe("mock model server", () => {
  test("records a parsed body, decoding multi-byte UTF-8 as one string", async () => {
    const mock = await startMockModel(() => textReply("ok"));
    try {
      const response = await fetch(`${mock.url}/chat/completions`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ messages: [{ role: "user", content: "héllo ✓" }] }),
      });
      expect(response.status).toBe(200);
      await response.text();
      expect(mock.requests).toEqual([{ messages: [{ role: "user", content: "héllo ✓" }] }]);
    } finally {
      mock.close();
    }
  });

  test("replies 400 to a body that is not JSON, and records nothing", async () => {
    const mock = await startMockModel(() => textReply("ok"));
    try {
      const response = await fetch(`${mock.url}/chat/completions`, {
        method: "POST",
        body: "{not json",
      });
      expect(response.status).toBe(400);
      await response.text();
      expect(mock.requests).toEqual([]);
    } finally {
      mock.close();
    }
  });
});
