import { forbidden } from "../../shared/app-error";
import type { AppRequestContext, EventRole, Grant, Role, User } from "../domain/types";

/** Whether a grant still gives its role. Anything choosing people by their grants asks this. */
export function isLiveGrant(grant: Grant, now = new Date().toISOString()): boolean {
  return !grant.expiresAt || grant.expiresAt >= now;
}

function hasActiveGrant(grants: Grant[], predicate: (grant: Grant) => boolean): boolean {
  const now = new Date().toISOString();

  return grants.some((grant) => isLiveGrant(grant, now) && predicate(grant));
}

export function isOrganizerOrAdmin(grants: Grant[]): boolean {
  return hasActiveGrant(
    grants,
    (grant) => grant.kind === "org" && (grant.role === "organizer" || grant.role === "admin")
  );
}

/** The people who currently hold organizer or admin access. */
export function organizerIds(grants: Grant[]): Set<string> {
  return new Set(
    grants.filter((grant) => isOrganizerOrAdmin([grant])).map((grant) => grant.userId)
  );
}

/** Organizers and admins always have Slack; anyone else needs it switched on. */
export function canUseSlack(user: User, grants: Grant[]): boolean {
  return user.slackEnabled === true || isOrganizerOrAdmin(grants);
}

export function hasOrgRole(context: AppRequestContext, roles: Role[]): boolean {
  return hasActiveGrant(
    context.grants,
    (grant) => grant.kind === "org" && (roles.includes(grant.role) || grant.role === "admin")
  );
}

export function hasEventRole(
  context: AppRequestContext,
  eventId: string,
  roles: EventRole[]
): boolean {
  if (hasOrgRole(context, ["admin", "organizer"])) {
    return true;
  }

  return hasActiveGrant(context.grants, (grant) => {
    if (grant.kind === "event" && grant.eventId === eventId) {
      return roles.includes(grant.role as EventRole);
    }

    if (grant.kind === "standing" && grant.role === "volunteer") {
      return roles.includes("volunteer");
    }

    return false;
  });
}

export function requireOrganizer(context: AppRequestContext): void {
  if (!hasOrgRole(context, ["admin", "organizer"])) {
    throw forbidden("GRANT_REQUIRED", "Organizer role required");
  }
}

export function requireAdmin(context: AppRequestContext): void {
  if (!hasOrgRole(context, ["admin"])) {
    throw forbidden("GRANT_REQUIRED", "Admin role required");
  }
}

export function requireOwnerOrOrganizer(context: AppRequestContext, userId: string): void {
  if (context.actor.userId === userId) {
    return;
  }

  requireOrganizer(context);
}

export function requireEventAccess(
  context: AppRequestContext,
  eventId: string,
  roles: EventRole[]
): void {
  if (!hasEventRole(context, eventId, roles)) {
    throw forbidden("GRANT_REQUIRED", `Access to event '${eventId}' is not permitted`);
  }
}
