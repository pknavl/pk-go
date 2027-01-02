/*
 * The server's lists can be a moment behind what was just saved. Each response names the records
 * its request wrote; sending the names back has the server read those ones directly, so that they
 * show at once. Only names are kept here, never the records.
 */
const HEADER = "x-recent-writes";
const STORAGE_KEY = "pkgo:recent-writes";
/** Far longer than lists are ever behind. */
const KEPT_FOR_MS = 2 * 60 * 1000;
/** As many as the server takes, and small enough for a request's headers. */
const MAX_NAMES = 60;
const MAX_LENGTH = 4000;

/** In the order written, with when each stops mattering. Survives a reload of the tab. */
function kept(): [name: string, until: number][] {
  try {
    const stored = JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? "[]");
    return (stored as [string, number][]).filter(([, until]) => until > Date.now());
  } catch {
    return [];
  }
}

export function recentWritesHeader(): Record<string, string> {
  const names = kept().map(([name]) => name);
  return names.length > 0 ? { [HEADER]: names.join() } : {};
}

export function rememberWrites(response: Response): void {
  rememberNames(response.headers?.get(HEADER)?.split(",") ?? []);
}

/** Records to have read by key, as those another person's change named. */
export function rememberNames(written: string[]): void {
  if (written.length === 0) {
    return;
  }

  const until = Date.now() + KEPT_FOR_MS;
  const entries = [
    ...kept().filter(([name]) => !written.includes(name)),
    ...written.map((name): [string, number] => [name, until])
  ].slice(-MAX_NAMES);
  while (entries.map(([name]) => name).join().length > MAX_LENGTH) {
    entries.shift();
  }

  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
  } catch {
    // Without storage, lists just catch up in their own time.
  }
}
