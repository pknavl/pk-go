import { badRequest, notFound } from "../../shared/app-error";
import { nowIso } from "../../shared/time";
import { requireOrganizer } from "../auth/access";
import type { AppRequestContext, User } from "../domain/types";
import type { AppRepository } from "../data/repository";
import { createSlackClient, type SlackClient, type SlackProfile } from "./slack-client";

function normalizeSlackUserId(value: unknown): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw badRequest("VALIDATION_FAILED", "Field 'slackUserId' is required");
  }

  const trimmed = value.trim();
  const mentionMatch = trimmed.match(/<@([A-Z0-9]+)(?:\|[^>]+)?>/i);
  const directMatch = trimmed.match(/\b([UW][A-Z0-9]{2,})\b/i);
  const slackUserId = (mentionMatch?.[1] ?? directMatch?.[1] ?? trimmed).toUpperCase();

  if (!/^[UW][A-Z0-9]{2,}$/.test(slackUserId)) {
    throw badRequest(
      "VALIDATION_FAILED",
      "Field 'slackUserId' must be a Slack member ID or mention like U123ABC or <@U123ABC>"
    );
  }

  return slackUserId;
}

export interface SlackLinkResult {
  ok: true;
  user: User;
  slackProfile?: SlackProfile;
  verified: boolean;
}

export interface SlackService {
  linkCurrentUser(context: AppRequestContext, body: unknown): Promise<SlackLinkResult>;
  linkCurrentUserByEmail(context: AppRequestContext): Promise<SlackLinkResult>;
  unlinkCurrentUser(context: AppRequestContext): Promise<{ ok: true; user: User }>;
  findUserBySlackUserId(slackUserId: string): Promise<User | undefined>;
}

export function createSlackService(
  repository: AppRepository,
  slackClient: SlackClient = createSlackClient()
): SlackService {
  async function requireCurrentUser(context: AppRequestContext): Promise<User> {
    const current = await repository.findUserById(context.actor.userId);
    if (!current) {
      throw notFound("USER_NOT_FOUND", `User '${context.actor.userId}' was not found`);
    }
    return current;
  }

  async function assertNotLinkedElsewhere(currentUserId: string, slackUserId: string) {
    const users = await repository.listUsers();
    const existing = users.find(
      (user) => user.userId !== currentUserId && user.slackUserId === slackUserId
    );
    if (existing) {
      throw badRequest("SLACK_ALREADY_LINKED", `Slack user '${slackUserId}' is already linked`);
    }
  }

  function assertLinkableProfile(profile: SlackProfile) {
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
  }

  async function saveLink(current: User, slackUserId: string): Promise<User> {
    const updated: User = {
      ...current,
      slackUserId,
      updatedAt: nowIso()
    };
    await repository.saveUser(updated);
    return updated;
  }

  return {
    async linkCurrentUser(context, body) {
      requireOrganizer(context);
      const payload = (body ?? {}) as Record<string, unknown>;
      const slackUserId = normalizeSlackUserId(payload.slackUserId);
      const current = await requireCurrentUser(context);
      await assertNotLinkedElsewhere(current.userId, slackUserId);

      let slackProfile: SlackProfile | undefined;
      let verified = false;
      if (slackClient.isConfigured()) {
        try {
          slackProfile = await slackClient.getUserById(slackUserId);
        } catch (error) {
          throw badRequest(
            "SLACK_LOOKUP_FAILED",
            error instanceof Error ? error.message : "Slack lookup failed"
          );
        }

        if (!slackProfile) {
          throw notFound(
            "SLACK_USER_NOT_FOUND",
            `Slack user '${slackUserId}' was not found in the workspace`
          );
        }
        assertLinkableProfile(slackProfile);
        verified = true;
      }

      const updated = await saveLink(current, slackUserId);
      return { ok: true, user: updated, slackProfile, verified };
    },

    async linkCurrentUserByEmail(context) {
      requireOrganizer(context);
      if (!slackClient.isConfigured()) {
        throw badRequest(
          "SLACK_NOT_CONFIGURED",
          "Slack workspace lookup requires a configured bot token"
        );
      }

      const current = await requireCurrentUser(context);
      const email = current.email?.trim();
      if (!email) {
        throw badRequest(
          "VALIDATION_FAILED",
          "Your account has no email address to look up in Slack"
        );
      }

      let slackProfile: SlackProfile | undefined;
      try {
        slackProfile = await slackClient.findUserByEmail(email);
      } catch (error) {
        throw badRequest(
          "SLACK_LOOKUP_FAILED",
          error instanceof Error ? error.message : "Slack lookup failed"
        );
      }

      if (!slackProfile) {
        throw notFound(
          "SLACK_USER_NOT_FOUND",
          `No Slack workspace member found for '${email}'`
        );
      }
      assertLinkableProfile(slackProfile);
      await assertNotLinkedElsewhere(current.userId, slackProfile.slackUserId);

      const updated = await saveLink(current, slackProfile.slackUserId);
      return { ok: true, user: updated, slackProfile, verified: true };
    },

    async unlinkCurrentUser(context) {
      requireOrganizer(context);
      const current = await requireCurrentUser(context);

      const updated: User = {
        ...current,
        slackUserId: undefined,
        updatedAt: nowIso()
      };

      await repository.saveUser(updated);
      return { ok: true, user: updated };
    },

    async findUserBySlackUserId(slackUserId) {
      const users = await repository.listUsers();
      return users.find((user) => user.slackUserId === slackUserId);
    }
  };
}
