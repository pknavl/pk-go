import type { EventRecord } from "../lib/api";
import { dayKey, localDayKey } from "../lib/dates";

export interface NavEvent {
  eventId: string;
  href: string;
  name: string;
  date: string;
  /** Pressed after "g then e": 0 for the most recent, then 1 to 9 for those coming up. */
  shortcut?: string;
}

/** The last event held and every one still to come, oldest first. */
export function navEvents(events: EventRecord[], today = localDayKey(new Date())): NavEvent[] {
  const held = events
    .filter((event) => event.status !== "cancelled" && !event.archivedAt && dayKey(event.date))
    .sort((left, right) => dayKey(left.date).localeCompare(dayKey(right.date)));
  const past = held.filter((event) => dayKey(event.date) < today).slice(-1);
  const coming = held.filter((event) => dayKey(event.date) >= today);
  const entry = (event: EventRecord, shortcut?: string): NavEvent => ({
    eventId: event.eventId,
    href: `/events/${event.eventId}`,
    name: event.volumeNumber ? `Vol. ${event.volumeNumber}` : event.name,
    date: new Date(`${dayKey(event.date)}T12:00`).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric"
    }),
    shortcut
  });

  return [
    ...past.map((event) => entry(event, "0")),
    ...coming.map((event, index) => entry(event, index < 9 ? String(index + 1) : undefined))
  ];
}
