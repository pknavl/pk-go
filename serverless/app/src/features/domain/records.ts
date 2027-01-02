/*
 * Everything stored alongside or on top of a record: lookup records, index attributes, dedupe
 * markers, proposal history and audit expiry. The repository and the initial-admin script both
 * use this, so that a record is filled in the same way by either.
 *
 * Node runs the script by stripping types, so imports of types here must say `type`.
 */
import { proposalHistoryPk, userPk, auditKey } from "./keys";
import { isoDateSortValue } from "../../shared/time";
import type {
  AuditEntry,
  EventRecord,
  ExpenseRecord,
  Grant,
  NotificationDelivery,
  PresenterOnEvent,
  Proposal,
  SessionRecord,
  TaskRecord,
  User,
  VenueRecord
} from "./types";

export const AUDIT_RETENTION_DAYS = 60;

export const normalizeEmail = (email: string) => email.trim().toLowerCase();

/** Names that differ only in case or spacing are the same name. */
export const foldName = (name: string) => name.trim().replace(/\s+/g, " ").toLowerCase();

export type LookupKind = "SUB" | "EMAIL" | "SLUG" | "NAME" | "SLACK" | "VENUE_NAME";

export const lookupKey = (kind: LookupKind, value: string) => ({
  PK: `${kind}#${value}`,
  SK: "LOOKUP"
});

export interface Lookup {
  PK: string;
  SK: string;
  kind: LookupKind;
}

const lookup = (kind: LookupKind, value: string | undefined): Lookup[] =>
  value ? [{ ...lookupKey(kind, value), kind }] : [];

/** The lookup records a record should have. Each value belongs to one record only. */
export function lookupsFor(entityType: string, data: unknown): Lookup[] {
  if (entityType === "User") {
    const user = data as User;
    return [
      ...lookup("SUB", user.authSubject),
      ...lookup("EMAIL", user.email && normalizeEmail(user.email)),
      ...lookup("NAME", user.displayName && foldName(user.displayName)),
      ...lookup("SLACK", user.slackUserId)
    ];
  }
  if (entityType === "Event") {
    const event = data as EventRecord;
    // An archived event gives up its address.
    return event.archivedAt ? [] : lookup("SLUG", event.slug);
  }
  if (entityType === "Venue") {
    return lookup("VENUE_NAME", foldName((data as VenueRecord).name));
  }
  return [];
}

export const lookupKeysAttribute = (lookups: Lookup[]) =>
  lookups.length > 0
    ? lookups
        .map((entry) => entry.PK)
        .sort()
        .join("\n")
    : undefined;

export const openTaskStatuses = ["open", "claimed", "in_progress"];

/** Whether a reminder for this task is still to come. One due after it expires never is. */
export function hasReminderAhead(task: TaskRecord): boolean {
  return Boolean(
    openTaskStatuses.includes(task.status) &&
    task.nextReminderAt &&
    !(task.expiresAt && task.expiresAt <= task.nextReminderAt)
  );
}

export interface IndexAttributes {
  TypePK?: string;
  TypeSK?: string;
  PersonPK?: string;
  PersonSK?: string;
  DuePK?: string;
  DueSK?: string;
}

const byType = (TypePK: string, TypeSK: string) => ({ TypePK, TypeSK });

/** The attributes that put a record in the ByType, ByPerson and DueWork indexes. */
export function indexAttributes(
  entityType: string,
  data: unknown,
  context: { eventDate?: string } = {}
): IndexAttributes {
  switch (entityType) {
    case "User":
      return byType("USER", (data as User).userId);
    case "Grant": {
      const grant = data as Grant;
      return byType("GRANT", `${grant.userId}#${grant.grantId}`);
    }
    case "Event": {
      const event = data as EventRecord;
      return byType("EVENT", isoDateSortValue(event.date, event.eventId));
    }
    case "Session": {
      const session = data as SessionRecord;
      return byType("SESSION", isoDateSortValue(session.date, session.sessionId));
    }
    case "PresenterOnEvent": {
      const record = data as PresenterOnEvent;
      return {
        ...byType("PRESENTER", `${record.eventId}#${record.userId}`),
        PersonPK: userPk(record.userId),
        PersonSK: `PRESENTED#${isoDateSortValue(context.eventDate, record.eventId)}`
      };
    }
    case "EventRsvp": {
      const rsvp = data as { eventId: string; userId: string };
      return { PersonPK: userPk(rsvp.userId), PersonSK: `RSVP#${rsvp.eventId}` };
    }
    case "Proposal": {
      const proposal = data as Proposal;
      return {
        PersonPK: userPk(proposal.userId),
        PersonSK: `PROPOSAL#${isoDateSortValue(proposal.submittedAt, proposal.proposalId)}`
      };
    }
    case "Task": {
      const task = data as TaskRecord;
      const state = openTaskStatuses.includes(task.status) ? "OPEN" : "DONE";
      return {
        ...byType(`TASK#${state}`, `${task.eventId}#${task.taskId}`),
        ...(hasReminderAhead(task)
          ? { DuePK: "REMIND", DueSK: `${task.nextReminderAt}#${task.taskId}` }
          : {})
      };
    }
    case "NotificationDelivery": {
      const notification = data as NotificationDelivery;
      return notification.state === "queued"
        ? { DuePK: "SEND", DueSK: `${notification.createdAt}#${notification.notificationId}` }
        : {};
    }
    case "Venue":
      return byType("VENUE", (data as VenueRecord).venueId);
    case "Expense": {
      const expense = data as ExpenseRecord;
      return byType("EXPENSE", isoDateSortValue(expense.occurredAt, expense.expenseId));
    }
    default:
      return {};
  }
}

/** That someone has been told something on a channel, so that they are not told it twice. */
export const dedupeRecordKey = (userId: string, channel: string, dedupeKey: string) => ({
  PK: userPk(userId),
  SK: `DEDUPE#${channel}#${dedupeKey}`
});

/** What the audit table's entries are grouped by, to list the latest changes to anything. */
export const auditMonth = (timestamp: string) => timestamp.slice(0, 7);

/** An audit entry as the audit table holds it. */
export function expiringAuditItem(entry: AuditEntry) {
  return {
    ...auditKey(entry.entityType, entry.entityId, entry.timestamp, entry.auditId),
    entityType: "AuditEntry",
    data: entry,
    auditId: entry.auditId,
    actorUserId: entry.actorUserId,
    auditedEntityType: entry.entityType,
    auditedEntityId: entry.entityId,
    action: entry.action,
    timestamp: entry.timestamp,
    auditMonth: auditMonth(entry.timestamp),
    // When it is removed, in seconds.
    ttl: Math.floor(Date.parse(entry.timestamp) / 1000) + AUDIT_RETENTION_DAYS * 24 * 60 * 60
  };
}

/** One change of a proposal's status, or of who is handling it. Kept for as long as it is. */
export interface ProposalChange {
  proposalId: string;
  auditId: string;
  at: string;
  actorUserId: string;
  status?: Proposal["status"];
  assigneeIds?: string[];
  /** Whoever made the change took it on themselves. */
  tookItOn?: boolean;
}

/** What an audit entry adds to a proposal's history, if anything. */
export function proposalChangeFrom(entry: AuditEntry): ProposalChange | undefined {
  const common = { auditId: entry.auditId, at: entry.timestamp, actorUserId: entry.actorUserId };

  if (entry.entityType === "Proposal") {
    const before = (entry.before as Partial<Proposal> | undefined)?.status;
    const status = (entry.after as Partial<Proposal> | undefined)?.status;
    return status && status !== before
      ? { ...common, proposalId: entry.entityId, status }
      : undefined;
  }

  if (entry.entityType !== "Task") {
    return undefined;
  }
  const before = entry.before as TaskRecord | undefined;
  const after = entry.after as TaskRecord | undefined;
  const [generator, proposalId] = after?.generatorId?.split(":") ?? [];
  if (
    generator !== "proposal-review" ||
    !proposalId ||
    !before?.assigneeIds ||
    !after?.assigneeIds ||
    before.assigneeIds.join() === after.assigneeIds.join()
  ) {
    return undefined;
  }

  return {
    ...common,
    proposalId,
    assigneeIds: after.assigneeIds,
    tookItOn:
      !before.assigneeIds.includes(entry.actorUserId) &&
      after.assigneeIds.includes(entry.actorUserId)
  };
}

export const proposalChangeItem = (change: ProposalChange) => ({
  PK: proposalHistoryPk(change.proposalId),
  SK: `${change.at}#${change.auditId}`,
  entityType: "ProposalChange",
  data: change
});
