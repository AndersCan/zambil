/** How long a preview took, in milliseconds: all of it, and the similarity match alone. */
export interface PreviewTiming {
  totalMs: number;
  similarMs: number;
}

/** The text that the hook would add to the context, and how long it took to make. */
export interface Preview {
  context: string;
  timing: PreviewTiming;
}

/**
 * The text `zambil preview` prints: the context (or a nothing-added line), one empty line, then the
 * rounded timing line. A caller must know the context is kept as it is, with one `\n` added only when
 * it lacks a trailing newline, and that an empty context is replaced by the nothing-added line.
 */
export function formatPreview(preview: Preview): string {
  const contextPart =
    preview.context === "" ? NOTHING_ADDED_LINE : withTrailingNewline(preview.context);
  const totalMs = Math.round(preview.timing.totalMs);
  const similarMs = Math.round(preview.timing.similarMs);
  return `${contextPart}\nTook ${totalMs} ms, ${similarMs} ms of it to find similar notes.\n`;
}

const NOTHING_ADDED_LINE = "Nothing would be added.\n";

function withTrailingNewline(text: string): string {
  return text.endsWith("\n") ? text : `${text}\n`;
}
