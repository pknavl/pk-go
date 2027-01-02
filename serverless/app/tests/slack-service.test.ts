import { foldName, proposalChangeFrom } from "../src/features/domain/records";
import { describe, expect, it } from "vitest";
import { createSlackService } from "../src/features/integrations/slack-service";
import { createSlackSignIn } from "../src/features/integrations/slack-sign-in";
import type { SlackClient } from "../src/features/integrations/slack-client";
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
      return currentUsers.find((user) => user.authSubject === authSubject);
    },
    async listUsers() {
      return [...currentUsers];
    },
    async saveUser(user) {
      currentUsers = [...currentUsers.filter((entry) => entry.userId !== user.userId), user];
    },
    async deleteUser() {},
    async deletePresentation() {},
    async listGrantsForUser(userId) {
      return userId === "user-1" ? makeContext(makeUser()).grants : ([] as Grant[]);
    },
    async listAllGrants() {
      return [] as Grant[];
    },
    async saveGrant() {},
    async markGrantReleased() {},
    async deleteGrant() {},
    async findEventById() {
      return undefined as EventRecord | undefined;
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
      return [] as EventRecord[];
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

function slack(overrides: Partial<SlackClient> = {}): SlackClient {
  return {
    isConfigured: () => true,
    getUserById: async (slackUserId) => ({ slackUserId }),
    findUserByEmail: async () => undefined,
    getTeamId: async () => "T1",
    ...overrides
  };
}

/** Sign in with Slack against a fake Slack that reports the given workspace. */
function signIn(teamId = "T1", now?: () => number) {
  return createSlackSignIn({
    clientId: "client",
    clientSecret: "secret",
    now,
    fetchImpl: (async (url: string) =>
      new Response(
        JSON.stringify(
          url.endsWith("openid.connect.token")
            ? { ok: true, access_token: "xoxp" }
            : {
                ok: true,
                "https://slack.com/user_id": "UALICE1",
                "https://slack.com/team_id": teamId
              }
        )
      )) as typeof fetch
  });
}

const redirectUri = "https://app.example.org/settings";

function setUp(users: User[], client = slack(), oidc = signIn()) {
  const repository = createRepository(users);
  return { repository, service: createSlackService(repository, client, oidc) };
}

const asMember = (actor: User): AppRequestContext => ({ ...makeContext(actor), grants: [] });

const asAdmin = (actor: User): AppRequestContext => ({
  ...makeContext(actor),
  grants: makeContext(actor).grants.map((grant) => ({ ...grant, role: "admin" as const }))
});

async function startState(service: ReturnType<typeof createSlackService>, actor: User) {
  const { url } = await service.startSignIn(makeContext(actor), { redirectUri });
  return new URL(url).searchParams.get("state")!;
}

describe("slack service", () => {
  const actor = makeUser();
  const member = makeUser({ userId: "user-2", email: "emcee@example.org" });
  const found = slack({ findUserByEmail: async () => ({ slackUserId: "UALICE1" }) });

  it("links by email as verified, then unlinks", async () => {
    const { service } = setUp([actor], found);

    const linked = await service.linkCurrentUserByEmail(makeContext(actor));
    expect(linked.user.slackUserId).toBe("UALICE1");
    expect(linked.user.slackVerifiedAt).toBeTruthy();

    const unlinked = await service.unlinkCurrentUser(makeContext(actor));
    expect(unlinked.user.slackUserId).toBeUndefined();
    expect(unlinked.user.slackVerifiedAt).toBeUndefined();
  });

  it("reports an email nobody in the workspace uses", async () => {
    const { service } = setUp([actor]);

    await expect(service.linkCurrentUserByEmail(makeContext(actor))).rejects.toMatchObject({
      code: "SLACK_USER_NOT_FOUND"
    });
  });

  it("rejects bots, deactivated members and IDs someone else holds", async () => {
    for (const profile of [{ isBot: true }, { deleted: true }]) {
      const { service } = setUp(
        [actor],
        slack({ findUserByEmail: async () => ({ slackUserId: "U1BAD", ...profile }) })
      );
      await expect(service.linkCurrentUserByEmail(makeContext(actor))).rejects.toMatchObject({
        code: "SLACK_USER_UNAVAILABLE"
      });
    }

    const { service } = setUp([actor, { ...member, slackUserId: "UALICE1" }], found);
    await expect(service.linkCurrentUserByEmail(makeContext(actor))).rejects.toMatchObject({
      code: "SLACK_ALREADY_LINKED"
    });
  });

  it("needs a bot token to connect", async () => {
    const { service } = setUp([actor], slack({ isConfigured: () => false }));

    expect(service.status()).toMatchObject({
      workspaceConfigured: false,
      signInConfigured: false
    });
    await expect(service.linkCurrentUserByEmail(makeContext(actor))).rejects.toMatchObject({
      code: "SLACK_NOT_CONFIGURED"
    });
  });

  it("gives Slack to others only once it is switched on for them", async () => {
    const { service } = setUp([actor, member], found);

    await expect(service.linkCurrentUserByEmail(asMember(member))).rejects.toMatchObject({
      code: "SLACK_NOT_ENABLED"
    });
    await expect(
      service.setAccess(asMember(member), member.userId, { enabled: true })
    ).rejects.toMatchObject({ code: "GRANT_REQUIRED" });

    await service.setAccess(makeContext(actor), member.userId, { enabled: true });
    const linked = await service.linkCurrentUserByEmail(asMember(member));
    expect(linked.user.slackUserId).toBe("UALICE1");
  });

  it("lets only an admin enter someone's member ID", async () => {
    const { service } = setUp([actor, { ...member, slackEnabled: true }]);

    await expect(
      service.linkUser(makeContext(actor), member.userId, { slackUserId: "U123ABC" })
    ).rejects.toMatchObject({ code: "GRANT_REQUIRED" });

    const linked = await service.linkUser(asAdmin(actor), member.userId, {
      slackUserId: "<@u123abc|alex>"
    });
    expect(linked.user.slackUserId).toBe("U123ABC");
    expect(linked.verified).toBe(true);
    await expect(
      service.linkUser(asAdmin(actor), member.userId, { slackUserId: "alex" })
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED" });

    const unlinked = await service.unlinkUser(asAdmin(actor), member.userId);
    expect(unlinked.user.slackUserId).toBeUndefined();
  });

  it("keeps an admin's entry unverified without a bot token", async () => {
    const { service } = setUp([actor], slack({ isConfigured: () => false }));

    const linked = await service.linkUser(asAdmin(actor), actor.userId, { slackUserId: "U123" });
    expect(linked.verified).toBe(false);
    expect(linked.user.slackVerifiedAt).toBeUndefined();
  });

  it("links through Sign in with Slack", async () => {
    const { service } = setUp([actor]);
    const state = await startState(service, actor);

    const linked = await service.completeSignIn(makeContext(actor), {
      code: "code",
      state,
      redirectUri
    });

    expect(linked.user.slackUserId).toBe("UALICE1");
    expect(linked.user.slackVerifiedAt).toBeTruthy();
  });

  it("rejects another user's state, a stale one and another workspace", async () => {
    let time = 0;
    const { service } = setUp(
      [actor, { ...member, slackEnabled: true }],
      slack(),
      signIn("T1", () => time)
    );
    const state = await startState(service, actor);
    const body = { code: "code", state, redirectUri };

    await expect(service.completeSignIn(asMember(member), body)).rejects.toMatchObject({
      code: "SLACK_SIGN_IN_EXPIRED"
    });
    time = 11 * 60 * 1000;
    await expect(service.completeSignIn(makeContext(actor), body)).rejects.toMatchObject({
      code: "SLACK_SIGN_IN_EXPIRED"
    });

    const other = setUp([actor], slack(), signIn("T-OTHER"));
    await expect(
      other.service.completeSignIn(makeContext(actor), {
        ...body,
        state: await startState(other.service, actor)
      })
    ).rejects.toMatchObject({ code: "SLACK_WRONG_WORKSPACE" });
  });
});
