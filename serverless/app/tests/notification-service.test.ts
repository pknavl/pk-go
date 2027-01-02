import { foldName, proposalChangeFrom } from "../src/features/domain/records";
import { describe, expect, it } from "vitest";
import { createNotificationService } from "../src/features/notifications/service";
import type { AppRepository } from "../src/features/data/repository";
import type {
  AuditEntry,
  CommentRecord,
  EventRecord,
  ExpenseRecord,
  Grant,
  NotificationDelivery,
  PresenterOnEvent,
  SessionRecord,
  TaskRecord,
  User
} from "../src/features/domain/types";

interface State {
  users: User[];
  grants: Grant[];
  tasks: TaskRecord[];
  notifications: NotificationDelivery[];
  events: EventRecord[];
}

function makeUser(overrides: Partial<User> = {}): User {
  return {
    userId: overrides.userId ?? "user-1",
    displayName: overrides.displayName ?? "User One",
    email: overrides.email ?? "user@example.org",
    status: overrides.status ?? "active",
    createdAt: overrides.createdAt ?? "2026-01-01T00:00:00.000Z",
    createdBy: overrides.createdBy ?? "system",
    updatedAt: overrides.updatedAt ?? "2026-01-01T00:00:00.000Z",
    slackUserId: overrides.slackUserId,
    phone: overrides.phone,
    phoneConfirmedAt: overrides.phone ? "2026-01-01T00:00:00.000Z" : undefined,
    ...overrides
  };
}

function makeGrant(overrides: Partial<Grant> = {}): Grant {
  return {
    grantId: overrides.grantId ?? "org:organizer",
    userId: overrides.userId ?? "user-1",
    kind: overrides.kind ?? "org",
    role: overrides.role ?? "organizer",
    eventId: overrides.eventId,
    grantedAt: overrides.grantedAt ?? "2026-01-01T00:00:00.000Z",
    grantedBy: overrides.grantedBy ?? "system",
    ...overrides
  };
}

function makeTask(overrides: Partial<TaskRecord> = {}): TaskRecord {
  return {
    taskId: overrides.taskId ?? "task-1",
    eventId: overrides.eventId ?? "event-1",
    title: overrides.title ?? "Task",
    assigneeIds: overrides.assigneeIds ?? [],
    eligibleRoles: overrides.eligibleRoles ?? ["organizer"],
    assignmentMode: overrides.assignmentMode ?? "assigned",
    reminderPolicy: overrides.reminderPolicy ?? "default",
    status: overrides.status ?? "open",
    visibility: overrides.visibility ?? "eligible_and_organizers",
    dueDate: overrides.dueDate,
    nextReminderAt: overrides.nextReminderAt,
    reminderStepIndex: overrides.reminderStepIndex,
    createdAt: overrides.createdAt ?? "2026-01-01T00:00:00.000Z",
    createdBy: overrides.createdBy ?? "system",
    updatedAt: overrides.updatedAt ?? "2026-01-01T00:00:00.000Z",
    ...overrides
  };
}

function createRepository(state: State): AppRepository {
  return {
    async findUserById(userId) {
      return state.users.find((user) => user.userId === userId);
    },
    async findUserByEmail(email) {
      return state.users.find((user) => user.email === email);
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
    async findUserByAuthSubject(authSubject) {
      return state.users.find((user) => user.authSubject === authSubject);
    },
    async listUsers() {
      return [...state.users];
    },
    async saveUser(user) {
      state.users = [...state.users.filter((entry) => entry.userId !== user.userId), user];
    },
    async deleteUser() {},
    async deletePresentation() {},
    async listGrantsForUser(userId) {
      return state.grants.filter((grant) => grant.userId === userId);
    },
    async listAllGrants() {
      return [...state.grants];
    },
    async saveGrant(grant) {
      state.grants = [...state.grants, grant];
    },
    async markGrantReleased() {},
    async deleteGrant() {},
    async findEventById(eventId) {
      return state.events.find((event) => event.eventId === eventId);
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
      return [...state.events];
    },
    async saveEvent(event) {
      state.events = [...state.events.filter((entry) => entry.eventId !== event.eventId), event];
    },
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
      return undefined as ExpenseRecord | undefined;
    },
    async listExpenses() {
      return [] as ExpenseRecord[];
    },
    async saveExpense() {},
    async listEventItems() {
      return [];
    },
    async listSessionsForEvent() {
      return [] as SessionRecord[];
    },
    async findSession() {
      return undefined;
    },
    async saveSession() {},
    async deleteSession() {},
    async listPresentersForEvent() {
      return [] as PresenterOnEvent[];
    },
    async listPresentationsForUser() {
      return [] as PresenterOnEvent[];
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
    async listTasksForEvent(eventId) {
      return state.tasks.filter((task) => task.eventId === eventId);
    },
    async listTasksNeedingReminder(beforeIso) {
      return state.tasks.filter(
        (task) =>
          typeof task.nextReminderAt === "string" &&
          task.nextReminderAt <= beforeIso &&
          ["open", "claimed", "in_progress"].includes(task.status)
      );
    },
    async findTaskById(taskId) {
      return state.tasks.find((task) => task.taskId === taskId);
    },
    async saveTask(task) {
      state.tasks = [...state.tasks.filter((entry) => entry.taskId !== task.taskId), task];
    },
    async deleteTask() {},
    async listNotificationsForUser(userId) {
      return state.notifications.filter((notification) => notification.userId === userId);
    },
    async listQueuedNotifications() {
      return state.notifications.filter((notification) => notification.state === "queued");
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
      state.notifications = [
        ...state.notifications.filter(
          (entry) => entry.notificationId !== notification.notificationId
        ),
        notification
      ];
    },
    async listComments() {
      return [] as CommentRecord[];
    },
    async findRedirects() {
      return undefined;
    },
    async saveRedirects() {},
    async saveComment() {},
    async listAudit() {
      return [] as AuditEntry[];
    },
    async listRecentAudit() {
      return { entries: [] };
    },
    async saveAudit() {}
  };
}

describe("notification service", () => {
  it("queues reminders for task assignees and advances reminder schedule", async () => {
    const state: State = {
      users: [
        makeUser({
          userId: "user-1",
          slackUserId: "U123",
          slackVerifiedAt: "2026-01-01T00:00:00.000Z"
        })
      ],
      grants: [makeGrant({ userId: "user-1" })],
      tasks: [
        makeTask({
          taskId: "task-1",
          assigneeIds: ["user-1"],
          dueDate: "2026-09-10T00:00:00.000Z",
          nextReminderAt: "2026-09-03T00:00:00.000Z",
          reminderStepIndex: 0
        })
      ],
      notifications: [],
      events: []
    };

    const service = createNotificationService(createRepository(state));
    const result = await service.dispatchDueReminders("2026-09-03T12:00:00.000Z");

    expect(result.processedTaskCount).toBe(1);
    expect(state.notifications.length).toBeGreaterThan(0);
    expect(state.notifications[0]?.notificationType).toBe("task_reminder");
    expect(state.tasks[0]?.nextReminderAt).toBe("2026-09-08T00:00:00.000Z");
  });

  it("broadcasts reminders to eligible role holders when a task is unassigned", async () => {
    const state: State = {
      users: [makeUser({ userId: "org-1" }), makeUser({ userId: "org-2", phone: "+18285550123" })],
      grants: [
        makeGrant({ userId: "org-1", kind: "org", role: "organizer" }),
        makeGrant({ userId: "org-2", kind: "org", role: "organizer" })
      ],
      tasks: [
        makeTask({
          taskId: "task-open",
          assigneeIds: [],
          eligibleRoles: ["organizer"],
          dueDate: "2026-09-10T00:00:00.000Z",
          nextReminderAt: "2026-09-03T00:00:00.000Z"
        })
      ],
      notifications: [],
      events: []
    };

    const service = createNotificationService(createRepository(state));
    await service.dispatchDueReminders("2026-09-03T12:00:00.000Z");

    const recipients = state.notifications.map((notification) => notification.userId);
    expect(recipients).toContain("org-1");
    expect(recipients).toContain("org-2");
  });

  it("respects channel opt-outs when queueing reminders", async () => {
    const state: State = {
      users: [
        makeUser({
          userId: "user-opt-out",
          slackUserId: "U123",
          slackVerifiedAt: "2026-01-01T00:00:00.000Z",
          phone: "+18285550123",
          notificationPreferences: {
            channels: { email: false, sms: true, slack: false }
          }
        })
      ],
      grants: [makeGrant({ userId: "user-opt-out" })],
      tasks: [
        makeTask({
          taskId: "task-opt-out",
          assigneeIds: ["user-opt-out"],
          dueDate: "2026-09-10T00:00:00.000Z",
          nextReminderAt: "2026-09-03T00:00:00.000Z"
        })
      ],
      notifications: [],
      events: []
    };

    const service = createNotificationService(createRepository(state));
    await service.dispatchDueReminders("2026-09-03T12:00:00.000Z");

    expect(state.notifications.map((notification) => notification.channel)).toEqual(["sms"]);
  });

  it("sends nothing to someone who turned every channel off", async () => {
    const state: State = {
      users: [
        makeUser({
          userId: "user-silent",
          notificationPreferences: { channels: { email: false, sms: false, slack: false } }
        })
      ],
      grants: [makeGrant({ userId: "user-silent" })],
      tasks: [
        makeTask({
          taskId: "task-silent",
          assigneeIds: ["user-silent"],
          dueDate: "2026-09-10T00:00:00.000Z",
          nextReminderAt: "2026-09-03T00:00:00.000Z"
        })
      ],
      notifications: [],
      events: []
    };

    await createNotificationService(createRepository(state)).dispatchDueReminders(
      "2026-09-03T12:00:00.000Z"
    );

    expect(state.notifications).toEqual([]);
  });

  it("queues organizer-only Slack rehearsal summaries for same-day sessions", async () => {
    const state: State = {
      users: [
        makeUser({
          userId: "org-1",
          slackUserId: "U123",
          slackVerifiedAt: "2026-01-01T00:00:00.000Z"
        })
      ],
      grants: [makeGrant({ userId: "org-1", kind: "org", role: "organizer" })],
      tasks: [],
      notifications: [],
      events: [
        {
          eventId: "event-1",
          slug: "v42",
          name: "PechaKucha Night Vol. 42",
          isVolume: true,
          volumeNumber: 42,
          date: "2026-09-03T19:30:00.000Z",
          venueName: "The Grey Eagle",
          status: "planned",
          createdAt: "2026-01-01T00:00:00.000Z",
          createdBy: "system",
          updatedAt: "2026-01-01T00:00:00.000Z"
        }
      ]
    };

    const repository = createRepository(state);
    repository.listSessionsForEvent = async () => [
      {
        sessionId: "session-1",
        eventId: "event-1",
        kind: "rehearsal_1",
        date: "2026-09-03T18:00:00.000Z",
        createdAt: "2026-01-01T00:00:00.000Z",
        createdBy: "system",
        updatedAt: "2026-01-01T00:00:00.000Z"
      }
    ];
    repository.listPresentersForEvent = async () => [
      {
        eventId: "event-1",
        userId: "presenter-1",
        pipelineStatus: "confirmed",
        dietaryRestrictions: "Vegetarian",
        rsvpBySession: { "session-1": "yes" },
        createdAt: "2026-01-01T00:00:00.000Z",
        createdBy: "system",
        updatedAt: "2026-01-01T00:00:00.000Z"
      }
    ];

    const service = createNotificationService(repository);
    const result = await service.dispatchUpcomingRehearsalSummaries("2026-09-03T12:00:00.000Z");

    expect(result.processedSessionCount).toBe(1);
    expect(result.queuedNotificationCount).toBe(1);
    expect(state.notifications[0]?.notificationType).toBe("rehearsal_summary");
    expect(state.notifications[0]?.channel).toBe("slack");
    expect(state.notifications[0]?.message).toContain("Vegetarian");
  });

  it("queues a deduped template-ready notification with the share link", async () => {
    const presenterUser = makeUser({ userId: "presenter-1", email: "pat@example.org" });
    const state: State = {
      users: [presenterUser],
      grants: [],
      tasks: [],
      notifications: [],
      events: []
    };
    const service = createNotificationService(createRepository(state));

    const event = {
      eventId: "event-1",
      slug: "v42",
      name: "PechaKucha Night Vol. 42",
      isVolume: true,
      volumeNumber: 42,
      date: "2026-09-03T19:30:00.000Z",
      venueName: "The Grey Eagle",
      status: "planned" as const,
      createdAt: "2026-01-01T00:00:00.000Z",
      createdBy: "system",
      updatedAt: "2026-01-01T00:00:00.000Z"
    };
    const template = {
      url: "https://1drv.ms/share/abc",
      fileName: "PechaKucha-v42-Pat.pptx",
      createdAt: "2026-01-01T00:00:00.000Z"
    };
    const context = {
      actor: presenterUser,
      grants: [],
      cognitoGroups: ["organizer"]
    };

    const first = await service.queuePresenterTemplateNotification(
      context,
      event,
      template,
      presenterUser
    );
    expect(first.queuedNotificationCount).toBe(1);
    expect(state.notifications[0]?.notificationType).toBe("presentation_template_ready");
    expect(state.notifications[0]?.message).toContain("https://1drv.ms/share/abc");
    expect(state.notifications[0]?.message).toContain("PechaKucha-v42-Pat.pptx");

    const second = await service.queuePresenterTemplateNotification(
      context,
      event,
      template,
      presenterUser
    );
    expect(second.queuedNotificationCount).toBe(0);
  });

  it("previews rehearsal summaries for all rehearsal sessions with display names", async () => {
    const state: State = {
      users: [
        makeUser({
          userId: "org-1",
          slackUserId: "U123",
          slackVerifiedAt: "2026-01-01T00:00:00.000Z"
        }),
        makeUser({ userId: "presenter-1", displayName: "Pat Presenter" })
      ],
      grants: [makeGrant({ userId: "org-1", kind: "org", role: "organizer" })],
      tasks: [],
      notifications: [],
      events: [
        {
          eventId: "event-1",
          slug: "v42",
          name: "PechaKucha Night Vol. 42",
          isVolume: true,
          volumeNumber: 42,
          date: "2026-09-03T19:30:00.000Z",
          venueName: "The Grey Eagle",
          status: "planned",
          createdAt: "2026-01-01T00:00:00.000Z",
          createdBy: "system",
          updatedAt: "2026-01-01T00:00:00.000Z"
        }
      ]
    };

    const repository = createRepository(state);
    repository.listSessionsForEvent = async () => [
      {
        sessionId: "session-2",
        eventId: "event-1",
        kind: "rehearsal_2",
        date: "2026-08-27T18:00:00.000Z",
        createdAt: "2026-01-01T00:00:00.000Z",
        createdBy: "system",
        updatedAt: "2026-01-01T00:00:00.000Z"
      },
      {
        sessionId: "session-1",
        eventId: "event-1",
        kind: "rehearsal_1",
        date: "2026-08-20T18:00:00.000Z",
        createdAt: "2026-01-01T00:00:00.000Z",
        createdBy: "system",
        updatedAt: "2026-01-01T00:00:00.000Z"
      },
      {
        sessionId: "session-main",
        eventId: "event-1",
        kind: "event",
        date: "2026-09-03T19:30:00.000Z",
        createdAt: "2026-01-01T00:00:00.000Z",
        createdBy: "system",
        updatedAt: "2026-01-01T00:00:00.000Z"
      }
    ];
    repository.listPresentersForEvent = async () => [
      {
        eventId: "event-1",
        userId: "presenter-1",
        pipelineStatus: "confirmed",
        dietaryRestrictions: "Vegan",
        rsvpBySession: { "session-1": "yes" },
        createdAt: "2026-01-01T00:00:00.000Z",
        createdBy: "system",
        updatedAt: "2026-01-01T00:00:00.000Z"
      }
    ];

    const service = createNotificationService(repository);
    const summaries = await service.previewRehearsalSummaries("event-1");

    expect(summaries.map((summary) => summary.sessionId)).toEqual([
      "session-1",
      "session-2",
      "session-main"
    ]);
    // The organizer is counted too, and has not answered.
    expect(summaries[0]?.counts).toEqual({ yes: 1, maybe: 0, no: 0, pending: 1 });
    expect(summaries[0]?.message).toContain("Pat Presenter: Vegan");
    expect(summaries[1]?.counts).toEqual({ yes: 0, maybe: 0, no: 0, pending: 2 });
  });

  it("queues rehearsal summaries for any date when includeAllDates is set", async () => {
    const state: State = {
      users: [
        makeUser({
          userId: "org-1",
          slackUserId: "U123",
          slackVerifiedAt: "2026-01-01T00:00:00.000Z"
        })
      ],
      grants: [makeGrant({ userId: "org-1", kind: "org", role: "organizer" })],
      tasks: [],
      notifications: [],
      events: [
        {
          eventId: "event-1",
          slug: "v42",
          name: "PechaKucha Night Vol. 42",
          isVolume: true,
          volumeNumber: 42,
          date: "2099-09-03T19:30:00.000Z",
          venueName: "The Grey Eagle",
          status: "planned",
          createdAt: "2026-01-01T00:00:00.000Z",
          createdBy: "system",
          updatedAt: "2026-01-01T00:00:00.000Z"
        }
      ]
    };

    const repository = createRepository(state);
    repository.listSessionsForEvent = async () => [
      {
        sessionId: "session-future",
        eventId: "event-1",
        kind: "rehearsal_1",
        date: "2099-08-20T18:00:00.000Z",
        createdAt: "2026-01-01T00:00:00.000Z",
        createdBy: "system",
        updatedAt: "2026-01-01T00:00:00.000Z"
      }
    ];
    repository.listPresentersForEvent = async () => [];

    const service = createNotificationService(repository);
    const context = {
      actor: state.users[0]!,
      grants: state.grants,
      cognitoGroups: ["organizer"]
    };

    const withoutFlag = await service.queueRehearsalSummaryNotifications(context, "event-1");
    expect(withoutFlag.processedSessionCount).toBe(0);

    const withFlag = await service.queueRehearsalSummaryNotifications(context, "event-1", {
      includeAllDates: true
    });
    expect(withFlag.processedSessionCount).toBe(1);
    expect(withFlag.queuedNotificationCount).toBe(1);
    expect(state.notifications[0]?.channel).toBe("slack");
  });

  it("queues nothing for a deactivated assignee", async () => {
    const state: State = {
      users: [makeUser({ status: "deactivated" })],
      grants: [makeGrant()],
      tasks: [makeTask({ assigneeIds: ["user-1"], nextReminderAt: "2026-03-08T12:00:00.000Z" })],
      notifications: [],
      events: []
    };
    const service = createNotificationService(createRepository(state));

    const result = await service.dispatchDueReminders("2026-03-08T12:01:00.000Z");

    expect(result).toEqual({ processedTaskCount: 1, queuedNotificationCount: 0 });
    expect(state.notifications).toHaveLength(0);
  });

  it("sends each task reminder once and schedules only times still ahead", async () => {
    const state: State = {
      users: [makeUser()],
      grants: [makeGrant()],
      // Position 0 with a later first reminder, as newly created tasks were stored.
      tasks: [
        makeTask({
          assigneeIds: ["user-1"],
          dueDate: "2099-03-10T12:00:00.000Z",
          nextReminderAt: "2099-03-08T12:00:00.000Z",
          reminderStepIndex: 0
        })
      ],
      notifications: [],
      events: []
    };
    const service = createNotificationService(createRepository(state));
    const first = state.tasks[0]!;

    await service.dispatchDueReminders("2099-03-08T12:01:00.000Z");
    expect(state.tasks[0]!.nextReminderAt).toBe("2099-03-10T12:00:00.000Z");
    const sent = state.notifications.length;
    expect(sent).toBeGreaterThan(0);

    // As if the run had stopped before saving the task.
    state.tasks = [first];
    await service.dispatchDueReminders("2099-03-08T12:06:00.000Z");
    expect(state.notifications).toHaveLength(sent);
  });

  it("reminds people the day before, once, unless they are not going", async () => {
    const state: State = {
      users: [makeUser()],
      grants: [makeGrant()],
      tasks: [],
      notifications: [],
      events: [
        {
          eventId: "event-1",
          slug: "v1",
          name: "Night",
          isVolume: false,
          date: "2099-06-01T23:00:00.000Z",
          venueName: "Hall",
          status: "planned",
          createdAt: "2026-01-01T00:00:00.000Z",
          createdBy: "system",
          updatedAt: "2026-01-01T00:00:00.000Z"
        }
      ]
    };
    const repository = createRepository(state);
    repository.listSessionsForEvent = async () => [
      {
        sessionId: "event:event-1",
        eventId: "event-1",
        kind: "event",
        date: "2099-06-01T23:00:00.000Z",
        createdAt: "2026-01-01T00:00:00.000Z",
        createdBy: "system",
        updatedAt: "2026-01-01T00:00:00.000Z"
      }
    ];
    let answer = "no";
    repository.listEventRsvps = async () => [
      {
        eventId: "event-1",
        userId: "user-1",
        rsvpBySession: { "event:event-1": answer },
        updatedAt: "2026-01-01T00:00:00.000Z"
      }
    ];
    const service = createNotificationService(repository);
    const run = (now: string) => service.dispatchEventReminders(now);

    await run("2099-06-01T12:00:00.000Z");
    expect(state.notifications).toHaveLength(0);

    answer = "yes";
    await run("2099-05-30T12:00:00.000Z");
    expect(state.notifications).toHaveLength(0);

    await run("2099-06-01T12:00:00.000Z");
    const sent = state.notifications.length;
    expect(sent).toBeGreaterThan(0);
    expect(state.notifications[0]?.message).toContain("Night, Monday, June 1, 2099");

    await run("2099-06-01T12:05:00.000Z");
    expect(state.notifications).toHaveLength(sent);
  });
});

describe("expired grants", () => {
  it("choose nobody to tell", async () => {
    const state: State = {
      users: [makeUser(), makeUser({ userId: "lapsed", email: "lapsed@example.org" })],
      grants: [makeGrant(), makeGrant({ userId: "lapsed", expiresAt: "2020-01-01T23:59:59.999Z" })],
      tasks: [],
      notifications: [],
      events: []
    };

    await createNotificationService(createRepository(state)).queueProposalsClosedNotifications(
      "Proposals are closed"
    );

    expect([...new Set(state.notifications.map((entry) => entry.userId))]).toEqual(["user-1"]);
  });
});
