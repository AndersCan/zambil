/** The message of an error, or the text of any other thrown value. */
export function describeError(error: unknown): string {
  try {
    if (error instanceof Error) return String(error.message);
    return String(error);
  } catch {
    // An object with no string form, such as a null prototype, or a revoked proxy.
    try {
      return Object.prototype.toString.call(error);
    } catch {
      return "unknown error";
    }
  }
}
