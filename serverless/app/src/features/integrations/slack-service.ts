import { badRequest, forbidden, notFound } from "../../shared/app-error";
import { makeId } from "../../shared/ids";
import { nowIso } from "../../shared/time";
import { canUseSlack, requireAdmin, requireOrganizer } from "../auth/access";
import type { AppRequestContext, User } from "../domain/types";
import type { AppRepository } from "../data/repository";
import { createSlackClient, type SlackClient, type SlackProfile } from "./slack-client";
import { createSlackSignIn, type SlackSignIn } from "./slack-sign-in";

function normalizeSlackUserId(value: unknown): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw badRequest("VALIDATION_FAILED", "Field 'slackUserId' is required");
  }

  const trimmed = value.trim();
  const mentionMatch = trimmed.match(/<@([A-Z0-9]+)(?:\|[^>]+)?>/i);
  const slackUserId = (mentionMatch?.[1] ?? trimmed).toUpperCase();

  if (!/^[UW][A-Z0-9]{2,}$/.test(slackUserId)) {
    throw badRequest(
      "VALIDATION_FAILED",
      "Field 'slackUserId' must be a Slack member ID like U123ABC"
    );
  }

  return slackUserId;
}

function requiredString(body: unknown, field: string): string {
  const value = (body as Record<string, unknown> | undefined)?.[field];
  if (typeof value !== "string" || !value) {
    throw badRequest("VALIDATION_FAILED", `Field '${field}' is required`);
  }
  return value;
}

export interface SlackLinkResult {
  ok: true;
  user: User;
  slackProfile?: SlackProfile;
  verified: boolean;
}

export interface SlackService {
  status(): { ok: true; workspaceConfigured: boolean; signInConfigured: boolean };
  linkCurrentUserByEmail(context: AppRequestContext): Promise<SlackLinkResult>;
  startSignIn(context: AppRequestContext, body: unknown): Promise<{ ok: true; url: string }>;
  completeSignIn(context: AppRequestContext, body: unknown): Promise<SlackLinkResult>;
  unlinkCurrentUser(context: AppRequestContext): Promise<{ ok: true; user: User }>;
  setAccess(
    context: AppRequestContext,
    userId: string,
    body: unknown
  ): Promise<{ ok: true; user: User }>;
  linkUser(context: AppRequestContext, userId: string, body: unknown): Promise<SlackLinkResult>;
  unlinkUser(context: AppRequestContext, userId: string): Promise<{ ok: true; user: User }>;
}

export function createSlackService(
  repository: AppRepository,
  slackClient: SlackClient = createSlackClient(),
  slackSignIn: SlackSignIn = createSlackSignIn()
): SlackService {
  async function requireUser(userId: string): Promise<User> {
    const user = await repository.findUserById(userId);
    if (!user) {
      throw notFound("USER_NOT_FOUND", `User '${userId}' was not found`);
    }
    return user;
  }

  async function requireSlackUser(userId: string): Promise<User> {
    const user = await requireUser(userId);
    if (!canUseSlack(user, await repository.listGrantsForUser(userId))) {
      throw forbidden("SLACK_NOT_ENABLED", "Slack is not enabled for this account");
    }
    return user;
  }

  function requireWorkspace() {
    if (!slackClient.isConfigured()) {
      throw badRequest("SLACK_NOT_CONFIGURED", "Slack is not set up for this site yet");
    }
  }

  function requireSignIn() {
    requireWorkspace();
    if (!slackSignIn.isConfigured()) {
      throw badRequest("SLACK_NOT_CONFIGURED", "Sign in with Slack is not set up for this site");
    }
  }

  async function callSlack<T>(request: () => Promise<T>): Promise<T> {
    try {
      return await request();
    } catch (error) {
      throw badRequest(
        "SLACK_LOOKUP_FAILED",
        error instanceof Error ? error.message : "Slack lookup failed"
      );
    }
  }

  async function assertLinkable(userId: string, profile: SlackProfile) {
    if (profile.deleted) {
      throw badRequest(
        "SLACK_USER_UNAVAILABLE",
        `Slack user '${profile.slackUserId}' is deactivated in the workspace`
      );
    }
    if (profile.isBot) {
      throw badRequest(
        "SLACK_USER_UNAVAILABLE",
        `Slack user '${profile.slackUserId}' is a bot account`
      );
    }
    await assertNotLinkedElsewhere(userId, profile.slackUserId);
  }

  async function assertNotLinkedElsewhere(userId: string, slackUserId: string) {
    const users = await repository.listUsers();
    if (users.some((user) => user.userId !== userId && user.slackUserId === slackUserId)) {
      throw badRequest("SLACK_ALREADY_LINKED", `Slack user '${slackUserId}' is already linked`);
    }
  }

  async function findMember(slackUserId: string): Promise<SlackProfile> {
    const profile = await callSlack(() => slackClient.getUserById(slackUserId));
    if (!profile) {
      throw notFound(
        "SLACK_USER_NOT_FOUND",
        `Slack user '${slackUserId}' was not found in the workspace`
      );
    }
    return profile;
  }

  async function save(context: AppRequestContext, current: User, change: Partial<User>) {
    const updated: User = { ...current, ...change, updatedAt: nowIso() };
    await repository.saveUser(updated);
    await repository.saveAudit({
      auditId: makeId("audit"),
      actorUserId: context.actor.userId,
      entityType: "User",
      entityId: updated.userId,
      action: "update",
      before: current,
      after: updated,
      timestamp: updated.updatedAt,
      requestContext: { source: "slack" }
    });
    return updated;
  }

  async function link(
    context: AppRequestContext,
    current: User,
    slackUserId: string,
    slackProfile?: SlackProfile
  ): Promise<SlackLinkResult> {
    const user = await save(context, current, {
      slackUserId,
      slackVerifiedAt: slackProfile ? nowIso() : undefined
    });
    return { ok: true, user, slackProfile, verified: Boolean(slackProfile) };
  }

  const unlinked = { slackUserId: undefined, slackVerifiedAt: undefined };

  return {
    status() {
      const workspaceConfigured = slackClient.isConfigured();
      return {
        ok: true,
        workspaceConfigured,
        signInConfigured: workspaceConfigured && slackSignIn.isConfigured()
      };
    },

    async linkCurrentUserByEmail(context) {
      const current = await requireSlackUser(context.actor.userId);
      requireWorkspace();

      const email = current.email?.trim();
      if (!email) {
        throw badRequest(
          "VALIDATION_FAILED",
          "Your account has no email address to look up in Slack"
        );
      }

      const profile = await callSlack(() => slackClient.findUserByEmail(email));
      if (!profile) {
        throw notFound("SLACK_USER_NOT_FOUND", `No Slack workspace member uses '${email}'`);
      }
      await assertLinkable(current.userId, profile);
      return link(context, current, profile.slackUserId, profile);
    },

    async startSignIn(context, body) {
      const current = await requireSlackUser(context.actor.userId);
      requireSignIn();
      const redirectUri = requiredString(body, "redirectUri");
      return {
        ok: true,
        url: slackSignIn.authorizeUrl({ userId: current.userId, redirectUri })
      };
    },

    async completeSignIn(context, body) {
      const current = await requireSlackUser(context.actor.userId);
      requireSignIn();
      const code = requiredString(body, "code");
      const redirectUri = requiredString(body, "redirectUri");
      if (!slackSignIn.isValidState(requiredString(body, "state"), current.userId)) {
        throw badRequest("SLACK_SIGN_IN_EXPIRED", "The Slack sign-in expired; try again");
      }

      const identity = await callSlack(() => slackSignIn.identify({ code, redirectUri }));
      if (identity.teamId !== (await callSlack(() => slackClient.getTeamId()))) {
        throw badRequest(
          "SLACK_WRONG_WORKSPACE",
          "That Slack account belongs to a different workspace"
        );
      }

      const profile = await findMember(identity.slackUserId);
      await assertLinkable(current.userId, profile);
      return link(context, current, profile.slackUserId, profile);
    },

    async unlinkCurrentUser(context) {
      const current = await requireSlackUser(context.actor.userId);
      return { ok: true, user: await save(context, current, unlinked) };
    },

    async setAccess(context, userId, body) {
      requireOrganizer(context);
      const enabled = (body as { enabled?: unknown } | undefined)?.enabled;
      if (typeof enabled !== "boolean") {
        throw badRequest("VALIDATION_FAILED", "Field 'enabled' must be true or false");
      }
      const current = await requireUser(userId);
      return { ok: true, user: await save(context, current, { slackEnabled: enabled }) };
    },

    async linkUser(context, userId, body) {
      requireAdmin(context);
      const slackUserId = normalizeSlackUserId(
        (body as { slackUserId?: unknown } | undefined)?.slackUserId
      );
      const current = await requireSlackUser(userId);

      // Without a bot token the ID is kept, but not treated as connected.
      if (!slackClient.isConfigured()) {
        await assertNotLinkedElsewhere(userId, slackUserId);
        return link(context, current, slackUserId);
      }

      const profile = await findMember(slackUserId);
      await assertLinkable(userId, profile);
      return link(context, current, slackUserId, profile);
    },

    async unlinkUser(context, userId) {
      requireAdmin(context);
      const current = await requireUser(userId);
      return { ok: true, user: await save(context, current, unlinked) };
    }
  };
}
