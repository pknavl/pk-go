import { describe, expect, it } from "vitest";
import { createSlackService } from "../src/features/integrations/slack-service";
import type { AppRepository } from "../src/features/data/repository";
import type {
  AppRequestContext,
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

function createRepository(users: User[]): AppRepository {
  let currentUsers = [...users];

  return {
    async findUserById(userId) {
      return currentUsers.find((user) => user.userId === userId);
    },
    async findUserByEmail(email) {
      return currentUsers.find((user) => user.email === email);
    },
    async findUserByAuthSubject(authSubject) {
      return currentUsers.find((user) => user.authSubject === authSubject);
    },
    async listUsers() {
      return [...currentUsers];
    },
    async saveUser(user) {
      currentUsers = [...currentUsers.filter((entry) => entry.userId !== user.userId), user];
    },
    async listGrantsForUser() {
      return [] as Grant[];
    },
    async listAllGrants() {
      return [] as Grant[];
    },
    async saveGrant() {},
    async deleteGrant() {},
    async findEventById() {
      return undefined as EventRecord | undefined;
    },
    async listEvents() {
      return [] as EventRecord[];
    },
    async saveEvent() {},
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
    async deletePresenterOnEvent() {},
    async listTasksForEvent() {
      return [] as TaskRecord[];
    },
    async listTasksNeedingReminder() {
      return [] as TaskRecord[];
    },
    async findTaskById() {
      return undefined;
    },
    async saveTask() {},
    async deleteTask() {},
    async listNotificationsForUser() {
      return [] as NotificationDelivery[];
    },
    async listQueuedNotifications() {
      return [] as NotificationDelivery[];
    },
    async saveNotification() {},
    async listComments() {
      return [] as CommentRecord[];
    },
    async listSponsors() {
      return [];
    },
    async findSponsorById() {
      return undefined;
    },
    async saveSponsor() {},
    async deleteSponsor() {},
    async listSitePages() {
      return [];
    },
    async findSitePage() {
      return undefined;
    },
    async saveSitePage() {},
    async saveComment() {},
    async listAudit() {
      return [] as AuditEntry[];
    },
    async saveAudit() {}
  };
}

function makeUser(overrides: Partial<User> = {}): User {
  return {
    userId: overrides.userId ?? "user-1",
    displayName: overrides.displayName ?? "Alice",
    email: overrides.email ?? "alice@example.org",
    status: overrides.status ?? "active",
    createdAt: overrides.createdAt ?? "2026-01-01T00:00:00.000Z",
    createdBy: overrides.createdBy ?? "system",
    updatedAt: overrides.updatedAt ?? "2026-01-01T00:00:00.000Z",
    slackUserId: overrides.slackUserId,
    ...overrides
  };
}

function makeContext(actor: User): AppRequestContext {
  return {
    actor,
    grants: [
      {
        grantId: "org:organizer",
        userId: actor.userId,
        kind: "org",
        role: "organizer",
        grantedAt: "2026-01-01T00:00:00.000Z",
        grantedBy: "system"
      }
    ],
    cognitoGroups: ["organizer"],
    requestId: "req-1",
    sourceIp: "127.0.0.1"
  };
}

describe("slack service", () => {
  it("links and unlinks the current user slack identity", async () => {
    const actor = makeUser();
    const service = createSlackService(createRepository([actor]));

    const linked = await service.linkCurrentUser(makeContext(actor), { slackUserId: "U123" });
    expect(linked.user.slackUserId).toBe("U123");

    const unlinked = await service.unlinkCurrentUser(makeContext(linked.user));
    expect(unlinked.user.slackUserId).toBeUndefined();
  });

  it("rejects linking a slack user that is already taken", async () => {
    const actor = makeUser({ userId: "user-1" });
    const other = makeUser({ userId: "user-2", slackUserId: "U123" });
    const service = createSlackService(createRepository([actor, other]));

    await expect(
      service.linkCurrentUser(makeContext(actor), { slackUserId: "U123" })
    ).rejects.toMatchObject({
      code: "SLACK_ALREADY_LINKED"
    });
  });

  it("normalizes Slack mentions into member IDs", async () => {
    const actor = makeUser();
    const service = createSlackService(createRepository([actor]));

    const linked = await service.linkCurrentUser(makeContext(actor), {
      slackUserId: "<@u123abc|alex>"
    });

    expect(linked.user.slackUserId).toBe("U123ABC");
  });

  it("requires organizer access to link Slack", async () => {
    const actor = makeUser();
    const service = createSlackService(createRepository([actor]));

    await expect(
      service.linkCurrentUser(
        {
          ...makeContext(actor),
          grants: [],
          cognitoGroups: ["presenter"]
        },
        { slackUserId: "U123ABC" }
      )
    ).rejects.toMatchObject({
      code: "GRANT_REQUIRED"
    });
  });

  it("verifies the member against the workspace when a bot token is configured", async () => {
    const actor = makeUser();
    const service = createSlackService(createRepository([actor]), {
      isConfigured: () => true,
      async getUserById(slackUserId) {
        return slackUserId === "U123ABC"
          ? { slackUserId, displayName: "Alice", email: "alice@example.org" }
          : undefined;
      },
      async findUserByEmail() {
        return undefined;
      }
    });

    const linked = await service.linkCurrentUser(makeContext(actor), { slackUserId: "U123ABC" });
    expect(linked.verified).toBe(true);
    expect(linked.slackProfile?.displayName).toBe("Alice");

    await expect(
      service.linkCurrentUser(makeContext(actor), { slackUserId: "U999ZZZ" })
    ).rejects.toMatchObject({ code: "SLACK_USER_NOT_FOUND" });
  });

  it("rejects deactivated or bot workspace members", async () => {
    const actor = makeUser();
    const service = createSlackService(createRepository([actor]), {
      isConfigured: () => true,
      async getUserById(slackUserId) {
        return { slackUserId, deleted: slackUserId === "U1DELETED", isBot: slackUserId === "U2BOT" };
      },
      async findUserByEmail() {
        return undefined;
      }
    });

    await expect(
      service.linkCurrentUser(makeContext(actor), { slackUserId: "U1DELETED" })
    ).rejects.toMatchObject({ code: "SLACK_USER_UNAVAILABLE" });
    await expect(
      service.linkCurrentUser(makeContext(actor), { slackUserId: "U2BOT" })
    ).rejects.toMatchObject({ code: "SLACK_USER_UNAVAILABLE" });
  });

  it("links by workspace email lookup", async () => {
    const actor = makeUser({ email: "alice@example.org" });
    const service = createSlackService(createRepository([actor]), {
      isConfigured: () => true,
      async getUserById() {
        return undefined;
      },
      async findUserByEmail(email) {
        return email === "alice@example.org"
          ? { slackUserId: "UALICE1", displayName: "Alice", email }
          : undefined;
      }
    });

    const linked = await service.linkCurrentUserByEmail(makeContext(actor));
    expect(linked.user.slackUserId).toBe("UALICE1");
    expect(linked.verified).toBe(true);
  });

  it("refuses email lookup when the bot token is not configured", async () => {
    const actor = makeUser();
    const service = createSlackService(createRepository([actor]), {
      isConfigured: () => false,
      async getUserById() {
        return undefined;
      },
      async findUserByEmail() {
        return undefined;
      }
    });

    await expect(service.linkCurrentUserByEmail(makeContext(actor))).rejects.toMatchObject({
      code: "SLACK_NOT_CONFIGURED"
    });
  });
});
