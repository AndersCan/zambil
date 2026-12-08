export interface FreeBackupNameOptions {
  /** Whether a file or folder already holds the candidate name. */
  exists: (candidate: string) => boolean;
}

/** The first name after `path` that is free: `path.mine`, then `path.mine.1`, `path.mine.2`, ... */
export function freeBackupName(path: string, options: FreeBackupNameOptions): string {
  const { exists } = options;
  const first = `${path}.mine`;
  if (!exists(first)) return first;
  let count = 1;
  while (exists(`${first}.${count}`)) count += 1;
  return `${first}.${count}`;
}
