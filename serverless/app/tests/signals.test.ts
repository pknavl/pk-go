import { beforeEach, describe, expect, it, vi } from "vitest";
import { signalChanges, type Change, type Signal } from "../src/features/realtime/signals";

const grant = (userId: string, role: string, eventId?: string) => ({
  userId,
  grantId: `${role}:${eventId ?? ""}`,
  kind: eventId ? "event" : "org",
  role,
  eventId,
  grantedAt: "2026-01-01T00:00:00.000Z",
  grantedBy: "system"
});

const listed = (entityType: string, SK: string, data: object) => ({
  PK: "EVENT#e1",
  SK,
  TypePK: "TYPE",
  entityType,
  data
});

const task = (overrides: object = {}) =>
  listed("Task", "TASK#t1", {
    taskId: "t1",
    eventId: "e1",
    assigneeIds: ["organizer"],
    eligibleRoles: ["organizer"],
    visibility: "eligible_and_organizers",
    ...overrides
  });

const presenterRecord = {
  eventId: "e1",
  userId: "presenter",
  pipelineStatus: "confirmed",
  presentationId: "p1"
};

let users: Record<string, object>;
let sent: Map<string, Signal>;
let open: Record<string, { connectionId: string; connectedAt?: string }[]>;

const repository = {
  listAllGrants: vi.fn(async () => [
    grant("organizer", "organizer"),
    grant("presenter", "presenter", "e1"),
    grant("stranger", "presenter", "e2"),
    { ...grant("lapsed", "organizer"), expiresAt: "2026-01-02T00:00:00.000Z" }
  ]),
  listPresentersForEvent: vi.fn(async () => [presenterRecord]),
  findUserById: vi.fn(async (userId: string) => users[userId])
};

async function signal(...changes: Change[]) {
  await signalChanges(
    repository as never,
    {
      list: async (userId) => open[userId] ?? [],
      send: async (userId, _connectionId, message) => {
        sent.set(userId, message);
        return true;
      }
    },
    changes
  );
}

describe("signals", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sent = new Map();
    const everyone = ["organizer", "presenter", "stranger", "lapsed"];
    users = Object.fromEntries(everyone.map((id) => [id, { userId: id, status: "active" }]));
    open = Object.fromEntries(everyone.map((id) => [id, [{ connectionId: `c-${id}` }]]));
  });

  it("names the kind and record, never what is in it", async () => {
    await signal({ after: task({ title: "Secret" }) });

    expect([...sent.keys()]).toEqual(["organizer"]);
    expect(sent.get("organizer")).toEqual({
      type: "changed",
      kinds: ["tasks"],
      keys: ["EVENT#e1|TASK#t1"]
    });
  });

  it("tells whoever a task is given to, and whoever it is taken from", async () => {
    await signal({ before: task(), after: task({ assigneeIds: ["presenter"] }) });
    expect([...sent.keys()].sort()).toEqual(["organizer", "presenter"]);

    sent.clear();
    await signal({ before: task({ assigneeIds: ["presenter"] }), after: task() });
    expect(sent.has("presenter")).toBe(true);
  });

  it("keeps organizer-only records from participants", async () => {
    await signal(
      { after: listed("Expense", "META", { expenseId: "x" }) },
      { after: listed("Proposal", "x", { proposalId: "x" }) },
      { after: listed("Venue", "META", { venueId: "v" }) },
      { after: task({ eligibleRoles: ["presenter"], visibility: "subject_and_organizers" }) }
    );

    expect([...sent.keys()]).toEqual(["organizer"]);
  });

  it("tells an event's people about its presenters, and only what they may see", async () => {
    await signal(
      { after: listed("PresenterOnEvent", "PRESENTER#presenter", presenterRecord) },
      { after: listed("Venue", "META", { venueId: "v" }) }
    );

    expect(sent.get("presenter")).toMatchObject({
      kinds: ["presenters"],
      keys: ["EVENT#e1|PRESENTER#presenter"]
    });
    expect(sent.has("stranger")).toBe(false);
    expect(sent.get("organizer")!.kinds.sort()).toEqual(["presenters", "venues"]);
  });

  it("sends nothing to a deactivated person or a revoked connection", async () => {
    users.organizer = { status: "deactivated" };
    users.presenter = { status: "active", sessionsRevokedAt: "2026-06-02T00:00:00.000Z" };
    open.presenter = [{ connectionId: "old", connectedAt: "2026-06-01T00:00:00.000Z" }];

    await signal({ after: task({ assigneeIds: ["presenter"] }) });

    expect(sent.size).toBe(0);
  });

  it("says nothing of bookkeeping, or of records nobody is shown", async () => {
    await signal(
      { before: task(), after: task() },
      { after: { PK: "USER#u", SK: "CONNECTION#c", entityType: "Connection" } }
    );

    expect(sent.size).toBe(0);
    expect(repository.listAllGrants).not.toHaveBeenCalled();
  });
});
