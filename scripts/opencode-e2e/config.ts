/** The one module that reads the environment: the OpenCode binary (OPENCODE_BIN, else "") and PATH. */
export const config = {
  opencodeBin: process.env.OPENCODE_BIN ?? "",
  shellPath: process.env.PATH,
};
