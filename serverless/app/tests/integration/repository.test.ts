import { beforeAll, describe, expect, it, vi } from "vitest";
import type { AppRepository } from "../../src/features/data/repository";
import type { TaskTriggerStore } from "../../src/features/task-triggers/store";
import type {
  AuditEntry,
  EventRecord,
  NotificationDelivery,
  TaskRecord,
  User
} from "../../src/features/domain/types";
import { createTables, type Tables } from "./dynamo-setup";

// Needs a local DynamoDB: see docs/dynamodb.md. Skipped otherwise.
const local = Boolean(process.env.AWS_ENDPOINT_URL_DYNAMODB);

const at = "2026-06-01T00:00:00.000Z";
const person = (userId: string, extra: Partial<User> = {}): User => ({
  userId,
  displayName: `Name ${userId}`,
  email: `${userId}@example.org`,
  status: "active",
  createdAt: at,
  createdBy: "system",
  updatedAt: at,
  ...extra
});
const task = (taskId: string, extra: Partial<TaskRecord> = {}): TaskRecord => ({
  taskId,
  eventId: "e1",
  title: taskId,
  assigneeIds: [],
  eligibleRoles: ["organizer"],
  assignmentMode: "claimable",
  reminderPolicy: "default",
  status: "open",
  visibility: "eligible_and_organizers",
  createdAt: at,
  createdBy: "system",
  updatedAt: at,
  ...extra
});
const notification = (notificationId: string, dedupeKey?: string): NotificationDelivery => ({
  notificationId,
  userId: "u1",
  channel: "email",
  notificationType: "task_reminder",
  dedupeKey,
  state: "queued",
  message: "Hello",
  attemptCount: 0,
  createdAt: at,
  updatedAt: at
});
const event = (eventId: string, extra: Partial<EventRecord> = {}): EventRecord => ({
  eventId,
  slug: "v1",
  name: eventId,
  isVolume: false,
  date: "2026-07-01",
  venueName: "Hall",
  status: "planned",
  createdAt: at,
  createdBy: "system",
  updatedAt: at,
  ...extra
});

describe.skipIf(!local)("the repository against a local DynamoDB", () => {
  let tables: Tables;
  let repository: AppRepository & TaskTriggerStore;

  beforeAll(async () => {
    tables = await createTables();
    vi.stubEnv("APP_TABLE_NAME", tables.names.table);
    vi.stubEnv("AUDIT_TABLE_NAME", tables.names.audit);
    repository = (await import("../../src/features/data/repository")).appRepository as never;
  });

  it("keeps lookup records in step, and gives each value to one record", async () => {
    await repository.saveUser(person("u1", { authSubject: "sub-1" }));
    await expect(
      repository.saveUser(person("u2", { email: "U1@example.org" }))
    ).rejects.toMatchObject({ code: "EMAIL_TAKEN" });
    await expect(
      repository.saveUser(person("u2", { displayName: "name  U1" }))
    ).rejects.toMatchObject({ code: "DISPLAY_NAME_TAKEN" });
    // Refused as a whole.
    expect(await repository.findUserById("u2")).toBeUndefined();

    await repository.saveUser(person("u1", { authSubject: "sub-1", email: "new@example.org" }));
    expect(await tables.get("EMAIL#u1@example.org", "LOOKUP")).toBeUndefined();
    expect(await tables.get("EMAIL#new@example.org", "LOOKUP")).toMatchObject({ ownerId: "u1" });
    await repository.saveUser(person("u2", { email: "u1@example.org" }));
    expect(await repository.findUserById("u2")).toBeDefined();
  });

  it("finds people by any case of their email, sign-in, name and Slack member", async () => {
    await repository.saveUser(person("u3", { authSubject: "sub-3", slackUserId: "S3" }));

    for (const found of [
      repository.findUserByEmail(" U3@Example.org "),
      repository.findUserByAuthSubject("sub-3"),
      repository.findUserByDisplayName("name  U3"),
      repository.findUserBySlackId("S3")
    ]) {
      expect(await found).toMatchObject({ userId: "u3" });
    }
    await repository.deleteUser("u3");
    expect(await tables.get("SUB#sub-3", "LOOKUP")).toBeUndefined();
    expect(await repository.findUserByEmail("u3@example.org")).toBeUndefined();
  });

  it("gives up an event's address when it is archived", async () => {
    await repository.saveEvent(event("e1"));
    await expect(repository.saveEvent(event("e2"))).rejects.toMatchObject({
      code: "EVENT_SLUG_EXISTS"
    });
    await repository.saveEvent(event("e1", { archivedAt: at }));
    await repository.saveEvent(event("e2"));
    expect(await tables.get("SLUG#v1", "LOOKUP")).toMatchObject({ ownerId: "e2" });
  });

  it("queues a notification once for its dedupe key, however many ask at once", async () => {
    const results = await Promise.all(
      ["n1", "n2", "n3"].map((id) => repository.queueNotification(notification(id, "k")))
    );

    expect(results.filter(Boolean)).toHaveLength(1);
    expect(await repository.listNotificationsForUser("u1")).toHaveLength(1);
  });

  it("writes a task with its lookup, and drops its reminder key once it cannot be sent", async () => {
    await repository.saveTask(task("t1", { nextReminderAt: at }));
    expect(await tables.get("EVENT#e1", "TASK#t1")).toMatchObject({ DuePK: "REMIND" });
    expect(await repository.findTaskById("t1")).toMatchObject({ taskId: "t1" });

    await repository.saveTask(task("t1", { nextReminderAt: at, expiresAt: at }));
    expect((await tables.get("EVENT#e1", "TASK#t1"))!.DuePK).toBeUndefined();

    await repository.deleteTask("t1", "e1");
    expect(await tables.get("LOOKUP#TASK#t1", "META")).toBeUndefined();
  });

  it("keeps a proposal's history apart from the audit entry it came from", async () => {
    const entry: AuditEntry = {
      auditId: "a1",
      actorUserId: "u1",
      entityType: "Proposal",
      entityId: "p1",
      action: "update",
      before: { status: "new" },
      after: { status: "accepted" },
      timestamp: at
    };
    await repository.saveAudit(entry);

    expect(await tables.get("AUDIT#Proposal#p1", `${at}#a1`, tables.names.audit)).toMatchObject({
      ttl: Date.parse(at) / 1000 + 60 * 86400
    });
    expect(await tables.get("PROPOSAL_HISTORY#p1", `${at}#a1`)).toMatchObject({
      data: { status: "accepted" }
    });
    expect(await repository.listAudit("Proposal", "p1")).toEqual([entry]);
    expect(await repository.listProposalHistory("p1")).toMatchObject([{ status: "accepted" }]);
    await repository.deleteProposal("p1");
    expect(await tables.get("PROPOSAL_HISTORY#p1", `${at}#a1`)).toBeUndefined();
  });

  it("pages through the latest changes to anything, across months", async () => {
    const now = new Date();
    const lastMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 0));
    const times = [now, new Date(now.getTime() - 1), lastMonth].map((d) => d.toISOString());
    for (const [n, timestamp] of times.entries()) {
      await repository.saveAudit({
        auditId: `recent-${n}`,
        actorUserId: "u1",
        entityType: "Venue",
        entityId: `v${n}`,
        action: "create",
        timestamp
      });
    }

    const seen: string[] = [];
    let after: string | undefined;
    do {
      const page = await repository.listRecentAudit(2, after);
      seen.push(...page.entries.map((held) => held.auditId));
      after = page.next;
    } while (after);

    expect(seen.filter((id) => id.startsWith("recent-"))).toEqual([
      "recent-0",
      "recent-1",
      "recent-2"
    ]);
  });

  it("reads more records from the index than one batch holds, as they are now", async () => {
    for (let n = 0; n < 130; n += 1) {
      await repository.saveGrant({
        grantId: "org:organizer",
        userId: `g${n}`,
        kind: "org",
        role: "organizer",
        grantedAt: at,
        grantedBy: "system"
      });
    }

    expect(await repository.listAllGrants()).toHaveLength(130);
  });

  it("finds sessions of any event between two dates, including the last day", async () => {
    for (const [sessionId, date] of [
      ["early", "2026-05-01"],
      ["first", "2026-06-01"],
      ["last", "2026-06-07T23:00:00.000Z"],
      ["late", "2026-06-08"]
    ] as const) {
      await repository.saveSession({
        sessionId,
        eventId: `e-${sessionId}`,
        kind: "event",
        date,
        createdAt: at,
        createdBy: "system",
        updatedAt: at
      });
    }

    const found = await repository.listSessions({ from: "2026-06-01", to: "2026-06-07" });
    expect(found.map((session) => session.sessionId)).toEqual(["first", "last"]);
  });

  it("lets one run send a notification, and frees it if that run never finishes", async () => {
    const queued = notification("claim");
    await repository.saveNotification(queued);

    const claims = await Promise.all([1, 2, 3].map(() => repository.claimNotification(queued)));
    expect(claims.filter(Boolean)).toHaveLength(1);

    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.now() + 11 * 60 * 1000);
    expect(await repository.claimNotification(queued)).toMatchObject({ notificationId: "claim" });
    vi.useRealTimers();

    await repository.saveNotification({ ...queued, state: "sent" });
    expect(await repository.claimNotification(queued)).toBeUndefined();
    expect(
      (await repository.listQueuedNotifications()).map((entry) => entry.notificationId)
    ).not.toContain("claim");
  });

  it("reminds about a task only while it is as it was read", async () => {
    const due = task("t-due", { nextReminderAt: at, assigneeIds: ["u1"] });
    await repository.saveTask(due);
    const [found] = (await repository.listTasksNeedingReminder(at)).filter(
      (entry) => entry.taskId === "t-due"
    );
    await repository.saveTask({ ...due, status: "completed" });

    expect(await repository.queueNotification(notification("late", "late"), found!)).toBe(false);
    expect(await repository.saveTaskIfUnchanged({ ...found!, updatedAt: "x" }, found!)).toBe(false);
    expect(await repository.findTaskById("t-due")).toMatchObject({ status: "completed" });
    expect(await tables.get("USER#u1", "DEDUPE#email#late")).toBeUndefined();

    await repository.saveTask(due);
    expect(await repository.queueNotification(notification("soon", "late"), due)).toBe(true);
    await repository.retireReminder(due);
    expect((await tables.get("EVENT#e1", "TASK#t-due"))!.DuePK).toBeUndefined();
    expect(await repository.findTaskById("t-due")).toEqual(due);
  });

  it("finds what a person is part of, and removes it with them", async () => {
    await repository.saveUser(person("u4"));
    await repository.savePresenterOnEvent({ eventId: "e1", userId: "u4" } as never, "2026-07-01");
    await repository.saveEventRsvp({ eventId: "e1", userId: "u4" } as never);
    await repository.queueNotification({ ...notification("n4", "k4"), userId: "u4" });

    expect(await repository.listPresentationsForUser("u4")).toMatchObject([{ eventId: "e1" }]);
    await repository.deleteUser("u4");

    expect(await repository.listPresentationsForUser("u4")).toEqual([]);
    expect(await repository.listEventRsvps("e1")).toEqual([]);
    expect((await tables.all()).filter((item) => item.PK === "USER#u4")).toEqual([]);
  });
});
