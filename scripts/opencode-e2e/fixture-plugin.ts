/**
 * The T1 spike plugin, not zambil's. Per user message it finds the parent session with
 * client.session.get, falling back to the session.created event, and logs which one worked.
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
  const parents = new Map();
  return {
    event: async ({ event }) => {
      const info = event && event.properties ? event.properties.info : undefined;
      if (event && event.type === "session.created" && info && info.parentID !== undefined) {
        parents.set(info.id, info.parentID);
      }
    },
    "chat.message": chatMessage,
  };

  async function chatMessage(input, output) {
    const sessionID = input.sessionID;
    const got = await client.session.get({ path: { id: sessionID } }).then(
      (result) =>
        result && result.error
          ? { ok: false, error: JSON.stringify(result.error) }
          : { ok: true, parentID: result && result.data ? result.data.parentID : undefined },
      (error) => ({ ok: false, error: String(error) }),
    );
    let parentID;
    let lookup;
    let status = "ok";
    if (got.ok) {
      parentID = got.parentID;
      lookup = "session.get";
    } else if (parents.has(sessionID)) {
      parentID = parents.get(sessionID);
      lookup = "event";
    } else {
      lookup = "none";
      status = "failed: " + got.error;
    }
    const text = parentID === undefined ? "SPIKE-PROMPT" : "SPIKE-CHILD";
    output.parts.push({
      type: "text",
      text,
      synthetic: true,
      id: "prt_spike_" + Date.now(),
      sessionID,
      messageID: output.message.id,
    });
    const line = { sessionID, parentID, lookup, status, text };
    appendFileSync(LOG, JSON.stringify(line) + "\\n");
  }
}
`;
}
