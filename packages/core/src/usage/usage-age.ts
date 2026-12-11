/** The clock that the age is measured from. */
export interface UsageAgeOptions {
  now: Date;
}

const MINUTE_MS = 60_000;
const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;

/**
 * Describes how long ago `at` was relative to `options.now`, for a person to read. Times in the future count as "just now", and unreadable times as "unknown". Times 30 days or older show their UTC date.
 */
export function usageAge(at: string, options: UsageAgeOptions): string {
  const time = Date.parse(at);
  if (Number.isNaN(time)) {
    return "unknown";
  }
  const elapsed = options.now.getTime() - time;
  if (elapsed < MINUTE_MS) {
    return "just now";
  }
  if (elapsed < HOUR_MS) {
    return `${Math.floor(elapsed / MINUTE_MS)} min ago`;
  }
  if (elapsed < DAY_MS) {
    return `${Math.floor(elapsed / HOUR_MS)} h ago`;
  }
  if (elapsed < 30 * DAY_MS) {
    return `${Math.floor(elapsed / DAY_MS)} d ago`;
  }
  return utcDay(time);
}

function utcDay(time: number): string {
  const date = new Date(time);
  const year = String(date.getUTCFullYear()).padStart(4, "0");
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}
