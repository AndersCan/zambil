import { describe, expect, test } from "vite-plus/test";
import { readBody } from "./read-body.ts";

async function* chunksOf(parts: Uint8Array[]): AsyncGenerator<Uint8Array> {
  for (const part of parts) yield part;
}

function bytes(...values: number[]): Uint8Array {
  return new Uint8Array(values);
}

describe("readBody", () => {
  test("joins the chunks and decodes them as UTF-8", async () => {
    const result = await readBody(chunksOf([bytes(0x68, 0x69), bytes(0x21)]), { limit: 10 });
    expect(result).toStrictEqual({ ok: true, value: "hi!" });
  });

  test("a multi-byte character split across two chunks is decoded whole", async () => {
    // "é" is C3 A9 in UTF-8; the first byte is in one chunk and the second in the next.
    const result = await readBody(chunksOf([bytes(0x61, 0xc3), bytes(0xa9, 0x62)]), { limit: 10 });
    expect(result).toStrictEqual({ ok: true, value: "aéb" });
  });

  test("a three-byte character split across three chunks is decoded whole", async () => {
    // "€" is E2 82 AC in UTF-8.
    const result = await readBody(chunksOf([bytes(0xe2), bytes(0x82), bytes(0xac)]), {
      limit: 3,
    });
    expect(result).toStrictEqual({ ok: true, value: "€" });
  });

  test("an empty body is the empty text", async () => {
    const result = await readBody(chunksOf([]), { limit: 0 });
    expect(result).toStrictEqual({ ok: true, value: "" });
  });

  test("a body of exactly the limit in bytes is accepted", async () => {
    const result = await readBody(chunksOf([bytes(0x68, 0x65), bytes(0x6c, 0x6c, 0x6f)]), {
      limit: 5,
    });
    expect(result).toStrictEqual({ ok: true, value: "hello" });
  });

  test("a body one byte over the limit gives too-large", async () => {
    const result = await readBody(chunksOf([bytes(0x68, 0x65), bytes(0x6c, 0x6c, 0x6f)]), {
      limit: 4,
    });
    expect(result).toStrictEqual({ ok: false, error: "too-large" });
  });

  test("the limit counts bytes, so a two-byte character is over a one-byte limit", async () => {
    const result = await readBody(chunksOf([bytes(0xc3, 0xa9)]), { limit: 1 });
    expect(result).toStrictEqual({ ok: false, error: "too-large" });
  });

  test("a two-byte character that fits the limit exactly is accepted", async () => {
    const result = await readBody(chunksOf([bytes(0xc3, 0xa9)]), { limit: 2 });
    expect(result).toStrictEqual({ ok: true, value: "é" });
  });

  test("once the limit is passed, the rest of the chunks are not read", async () => {
    const pulled = { count: 0 };
    async function* counting(): AsyncGenerator<Uint8Array> {
      for (const part of [bytes(0x61, 0x62), bytes(0x63, 0x64, 0x65), bytes(0x66)]) {
        pulled.count += 1;
        yield part;
      }
    }
    const result = await readBody(counting(), { limit: 4 });
    expect(result).toStrictEqual({ ok: false, error: "too-large" });
    expect(pulled.count).toStrictEqual(2);
  });

  test("a byte that is not UTF-8 gives invalid-utf8", async () => {
    const result = await readBody(chunksOf([bytes(0x61, 0xff)]), { limit: 10 });
    expect(result).toStrictEqual({ ok: false, error: "invalid-utf8" });
  });

  test("a character cut off at the end of the body gives invalid-utf8", async () => {
    const result = await readBody(chunksOf([bytes(0x61, 0xc3)]), { limit: 10 });
    expect(result).toStrictEqual({ ok: false, error: "invalid-utf8" });
  });
});
