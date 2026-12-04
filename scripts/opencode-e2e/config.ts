/** The one module that reads the environment: the OpenCode binary (OPENCODE_BIN, else `opencode` on PATH) and PATH. */
export const config = {
  opencodeBin: process.env.OPENCODE_BIN ?? "opencode",
  shellPath: process.env.PATH,
};
