import { describe, expect, it, vi } from "vitest";
import type { AppRepository } from "../src/features/data/repository";
import {
  eventOccasion,
  shift,
  venueInstant,
  type TaskTrigger
} from "../src/features/domain/task-triggers";
import type {
  AppRequestContext,
  AuditEntry,
  EventRecord,
  Grant,
  NotificationDelivery,
  PresenterOnEvent,
  SessionRecord,
  TaskRecord,
  User
} from "../src/features/domain/types";
import { createNotificationService } from "../src/features/notifications/service";
import { fireTaskTriggers } from "../src/features/task-triggers/firing";
import { followTriggeredTasks } from "../src/features/task-triggers/follow";
import { createTaskTriggerService } from "../src/features/task-triggers/service";
import type { TaskTriggerStore, TriggerFiring } from "../src/features/task-triggers/store";

const LONG_AGO = "2026-01-01T00:00:00.000Z";

function person(userId: string, overrides: Partial<User> = {}): User {
  return {
    userId,
    displayName: userId,
    email: `${userId}@example.org`,
    status: "active",
    createdAt: LONG_AGO,
    createdBy: "system",
    updatedAt: LONG_AGO,
    ...overrides
  };
}

const organizerGrant: Grant = {
  grantId: "org:organizer",
  userId: "olive",
  kind: "org",
  role: "organizer",
  grantedAt: LONG_AGO,
  grantedBy: "system"
};

const organizer = { actor: person("olive"), grants: [organizerGrant] } as AppRequestContext;
const presenterContext = {
  actor: person("pat"),
  grants: [{ ...organizerGrant, userId: "pat", kind: "event", role: "presenter", eventId: "e1" }]
} as AppRequestContext;

// 7:30pm on 20 May in Asheville.
const night: EventRecord = {
  eventId: "e1",
  slug: "v1",
  name: "Vol. 1",
  isVolume: true,
  date: "2026-05-20T12:00:00.000Z",
  venueName: "The Hall",
  eventStartTime: "19:30",
  eventEndTime: "21:30",
  status: "planned",
  createdAt: "2026-03-01T00:00:00.000Z",
  createdBy: "olive",
  updatedAt: LONG_AGO
};

const rehearsal: SessionRecord = {
  sessionId: "s1",
  eventId: "e1",
  kind: "rehearsal_1",
  date: "2026-05-10T22:00:00.000Z",
  startTime: "18:00",
  createdAt: "2026-04-01T12:00:00.000Z",
  createdBy: "olive",
  updatedAt: LONG_AGO
};

function presenter(userId: string, pipelineStatus = "confirmed"): PresenterOnEvent {
  return {
    eventId: "e1",
    userId,
    pipelineStatus: pipelineStatus as PresenterOnEvent["pipelineStatus"],
    createdAt: LONG_AGO,
    createdBy: "olive",
    updatedAt: LONG_AGO
  };
}

function trigger(overrides: Partial<TaskTrigger> = {}): TaskTrigger {
  return {
    triggerId: "t1",
    title: "Finalize slides",
    when: { type: "before_event", offset: { amount: 5, unit: "days" } },
    due: { relativeTo: "before", amount: 2, unit: "days" },
    audience: { kind: "claimable" },
    enabled: true,
    activeSince: LONG_AGO,
    createdAt: LONG_AGO,
    createdBy: "olive",
    updatedAt: LONG_AGO,
    ...overrides
  };
}

function setup(
  input: {
    triggers?: TaskTrigger[];
    events?: EventRecord[];
    sessions?: SessionRecord[];
    presenters?: PresenterOnEvent[];
    users?: User[];
  } = {}
) {
  const triggers = new Map((input.triggers ?? [trigger()]).map((t) => [t.triggerId, t]));
  const events = input.events ?? [{ ...night }];
  const sessions = input.sessions ?? [{ ...rehearsal }];
  const presenters = input.presenters ?? [];
  const grants = [organizerGrant];
  const users = new Map(
    [person("olive"), ...(input.users ?? [])].map((user) => [user.userId, user])
  );
  const tasks = new Map<string, TaskRecord>();
  const firings = new Map<string, TriggerFiring>();
  const markers = new Set<string>();
  const notifications: NotificationDelivery[] = [];
  const audits: AuditEntry[] = [];

  const repository = {
    listEvents: async () => events,
    listSessions: async () => sessions,
    listSessionsForEvent: async (id: string) => sessions.filter((s) => s.eventId === id),
    listPresentersForEvent: async (id: string) => presenters.filter((p) => p.eventId === id),
    findUserById: async (id: string) => users.get(id),
    listUsers: async () => [...users.values()],
    listGrantsForUser: async () => [],
    listAllGrants: async () => grants,
    listTasksForEvent: async (id: string) => [...tasks.values()].filter((t) => t.eventId === id),
    saveTask: async (task: TaskRecord) => void tasks.set(task.taskId, task),
    saveAudit: async (entry: AuditEntry) => void audits.push(entry),
    saveNotification: async (entry: NotificationDelivery) => void notifications.push(entry),
    saveTaskIfUnchanged: async () => true,
    retireReminder: async () => {},
    queueNotification: async (entry: NotificationDelivery) => {
      const told = notifications.some(
        (held) =>
          held.userId === entry.userId &&
          held.channel === entry.channel &&
          held.dedupeKey === entry.dedupeKey
      );
      if (entry.dedupeKey && told) {
        return false;
      }
      notifications.push(entry);
      return true;
    },
    listNotificationsForUser: async () => [],
    listTaskTriggers: async () => [...triggers.values()],
    findTaskTrigger: async (id: string) => triggers.get(id),
    saveTaskTrigger: async (entry: TaskTrigger) => void triggers.set(entry.triggerId, entry),
    deleteTaskTrigger: async (id: string) => void triggers.delete(id),
    findTriggerFiring: async (id: string, key: string) => firings.get(`${id}/${key}`),
    startTriggerFiring: async (firing: TriggerFiring) => {
      const key = `${firing.triggerId}/${firing.occasionKey}`;
      if (firings.has(key)) {
        return false;
      }
      firings.set(key, firing);
      return true;
    },
    finishTriggerFiring: async (firing: TriggerFiring) =>
      void firings.set(`${firing.triggerId}/${firing.occasionKey}`, { ...firing, done: true }),
    listTriggeredSlots: async (id: string, key: string) =>
      [...markers]
        .filter((marker) => marker.startsWith(`${id}/${key}/`))
        .map((marker) => marker.slice(`${id}/${key}/`.length)),
    createTriggeredTask: vi.fn(async (task: TaskRecord, key: string, slot: string) => {
      const marker = `${task.trigger!.triggerId}/${key}/${slot}`;
      if (markers.has(marker)) {
        return false;
      }
      markers.add(marker);
      tasks.set(task.taskId, task);
      return true;
    })
  };
  const store = repository as unknown as AppRepository & TaskTriggerStore;
  const notify = createNotificationService(store);

  return {
    repository,
    store,
    events,
    sessions,
    presenters,
    users,
    grants,
    triggers,
    tasks,
    notifications,
    audits,
    service: createTaskTriggerService(store),
    run: (now: string) => {
      vi.useFakeTimers({ now: new Date(now) });
      return fireTaskTriggers(store, notify, now).finally(() => vi.useRealTimers());
    },
    made: () => [...tasks.values()]
  };
}

// Five days before the night, just after its start time.
const FIVE_DAYS_BEFORE = "2026-05-15T23:31:00.000Z";

describe("venue time", () => {
  it("reads event times as Asheville's, on either side of daylight saving", () => {
    expect(new Date(venueInstant("2026-01-20", "19:30")).toISOString()).toBe(
      "2026-01-21T00:30:00.000Z"
    );
    expect(new Date(eventOccasion(night).start).toISOString()).toBe("2026-05-20T23:30:00.000Z");
  });

  it("keeps the clock time when counting days across a change, and elapsed time for hours", () => {
    // Clocks went forward on 8 March 2026.
    const start = venueInstant("2026-03-10", "19:30");
    expect(new Date(shift(start, { amount: 5, unit: "days" }, -1)).toISOString()).toBe(
      "2026-03-06T00:30:00.000Z"
    );
    expect(new Date(shift(start, { amount: 120, unit: "hours" }, -1)).toISOString()).toBe(
      "2026-03-05T23:30:00.000Z"
    );
  });
});

describe("firing", () => {
  it("makes a claimable task before an event, due relative to the event, once", async () => {
    const t = setup();

    await t.run("2026-05-15T23:29:00.000Z");
    expect(t.made()).toEqual([]);

    await t.run(FIVE_DAYS_BEFORE);
    expect(t.made()).toMatchObject([
      {
        title: "Finalize slides",
        eventId: "e1",
        assignmentMode: "claimable",
        assigneeIds: [],
        dueDate: "2026-05-18T23:30:00.000Z",
        expiresAt: "2026-05-21T12:00:00.000Z",
        status: "open"
      }
    ]);
    expect(t.notifications).toMatchObject([{ userId: "olive", notificationType: "task_created" }]);
    expect(t.audits).toMatchObject([{ actorUserId: "system", action: "create" }]);

    await t.run("2026-05-15T23:36:00.000Z");
    expect(t.made()).toHaveLength(1);
    expect(t.notifications).toHaveLength(1);
  });

  it("makes one task when runs overlap", async () => {
    const t = setup();
    vi.useFakeTimers({ now: new Date(FIVE_DAYS_BEFORE) });
    await Promise.all([fireTaskTriggers(t.store), fireTaskTriggers(t.store)]);
    vi.useRealTimers();

    expect(t.made()).toHaveLength(1);
  });

  it("does not bring back a task that was deleted", async () => {
    const t = setup();
    await t.run(FIVE_DAYS_BEFORE);
    t.tasks.clear();

    await t.run("2026-05-15T23:36:00.000Z");
    expect(t.made()).toEqual([]);
  });

  it("finishes a fan-out that failed part way, without repeating what was made", async () => {
    const t = setup({
      triggers: [trigger({ audience: { kind: "presenters" } })],
      presenters: [presenter("pat"), presenter("quinn")],
      users: [person("pat"), person("quinn")]
    });
    const create = t.repository.createTriggeredTask.getMockImplementation()!;
    t.repository.createTriggeredTask
      .mockImplementationOnce(create)
      .mockRejectedValueOnce(new Error("throttled"));
    const error = vi.spyOn(console, "error").mockImplementation(() => {});

    await t.run(FIVE_DAYS_BEFORE);
    expect(t.made()).toHaveLength(1);
    await t.run("2026-05-15T23:36:00.000Z");
    expect(t.made().map((task) => task.subjectUserId)).toEqual(["pat", "quinn"]);
    expect(t.notifications).toHaveLength(2);
    error.mockRestore();
  });

  it("gives each presenter confirmed at that moment their own task", async () => {
    const t = setup({
      triggers: [trigger({ audience: { kind: "presenters" } })],
      presenters: [
        presenter("pat"),
        presenter("gone"),
        presenter("contact"),
        presenter("maybe", "invited")
      ],
      users: [
        person("pat"),
        person("gone", { status: "deactivated" }),
        person("contact", { status: "contact" }),
        person("maybe"),
        person("late")
      ]
    });
    await t.run(FIVE_DAYS_BEFORE);

    expect(t.made()).toMatchObject([
      {
        subjectUserId: "pat",
        assigneeIds: ["pat"],
        eligibleRoles: ["presenter"],
        visibility: "subject_and_organizers"
      }
    ]);
    expect(t.notifications).toMatchObject([{ userId: "pat", notificationType: "task_assigned" }]);
  });

  it("gives those who join later theirs, once, until the event is over", async () => {
    const t = setup({
      triggers: [
        trigger({
          audience: { kind: "presenters" },
          due: { relativeTo: "before", amount: 2, unit: "days" }
        })
      ],
      presenters: [presenter("pat")],
      users: [person("pat"), person("late"), person("later")]
    });
    await t.run(FIVE_DAYS_BEFORE);
    t.presenters.push(presenter("late"));
    await t.run("2026-05-19T14:00:00.000Z");
    expect(t.made().map((task) => task.subjectUserId)).toEqual(["pat", "late"]);
    // Already overdue, and said so rather than moved.
    expect(t.made()[1]!.dueDate).toBe("2026-05-18T23:30:00.000Z");

    t.tasks.clear();
    await t.run("2026-05-19T14:05:00.000Z");
    expect(t.made()).toEqual([]);

    t.presenters.push(presenter("later"));
    await t.run("2026-05-21T02:00:00.000Z");
    expect(t.made()).toEqual([]);
  });

  it("counts a due date after creation from each person's own task", async () => {
    const t = setup({
      triggers: [
        trigger({
          when: { type: "event_created" },
          due: { relativeTo: "firing", amount: 3, unit: "days" },
          audience: { kind: "presenters" }
        })
      ],
      presenters: [],
      users: [person("pat")]
    });
    await t.run("2026-04-01T14:00:00.000Z");
    t.presenters.push(presenter("pat"));
    await t.run("2026-04-10T14:00:00.000Z");

    expect(t.made()).toMatchObject([{ dueDate: "2026-04-13T14:00:00.000Z" }]);
  });

  it("gives each active organizer their own task, including a new one", async () => {
    const t = setup({
      triggers: [trigger({ audience: { kind: "organizers" } })],
      users: [person("ann"), person("gone", { status: "deactivated" }), person("pat")]
    });
    t.grants.push(
      { ...organizerGrant, userId: "ann", role: "admin" },
      { ...organizerGrant, userId: "gone" }
    );
    await t.run(FIVE_DAYS_BEFORE);
    expect(t.made()).toMatchObject([
      { assigneeIds: ["olive"], assignmentMode: "assigned", trigger: { oneEach: true } },
      { assigneeIds: ["ann"] }
    ]);
    expect(t.made()[0]!.subjectUserId).toBeUndefined();

    t.grants.push({ ...organizerGrant, userId: "pat" });
    await t.run("2026-05-16T23:00:00.000Z");
    expect(t.made()).toHaveLength(3);
    expect(t.notifications.map((entry) => entry.userId)).toEqual(["olive", "ann", "pat"]);
  });

  it("adds nothing for a changed audience, or once paused", async () => {
    const t = setup({ users: [person("ann")] });
    await t.run(FIVE_DAYS_BEFORE);
    t.grants.push({ ...organizerGrant, userId: "ann" });
    t.triggers.set("t1", trigger({ audience: { kind: "organizers" } }));
    await t.run("2026-05-16T23:00:00.000Z");
    expect(t.made()).toHaveLength(1);

    const paused = setup({
      triggers: [trigger({ audience: { kind: "organizers" } })],
      users: [person("ann")]
    });
    await paused.run(FIVE_DAYS_BEFORE);
    paused.triggers.set("t1", trigger({ audience: { kind: "organizers" }, enabled: false }));
    paused.grants.push({ ...organizerGrant, userId: "ann" });
    await paused.run("2026-05-16T23:00:00.000Z");
    expect(paused.made()).toHaveLength(1);
  });

  it("drops inactive assignees, and leaves the task claimable if none remain", async () => {
    const t = setup({
      triggers: [
        trigger({ audience: { kind: "assigned", assigneeIds: ["gone", "olive", "deleted"] } }),
        trigger({ triggerId: "t2", audience: { kind: "assigned", assigneeIds: ["gone"] } })
      ],
      users: [person("gone", { status: "deactivated" })]
    });
    await t.run(FIVE_DAYS_BEFORE);

    expect(t.made()).toMatchObject([
      { assigneeIds: ["olive"], assignmentMode: "assigned" },
      { assigneeIds: [], assignmentMode: "claimable" }
    ]);
  });

  it("fires when an event is created, due after the task is made", async () => {
    const t = setup({
      triggers: [
        trigger({
          when: { type: "event_created" },
          due: { relativeTo: "firing", amount: 3, unit: "days" }
        })
      ],
      events: [{ ...night, createdAt: "2026-04-01T14:00:00.000Z" }]
    });
    await t.run("2026-04-01T14:03:00.000Z");

    expect(t.made()).toMatchObject([{ dueDate: "2026-04-04T14:03:00.000Z", expiresAt: undefined }]);
  });

  it("makes a late task overdue rather than skip it or move its due date", async () => {
    const t = setup({
      triggers: [
        trigger({
          when: { type: "before_event", offset: { amount: 30, unit: "days" } },
          due: { relativeTo: "before", amount: 20, unit: "days" },
          // Turned on long after the moment.
          activeSince: "2026-05-10T00:00:00.000Z"
        })
      ],
      events: [{ ...night, createdAt: "2026-05-10T12:00:00.000Z" }]
    });
    await t.run("2026-05-10T12:03:00.000Z");

    expect(t.made()).toMatchObject([{ dueDate: "2026-04-30T23:30:00.000Z" }]);
  });

  it("fires for rehearsals, and only those, with that event's presenters", async () => {
    const t = setup({
      triggers: [
        trigger({
          when: { type: "rehearsal_scheduled" },
          due: undefined,
          audience: { kind: "presenters" }
        }),
        trigger({
          triggerId: "t2",
          when: { type: "before_rehearsal", offset: { amount: 2, unit: "hours" } },
          due: { relativeTo: "before", amount: 1, unit: "hours" }
        })
      ],
      sessions: [{ ...rehearsal }, { ...rehearsal, sessionId: "s2", kind: "debrief" }],
      presenters: [presenter("pat")],
      users: [person("pat")]
    });

    await t.run("2026-04-01T12:01:00.000Z");
    expect(t.made()).toMatchObject([
      { subjectUserId: "pat", dueDate: undefined, trigger: { sessionId: "s1" } }
    ]);

    // 6pm on 10 May is 22:00 UTC.
    await t.run("2026-05-10T20:00:00.000Z");
    expect(t.made()[1]).toMatchObject({ dueDate: "2026-05-10T21:00:00.000Z" });
    expect(t.made()).toHaveLength(2);
  });

  it("fires a given time after an event or rehearsal ends", async () => {
    const t = setup({
      triggers: [
        trigger({
          title: "Send out rehearsal notes",
          when: { type: "after_rehearsal", offset: { amount: 0, unit: "hours" } },
          due: undefined
        }),
        trigger({
          triggerId: "t2",
          when: { type: "after_event", offset: { amount: 2, unit: "days" } },
          due: { relativeTo: "after", amount: 3, unit: "days" }
        })
      ],
      events: [{ ...night, status: "completed" }],
      sessions: [{ ...rehearsal, startTime: "18:30", endTime: "20:30" }]
    });

    await t.run("2026-05-11T00:29:00.000Z");
    expect(t.made()).toEqual([]);
    await t.run("2026-05-11T00:31:00.000Z");
    expect(t.made()).toMatchObject([
      { title: "Send out rehearsal notes", assignmentMode: "claimable", expiresAt: undefined }
    ]);
    expect(t.notifications).toMatchObject([{ notificationType: "task_created" }]);

    await t.run("2026-05-23T01:31:00.000Z");
    expect(t.made()[1]).toMatchObject({ dueDate: "2026-05-24T01:30:00.000Z" });
  });

  it("never fires an after trigger for moments before it was turned on", async () => {
    const after = { type: "after_event", offset: { amount: 0, unit: "hours" } } as const;
    const t = setup({
      triggers: [trigger({ when: after, activeSince: "2026-05-21T01:30:30.000Z" })]
    });
    await t.run("2026-05-21T01:31:00.000Z");

    expect(t.made()).toEqual([]);
  });

  it("makes up a missed run after an event only within a day", async () => {
    const after = { type: "after_event", offset: { amount: 0, unit: "hours" } } as const;
    const recent = setup({ triggers: [trigger({ when: after, due: undefined })] });
    await recent.run("2026-05-22T01:00:00.000Z");
    expect(recent.made()).toHaveLength(1);

    const stale = setup({ triggers: [trigger({ when: after, due: undefined })] });
    await stale.run("2026-05-22T02:00:00.000Z");
    expect(stale.made()).toEqual([]);
  });

  it("ignores events and rehearsals entered after they were over, as imports are", async () => {
    const zero = { amount: 0, unit: "hours" } as const;
    const types = ["event_created", "rehearsal_scheduled"] as const;
    const t = setup({
      triggers: [
        ...types.map((type) => trigger({ triggerId: type, when: { type }, due: undefined })),
        trigger({ triggerId: "a", when: { type: "after_event", offset: zero }, due: undefined }),
        trigger({
          triggerId: "b",
          when: { type: "after_rehearsal", offset: { amount: 30, unit: "days" } },
          due: undefined
        }),
        trigger({
          triggerId: "c",
          when: { type: "before_rehearsal", offset: { amount: 1, unit: "hours" } },
          due: undefined
        })
      ],
      events: [{ ...night, createdAt: "2026-06-09T22:00:00.000Z" }],
      sessions: [{ ...rehearsal, createdAt: "2026-06-09T22:00:00.000Z" }]
    });
    await t.run("2026-06-09T22:01:00.000Z");

    expect(t.made()).toEqual([]);
  });

  it("skips paused triggers, and cancelled and archived events", async () => {
    for (const t of [
      setup({ triggers: [trigger({ enabled: false })] }),
      setup({ events: [{ ...night, status: "cancelled" }] }),
      setup({ events: [{ ...night, archivedAt: LONG_AGO }] })
    ]) {
      await t.run(FIVE_DAYS_BEFORE);
      expect(t.made()).toEqual([]);
    }
  });

  it("moves with an event rescheduled before it fires", async () => {
    const t = setup();
    t.events[0] = { ...night, date: "2026-05-27T12:00:00.000Z" };

    await t.run(FIVE_DAYS_BEFORE);
    expect(t.made()).toEqual([]);
    await t.run("2026-05-22T23:31:00.000Z");
    expect(t.made()).toHaveLength(1);
  });
});

describe("after firing", () => {
  const moved = { ...night, date: "2026-05-27T12:00:00.000Z" };

  it("moves due and expiry dates with the event, without firing again", async () => {
    const t = setup();
    await t.run(FIVE_DAYS_BEFORE);
    t.events[0] = moved;
    await followTriggeredTasks(t.store, "olive", moved);

    expect(t.made()).toMatchObject([
      { dueDate: "2026-05-25T23:30:00.000Z", expiresAt: "2026-05-28T12:00:00.000Z" }
    ]);
    await t.run("2026-05-22T23:31:00.000Z");
    expect(t.made()).toHaveLength(1);
  });

  it("leaves a due date changed by hand", async () => {
    const t = setup();
    await t.run(FIVE_DAYS_BEFORE);
    const [task] = t.made();
    t.tasks.set(task!.taskId, { ...task!, dueDate: "2026-05-17T12:00:00.000Z" });
    await followTriggeredTasks(t.store, "olive", moved);

    expect(t.made()[0]!.dueDate).toBe("2026-05-17T12:00:00.000Z");
  });

  it("dismisses the tasks of a rehearsal that is removed", async () => {
    const t = setup({
      triggers: [trigger({ when: { type: "rehearsal_scheduled" }, due: undefined })]
    });
    await t.run("2026-04-01T12:01:00.000Z");
    t.sessions.length = 0;
    await followTriggeredTasks(t.store, "olive", night);

    expect(t.made()).toMatchObject([{ status: "dismissed" }]);
  });
});

describe("managing triggered tasks", () => {
  const body = {
    title: "Book the food truck",
    when: { type: "before_event", offset: { amount: 5, unit: "days" } },
    due: { relativeTo: "before", amount: 2, unit: "days" },
    audience: { kind: "claimable" }
  };

  it("is for organizers only", async () => {
    const { service } = setup();
    for (const attempt of [
      () => service.list(presenterContext),
      () => service.create(presenterContext, body),
      () => service.patch(presenterContext, "t1", { enabled: false }),
      () => service.remove(presenterContext, "t1")
    ]) {
      await expect(attempt()).rejects.toMatchObject({ statusCode: 403 });
    }
  });

  it("creates, pauses, resumes and deletes, with an audit trail", async () => {
    const t = setup({ triggers: [] });
    const { trigger: created } = await t.service.create(organizer, body);
    expect(created).toMatchObject({ enabled: true, createdBy: "olive" });

    await t.service.patch(organizer, created.triggerId, { title: "Book a food truck" });
    // The same timing sent back, as the form does, is not a retiming.
    const { trigger: edited } = await t.service.patch(organizer, created.triggerId, {
      when: { offset: { unit: "days", amount: 5 }, type: "before_event" }
    });
    expect(edited.activeSince).toBe(created.activeSince);

    await t.service.patch(organizer, created.triggerId, { enabled: false });
    vi.useFakeTimers({ now: new Date("2099-01-01T00:00:00.000Z") });
    const { trigger: resumed } = await t.service.patch(organizer, created.triggerId, {
      enabled: true
    });
    vi.useRealTimers();
    expect(resumed.activeSince).toBe("2099-01-01T00:00:00.000Z");

    await t.service.remove(organizer, created.triggerId);
    expect((await t.service.list(organizer)).triggers).toEqual([]);
    expect(t.audits.map((entry) => entry.action)).toEqual([
      "create",
      "update",
      "update",
      "pause",
      "resume",
      "delete"
    ]);
  });

  it("refuses a due date before the task would be made, and other bad input", async () => {
    const { service } = setup({ users: [person("gone", { status: "deactivated" })] });
    for (const change of [
      { due: { relativeTo: "before", amount: 6, unit: "days" } },
      { due: { relativeTo: "before", amount: 121, unit: "hours" } },
      { due: { relativeTo: "firing", amount: 1, unit: "days" } },
      { when: { type: "after_event" } },
      {
        when: { type: "after_event", offset: { amount: 2, unit: "days" } },
        due: { relativeTo: "after", amount: 1, unit: "days" }
      },
      { when: { type: "before_event" } },
      { when: { type: "before_event", offset: { amount: 0, unit: "days" } } },
      { audience: { kind: "assigned", assigneeIds: [] } },
      { audience: { kind: "assigned", assigneeIds: ["gone"] } },
      { title: " " }
    ]) {
      await expect(service.create(organizer, { ...body, ...change })).rejects.toMatchObject({
        statusCode: 400
      });
    }
  });

  it("lets an assignee who has since left stay on an edited trigger", async () => {
    const t = setup({
      triggers: [trigger({ audience: { kind: "assigned", assigneeIds: ["gone"] } })],
      users: [person("gone", { status: "deactivated" })]
    });

    await expect(
      t.service.patch(organizer, "t1", {
        title: "New",
        audience: { kind: "assigned", assigneeIds: ["gone", "olive"] }
      })
    ).resolves.toMatchObject({ ok: true });
  });
});
