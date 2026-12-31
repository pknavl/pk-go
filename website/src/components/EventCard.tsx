import { Link } from "react-router";
import type { PublicEventSummary } from "../lib/api";
import { formatDate } from "../lib/format";
import { Poster } from "./Poster";

/** Tailwind UI "images with details" grid list. */
export function EventGrid({ events }: { events: PublicEventSummary[] }) {
  return (
    <ul role="list" className="grid grid-cols-2 gap-x-4 gap-y-10 sm:grid-cols-3 lg:grid-cols-4">
      {events.map((event) => (
        <li key={event.slug} className="group relative">
          <Poster
            event={event}
            className="aspect-4/5 transition group-hover:-translate-y-1 group-hover:shadow-xl"
          />
          <h3 className="mt-3 font-semibold">
            <Link to={`/events/${encodeURIComponent(event.slug)}`}>
              <span className="absolute inset-0" />
              {event.name}
            </Link>
          </h3>
          <p className="text-sm text-zinc-500 dark:text-zinc-400">
            {formatDate(event.date, { weekday: undefined, month: "short" })}
            {event.venueName && event.venueName !== "TBD" ? ` · ${event.venueName}` : ""}
          </p>
        </li>
      ))}
    </ul>
  );
}
