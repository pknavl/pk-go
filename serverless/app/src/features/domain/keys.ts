import type { Grant, PresentationMaterial } from "./types";

export function userPk(userId: string): string {
  return `USER#${userId}`;
}

export function eventPk(eventId: string): string {
  return `EVENT#${eventId}`;
}

export function userProfileKey(userId: string) {
  return { PK: userPk(userId), SK: "PROFILE" };
}

export function notificationPrefKey(userId: string) {
  return { PK: userPk(userId), SK: "NOTIF_PREF" };
}

export function notificationKey(userId: string, createdAt: string, notificationId: string) {
  return {
    PK: userPk(userId),
    SK: `NOTIFICATION#${createdAt}#${notificationId}`
  };
}

export function grantSortKey(grant: Pick<Grant, "kind" | "role" | "eventId">): string {
  if (grant.kind === "org") {
    return `GRANT#ORG#${grant.role}`;
  }

  if (grant.kind === "standing") {
    return `GRANT#STANDING#${grant.role}`;
  }

  return `GRANT#EVENT#${grant.eventId}#${grant.role}`;
}

export function grantIdFor(input: Pick<Grant, "kind" | "role" | "eventId">): string {
  if (input.kind === "org") {
    return `org:${input.role}`;
  }

  if (input.kind === "standing") {
    return `standing:${input.role}`;
  }

  return `event:${input.eventId}:${input.role}`;
}

export function grantKey(grant: Pick<Grant, "userId" | "kind" | "role" | "eventId">) {
  return {
    PK: userPk(grant.userId),
    SK: grantSortKey(grant)
  };
}

export function eventMetaKey(eventId: string) {
  return { PK: eventPk(eventId), SK: "META" };
}

export function sessionKey(eventId: string, sessionId: string) {
  return { PK: eventPk(eventId), SK: `SESSION#${sessionId}` };
}

export function presenterKey(eventId: string, userId: string) {
  return { PK: eventPk(eventId), SK: `PRESENTER#${userId}` };
}

export function taskKey(eventId: string, taskId: string) {
  return { PK: eventPk(eventId), SK: `TASK#${taskId}` };
}

export function taskLookupKey(taskId: string) {
  return { PK: `LOOKUP#TASK#${taskId}`, SK: "META" };
}

/** All proposals share a partition, so they are listed with one query. */
export const PROPOSAL_PK = "PROPOSAL";

export function proposalKey(proposalId: string) {
  return { PK: PROPOSAL_PK, SK: proposalId };
}

export function proposalIntakeKey() {
  return { PK: "SETTING", SK: "PROPOSAL_INTAKE" };
}

export function expenseKey(expenseId: string) {
  return { PK: `EXPENSE#${expenseId}`, SK: "META" };
}

export function venueKey(venueId: string) {
  return { PK: `VENUE#${venueId}`, SK: "META" };
}

export function redirectsKey() {
  return { PK: "REDIRECTS", SK: "META" };
}

export function commentKey(targetPk: string, timestamp: string, commentId: string) {
  return { PK: targetPk, SK: `COMMENT#${timestamp}#${commentId}` };
}

export function auditPk(entityType: string, entityId: string): string {
  return `AUDIT#${entityType}#${entityId}`;
}

export function auditKey(entityType: string, entityId: string, timestamp: string, auditId: string) {
  return { PK: auditPk(entityType, entityId), SK: `${timestamp}#${auditId}` };
}

export function eventRsvpKey(eventId: string, userId: string) {
  return { PK: eventPk(eventId), SK: `RSVP#${userId}` };
}

export function presentationKey(eventId: string, presentationId: string) {
  return { PK: eventPk(eventId), SK: `PRESENTATION#${presentationId}` };
}

export function materialKey(
  material: Pick<PresentationMaterial, "eventId" | "presentationId" | "addedAt" | "materialId">
) {
  const { eventId, presentationId, addedAt, materialId } = material;
  return { PK: eventPk(eventId), SK: `MATERIAL#${presentationId}#${addedAt}#${materialId}` };
}
