import { Link } from "react-router";
import type { PublicEventSummary, PublicTalk } from "../lib/api";
import { formatDate, withCollaborators } from "../lib/format";
import { Poster } from "./Poster";

const SHOWN_MATCHES = 4;

function Matches({ talks }: { talks: PublicTalk[] }) {
  if (talks.length === 0) {
    return null;
  }

  return (
    <ul aria-label="Matching talks" className="mt-2 space-y-1 text-sm">
      {talks.slice(0, SHOWN_MATCHES).map((talk, index) => (
        <li key={index}>
          <span className="font-medium">{talk.presenters.join(" & ")}</span>
          {talk.title ? (
            <span className="text-zinc-500 dark:text-zinc-400"> · {talk.title}</span>
          ) : null}
        </li>
      ))}
      {talks.length > SHOWN_MATCHES ? (
        <li className="text-zinc-500">and {talks.length - SHOWN_MATCHES} more</li>
      ) : null}
    </ul>
  );
}

/** Tailwind UI "images with details" grid list. */
export function EventGrid({
  events,
  matched
}: {
  events: PublicEventSummary[];
  /** The talks that brought a night up in a search, listed under it. */
  matched?: (event: PublicEventSummary) => PublicTalk[];
}) {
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
              {withCollaborators(event.collaborators)}
            </Link>
          </h3>
          <p className="text-sm text-zinc-500 dark:text-zinc-400">
            {formatDate(event.date, { weekday: undefined, month: "short" })}
            {event.venueName && event.venueName !== "TBD" ? ` · ${event.venueName}` : ""}
          </p>
          {matched ? <Matches talks={matched(event)} /> : null}
        </li>
      ))}
    </ul>
  );
}
