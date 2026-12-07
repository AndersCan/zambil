/**
 * Lowercases `text`, turns each run of characters that are not a letter or a decimal digit into one `-`, and trims leading and trailing `-`. Returns `""` when nothing is left.
 */
export function headingSlug(text: string): string {
  const separatorRun = /[^\p{L}\p{Nd}]+/gu;
  const edgeHyphens = /^-+|-+$/g;
  return text.toLowerCase().replace(separatorRun, "-").replace(edgeHyphens, "");
}
