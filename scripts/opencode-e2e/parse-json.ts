/** Parses JSON this spike did not write: OpenCode's request bodies and its plugin log lines. */
export function parseJson<T>(text: string): T {
  return JSON.parse(text) as T;
}
