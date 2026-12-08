import { left, right, wrap } from "@zambil/core/either";
import type { Either } from "@zambil/core/either";

/** The most bytes a body may have. */
export interface ReadBodyOptions {
  limit: number;
}

/** Reads the whole body as UTF-8 text; a caller gets `too-large` as soon as the limit is passed, without reading further. */
export async function readBody(
  chunks: AsyncIterable<Uint8Array>,
  options: ReadBodyOptions,
): Promise<Either<"too-large" | "invalid-utf8", string>> {
  const parts: Uint8Array[] = [];
  let total = 0;
  for await (const chunk of chunks) {
    total += chunk.byteLength;
    if (total > options.limit) return left("too-large");
    parts.push(chunk);
  }
  return decodeUtf8(joinBytes(parts));
}

function joinBytes(parts: Uint8Array[]): Uint8Array {
  let total = 0;
  for (const part of parts) total += part.byteLength;
  const joined = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    joined.set(part, offset);
    offset += part.byteLength;
  }
  return joined;
}

async function decodeUtf8(bytes: Uint8Array): Promise<Either<"invalid-utf8", string>> {
  const decoder = new TextDecoder("utf-8", { fatal: true });
  const decoded = await wrap(Promise.resolve().then(() => decoder.decode(bytes)));
  if (!decoded.ok) return left("invalid-utf8");
  return right(decoded.value);
}
