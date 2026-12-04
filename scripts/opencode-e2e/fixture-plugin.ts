/**
 * The spike plugin for T1. It is not zambil's plugin: it only shows what OpenCode accepts.
 * For each user message it looks up the session's parent with client.session.get, appends one
 * line to the log at `logPath`, and adds one synthetic text part: SPIKE-CHILD in a subagent
 * session, SPIKE-PROMPT in a top-level one. It imports only node:fs.
 */

export interface SpikePluginOptions {
  /** Where the plugin appends one JSON line per user message. */
  logPath: string;
}

/** The plugin's source, written as plain JavaScript so OpenCode loads it without a build. */
export function spikePluginSource(options: SpikePluginOptions): string {
  return `import { appendFileSync } from "node:fs";

const LOG = ${JSON.stringify(options.logPath)};

export async function SpikePlugin({ client }) {
  return { "chat.message": chatMessage };

  async function chatMessage(input, output) {
    const sessionID = input.sessionID;
    const lookup = await client.session.get({ path: { id: sessionID } }).then(
      (got) =>
        got && got.error
          ? { parentID: undefined, status: "failed: " + JSON.stringify(got.error) }
          : { parentID: got && got.data ? got.data.parentID : undefined, status: "ok" },
      (error) => ({ parentID: undefined, status: "failed: " + String(error) }),
    );
    const text = lookup.parentID === undefined ? "SPIKE-PROMPT" : "SPIKE-CHILD";
    output.parts.push({
      type: "text",
      text,
      synthetic: true,
      id: "prt_spike_" + Date.now(),
      sessionID,
      messageID: output.message.id,
    });
    const line = { sessionID, parentID: lookup.parentID, status: lookup.status, text };
    appendFileSync(LOG, JSON.stringify(line) + "\\n");
  }
}
`;
}
