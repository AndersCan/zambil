/** One note of the demo notes folder, as its file holds it. */
export interface DemoNote {
  name: string;
  text: string;
}

/** What the landing page shows: real zambil output for the demo notes, recorded by record-demo.ts. */
export interface Demo {
  notes: DemoNote[];
  /** What zambil adds when a session starts. */
  sessionStart: string;
  prompt: string;
  /** What zambil adds for the prompt. */
  promptContext: string;
  /** The `zambil load` command the agent runs for the offered note, and what it prints. */
  load: { command: string; output: string };
}

/** The folder name the page shows in place of the temporary one the recording used. */
export const SHOWN_REPO = "~/zambil-notes";

/** The temporary folder the recording used. */
export interface TidyOptions {
  repo: string;
}

/** Puts SHOWN_REPO in place of the recording's temporary folder, and drops the timing line, which varies run to run. */
export function tidyOutput(output: string, options: TidyOptions): string {
  const lines = output.split(options.repo).join(SHOWN_REPO).split("\n");
  const kept = lines.filter((line) => !line.startsWith("Took "));
  return kept.join("\n").trim();
}
