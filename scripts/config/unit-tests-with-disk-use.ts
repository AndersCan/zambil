/** The unit tests that still touch the disk; the list only shrinks. */
export const unitTestsWithDiskUse: readonly string[] = [
  "apps/cli/src/host/create-note-text.contract.test.ts",
  "apps/cli/src/host/create-note-text.test.ts",
  "apps/cli/src/host/host-command.contract.test.ts",
  "apps/cli/src/host/host-command.test.ts",
  "apps/cli/src/host/save-note-text.contract.test.ts",
  "apps/cli/src/host/save-note-text.test.ts",
  "apps/cli/src/save/save-command.test.ts",
];
