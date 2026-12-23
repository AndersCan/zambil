import { describe, expect, test } from "vite-plus/test";
import { Readable } from "node:stream";
import { standardInput } from "./standard-input.ts";

const emoji = Buffer.from("caf\u00e9 \u{1f600}");

describe("standardInput", () => {
  test.each([
    { name: "no bytes", chunks: [], text: "", isUtf8: true },
    {
      name: "a character split over two chunks",
      chunks: [emoji.subarray(0, 8), emoji.subarray(8)],
      text: "caf\u00e9 \u{1f600}",
      isUtf8: true,
    },
    { name: "a byte order mark", chunks: [Buffer.from("\ufeffText")], text: "Text", isUtf8: true },
    {
      name: "a Latin-1 byte",
      chunks: [Buffer.from("caf\u00e9", "latin1")],
      text: "caf\ufffd",
      isUtf8: false,
    },
    {
      name: "a character cut off at the end",
      chunks: [emoji.subarray(0, 8)],
      text: "caf\u00e9 \ufffd",
      isUtf8: false,
    },
  ])("$name", async ({ chunks, text, isUtf8 }) => {
    const input = standardInput(Readable.from(chunks, { objectMode: false }));
    const read = await input.readAll();
    expect({ read, isUtf8: input.isUtf8?.() }).toEqual({ read: text, isUtf8 });
  });

  test("a terminal gives empty text at once", async () => {
    const terminal = Object.assign(new Readable({ read: () => undefined }), { isTTY: true });
    expect(await standardInput(terminal).readAll()).toBe("");
  });
});
