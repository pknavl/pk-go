import type { PresenterOnEvent, User } from "./types";

const fileOf = (url: string) =>
  (url.split("?")[0]!.split("/").pop() ?? "").replace(/\.\w+$/, "").replace(/-original$/, "");

/** Names no two different pictures share, so a copy under one of them is the same picture. */
const unique = /^(\d{13}|import-[0-9a-f]{12})-/;

const sameness = (url: string) => (unique.test(fileOf(url)) ? fileOf(url) : url);

/**
 * Every other picture held of someone, which they or an organizer can choose again: earlier
 * profile photos, then those used for events. It is worked out from what refers to them, so
 * nothing here is ever deleted.
 */
export function otherPhotos(user: User, records: PresenterOnEvent[]): string[] {
  const current = [user.photoUrl, user.photoOriginalUrl].flatMap((url) => (url ? [url] : []));
  const seen = new Set(current.map(sameness));
  const candidates = [
    ...(user.photoHistory ?? []).map((entry) => entry.photoOriginalUrl ?? entry.photoUrl),
    // Newest event first, as near as its records say.
    ...[...records]
      .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
      .map((record) => record.headshotUrl)
  ];

  return candidates.flatMap((url) => {
    if (!url || !/^https?:\/\//i.test(url) || seen.has(sameness(url))) {
      return [];
    }
    seen.add(sameness(url));
    return [url];
  });
}
