import { Link, useParams } from "react-router";
import { Button } from "../components/catalyst/button";
import {
  DescriptionDetails,
  DescriptionList,
  DescriptionTerm
} from "../components/catalyst/description-list";
import { Container, PageHeading, SectionHeading } from "../components/Container";
import { Poster } from "../components/Poster";
import { PresenterList } from "../components/Presenters";
import { RichHtml } from "../components/RichHtml";
import { useLoad } from "../hooks/useLoad";
import { useTitle } from "../hooks/useTitle";
import { fetchEvent, type PublicEventDetail } from "../lib/api";
import { formatDate, formatTime, mapUrl, safeUrl } from "../lib/format";
import { useSite } from "../site";

function Details({ event, upcoming }: { event: PublicEventDetail; upcoming: boolean }) {
  const place = [event.venueName, event.venueAddress].filter(Boolean).join(", ");

  return (
    <DescriptionList>
      <DescriptionTerm>Date</DescriptionTerm>
      <DescriptionDetails>{formatDate(event.date)}</DescriptionDetails>
      {event.doorsTime ? (
        <>
          <DescriptionTerm>Doors</DescriptionTerm>
          <DescriptionDetails>{formatTime(event.doorsTime)}</DescriptionDetails>
        </>
      ) : null}
      {event.eventStartTime ? (
        <>
          <DescriptionTerm>Show</DescriptionTerm>
          <DescriptionDetails>{formatTime(event.eventStartTime)}</DescriptionDetails>
        </>
      ) : null}
      {/* Some past nights have no venue on record. */}
      {upcoming || event.venueName !== "TBD" ? (
        <>
          <DescriptionTerm>Venue</DescriptionTerm>
          <DescriptionDetails>
            {event.venueName === "TBD" ? (
              "To be announced"
            ) : (
              <a
                href={mapUrl(place)}
                target="_blank"
                rel="noreferrer"
                className="underline decoration-yellow-500 decoration-2 underline-offset-4"
              >
                {event.venueName}
              </a>
            )}
            {event.venueAddress ? <span className="block">{event.venueAddress}</span> : null}
          </DescriptionDetails>
        </>
      ) : null}
      {event.foodTruckInfo ? (
        <>
          <DescriptionTerm>Food</DescriptionTerm>
          <DescriptionDetails>{event.foodTruckInfo}</DescriptionDetails>
        </>
      ) : null}
      {event.accessibilityNotes ? (
        <>
          <DescriptionTerm>Accessibility</DescriptionTerm>
          <DescriptionDetails>{event.accessibilityNotes}</DescriptionDetails>
        </>
      ) : null}
    </DescriptionList>
  );
}

export default function EventPage() {
  const { slug = "" } = useParams();
  const { upcomingEvents } = useSite();
  const { data: event, failed } = useLoad(() => fetchEvent(slug), slug);
  useTitle(event?.name);

  if (failed) {
    return (
      <Container className="pb-20">
        <PageHeading title="Event not found">This event could not be found.</PageHeading>
        <Button href="/events">All events</Button>
      </Container>
    );
  }

  if (!event) {
    return <Container className="py-24 text-center text-zinc-500">Loading event…</Container>;
  }

  const upcoming = upcomingEvents.some((entry) => entry.slug === event.slug);
  const ticketUrl = upcoming ? safeUrl(event.ticketUrl) : undefined;

  return (
    <Container className="pt-8 pb-20">
      <Link
        to="/events"
        className="text-sm font-semibold text-zinc-500 hover:text-zinc-950 dark:hover:text-white"
      >
        ← All events
      </Link>
      {/* On a phone the title leads; on a wide screen the poster sits beside it and the details. */}
      <div className="mt-6 grid gap-x-10 gap-y-8 lg:grid-cols-[minmax(0,24rem)_1fr] lg:grid-rows-[auto_1fr]">
        <div className="lg:col-start-2">
          <h1 className="text-4xl font-black tracking-tight text-balance sm:text-5xl">
            {event.name}
          </h1>
          {event.publicDescription ? (
            <RichHtml
              html={event.publicDescription}
              className="mt-4 max-w-2xl text-lg text-zinc-600 dark:text-zinc-400"
            />
          ) : null}
        </div>
        <div className="lg:col-start-1 lg:row-span-2 lg:row-start-1">
          <Poster event={event} className="max-lg:max-w-md" />
        </div>
        <div className="max-w-2xl space-y-6 lg:col-start-2">
          <Details event={event} upcoming={upcoming} />
          {ticketUrl ? (
            <Button
              color="yellow"
              className="w-full sm:w-auto"
              href={ticketUrl}
              target="_blank"
              rel="noreferrer"
            >
              Get tickets
            </Button>
          ) : null}
        </div>
      </div>
      <section className="mt-20">
        <SectionHeading title="Presenters" />
        {event.presenters.length > 0 ? (
          <PresenterList presenters={event.presenters} />
        ) : (
          <p className="text-zinc-500">
            {upcoming
              ? "The lineup will be announced soon."
              : "The lineup for this night isn't in our archive."}
          </p>
        )}
      </section>
    </Container>
  );
}
