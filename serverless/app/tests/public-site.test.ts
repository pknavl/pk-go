import { foldName, proposalChangeFrom } from "../src/features/domain/records";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createPublicSiteService } from "../src/features/public/service";
import type { AppRepository } from "../src/features/data/repository";
import type { EventRecord, PresenterOnEvent, Grant, User } from "../src/features/domain/types";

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
  grants?: Grant[];
}): AppRepository {
  const base = {
    events: state.events ?? [],
    presenters: state.presenters ?? [],
    users: state.users ?? [],
    grants: state.grants ?? []
  };

  return {
    async findUserById(userId) {
      return base.users.find((user) => user.userId === userId);
    },
    async findUserByEmail() {
      return undefined;
    },
    async findUserByDisplayName(name) {
      return (await this.listUsers()).find((user) => foldName(user.displayName) === foldName(name));
    },
    async findUserBySlackId(slackUserId) {
      return (await this.listUsers()).find((user) => user.slackUserId === slackUserId);
    },
    async listSessions() {
      const events = await this.listEvents();
      return (
        await Promise.all(events.map((event) => this.listSessionsForEvent(event.eventId)))
      ).flat();
    },
    async listOpenTasks() {
      const events = await this.listEvents();
      const tasks = await Promise.all(
        [...events.map((event) => event.eventId), "general"].map((id) => this.listTasksForEvent(id))
      );
      return tasks
        .flat()
        .filter((task) => ["open", "claimed", "in_progress"].includes(task.status));
    },
    async findEventBySlug(slug) {
      return (await this.listEvents()).find((event) => event.slug === slug && !event.archivedAt);
    },
    async findVenueByName(name) {
      return (await this.listVenues()).find((venue) => foldName(venue.name) === foldName(name));
    },
    async listProposalHistory(proposalId) {
      const entries = await this.listAudit("Proposal", proposalId);
      return entries.flatMap((entry) => proposalChangeFrom(entry) ?? []);
    },
    async findUserByAuthSubject() {
      return undefined;
    },
    async listUsers() {
      return [...base.users];
    },
    async saveUser() {},
    async deleteUser() {},
    async deletePresentation() {},
    async listGrantsForUser(userId) {
      return base.grants.filter((grant) => grant.userId === userId);
    },
    async listAllGrants() {
      return [...base.grants];
    },
    async saveGrant() {},
    async markGrantReleased() {},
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
      return state.presenters ?? [];
    },
    async listEvents() {
      return [...base.events];
    },
    async saveEvent() {},
    async listProposals() {
      return [];
    },
    async findProposal() {
      return undefined;
    },
    async saveProposal() {},
    async deleteProposal() {},
    async claimSlot() {
      return true;
    },
    async findProposalIntake() {
      return undefined;
    },
    async saveProposalIntake() {},
    async closeProposalIntake() {
      return true;
    },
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
    async saveTaskIfUnchanged(task) {
      await this.saveTask(task);
      return true;
    },
    async retireReminder() {},
    async claimNotification(notification) {
      return (await this.listQueuedNotifications()).find(
        (entry) => entry.notificationId === notification.notificationId
      );
    },
    async releaseNotification() {},
    async queueNotification() {
      return true;
    },
    async saveNotification() {},
    async findRedirects() {
      return undefined;
    },
    async saveRedirects() {},
    async listComments() {
      return [];
    },
    async saveComment() {},
    async listAudit() {
      return [];
    },
    async listRecentAudit() {
      return { entries: [] };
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
      ]
    });

    const service = createPublicSiteService(repository);
    const site = await service.getSite("2026-07-11T00:00:00.000Z");

    expect(site.upcomingEvents.map((event) => event.slug)).toEqual(["v42"]);
    expect(site.pastEvents.map((event) => event.slug)).toEqual(["v40"]);
  });

  it.each(["vol42", "volume-42", "pkn-v42", "volume-42-our-next-event"])(
    "answers the old address %s with that volume",
    async (slug) => {
      const repository = createStubRepository({
        events: [makeEvent({ slug: "v42", programPublishedAt: "2026-06-01T00:00:00.000Z" })]
      });

      const detail = await createPublicSiteService(repository).getEventBySlug(slug);
      expect(detail?.slug).toBe("v42");
    }
  );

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
        makePresenter({ userId: "user-4", hiddenFromProgram: true }),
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

    expect(detail?.publicDescription).toBe("<p>Our biggest night yet</p>");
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

describe("public program details", () => {
  const published = "2026-06-01T00:00:00.000Z";

  it("keeps a show upcoming until its day is over where it happens", async () => {
    const service = createPublicSiteService(
      createStubRepository({
        events: [makeEvent({ date: "2026-09-01T12:00:00.000Z", programPublishedAt: published })]
      })
    );

    // 11 PM in Asheville on the night itself, then just after midnight.
    expect((await service.getSite("2026-09-02T03:00:00.000Z")).upcomingEvents).toHaveLength(1);
    expect((await service.getSite("2026-09-02T04:30:00.000Z")).pastEvents).toHaveLength(1);
  });

  it("adds the venue address, visitor notes, portrait poster and talk videos", async () => {
    const service = createPublicSiteService({
      ...createStubRepository({
        events: [
          makeEvent({
            programPublishedAt: published,
            foodTruckInfo: "Tacos",
            accessibilityNotesOverride: "Step-free entry",
            posters: [
              {
                posterId: "p1",
                slot: "portrait",
                url: "https://example.org/tall.png",
                webUrl: "https://example.org/tall-web.png"
              }
            ]
          })
        ],
        presenters: [makePresenter()],
        users: [makeUser()]
      }),
      listPresentations: async () => [
        {
          presentationId: "presentation_user-2",
          eventId: "event-1",
          title: "On Moss",
          videoUrl: "https://www.youtube.com/watch?v=abcdefghijk",
          createdAt: published,
          updatedAt: published
        }
      ],
      listVenues: async () => [
        {
          venueId: "venue-1",
          name: "the grey eagle",
          address: "185 Clingman Ave",
          websiteUrl: "https://venue.example.org",
          notes: "Internal only",
          createdAt: published,
          createdBy: "user-1",
          updatedAt: published
        }
      ]
    });

    const detail = await service.getEventBySlug("v42");

    expect(detail).toMatchObject({
      venueAddress: "185 Clingman Ave",
      venueWebsiteUrl: "https://venue.example.org",
      foodTruckInfo: "Tacos",
      accessibilityNotes: "Step-free entry",
      posterPortraitUrl: "https://example.org/tall-web.png"
    });
    expect(detail?.presenters[0]?.videoId).toBe("abcdefghijk");
    expect(JSON.stringify(detail)).not.toContain("On Moss");
    expect(JSON.stringify(detail)).not.toContain("Internal only");
  });

  it("lists who presented a past night and what, for searching", async () => {
    const together = { presentationId: "presentation_both" };
    const service = createPublicSiteService({
      ...createStubRepository({
        events: [
          makeEvent({
            programPublishedAt: "2026-01-01T00:00:00.000Z",
            collaborators: ["The Collider"]
          })
        ],
        presenters: [
          makePresenter({ ...together, orderIndex: "001" }),
          makePresenter({ ...together, userId: "user-3", programDisplayName: "Sam Stage" }),
          makePresenter({ userId: "user-4", hiddenFromProgram: true })
        ],
        users: [makeUser(), makeUser({ userId: "user-4", displayName: "Hidden Person" })]
      }),
      listPresentations: async () => [
        {
          presentationId: "presentation_both",
          eventId: "event-1",
          title: "On Moss",
          createdAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-01-01T00:00:00.000Z"
        }
      ]
    });

    const { pastEvents } = await service.getSite("2027-01-01T12:00:00.000Z");

    expect(pastEvents[0]?.collaborators).toEqual(["The Collider"]);
    expect(pastEvents[0]?.talks).toEqual([
      { presenters: [makeUser().displayName, "Sam Stage"], title: "On Moss" }
    ]);
  });

  it("keeps videos back until the night is over", async () => {
    const service = createPublicSiteService({
      ...createStubRepository({
        events: [makeEvent({ date: "2099-09-01T12:00:00.000Z", programPublishedAt: published })],
        presenters: [makePresenter()],
        users: [makeUser()]
      }),
      listPresentations: async () => [
        {
          presentationId: "presentation_user-2",
          eventId: "event-1",
          videoUrl: "https://youtu.be/abcdefghijk",
          createdAt: published,
          updatedAt: published
        }
      ]
    });

    const detail = await service.getEventBySlug("v42");

    expect(detail?.presenters).toHaveLength(1);
    expect(JSON.stringify(detail)).not.toContain("abcdefghijk");
  });
});

describe("organizers and short links", () => {
  const grant = (userId: string, overrides: Partial<Grant> = {}): Grant => ({
    grantId: `grant-${userId}`,
    userId,
    kind: "org",
    role: "organizer",
    grantedAt: "2026-01-01T00:00:00.000Z",
    grantedBy: "system",
    ...overrides
  });

  it("lists current organizers, without their contact details", async () => {
    const service = createPublicSiteService(
      createStubRepository({
        users: [
          makeUser({
            userId: "zed",
            displayName: "Zed",
            email: "zed@example.org",
            bio: "Hi",
            pronouns: "they/them",
            socialLinks: { website: "example.org" }
          }),
          makeUser({ userId: "amy", displayName: "Amy", photoUrl: "https://example.org/amy.jpg" }),
          makeUser({ userId: "former", displayName: "Former" }),
          makeUser({ userId: "gone", displayName: "Gone", status: "deactivated" }),
          makeUser({ userId: "presenter", displayName: "Presenter" })
        ],
        grants: [
          grant("zed"),
          grant("amy", { role: "admin" }),
          grant("former", { expiresAt: "2020-01-01T00:00:00.000Z" }),
          grant("gone"),
          grant("presenter", { kind: "event", role: "presenter", eventId: "event-1" })
        ]
      })
    );

    const { organizers } = await service.getSite();

    expect(organizers).toEqual([
      { displayName: "Amy", photoUrl: "https://example.org/amy.jpg" },
      { displayName: "Zed", bio: "Hi", photoUrl: "/public/headshots/zed" }
    ]);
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
