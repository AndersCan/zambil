/** The settings the OpenCode e2e reads from the environment, read once at load. */
export const opencodeBin: string = process.env.OPENCODE_BIN ?? "opencode";
export const shellPath: string = process.env.PATH ?? "";
