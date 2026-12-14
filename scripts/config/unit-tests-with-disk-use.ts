/** The unit tests that still touch the disk; the list only shrinks. */
export const unitTestsWithDiskUse: readonly string[] = [
  "apps/cli/src/host/create-note-text.contract.test.ts",
  "apps/cli/src/host/create-note-text.test.ts",
  "apps/cli/src/host/host-command.contract.test.ts",
  "apps/cli/src/host/host-command.test.ts",
  "apps/cli/src/host/rename-note-text.contract.test.ts",
  "apps/cli/src/host/rename-note-text.test.ts",
  "apps/cli/src/host/save-note-text.contract.test.ts",
  "apps/cli/src/host/save-note-text.test.ts",
  "apps/cli/src/preview/preview-command.contract.test.ts",
  "apps/cli/src/preview/preview-command.review.test.ts",
  "apps/cli/src/preview/preview-command.test.ts",
  "apps/cli/src/preview/run-preview.contract.test.ts",
  "apps/cli/src/preview/run-preview.test.ts",
  "apps/cli/src/rename/rename-command.test.ts",
  "apps/cli/src/rename/rename-note.test.ts",
  "apps/cli/src/save/save-command.test.ts",
];
