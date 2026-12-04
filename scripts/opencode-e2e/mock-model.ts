import type { IncomingMessage, Server, ServerResponse } from "node:http";
import { createServer } from "node:http";

/** One request body the mock model received, parsed as JSON. */
export type RequestBody = Record<string, unknown>;

/** Decides the streamed reply to one request body. */
export type Reply = (body: RequestBody) => string;

export interface MockModel {
  server: Server;
  /** The OpenAI-compatible base URL for the provider config. */
  url: string;
  requests: RequestBody[];
  close: () => void;
}

export interface StreamOptions {
  delta: Record<string, unknown>;
  finish: "stop" | "tool_calls";
}

export interface ToolCallOptions {
  name: string;
  args: Record<string, unknown>;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** The names of the tools a request offers. */
function toolNames(body: RequestBody): string[] {
  const names: string[] = [];
  const tools: unknown = body.tools;
  if (!Array.isArray(tools)) return names;
  for (const tool of tools) {
    const definition: unknown = isRecord(tool) ? tool.function : undefined;
    const toolName: unknown = isRecord(definition) ? definition.name : undefined;
    if (typeof toolName === "string") names.push(toolName);
  }
  return names;
}

/** Whether a request offers the named tool. */
export function offers(body: RequestBody, name: string): boolean {
  return toolNames(body).includes(name);
}

/** How many tool-role messages a request carries. */
export function toolResultCount(body: RequestBody): number {
  const messages: unknown = body.messages;
  if (!Array.isArray(messages)) return 0;
  return messages.filter((message) => isRecord(message) && message.role === "tool").length;
}

/** Server-sent events for one streamed reply, ending with the done marker. */
function streamOf(options: StreamOptions): string {
  const base = { id: "chatcmpl-acme", object: "chat.completion.chunk", created: 0, model: "acme" };
  const events = [
    { ...base, choices: [{ index: 0, delta: options.delta, finish_reason: undefined }] },
    { ...base, choices: [{ index: 0, delta: {}, finish_reason: options.finish }] },
  ];
  let body = "";
  for (const event of events) body += `data: ${JSON.stringify(event)}\n\n`;
  return `${body}data: [DONE]\n\n`;
}

export function textReply(text: string): string {
  return streamOf({ delta: { role: "assistant", content: text }, finish: "stop" });
}

export function toolCallReply(options: ToolCallOptions): string {
  const call = {
    index: 0,
    id: `call_${options.name}`,
    type: "function",
    function: { name: options.name, arguments: JSON.stringify(options.args) },
  };
  return streamOf({ delta: { role: "assistant", tool_calls: [call] }, finish: "tool_calls" });
}

/** Starts a local OpenAI-compatible server that answers each request with `reply`. */
export function startMockModel(reply: Reply): Promise<MockModel> {
  const requests: RequestBody[] = [];
  const server = createServer((request: IncomingMessage, response: ServerResponse) => {
    const chunks: Buffer[] = [];
    request.on("data", (chunk: Buffer) => {
      chunks.push(chunk);
    });
    request.on("end", () => {
      const raw = Buffer.concat(chunks).toString("utf8");
      let parsed: unknown;
      try {
        parsed = JSON.parse(raw);
      } catch {
        response.writeHead(400);
        response.end();
        return;
      }
      const body: RequestBody = isRecord(parsed) ? parsed : {};
      requests.push(body);
      response.writeHead(200, { "content-type": "text/event-stream" });
      response.end(reply(body));
    });
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port = typeof address === "object" && address !== null ? address.port : 0;
      resolve({
        server,
        url: `http://127.0.0.1:${String(port)}/v1`,
        requests,
        close: () => server.close(),
      });
    });
  });
}
