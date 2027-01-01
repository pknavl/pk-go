import { createHash } from "node:crypto";
import type { AppRepository } from "../data/repository";
import type {
  EventRecord,
  Presentation,
  PresenterOnEvent,
  User,
  VenueRecord
} from "../domain/types";
import { presentationIdFor } from "../app/presentations";
import { youtubeVideoId } from "../domain/youtube";
import { richText } from "../domain/rich-text";
import { organizerIds } from "../auth/access";

export interface PublicEventSummary {
  slug: string;
  name: string;
  isVolume: boolean;
  volumeNumber?: number;
  date: string;
  venueName: string;
  venueAddress?: string;
  venueWebsiteUrl?: string;
  foodTruckInfo?: string;
  accessibilityNotes?: string;
  doorsTime?: string;
  eventStartTime?: string;
  eventEndTime?: string;
  publicDescription?: string;
  posterImageUrl?: string;
  posterPortraitUrl?: string;
  ticketUrl?: string;
  status: string;
  collaborators?: string[];
  /** Who presented a past night, for searching the list of events. */
  talks?: PublicTalk[];
}

export interface PublicTalk {
  /** More than one for a talk given together. */
  presenters: string[];
  title?: string;
}

export interface PublicPresenter {
  displayName: string;
  /** A YouTube video of their talk. */
  videoId?: string;
  bio?: string;
  headshotUrl?: string;
  orderIndex?: string;
}

export interface PublicEventDetail extends PublicEventSummary {
  presenters: PublicPresenter[];
}

export interface PublicOrganizer {
  displayName: string;
  bio?: string;
  photoUrl?: string;
}

export interface PublicSitePayload {
  upcomingEvents: PublicEventSummary[];
  pastEvents: PublicEventSummary[];
  organizers: PublicOrganizer[];
}

export interface PublicSiteService {
  getSite(now?: string): Promise<PublicSitePayload>;
  getEventBySlug(slug: string): Promise<PublicEventDetail | undefined>;
  getHeadshot(userId: string): Promise<{ contentType: string; data: Buffer } | undefined>;
}

function isPublished(event: EventRecord): boolean {
  return Boolean(event.programPublishedAt) && !event.archivedAt && event.status !== "cancelled";
}

/** The calendar day where the events happen, so a show stays upcoming until that day is over. */
function localDay(date: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date(date));
}

// Events hold a venue's name; the address comes from the venue of that name.
function toSummary(event: EventRecord, venues: VenueRecord[]): PublicEventSummary {
  const venue = venues.find(
    (entry) => entry.name.toLowerCase() === event.venueName.trim().toLowerCase()
  );
  const portrait = event.posters?.find((poster) => poster.slot === "portrait");
  return {
    slug: event.slug,
    name: event.name,
    isVolume: event.isVolume,
    volumeNumber: event.volumeNumber,
    date: event.date,
    venueName: event.venueName,
    venueAddress: venue?.address,
    venueWebsiteUrl: venue?.websiteUrl,
    foodTruckInfo: event.foodTruckInfo,
    accessibilityNotes: event.accessibilityNotesOverride,
    doorsTime: event.doorsTime,
    eventStartTime: event.eventStartTime,
    eventEndTime: event.eventEndTime,
    publicDescription: richText(event.publicDescription),
    posterImageUrl: event.posterImageUrl,
    posterPortraitUrl: portrait?.webUrl ?? portrait?.url,
    ticketUrl: event.ticketUrl,
    status: event.status,
    collaborators: event.collaborators
  };
}

function isListed(presenter: PresenterOnEvent): boolean {
  return !presenter.hiddenFromProgram && presenter.pipelineStatus === "confirmed";
}

/**
 * The uploaded photo, else their Gravatar. Gravatar is fetched through this API: its
 * address holds a hash of the email, which mustn't be published.
 */
function photoFor(user: User | undefined, uploaded = user?.photoUrl): string | undefined {
  if (uploaded || !user?.email || user.photoRemoved) {
    return uploaded;
  }

  return `/public/headshots/${encodeURIComponent(user.userId)}`;
}

/** Those shown on the organizers page. */
function isCurrent(user: User): boolean {
  return user.status !== "deactivated" && !user.archivedAt;
}

function toPublicOrganizer(user: User): PublicOrganizer {
  return {
    displayName: user.displayName,
    bio: user.bio,
    photoUrl: photoFor(user)
  };
}

function publicName(presenter: PresenterOnEvent, user: User | undefined): string | undefined {
  return presenter.programDisplayName?.trim() || user?.displayName;
}

const orderOf = (presenter: PresenterOnEvent) => presenter.orderIndex ?? "999";

function talksOf(
  presenters: PresenterOnEvent[],
  usersById: Map<string, User>,
  presentations: Presentation[]
): PublicTalk[] {
  const titles = new Map(presentations.map((entry) => [entry.presentationId, entry.title]));
  const talks = new Map<string, PublicTalk>();
  const listed = presenters
    .filter(isListed)
    .sort((left, right) => orderOf(left).localeCompare(orderOf(right)));
  for (const presenter of listed) {
    const name = publicName(presenter, usersById.get(presenter.userId));
    if (!name) {
      continue;
    }
    const id = presentationIdFor(presenter);
    const talk = talks.get(id) ?? { presenters: [], title: titles.get(id) };
    talk.presenters.push(name);
    talks.set(id, talk);
  }
  return [...talks.values()];
}

function toPublicPresenter(
  presenter: PresenterOnEvent,
  user: User | undefined,
  presentation: Presentation | undefined
): PublicPresenter | undefined {
  if (!isListed(presenter)) {
    return undefined;
  }

  const displayName = publicName(presenter, user);
  if (!displayName) {
    return undefined;
  }

  return {
    displayName,
    videoId: youtubeVideoId(presentation?.videoUrl ?? ""),
    bio: presenter.bio,
    headshotUrl: photoFor(user, presenter.headshotUrl || user?.photoUrl),
    orderIndex: presenter.orderIndex
  };
}

/** Addresses on the old site that don't give their volume number. */
const oldAddresses: Record<string, number> = { "tonights-event": 29 };

/** The volume an address of another shape means, such as vol36, volume-18 or pkn-v03. */
function volumeAt(slug: string): number | undefined {
  const match = /^(?:pkn-)?(?:v|vol-?|volume-)0*(\d+)(?:-[a-z-]+)?$/i.exec(slug);
  return oldAddresses[slug] ?? (match ? Number(match[1]) : undefined);
}

/** The event with this address, else the volume an older form of address was for. */
async function eventAt(repository: AppRepository, slug: string) {
  const event = await repository.findEventBySlug(slug);
  const volume = event ? undefined : volumeAt(slug);
  return volume === undefined
    ? event
    : (await repository.listEvents()).find(
        (entry) => entry.volumeNumber === volume && isPublished(entry)
      );
}

export function createPublicSiteService(repository: AppRepository): PublicSiteService {
  return {
    async getSite(now = new Date().toISOString()) {
      const [events, venues, users, grants] = await Promise.all([
        repository.listEvents(),
        repository.listVenues(),
        repository.listUsers(),
        repository.listAllGrants()
      ]);
      const organizers = organizerIds(grants);

      const published = events.filter(isPublished);
      const today = localDay(now);
      const upcoming = published
        .filter((event) => localDay(event.date) >= today)
        .sort((left, right) => left.date.localeCompare(right.date));
      const past = published
        .filter((event) => localDay(event.date) < today)
        .sort((left, right) => right.date.localeCompare(left.date));

      const usersById = new Map(users.map((user) => [user.userId, user]));
      const [presenters, presentations] = await Promise.all([
        repository.listAllPresenters(),
        Promise.all(past.map((event) => repository.listPresentations(event.eventId)))
      ]);

      return {
        upcomingEvents: upcoming.map((event) => toSummary(event, venues)),
        pastEvents: past.map((event, index) => ({
          ...toSummary(event, venues),
          talks: talksOf(
            presenters.filter((presenter) => presenter.eventId === event.eventId),
            usersById,
            presentations[index]!
          )
        })),
        organizers: users
          .filter((user) => organizers.has(user.userId) && isCurrent(user))
          .sort((left, right) => left.displayName.localeCompare(right.displayName))
          .map(toPublicOrganizer)
      };
    },

    async getEventBySlug(slug) {
      const event = await eventAt(repository, slug);
      if (!event || !isPublished(event)) {
        return undefined;
      }

      const [presenters, presentations, users, venues] = await Promise.all([
        repository.listPresentersForEvent(event.eventId),
        repository.listPresentations(event.eventId),
        repository.listUsers(),
        repository.listVenues()
      ]);
      const usersById = new Map(users.map((user) => [user.userId, user]));
      // Videos are given out only once the night is over. Descriptions are not published.
      const over = localDay(event.date) < localDay(new Date().toISOString());
      const presentationsById = new Map(
        (over ? presentations : []).map((presentation) => [
          presentation.presentationId,
          presentation
        ])
      );

      // Each is listed on their own, next to anyone they present with.
      const places = new Map<string, string>();
      for (const presenter of presenters.filter(isListed)) {
        const id = presentationIdFor(presenter);
        const place = places.get(id);
        if (!place || orderOf(presenter) < place) {
          places.set(id, orderOf(presenter));
        }
      }
      const placeOf = (presenter: PresenterOnEvent) =>
        `${places.get(presentationIdFor(presenter))}#${presentationIdFor(presenter)}#${orderOf(presenter)}`;

      // A talk given together has one video, shown with whoever is listed first.
      const shown = new Set<string>();
      const videoFor = (presenter: PresenterOnEvent) => {
        const id = presentationIdFor(presenter);
        if (shown.has(id)) {
          return undefined;
        }
        shown.add(id);
        return presentationsById.get(id);
      };

      const publicPresenters = presenters
        .filter(isListed)
        .sort((left, right) => placeOf(left).localeCompare(placeOf(right)))
        .map((presenter) =>
          toPublicPresenter(presenter, usersById.get(presenter.userId), videoFor(presenter))
        )
        .filter((presenter): presenter is PublicPresenter => Boolean(presenter));

      return {
        ...toSummary(event, venues),
        presenters: publicPresenters
      };
    },

    async getHeadshot(userId) {
      const user = await repository.findUserById(userId);
      if (!user?.email || user.photoRemoved) {
        return undefined;
      }

      // Only for people the site already names: organizers and listed presenters.
      const isOrganizer =
        isCurrent(user) && organizerIds(await repository.listGrantsForUser(userId)).has(userId);
      if (!isOrganizer) {
        const events = (await repository.listEvents()).filter(isPublished);
        const rosters = await Promise.all(
          events.map((event) => repository.listPresentersForEvent(event.eventId))
        );
        if (!rosters.flat().some((entry) => entry.userId === userId && isListed(entry))) {
          return undefined;
        }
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
