import { foldName, proposalChangeFrom } from "../src/features/domain/records";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { syncActionTasks } from "../src/features/app/task-actions";
import type { AppRepository } from "../src/features/data/repository";
import { withAction } from "../src/features/domain/task-actions";
import type {
  AppRequestContext,
  AuditEntry,
  Grant,
  NotificationDelivery,
  Proposal,
  ProposalIntake,
  TaskRecord,
  User
} from "../src/features/domain/types";
import { createNotificationService } from "../src/features/notifications/service";
import { createProposalService, submissionLimits } from "../src/features/proposals/service";

const organizerGrant: Grant = {
  grantId: "org:organizer",
  userId: "user-1",
  kind: "org",
  role: "organizer",
  grantedAt: "2026-01-01T00:00:00.000Z",
  grantedBy: "system"
};

function person(overrides: Partial<User>): User {
  return {
    userId: "user-1",
    displayName: "Olive Organizer",
    email: "olive@example.org",
    status: "active",
    createdAt: "2026-01-01T00:00:00.000Z",
    createdBy: "system",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...overrides
  };
}

const organizer = { actor: person({}), grants: [organizerGrant] } as AppRequestContext;

const answers = {
  name: "Pat Proposer",
  email: "Pat@Example.org",
  phone: "(828) 555-0123",
  title: "Twenty kinds of moss",
  takeaway: "Moss is everywhere.",
  imagesDeadline: "yes",
  rehearsals: "need_dates"
};

function setup(...people: User[]) {
  const users = new Map([person({}), ...people].map((user) => [user.userId, user]));
  const proposals = new Map<string, Proposal>();
  const tasks = new Map<string, TaskRecord>();
  const notifications: NotificationDelivery[] = [];
  const audits: AuditEntry[] = [];
  const slots = new Map<string, number>();
  let intake: ProposalIntake | undefined;

  const repository = {
    listUsers: async () => [...users.values()],
    findUserByDisplayName: async (name: string) =>
      [...users.values()].find((user) => foldName(user.displayName) === foldName(name)),
    listProposalHistory: async (id: string) =>
      audits
        .flatMap((entry) => proposalChangeFrom(entry) ?? [])
        .filter((change) => change.proposalId === id),
    findUserById: async (id: string) => users.get(id),
    findUserByEmail: async (email: string) =>
      [...users.values()].find((user) => user.email?.toLowerCase() === email.toLowerCase()),
    saveUser: vi.fn(async (user: User) => void users.set(user.userId, user)),
    listGrantsForUser: async (id: string) => (id === "user-1" ? [organizerGrant] : []),
    listAllGrants: async () => [organizerGrant],
    listProposals: async () => [...proposals.values()],
    findProposal: async (id: string) => proposals.get(id),
    saveProposal: async (entry: Proposal) => void proposals.set(entry.proposalId, entry),
    listTasksForEvent: async (eventId: string) =>
      [...tasks.values()].filter((task) => task.eventId === eventId),
    saveTask: async (task: TaskRecord) => void tasks.set(task.taskId, task),
    saveAudit: async (entry: AuditEntry) => void audits.push(entry),
    listAudit: async (type: string, id: string) =>
      audits.filter((entry) => entry.entityType === type && entry.entityId === id),
    findTaskById: async (id: string) => tasks.get(id),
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
    listNotificationsForUser: async () => notifications,
    findProposalIntake: async () => intake,
    saveProposalIntake: async (next: ProposalIntake) => void (intake = next),
    // As the table's condition does.
    closeProposalIntake: async (next: ProposalIntake) => {
      if (intake && (!intake.open || intake.epoch !== next.epoch)) {
        return false;
      }
      intake = next;
      return true;
    },
    claimSlot: async (bucket: string, limit: number) => {
      const taken = slots.get(bucket) ?? 0;
      slots.set(bucket, Math.min(taken + 1, limit));
      return taken < limit;
    }
  } as unknown as AppRepository;

  return {
    repository,
    users,
    proposals,
    tasks,
    notifications,
    audits,
    service: createProposalService(repository, createNotificationService(repository))
  };
}

const onlyProposal = (state: ReturnType<typeof setup>) => [...state.proposals.values()][0]!;
const onlyTask = (state: ReturnType<typeof setup>) => [...state.tasks.values()][0]!;

describe("proposal submissions", () => {
  let state: ReturnType<typeof setup>;
  beforeEach(() => {
    state = setup();
  });

  it("makes a contact, a proposal and a claimable task, and tells organizers", async () => {
    await state.service.submit(answers, { ip: "203.0.113.5" });

    const proposal = onlyProposal(state);
    const contact = state.users.get(proposal.userId)!;
    expect(contact).toMatchObject({
      displayName: "Pat Proposer",
      email: "pat@example.org",
      phone: "+18285550123",
      status: "contact"
    });
    expect(proposal).toMatchObject({ status: "new", title: "Twenty kinds of moss" });

    const task = onlyTask(state);
    expect(proposal.taskId).toBe(task.taskId);
    expect(task).toMatchObject({
      eventId: "general",
      assignmentMode: "claimable",
      assigneeIds: [],
      eligibleRoles: ["organizer"]
    });
    expect(task.dueDate).toBeUndefined();
    // Not about the submitter, who would then count as having the task.
    expect(task.subjectUserId).toBeUndefined();
    expect(withAction(task)).toMatchObject({
      action: { href: `/proposals/${proposal.proposalId}`, performedBy: "organizer" }
    });

    expect(state.notifications).toEqual([
      expect.objectContaining({
        userId: "user-1",
        channel: "email",
        notificationType: "task_created",
        message: "New proposal to review from Pat Proposer: Twenty kinds of moss"
      })
    ]);
  });

  it("never changes the record of someone already known", async () => {
    const known = person({
      userId: "user-2",
      displayName: "Patricia",
      email: "pat@example.org",
      status: "deactivated",
      archivedAt: "2026-02-01T00:00:00.000Z"
    });
    state = setup(known);

    await state.service.submit(answers, {});

    expect(onlyProposal(state)).toMatchObject({ userId: "user-2", name: "Pat Proposer" });
    expect(state.repository.saveUser).not.toHaveBeenCalled();
    expect(state.users.get("user-2")).toEqual(known);
  });

  it("gives a new contact a display name nobody else has", async () => {
    await state.service.submit({ ...answers, name: "Olive Organizer" }, {});

    expect(state.users.get(onlyProposal(state).userId)?.displayName).toBe("Olive Organizer 2");
  });

  it.each([
    ["name", { name: "  " }],
    ["email", { email: "nonsense" }],
    ["phone", { phone: "call me" }],
    ["title", { title: "x".repeat(151) }],
    ["takeaway", { takeaway: undefined }],
    ["topic", { topic: ["a"] }],
    ["choice", { rehearsals: "perhaps" }],
    ["source", { heardFrom: "radio" }]
  ])("refuses a bad %s", async (_field, change) => {
    await expect(state.service.submit({ ...answers, ...change }, {})).rejects.toMatchObject({
      statusCode: 400
    });
    expect(state.proposals.size).toBe(0);
  });

  it("quietly drops whatever fills the hidden field", async () => {
    await state.service.submit({ ...answers, leaveBlank: "https://spam.example" }, {});

    expect(state.proposals.size + state.tasks.size + state.notifications.length).toBe(0);
    expect(state.repository.saveUser).not.toHaveBeenCalled();
  });

  it("holds one address to a limit without closing the form", async () => {
    for (let n = 0; n < submissionLimits.perAddressPerHour; n += 1) {
      await state.service.submit(answers, { ip: "203.0.113.5" });
    }
    await expect(state.service.submit(answers, { ip: "203.0.113.5" })).rejects.toMatchObject({
      statusCode: 429
    });
    await expect(state.service.isOpen()).resolves.toBe(true);
  });
});

describe("closing the form", () => {
  const from = (n: number) => ({ ip: `198.51.100.${n}` });

  async function fill(state: ReturnType<typeof setup>) {
    for (let n = 0; n < submissionLimits.perHour; n += 1) {
      await state.service.submit(answers, from(n));
    }
  }
  const closedNotices = (state: ReturnType<typeof setup>) =>
    state.notifications.filter((entry) => entry.notificationType === "proposals_closed");

  it("closes itself once past the limit on everyone, and tells organizers once", async () => {
    const state = setup();
    await fill(state);
    await expect(state.service.isOpen()).resolves.toBe(true);

    const results = await Promise.allSettled(
      [100, 101, 102].map((n) => state.service.submit(answers, from(n)))
    );

    for (const result of results) {
      expect(result).toMatchObject({ reason: { code: "PROPOSALS_CLOSED" } });
    }
    await expect(state.service.isOpen()).resolves.toBe(false);
    expect(closedNotices(state)).toHaveLength(1);
    expect(state.audits.filter((entry) => entry.entityType === "ProposalIntake")).toHaveLength(1);
    await expect(state.service.getIntake(organizer)).resolves.toMatchObject({
      intake: { open: false, reason: "hourly_limit" }
    });
  });

  it("refuses everything while closed, and starts counting afresh on reopening", async () => {
    const state = setup();
    await fill(state);
    await expect(state.service.submit(answers, from(100))).rejects.toMatchObject({
      statusCode: 503
    });
    vi.mocked(state.repository.saveUser).mockClear();
    await expect(state.service.submit({}, from(101))).rejects.toMatchObject({
      code: "PROPOSALS_CLOSED"
    });
    expect(state.repository.saveUser).not.toHaveBeenCalled();

    await state.service.setIntake(organizer, { open: true });
    await state.service.submit(answers, from(102));

    expect(state.proposals.size).toBe(submissionLimits.perHour + 1);
    await expect(state.service.isOpen()).resolves.toBe(true);
  });

  it("is closed and reopened by organizers only, and audited", async () => {
    const state = setup();
    const nobody = { actor: person({ userId: "user-9" }), grants: [] } as unknown;

    await expect(
      state.service.setIntake(nobody as AppRequestContext, { open: false })
    ).rejects.toMatchObject({ statusCode: 403 });
    await expect(state.service.getIntake(nobody as AppRequestContext)).rejects.toMatchObject({
      statusCode: 403
    });
    await expect(state.service.setIntake(organizer, {})).rejects.toMatchObject({
      statusCode: 400
    });

    const closed = await state.service.setIntake(organizer, { open: false });
    expect(closed.intake).toMatchObject({
      open: false,
      reason: "organizer",
      changedByName: "Olive Organizer"
    });
    await state.service.setIntake(organizer, { open: true });

    expect(state.audits.map((entry) => entry.action)).toEqual(["close", "reopen"]);
  });
});

describe("reviewing proposals", () => {
  it("is for organizers", async () => {
    const { service } = setup();
    const presenter = { actor: person({ userId: "user-9" }), grants: [] } as unknown;

    for (const call of [
      () => service.list(presenter as AppRequestContext, {}),
      () => service.get(presenter as AppRequestContext, "proposal-1"),
      () => service.patch(presenter as AppRequestContext, "proposal-1", {})
    ]) {
      await expect(call()).rejects.toMatchObject({ statusCode: 403 });
    }
  });

  it("completes the task once the status leaves New, and reopens it on return", async () => {
    const state = setup();
    await state.service.submit(answers, {});
    const { proposalId, userId } = onlyProposal(state);

    await state.service.patch(organizer, proposalId, { status: "in_conversation" });
    expect(onlyTask(state)).toMatchObject({ status: "completed", completedBy: "user-1" });

    await state.service.patch(organizer, proposalId, { status: "new" });
    expect(onlyTask(state).status).toBe("open");

    const { proposals } = await state.service.list(organizer, { userId });
    expect(proposals[0]?.contact).toMatchObject({ displayName: "Pat Proposer" });
    expect((await state.service.list(organizer, { userId: "someone" })).proposals).toEqual([]);
    await expect(
      state.service.patch(organizer, proposalId, { status: "maybe" })
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("records who takes it on, and tells the history by name", async () => {
    const state = setup(person({ userId: "user-2", displayName: "Sam Second" }));
    await state.service.submit(answers, {});
    const { proposalId } = onlyProposal(state);

    await state.service.patch(organizer, proposalId, { status: "in_conversation" });
    expect(onlyTask(state)).toMatchObject({ status: "completed", assigneeIds: ["user-1"] });

    const { proposal, history } = await state.service.get(organizer, proposalId);
    expect(proposal.handledBy).toEqual([{ userId: "user-1", displayName: "Olive Organizer" }]);
    expect(history).toEqual(
      expect.arrayContaining([
        { at: expect.any(String), by: "Olive Organizer", status: "in_conversation" },
        {
          at: expect.any(String),
          by: "Olive Organizer",
          assignees: ["Olive Organizer"],
          tookItOn: true
        }
      ])
    );
    // Nothing of the audit log beyond that.
    expect(history).toHaveLength(2);
  });

  it("leaves it with whoever already has it", async () => {
    const state = setup();
    await state.service.submit(answers, {});
    const task = onlyTask(state);
    state.tasks.set(task.taskId, { ...task, assigneeIds: ["user-2"] });

    await state.service.patch(organizer, onlyProposal(state).proposalId, {
      status: "in_conversation"
    });

    expect(onlyTask(state).assigneeIds).toEqual(["user-2"]);
  });

  it("leaves a dismissed task dismissed", async () => {
    const state = setup();
    await state.service.submit(answers, {});
    const task = onlyTask(state);
    state.tasks.set(task.taskId, { ...task, status: "dismissed" });

    await state.service.patch(organizer, onlyProposal(state).proposalId, { status: "declined" });

    expect(onlyTask(state).status).toBe("dismissed");
    // The rule itself, called as any other save would.
    await syncActionTasks({
      repository: state.repository,
      actorUserId: "user-1",
      eventId: "general",
      type: "review_proposal",
      facts: {}
    });
    expect(onlyTask(state).status).toBe("dismissed");
  });

  it("records whoever moves a proposal on, whatever they move it to", async () => {
    const state = setup();
    await state.service.submit(answers, {});

    await state.service.patch(organizer, onlyProposal(state).proposalId, { status: "declined" });

    expect(onlyTask(state).assigneeIds).toEqual(["user-1"]);
  });
});
