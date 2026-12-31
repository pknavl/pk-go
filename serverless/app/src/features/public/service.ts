import { createHash } from "node:crypto";
import type { AppRepository } from "../data/repository";
import type {
  EventRecord,
  PresenterOnEvent,
  SitePageRecord,
  SponsorRecord,
  User
} from "../domain/types";
import { presentationIdFor } from "../app/presentations";

export interface PublicEventSummary {
  slug: string;
  name: string;
  isVolume: boolean;
  volumeNumber?: number;
  date: string;
  venueName: string;
  doorsTime?: string;
  eventStartTime?: string;
  eventEndTime?: string;
  publicDescription?: string;
  posterImageUrl?: string;
  ticketUrl?: string;
  status: string;
}

export interface PublicPresenter {
  displayName: string;
  pronouns?: string;
  bio?: string;
  headshotUrl?: string;
  socialLinks?: PresenterOnEvent["socialLinks"];
  orderIndex?: string;
}

export interface PublicEventDetail extends PublicEventSummary {
  presenters: PublicPresenter[];
}

export interface PublicSponsor {
  name: string;
  tier?: string;
  url?: string;
  logoUrl?: string;
  blurb?: string;
}

export interface PublicSitePage {
  pageId: string;
  title: string;
  bodyHtml: string;
  heroImageUrl?: string;
}

export interface PublicSitePayload {
  upcomingEvents: PublicEventSummary[];
  pastEvents: PublicEventSummary[];
  sponsors: PublicSponsor[];
  pages: PublicSitePage[];
}

export interface PublicSiteService {
  getSite(now?: string): Promise<PublicSitePayload>;
  getEventBySlug(slug: string): Promise<PublicEventDetail | undefined>;
  getHeadshot(userId: string): Promise<{ contentType: string; data: Buffer } | undefined>;
}

function isPublished(event: EventRecord): boolean {
  return Boolean(event.programPublishedAt) && !event.archivedAt && event.status !== "cancelled";
}

function toSummary(event: EventRecord): PublicEventSummary {
  return {
    slug: event.slug,
    name: event.name,
    isVolume: event.isVolume,
    volumeNumber: event.volumeNumber,
    date: event.date,
    venueName: event.venueName,
    doorsTime: event.doorsTime,
    eventStartTime: event.eventStartTime,
    eventEndTime: event.eventEndTime,
    publicDescription: event.publicDescription,
    posterImageUrl: event.posterImageUrl,
    ticketUrl: event.ticketUrl,
    status: event.status
  };
}

function toPublicSponsor(sponsor: SponsorRecord): PublicSponsor {
  return {
    name: sponsor.name,
    tier: sponsor.tier,
    url: sponsor.url,
    logoUrl: sponsor.logoUrl,
    blurb: sponsor.blurb
  };
}

function toPublicPage(page: SitePageRecord): PublicSitePage {
  return {
    pageId: page.pageId,
    title: page.title,
    bodyHtml: page.bodyHtml,
    heroImageUrl: page.heroImageUrl
  };
}

function isListed(presenter: PresenterOnEvent): boolean {
  return presenter.includeInProgram === true && presenter.pipelineStatus === "confirmed";
}

/**
 * The event headshot, else the profile photo, else their Gravatar. Gravatar is fetched
 * through this API: its address holds a hash of the email, which mustn't be published.
 */
function headshotFor(presenter: PresenterOnEvent, user: User | undefined): string | undefined {
  const uploaded = presenter.headshotUrl || user?.photoUrl;
  if (uploaded || !user?.email || user.photoRemoved) {
    return uploaded;
  }

  return `/public/headshots/${encodeURIComponent(user.userId)}`;
}

function toPublicPresenter(
  presenter: PresenterOnEvent,
  user: User | undefined
): PublicPresenter | undefined {
  if (!isListed(presenter)) {
    return undefined;
  }

  const displayName = presenter.programDisplayName?.trim() || user?.displayName;
  if (!displayName) {
    return undefined;
  }

  return {
    displayName,
    pronouns: presenter.preferredPronouns,
    bio: presenter.bio,
    headshotUrl: headshotFor(presenter, user),
    socialLinks: presenter.socialLinks,
    orderIndex: presenter.orderIndex
  };
}

export function createPublicSiteService(repository: AppRepository): PublicSiteService {
  return {
    async getSite(now = new Date().toISOString()) {
      const [events, sponsors, pages] = await Promise.all([
        repository.listEvents(),
        repository.listSponsors(),
        repository.listSitePages()
      ]);

      const published = events.filter(isPublished);
      const upcoming = published
        .filter((event) => event.date >= now)
        .sort((left, right) => left.date.localeCompare(right.date));
      const past = published
        .filter((event) => event.date < now)
        .sort((left, right) => right.date.localeCompare(left.date));

      return {
        upcomingEvents: upcoming.map(toSummary),
        pastEvents: past.map(toSummary),
        sponsors: sponsors.filter((sponsor) => sponsor.active).map(toPublicSponsor),
        pages: pages.filter((page) => page.published).map(toPublicPage)
      };
    },

    async getEventBySlug(slug) {
      const events = await repository.listEvents();
      const event = events.find((entry) => entry.slug === slug && isPublished(entry));
      if (!event) {
        return undefined;
      }

      const [presenters, users] = await Promise.all([
        repository.listPresentersForEvent(event.eventId),
        repository.listUsers()
      ]);
      const usersById = new Map(users.map((user) => [user.userId, user]));

      // Each is listed on their own, next to anyone they present with.
      const order = (presenter: PresenterOnEvent) => presenter.orderIndex ?? "999";
      const places = new Map<string, string>();
      for (const presenter of presenters.filter(isListed)) {
        const id = presentationIdFor(presenter);
        const place = places.get(id);
        if (!place || order(presenter) < place) {
          places.set(id, order(presenter));
        }
      }
      const placeOf = (presenter: PresenterOnEvent) =>
        `${places.get(presentationIdFor(presenter))}#${presentationIdFor(presenter)}#${order(presenter)}`;

      const publicPresenters = presenters
        .filter(isListed)
        .sort((left, right) => placeOf(left).localeCompare(placeOf(right)))
        .map((presenter) => toPublicPresenter(presenter, usersById.get(presenter.userId)))
        .filter((presenter): presenter is PublicPresenter => Boolean(presenter));

      return {
        ...toSummary(event),
        presenters: publicPresenters
      };
    },

    async getHeadshot(userId) {
      const user = await repository.findUserById(userId);
      if (!user?.email || user.photoRemoved) {
        return undefined;
      }

      // Only for people the public program already names.
      const events = (await repository.listEvents()).filter(isPublished);
      const rosters = await Promise.all(
        events.map((event) => repository.listPresentersForEvent(event.eventId))
      );
      if (!rosters.flat().some((entry) => entry.userId === userId && isListed(entry))) {
        return undefined;
      }

      const hash = createHash("sha256").update(user.email.trim().toLowerCase()).digest("hex");
      const response = await fetch(`https://gravatar.com/avatar/${hash}?s=512&d=404`, {
        signal: AbortSignal.timeout(5000)
      });
      const contentType = response.headers.get("content-type") ?? "";
      if (!response.ok || !contentType.startsWith("image/")) {
        return undefined;
      }

      return { contentType, data: Buffer.from(await response.arrayBuffer()) };
    }
  };
}
