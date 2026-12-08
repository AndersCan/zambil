/** True when the environment says CI runs the tests: a missing OpenCode then fails the proof instead of skipping it. */
export function isCi(env: Record<string, string | undefined>): boolean {
  return env.CI === "true";
}

/** The one module that reads the environment: the OpenCode binary (OPENCODE_BIN, else opencode on PATH), PATH, and whether CI runs the tests. */
export const config = {
  opencodeBin: process.env.OPENCODE_BIN || "opencode",
  shellPath: process.env.PATH,
  inCi: isCi(process.env),
};
