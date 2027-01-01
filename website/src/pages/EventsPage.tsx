import { useState } from "react";
import { Input } from "../components/catalyst/input";
import { Container, PageHeading, SectionHeading } from "../components/Container";
import { EventGrid } from "../components/EventCard";
import { useTitle } from "../hooks/useTitle";
import { eventYear } from "../lib/format";
import { matchesEvent, matchingTalks } from "../lib/search";
import { useSite } from "../site";

export default function EventsPage() {
  const { upcomingEvents, pastEvents } = useSite();
  const [query, setQuery] = useState("");
  useTitle("Events");

  const found = pastEvents.filter((event) => matchesEvent(event, query));
  const years = [...new Set(found.map((event) => eventYear(event.date)))];

  return (
    <Container className="pb-20">
      <PageHeading eyebrow="Events" title="Every night, on the record">
        What's coming up, and who has taken the stage before.
      </PageHeading>

      <div className="space-y-16">
        {upcomingEvents.length > 0 ? (
          <section>
            <SectionHeading title="Coming up" />
            <EventGrid events={upcomingEvents} />
          </section>
        ) : null}

        {pastEvents.length > 0 ? (
          <div className="space-y-12">
            <div className="max-w-md">
              <Input
                type="search"
                aria-label="Search past events"
                placeholder="Volume (v20), presenter, talk, venue…"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </div>
            {years.map((year) => (
              <section key={year}>
                <SectionHeading title={year} />
                <EventGrid
                  events={found.filter((event) => eventYear(event.date) === year)}
                  matched={(event) => matchingTalks(event, query)}
                />
              </section>
            ))}
            {found.length === 0 ? <p className="text-zinc-500">No past events match.</p> : null}
          </div>
        ) : null}

        {upcomingEvents.length + pastEvents.length === 0 ? (
          <p className="text-zinc-500">No events have been announced yet.</p>
        ) : null}
      </div>
    </Container>
  );
}
