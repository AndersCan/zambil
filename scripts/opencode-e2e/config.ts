/**
 * True when CI runs the tests and has not opted out with OPENCODE_PROOF=skip (pull requests without the
 * opencode label): a missing OpenCode then fails the proof instead of skipping it.
 */
export function isProofRequired(env: Record<string, string | undefined>): boolean {
  return env.CI === "true" && env.OPENCODE_PROOF !== "skip";
}

/** The one module that reads the environment: the OpenCode binary (OPENCODE_BIN, else opencode on PATH), PATH, and whether the proof must run. */
export const config = {
  opencodeBin: process.env.OPENCODE_BIN || "opencode",
  shellPath: process.env.PATH,
  proofRequired: isProofRequired(process.env),
};
