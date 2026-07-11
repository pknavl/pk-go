import { describe, expect, it } from "vitest";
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
    async deletePresenterOnEvent() {},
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

  it("hides unpublished events from slug lookups", async () => {
    const repository = createStubRepository({
      events: [makeEvent({ slug: "v43" })]
    });

    const service = createPublicSiteService(repository);
    expect(await service.getEventBySlug("v43")).toBeUndefined();
  });
});
