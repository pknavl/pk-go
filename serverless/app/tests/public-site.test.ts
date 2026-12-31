import { afterEach, describe, expect, it, vi } from "vitest";
import { createPublicSiteService } from "../src/features/public/service";
import type { AppRepository } from "../src/features/data/repository";
import type {
  EventRecord,
  PresenterOnEvent,
  SitePageRecord,
  SponsorRecord,
  User
} from "../src/features/domain/types";

function makeEvent(overrides: Partial<EventRecord> = {}): EventRecord {
  return {
    eventId: "event-1",
    slug: "v42",
    name: "PechaKucha Night Vol. 42",
    isVolume: true,
    volumeNumber: 42,
    date: "2026-09-01T00:00:00.000Z",
    venueName: "The Grey Eagle",
    status: "planned",
    createdAt: "2026-01-01T00:00:00.000Z",
    createdBy: "user-1",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...overrides
  };
}

function makePresenter(overrides: Partial<PresenterOnEvent> = {}): PresenterOnEvent {
  return {
    eventId: "event-1",
    userId: "user-2",
    pipelineStatus: "confirmed",
    includeInProgram: true,
    createdAt: "2026-01-01T00:00:00.000Z",
    createdBy: "user-1",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...overrides
  };
}

function makeUser(overrides: Partial<User> = {}): User {
  return {
    userId: "user-2",
    displayName: "Pat Presenter",
    status: "active",
    createdAt: "2026-01-01T00:00:00.000Z",
    createdBy: "system",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...overrides
  };
}

function createStubRepository(state: {
  events?: EventRecord[];
  presenters?: PresenterOnEvent[];
  users?: User[];
  sponsors?: SponsorRecord[];
  pages?: SitePageRecord[];
}): AppRepository {
  const base = {
    events: state.events ?? [],
    presenters: state.presenters ?? [],
    users: state.users ?? [],
    sponsors: state.sponsors ?? [],
    pages: state.pages ?? []
  };

  return {
    async findUserById(userId) {
      return base.users.find((user) => user.userId === userId);
    },
    async findUserByEmail() {
      return undefined;
    },
    async findUserByAuthSubject() {
      return undefined;
    },
    async listUsers() {
      return [...base.users];
    },
    async saveUser() {},
    async listGrantsForUser() {
      return [];
    },
    async listAllGrants() {
      return [];
    },
    async saveGrant() {},
    async deleteGrant() {},
    async findEventById(eventId) {
      return base.events.find((event) => event.eventId === eventId);
    },
    async listVenues() {
      return [];
    },
    async findVenueById() {
      return undefined;
    },
    async saveVenue() {},
    async deleteVenue() {},
    async listAllPresenters() {
      return [];
    },
    async listEvents() {
      return [...base.events];
    },
    async saveEvent() {},
    async findExpenseById() {
      return undefined;
    },
    async listExpenses() {
      return [];
    },
    async saveExpense() {},
    async listEventItems() {
      return [];
    },
    async listSessionsForEvent() {
      return [];
    },
    async findSession() {
      return undefined;
    },
    async saveSession() {},
    async deleteSession() {},
    async listPresentersForEvent(eventId) {
      return base.presenters.filter((presenter) => presenter.eventId === eventId);
    },
    async listPresentationsForUser() {
      return [];
    },
    async findPresenterOnEvent() {
      return undefined;
    },
    async savePresenterOnEvent() {},
    async findPresentation() {
      return undefined;
    },
    async listPresentations() {
      return [];
    },
    async savePresentation() {},
    async listPresentationMaterials() {
      return [];
    },
    async savePresentationMaterial() {},
    async deletePresentationMaterial() {},
    async deletePresenterOnEvent() {},
    async listEventRsvps() {
      return [];
    },
    async saveEventRsvp() {},
    async listTasksForEvent() {
      return [];
    },
    async listTasksNeedingReminder() {
      return [];
    },
    async findTaskById() {
      return undefined;
    },
    async saveTask() {},
    async deleteTask() {},
    async listNotificationsForUser() {
      return [];
    },
    async listQueuedNotifications() {
      return [];
    },
    async saveNotification() {},
    async listSponsors() {
      return [...base.sponsors];
    },
    async findSponsorById(sponsorId) {
      return base.sponsors.find((sponsor) => sponsor.sponsorId === sponsorId);
    },
    async saveSponsor() {},
    async deleteSponsor() {},
    async listSitePages() {
      return [...base.pages];
    },
    async findSitePage(pageId) {
      return base.pages.find((page) => page.pageId === pageId);
    },
    async saveSitePage() {},
    async listComments() {
      return [];
    },
    async saveComment() {},
    async listAudit() {
      return [];
    },
    async saveAudit() {}
  };
}

describe("public site service", () => {
  it("only exposes published, non-cancelled events split into upcoming and past", async () => {
    const repository = createStubRepository({
      events: [
        makeEvent({
          eventId: "event-past",
          slug: "v40",
          date: "2026-01-15T00:00:00.000Z",
          programPublishedAt: "2025-12-01T00:00:00.000Z"
        }),
        makeEvent({
          eventId: "event-upcoming",
          slug: "v42",
          date: "2026-09-01T00:00:00.000Z",
          programPublishedAt: "2026-06-01T00:00:00.000Z"
        }),
        makeEvent({ eventId: "event-draft", slug: "v43", date: "2026-12-01T00:00:00.000Z" }),
        makeEvent({
          eventId: "event-cancelled",
          slug: "v41",
          date: "2026-05-01T00:00:00.000Z",
          programPublishedAt: "2026-01-01T00:00:00.000Z",
          status: "cancelled"
        })
      ],
      sponsors: [
        {
          sponsorId: "sponsor-1",
          name: "Active Sponsor",
          active: true,
          createdAt: "2026-01-01T00:00:00.000Z",
          createdBy: "user-1",
          updatedAt: "2026-01-01T00:00:00.000Z"
        },
        {
          sponsorId: "sponsor-2",
          name: "Inactive Sponsor",
          active: false,
          createdAt: "2026-01-01T00:00:00.000Z",
          createdBy: "user-1",
          updatedAt: "2026-01-01T00:00:00.000Z"
        }
      ],
      pages: [
        {
          pageId: "what-is-pechakucha",
          title: "What is PechaKucha?",
          bodyHtml: "<p>20 slides, 20 seconds.</p>",
          published: true,
          createdAt: "2026-01-01T00:00:00.000Z",
          createdBy: "user-1",
          updatedAt: "2026-01-01T00:00:00.000Z"
        },
        {
          pageId: "attend",
          title: "Attend",
          bodyHtml: "<p>Draft</p>",
          published: false,
          createdAt: "2026-01-01T00:00:00.000Z",
          createdBy: "user-1",
          updatedAt: "2026-01-01T00:00:00.000Z"
        }
      ]
    });

    const service = createPublicSiteService(repository);
    const site = await service.getSite("2026-07-11T00:00:00.000Z");

    expect(site.upcomingEvents.map((event) => event.slug)).toEqual(["v42"]);
    expect(site.pastEvents.map((event) => event.slug)).toEqual(["v40"]);
    expect(site.sponsors.map((sponsor) => sponsor.name)).toEqual(["Active Sponsor"]);
    expect(site.pages.map((page) => page.pageId)).toEqual(["what-is-pechakucha"]);
  });

  it("returns published event details with confirmed in-program presenters in order", async () => {
    const repository = createStubRepository({
      events: [
        makeEvent({
          eventId: "event-1",
          slug: "v42",
          programPublishedAt: "2026-06-01T00:00:00.000Z",
          publicDescription: "Our biggest night yet"
        })
      ],
      presenters: [
        makePresenter({
          userId: "user-2",
          orderIndex: "002",
          bio: "<p>Maker</p>",
          headshotUrl: "https://example.org/pat.jpg"
        }),
        makePresenter({
          userId: "user-3",
          orderIndex: "001",
          programDisplayName: "Alex A."
        }),
        makePresenter({ userId: "user-4", includeInProgram: false }),
        makePresenter({ userId: "user-5", pipelineStatus: "invited" })
      ],
      users: [
        makeUser({ userId: "user-2", displayName: "Pat Presenter" }),
        makeUser({ userId: "user-3", displayName: "Alex Actual" }),
        makeUser({ userId: "user-4" }),
        makeUser({ userId: "user-5" })
      ]
    });

    const service = createPublicSiteService(repository);
    const detail = await service.getEventBySlug("v42");

    expect(detail?.publicDescription).toBe("Our biggest night yet");
    expect(detail?.presenters.map((presenter) => presenter.displayName)).toEqual([
      "Alex A.",
      "Pat Presenter"
    ]);
    expect(detail?.presenters[1]?.headshotUrl).toBe("https://example.org/pat.jpg");
  });

  it("lists co-presenters individually but next to each other", async () => {
    const repository = createStubRepository({
      events: [makeEvent({ slug: "v42", programPublishedAt: "2026-06-01T00:00:00.000Z" })],
      presenters: [
        makePresenter({ userId: "ann", orderIndex: "001", presentationId: "talk" }),
        makePresenter({ userId: "cy", orderIndex: "002" }),
        makePresenter({ userId: "bo", orderIndex: "003", presentationId: "talk" })
      ],
      users: ["ann", "bo", "cy"].map((userId) => makeUser({ userId, displayName: userId }))
    });

    const detail = await createPublicSiteService(repository).getEventBySlug("v42");

    expect(detail?.presenters.map((presenter) => presenter.displayName)).toEqual([
      "ann",
      "bo",
      "cy"
    ]);
  });

  it("hides unpublished events from slug lookups", async () => {
    const repository = createStubRepository({
      events: [makeEvent({ slug: "v43" })]
    });

    const service = createPublicSiteService(repository);
    expect(await service.getEventBySlug("v43")).toBeUndefined();
  });
});

describe("presenter headshots", () => {
  const user: User = {
    userId: "user-2",
    displayName: "Pat",
    email: "Pat@Example.org",
    status: "active",
    createdAt: "2026-01-01T00:00:00.000Z",
    createdBy: "user-1",
    updatedAt: "2026-01-01T00:00:00.000Z"
  };
  const service = (overrides: Partial<User> = {}, published = true) =>
    createPublicSiteService({
      ...createStubRepository({}),
      listEvents: async () => [
        makeEvent({ programPublishedAt: published ? "2026-06-01T00:00:00.000Z" : undefined })
      ],
      listPresentersForEvent: async () => [makePresenter()],
      listUsers: async () => [{ ...user, ...overrides }],
      findUserById: async () => ({ ...user, ...overrides })
    });
  const headshot = async (overrides?: Partial<User>) =>
    (await service(overrides).getEventBySlug("v42"))!.presenters[0]!.headshotUrl;

  afterEach(() => vi.unstubAllGlobals());

  it("falls back to the profile photo, then Gravatar, unless removed", async () => {
    expect(await headshot({ photoUrl: "https://example.org/me.jpg" })).toBe(
      "https://example.org/me.jpg"
    );
    expect(await headshot()).toBe("/public/headshots/user-2");
    expect(await headshot({ photoRemoved: true })).toBeUndefined();
  });

  it("fetches Gravatar itself, only for people in a published program", async () => {
    const fetched = vi.fn(
      async () => new Response("png", { headers: { "content-type": "image/png" } })
    );
    vi.stubGlobal("fetch", fetched);

    await expect(service().getHeadshot("user-2")).resolves.toMatchObject({
      contentType: "image/png"
    });
    expect(fetched).toHaveBeenCalledWith(
      expect.stringMatching(/avatar\/[0-9a-f]{64}\?s=512&d=404$/),
      expect.anything()
    );
    await expect(service({}, false).getHeadshot("user-2")).resolves.toBeUndefined();
    await expect(service({ photoRemoved: true }).getHeadshot("user-2")).resolves.toBeUndefined();
    expect(fetched).toHaveBeenCalledTimes(1);
  });
});
