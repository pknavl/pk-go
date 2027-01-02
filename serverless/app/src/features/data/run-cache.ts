import type { NotificationDelivery } from "../domain/types";
import type { AppRepository } from "./repository";

const reads = [
  "listUsers",
  "listAllGrants",
  "listEvents",
  "listGrantsForUser",
  "findUserById"
] as const;

const writes = [
  "saveUser",
  "deleteUser",
  "saveGrant",
  "deleteGrant",
  "markGrantReleased",
  "saveEvent"
] as const;

/**
 * For one run of a scheduled job, which asks for the same people, grants and events over and
 * over: each is read once, until the run itself changes one of them. Not for requests, and not to
 * be kept from one run to the next.
 */
export function cachedForRun<T extends AppRepository>(repository: T): T {
  const cache = new Map<string, Promise<unknown>>();
  const cached = Object.create(repository) as T;
  const override = (name: string, method: (...args: unknown[]) => unknown) =>
    Object.defineProperty(cached, name, { value: method });
  const original = (name: string) =>
    (repository as unknown as Record<string, (...args: unknown[]) => Promise<unknown>>)[name]!;

  for (const name of reads) {
    override(name, (...args) => {
      const key = JSON.stringify([name, ...args]);
      let result = cache.get(key);
      if (!result) {
        result = original(name).apply(repository, args);
        // A failed read is tried again.
        result.catch(() => cache.delete(key));
        cache.set(key, result);
      }
      return result;
    });
  }
  for (const name of writes) {
    override(name, async (...args) => {
      try {
        return await original(name).apply(repository, args);
      } finally {
        cache.clear();
      }
    });
  }

  // The index may not yet show what this run has only just queued.
  const queued: NotificationDelivery[] = [];
  override("queueNotification", async (...args) => {
    const added = await original("queueNotification").apply(repository, args);
    if (added) {
      queued.push(args[0] as NotificationDelivery);
    }
    return added;
  });
  override("listQueuedNotifications", async () => {
    const listed = await repository.listQueuedNotifications();
    const ids = new Set(listed.map((entry) => entry.notificationId));
    return [...listed, ...queued.filter((entry) => !ids.has(entry.notificationId))];
  });

  return cached;
}
