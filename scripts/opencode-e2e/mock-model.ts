import type { IncomingMessage, ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { createServer } from "node:http";

function isAddressInfo(value: unknown): value is AddressInfo {
  return (
    typeof value === "object" && value !== null && "port" in value && typeof value.port === "number"
  );
}

/** One chat request body the mock model received. Only the fields the cases read are typed. */
export interface RequestBody {
  /** Absent on OpenCode's title-generator request. */
  tools?: { function: { name: string } }[];
  messages: { role: string }[];
}

/** Decides the streamed reply to one request body. */
export type Reply = (body: RequestBody) => string;

export interface MockModel {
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

/** The names of the tools a request offers. */
export function toolNames(body: RequestBody): string[] {
  return (body.tools ?? []).map((tool) => tool.function.name);
}

/** How many tool-role messages a request carries. */
export function toolResultCount(body: RequestBody): number {
  return body.messages.filter((message) => message.role === "tool").length;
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
      const raw = Buffer.concat(chunks);
      const body: RequestBody = JSON.parse(raw.toString("utf8"));
      requests.push(body);
      response.writeHead(200, { "content-type": "text/event-stream" });
      response.end(reply(body));
    });
  });
  return new Promise((resolve, reject) => {
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!isAddressInfo(address)) {
        reject(new Error("mock model has no TCP address"));
        return;
      }
      const { port } = address;
      resolve({
        url: `http://127.0.0.1:${String(port)}/v1`,
        requests,
        close: () => server.close(),
      });
    });
  });
}
