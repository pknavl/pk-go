/*
 * The indexes behind lists lag behind writes. So that people see what they have just made,
 * changed or deleted, each response names the listed records its request wrote, and the browser
 * sends the names back for a while. Lists then read those records by key. Only names travel, so
 * what is shown is always what is stored: a deleted record is not found, and a later change wins.
 */
import { AsyncLocalStorage } from "node:async_hooks";

export const RECENT_WRITES_HEADER = "x-recent-writes";

/** Keeps the header, and the extra reading, small. */
const MAX_KEYS = 60;
const MAX_LENGTH = 4000;

export interface RecordKey {
  PK: string;
  SK: string;
}

interface Tracked {
  /** Written by earlier requests. */
  earlier: string[];
  /** Written by this one. */
  now: Set<string>;
}

const storage = new AsyncLocalStorage<Tracked>();

/** `PK|SK`. Anything that could not be told apart in a header is left out. */
const keyPattern = /^[^\s,|]+\|[^\s,|]+$/;
const printable = /^[\x21-\x7e]+$/;
const valid = (key: string) => keyPattern.test(key) && printable.test(key);

/** Outside a request, as in the scheduled job, nothing is noted. */
export function noteWrite({ PK, SK }: RecordKey): void {
  const key = `${PK}|${SK}`;
  if (valid(key)) {
    storage.getStore()?.now.add(key);
  }
}

/** What this request has to read by key. */
export function recentWrites(): RecordKey[] {
  const tracked = storage.getStore();
  if (!tracked) {
    return [];
  }

  return [...new Set([...tracked.earlier, ...tracked.now])].map((key) => {
    const [PK, SK] = key.split("|") as [string, string];
    return { PK, SK };
  });
}

/** Runs one request, returning with its result the value for the response header, if any. */
export async function trackingWrites<T>(
  header: string | undefined,
  run: () => Promise<T>
): Promise<{ result: T; written: string | undefined }> {
  const tracked: Tracked = {
    // It comes from the browser, so it is checked. A made-up name can only bring a record into
    // the list it belongs in anyway.
    earlier: (header ?? "").split(",").filter(valid).slice(0, MAX_KEYS),
    now: new Set()
  };
  const result = await storage.run(tracked, run);

  // One action can write many tasks. They have only a count to keep right, so they go last.
  const isTask = (key: string) => key.includes("|TASK#");
  const keys = [...tracked.now].sort((left, right) => Number(isTask(left)) - Number(isTask(right)));
  while (keys.length > MAX_KEYS || keys.join().length > MAX_LENGTH) {
    keys.pop();
  }

  return { result, written: keys.join() || undefined };
}
