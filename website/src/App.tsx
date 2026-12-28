import { useEffect, useState } from "react";
import DOMPurify from "dompurify";
import {
  fetchEvent,
  fetchSite,
  getSubscribeUrl,
  type PublicEventDetail,
  type PublicEventSummary,
  type PublicSitePayload,
  getPublicApiUrl
} from "./lib/api";

type Route =
  | { kind: "home" }
  | { kind: "event"; slug: string }
  | { kind: "page"; pageId: string }
  | { kind: "sponsors" };

function parseRoute(hash: string): Route {
  const path = hash.replace(/^#\/?/, "");
  const segments = path.split("/").filter(Boolean);

  if (segments[0] === "events" && segments[1]) {
    return { kind: "event", slug: decodeURIComponent(segments[1]) };
  }
  if (segments[0] === "pages" && segments[1]) {
    return { kind: "page", pageId: decodeURIComponent(segments[1]) };
  }
  if (segments[0] === "sponsors") {
    return { kind: "sponsors" };
  }
  return { kind: "home" };
}

function useRoute(): Route {
  const [route, setRoute] = useState<Route>(() => parseRoute(window.location.hash));

  useEffect(() => {
    const onHashChange = () => setRoute(parseRoute(window.location.hash));
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  return route;
}

function prettyDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  return date.toLocaleDateString(undefined, {
    year: "numeric",
    month: "long",
    day: "numeric"
  });
}

function RichHtml({ html }: { html: string }) {
  return (
    <div className="rich-body" dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(html) }} />
  );
}

function EventCard({ event }: { event: PublicEventSummary }) {
  return (
    <a className="event-card" href={`#/events/${encodeURIComponent(event.slug)}`}>
      {event.posterImageUrl ? (
        <img src={event.posterImageUrl} alt={`${event.name} poster`} loading="lazy" />
      ) : null}
      <div className="event-card-body">
        <h3>{event.name}</h3>
        <p className="meta">
          {prettyDate(event.date)} · {event.venueName}
        </p>
        {event.publicDescription ? <p>{event.publicDescription}</p> : null}
      </div>
    </a>
  );
}

function HomeView({ site }: { site: PublicSitePayload }) {
  return (
    <>
      <section className="hero">
        <h1>PechaKucha Night Asheville</h1>
        <p>
          20 slides x 20 seconds each. Artists, makers, thinkers, and neighbors sharing what they
          love in a fast, friendly format.
        </p>
      </section>

      {site.upcomingEvents.length > 0 ? (
        <section>
          <h2>Upcoming Events</h2>
          <div className="event-grid">
            {site.upcomingEvents.map((event) => (
              <EventCard key={event.slug} event={event} />
            ))}
          </div>
        </section>
      ) : (
        <section>
          <h2>Upcoming Events</h2>
          <p className="meta">
            No events announced yet.{" "}
            <a href={getSubscribeUrl()} target="_blank" rel="noreferrer">
              Subscribe
            </a>{" "}
            to hear about the next one first.
          </p>
        </section>
      )}

      {site.pastEvents.length > 0 ? (
        <section>
          <h2>Past Events</h2>
          <div className="event-grid">
            {site.pastEvents.map((event) => (
              <EventCard key={event.slug} event={event} />
            ))}
          </div>
        </section>
      ) : null}
    </>
  );
}

function EventView({ slug }: { slug: string }) {
  const [event, setEvent] = useState<PublicEventDetail | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    setEvent(null);
    setError("");
    fetchEvent(slug)
      .then((detail) => {
        if (!cancelled) {
          setEvent(detail);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setError("This event could not be found.");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [slug]);

  if (error) {
    return (
      <section>
        <h2>Event Not Found</h2>
        <p className="meta">{error}</p>
        <a href="#/">Back to all events</a>
      </section>
    );
  }

  if (!event) {
    return <p className="meta">Loading event...</p>;
  }

  return (
    <section>
      <a href="#/">&larr; All events</a>
      <h1>{event.name}</h1>
      <p className="meta">
        {prettyDate(event.date)} · {event.venueName}
        {event.doorsTime ? ` · Doors ${event.doorsTime}` : ""}
        {event.eventStartTime ? ` · Show ${event.eventStartTime}` : ""}
      </p>
      {event.ticketUrl ? (
        <p>
          <a className="button" href={event.ticketUrl} target="_blank" rel="noreferrer">
            Get Tickets
          </a>
        </p>
      ) : null}
      {event.posterImageUrl ? (
        <img className="poster" src={event.posterImageUrl} alt={`${event.name} poster`} />
      ) : null}
      {event.publicDescription ? <p>{event.publicDescription}</p> : null}

      {event.presenters.length > 0 ? (
        <>
          <h2>Presenters</h2>
          <div className="presenter-grid">
            {event.presenters.map((presenter) => (
              <article key={presenter.displayName} className="presenter-card">
                {presenter.headshotUrl ? (
                  <img
                    // A path is served by the public API.
                    src={
                      presenter.headshotUrl.startsWith("/")
                        ? `${getPublicApiUrl()}${presenter.headshotUrl}`
                        : presenter.headshotUrl
                    }
                    alt={`${presenter.displayName} headshot`}
                    loading="lazy"
                    // They may have no Gravatar.
                    onError={(event) => {
                      event.currentTarget.hidden = true;
                    }}
                  />
                ) : null}
                <h3>
                  {presenter.displayName}
                  {presenter.pronouns ? (
                    <span className="meta"> ({presenter.pronouns})</span>
                  ) : null}
                </h3>
                {presenter.bio ? <RichHtml html={presenter.bio} /> : null}
                {presenter.socialLinks?.website ? (
                  <a href={presenter.socialLinks.website} target="_blank" rel="noreferrer">
                    Website
                  </a>
                ) : null}
              </article>
            ))}
          </div>
        </>
      ) : null}
    </section>
  );
}

function PageView({ site, pageId }: { site: PublicSitePayload; pageId: string }) {
  const page = site.pages.find((entry) => entry.pageId === pageId);
  if (!page) {
    return (
      <section>
        <h2>Page Not Found</h2>
        <a href="#/">Back home</a>
      </section>
    );
  }

  return (
    <section>
      {page.heroImageUrl ? <img className="poster" src={page.heroImageUrl} alt="" /> : null}
      <h1>{page.title}</h1>
      <RichHtml html={page.bodyHtml} />
    </section>
  );
}

function SponsorsView({ site }: { site: PublicSitePayload }) {
  const sponsorsPage = site.pages.find((entry) => entry.pageId === "sponsors");
  return (
    <section>
      <h1>{sponsorsPage?.title ?? "Our Sponsors"}</h1>
      {sponsorsPage ? <RichHtml html={sponsorsPage.bodyHtml} /> : null}
      <div className="sponsor-grid">
        {site.sponsors.map((sponsor) => (
          <article key={sponsor.name} className="sponsor-card">
            {sponsor.logoUrl ? (
              <img src={sponsor.logoUrl} alt={`${sponsor.name} logo`} loading="lazy" />
            ) : null}
            <h3>
              {sponsor.url ? (
                <a href={sponsor.url} target="_blank" rel="noreferrer">
                  {sponsor.name}
                </a>
              ) : (
                sponsor.name
              )}
            </h3>
            {sponsor.tier ? <p className="meta">{sponsor.tier}</p> : null}
            {sponsor.blurb ? <p>{sponsor.blurb}</p> : null}
          </article>
        ))}
      </div>
      {site.sponsors.length === 0 ? <p className="meta">Sponsor list coming soon.</p> : null}
    </section>
  );
}

const navPages: Array<{ pageId: string; label: string }> = [
  { pageId: "what-is-pechakucha", label: "What is PechaKucha?" },
  { pageId: "attend", label: "Attend" },
  { pageId: "be-a-presenter", label: "Be a Presenter" },
  { pageId: "organizers", label: "Organizers" }
];

export function App() {
  const route = useRoute();
  const [site, setSite] = useState<PublicSitePayload | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    fetchSite()
      .then(setSite)
      .catch(() => setError("The site is temporarily unavailable. Please try again soon."));
  }, []);

  return (
    <div className="shell">
      <header>
        <a className="brand" href="#/">
          PechaKucha Night AVL
        </a>
        <nav>
          {navPages
            .filter((entry) => site?.pages.some((page) => page.pageId === entry.pageId))
            .map((entry) => (
              <a key={entry.pageId} href={`#/pages/${entry.pageId}`}>
                {entry.label}
              </a>
            ))}
          <a href="#/sponsors">Sponsors</a>
          <a href={getSubscribeUrl()} target="_blank" rel="noreferrer">
            Subscribe
          </a>
        </nav>
      </header>

      <main>
        {error ? <p className="meta">{error}</p> : null}
        {!site && !error ? <p className="meta">Loading...</p> : null}
        {site && route.kind === "home" ? <HomeView site={site} /> : null}
        {site && route.kind === "sponsors" ? <SponsorsView site={site} /> : null}
        {site && route.kind === "page" ? <PageView site={site} pageId={route.pageId} /> : null}
        {route.kind === "event" ? <EventView slug={route.slug} /> : null}
      </main>

      <footer>
        <p className="meta">
          PechaKucha Night Asheville · Organized with love by local volunteers ·{" "}
          <a href={getSubscribeUrl()} target="_blank" rel="noreferrer">
            Join the mailing list
          </a>
        </p>
      </footer>
    </div>
  );
}
