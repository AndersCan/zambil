/** The message of an error, or the text of any other thrown value. */
export function describeError(error: unknown): string {
  if (error instanceof Error) return error.message;
  try {
    return String(error);
  } catch {
    // An object with no way to become a string, such as one with a null prototype.
    return Object.prototype.toString.call(error);
  }
}
