/** `scheme://[user@]host[:port]/path`, as https, ssh and git URLs are written. */
const schemeUrl = /^[a-z][a-z0-9+.-]*:\/\/(?:[^@/]*@)?[^/]+\/(?<path>.+)$/i;

/** `[user@]host:path`, the short ssh form, as in `git@github.com:acme/webshop.git`. */
const scpUrl = /^(?:[^@/:]+@)?[^/:\\]+:(?!\/)(?<path>.+)$/;

const ownerAndNameForm = /^[^/~.\s][^/\s]*\/[^/\s]+$/;

/** A name in `projects` that names a repo by its remote: one `/`, as in `acme/webshop`, and no path. */
export function isRemoteId(project: string): boolean {
  return ownerAndNameForm.test(project);
}

const remoteSection = /^\s*\[\s*remote\s+"(?<name>[^"]+)"\s*\]/i;
const anySection = /^\s*\[/;
const urlEntry = /^\s*url\s*=\s*(?<value>.*?)\s*$/i;

/**
 * The ID of a repo from the URL of a remote: the last two folders of its path, `owner/name`, without
 * the host, the scheme or `.git`. A local path has no host, so it has no ID.
 */
export function remoteId(url: string): string | undefined {
  const trimmed = url.trim().replace(/^"(?<inner>.*)"$/, "$<inner>");
  if (trimmed.toLowerCase().startsWith("file:")) return undefined;
  const path = schemeUrl.exec(trimmed)?.groups?.path ?? scpUrl.exec(trimmed)?.groups?.path;
  if (path === undefined) return undefined;
  const parts = path
    .replace(/\.git\/?$/, "")
    .split("/")
    .filter((part) => part !== "");
  if (parts.length < 2) return undefined;
  const ownerAndName = parts.slice(-2);
  return ownerAndName.join("/");
}

/** The first `url` of each remote in the text of a git config file, in the order the file names them. */
function remoteUrls(config: string): Map<string, string> {
  const urls = new Map<string, string>();
  let remote: string | undefined;
  for (const line of config.split(/\r?\n/)) {
    const section = remoteSection.exec(line);
    if (section !== null) {
      remote = section.groups?.name;
      continue;
    }
    if (anySection.test(line)) remote = undefined;
    const url = urlEntry.exec(line)?.groups?.value;
    if (remote === undefined || url === undefined) continue;
    const firstUrl = !urls.has(remote);
    if (firstUrl) urls.set(remote, url);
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
