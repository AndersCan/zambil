import { createHash } from "node:crypto";

/** The lowercase hex SHA-256 of `text` as UTF-8. Equal hashes mean equal texts. */
export function contentHash(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}
