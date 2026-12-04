/** The OpenCode binary the spike runs: OPENCODE_BIN, else `opencode` on PATH. */
export function opencodeBinFrom(env: NodeJS.ProcessEnv): string {
  return env.OPENCODE_BIN ?? "opencode";
}

/** Everything the spike reads from the process, once, at load. */
export const config = {
  opencodeBin: opencodeBinFrom(process.env),
  shellPath: process.env.PATH,
};
