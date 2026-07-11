import type { AppRepository } from "../data/repository";
import type {
  EventRecord,
  PresenterOnEvent,
  SitePageRecord,
  SponsorRecord,
  User
} from "../domain/types";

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

function toPublicPresenter(
  presenter: PresenterOnEvent,
  user: User | undefined
): PublicPresenter | undefined {
  if (!presenter.includeInProgram || presenter.pipelineStatus !== "confirmed") {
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
    headshotUrl: presenter.headshotUrl,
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

      const publicPresenters = presenters
        .map((presenter) => toPublicPresenter(presenter, usersById.get(presenter.userId)))
        .filter((presenter): presenter is PublicPresenter => Boolean(presenter))
        .sort((left, right) =>
          (left.orderIndex ?? "999").localeCompare(right.orderIndex ?? "999")
        );

      return {
        ...toSummary(event),
        presenters: publicPresenters
      };
    }
  };
}
