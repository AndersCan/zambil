import { describe, expect, test } from "vite-plus/test";
import { startMockModel, textReply } from "./mock-model.ts";

describe("mock model request handling", () => {
  test("a body that is not a JSON object gets 400 and is not recorded", async () => {
    const mock = await startMockModel(() => textReply("hi"));
    try {
      const response = await fetch(`${mock.url}/chat/completions`, {
        method: "POST",
        body: "not json",
      });
      expect({ status: response.status, requests: mock.requests }).toEqual({
        status: 400,
        requests: [],
      });
    } finally {
      mock.close();
    }
  });

  test("a JSON object body is recorded and answered with a stream", async () => {
    const mock = await startMockModel(() => textReply("hi"));
    try {
      const response = await fetch(`${mock.url}/chat/completions`, {
        method: "POST",
        body: JSON.stringify({ model: "acme" }),
      });
      expect({
        status: response.status,
        body: await response.text(),
        requests: mock.requests,
      }).toEqual({
        status: 200,
        body: expect.stringContaining('"content":"hi"'),
        requests: [{ model: "acme" }],
      });
    } finally {
      mock.close();
    }
  });
});
