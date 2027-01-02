/** An event's ID and web address, which for a volume are both "v36". */
export const volumeSlug = (volumeNumber: number) => `v${String(volumeNumber).padStart(2, "0")}`;

/** Names that mean something else where an event's ID is used. */
const reserved = new Set(["general", "new", "venues"]);

/**
 * A readable ID for a new event: its web address, or that with a number where an event already
 * has it. An event keeps its ID when its address changes, so the two can come to differ.
 */
export async function availableEventId(
  slug: string,
  taken: (eventId: string) => Promise<unknown>
): Promise<string> {
  const base =
    slug
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .slice(0, 60)
      .replace(/^-+|-+$/g, "") || "event";
  for (let number = 1; ; number += 1) {
    const candidate = number === 1 ? base : `${base}-${number}`;
    if (!reserved.has(candidate) && !(await taken(candidate))) {
      return candidate;
    }
  }
}
