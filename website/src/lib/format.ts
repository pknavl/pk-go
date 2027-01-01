// Events are in Asheville, so dates read the same wherever the visitor is.
const TIME_ZONE = "America/New_York";

export function formatDate(value: string, options?: Intl.DateTimeFormatOptions): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  return date.toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
    ...options,
    timeZone: TIME_ZONE
  });
}

export const eventYear = (value: string) => formatDate(value, { weekday: undefined }).slice(-4);

/** " w/ The Collider", or nothing for a night put on alone. */
export const withCollaborators = (collaborators: string[] = []) =>
  collaborators.length > 0 ? ` w/ ${collaborators.join(", ")}` : "";

/** "18:00" as "6:00 PM". Anything else is shown as written. */
export function formatTime(value: string): string {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value);
  if (!match) {
    return value;
  }
  const hour = Number(match[1]);
  return `${hour % 12 || 12}:${match[2]} ${hour < 12 ? "AM" : "PM"}`;
}

/** A web address someone typed, or nothing if it isn't one that is safe to link to. */
export function safeUrl(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  if (!trimmed) {
    return undefined;
  }
  if (/^(https?:|mailto:)/i.test(trimmed)) {
    return trimmed;
  }
  return /^[a-z][a-z0-9+.-]*:/i.test(trimmed) ? undefined : `https://${trimmed}`;
}

export const mapUrl = (place: string) =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place)}`;
