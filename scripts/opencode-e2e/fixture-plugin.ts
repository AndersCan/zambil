/**
 * The T1 spike plugin, not zambil's. Per user message it asks OpenCode for the session's parent
 * with client.session.get, pushes a synthetic text part, and logs one JSON line.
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
  return {
    "chat.message": async (input, output) => {
      const sessionID = input.sessionID;
      const result = await client.session.get({ path: { id: sessionID } });
      const parentID = result.data.parentID ?? undefined;
      const text = parentID === undefined ? "SPIKE-PROMPT" : "SPIKE-CHILD";
      output.parts.push({
        type: "text",
        text,
        synthetic: true,
        id: "prt_spike_" + Date.now(),
        sessionID,
        messageID: output.message.id,
      });
      appendFileSync(LOG, JSON.stringify({ sessionID, parentID, text }) + "\\n");
    },
  };
}
`;
}
