import type { CurrentMeResponse } from "./api";

export interface Access {
  userId: string;
  isOrganizer: boolean;
  isAdmin: boolean;
  isPresenter: boolean;
  /** Organizers and admins, plus anyone they have switched Slack on for. */
  canUseSlack: boolean;
  /** Events the user holds an event-level grant on. */
  eventIds: string[];
}

export function getAccess(me: CurrentMeResponse, now = new Date().toISOString()): Access {
  const grants = me.grants.filter((grant) => !grant.expiresAt || grant.expiresAt >= now);
  const orgRoles = grants.filter((grant) => grant.kind === "org").map((grant) => grant.role);

  const isOrganizer = orgRoles.includes("organizer") || orgRoles.includes("admin");

  return {
    userId: me.user.userId,
    isOrganizer,
    canUseSlack: isOrganizer || me.user.slackEnabled === true,
    isAdmin: orgRoles.includes("admin"),
    isPresenter: grants.some((grant) => grant.role === "presenter"),
    eventIds: [...new Set(grants.flatMap((grant) => (grant.eventId ? [grant.eventId] : [])))]
  };
}
