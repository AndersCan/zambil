/** `scheme://[user@]host[:port]/path`, as https, ssh and git URLs are written. */
const schemeUrl = /^[a-z][a-z0-9+.-]*:\/\/(?:[^@/]*@)?[^/]+\/(?<path>.+)$/i;

/** `[user@]host:path`, the short ssh form, as in `git@github.com:acme/webshop.git`. */
const scpUrl = /^(?:[^@/:]+@)?[^/:\\]+:(?!\/)(?<path>.+)$/;

const ownerAndNameForm = /^[^/~.\s][^/\s]*\/[^/\s]+$/;

/** A name in `projects` that names a repo by its remote: one `/`, as in `acme/webshop`, and no path. */
export function isRemoteId(project: string): boolean {
  return ownerAndNameForm.test(project);
}

/** A section header: `[remote "name"]` or `[remote.name]` for a remote, or any other `[section]`. */
const remoteSection = /^\[\s*remote(?:\s+"(?<name>[^"]+)"|\.(?<dotted>[^\s\]"]+))\s*\]/i;
const anySection = /^\[[^\]]*\]/;
const keyValue = /^(?<key>[a-z][a-z0-9-]*)\s*=\s*(?<value>.*)$/i;

interface ConfigValueOptions {
  /** Whether the line starts inside double quotes. */
  quoted: boolean;
}

interface ConfigValueLine {
  text: string;
  quoted: boolean;
  continues: boolean;
}

/**
 * One line of an entry's value as git reads it: text in double quotes keeps `#` and `;`, an unquoted `#`
 * or `;` starts a comment that ends the value, and a backslash takes the next character literally.
 * A backslash that ends the line, unescaped and outside a comment, continues the value on the next line.
 */
function configValue(raw: string, options: ConfigValueOptions): ConfigValueLine {
  let text = "";
  let inQuotes = options.quoted;
  for (let i = 0; i < raw.length; i++) {
    const char = raw[i];
    const next = raw[i + 1];
    const escapable = next === "\\" || next === '"';
    const isEscape = char === "\\" && escapable;
    if (isEscape) {
      i++;
      text += raw[i];
      continue;
    }
    if (char === "\\" && i === raw.length - 1) return { text, quoted: inQuotes, continues: true };
    if (char === '"') {
      inQuotes = !inQuotes;
      continue;
    }
    const startsComment = char === "#" || char === ";";
    if (!inQuotes && startsComment) break;
    text += char;
  }
  return { text: text.trimEnd(), quoted: inQuotes, continues: false };
}

/**
 * The ID of a repo from the URL of a remote: the last two folders of its path, `owner/name`, without
 * the host, the scheme or `.git`. A local path has no host, so it has no ID.
 */
function remoteId(url: string): string | undefined {
  if (url.toLowerCase().startsWith("file:")) return undefined;
  const path = schemeUrl.exec(url)?.groups?.path ?? scpUrl.exec(url)?.groups?.path;
  if (path === undefined) return undefined;
  const parts = path
    .replace(/\.git\/*$/i, "")
    .split("/")
    .filter((part) => part !== "");
  if (parts.length < 2) return undefined;
  const ownerAndName = parts.slice(-2);
  return ownerAndName.join("/");
}

/**
 * The first `url` of each remote in the text of a git config file, in the order the file names them.
 * A section header may share its line with an entry, as git reads `[remote "origin"] url = x`, and a
 * url whose line ends in a backslash goes on to the next line.
 */
function remoteUrls(config: string): Map<string, string> {
  const urls = new Map<string, string>();
  const lines = config.split(/\r?\n/);
  let remote: string | undefined;
  for (let index = 0; index < lines.length; index++) {
    let rest = (lines[index] ?? "").trimStart();
    if (rest.startsWith("[")) {
      const header = remoteSection.exec(rest) ?? anySection.exec(rest);
      if (header === null) continue;
      remote = header.groups?.name ?? header.groups?.dotted?.toLowerCase();
      rest = rest.slice(header[0].length).trimStart();
    }
    const entry = keyValue.exec(rest)?.groups;
    if (entry === undefined) continue;
    // Every entry's continued lines are read, so a line that continues a value of another key is not a url.
    let line = configValue(entry.value ?? "", { quoted: false });
    let entryValue = line.text;
    while (line.continues && index + 1 < lines.length) {
      index++;
      line = configValue(lines[index] ?? "", { quoted: line.quoted });
      entryValue += line.text;
    }
    const isUrl = entry.key?.toLowerCase() === "url";
    if (remote === undefined || !isUrl) continue;
    if (!urls.has(remote)) urls.set(remote, entryValue.trimEnd());
  }
  return urls;
}

/**
 * The ID of a repo from the text of its git config file: that of the remote `origin`, or else of the
 * first remote. A repo with no remote, or whose remote is a local path, has no ID.
 */
export function remoteIdOfConfig(config: string): string | undefined {
  const urls = remoteUrls(config);
  const url = urls.get("origin") ?? urls.values().next().value;
  return url === undefined ? undefined : remoteId(url);
}
