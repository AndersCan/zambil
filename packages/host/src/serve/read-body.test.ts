import { describe, expect, test } from "vite-plus/test";
import { readBody } from "./read-body.ts";

async function* chunksOf(parts: Uint8Array[]): AsyncGenerator<Uint8Array> {
  for (const part of parts) yield part;
}

describe("readBody extra cases", () => {
  test("empty chunks between data chunks add no bytes", async () => {
    const result = await readBody(
      chunksOf([new Uint8Array(0), new Uint8Array([0x61]), new Uint8Array(0)]),
      { limit: 1 },
    );
    expect(result).toStrictEqual({ ok: true, value: "a" });
  });

  test("a body of only empty chunks is the empty text", async () => {
    const result = await readBody(chunksOf([new Uint8Array(0)]), { limit: 0 });
    expect(result).toStrictEqual({ ok: true, value: "" });
  });

  test("a lone continuation byte gives invalid-utf8", async () => {
    const result = await readBody(chunksOf([new Uint8Array([0x61, 0x80, 0x62])]), {
      limit: 10,
    });
    expect(result).toStrictEqual({ ok: false, error: "invalid-utf8" });
  });

  test("a body over the limit is too-large even when its bytes are not UTF-8", async () => {
    const result = await readBody(chunksOf([new Uint8Array([0xff, 0xff, 0xff])]), {
      limit: 2,
    });
    expect(result).toStrictEqual({ ok: false, error: "too-large" });
  });
});
