import { foldName, proposalChangeFrom } from "../src/features/domain/records";
import { describe, expect, it } from "vitest";
import { createNotificationDeliveryService } from "../src/features/notifications/delivery";
import {
  createSesEmailSender,
  createSlackWebSender,
  type EmailSender,
  type SlackSender
} from "../src/features/notifications/senders";
import type { AppRepository } from "../src/features/data/repository";
import type { NotificationDelivery, User } from "../src/features/domain/types";

interface State {
  users: User[];
  notifications: NotificationDelivery[];
}

function makeUser(overrides: Partial<User> = {}): User {
  return {
    userId: "user-1",
    displayName: "User One",
    email: "user@example.org",
    status: "active",
    createdAt: "2026-01-01T00:00:00.000Z",
    createdBy: "system",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...overrides
  };
}

function makeNotification(overrides: Partial<NotificationDelivery> = {}): NotificationDelivery {
  return {
    notificationId: "notification-1",
    userId: "user-1",
    channel: "email",
    notificationType: "task_reminder",
    state: "queued",
    message: "Reminder: do the thing",
    attemptCount: 0,
    createdAt: "2026-07-01T00:00:00.000Z",
    updatedAt: "2026-07-01T00:00:00.000Z",
    ...overrides
  };
}

function createRepository(state: State): AppRepository {
  return {
    async findUserById(userId) {
      return state.users.find((user) => user.userId === userId);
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
      return [...state.users];
    },
    async saveUser() {},
    async deleteUser() {},
    async deletePresentation() {},
    async listGrantsForUser() {
      return [];
    },
    async listAllGrants() {
      return [];
    },
    async saveGrant() {},
    async markGrantReleased() {},
    async deleteGrant() {},
    async findEventById() {
      return undefined;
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
      return [];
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
    async listPresentersForEvent() {
      return [];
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
      return [];
    },
    async findRedirects() {
      return undefined;
    },
    async saveRedirects() {},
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

function stubEmailSender(outcome: { ok: boolean; detail?: string }, sent: unknown[]): EmailSender {
  return {
    isConfigured: () => true,
    async send(input) {
      sent.push(input);
      return outcome;
    }
  };
}

function stubSlackSender(outcome: { ok: boolean; detail?: string }, sent: unknown[]): SlackSender {
  return {
    isConfigured: () => true,
    async send(input) {
      sent.push(input);
      return outcome;
    }
  };
}

describe("notification delivery service", () => {
  it("sends queued email notifications and marks them sent", async () => {
    const state: State = {
      users: [makeUser()],
      notifications: [makeNotification()]
    };
    const sent: Array<{ toAddress: string; subject: string; bodyText: string }> = [];
    const service = createNotificationDeliveryService({
      repository: createRepository(state),
      emailSender: stubEmailSender({ ok: true }, sent),
      slackSender: stubSlackSender({ ok: true }, [])
    });

    const result = await service.deliverQueuedNotifications("2026-07-02T00:00:00.000Z");

    expect(result.sentCount).toBe(1);
    expect(sent[0]?.toAddress).toBe("user@example.org");
    expect(sent[0]?.subject).toContain("task reminder");
    expect(state.notifications[0]?.state).toBe("sent");
    expect(state.notifications[0]?.attemptCount).toBe(1);
    expect(state.notifications[0]?.lastAttemptAt).toBe("2026-07-02T00:00:00.000Z");
  });

  it("sends queued slack notifications to the linked slack user", async () => {
    const state: State = {
      users: [makeUser({ slackUserId: "U123ABC" })],
      notifications: [makeNotification({ channel: "slack" })]
    };
    const sent: Array<{ slackUserId: string; text: string }> = [];
    const service = createNotificationDeliveryService({
      repository: createRepository(state),
      emailSender: stubEmailSender({ ok: true }, []),
      slackSender: stubSlackSender({ ok: true }, sent)
    });

    const result = await service.deliverQueuedNotifications();

    expect(result.sentCount).toBe(1);
    expect(sent[0]?.slackUserId).toBe("U123ABC");
    expect(state.notifications[0]?.state).toBe("sent");
  });

  it("marks sms notifications as skipped", async () => {
    const state: State = {
      users: [makeUser({ phone: "+18285550123" })],
      notifications: [makeNotification({ channel: "sms" })]
    };
    const service = createNotificationDeliveryService({
      repository: createRepository(state),
      emailSender: stubEmailSender({ ok: true }, []),
      slackSender: stubSlackSender({ ok: true }, [])
    });

    const result = await service.deliverQueuedNotifications();

    expect(result.skippedCount).toBe(1);
    expect(state.notifications[0]?.state).toBe("skipped");
    expect(state.notifications[0]?.failureReason).toContain("sms");
  });

  it("leaves notifications queued when the channel sender is not configured", async () => {
    const state: State = {
      users: [makeUser()],
      notifications: [makeNotification()]
    };
    const service = createNotificationDeliveryService({
      repository: createRepository(state),
      emailSender: createSesEmailSender({ fromAddress: "" }),
      slackSender: createSlackWebSender({ botToken: "" })
    });

    const result = await service.deliverQueuedNotifications();

    expect(result.deferredCount).toBe(1);
    expect(state.notifications[0]?.state).toBe("queued");
    expect(state.notifications[0]?.attemptCount).toBe(0);
  });

  it("retries failures and marks failed after exhausting attempts", async () => {
    const state: State = {
      users: [makeUser()],
      notifications: [makeNotification()]
    };
    const service = createNotificationDeliveryService({
      repository: createRepository(state),
      emailSender: stubEmailSender({ ok: false, detail: "smtp exploded" }, []),
      slackSender: stubSlackSender({ ok: true }, [])
    });

    await service.deliverQueuedNotifications();
    expect(state.notifications[0]?.state).toBe("queued");
    expect(state.notifications[0]?.attemptCount).toBe(1);

    await service.deliverQueuedNotifications();
    await service.deliverQueuedNotifications();

    expect(state.notifications[0]?.state).toBe("failed");
    expect(state.notifications[0]?.attemptCount).toBe(3);
    expect(state.notifications[0]?.failureReason).toBe("smtp exploded");
  });

  it("skips recipients who are not active users", async () => {
    const state: State = {
      users: [makeUser({ status: "deactivated" })],
      notifications: [makeNotification()]
    };
    const service = createNotificationDeliveryService({
      repository: createRepository(state),
      emailSender: stubEmailSender({ ok: true }, []),
      slackSender: stubSlackSender({ ok: true }, [])
    });

    const result = await service.deliverQueuedNotifications();

    expect(result.skippedCount).toBe(1);
    expect(state.notifications[0]?.state).toBe("skipped");
  });

  it("posts to the slack web api with the bot token", async () => {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    const fetchImpl = (async (url: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(url), init: init ?? {} });
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }) as typeof fetch;

    const sender = createSlackWebSender({ botToken: "xoxb-test", fetchImpl });
    const outcome = await sender.send({ slackUserId: "U123", text: "hello" });

    expect(outcome.ok).toBe(true);
    expect(calls[0]?.url).toBe("https://slack.com/api/chat.postMessage");
    const headers = calls[0]?.init.headers as Record<string, string>;
    expect(headers.authorization).toBe("Bearer xoxb-test");
    expect(JSON.parse(String(calls[0]?.init.body))).toEqual({
      channel: "U123",
      text: "hello"
    });
  });

  it("surfaces slack api errors", async () => {
    const fetchImpl = (async () =>
      new Response(JSON.stringify({ ok: false, error: "channel_not_found" }), {
        status: 200
      })) as typeof fetch;

    const sender = createSlackWebSender({ botToken: "xoxb-test", fetchImpl });
    const outcome = await sender.send({ slackUserId: "U404", text: "hello" });

    expect(outcome.ok).toBe(false);
    expect(outcome.detail).toBe("channel_not_found");
  });
});

describe("several new tasks for one person", () => {
  const assigned = (id: string, overrides: Partial<NotificationDelivery> = {}) =>
    makeNotification({
      notificationId: id,
      taskId: id,
      notificationType: "task_assigned",
      message: `Task assigned: ${id}`,
      ...overrides
    });
  const claimable = (id: string) =>
    assigned(id, { notificationType: "task_created", message: `New task to claim: ${id}` });

  function setup(notifications: NotificationDelivery[], ok = true) {
    const state: State = { users: [makeUser({ slackUserId: "U1" })], notifications };
    const emails: { subject: string; bodyText: string }[] = [];
    const slacks: { text: string }[] = [];
    const outcome = { ok };
    const service = createNotificationDeliveryService({
      repository: createRepository(state),
      emailSender: stubEmailSender(outcome, emails),
      slackSender: stubSlackSender(outcome, slacks)
    });
    const states = () => state.notifications.map((entry) => entry.state);
    return { state, emails, slacks, outcome, service, states };
  }

  it.each([
    [[assigned("a"), assigned("b"), assigned("c")], "You have 3 new tasks."],
    [[claimable("a"), claimable("b")], "There are 2 new tasks to claim."],
    [[assigned("a"), claimable("b")], "You have 1 new task, and there is 1 more to claim."],
    [
      [assigned("a"), assigned("b"), claimable("c"), claimable("d")],
      "You have 2 new tasks, and there are 2 more to claim."
    ]
  ])("sends one summary", async (notifications, text) => {
    const t = setup(notifications);
    const result = await t.service.deliverQueuedNotifications();

    expect(t.emails).toMatchObject([{ bodyText: text }]);
    expect(result.sentCount).toBe(notifications.length);
    expect(t.states().every((state) => state === "sent")).toBe(true);
  });

  it("leaves one task, and other notifications, as they are", async () => {
    // Told of it, then given it, before either went out.
    const t = setup([
      claimable("a"),
      assigned("a", { notificationId: "later" }),
      makeNotification()
    ]);
    await t.service.deliverQueuedNotifications();

    expect(t.emails.map((email) => email.bodyText)).toEqual([
      "Task assigned: a",
      "Reminder: do the thing"
    ]);
    expect(t.states()).toEqual(["sent", "sent", "sent"]);
  });

  it("keeps each channel to its own summary", async () => {
    const t = setup([assigned("a"), assigned("b"), assigned("c", { channel: "slack" })]);
    await t.service.deliverQueuedNotifications();

    expect(t.emails).toMatchObject([{ bodyText: "You have 2 new tasks." }]);
    expect(t.slacks).toMatchObject([{ text: "Task assigned: c" }]);
  });

  it("retries a failed summary as one, and does not repeat a sent one", async () => {
    const t = setup([assigned("a", { attemptCount: 2 }), assigned("b"), assigned("c")], false);
    await t.service.deliverQueuedNotifications();
    expect(t.states().sort()).toEqual(["failed", "queued", "queued"]);

    t.outcome.ok = true;
    await t.service.deliverQueuedNotifications();
    await t.service.deliverQueuedNotifications();
    expect(t.emails.map((email) => email.bodyText)).toEqual([
      "You have 3 new tasks.",
      "You have 2 new tasks."
    ]);
  });
});
