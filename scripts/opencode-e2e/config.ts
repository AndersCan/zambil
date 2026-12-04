/** Everything the spike reads from the process, once, at load. */
export const config = {
  /** The OpenCode binary the spike runs: OPENCODE_BIN, else `opencode` on PATH. */
  opencodeBin: process.env.OPENCODE_BIN ?? "opencode",
  shellPath: process.env.PATH ?? "",
};
