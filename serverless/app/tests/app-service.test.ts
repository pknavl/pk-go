import { refreshInvitationTasks } from "../src/features/app/invitation-tasks";
import { foldName, proposalChangeFrom } from "../src/features/domain/records";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { releaseExpiredOrganizers } from "../src/features/app/handover";
import { participants } from "../src/features/app/rsvp";
import { requestMailingListChoices } from "../src/features/app/mailing-lists";
import { requestVideoDetails } from "../src/features/app/presentations";
import { clearPotentialPresenters, createAppService } from "../src/features/app/service";
import type { AppRepository } from "../src/features/data/repository";
import type { IdentityService } from "../src/features/auth/identity";
import type {
  AppRequestContext,
  AuditEntry,
  CommentRecord,
  EventRecord,
  EventRsvp,
  ExpenseRecord,
  Grant,
  NotificationDelivery,
  Presentation,
  PresentationMaterial,
  PresenterOnEvent,
  Proposal,
  SessionRecord,
  RedirectsRecord,
  TaskRecord,
  User,
  VenueRecord
} from "../src/features/domain/types";

interface MemoryState {
  users: Map<string, User>;
  grants: Map<string, Grant[]>;
  events: Map<string, EventRecord>;
  expenses: Map<string, ExpenseRecord>;
  sessions: Map<string, SessionRecord[]>;
  presenters: Map<string, PresenterOnEvent[]>;
  tasks: Map<string, TaskRecord[]>;
  notifications: Map<string, NotificationDelivery[]>;
  comments: Map<string, CommentRecord[]>;
  audits: Map<string, AuditEntry[]>;
  redirects?: RedirectsRecord;
}

import { createProfilePhotoStore } from "../src/features/uploads/profile-photos";
function makeUser(overrides: Partial<User> = {}): User {
  return {
    userId: overrides.userId ?? "user-1",
    displayName: overrides.displayName ?? "Alice Organizer",
    email: overrides.email ?? "alice@example.org",
    status: overrides.status ?? "active",
    createdAt: overrides.createdAt ?? "2026-01-01T00:00:00.000Z",
    createdBy: overrides.createdBy ?? "system",
    updatedAt: overrides.updatedAt ?? "2026-01-01T00:00:00.000Z",
    ...overrides
  };
}

function makeGrant(overrides: Partial<Grant> = {}): Grant {
  return {
    grantId: overrides.grantId ?? "org:organizer",
    userId: overrides.userId ?? "user-1",
    kind: overrides.kind ?? "org",
    role: overrides.role ?? "organizer",
    grantedAt: overrides.grantedAt ?? "2026-01-01T00:00:00.000Z",
    grantedBy: overrides.grantedBy ?? "system",
    eventId: overrides.eventId,
    expiresAt: overrides.expiresAt,
    ...overrides
  };
}

function makeEvent(overrides: Partial<EventRecord> = {}): EventRecord {
  return {
    eventId: overrides.eventId ?? "event-1",
    slug: overrides.slug ?? "v42",
    name: overrides.name ?? "PechaKucha Night Vol. 42",
    isVolume: overrides.isVolume ?? true,
    volumeNumber: overrides.volumeNumber ?? 42,
    date: overrides.date ?? "2099-09-01T00:00:00.000Z",
    venueName: overrides.venueName ?? "TBD",
    doorsTime: overrides.doorsTime ?? "18:00",
    eventStartTime: overrides.eventStartTime ?? "19:30",
    eventEndTime: overrides.eventEndTime ?? "21:30",
    status: overrides.status ?? "planned",
    createdAt: overrides.createdAt ?? "2026-01-01T00:00:00.000Z",
    createdBy: overrides.createdBy ?? "user-1",
    updatedAt: overrides.updatedAt ?? "2026-01-01T00:00:00.000Z",
    ...overrides
  };
}

function makePresenter(overrides: Partial<PresenterOnEvent> = {}): PresenterOnEvent {
  return {
    eventId: overrides.eventId ?? "event-1",
    userId: overrides.userId ?? "user-2",
    pipelineStatus: overrides.pipelineStatus ?? "prospective",
    createdAt: overrides.createdAt ?? "2026-01-01T00:00:00.000Z",
    createdBy: overrides.createdBy ?? "user-1",
    updatedAt: overrides.updatedAt ?? "2026-01-01T00:00:00.000Z",
    ...overrides
  };
}

function makeTask(overrides: Partial<TaskRecord> = {}): TaskRecord {
  return {
    taskId: overrides.taskId ?? "task-1",
    eventId: overrides.eventId ?? "event-1",
    title: overrides.title ?? "Set rehearsal dates",
    assigneeIds: overrides.assigneeIds ?? [],
    eligibleRoles: overrides.eligibleRoles ?? ["organizer"],
    assignmentMode: overrides.assignmentMode ?? "assigned",
    reminderPolicy: overrides.reminderPolicy ?? "default",
    status: overrides.status ?? "open",
    visibility: overrides.visibility ?? "eligible_and_organizers",
    createdAt: overrides.createdAt ?? "2026-01-01T00:00:00.000Z",
    createdBy: overrides.createdBy ?? "user-1",
    updatedAt: overrides.updatedAt ?? "2026-01-01T00:00:00.000Z",
    ...overrides
  };
}

function makeContext(input?: { actor?: User; grants?: Grant[] }): AppRequestContext {
  return {
    actor: input?.actor ?? makeUser(),
    grants: input?.grants ?? [makeGrant()],
    cognitoGroups: ["organizer"],
    requestId: "req-1",
    sourceIp: "127.0.0.1"
  };
}

function createMemoryRepository(seed?: Partial<MemoryState>): AppRepository {
  const state: MemoryState = {
    users: seed?.users ?? new Map(),
    grants: seed?.grants ?? new Map(),
    events: seed?.events ?? new Map(),
    expenses: seed?.expenses ?? new Map(),
    sessions: seed?.sessions ?? new Map(),
    presenters: seed?.presenters ?? new Map(),
    tasks: seed?.tasks ?? new Map(),
    notifications: seed?.notifications ?? new Map(),
    comments: seed?.comments ?? new Map(),
    audits: seed?.audits ?? new Map(),
    redirects: seed?.redirects
  };

  let rsvps: EventRsvp[] = [];
  const venues = new Map<string, VenueRecord>();
  const proposals = new Map<string, Proposal>();

  const presentations = new Map<string, Presentation>();
  const materials = new Map<string, PresentationMaterial>();

  return {
    async findUserById(userId) {
      return state.users.get(userId);
    },
    async findUserByEmail(email) {
      const normalized = email.toLowerCase();
      return Array.from(state.users.values()).find(
        (user) => user.email?.toLowerCase() === normalized
      );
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
      return Array.from(state.audits.values())
        .flat()
        .flatMap((entry) => proposalChangeFrom(entry) ?? [])
        .filter((change) => change.proposalId === proposalId);
    },
    async findUserByAuthSubject(authSubject) {
      return Array.from(state.users.values()).find((user) => user.authSubject === authSubject);
    },
    async listUsers() {
      return Array.from(state.users.values());
    },
    async saveUser(user) {
      state.users.set(user.userId, user);
    },
    async deleteUser(userId) {
      state.users.delete(userId);
      for (const [eventId, records] of state.presenters) {
        state.presenters.set(
          eventId,
          records.filter((record) => record.userId !== userId)
        );
      }
    },
    async deletePresentation() {},
    async listGrantsForUser(userId) {
      return [...(state.grants.get(userId) ?? [])];
    },
    async listAllGrants() {
      return Array.from(state.grants.values()).flatMap((items) => items);
    },
    async saveGrant(grant) {
      state.grants.set(grant.userId, [...(state.grants.get(grant.userId) ?? []), grant]);
    },
    async markGrantReleased(grant, releasedAt) {
      state.grants.set(
        grant.userId,
        (state.grants.get(grant.userId) ?? []).map((entry) =>
          entry.grantId === grant.grantId && entry.grantedAt === grant.grantedAt
            ? { ...entry, releasedAt }
            : entry
        )
      );
    },
    async deleteGrant(userId, grantId) {
      state.grants.set(
        userId,
        (state.grants.get(userId) ?? []).filter((grant) => grant.grantId !== grantId)
      );
    },
    async findEventById(eventId) {
      return state.events.get(eventId);
    },
    async listVenues() {
      return Array.from(venues.values());
    },
    async findVenueById(venueId) {
      return venues.get(venueId);
    },
    async saveVenue(venue) {
      venues.set(venue.venueId, venue);
    },
    async deleteVenue(venueId) {
      venues.delete(venueId);
    },
    async listAllPresenters() {
      return Array.from(state.presenters.values()).flat();
    },
    async listEvents() {
      return Array.from(state.events.values());
    },
    async saveEvent(event) {
      state.events.set(event.eventId, event);
    },
    async listProposals() {
      return Array.from(proposals.values());
    },
    async findProposal(proposalId) {
      return proposals.get(proposalId);
    },
    async saveProposal(proposal) {
      proposals.set(proposal.proposalId, proposal);
    },
    async deleteProposal(proposalId) {
      proposals.delete(proposalId);
    },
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
    async findExpenseById(expenseId) {
      return state.expenses.get(expenseId);
    },
    async listExpenses() {
      return Array.from(state.expenses.values());
    },
    async saveExpense(expense) {
      state.expenses.set(expense.expenseId, expense);
    },
    async listEventItems(eventId) {
      const event = state.events.get(eventId);
      return [
        ...(event
          ? [{ PK: `EVENT#${eventId}`, SK: "META", entityType: "Event", data: event }]
          : []),
        ...(state.sessions.get(eventId) ?? []).map((session) => ({
          PK: `EVENT#${eventId}`,
          SK: `SESSION#${session.sessionId}`,
          entityType: "Session",
          data: session
        })),
        ...(state.presenters.get(eventId) ?? []).map((presenter) => ({
          PK: `EVENT#${eventId}`,
          SK: `PRESENTER#${presenter.userId}`,
          entityType: "PresenterOnEvent",
          data: presenter
        })),
        ...(state.tasks.get(eventId) ?? []).map((task) => ({
          PK: `EVENT#${eventId}`,
          SK: `TASK#${task.taskId}`,
          entityType: "Task",
          data: task
        }))
      ];
    },
    async listSessionsForEvent(eventId) {
      return [...(state.sessions.get(eventId) ?? [])];
    },
    async findSession(eventId, sessionId) {
      return (state.sessions.get(eventId) ?? []).find((session) => session.sessionId === sessionId);
    },
    async saveSession(session) {
      const list = state.sessions.get(session.eventId) ?? [];
      const filtered = list.filter((entry) => entry.sessionId !== session.sessionId);
      state.sessions.set(session.eventId, [...filtered, session]);
    },
    async deleteSession(eventId, sessionId) {
      state.sessions.set(
        eventId,
        (state.sessions.get(eventId) ?? []).filter((session) => session.sessionId !== sessionId)
      );
    },
    async listPresentersForEvent(eventId) {
      return [...(state.presenters.get(eventId) ?? [])];
    },
    async listPresentationsForUser(userId) {
      return Array.from(state.presenters.values()).flatMap((items) =>
        items.filter((item) => item.userId === userId)
      );
    },
    async findPresenterOnEvent(eventId, userId) {
      return (state.presenters.get(eventId) ?? []).find((presenter) => presenter.userId === userId);
    },
    async savePresenterOnEvent(record) {
      const list = state.presenters.get(record.eventId) ?? [];
      const filtered = list.filter((entry) => entry.userId !== record.userId);
      state.presenters.set(record.eventId, [...filtered, record]);
    },
    async findPresentation(eventId, presentationId) {
      return presentations.get(`${eventId}:${presentationId}`);
    },
    async listPresentations(eventId) {
      return [...presentations.values()].filter((entry) => entry.eventId === eventId);
    },
    async savePresentation(record) {
      presentations.set(`${record.eventId}:${record.presentationId}`, record);
    },
    async listPresentationMaterials(eventId, presentationId) {
      return [...materials.values()].filter(
        (entry) => entry.eventId === eventId && entry.presentationId === presentationId
      );
    },
    async savePresentationMaterial(record) {
      materials.set(`${record.presentationId}:${record.materialId}`, record);
    },
    async deletePresentationMaterial(record) {
      materials.delete(`${record.presentationId}:${record.materialId}`);
    },
    async deletePresenterOnEvent(eventId, userId) {
      state.presenters.set(
        eventId,
        (state.presenters.get(eventId) ?? []).filter((presenter) => presenter.userId !== userId)
      );
    },
    async listEventRsvps(eventId) {
      return rsvps.filter((entry) => entry.eventId === eventId);
    },
    async saveEventRsvp(rsvp) {
      rsvps = [
        ...rsvps.filter((e) => e.eventId !== rsvp.eventId || e.userId !== rsvp.userId),
        rsvp
      ];
    },
    async listTasksForEvent(eventId) {
      return [...(state.tasks.get(eventId) ?? [])];
    },
    async listTasksNeedingReminder(beforeIso) {
      return Array.from(state.tasks.values())
        .flatMap((items) => items)
        .filter(
          (task) =>
            typeof task.nextReminderAt === "string" &&
            task.nextReminderAt <= beforeIso &&
            ["open", "claimed", "in_progress"].includes(task.status)
        );
    },
    async findTaskById(taskId) {
      return Array.from(state.tasks.values())
        .flatMap((items) => items)
        .find((task) => task.taskId === taskId);
    },
    async saveTask(task) {
      const list = state.tasks.get(task.eventId) ?? [];
      const filtered = list.filter((entry) => entry.taskId !== task.taskId);
      state.tasks.set(task.eventId, [...filtered, task]);
    },
    async deleteTask(taskId, eventId) {
      state.tasks.set(
        eventId,
        (state.tasks.get(eventId) ?? []).filter((task) => task.taskId !== taskId)
      );
    },
    async listNotificationsForUser(userId) {
      return [...((state.notifications.get(userId) as NotificationDelivery[] | undefined) ?? [])];
    },
    async listQueuedNotifications() {
      return [...state.notifications.values()]
        .flat()
        .filter((notification) => notification.state === "queued");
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
    async queueNotification(notification) {
      const held = await this.listNotificationsForUser(notification.userId);
      const told = held.some(
        (entry) =>
          entry.userId === notification.userId &&
          entry.channel === notification.channel &&
          entry.dedupeKey === notification.dedupeKey
      );
      if (notification.dedupeKey && told) {
        return false;
      }
      await this.saveNotification(notification);
      return true;
    },
    async saveNotification(notification) {
      const existing =
        (state.notifications.get(notification.userId) as NotificationDelivery[] | undefined) ?? [];
      state.notifications.set(notification.userId, [
        ...existing.filter((entry) => entry.notificationId !== notification.notificationId),
        notification
      ]);
    },
    async listComments(targetPk) {
      return [...(state.comments.get(targetPk) ?? [])];
    },
    async findRedirects() {
      return state.redirects;
    },
    async saveRedirects(redirects) {
      state.redirects = redirects;
    },
    async saveComment(targetPk, comment) {
      state.comments.set(targetPk, [...(state.comments.get(targetPk) ?? []), comment]);
    },
    async listAudit(entityType, entityId) {
      return [...(state.audits.get(`${entityType}:${entityId}`) ?? [])];
    },
    async listRecentAudit(limit) {
      const entries = [...state.audits.values()].flat();
      entries.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
      return { entries: entries.slice(0, limit) };
    },
    async saveAudit(entry) {
      const key = `${entry.entityType}:${entry.entityId}`;
      state.audits.set(key, [...(state.audits.get(key) ?? []), entry]);
    }
  };
}

function createIdentityStub(): IdentityService {
  return {
    changeEmail: vi.fn(async () => true),
    syncUser: vi.fn(async (_user: User, grants: Grant[]) => ({
      accountExists: true,
      groups: Array.from(new Set(grants.map((grant: Grant) => grant.role))).sort()
    })),
    inviteUser: vi.fn(async (_user: User, grants: Grant[]) => ({
      accountExists: false,
      invitationSent: true,
      groups: Array.from(new Set(grants.map((grant: Grant) => grant.role))).sort()
    })),
    getAccount: vi.fn(async (_user: User, grants: Grant[]) => ({
      accountExists: true,
      enabled: true,
      userStatus: "CONFIRMED",
      groups: Array.from(new Set(grants.map((grant: Grant) => grant.role))).sort()
    })),
    resetPassword: vi.fn(async (_user: User, grants: Grant[]) => ({
      accountExists: true,
      enabled: true,
      userStatus: "CONFIRMED",
      passwordResetSent: true,
      groups: Array.from(new Set(grants.map((grant: Grant) => grant.role))).sort()
    })),
    disableAccount: vi.fn(async (_user: User, grants: Grant[]) => ({
      accountExists: true,
      enabled: false,
      userStatus: "CONFIRMED",
      accountUpdated: true,
      groups: Array.from(new Set(grants.map((grant: Grant) => grant.role))).sort()
    })),
    deleteAccount: vi.fn(async () => {}),
    enableAccount: vi.fn(async (_user: User, grants: Grant[]) => ({
      accountExists: true,
      enabled: true,
      userStatus: "CONFIRMED",
      accountUpdated: true,
      groups: Array.from(new Set(grants.map((grant: Grant) => grant.role))).sort()
    }))
  };
}

describe("app service MVP flows", () => {
  beforeEach(() => {
    vi.useRealTimers();
  });

  it("lists only active users with a current organizer or admin grant as organizers", async () => {
    const users = ["user-1", "user-admin", "user-gone", "user-expired", "user-none"].map((userId) =>
      makeUser({ userId, status: userId === "user-gone" ? "deactivated" : "active" })
    );
    const repository = createMemoryRepository({
      users: new Map(users.map((user) => [user.userId, user])),
      grants: new Map([
        ["user-1", [makeGrant()]],
        ["user-admin", [makeGrant({ userId: "user-admin", role: "admin" })]],
        ["user-gone", [makeGrant({ userId: "user-gone" })]],
        [
          "user-expired",
          [makeGrant({ userId: "user-expired", expiresAt: "2020-01-01T00:00:00.000Z" })]
        ]
      ])
    });

    const result = await createAppService(repository).listUsers(makeContext(), {});

    expect(result.organizerIds).toEqual(["user-1", "user-admin"]);
  });

  it("creates an event and seeds default event tasks", async () => {
    const repository = createMemoryRepository({
      users: new Map([["user-1", makeUser()]])
    });
    const service = createAppService(repository);

    const result = await service.createEvent(makeContext(), {
      slug: "v42",
      isVolume: true,
      volumeNumber: 42,
      date: "2026-09-01T00:00:00.000Z",
      venueName: "The Grey Eagle",
      status: "planned"
    });

    expect(result.event.slug).toBe("v42");
    expect(result.createdTasks.length).toBeGreaterThanOrEqual(3);

    const storedTasks = await repository.listTasksForEvent(result.event.eventId);
    expect(storedTasks.map((task) => task.templateId)).toContain("event-set-rehearsal-dates");
    expect(storedTasks.map((task) => task.templateId)).toContain("event-poster-ready");
  });

  it("creates a stub presenter and grants presenter access plus presenter tasks on confirmation", async () => {
    const organizer = makeUser();
    const event = makeEvent();
    const repository = createMemoryRepository({
      users: new Map([[organizer.userId, organizer]]),
      events: new Map([[event.eventId, event]])
    });
    const service = createAppService(repository);

    const result = await service.createPresenter(makeContext({ actor: organizer }), event.eventId, {
      email: "speaker@example.org",
      pipelineStatus: "confirmed",
      sendInvitation: true,
      displayName: "Speaker One"
    });

    expect(result.user.email).toBe("speaker@example.org");
    expect(result.presenter.pipelineStatus).toBe("confirmed");

    const grants = await repository.listGrantsForUser(result.user.userId);
    expect(grants.some((grant) => grant.kind === "event" && grant.role === "presenter")).toBe(true);

    const tasks = await repository.listTasksForEvent(event.eventId);
    const presenterTasks = tasks.filter((task) => task.subjectUserId === result.user.userId);
    expect(presenterTasks.map((task) => task.templateId)).toContain("presenter-submit-bio");
    expect(presenterTasks.map((task) => task.templateId)).toContain("presenter-submit-photo");
  });

  it("keeps an overridden RSVP date until the rehearsal deadline changes", async () => {
    const organizer = makeUser();
    const event = makeEvent();
    const repository = createMemoryRepository({
      users: new Map([[organizer.userId, organizer]]),
      events: new Map([[event.eventId, event]])
    });
    const service = createAppService(repository);
    const context = makeContext({ actor: organizer });
    const { session } = await service.createSession(context, event.eventId, {
      kind: "rehearsal_1",
      date: "2099-05-20T18:00:00.000Z",
      presenterRsvpDeadline: "2099-05-10T12:00:00.000Z"
    });
    await service.createPresenter(context, event.eventId, {
      email: "speaker@example.org",
      pipelineStatus: "confirmed",
      sendInvitation: true
    });
    const rsvp = async () =>
      (await repository.listTasksForEvent(event.eventId)).find(
        (task) => task.templateId === "presenter-rsvp-rehearsals"
      )!;
    const resync = (change: object) =>
      service.patchSession(context, event.eventId, session.sessionId, change);

    expect((await rsvp()).nextReminderAt).toBe("2099-05-03T12:00:00.000Z");

    await service.patchTask(context, (await rsvp()).taskId, {
      dueDate: "2099-05-15T12:00:00.000Z"
    });
    await resync({ notes: "Bring a laptop" });
    expect(await rsvp()).toMatchObject({
      dueDate: "2099-05-15T12:00:00.000Z",
      nextReminderAt: "2099-05-08T12:00:00.000Z"
    });

    await resync({ presenterRsvpDeadline: "2099-05-12T12:00:00.000Z" });
    expect(await rsvp()).toMatchObject({
      dueDate: "2099-05-12T12:00:00.000Z",
      nextReminderAt: "2099-05-05T12:00:00.000Z"
    });
    expect((await rsvp()).calculatedDueDate).toBeUndefined();
  });

  it("keeps the RSVP due date on or before the session's Asheville date", async () => {
    const organizer = makeUser();
    const event = makeEvent();
    const repository = createMemoryRepository({
      users: new Map([[organizer.userId, organizer]]),
      events: new Map([[event.eventId, event]])
    });
    const service = createAppService(repository);
    const context = makeContext({ actor: organizer });
    // 8pm on the 20th in Asheville, though already the 21st in UTC.
    const date = "2099-05-21T00:00:00.001Z";
    const create = (presenterRsvpDeadline: string) =>
      service.createSession(context, event.eventId, {
        kind: "rehearsal_1",
        date,
        presenterRsvpDeadline
      });

    await expect(create("2099-05-21T12:00:00.000Z")).rejects.toThrow("can't be after");
    const { session } = await create("2099-05-20T12:00:00.000Z");
    await expect(
      service.patchSession(context, event.eventId, session.sessionId, {
        presenterRsvpDeadline: "2099-05-22T12:00:00.000Z"
      })
    ).rejects.toThrow("can't be after");

    const cleared = await service.patchSession(context, event.eventId, session.sessionId, {
      presenterRsvpDeadline: ""
    });
    expect(cleared.session.presenterRsvpDeadline).toBeUndefined();
  });

  it("completes a presenter's RSVP task when an organizer answers for them", async () => {
    const organizer = makeUser();
    const speaker = makeUser({ userId: "speaker", email: "speaker@example.org" });
    const event = makeEvent();
    const repository = createMemoryRepository({
      users: new Map([
        [organizer.userId, organizer],
        [speaker.userId, speaker]
      ]),
      events: new Map([[event.eventId, event]])
    });
    const service = createAppService(repository);
    const context = makeContext({ actor: organizer });
    const { session } = await service.createSession(context, event.eventId, {
      kind: "rehearsal_1",
      date: "2099-05-20T18:00:00.000Z"
    });
    await service.createPresenter(context, event.eventId, {
      email: speaker.email,
      pipelineStatus: "confirmed",
      sendInvitation: true
    });
    const rsvp = async () =>
      (await repository.listTasksForEvent(event.eventId)).find(
        (task) =>
          task.templateId === "presenter-rsvp-rehearsals" && task.subjectUserId === speaker.userId
      )!;
    expect((await rsvp()).status).toBe("open");

    await service.patchPresenter(context, event.eventId, speaker.userId, {
      rsvpBySession: { [session.sessionId]: "yes" }
    });
    expect((await rsvp()).status).toBe("completed");
  });

  it("keeps the history of anyone who was asked when they leave a roster", async () => {
    const organizer = makeUser();
    const event = makeEvent({ date: "2099-06-01T12:00:00.000Z" });
    const repository = createMemoryRepository({
      users: new Map([[organizer.userId, organizer]]),
      events: new Map([[event.eventId, event]])
    });
    const service = createAppService(repository);
    const context = makeContext({ actor: organizer });
    const add = (email: string, pipelineStatus: string) =>
      service.createPresenter(context, event.eventId, { email, pipelineStatus });
    const asked = await add("asked@example.org", "invited");
    const considered = await add("considered@example.org", "prospective");
    expect(asked.presenter.organizerIds).toEqual([organizer.userId]);

    for (const { user } of [asked, considered]) {
      await service.deletePresenter(context, event.eventId, user.userId);
    }

    const history = async (userId: string) =>
      (await service.listContacts(context)).contacts.find((entry) => entry.userId === userId)!
        .history;
    expect(await history(asked.user.userId)).toMatchObject([{ outcome: "invited" }]);
    expect(await history(considered.user.userId)).toEqual([]);

    const again = await add("asked@example.org", "confirmed");
    expect(again.presenter).toMatchObject({
      pipelineStatus: "confirmed",
      invitedAt: asked.presenter.invitedAt,
      createdAt: asked.presenter.createdAt
    });
  });

  it("keeps display names to 40 characters", async () => {
    const organizer = makeUser();
    const repository = createMemoryRepository({
      users: new Map([[organizer.userId, organizer]])
    });
    const service = createAppService(repository);
    const context = makeContext({ actor: organizer });

    await expect(service.createUser(context, { displayName: "x".repeat(41) })).rejects.toThrow(
      "at most 40"
    );
    // A name made up from a long address is shortened rather than refused.
    const { user } = await service.createUser(context, {
      email: `${"a".repeat(60)}@example.org`
    });
    expect(user.displayName).toHaveLength(40);
  });

  it("asks each person once, and again only for rehearsals added after they answer", async () => {
    const organizer = makeUser();
    const event = makeEvent({ date: "2099-06-01T00:00:00.000Z" });
    const repository = createMemoryRepository({
      users: new Map([[organizer.userId, organizer]]),
      events: new Map([[event.eventId, event]]),
      grants: new Map([[organizer.userId, [makeGrant({ userId: organizer.userId })]]])
    });
    const service = createAppService(repository);
    const context = makeContext({ actor: organizer });
    const rehearse = async (date: string) =>
      (await service.createSession(context, event.eventId, { kind: "rehearsal_1", date })).session;
    const tasks = async () =>
      (await repository.listTasksForEvent(event.eventId)).filter(
        (task) => task.templateId === "presenter-rsvp-rehearsals"
      );

    const first = await rehearse("2099-05-01T18:00:00.000Z");
    const second = await rehearse("2099-05-08T18:00:00.000Z");
    // No presenters, yet the organizer has one task covering both.
    expect(await tasks()).toMatchObject([
      {
        sessionIds: [first.sessionId, second.sessionId, `event:${event.eventId}`],
        dueDate: "2099-05-01T18:00:00.000Z",
        // The end of the event night.
        expiresAt: "2099-06-02T00:00:00.000Z"
      }
    ]);

    await service.putMyRsvp(context, event.eventId, {
      rsvpBySession: {
        [first.sessionId]: "yes",
        [second.sessionId]: "no",
        [`event:${event.eventId}`]: "yes"
      },
      rsvpNotesBySession: { [first.sessionId]: "Running late" }
    });
    expect(await tasks()).toMatchObject([{ status: "completed" }]);

    const third = await rehearse("2099-05-15T18:00:00.000Z");
    expect(await tasks()).toMatchObject([
      { status: "completed" },
      { status: "open", sessionIds: [third.sessionId] }
    ]);
    const { rsvp } = await service.getMyRsvp(context, event.eventId);
    expect(rsvp.rsvpNotesBySession).toEqual({ [first.sessionId]: "Running late" });
    expect(rsvp.rsvpBySession[first.sessionId]).toBe("yes");
  });

  it("keeps RSVPs per event, for confirmed presenters only", async () => {
    const organizer = makeUser();
    const events = ["event-1", "event-2"].map((eventId) =>
      makeEvent({ eventId, date: "2099-06-01T00:00:00.000Z" })
    );
    const repository = createMemoryRepository({
      users: new Map([[organizer.userId, organizer]]),
      events: new Map(events.map((event) => [event.eventId, event]))
    });
    const service = createAppService(repository);
    const context = makeContext({ actor: organizer });
    const rsvps = async (eventId: string) =>
      (await repository.listTasksForEvent(eventId)).filter(
        (task) => task.templateId === "presenter-rsvp-rehearsals"
      );
    const userIds: string[] = [];

    for (const { eventId } of events) {
      await service.createSession(context, eventId, {
        kind: "rehearsal_1",
        date: "2099-05-01T18:00:00.000Z"
      });
      const { user } = await service.createPresenter(context, eventId, {
        email: "speaker@example.org",
        pipelineStatus: "invited"
      });
      userIds.push(user.userId);
      expect(await rsvps(eventId)).toHaveLength(0);
      await service.patchPresenter(context, eventId, user.userId, {
        pipelineStatus: "confirmed",
        sendInvitation: true
      });
    }

    for (const { eventId } of events) {
      expect(await rsvps(eventId)).toMatchObject([{ eventId, sessionIds: [expect.any(String)] }]);
    }

    await service.patchPresenter(context, "event-1", userIds[0]!, {
      pipelineStatus: "declined"
    });
    expect(await rsvps("event-1")).toHaveLength(0);
    expect(await rsvps("event-2")).toHaveLength(1);
  });

  it("deactivates a withdrawn presenter's tasks, and restores them on return", async () => {
    const organizer = makeUser();
    const event = makeEvent({ date: "2099-06-01T00:00:00.000Z" });
    const repository = createMemoryRepository({
      users: new Map([[organizer.userId, organizer]]),
      events: new Map([[event.eventId, event]])
    });
    const service = createAppService(repository);
    const context = makeContext({ actor: organizer });
    const { user } = await service.createPresenter(context, event.eventId, {
      email: "speaker@example.org",
      pipelineStatus: "confirmed"
    });
    const open = async () =>
      (await repository.listTasksForEvent(event.eventId)).filter(
        (task) => task.subjectUserId === user.userId && task.status === "open"
      );
    const before = (await open()).length;

    await service.patchPresenter(context, event.eventId, user.userId, {
      pipelineStatus: "withdrew"
    });
    expect(await open()).toHaveLength(0);

    await service.patchPresenter(context, event.eventId, user.userId, {
      pipelineStatus: "confirmed"
    });
    expect(await open()).toHaveLength(before);
  });

  it("counts a presenter as coming to the event night without asking", async () => {
    const organizer = makeUser();
    const event = makeEvent({ date: "2099-06-01T00:00:00.000Z" });
    const repository = createMemoryRepository({
      users: new Map([[organizer.userId, organizer]]),
      events: new Map([[event.eventId, event]])
    });
    const service = createAppService(repository);
    const context = makeContext({ actor: organizer });
    const { session } = await service.createSession(context, event.eventId, {
      kind: "rehearsal_1",
      date: "2099-05-01T18:00:00.000Z"
    });
    const { user } = await service.createPresenter(context, event.eventId, {
      email: "speaker@example.org",
      pipelineStatus: "confirmed"
    });
    const speaker = makeContext({
      actor: user,
      grants: await repository.listGrantsForUser(user.userId)
    });
    const night = `event:${event.eventId}`;

    await service.putMyRsvp(speaker, event.eventId, {
      rsvpBySession: { [session.sessionId]: "yes", [night]: "no" },
      rsvpNotesBySession: { [session.sessionId]: "Late", [night]: "Ignored" }
    });

    const { rsvp } = await service.getMyRsvp(speaker, event.eventId);
    expect(rsvp.sessions.map((entry) => entry.sessionId)).toEqual([session.sessionId]);
    expect(rsvp.rsvpBySession).toEqual({ [session.sessionId]: "yes" });
    expect(rsvp.rsvpNotesBySession).toEqual({ [session.sessionId]: "Late" });
    expect((await participants(repository, event.eventId)).get(user.userId)?.rsvps).toMatchObject({
      [night]: "yes"
    });

    await service.putMyRsvp(speaker, event.eventId, {
      rsvpNotesBySession: { [session.sessionId]: "" }
    });
    expect((await service.getMyRsvp(speaker, event.eventId)).rsvp.rsvpNotesBySession).toEqual({});
  });

  it("asks organizers about every session with RSVP on, the event night included", async () => {
    const organizer = makeUser();
    const event = makeEvent({ date: "2099-06-01T00:00:00.000Z" });
    const repository = createMemoryRepository({
      users: new Map([[organizer.userId, organizer]]),
      events: new Map([[event.eventId, event]]),
      grants: new Map([[organizer.userId, [makeGrant({ userId: organizer.userId })]]])
    });
    const service = createAppService(repository);
    const context = makeContext({ actor: organizer });
    const night = `event:${event.eventId}`;
    const covered = async () =>
      (await repository.listTasksForEvent(event.eventId)).flatMap((task) => task.sessionIds);

    const { session } = await service.createSession(context, event.eventId, {
      kind: "debrief",
      date: "2099-06-08T18:00:00.000Z"
    });
    expect(await covered()).toEqual([night, session.sessionId]);

    await service.patchSession(context, event.eventId, session.sessionId, { rsvpEnabled: false });
    expect(await covered()).toEqual([night]);

    // The night is a session like any other, but moving it moves the event.
    await service.patchSession(context, event.eventId, night, {
      date: "2099-06-02T23:00:00.000Z"
    });
    expect((await repository.findEventById(event.eventId))?.date).toBe("2099-06-02T23:00:00.000Z");
    await service.patchEvent(context, event.eventId, { date: "2099-06-03T23:00:00.000Z" });
    expect((await repository.findSession(event.eventId, night))?.date).toBe(
      "2099-06-03T23:00:00.000Z"
    );
    await expect(service.deleteSession(context, event.eventId, night)).rejects.toThrow(
      "cannot be deleted"
    );
    await expect(
      service.createSession(context, event.eventId, { kind: "event", date: "2099-06-01" })
    ).rejects.toThrow("only one");
  });

  it("completes the poster task when a poster is added, not by ticking it off", async () => {
    const context = makeContext();
    const repository = createMemoryRepository({
      users: new Map([[context.actor.userId, context.actor]])
    });
    const service = createAppService(repository);
    const { event } = await service.createEvent(context, {
      name: "Poster night",
      slug: "poster-night",
      date: "2099-06-01T00:00:00.000Z",
      venueName: "Hall"
    });
    const posterTask = async () =>
      (await service.listTasks(context, event.eventId, {})).tasks.find(
        (task) => task.templateId === "event-poster-ready"
      )!;

    expect(await posterTask()).toMatchObject({
      status: "open",
      actionType: "publish_poster",
      action: { label: "Add poster", href: `/events/${event.eventId}/marketing` }
    });
    await expect(
      service.completeTask(context, (await posterTask()).taskId, {})
    ).rejects.toMatchObject({ code: "TASK_NEEDS_ACTION" });

    await service.patchEvent(context, event.eventId, {
      posters: [{ url: "https://example.org/poster.jpg", slot: "landscape" }]
    });
    expect((await posterTask()).status).toBe("completed");

    await service.patchEvent(context, event.eventId, { posters: [] });
    expect((await posterTask()).status).toBe("open");
  });

  it("clears, reschedules and unassigns an edited task", async () => {
    const context = makeContext();
    const seeded = createMemoryRepository({
      users: new Map([[context.actor.userId, context.actor]])
    });
    const app = createAppService(seeded);
    const { event } = await app.createEvent(context, {
      name: "Edit night",
      slug: "edit-night",
      date: "2099-06-01T00:00:00.000Z",
      venueName: "Hall"
    });
    const { task } = await app.createTask(context, event.eventId, {
      title: "Book",
      description: "Call them",
      dueDate: "2099-05-01T12:00:00.000Z",
      assigneeIds: [context.actor.userId],
      status: "claimed"
    });

    const moved = await app.patchTask(context, task.taskId, {
      dueDate: "2099-05-20T12:00:00.000Z"
    });
    expect(moved.task.nextReminderAt).toBe("2099-05-13T12:00:00.000Z");
    expect(moved.task.description).toBe("Call them");

    const cleared = await app.patchTask(context, task.taskId, {
      dueDate: "",
      description: "",
      assigneeIds: [],
      assignmentMode: "claimable"
    });
    expect(cleared.task).toMatchObject({ status: "open", assigneeIds: [] });
    expect(cleared.task.dueDate).toBeUndefined();
    expect(cleared.task.description).toBeUndefined();
    expect(cleared.task.nextReminderAt).toBeUndefined();
  });

  it("lets a volunteer claim a claimable task visible through a standing grant", async () => {
    const volunteer = makeUser({ userId: "user-volunteer", email: "vol@example.org" });
    const event = makeEvent();
    const task = makeTask({
      taskId: "task-claimable",
      eventId: event.eventId,
      assignmentMode: "claimable",
      eligibleRoles: ["volunteer"],
      assigneeIds: []
    });

    const repository = createMemoryRepository({
      users: new Map([[volunteer.userId, volunteer]]),
      events: new Map([[event.eventId, event]]),
      tasks: new Map([[event.eventId, [task]]])
    });
    const service = createAppService(repository);

    const result = await service.claimTask(
      makeContext({
        actor: volunteer,
        grants: [
          makeGrant({
            userId: volunteer.userId,
            kind: "standing",
            role: "volunteer",
            grantId: "standing:volunteer"
          })
        ]
      }),
      task.taskId
    );

    expect(result.task.status).toBe("open");
    expect(result.task.assigneeIds).toContain(volunteer.userId);
  });

  it("lets an assignee take back a completion, but not dismiss or reschedule", async () => {
    const presenter = makeUser({ userId: "user-presenter", email: "presenter@example.org" });
    const event = makeEvent();
    const task = makeTask({
      taskId: "task-own",
      eventId: event.eventId,
      assigneeIds: [presenter.userId],
      status: "completed"
    });
    const service = createAppService(
      createMemoryRepository({
        users: new Map([[presenter.userId, presenter]]),
        events: new Map([[event.eventId, event]]),
        tasks: new Map([[event.eventId, [task]]])
      })
    );
    const context = makeContext({
      actor: presenter,
      grants: [makeGrant({ userId: presenter.userId, kind: "event", role: "presenter" })]
    });
    context.grants[0]!.eventId = event.eventId;

    for (const body of [{ status: "dismissed" }, { dueDate: "2099-01-01" }, { snoozeDays: 2 }]) {
      await expect(service.patchTask(context, task.taskId, body)).rejects.toMatchObject({
        code: "GRANT_REQUIRED"
      });
    }
    const reopened = await service.patchTask(context, task.taskId, { status: "open" });
    expect(reopened.task.status).toBe("open");
  });

  it("filters event tasks for a presenter down to subject-visible tasks", async () => {
    const presenterUser = makeUser({ userId: "user-presenter", email: "presenter@example.org" });
    const organizer = makeUser();
    const event = makeEvent();
    const visibleTask = makeTask({
      taskId: "task-visible",
      eventId: event.eventId,
      subjectUserId: presenterUser.userId,
      assigneeIds: [presenterUser.userId],
      eligibleRoles: ["presenter"],
      visibility: "subject_and_organizers"
    });
    const hiddenTask = makeTask({
      taskId: "task-hidden",
      eventId: event.eventId,
      assigneeIds: [organizer.userId],
      eligibleRoles: ["organizer"],
      visibility: "eligible_and_organizers"
    });

    const repository = createMemoryRepository({
      users: new Map([
        [organizer.userId, organizer],
        [presenterUser.userId, presenterUser]
      ]),
      events: new Map([[event.eventId, event]]),
      tasks: new Map([[event.eventId, [visibleTask, hiddenTask]]])
    });
    const service = createAppService(repository);

    const result = await service.listTasks(
      makeContext({
        actor: presenterUser,
        grants: [
          makeGrant({
            userId: presenterUser.userId,
            kind: "event",
            role: "presenter",
            eventId: event.eventId,
            grantId: `event:${event.eventId}:presenter`
          })
        ]
      }),
      event.eventId,
      {}
    );

    expect(result.tasks.map((task) => task.taskId)).toEqual([visibleTask.taskId]);
  });

  it("lets a presenter update their own event profile fields", async () => {
    const presenterUser = makeUser({ userId: "user-presenter", email: "presenter@example.org" });
    const event = makeEvent();
    const presenter = makePresenter({
      eventId: event.eventId,
      userId: presenterUser.userId,
      pipelineStatus: "confirmed"
    });

    const repository = createMemoryRepository({
      users: new Map([[presenterUser.userId, presenterUser]]),
      events: new Map([[event.eventId, event]]),
      presenters: new Map([[event.eventId, [presenter]]])
    });
    const service = createAppService(repository);

    const result = await service.patchPresenterMeEvent(
      makeContext({
        actor: presenterUser,
        grants: [
          makeGrant({
            userId: presenterUser.userId,
            kind: "event",
            role: "presenter",
            eventId: event.eventId,
            grantId: `event:${event.eventId}:presenter`
          })
        ]
      }),
      event.eventId,
      {
        programDisplayName: "Speaker One",
        headshotUrl: "https://example.org/photo.jpg",
        rsvpBySession: { sessionA: "yes" },
        dietaryRestrictions: "Vegetarian"
      }
    );

    expect(result.presenter.programDisplayName).toBe("Speaker One");
    expect(result.presenter.headshotUrl).toBe("https://example.org/photo.jpg");
    expect(result.presenter.rsvpBySession).toEqual({ sessionA: "yes" });
    expect(result.presenter.dietaryRestrictions).toBe("Vegetarian");
  });

  it("carries profile edits to events ahead and leaves past programs alone", async () => {
    const actor = makeUser({
      userId: "user-presenter",
      displayName: "Old Name",
      pronouns: "he/him",
      bio: "Old bio"
    });
    const past = makeEvent({ eventId: "event-past", date: "2020-01-01T12:00:00.000Z" });
    const next = makeEvent({ eventId: "event-next", date: "2099-01-01T12:00:00.000Z" });
    const onEvent = (eventId: string) =>
      makePresenter({
        eventId,
        userId: actor.userId,
        pipelineStatus: "confirmed",
        preferredPronouns: "he/him",
        bio: "Old bio"
      });
    const repository = createMemoryRepository({
      users: new Map([[actor.userId, actor]]),
      events: new Map([
        [past.eventId, past],
        [next.eventId, next]
      ]),
      presenters: new Map([
        [past.eventId, [onEvent(past.eventId)]],
        [next.eventId, [onEvent(next.eventId)]]
      ])
    });

    await createAppService(repository).patchMe(makeContext({ actor }), {
      displayName: "New Name",
      pronouns: "",
      bio: "New bio"
    });

    expect(await repository.findPresenterOnEvent(past.eventId, actor.userId)).toMatchObject({
      programDisplayName: "Old Name",
      preferredPronouns: "he/him",
      bio: "Old bio"
    });
    const ahead = await repository.findPresenterOnEvent(next.eventId, actor.userId);
    expect(ahead).toMatchObject({ bio: "New bio" });
    expect(ahead?.preferredPronouns).toBeUndefined();
    expect(ahead?.programDisplayName).toBeUndefined();
  });

  it("invites a user through the identity service and records audit state", async () => {
    const organizer = makeUser();
    const invited = makeUser({ userId: "user-invite", email: "invitee@example.org" });
    const repository = createMemoryRepository({
      users: new Map([
        [organizer.userId, organizer],
        [invited.userId, invited]
      ]),
      grants: new Map([
        [invited.userId, [makeGrant({ userId: invited.userId, kind: "event", role: "presenter" })]]
      ])
    });
    const identity = createIdentityStub();
    const service = createAppService(repository, undefined, identity);

    const result = await service.inviteUser(makeContext({ actor: organizer }), invited.userId);

    expect(result.invitationSent).toBe(true);
    expect(result.groups).toContain("presenter");
    expect(identity.inviteUser).toHaveBeenCalledWith(invited, expect.any(Array));
    expect((await repository.findUserById(invited.userId))?.invitedAt).toBeDefined();
  });

  it("reads a user's Cognito account state through the identity service", async () => {
    const organizer = makeUser();
    const invited = makeUser({ userId: "user-invite", email: "invitee@example.org" });
    const repository = createMemoryRepository({
      users: new Map([
        [organizer.userId, organizer],
        [invited.userId, invited]
      ]),
      grants: new Map([[invited.userId, [makeGrant({ userId: invited.userId })]]])
    });
    const identity = createIdentityStub();
    const service = createAppService(repository, undefined, identity);

    const result = await service.getUserAccount(makeContext({ actor: organizer }), invited.userId);

    expect(result.accountExists).toBe(true);
    expect(result.userStatus).toBe("CONFIRMED");
    expect(identity.getAccount).toHaveBeenCalledWith(invited, expect.any(Array));
  });

  it("triggers a password reset email through the identity service", async () => {
    const organizer = makeUser();
    const invited = makeUser({ userId: "user-invite", email: "invitee@example.org" });
    const repository = createMemoryRepository({
      users: new Map([
        [organizer.userId, organizer],
        [invited.userId, invited]
      ]),
      grants: new Map([
        [invited.userId, [makeGrant({ userId: invited.userId, kind: "event", role: "presenter" })]]
      ])
    });
    const identity = createIdentityStub();
    const service = createAppService(repository, undefined, identity);

    const result = await service.resetUserPassword(
      makeContext({ actor: organizer }),
      invited.userId
    );

    expect(result.passwordResetSent).toBe(true);
    expect(identity.resetPassword).toHaveBeenCalledWith(invited, expect.any(Array));
  });

  it("moves a proposal with its review task, both ways, without deciding it", async () => {
    const repository = createMemoryRepository({
      users: new Map([["user-1", makeUser()]]),
      grants: new Map([["user-1", [makeGrant()]]])
    });
    const app = createAppService(repository);
    const context = makeContext();
    const put = (status: Proposal["status"]) =>
      repository.saveProposal({
        proposalId: "proposal-1",
        status
      } as unknown as Proposal);
    const status = async () => (await repository.findProposal("proposal-1"))?.status;
    await put("new");
    await repository.saveTask(
      makeTask({
        taskId: "task-review",
        eventId: "general",
        actionType: "review_proposal",
        generatorId: "proposal-review:proposal-1",
        assignmentMode: "claimable"
      })
    );

    await app.completeTask(context, "task-review", {});
    expect(await status()).toBe("in_conversation");
    // Nobody had it, so whoever ticked it off has it now.
    expect((await repository.findTaskById("task-review"))?.assigneeIds).toEqual(["user-1"]);
    await app.patchTask(context, "task-review", { status: "open" });
    expect(await status()).toBe("new");
    expect(await repository.listAudit("Proposal", "proposal-1")).toHaveLength(2);

    await app.patchTask(context, "task-review", { status: "completed" });
    expect(await status()).toBe("in_conversation");

    await put("accepted");
    await app.patchTask(context, "task-review", { status: "open" });
    expect(await status()).toBe("accepted");
    await app.completeTask(context, "task-review", {});
    expect(await status()).toBe("accepted");

    await put("new");
    await app.dismissTask(context, "task-review", {});
    expect(await status()).toBe("new");
  });

  it("deletes a person's proposals, and their review tasks, with them", async () => {
    const repository = createMemoryRepository({
      users: new Map([
        ["user-1", makeUser()],
        ["user-2", makeUser({ userId: "user-2", email: "pat@example.org", status: "contact" })]
      ]),
      grants: new Map([["user-1", [makeGrant({ role: "admin", grantId: "org:admin" })]]])
    });
    await repository.saveTask(makeTask({ taskId: "task-review", eventId: "general" }));
    for (const [proposalId, userId] of [
      ["proposal-1", "user-2"],
      ["proposal-2", "user-3"]
    ] as const) {
      await repository.saveProposal({
        proposalId,
        userId,
        taskId: userId === "user-2" ? "task-review" : "task-other"
      } as Proposal);
    }

    await createAppService(repository).deleteUser(
      makeContext({ grants: [makeGrant({ role: "admin", grantId: "org:admin" })] }),
      "user-2"
    );

    expect((await repository.listProposals()).map((entry) => entry.proposalId)).toEqual([
      "proposal-2"
    ]);
    expect(await repository.listTasksForEvent("general")).toEqual([]);
  });

  it("keeps organizers from managing other organizers and admins", async () => {
    const organizer = makeUser();
    const peer = makeUser({ userId: "user-peer", email: "peer@example.org" });
    const speaker = makeUser({ userId: "user-speaker", email: "speaker@example.org" });
    const repository = createMemoryRepository({
      users: new Map([organizer, peer, speaker].map((user) => [user.userId, user])),
      grants: new Map([[peer.userId, [makeGrant({ userId: peer.userId })]]])
    });
    const identity = createIdentityStub();
    const service = createAppService(repository, undefined, identity);
    const asOrganizer = makeContext({ actor: organizer });
    const volunteer = { kind: "standing", role: "volunteer" };

    for (const attempt of [
      () => service.issueGrant(asOrganizer, peer.userId, volunteer),
      () => service.revokeGrant(asOrganizer, peer.userId, makeGrant().grantId),
      () => service.inviteUser(asOrganizer, peer.userId),
      () => service.resetUserPassword(asOrganizer, peer.userId),
      () => service.patchUser(asOrganizer, peer.userId, { email: "mine@example.org" })
    ]) {
      await expect(attempt()).rejects.toThrow("Only an administrator");
    }
    await expect(
      service.issueGrant(asOrganizer, speaker.userId, { kind: "org", role: "organizer" })
    ).rejects.toThrow("Admin role required");

    await service.issueGrant(asOrganizer, speaker.userId, volunteer);
    const asAdmin = makeContext({ actor: organizer, grants: [makeGrant({ role: "admin" })] });
    await service.issueGrant(asAdmin, peer.userId, volunteer);
    expect(await repository.listGrantsForUser(peer.userId)).toHaveLength(2);
  });

  it("never leaves the app without an admin whose access has no end date", async () => {
    const admin = makeUser();
    const other = makeUser({ userId: "user-2", email: "two@example.org" });
    const own = makeGrant({ userId: admin.userId, role: "admin", grantId: "org:admin" });
    const repository = createMemoryRepository({
      users: new Map([admin, other].map((user) => [user.userId, user])),
      grants: new Map([
        [admin.userId, [own]],
        // Admin for now, but not for good.
        [
          other.userId,
          [makeGrant({ userId: other.userId, role: "admin", expiresAt: "2099-01-01" })]
        ]
      ])
    });
    const service = createAppService(repository, undefined, createIdentityStub());
    const asAdmin = makeContext({ actor: admin, grants: [own] });
    const asOther = makeContext({ actor: other, grants: [makeGrant({ role: "admin" })] });
    const forNow = { kind: "org", role: "admin", expiresAt: "2099-01-01" };

    for (const attempt of [
      () => service.revokeGrant(asAdmin, admin.userId, own.grantId),
      () => service.issueGrant(asAdmin, admin.userId, forNow),
      () => service.deactivateUser(asOther, admin.userId)
    ]) {
      await expect(attempt()).rejects.toThrow("Make someone else an admin");
    }

    await service.issueGrant(asAdmin, other.userId, { kind: "org", role: "admin" });
    await expect(service.issueGrant(asAdmin, admin.userId, forNow)).resolves.toMatchObject({
      ok: true
    });
  });

  it("lets only admins deactivate, and reactivating restores the account and unarchives", async () => {
    const admin = makeUser();
    const target = makeUser({ userId: "user-2", email: "two@example.org" });
    const repository = createMemoryRepository({
      users: new Map([
        [admin.userId, admin],
        [target.userId, target]
      ])
    });
    const identity = createIdentityStub();
    const service = createAppService(repository, undefined, identity);
    const asAdmin = makeContext({ actor: admin, grants: [makeGrant({ role: "admin" })] });
    const asOrganizer = makeContext({ actor: admin });

    await expect(service.deactivateUser(asOrganizer, target.userId)).rejects.toThrow("Admin");
    await expect(service.archiveUser(asOrganizer, target.userId)).rejects.toThrow("deactivate");
    await expect(service.deactivateUser(asAdmin, admin.userId)).rejects.toThrow("your own");

    await service.deactivateUser(asAdmin, target.userId);
    expect(identity.disableAccount).toHaveBeenCalled();
    await expect(service.inviteUser(asOrganizer, target.userId)).rejects.toThrow("reactivate");
    const archived = await service.archiveUser(asOrganizer, target.userId);
    expect(archived.user).toMatchObject({ status: "deactivated" });
    expect(archived.user.archivedAt).toBeDefined();
    await expect(service.reactivateUser(asOrganizer, target.userId)).rejects.toThrow("Admin");

    const restored = await service.reactivateUser(asAdmin, target.userId);
    expect(restored.user.status).toBe("active");
    expect(restored.user.archivedAt).toBeUndefined();
    expect(identity.enableAccount).toHaveBeenCalled();
  });

  it("archives and unarchives a contact without giving them an account", async () => {
    const contact = makeUser({ userId: "user-2", status: "contact" });
    const repository = createMemoryRepository({ users: new Map([[contact.userId, contact]]) });
    const service = createAppService(repository);

    await service.archiveUser(makeContext(), contact.userId);
    expect((await repository.findUserById(contact.userId))?.archivedAt).toBeDefined();
    await service.unarchiveUser(makeContext(), contact.userId);
    expect(await repository.findUserById(contact.userId)).toMatchObject({
      status: "contact",
      archivedAt: undefined
    });
  });

  it("grants presenter access and sends the invitation on confirmation", async () => {
    const organizer = makeUser();
    const event = makeEvent();
    const presenterUser = makeUser({ userId: "user-2", email: "speaker@example.org" });
    const repository = createMemoryRepository({
      users: new Map([
        [organizer.userId, organizer],
        [presenterUser.userId, presenterUser]
      ]),
      events: new Map([[event.eventId, event]]),
      presenters: new Map([[event.eventId, [makePresenter({ userId: presenterUser.userId })]]])
    });
    const identity = createIdentityStub();
    const service = createAppService(repository, undefined, identity);

    const result = await service.patchPresenter(
      makeContext({ actor: organizer }),
      event.eventId,
      presenterUser.userId,
      { pipelineStatus: "confirmed", sendInvitation: true }
    );

    expect(result.presenter.pipelineStatus).toBe("confirmed");
    const grants = await repository.listGrantsForUser(presenterUser.userId);
    expect(grants.some((grant) => grant.role === "presenter" && grant.kind === "event")).toBe(true);
    expect(identity.inviteUser).toHaveBeenCalledWith(presenterUser, expect.any(Array));
  });

  it("reorders presenters and assigns padded order indexes", async () => {
    const organizer = makeUser();
    const event = makeEvent();
    const repository = createMemoryRepository({
      users: new Map([[organizer.userId, organizer]]),
      events: new Map([[event.eventId, event]]),
      presenters: new Map([
        [
          event.eventId,
          [
            makePresenter({ userId: "user-a", orderIndex: "001" }),
            makePresenter({ userId: "user-b", orderIndex: "002" }),
            makePresenter({ userId: "user-c", orderIndex: "003" })
          ]
        ]
      ])
    });
    const service = createAppService(repository);

    const result = await service.reorderPresenters(
      makeContext({ actor: organizer }),
      event.eventId,
      { userIds: ["user-c", "user-a", "user-b"] }
    );

    expect(result.presenters.map((presenter) => presenter.userId)).toEqual([
      "user-c",
      "user-a",
      "user-b"
    ]);
    expect(result.presenters.map((presenter) => presenter.orderIndex)).toEqual([
      "001",
      "002",
      "003"
    ]);

    const stored = await repository.listPresentersForEvent(event.eventId);
    expect(stored.find((presenter) => presenter.userId === "user-c")?.orderIndex).toBe("001");
  });

  it("refuses a new order made from a lineup that has since changed", async () => {
    const organizer = makeUser();
    const event = makeEvent();
    const presenter = (userId: string, orderIndex: string) =>
      makePresenter({ userId, orderIndex, pipelineStatus: "confirmed" });
    const repository = createMemoryRepository({
      users: new Map([[organizer.userId, organizer]]),
      events: new Map([[event.eventId, event]]),
      presenters: new Map([
        [event.eventId, [presenter("user-a", "001"), presenter("user-b", "002")]]
      ])
    });
    const service = createAppService(repository);
    const reorder = (seen: Record<string, string>) =>
      service.reorderPresenters(makeContext({ actor: organizer }), event.eventId, {
        userIds: ["user-b", "user-a"],
        seen
      });
    const before = { "user-a": "001", "user-b": "002" };

    await expect(reorder({ "user-a": "002", "user-b": "001" })).rejects.toMatchObject({
      code: "ORDER_CHANGED"
    });
    await expect(reorder({ "user-a": "001" })).rejects.toMatchObject({ code: "ORDER_CHANGED" });

    await reorder(before);
    // The same lineup is out of date once that has been saved.
    await expect(reorder(before)).rejects.toMatchObject({ code: "ORDER_CHANGED" });
  });

  it("rejects reorders containing unknown presenters", async () => {
    const organizer = makeUser();
    const event = makeEvent();
    const repository = createMemoryRepository({
      users: new Map([[organizer.userId, organizer]]),
      events: new Map([[event.eventId, event]]),
      presenters: new Map([[event.eventId, [makePresenter({ userId: "user-a" })]]])
    });
    const service = createAppService(repository);

    await expect(
      service.reorderPresenters(makeContext({ actor: organizer }), event.eventId, {
        userIds: ["user-a", "user-unknown"]
      })
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
  });

  it("saves name parts, normalizes the phone and refuses an unverified email change", async () => {
    const actor = makeUser({ userId: "user-me", email: "me@example.org" });
    const repository = createMemoryRepository({ users: new Map([[actor.userId, actor]]) });
    const saveUser = vi.spyOn(repository, "saveUser");
    const service = createAppService(repository);
    const context = makeContext({ actor });

    await service.patchMe(context, { firstName: "Sam", lastName: "", phone: "(828) 555-0123" });
    expect(saveUser).toHaveBeenCalledWith(
      expect.objectContaining({ firstName: "Sam", lastName: undefined, phone: "+18285550123" })
    );

    await expect(service.patchMe(context, { phone: "12345" })).rejects.toThrow("10-digit");
    await expect(service.patchMe(context, { phone: "+44 20 7946 0958" })).rejects.toThrow(
      "10-digit"
    );
    await expect(service.patchMe(context, { email: "other@example.org" })).rejects.toThrow(
      "must be verified"
    );
  });

  it("removes the profile photo only when asked to", async () => {
    const actor = makeUser({ userId: "user-me" });
    actor.photoUrl = "https://uploads.example.org/me.jpg";
    const repository = createMemoryRepository({ users: new Map([[actor.userId, actor]]) });
    const service = createAppService(repository);
    const context = makeContext({ actor });

    await expect(service.patchMe(context, {})).resolves.toMatchObject({
      user: { photoUrl: actor.photoUrl }
    });
    await expect(service.patchMe(context, { photoUrl: "" })).resolves.toMatchObject({
      user: { photoUrl: undefined, photoRemoved: true }
    });
    await expect(service.patchMe(context, { useGravatar: true })).resolves.toMatchObject({
      user: { photoUrl: undefined, photoRemoved: false }
    });
  });

  it("deletes a removed crop after giving copied headshots their own file", async () => {
    const actor = makeUser({ userId: "user-me" });
    actor.photoUrl = "https://uploads.example.org/me.jpg";
    actor.photoOriginalUrl = "https://uploads.example.org/whole.jpg";
    const repository = createMemoryRepository({ users: new Map([[actor.userId, actor]]) });
    await repository.savePresenterOnEvent({
      eventId: "event-1",
      userId: actor.userId,
      headshotUrl: actor.photoUrl
    } as never);
    const photos = {
      keyFor: () => "key",
      posterKeyFor: () => undefined,
      copyToHeadshot: vi.fn(async () => "https://uploads.example.org/copy.jpg"),
      erase: vi.fn(async () => {})
    };
    const service = createAppService(
      repository,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      photos
    );

    await service.patchMe(makeContext({ actor }), { photoUrl: "" });

    await expect(repository.findPresenterOnEvent("event-1", actor.userId)).resolves.toMatchObject({
      headshotUrl: "https://uploads.example.org/copy.jpg"
    });
    expect(photos.erase).toHaveBeenCalledWith("key");
  });

  it("keeps the whole picture when a photo is cropped again", async () => {
    const actor = makeUser({ userId: "user-me" });
    actor.photoUrl = "https://uploads.example.org/whole.jpg";
    const repository = createMemoryRepository({ users: new Map([[actor.userId, actor]]) });
    const photos = {
      keyFor: (url: string) => url.split("/").pop(),
      posterKeyFor: () => undefined,
      copyToHeadshot: vi.fn(async () => ""),
      erase: vi.fn(async () => {})
    };
    const service = createAppService(
      repository,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      photos
    );
    const crop = { zoom: 2, turns: 0, x: 0.1, y: 0 };

    const first = await service.patchMe(makeContext({ actor }), {
      photoUrl: "https://uploads.example.org/crop-1.jpg",
      photoOriginalUrl: actor.photoUrl,
      photoCrop: crop
    });
    expect(first.user).toMatchObject({ photoOriginalUrl: actor.photoUrl, photoCrop: crop });
    expect(photos.erase).not.toHaveBeenCalled();

    const removed = await service.patchMe(makeContext({ actor: first.user }), { photoUrl: "" });
    expect(removed.user.photoOriginalUrl).toBeUndefined();
    // The whole picture can be chosen again.
    expect(removed.user.photoHistory).toEqual([{ photoUrl: actor.photoUrl }]);
    expect(photos.erase.mock.calls).toEqual([["crop-1.jpg"]]);
  });

  it("never erases a photo an organizer replaced, even once they change their own", async () => {
    const person = makeUser({ userId: "user-person", email: "p@example.org" });
    person.photoUrl = "https://uploads.example.org/first.jpg";
    const repository = createMemoryRepository({ users: new Map([[person.userId, person]]) });
    const photos = {
      keyFor: (url: string) => url.split("/").pop(),
      posterKeyFor: () => undefined,
      copyToHeadshot: vi.fn(async () => ""),
      erase: vi.fn(async () => {})
    };
    const service = createAppService(
      repository,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      photos
    );

    await service.patchUser(makeContext(), person.userId, { photoUrl: "" });
    const removed = (await repository.findUserById(person.userId))!;
    expect(removed).toMatchObject({
      photoRemoved: true,
      photoHistory: [{ photoUrl: person.photoUrl }]
    });
    expect(removed.photoUrl).toBeUndefined();

    await service.patchUser(makeContext(), person.userId, { photoUrl: person.photoUrl });
    const restored = (await repository.findUserById(person.userId))!;
    expect(restored).toMatchObject({ photoUrl: person.photoUrl, photoRemoved: false });
    expect(restored.photoHistory).toEqual([]);

    await service.patchUser(makeContext(), person.userId, {
      photoUrl: "https://uploads.example.org/second.jpg"
    });
    const replaced = (await repository.findUserById(person.userId))!;
    const own = await service.patchMe(makeContext({ actor: replaced }), {
      photoUrl: "https://uploads.example.org/own.jpg"
    });
    expect(own.user.photoHistory).toEqual([
      { photoUrl: "https://uploads.example.org/second.jpg" },
      { photoUrl: person.photoUrl }
    ]);
    expect(photos.erase).not.toHaveBeenCalled();
  });

  it("replaces an organizer's crop, and sets aside only whole pictures", async () => {
    const upload = (name: string) => `https://uploads.example.org/${name}.jpg`;
    const person = makeUser({ userId: "user-person", email: "p@example.org" });
    person.photoUrl = upload("whole");
    const repository = createMemoryRepository({ users: new Map([[person.userId, person]]) });
    const photos = {
      keyFor: (url: string) => url.split("/").pop(),
      posterKeyFor: () => undefined,
      copyToHeadshot: vi.fn(async () => ""),
      erase: vi.fn(async () => {})
    };
    const service = createAppService(
      repository,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      photos
    );
    const change = async (body: Record<string, unknown>) => {
      await service.patchUser(makeContext(), person.userId, body);
      return (await repository.findUserById(person.userId))!;
    };
    const crop = (name: string) => ({
      photoUrl: upload(name),
      photoOriginalUrl: upload("whole"),
      photoCrop: { zoom: 2, turns: 0, x: 0, y: 0 }
    });

    await change(crop("crop-1"));
    const recropped = await change(crop("crop-2"));
    expect(recropped.photoHistory).toEqual([]);
    expect(photos.erase.mock.calls).toEqual([["crop-1.jpg"]]);

    const removed = await change({ photoUrl: "" });
    expect(removed.photoHistory).toEqual([{ photoUrl: upload("whole") }]);
    expect(removed.photoCrop).toBeUndefined();
    expect(photos.erase.mock.calls).toEqual([["crop-1.jpg"], ["crop-2.jpg"]]);

    const restored = await change({ photoUrl: upload("whole") });
    expect(restored).toMatchObject({ photoUrl: upload("whole"), photoHistory: [] });
    expect(restored.photoCrop).toBeUndefined();
  });

  describe("removing people", () => {
    const admin = makeUser();
    const person = makeUser({ userId: "user-person", email: "p@example.org" });
    const setUp = (date: string, pipelineStatus: "confirmed" | "withdrew") => {
      const event = makeEvent({ date, status: "planned" });
      const repository = createMemoryRepository({
        users: new Map([
          [admin.userId, admin],
          [person.userId, { ...person, status: "contact" }]
        ]),
        events: new Map([[event.eventId, event]]),
        presenters: new Map([
          [event.eventId, [makePresenter({ userId: person.userId, pipelineStatus })]]
        ])
      });
      const identity = createIdentityStub();
      const service = createAppService(repository, undefined, identity);
      const context = makeContext({ actor: admin, grants: [makeGrant({ role: "admin" })] });
      return { repository, identity, service, context };
    };

    it("keeps anyone who has presented", async () => {
      const { service, context } = setUp("2020-03-01T19:00:00.000Z", "confirmed");

      await expect(service.deleteUser(context, person.userId)).rejects.toThrow("presented");
      await expect(service.archiveUser(context, person.userId)).rejects.toThrow("presented");
    });

    it("deletes someone who was confirmed and then removed, with their account", async () => {
      const { repository, identity, service, context } = setUp(
        "2020-03-01T19:00:00.000Z",
        "withdrew"
      );

      await service.deleteUser(context, person.userId);

      await expect(repository.findUserById(person.userId)).resolves.toBeUndefined();
      expect(identity.deleteAccount).toHaveBeenCalled();
    });

    it("needs them off an event still ahead first", async () => {
      const { service, context } = setUp("2099-03-01T19:00:00.000Z", "confirmed");

      await expect(service.deleteUser(context, person.userId)).rejects.toThrow("Remove them");
    });

    it("gives a contact no grants until they are invited", async () => {
      const { service, context } = setUp("2020-03-01T19:00:00.000Z", "withdrew");

      await expect(
        service.issueGrant(context, person.userId, { kind: "standing", role: "volunteer" })
      ).rejects.toThrow("Invite them");
    });
  });

  it("corrects a night that is over without inviting anyone", async () => {
    const event = makeEvent({ date: "2020-03-01T19:00:00.000Z", status: "completed" });
    const person = makeUser({ userId: "user-late", email: "late@example.org" });
    const repository = createMemoryRepository({
      users: new Map([[person.userId, { ...person, status: "contact" }]]),
      events: new Map([[event.eventId, event]])
    });
    const identity = createIdentityStub();
    const service = createAppService(repository, undefined, identity);
    const context = makeContext();

    await service.createPresenter(context, event.eventId, {
      userId: person.userId,
      pipelineStatus: "confirmed"
    });

    expect(identity.inviteUser).not.toHaveBeenCalled();
    await expect(repository.findUserById(person.userId)).resolves.toMatchObject({
      status: "contact"
    });
    await expect(
      service.deletePresenter(context, event.eventId, person.userId)
    ).resolves.toMatchObject({ ok: true });
  });

  it("lets an organizer clear a contact's bio and pronouns", async () => {
    const person = makeUser({
      userId: "user-late",
      email: "late@example.org",
      bio: "<p>Old</p>",
      pronouns: "they/them"
    });
    const repository = createMemoryRepository({
      users: new Map([[person.userId, { ...person, status: "contact" }]])
    });
    const service = createAppService(repository, undefined, createIdentityStub());

    await service.patchUser(makeContext(), person.userId, { bio: "", pronouns: "" });

    const saved = await repository.findUserById(person.userId);
    expect(saved?.bio).toBeUndefined();
    expect(saved?.pronouns).toBeUndefined();
    expect(saved?.email).toBe("late@example.org");
  });

  it("takes a new email only from a verified token and only when it is free", async () => {
    const actor = makeUser({ userId: "user-me", email: "me@example.org" });
    const repository = createMemoryRepository({ users: new Map([[actor.userId, actor]]) });
    const saveUser = vi.spyOn(repository, "saveUser");
    const service = createAppService(repository);
    const context = makeContext({ actor });

    await expect(service.syncMyEmail(context)).rejects.toThrow("not verified");
    await expect(service.checkMyEmail(context, { email: "nope@nowhere" })).rejects.toThrow(
      "valid email"
    );

    vi.spyOn(repository, "findUserByEmail").mockResolvedValueOnce(makeUser({ userId: "other" }));
    await expect(
      service.syncMyEmail({ ...context, verifiedEmail: "new@example.org" })
    ).rejects.toThrow("another account");
    expect(saveUser).not.toHaveBeenCalled();

    await service.syncMyEmail({ ...context, verifiedEmail: "new@example.org" });
    expect(saveUser).toHaveBeenCalledWith(expect.objectContaining({ email: "new@example.org" }));
  });

  it("stops organizers changing the email of an active account", async () => {
    const organizer = makeUser();
    const signedIn = makeUser({ userId: "user-signed-in", email: "in@example.org" });
    signedIn.authSubject = "sub-1";
    const invited = makeUser({ userId: "user-invited", email: "invited@example.org" });
    const repository = createMemoryRepository({
      users: new Map([organizer, signedIn, invited].map((user) => [user.userId, user]))
    });
    const service = createAppService(repository, undefined, {
      changeEmail: vi.fn(async () => true)
    } as never);
    const context = makeContext({ actor: organizer });
    const change = (userId: string) =>
      service.patchUser(context, userId, { email: "new@example.org" });

    await expect(change("user-signed-in")).rejects.toThrow("Only an administrator");
    // Invited but never signed in, so a mistyped address can still be fixed.
    await expect(change("user-invited")).resolves.toMatchObject({
      user: { email: "new@example.org" }
    });
  });

  it("lets an admin move another user's sign-in email and tells the old address", async () => {
    const admin = makeUser();
    const target = makeUser({ userId: "user-target", email: "old@example.org" });
    target.authSubject = "sub-1";
    const repository = createMemoryRepository({
      users: new Map([admin, target].map((user) => [user.userId, user]))
    });
    const changeEmail = vi.fn(async () => true);
    const send = vi.fn(async () => ({ ok: true }));
    const service = createAppService(
      repository,
      undefined,
      { changeEmail } as never,
      undefined,
      undefined,
      { isConfigured: () => true, send }
    );
    const context = makeContext({ actor: admin });
    context.grants = [{ ...context.grants[0]!, kind: "org", role: "admin" }];

    await expect(
      service.patchUser(context, target.userId, { email: "New@Example.org" })
    ).resolves.toMatchObject({ signInUpdated: true, previousAddressNotified: true });
    expect(changeEmail).toHaveBeenCalledWith(target, "new@example.org");
    expect((await repository.findUserById(target.userId))?.sessionsRevokedAt).toBeDefined();
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ toAddress: "old@example.org" }));
    await expect(
      service.patchUser(context, admin.userId, { email: "me@example.org" })
    ).rejects.toThrow("from your Profile");
  });

  it("revokes a user's sessions when they are deactivated", async () => {
    const organizer = makeUser();
    const target = makeUser({ userId: "user-target", email: "target@example.org" });
    const repository = createMemoryRepository({
      users: new Map([organizer, target].map((user) => [user.userId, user]))
    });
    const close = vi.fn(async () => {});
    const service = createAppService(
      repository,
      undefined,
      createIdentityStub(),
      undefined,
      undefined,
      undefined,
      close
    );

    await service.deactivateUser(
      makeContext({ actor: organizer, grants: [makeGrant({ role: "admin" })] }),
      target.userId
    );

    expect((await repository.findUserById(target.userId))?.sessionsRevokedAt).toBeDefined();
    expect(close).toHaveBeenCalledWith(target.userId);
  });

  it("saves redirects for the public site", async () => {
    const organizer = makeUser();
    const repository = createMemoryRepository({
      users: new Map([[organizer.userId, organizer]])
    });
    const service = createAppService(repository);
    const context = makeContext({ actor: organizer });

    const mappings = "/apply -> https://forms.example.org/present 301";
    await expect(service.putRedirects(context, { mappings })).resolves.toMatchObject({ count: 1 });
    await expect(service.putRedirects(context, { mappings: "nonsense" })).rejects.toMatchObject({
      statusCode: 400
    });
    await expect(service.getRedirects(context)).resolves.toMatchObject({ mappings });
  });

  it("toggles program publishing through patchEvent", async () => {
    const organizer = makeUser();
    const event = makeEvent();
    const repository = createMemoryRepository({
      users: new Map([[organizer.userId, organizer]]),
      events: new Map([[event.eventId, event]])
    });
    const service = createAppService(repository);
    const context = makeContext({ actor: organizer });

    const published = await service.patchEvent(context, event.eventId, {
      programPublished: true,
      publicDescription: "Come see nine speakers",
      posterImageUrl: "https://uploads.example.org/poster.png"
    });
    expect(published.event.programPublishedAt).toBeTruthy();
    expect(published.event.publicDescription).toBe("<p>Come see nine speakers</p>");

    const unpublished = await service.patchEvent(context, event.eventId, {
      programPublished: false
    });
    expect(unpublished.event.programPublishedAt).toBeUndefined();
  });

  it("redacts operational presenter fields for non-organizer participants", async () => {
    const organizer = makeUser();
    const event = makeEvent();
    const peer = makePresenter({
      userId: "user-peer",
      pipelineStatus: "confirmed",
      programDisplayName: "Peer Presenter",
      bio: "<p>Hi</p>",
      headshotUrl: "https://uploads.example.org/public/headshot.jpg",
      orderIndex: "001",
      rsvpBySession: { "session-1": "yes" },
      dietaryRestrictions: "Vegan",
      internalNotes: "internal",
      emceeNotes: "say it right",
      templateNotifiedAt: "2026-01-02T00:00:00.000Z"
    });
    const viewerUser = makeUser({ userId: "user-viewer", email: "viewer@example.org" });
    const repository = createMemoryRepository({
      users: new Map([
        [organizer.userId, organizer],
        [viewerUser.userId, viewerUser]
      ]),
      events: new Map([[event.eventId, event]]),
      presenters: new Map([[event.eventId, [peer]]])
    });
    const service = createAppService(repository);

    const presenterView = await service.listPresenters(
      makeContext({
        actor: viewerUser,
        grants: [
          makeGrant({
            userId: viewerUser.userId,
            kind: "event",
            role: "presenter",
            eventId: event.eventId,
            grantId: `event:${event.eventId}:presenter`
          })
        ]
      }),
      event.eventId
    );

    const record = presenterView.presenters[0]!;
    expect(record.programDisplayName).toBe("Peer Presenter");
    expect(record.bio).toBe("<p>Hi</p>");
    expect(record.rsvpBySession).toBeUndefined();
    expect(record.dietaryRestrictions).toBeUndefined();
    expect(record.internalNotes).toBeUndefined();
    expect(record.emceeNotes).toBeUndefined();
    expect(record.templateNotifiedAt).toBeUndefined();
    expect(record.invitedAt).toBeUndefined();

    const emceeView = await service.listPresenters(
      makeContext({
        actor: viewerUser,
        grants: [
          makeGrant({
            userId: viewerUser.userId,
            kind: "event",
            role: "emcee",
            eventId: event.eventId,
            grantId: `event:${event.eventId}:emcee`
          })
        ]
      }),
      event.eventId
    );
    expect(emceeView.presenters[0]?.emceeNotes).toBe("say it right");
    expect(emceeView.presenters[0]?.templateNotifiedAt).toBeUndefined();

    const organizerView = await service.listPresenters(
      makeContext({ actor: organizer }),
      event.eventId
    );
    expect(organizerView.presenters[0]?.templateNotifiedAt).toBeTruthy();
  });

  it("completes the headshot task when a presenter uploads one for the event", async () => {
    const user = makeUser();
    const event = makeEvent();
    const presenter: PresenterOnEvent = {
      eventId: event.eventId,
      userId: user.userId,
      pipelineStatus: "confirmed",
      createdAt: "2026-01-01T00:00:00.000Z",
      createdBy: user.userId,
      updatedAt: "2026-01-01T00:00:00.000Z"
    };
    const repository = createMemoryRepository({
      users: new Map([[user.userId, user]]),
      events: new Map([[event.eventId, event]]),
      presenters: new Map([[event.eventId, [presenter]]])
    });
    await repository.saveTask({
      taskId: "headshot",
      eventId: event.eventId,
      title: "Submit a headshot",
      templateId: "presenter-submit-photo",
      actionType: "submit_headshot",
      assigneeIds: [user.userId],
      eligibleRoles: ["presenter"],
      subjectUserId: user.userId,
      status: "open",
      dueDate: "2030-01-01T00:00:00.000Z",
      createdAt: "2026-01-01T00:00:00.000Z",
      createdBy: user.userId,
      updatedAt: "2026-01-01T00:00:00.000Z"
    } as TaskRecord);

    await createAppService(repository).patchPresenterMeEvent(
      makeContext({
        actor: user,
        grants: [makeGrant({ kind: "event", role: "presenter", eventId: event.eventId })]
      }),
      event.eventId,
      { headshotUrl: "https://uploads.example.org/public/headshot.jpg" }
    );

    const [task] = await repository.listTasksForEvent(event.eventId);
    expect(task?.status).toBe("completed");
  });

  it("asks for video details after the night, once for each talk", async () => {
    const ann = makeUser({ userId: "ann", email: "ann@example.org" });
    const bo = makeUser({ userId: "bo", email: "bo@example.org" });
    const event = makeEvent({ date: "2026-07-01" });
    const onRoster = (userId: string): PresenterOnEvent => ({
      eventId: event.eventId,
      userId,
      presentationId: "talk",
      pipelineStatus: "confirmed",
      createdAt: "2026-01-01T00:00:00.000Z",
      createdBy: "user-1",
      updatedAt: "2026-01-01T00:00:00.000Z"
    });
    const repository = createMemoryRepository({
      users: new Map([ann, bo].map((user) => [user.userId, user])),
      events: new Map([[event.eventId, event]]),
      presenters: new Map([[event.eventId, ["ann", "bo"].map(onRoster)]])
    });
    const statuses = async () =>
      (await repository.listTasksForEvent(event.eventId)).map((task) => task.status);

    await requestVideoDetails(repository, "2026-07-01T20:00:00.000Z");
    expect(await statuses()).toEqual([]);
    await requestVideoDetails(repository, "2026-07-03T00:00:00.000Z");
    expect(await statuses()).toEqual(["open", "open"]);

    await createAppService(repository).patchPresentation(
      makeContext({
        actor: bo,
        grants: [makeGrant({ userId: "bo", kind: "event", role: "presenter" })]
      }),
      event.eventId,
      "talk",
      { title: "City gardens", description: "What grows between the pavements." }
    );
    expect(await statuses()).toEqual(["completed", "completed"]);
  });

  it("counts the open tasks that are the person's to do", async () => {
    const user = makeUser();
    const event = makeEvent();
    const repository = createMemoryRepository({
      users: new Map([[user.userId, user]]),
      events: new Map([[event.eventId, event]])
    });
    const task = (taskId: string, change: Partial<TaskRecord>) =>
      repository.saveTask({
        taskId,
        eventId: event.eventId,
        title: taskId,
        assigneeIds: [user.userId],
        status: "open",
        createdAt: "2026-01-01T00:00:00.000Z",
        createdBy: user.userId,
        updatedAt: "2026-01-01T00:00:00.000Z",
        ...change
      } as TaskRecord);
    await task("mine", {});
    await task("about-me", { assigneeIds: [], subjectUserId: user.userId });
    await task("general", { eventId: "general" });
    await task("done", { status: "completed" });
    await task("expired", { expiresAt: "2020-01-01T00:00:00.000Z" });
    await task("theirs", { assigneeIds: ["someone-else"] });

    await expect(
      createAppService(repository).countMyOpenTasks(makeContext({ actor: user }))
    ).resolves.toEqual({ ok: true, count: 3 });
  });

  it("shares one presentation between the presenters put on it", async () => {
    const organizer = makeUser();
    const ann = makeUser({ userId: "ann", email: "ann@example.org", displayName: "Ann" });
    const bo = makeUser({ userId: "bo", email: "bo@example.org", displayName: "Bo" });
    const cy = makeUser({ userId: "cy", email: "cy@example.org", displayName: "Cy" });
    const event = makeEvent();
    const onRoster = (userId: string): PresenterOnEvent => ({
      eventId: event.eventId,
      userId,
      pipelineStatus: "confirmed",
      createdAt: "2026-01-01T00:00:00.000Z",
      createdBy: organizer.userId,
      updatedAt: "2026-01-01T00:00:00.000Z"
    });
    const service = createAppService(
      createMemoryRepository({
        users: new Map([organizer, ann, bo, cy].map((user) => [user.userId, user])),
        events: new Map([[event.eventId, event]]),
        presenters: new Map([[event.eventId, ["ann", "bo", "cy"].map(onRoster)]])
      })
    );
    const as = (user: User) =>
      makeContext({
        actor: user,
        grants: [
          makeGrant({
            userId: user.userId,
            kind: "event",
            role: "presenter",
            eventId: event.eventId
          })
        ]
      });
    const admin = makeContext({ actor: organizer });
    const deck = (userId: string) =>
      `s3-private://private/presenter-assets/${event.eventId}/${userId}/presentation/1-deck.pdf`;

    // Added while still on their own, and brought along.
    await service.addPresentationMaterial(as(bo), event.eventId, "presentation_bo", {
      kind: "link",
      value: "https://example.org/bo"
    });
    await service.patchPresenter(admin, event.eventId, "bo", { presentsWithUserId: "ann" });
    const shared = "presentation_ann";
    await service.addPresentationMaterial(as(ann), event.eventId, shared, {
      kind: "file",
      value: deck("ann"),
      name: "deck.pdf"
    });

    const seen = (await service.getPresentation(as(bo), event.eventId, shared)).presentation;
    expect(seen.presenters.map((presenter) => presenter.userId).sort()).toEqual(["ann", "bo"]);
    expect(seen.materials.map((material) => material.name).sort()).toEqual([
      "deck.pdf",
      "https://example.org/bo"
    ]);
    const file = seen.materials.find((material) => material.kind === "file")!;
    expect(file.url).toBeUndefined();
    await expect(
      service.getPresentationFile(as(bo), event.eventId, shared, file.materialId)
    ).resolves.toMatchObject({ value: deck("ann") });
    await expect(
      service.getPresentationFile(admin, event.eventId, shared, file.materialId)
    ).resolves.toBeTruthy();

    // Nobody else gets at it, nor claims its file as their own.
    await expect(service.getPresentation(as(cy), event.eventId, shared)).rejects.toMatchObject({
      code: "GRANT_REQUIRED"
    });
    await expect(
      service.addPresentationMaterial(as(cy), event.eventId, "presentation_cy", {
        kind: "file",
        value: deck("ann")
      })
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    await expect(
      service.addPresentationMaterial(as(cy), event.eventId, "presentation_cy", {
        kind: "link",
        value: "javascript:alert(1)"
      })
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED" });

    // Separated, they start afresh and lose access to what was shared.
    const { presenter } = await service.patchPresenter(admin, event.eventId, "bo", {
      presentsWithUserId: ""
    });
    expect(presenter.presentationId).not.toBe(shared);
    await expect(service.getPresentation(as(bo), event.eventId, shared)).rejects.toMatchObject({
      code: "GRANT_REQUIRED"
    });
  });

  it("hides subject-scoped tasks from other eligible-role holders", async () => {
    const subjectUser = makeUser({ userId: "user-subject", email: "subject@example.org" });
    const otherPresenter = makeUser({ userId: "user-other", email: "other@example.org" });
    const event = makeEvent();
    const subjectTask = makeTask({
      taskId: "task-subject",
      eventId: event.eventId,
      eligibleRoles: ["presenter"],
      subjectUserId: subjectUser.userId,
      visibility: "subject_and_organizers"
    });
    const sharedTask = makeTask({
      taskId: "task-shared",
      eventId: event.eventId,
      eligibleRoles: ["presenter"],
      visibility: "eligible_and_organizers"
    });

    const repository = createMemoryRepository({
      users: new Map([
        [subjectUser.userId, subjectUser],
        [otherPresenter.userId, otherPresenter]
      ]),
      events: new Map([[event.eventId, event]]),
      tasks: new Map([[event.eventId, [subjectTask, sharedTask]]])
    });
    const service = createAppService(repository);

    const presenterGrant = (userId: string) =>
      makeGrant({
        userId,
        kind: "event" as const,
        role: "presenter" as const,
        eventId: event.eventId,
        grantId: `event:${event.eventId}:presenter`
      });

    const otherView = await service.listTasks(
      makeContext({ actor: otherPresenter, grants: [presenterGrant(otherPresenter.userId)] }),
      event.eventId,
      {}
    );
    expect(otherView.tasks.map((task) => task.taskId)).toEqual(["task-shared"]);

    const subjectView = await service.listTasks(
      makeContext({ actor: subjectUser, grants: [presenterGrant(subjectUser.userId)] }),
      event.eventId,
      {}
    );
    expect(subjectView.tasks.map((task) => task.taskId).sort()).toEqual([
      "task-shared",
      "task-subject"
    ]);
  });

  it("provisions a OneDrive template, stores the link, and notifies onboarded presenters", async () => {
    const organizer = makeUser();
    const event = makeEvent();
    const presenterUser = makeUser({ userId: "user-2", displayName: "Pat Smith" });
    const presenter = makePresenter({ userId: "user-2", pipelineStatus: "confirmed" });
    const repository = createMemoryRepository({
      users: new Map([
        [organizer.userId, organizer],
        [presenterUser.userId, presenterUser]
      ]),
      events: new Map([[event.eventId, event]]),
      presenters: new Map([[event.eventId, [presenter]]])
    });

    const notifications = {
      queueAssignmentNotifications: vi.fn(async () => {}),
      queueNewTaskNotifications: vi.fn(async () => {}),
      queueProposalsClosedNotifications: vi.fn(async () => {}),
      queuePresenterSubmissionNotifications: vi.fn(async () => {}),
      queuePresenterTemplateNotification: vi.fn(async () => ({ queuedNotificationCount: 1 })),
      queueRehearsalSummaryNotifications: vi.fn(async () => ({
        processedSessionCount: 0,
        queuedNotificationCount: 0
      })),
      previewRehearsalSummaries: vi.fn(async () => []),
      dispatchDueReminders: vi.fn(async () => ({
        processedTaskCount: 0,
        queuedNotificationCount: 0
      })),
      dispatchEventReminders: vi.fn(async () => ({ queuedNotificationCount: 0 })),
      dispatchUpcomingRehearsalSummaries: vi.fn(async () => ({
        processedSessionCount: 0,
        queuedNotificationCount: 0
      }))
    };

    const onedrive = {
      isConfigured: () => true,
      provisionPresenterTemplate: vi.fn(async () => ({
        fileName: "PechaKucha-v42-Pat.pptx",
        folderName: "PechaKucha-v42",
        itemId: "item-1",
        shareUrl: "https://1drv.ms/share/abc"
      }))
    };

    const service = createAppService(repository, notifications, undefined, undefined, onedrive);
    const result = await service.provisionPresenterTemplate(
      makeContext({ actor: organizer }),
      event.eventId,
      presenterUser.userId
    );

    expect(result.fileName).toBe("PechaKucha-v42-Pat.pptx");
    expect(result.presenter.templateNotifiedAt).toBeTruthy();
    expect(result.notificationQueued).toBe(true);
    expect(notifications.queuePresenterTemplateNotification).toHaveBeenCalled();

    const stored = await repository.findPresentation(
      event.eventId,
      `presentation_${presenterUser.userId}`
    );
    expect(stored?.template?.url).toBe("https://1drv.ms/share/abc");
  });

  it("defers the template notification until the presenter is confirmed", async () => {
    const organizer = makeUser();
    const event = makeEvent();
    const presenterUser = makeUser({ userId: "user-2", displayName: "Pat Smith" });
    const presenter = makePresenter({ userId: "user-2", pipelineStatus: "prospective" });
    const repository = createMemoryRepository({
      users: new Map([
        [organizer.userId, organizer],
        [presenterUser.userId, presenterUser]
      ]),
      events: new Map([[event.eventId, event]]),
      presenters: new Map([[event.eventId, [presenter]]])
    });

    const queueTemplate = vi.fn(async () => ({ queuedNotificationCount: 1 }));
    const notifications = {
      queueAssignmentNotifications: vi.fn(async () => {}),
      queueNewTaskNotifications: vi.fn(async () => {}),
      queueProposalsClosedNotifications: vi.fn(async () => {}),
      queuePresenterSubmissionNotifications: vi.fn(async () => {}),
      queuePresenterTemplateNotification: queueTemplate,
      queueRehearsalSummaryNotifications: vi.fn(async () => ({
        processedSessionCount: 0,
        queuedNotificationCount: 0
      })),
      previewRehearsalSummaries: vi.fn(async () => []),
      dispatchDueReminders: vi.fn(async () => ({
        processedTaskCount: 0,
        queuedNotificationCount: 0
      })),
      dispatchEventReminders: vi.fn(async () => ({ queuedNotificationCount: 0 })),
      dispatchUpcomingRehearsalSummaries: vi.fn(async () => ({
        processedSessionCount: 0,
        queuedNotificationCount: 0
      }))
    };

    const onedrive = {
      isConfigured: () => true,
      provisionPresenterTemplate: vi.fn(async () => ({
        fileName: "PechaKucha-v42-Pat.pptx",
        folderName: "PechaKucha-v42",
        itemId: "item-1",
        shareUrl: "https://1drv.ms/share/abc"
      }))
    };

    const service = createAppService(repository, notifications, undefined, undefined, onedrive);
    const context = makeContext({ actor: organizer });

    // Provisioning for a prospective presenter stores the link but must not notify.
    const provisioned = await service.provisionPresenterTemplate(
      context,
      event.eventId,
      presenterUser.userId
    );
    expect(provisioned.notificationQueued).toBe(false);
    expect(queueTemplate).not.toHaveBeenCalled();

    // Confirmation fast-follows with the template notification.
    const invited = await service.patchPresenter(context, event.eventId, presenterUser.userId, {
      pipelineStatus: "confirmed",
      sendInvitation: true
    });
    expect(queueTemplate).toHaveBeenCalledTimes(1);
    expect(invited.presenter.templateNotifiedAt).toBeTruthy();

    // A second invite (resend) does not re-notify.
    await service.invitePresenter(context, event.eventId, presenterUser.userId);
    expect(queueTemplate).toHaveBeenCalledTimes(1);
  });

  it("rejects template provisioning when OneDrive is not configured", async () => {
    const organizer = makeUser();
    const event = makeEvent();
    const presenter = makePresenter({ userId: "user-2" });
    const repository = createMemoryRepository({
      users: new Map([
        [organizer.userId, organizer],
        ["user-2", makeUser({ userId: "user-2" })]
      ]),
      events: new Map([[event.eventId, event]]),
      presenters: new Map([[event.eventId, [presenter]]])
    });
    const service = createAppService(repository, undefined, undefined, undefined, {
      isConfigured: () => false,
      provisionPresenterTemplate: vi.fn()
    });

    await expect(
      service.provisionPresenterTemplate(makeContext({ actor: organizer }), event.eventId, "user-2")
    ).rejects.toMatchObject({ code: "ONEDRIVE_NOT_CONFIGURED" });
  });

  it("unsubscribes only what was unchecked, and completes the task asking", async () => {
    const actor = makeUser({ userId: "user-2", email: "speaker@example.org" });
    const event = makeEvent({ date: "2020-01-01T12:00:00.000Z" });
    const task = makeTask({
      eventId: event.eventId,
      templateId: "presenter-mailing-lists",
      subjectUserId: actor.userId,
      assigneeIds: [actor.userId]
    });
    const repository = createMemoryRepository({
      users: new Map([[actor.userId, actor]]),
      events: new Map([[event.eventId, event]]),
      presenters: new Map([
        [event.eventId, [makePresenter({ userId: actor.userId, pipelineStatus: "confirmed" })]]
      ]),
      tasks: new Map([[event.eventId, [task]]])
    });
    const mailchimp = {
      isConfigured: () => true,
      syncPreferences: vi.fn(async () => ({ syncedAt: "2026-07-11T00:00:00.000Z" }))
    };
    const service = createAppService(repository, undefined, undefined, mailchimp);
    const save = async (general: boolean, presenterAlumni: boolean) => {
      const user = (await repository.findUserById(actor.userId))!;
      return service.patchMe(makeContext({ actor: user }), {
        mailingListPreferences: { general, presenterAlumni }
      });
    };

    await save(false, true);
    expect(mailchimp.syncPreferences).toHaveBeenLastCalledWith({
      email: actor.email,
      general: undefined,
      presenterAlumni: true
    });
    expect(await repository.findTaskById(task.taskId)).toMatchObject({ status: "completed" });

    await save(false, false);
    expect(mailchimp.syncPreferences).toHaveBeenLastCalledWith({
      email: actor.email,
      general: undefined,
      presenterAlumni: false
    });
  });

  it("takes those never confirmed off a night that is over, and lets no more on", async () => {
    const event = makeEvent({ date: "2026-07-01T12:00:00.000Z" });
    const ahead = makeEvent({ eventId: "event-2", date: "2099-07-01T12:00:00.000Z" });
    const on = (eventId: string, userId: string, pipelineStatus: string) =>
      ({
        eventId,
        userId,
        pipelineStatus,
        createdAt: "x",
        createdBy: "x",
        updatedAt: "x"
      }) as never;
    const repository = createMemoryRepository({
      users: new Map(["a", "b", "c"].map((id) => [id, makeUser({ userId: id })])),
      events: new Map([
        [event.eventId, event],
        [ahead.eventId, ahead]
      ]),
      presenters: new Map([
        [
          "event-1",
          [
            on("event-1", "a", "prospective"),
            on("event-1", "b", "invited"),
            on("event-1", "c", "confirmed")
          ]
        ],
        ["event-2", [on("event-2", "a", "invited")]]
      ])
    });

    await clearPotentialPresenters(repository);

    expect(await repository.findPresenterOnEvent("event-1", "a")).toBeUndefined();
    expect(await repository.findPresenterOnEvent("event-1", "b")).toMatchObject({
      pipelineStatus: "declined"
    });
    expect(await repository.findPresenterOnEvent("event-1", "c")).toMatchObject({
      pipelineStatus: "confirmed"
    });
    expect(await repository.findPresenterOnEvent("event-2", "a")).toMatchObject({
      pipelineStatus: "invited"
    });
    await expect(
      createAppService(repository).patchPresenter(makeContext(), "event-1", "c", {
        pipelineStatus: "invited"
      })
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
  });

  it("asks a past event's presenters about mailing lists once", async () => {
    const actor = makeUser({ userId: "user-2" });
    const event = makeEvent({ date: "2026-07-01T12:00:00.000Z" });
    const repository = createMemoryRepository({
      users: new Map([[actor.userId, actor]]),
      events: new Map([[event.eventId, event]]),
      presenters: new Map([
        [event.eventId, [makePresenter({ userId: actor.userId, pipelineStatus: "confirmed" })]]
      ])
    });

    await requestMailingListChoices(repository, "2026-07-01T18:00:00.000Z");
    expect(await repository.listTasksForEvent(event.eventId)).toHaveLength(0);

    await requestMailingListChoices(repository, "2026-07-03T18:00:00.000Z");
    await requestMailingListChoices(repository, "2026-07-04T18:00:00.000Z");
    expect(await repository.listTasksForEvent(event.eventId)).toMatchObject([
      { templateId: "presenter-mailing-lists", subjectUserId: actor.userId, status: "open" }
    ]);
  });
});

describe("events feature", () => {
  const event = () => new Map([["event-1", makeEvent()]]);

  it("won't tick off a task that needs an action, and clears a reopened one", async () => {
    const service = createAppService(createMemoryRepository());
    const context = makeContext();
    const { task } = await service.createTask(context, "general", { title: "Renew domain" });
    await service.completeTask(context, task.taskId, {});

    const reopened = await service.patchTask(context, task.taskId, { status: "open" });
    expect(reopened.task.completedAt).toBeUndefined();
    expect(reopened.task.completedBy).toBeUndefined();

    const bio = makeTask({
      eventId: "event-1",
      templateId: "presenter-submit-bio",
      assigneeIds: [context.actor.userId]
    });
    const blocked = createAppService(
      createMemoryRepository({ events: event(), tasks: new Map([["event-1", [bio]]]) })
    );
    await expect(blocked.completeTask(context, bio.taskId, {})).rejects.toThrow("doing what");
    await expect(blocked.patchTask(context, bio.taskId, { status: "completed" })).rejects.toThrow(
      "doing what"
    );
  });

  it("keeps a long imported bio through other edits, but limits a new one", async () => {
    const bio = "x".repeat(1200);
    const service = createAppService(
      createMemoryRepository({
        users: new Map([
          ["user-1", makeUser()],
          ["user-long", makeUser({ userId: "user-long", status: "contact", bio })]
        ])
      })
    );

    const saved = await service.patchUser(makeContext(), "user-long", { pronouns: "she/her", bio });
    expect(saved.user.bio).toBe(bio);
    await expect(
      service.patchUser(makeContext(), "user-long", { bio: `${bio}y` })
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
  });

  it("lets an organizer take back a ticket link and public description", async () => {
    const service = createAppService(
      createMemoryRepository({
        events: new Map([
          ["event-1", makeEvent({ ticketUrl: "https://example.org/t", publicDescription: "Soon" })]
        ])
      })
    );

    const kept = await service.patchEvent(makeContext(), "event-1", { name: "Renamed" });
    expect(kept.event.ticketUrl).toBe("https://example.org/t");

    const cleared = await service.patchEvent(makeContext(), "event-1", {
      ticketUrl: "",
      publicDescription: ""
    });
    expect(cleared.event.ticketUrl).toBeUndefined();
    expect(cleared.event.publicDescription).toBeUndefined();
  });

  it("files general tasks under no event and lets them be completed", async () => {
    const service = createAppService(createMemoryRepository());
    const { task } = await service.createTask(makeContext(), "general", { title: "Renew domain" });

    const listed = await service.listTasks(makeContext(), "general", {});
    expect(listed.tasks.map((entry) => entry.taskId)).toEqual([task.taskId]);

    const done = await service.completeTask(makeContext(), task.taskId, {});
    expect(done.task.status).toBe("completed");
  });

  it("shows a general task only to organizers and its assignee", async () => {
    const service = createAppService(createMemoryRepository());
    await service.createTask(makeContext(), "general", { title: "Renew domain" });
    await service.createTask(makeContext(), "general", {
      title: "Bring chairs",
      assigneeIds: ["user-9"]
    });
    const outsider = makeContext({ actor: makeUser({ userId: "user-9" }), grants: [] });

    const { tasks } = await service.listTasks(outsider, "general", {});

    expect(tasks.map((task) => task.title)).toEqual(["Bring chairs"]);
  });

  it("derives the website poster from the poster list and clears it", async () => {
    const service = createAppService(createMemoryRepository({ events: event() }));
    const poster = {
      url: "https://example.org/a.png",
      slot: "landscape"
    };

    const saved = await service.patchEvent(makeContext(), "event-1", { posters: [poster] });
    expect(saved.event.posterImageUrl).toBe(poster.url);
    expect(saved.event.posterAssetIds).toEqual([saved.event.posters![0]!.posterId]);

    const cleared = await service.patchEvent(makeContext(), "event-1", { posters: [] });
    expect(cleared.event.posterImageUrl).toBeUndefined();
    expect(cleared.event.posterAssetIds).toEqual([]);
  });

  it("deletes every size of a poster that is removed", async () => {
    const event = makeEvent();
    const origin = "https://bucket.s3.us-east-2.amazonaws.com/";
    const folder = `${origin}public/presenter-assets/${event.eventId}/user-1/poster/`;
    const erased: string[] = [];
    const store = createProfilePhotoStore("bucket", "us-east-2");
    const service = createAppService(
      createMemoryRepository({ events: new Map([[event.eventId, event]]) }),
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      { ...store, erase: async (key) => void erased.push(key.split("/").pop()!) }
    );
    const poster = {
      url: `${folder}1-a.png`,
      thumbnailUrl: `${folder}2-a-thumbnail.jpg`,
      webUrl: `${folder}3-a-web.jpg`,
      slot: "landscape"
    };
    const elsewhere = { url: `${origin}public/presenter-assets/other/user-1/poster/4-b.png` };

    const saved = await service.patchEvent(makeContext(), event.eventId, {
      posters: [poster, elsewhere]
    });
    expect(saved.event.posterImageUrl).toBe(poster.webUrl);
    expect(erased).toEqual([]);

    // Only files under this event's posters are ever deleted.
    await service.patchEvent(makeContext(), event.eventId, { posters: [] });
    expect(erased).toEqual(["1-a.png", "2-a-thumbnail.jpg", "3-a-web.jpg"]);
  });

  it("rejects a second venue with the same name", async () => {
    const service = createAppService(createMemoryRepository());
    await service.createVenue(makeContext(), { name: "The Mule" });

    await expect(service.createVenue(makeContext(), { name: "the mule" })).rejects.toMatchObject({
      code: "VENUE_EXISTS"
    });
  });

  const people = () =>
    createMemoryRepository({
      events: new Map([
        ["event-1", makeEvent()],
        [
          "event-2",
          makeEvent({ eventId: "event-2", slug: "v43", date: "2099-09-01T12:00:00.000Z" })
        ]
      ]),
      users: new Map([
        ["user-1", makeUser()],
        ["user-2", makeUser({ userId: "user-2", displayName: "Pat", status: "contact" })]
      ]),
      presenters: new Map([["event-1", [makePresenter()]]])
    });

  it("lists everyone as a contact and fills in a missing phone", async () => {
    const repository = people();
    const service = createAppService(repository);

    const { contacts } = await service.listContacts(makeContext());
    expect(contacts).toMatchObject([
      { userId: "user-1", history: [] },
      { userId: "user-2", status: "contact", history: [{ eventId: "event-1" }] }
    ]);

    await service.createPresenter(makeContext(), "event-2", {
      userId: "user-2",
      phone: "(828) 555-0123"
    });

    expect(await repository.findUserById("user-2")).toMatchObject({
      phone: "+18285550123",
      status: "contact"
    });
  });

  it("keeps a new prospect as a contact until they are confirmed", async () => {
    const repository = people();
    const service = createAppService(repository);

    const added = await service.createPresenter(makeContext(), "event-2", {
      email: "new@example.org"
    });
    expect(added.user.status).toBe("contact");
    expect(await repository.listGrantsForUser(added.user.userId)).toEqual([]);

    await service.patchPresenter(makeContext(), "event-2", added.user.userId, {
      pipelineStatus: "confirmed",
      sendInvitation: true
    });

    expect((await repository.findUserById(added.user.userId))?.status).toBe("active");
    expect(await repository.listGrantsForUser(added.user.userId)).toHaveLength(1);
  });

  it("keeps a venue's website, only as a web address", async () => {
    const service = createAppService(createMemoryRepository({}));

    await expect(
      service.createVenue(makeContext(), { name: "Eulogy", websiteUrl: "javascript:alert(1)" })
    ).rejects.toThrow("http");
    const { venue } = await service.createVenue(makeContext(), {
      name: "Eulogy",
      websiteUrl: "https://eulogy.example.org"
    });
    const kept = await service.patchVenue(makeContext(), venue.venueId, { address: "10 Buxton" });
    expect(kept.venue.websiteUrl).toBe("https://eulogy.example.org");
    const cleared = await service.patchVenue(makeContext(), venue.venueId, { websiteUrl: "" });
    expect(cleared.venue.websiteUrl).toBeUndefined();
  });

  it("renames a venue on every event that uses it", async () => {
    const repository = createMemoryRepository({
      events: new Map([["event-1", makeEvent({ venueName: "The Mule" })]])
    });
    const service = createAppService(repository);
    const { venue } = await service.createVenue(makeContext(), { name: "The Mule" });

    await service.patchVenue(makeContext(), venue.venueId, { name: "Devil's Foot" });

    expect((await repository.findEventById("event-1"))?.venueName).toBe("Devil's Foot");
  });

  it("asks for a missing email and sends the invitation once it is added", async () => {
    const repository = people();
    const identity = createIdentityStub();
    const service = createAppService(repository, undefined, identity);

    const added = await service.createPresenter(makeContext(), "event-2", {
      displayName: "No Address",
      pipelineStatus: "confirmed"
    });
    const { userId } = added.user;
    const inviteTask = async () =>
      (await repository.listTasksForEvent("event-2")).find(
        (task) => task.actionType === "invite_presenter"
      );
    expect(await inviteTask()).toMatchObject({ status: "open" });
    expect((await repository.findUserById(userId))?.status).toBe("contact");
    expect(identity.inviteUser).not.toHaveBeenCalled();

    await service.patchUser(makeContext(), userId, {
      email: "found@example.org",
      sendInvitation: true
    });

    expect((await repository.findUserById(userId))?.status).toBe("active");
    expect(await inviteTask()).toMatchObject({ status: "completed" });
    expect(identity.inviteUser).toHaveBeenCalledTimes(1);
  });

  describe("the task to invite a confirmed presenter", () => {
    const setUp = () => {
      const repository = people();
      const identity = createIdentityStub();
      vi.mocked(identity.getAccount).mockResolvedValue({ accountExists: false, groups: [] });
      const service = createAppService(repository, undefined, identity);
      const add = async (eventId: string, body: object = {}) =>
        service.createPresenter(makeContext(), eventId, {
          email: "ask@example.org",
          displayName: "Ask Me",
          pipelineStatus: "confirmed",
          ...body
        });
      const tasks = async (eventId: string) =>
        (await repository.listTasksForEvent(eventId)).filter(
          (task) => task.templateId === "presenter-invite"
        );
      return { repository, identity, service, add, tasks };
    };

    it("is one claimable task, worded for what is missing", async () => {
      const { service, add, tasks } = setUp();
      const { user } = await add("event-2", { email: undefined });

      expect(await tasks("event-2")).toMatchObject([
        {
          title: "Invite Ask Me to PK GO",
          assignmentMode: "claimable",
          status: "open",
          description: expect.stringContaining("no email address")
        }
      ]);

      await service.patchUser(makeContext(), user.userId, { email: "ask@example.org" });
      expect(await tasks("event-2")).toMatchObject([
        { status: "open", description: expect.stringContaining("haven't been invited") }
      ]);
    });

    it("closes when they stop being confirmed, and comes back with them", async () => {
      const { service, add, tasks } = setUp();
      const { user } = await add("event-2");
      const status = (pipelineStatus: string) =>
        service.patchPresenter(makeContext(), "event-2", user.userId, { pipelineStatus });

      await status("invited");
      expect(await tasks("event-2")).toMatchObject([{ status: "dismissed" }]);
      await status("confirmed");
      expect(await tasks("event-2")).toMatchObject([{ status: "open" }]);
      await service.deletePresenter(makeContext(), "event-2", user.userId);
      expect(await tasks("event-2")).toMatchObject([{ status: "dismissed" }]);
    });

    it("stays with the soonest night, and follows it being cancelled", async () => {
      const { repository, service, add, tasks } = setUp();
      const later = await repository.findEventById("event-2");
      await repository.saveEvent({
        ...later!,
        eventId: "event-3",
        date: "2099-12-01T00:00:00.000Z"
      });
      await add("event-3");
      await add("event-2");
      const open = async () =>
        [...(await tasks("event-2")), ...(await tasks("event-3"))].filter(
          (task) => task.status === "open"
        );

      expect(await open()).toMatchObject([{ eventId: "event-2" }]);
      await service.cancelEvent(makeContext(), "event-2");
      expect(await open()).toMatchObject([{ eventId: "event-3" }]);
    });

    it("is made and closed by the scheduled run, which sends nothing", async () => {
      const { repository, identity, add, tasks } = setUp();
      const { user } = await add("event-2");
      const [task] = await tasks("event-2");
      await repository.deleteTask(task!.taskId, "event-2");

      await refreshInvitationTasks(repository);
      expect(await tasks("event-2")).toMatchObject([{ status: "open" }]);

      const saved = await repository.findUserById(user.userId);
      await repository.saveUser({ ...saved!, authSubject: "signed-up" });
      await refreshInvitationTasks(repository);
      expect(await tasks("event-2")).toMatchObject([{ status: "completed" }]);
      expect(identity.inviteUser).not.toHaveBeenCalled();
    });

    it("stays dismissed when an organizer dismissed it", async () => {
      const { repository, service, add, tasks } = setUp();
      await add("event-2");
      const [task] = await tasks("event-2");
      await service.dismissTask(makeContext(), task!.taskId, {});

      await refreshInvitationTasks(repository);
      expect(await tasks("event-2")).toMatchObject([{ status: "dismissed" }]);
    });
  });

  describe("confirming or adding an address without sending", () => {
    const noAccounts = () => {
      const identity = createIdentityStub();
      vi.mocked(identity.getAccount).mockResolvedValue({ accountExists: false, groups: [] });
      return identity;
    };

    it("sends nothing and changes no account until the invitation is asked for", async () => {
      const repository = people();
      const identity = noAccounts();
      const service = createAppService(repository, undefined, identity);
      const added = await service.createPresenter(makeContext(), "event-2", {
        email: "later@example.org",
        pipelineStatus: "confirmed"
      });
      const { userId } = added.user;

      await service.patchPresenter(makeContext(), "event-2", userId, { emceeNotes: "Tall" });

      expect((await repository.findUserById(userId))?.status).toBe("contact");
      expect(await repository.listGrantsForUser(userId)).toEqual([]);
      // Only the task to invite them.
      expect(await repository.listTasksForEvent("event-2")).toMatchObject([
        { templateId: "presenter-invite" }
      ]);
      expect(identity.inviteUser).not.toHaveBeenCalled();

      await service.invitePresenter(makeContext(), "event-2", userId);

      const invited = await repository.findUserById(userId);
      expect(invited).toMatchObject({ status: "active", invitedAt: expect.any(String) });
      expect(await repository.listGrantsForUser(userId)).toHaveLength(1);
      expect(
        (await repository.listTasksForEvent("event-2")).map((task) => task.templateId)
      ).toContain("presenter-submit-bio");
      expect(identity.inviteUser).toHaveBeenCalledTimes(1);
    });

    it("keeps the task open, and Invite to PK GO gives the presenter's role", async () => {
      const repository = people();
      const identity = noAccounts();
      const service = createAppService(repository, undefined, identity);
      const added = await service.createPresenter(makeContext(), "event-2", {
        displayName: "No Address",
        pipelineStatus: "confirmed"
      });
      const { userId } = added.user;

      await service.patchUser(makeContext(), userId, { email: "saved@example.org" });

      expect(await repository.listTasksForEvent("event-2")).toMatchObject([
        { actionType: "invite_presenter", status: "open" }
      ]);
      expect((await repository.findUserById(userId))?.status).toBe("contact");
      expect(identity.inviteUser).not.toHaveBeenCalled();

      await service.inviteUser(makeContext(), userId);

      expect(await repository.listGrantsForUser(userId)).toMatchObject([{ role: "presenter" }]);
      expect(identity.inviteUser).toHaveBeenCalledTimes(1);
      expect(await repository.listTasksForEvent("event-2")).toContainEqual(
        expect.objectContaining({ actionType: "invite_presenter", status: "completed" })
      );
    });

    it("still gives the role to someone who already has an account", async () => {
      const repository = people();
      const identity = createIdentityStub();
      const service = createAppService(repository, undefined, identity);
      const added = await service.createPresenter(makeContext(), "event-2", {
        email: "has@example.org",
        pipelineStatus: "confirmed"
      });

      expect(await repository.listGrantsForUser(added.user.userId)).toHaveLength(1);
      expect(identity.inviteUser).not.toHaveBeenCalled();
      expect(identity.syncUser).toHaveBeenCalled();
    });
  });

  it("does not invite someone to a night that is over when their email is added", async () => {
    const identity = createIdentityStub();
    const repository = createMemoryRepository({
      users: new Map([
        ["user-past", makeUser({ userId: "user-past", status: "contact", email: "" })]
      ]),
      events: new Map([["event-1", makeEvent({ date: "2020-02-21T12:00:00.000Z" })]]),
      presenters: new Map([["event-1", [makePresenter({ userId: "user-past" })]]])
    });
    const service = createAppService(repository, undefined, identity);

    await service.patchUser(makeContext(), "user-past", { email: "found@example.org" });

    expect((await repository.findUserById("user-past"))?.status).toBe("contact");
    expect(await repository.listTasksForEvent("event-1")).toEqual([]);
    expect(identity.inviteUser).not.toHaveBeenCalled();
  });

  it("creates no account for a prospective or invited presenter", async () => {
    const identity = createIdentityStub();
    const service = createAppService(people(), undefined, identity);

    for (const pipelineStatus of ["prospective", "invited"]) {
      const added = await service.createPresenter(makeContext(), "event-2", {
        email: `${pipelineStatus}@example.org`,
        pipelineStatus
      });
      expect(added.user.status).toBe("contact");
    }

    expect(identity.inviteUser).not.toHaveBeenCalled();
  });

  it("moves the due dates that follow the event date when it changes", async () => {
    const repository = createMemoryRepository();
    const service = createAppService(repository);
    const { event, createdTasks } = await service.createEvent(makeContext(), {
      slug: "v43",
      date: "2030-06-15T12:00:00.000Z"
    });
    await service.patchTask(makeContext(), createdTasks[0]!.taskId, {
      dueDate: "2030-01-01T12:00:00.000Z"
    });

    await service.patchEvent(makeContext(), event.eventId, { date: "2030-07-15T12:00:00.000Z" });

    const tasks = await repository.listTasksForEvent(event.eventId);
    const due = (templateId: string) => tasks.find((t) => t.templateId === templateId)?.dueDate;
    expect(due(createdTasks[0]!.templateId!)).toBe("2030-01-01T12:00:00.000Z");
    expect(due("event-confirm-emcee")).toBe("2030-06-24T12:00:00.000Z");
  });
});

describe("reassigning and handing over tasks", () => {
  const admin = makeUser();
  const olive = makeUser({ userId: "olive", email: "olive@example.org" });
  const pat = makeUser({ userId: "pat", email: "pat@example.org" });
  const asAdmin = makeContext({ actor: admin, grants: [makeGrant({ role: "admin" })] });
  const asPat = makeContext({
    actor: pat,
    grants: [makeGrant({ userId: "pat", kind: "event", role: "presenter", eventId: "event-1" })]
  });

  const stamp = { triggerId: "t1", firedAt: "2026-01-01T00:00:00.000Z" };
  const task = (taskId: string, overrides: Partial<TaskRecord> = {}) =>
    makeTask({ taskId, assigneeIds: ["pat"], ...overrides });

  function setup(...tasks: TaskRecord[]) {
    const repository = createMemoryRepository({
      users: new Map([admin, olive, pat].map((user) => [user.userId, { ...user }])),
      grants: new Map([
        ["user-1", [makeGrant({ role: "admin" })]],
        ["olive", [makeGrant({ userId: "olive" })]]
      ]),
      events: new Map([["event-1", makeEvent()]]),
      presenters: new Map([
        ["event-1", [makePresenter({ userId: "pat", pipelineStatus: "confirmed" })]]
      ]),
      tasks: new Map([["event-1", tasks]])
    });
    const service = createAppService(repository);
    const find = async (taskId: string) => (await repository.findTaskById(taskId))!;
    return { repository, service, find };
  }

  const own = () => [
    task("bio", { subjectUserId: "pat", eligibleRoles: ["presenter"] }),
    task("share", { trigger: { ...stamp, oneEach: true } })
  ];

  it("keeps one person's own task with them, whoever asks", async () => {
    const { service } = setup(...own());
    for (const taskId of ["bio", "share"]) {
      for (const body of [
        { assigneeIds: ["olive"] },
        { assigneeIds: [] },
        { assignmentMode: "claimable" }
      ]) {
        await expect(service.patchTask(asAdmin, taskId, body)).rejects.toMatchObject({
          code: "TASK_NOT_REASSIGNABLE"
        });
      }
      await expect(service.claimTask(asAdmin, taskId)).rejects.toMatchObject({
        code: "TASK_NOT_CLAIMABLE"
      });
    }
    // Everything else about it can still be edited.
    await expect(
      service.patchTask(asAdmin, "bio", { title: "Bio please", assigneeIds: ["pat"] })
    ).resolves.toMatchObject({ ok: true });
  });

  it("lets organizers, and never presenters, reassign or free any other task", async () => {
    const { service } = setup(
      task("named", { assigneeIds: ["pat", "user-1"], trigger: stamp }),
      task("mine", { assigneeIds: ["user-1"] })
    );
    for (const body of [{ assigneeIds: [] }, { assignmentMode: "claimable" }]) {
      await expect(service.patchTask(asPat, "named", body)).rejects.toMatchObject({
        statusCode: 403
      });
    }

    await expect(service.patchTask(asAdmin, "mine", { assigneeIds: [] })).resolves.toMatchObject({
      task: { assigneeIds: [], assignmentMode: "claimable" }
    });
    await expect(
      service.patchTask(asAdmin, "named", { assigneeIds: ["olive"] })
    ).resolves.toMatchObject({ task: { assigneeIds: ["olive"] } });
  });

  const handover = () => [
    ...own(),
    task("sole"),
    task("shared", { assigneeIds: ["pat", "olive"] }),
    task("done", { status: "completed" }),
    task("expired", { expiresAt: "2026-01-02T00:00:00.000Z" }),
    task("rsvp", { subjectUserId: "pat", templateId: "presenter-rsvp-rehearsals" })
  ];

  it.each([
    [undefined, ["user-1"], "assigned"],
    ["olive", ["olive"], "assigned"],
    ["claimable", [], "claimable"]
  ])("hands over to %s on deactivation", async (handoverTo, assigneeIds, assignmentMode) => {
    const { repository, service, find } = setup(...handover());
    await expect(service.getUserHandover(asAdmin, "pat")).resolves.toMatchObject({
      taskCount: 1
    });

    await service.deactivateUser(asAdmin, "pat", { handoverTo });

    expect(await find("sole")).toMatchObject({ assigneeIds, assignmentMode });
    expect((await find("shared")).assigneeIds).toEqual(["olive"]);
    for (const taskId of ["bio", "share"]) {
      expect(await find(taskId)).toMatchObject({ status: "dismissed", assigneeIds: ["pat"] });
    }
    expect((await find("done")).assigneeIds).toEqual(["pat"]);
    expect((await find("expired")).assigneeIds).toEqual(["pat"]);
    expect(await repository.findTaskById("rsvp")).toBeUndefined();
    expect(await repository.listAudit("Task", "sole")).toMatchObject([
      { actorUserId: "user-1", action: "update" }
    ]);
  });

  it("refuses to hand tasks to someone who can't take them, changing nothing", async () => {
    const { repository, service, find } = setup(...handover());
    for (const handoverTo of ["pat", "nobody"]) {
      await expect(service.deactivateUser(asAdmin, "pat", { handoverTo })).rejects.toMatchObject({
        statusCode: 400
      });
    }
    await expect(service.getUserHandover(asPat, "pat")).rejects.toMatchObject({ statusCode: 403 });
    expect((await find("sole")).assigneeIds).toEqual(["pat"]);
    expect((await repository.findUserById("pat"))?.status).toBe("active");
  });

  it("restores their own tasks on reactivation, and leaves what was handed over", async () => {
    const { repository, service, find } = setup(...handover());
    // An organizer too, as someone holding a share of organizers' work is.
    await repository.saveGrant(makeGrant({ userId: "pat" }));
    await service.deactivateUser(asAdmin, "pat", { handoverTo: "olive" });
    await service.reactivateUser(asAdmin, "pat");

    expect((await find("bio")).status).toBe("open");
    expect((await find("share")).status).toBe("open");
    expect((await find("sole")).assigneeIds).toEqual(["olive"]);
  });

  it("doesn't restore a presenter task to someone no longer presenting", async () => {
    const { repository, service, find } = setup(...own());
    await service.deactivateUser(asAdmin, "pat");
    await repository.savePresenterOnEvent(
      makePresenter({ userId: "pat", pipelineStatus: "withdrew" })
    );
    await service.reactivateUser(asAdmin, "pat");

    const bio = await find("bio");
    expect(bio.status).toBe("dismissed");
    // Confirming them again brings it back.
    expect(bio.deactivatedAt).toBeDefined();
  });
});

describe("tasks of someone who stops being an organizer", () => {
  const admin = makeUser();
  const olive = makeUser({ userId: "olive", email: "olive@example.org" });
  const asAdmin = makeContext({ actor: admin, grants: [makeGrant({ role: "admin" })] });
  const organizing = makeGrant({ grantId: "org:organizer", userId: "olive" });

  const stamp = { triggerId: "t1", firedAt: "2026-01-01T00:00:00.000Z" };
  const task = (taskId: string, overrides: Partial<TaskRecord> = {}) =>
    makeTask({ taskId, assigneeIds: ["olive"], ...overrides });
  const rsvp = (taskId: string, eventId: string) =>
    task(taskId, { eventId, subjectUserId: "olive", templateId: "presenter-rsvp-rehearsals" });

  function setup(grants: Grant[] = [organizing]) {
    const repository = createMemoryRepository({
      users: new Map([admin, olive].map((user) => [user.userId, { ...user }])),
      grants: new Map([["olive", grants]]),
      events: new Map(["event-1", "event-2"].map((eventId) => [eventId, makeEvent({ eventId })])),
      presenters: new Map([
        ["event-2", [makePresenter({ userId: "olive", pipelineStatus: "confirmed" })]]
      ]),
      tasks: new Map([
        [
          "event-1",
          [
            task("sole"),
            task("shared", { assigneeIds: ["olive", "user-1"] }),
            task("share", { trigger: { ...stamp, oneEach: true } }),
            task("done", { status: "completed" }),
            task("volunteers", { eligibleRoles: ["volunteer", "organizer"] }),
            task("bio", { subjectUserId: "olive", eligibleRoles: ["presenter"] }),
            rsvp("rsvp", "event-1")
          ]
        ],
        ["event-2", [rsvp("rsvp-presenting", "event-2")]]
      ])
    });
    const service = createAppService(repository);
    const find = async (taskId: string) => (await repository.findTaskById(taskId))!;
    return { repository, service, find };
  }

  it("dismisses their own, frees what only they held, and leaves the rest", async () => {
    const { repository, service, find } = setup();
    await service.revokeGrant(asAdmin, "olive", "org:organizer");

    expect(await find("sole")).toMatchObject({ assigneeIds: [], assignmentMode: "claimable" });
    expect((await find("shared")).assigneeIds).toEqual(["user-1"]);
    expect((await find("share")).status).toBe("dismissed");
    expect(await repository.findTaskById("rsvp")).toBeUndefined();
    for (const taskId of ["done", "volunteers", "bio", "rsvp-presenting"]) {
      expect((await find(taskId)).assigneeIds).toEqual(["olive"]);
    }
    expect(await find("bio")).toMatchObject({ status: "open" });
    expect(await repository.listAudit("Task", "share")).toMatchObject([
      { actorUserId: "user-1", action: "dismiss" }
    ]);
  });

  it("changes nothing while they are still an admin or organizer", async () => {
    const admins = makeGrant({ grantId: "org:admin", userId: "olive", role: "admin" });
    const { service, find } = setup([organizing, admins]);
    await service.revokeGrant(asAdmin, "olive", "org:organizer");

    expect((await find("sole")).assigneeIds).toEqual(["olive"]);
    expect((await find("share")).status).toBe("open");
  });

  it("does not give back an organizer's share when they are reactivated", async () => {
    const { repository, service, find } = setup();
    await service.deactivateUser(asAdmin, "olive");
    await service.revokeGrant(asAdmin, "olive", "org:organizer");
    await repository.savePresenterOnEvent(
      makePresenter({ userId: "olive", pipelineStatus: "confirmed" })
    );
    await service.reactivateUser(asAdmin, "olive");

    expect((await find("share")).status).toBe("dismissed");
    expect((await find("bio")).status).toBe("open");
  });

  describe("when the grant expires", () => {
    const now = "2026-06-01T00:00:00.000Z";
    const expired = { ...organizing, expiresAt: "2026-05-01T23:59:59.999Z" };

    it("releases their tasks once, as the system", async () => {
      const { repository, find } = setup([expired]);
      await releaseExpiredOrganizers(repository, now);

      expect(await find("sole")).toMatchObject({ assigneeIds: [], assignmentMode: "claimable" });
      expect((await find("share")).status).toBe("dismissed");
      expect((await find("bio")).assigneeIds).toEqual(["olive"]);

      // Handed back by hand afterwards, which later runs leave alone.
      await repository.saveTask({ ...(await find("sole")), assigneeIds: ["olive"] });
      await releaseExpiredOrganizers(repository, now);

      expect((await find("sole")).assigneeIds).toEqual(["olive"]);
      expect(await repository.listAudit("Task", "share")).toMatchObject([
        { actorUserId: "system", requestContext: { source: "scheduler" } }
      ]);
    });

    it.each([
      ["before it runs out", [{ ...organizing, expiresAt: "2026-07-01T23:59:59.999Z" }]],
      [
        "while another grant is in force",
        [expired, makeGrant({ grantId: "org:admin", userId: "olive", role: "admin" })]
      ]
    ])("changes nothing %s", async (_, grants) => {
      const { repository, find } = setup(grants);
      await releaseExpiredOrganizers(repository, now);

      expect((await find("sole")).assigneeIds).toEqual(["olive"]);
    });

    it("tries again after a failure", async () => {
      const { repository, find } = setup([expired]);
      vi.spyOn(console, "error").mockImplementationOnce(() => {});
      vi.spyOn(repository, "saveTask").mockRejectedValueOnce(new Error("unavailable"));
      await releaseExpiredOrganizers(repository, now);
      await releaseExpiredOrganizers(repository, now);

      expect((await find("sole")).assigneeIds).toEqual([]);
      expect((await find("share")).status).toBe("dismissed");
    });

    it("leaves them out of RSVPs", async () => {
      const { repository } = setup([expired]);

      expect((await participants(repository, "event-1")).has("olive")).toBe(false);
    });
  });
});

describe("events and event profiles", () => {
  const photos = {
    keyFor: (url: string) => (url.includes("/profile/") ? url : undefined),
    posterKeyFor: () => undefined,
    copyToHeadshot: vi.fn(async () => ""),
    erase: vi.fn(async () => {})
  };
  const serviceFor = (repository: AppRepository) =>
    createAppService(
      repository,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      photos
    );

  it("gives a new event a readable ID, and never one already used", async () => {
    const repository = createMemoryRepository();
    const service = serviceFor(repository);
    const create = (slug: string) =>
      service.createEvent(makeContext(), { slug, date: "2099-01-01T12:00:00.000Z" });

    const { event } = await create("v36");
    expect(event.eventId).toBe("v36");
    // Its address moves on, and the ID stays with it.
    await service.patchEvent(makeContext(), "v36", { slug: "old-v36" });
    expect((await create("v36")).event).toMatchObject({ eventId: "v36-2", slug: "v36" });
  });

  it("reads names from a new person's display name, and follows a rename", async () => {
    const repository = createMemoryRepository();
    const service = serviceFor(repository);

    const { user } = await service.createUser(makeContext(), { displayName: "Robin Reyes" });
    expect(user).toMatchObject({ firstName: "Robin", lastName: "Reyes" });
    const renamed = await service.patchUser(makeContext(), user.userId, { displayName: "Bird" });
    expect(renamed.user.firstName).toBeUndefined();
    expect(renamed.user.lastName).toBeUndefined();
  });

  it("lets an organizer set and clear a presenter's bio and photo for an event", async () => {
    const person = makeUser({ userId: "user-person", email: "p@example.org" });
    person.photoUrl = "https://files.example.org/profile/now.jpg";
    const repository = createMemoryRepository({
      users: new Map([[person.userId, person]]),
      events: new Map([["event-1", makeEvent({ eventId: "event-1" })]])
    });
    const then = "https://files.example.org/presenter-assets/event-1/then.jpg";
    await repository.savePresenterOnEvent({
      eventId: "event-1",
      userId: person.userId,
      pipelineStatus: "prospective",
      bio: "<p>Before</p>",
      headshotUrl: then,
      createdAt: "2026-01-01T00:00:00.000Z",
      createdBy: "user-1",
      updatedAt: "2026-01-01T00:00:00.000Z"
    });
    const service = serviceFor(repository);

    await expect(service.getUser(makeContext(), person.userId)).resolves.toMatchObject({
      photos: [then]
    });
    const chosen = await service.patchUser(makeContext(), person.userId, { photoUrl: then });
    expect(chosen.user.photoUrl).toBe(then);
    expect(chosen.user.photoHistory).toEqual([
      { photoUrl: "https://files.example.org/profile/now.jpg" }
    ]);

    const cleared = await service.patchPresenter(makeContext(), "event-1", person.userId, {
      bio: "",
      headshotUrl: ""
    });
    expect(cleared.presenter.bio).toBeUndefined();
    expect(cleared.presenter.headshotUrl).toBeUndefined();
    expect(photos.erase).not.toHaveBeenCalled();
  });
});

describe("event collaborators", () => {
  it("tidies the names, keeps them through other edits and lets them be cleared", async () => {
    const service = createAppService(createMemoryRepository());
    const context = makeContext();
    const { event } = await service.createEvent(context, {
      slug: "v44",
      date: "2030-06-15T12:00:00.000Z",
      collaborators: [" The Collider ", "the collider", ""]
    });
    expect(event.collaborators).toEqual(["the collider"]);

    const renamed = await service.patchEvent(context, event.eventId, { name: "Renamed" });
    expect(renamed.event.collaborators).toEqual(["the collider"]);
    const cleared = await service.patchEvent(context, event.eventId, { collaborators: [] });
    expect(cleared.event.collaborators).toEqual([]);
  });
});
