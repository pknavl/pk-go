import { Link } from "react-router";
import { Button } from "../components/catalyst/button";
import { Container, SectionHeading } from "../components/Container";
import { EventGrid } from "../components/EventCard";
import { Poster } from "../components/Poster";
import { RichHtml } from "../components/RichHtml";
import { VenueName } from "../components/VenueName";
import { useTitle } from "../hooks/useTitle";
import { getSubscribeUrl, type PublicEventSummary } from "../lib/api";
import { formatDate, formatTime, safeUrl } from "../lib/format";
import { useSite } from "../site";

function NextNight({ event }: { event: PublicEventSummary }) {
  const ticketUrl = safeUrl(event.ticketUrl);

  return (
    <div className="grid items-center gap-10 md:grid-cols-[1fr_minmax(0,22rem)]">
      <div>
        <p className="text-sm font-semibold tracking-widest text-yellow-400 uppercase">
          Next night
        </p>
        <h2 className="mt-3 text-3xl font-black tracking-tight sm:text-4xl">{event.name}</h2>
        <p className="mt-4 text-lg text-zinc-300">
          {formatDate(event.date)}
          <br />
          {event.venueName === "TBD" ? "Venue to be announced" : <VenueName event={event} />}
          {event.eventStartTime ? ` · Show ${formatTime(event.eventStartTime)}` : ""}
        </p>
        {event.publicDescription ? (
          <RichHtml html={event.publicDescription} className="mt-4 max-w-xl text-zinc-400" />
        ) : null}
        <div className="mt-8 flex flex-wrap gap-3">
          {ticketUrl ? (
            <Button color="yellow" href={ticketUrl} target="_blank" rel="noreferrer">
              Get tickets
            </Button>
          ) : null}
          <Button color="white" href={`/events/${encodeURIComponent(event.slug)}`}>
            Details and lineup
          </Button>
        </div>
      </div>
      <Poster event={event} className="aspect-4/5 max-md:max-w-sm" />
    </div>
  );
}

const steps = [
  ["20 slides", "Each presenter brings exactly twenty images, and not one more."],
  ["20 seconds", "Slides advance on their own. No clicker, no going back."],
  ["6 minutes 40 seconds", "Then the next presenter steps up with a story of their own."]
];

export default function HomePage() {
  const { upcomingEvents, pastEvents } = useSite();
  const [next, ...later] = upcomingEvents;
  useTitle();

  return (
    <>
      <section className="bg-zinc-950 pb-16 text-white sm:pb-24">
        <Container>
          <div className="py-16 sm:py-24">
            <h1 className="max-w-4xl text-5xl font-black tracking-tighter text-balance sm:text-7xl">
              Asheville, show and tell for grown-ups.
            </h1>
            <p className="mt-6 max-w-2xl text-lg text-zinc-300">
              PechaKucha Night is where artists, makers, thinkers and neighbors share what they love
              in the beautifully simple PechaKucha format: twenty slides shown for twenty seconds
              each.
            </p>
          </div>
          {next ? (
            <NextNight event={next} />
          ) : (
            <div className="rounded-2xl border border-dashed border-white/20 p-8">
              <h2 className="text-2xl font-bold">The next night is being planned</h2>
              <p className="mt-2 text-zinc-400">
                <a
                  href={getSubscribeUrl()}
                  target="_blank"
                  rel="noreferrer"
                  className="font-semibold text-yellow-400 underline"
                >
                  Subscribe
                </a>{" "}
                to hear the date first.
              </p>
            </div>
          )}
        </Container>
      </section>

      <Container className="space-y-20 py-16 sm:py-20">
        {later.length > 0 ? (
          <section>
            <SectionHeading title="Also coming up" />
            <EventGrid events={later} />
          </section>
        ) : null}

        <section>
          <SectionHeading
            title="How it works"
            action={
              <Link to="/about" className="text-sm font-semibold">
                What is PechaKucha? →
              </Link>
            }
          />
          <dl className="grid gap-8 lg:grid-cols-3">
            {steps.map(([term, detail]) => (
              <div key={term} className="border-l-4 border-yellow-400 pl-4">
                <dt className="text-3xl font-black tracking-tight lg:text-2xl xl:text-3xl">
                  {term}
                </dt>
                <dd className="mt-2 text-zinc-600 dark:text-zinc-400">{detail}</dd>
              </div>
            ))}
          </dl>
        </section>

        {pastEvents.length > 0 ? (
          <section>
            <SectionHeading
              title="Past nights"
              action={
                <Link to="/events" className="text-sm font-semibold">
                  All events →
                </Link>
              }
            />
            <EventGrid events={pastEvents.slice(0, 4)} />
          </section>
        ) : null}

        <section className="rounded-3xl bg-zinc-900 px-6 py-12 text-white sm:px-12 dark:ring-1 dark:ring-white/10">
          <h2 className="text-3xl font-black tracking-tight">You have a PechaKucha in you</h2>
          <p className="mt-3 max-w-2xl text-zinc-300">
            A project, an obsession, a strange collection: if you love it, we want to see it. No
            speaking experience needed.
          </p>
          <Button color="yellow" className="mt-6" href="/be-a-presenter">
            Be a presenter
          </Button>
        </section>
      </Container>
    </>
  );
}
