/** `scheme://[user@]host[:port]/path`, as https, ssh and git URLs are written. */
const schemeUrl = /^[a-z][a-z0-9+.-]*:\/\/(?:[^@/]*@)?[^/]+\/(?<path>.+)$/i;

/** `[user@]host:path`, the short ssh form, as in `git@github.com:acme/webshop.git`. */
const scpUrl = /^(?:[^@/:]+@)?[^/:\\]+:(?!\/)(?<path>.+)$/;

const ownerAndNameForm = /^[^/~.\s][^/\s]*\/[^/\s]+$/;

/** A name in `projects` that names a repo by its remote: one `/`, as in `acme/webshop`, and no path. */
export function isRemoteId(project: string): boolean {
  return ownerAndNameForm.test(project);
}

/** A section header: `[remote "name"]` for a remote, or any other `[section]`. */
const remoteSection = /^\[\s*remote\s+"(?<name>[^"]+)"\s*\]/i;
const anySection = /^\[[^\]]*\]/;
const keyValue = /^(?<key>[a-z][a-z0-9-]*)\s*=\s*(?<value>.*)$/i;

/**
 * The value of an entry as git reads it: text in double quotes keeps `#` and `;`, an unquoted `#` or
 * `;` starts a comment that ends the value, and a backslash takes the next character literally.
 */
function configValue(raw: string): string {
  let text = "";
  let quoted = false;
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
    if (char === '"') {
      quoted = !quoted;
      continue;
    }
    const startsComment = char === "#" || char === ";";
    if (!quoted && startsComment) break;
    text += char;
  }
  return text.trim();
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
 * A section header may share its line with an entry, as git reads `[remote "origin"] url = x`.
 */
function remoteUrls(config: string): Map<string, string> {
  const urls = new Map<string, string>();
  let remote: string | undefined;
  for (const line of config.split(/\r?\n/)) {
    let rest = line.trimStart();
    if (rest.startsWith("[")) {
      const header = remoteSection.exec(rest) ?? anySection.exec(rest);
      if (header === null) continue;
      remote = header.groups?.name;
      rest = rest.slice(header[0].length).trimStart();
    }
    const entry = keyValue.exec(rest)?.groups;
    if (remote === undefined || entry === undefined) continue;
    const isUrl = entry.key?.toLowerCase() === "url";
    if (!isUrl || urls.has(remote)) continue;
    urls.set(remote, configValue(entry.value ?? ""));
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
