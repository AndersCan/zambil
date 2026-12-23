import { buffer as readBytes } from "node:stream/consumers";
import type { CommandInput } from "./command.ts";
import { isUtf8 } from "node:buffer";
import type { Readable } from "node:stream";

/** Reads the text of a stream, such as `process.stdin`. A terminal reads as empty text. */
export function standardInput(stream: Readable & { isTTY?: boolean }): CommandInput {
  let bytes: Buffer = Buffer.alloc(0);
  return {
    readAll: async () => {
      if (stream.isTTY !== true) bytes = await readBytes(stream);
      return new TextDecoder().decode(bytes);
    },
    isUtf8: () => isUtf8(bytes),
  };
}
