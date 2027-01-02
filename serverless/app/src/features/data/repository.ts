import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  DeleteCommand,
  BatchGetCommand,
  type BatchGetCommandOutput,
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
  TransactWriteCommand,
  UpdateCommand
} from "@aws-sdk/lib-dynamodb";
import { conflict, badRequest } from "../../shared/app-error";
import {
  dedupeRecordKey,
  AUDIT_RETENTION_DAYS,
  auditMonth,
  expiringAuditItem,
  foldName,
  indexAttributes,
  lookupKey,
  lookupKeysAttribute,
  lookupsFor,
  normalizeEmail,
  openTaskStatuses,
  proposalChangeFrom,
  proposalChangeItem,
  type Lookup,
  type LookupKind,
  type ProposalChange
} from "../domain/records";
import { noteWrite, recentWrites } from "./recent-writes";
import {
  auditPk,
  commentKey,
  eventMetaKey,
  expenseKey,
  eventPk,
  eventRsvpKey,
  grantIdFor,
  grantKey,
  notificationKey,
  presentationKey,
  proposalKey,
  proposalIntakeKey,
  proposalHistoryPk,
  PROPOSAL_PK,
  materialKey,
  presenterKey,
  sessionKey,
  redirectsKey,
  taskKey,
  taskLookupKey,
  taskTriggerKey,
  TASK_TRIGGER_PK,
  triggeredTaskKey,
  triggerFiringKey,
  venueKey,
  userPk,
  userProfileKey
} from "../domain/keys";
import type {
  AuditEntry,
  CommentRecord,
  EventRecord,
  EventRsvp,
  ExpenseRecord,
  Grant,
  NotificationDelivery,
  Presentation,
  PresentationMaterial,
  PresenterOnEvent,
  Proposal,
  ProposalIntake,
  SessionRecord,
  RedirectsRecord,
  TaskRecord,
  User,
  VenueRecord
} from "../domain/types";
import type { TaskTrigger } from "../domain/task-triggers";
import type { TaskTriggerStore, TriggerFiring } from "../task-triggers/store";

const TABLE_NAME = process.env.APP_TABLE_NAME;
const AUDIT_TABLE_NAME = process.env.AUDIT_TABLE_NAME;

if (!TABLE_NAME || !AUDIT_TABLE_NAME) {
  throw new Error("APP_TABLE_NAME and AUDIT_TABLE_NAME are required");
}

// Records carry optional fields that are often undefined, which DynamoDB rejects.
const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}), {
  marshallOptions: { removeUndefinedValues: true }
});

interface TableItem {
  PK: string;
  SK: string;
  entityType: string;
  data: unknown;
  [key: string]: unknown;
}

interface TaskLookupRecord {
  taskId: string;
  eventId: string;
}

async function queryPartition(
  PK: string,
  beginsWith?: string,
  tableName = TABLE_NAME
): Promise<TableItem[]> {
  let items: TableItem[] = [];
  let ExclusiveStartKey: Record<string, unknown> | undefined;

  do {
    const result = await ddb.send(
      new QueryCommand({
        TableName: tableName,
        KeyConditionExpression: beginsWith ? "PK = :pk AND begins_with(SK, :sk)" : "PK = :pk",
        ExpressionAttributeValues: beginsWith
          ? {
              ":pk": PK,
              ":sk": beginsWith
            }
          : {
              ":pk": PK
            },
        // What was just written has to be seen.
        ConsistentRead: true,
        ExclusiveStartKey
      })
    );

    items = items.concat((result.Items ?? []) as TableItem[]);
    ExclusiveStartKey = result.LastEvaluatedKey;
  } while (ExclusiveStartKey);

  return items;
}

/** Where a page of the audit log carries on from. Anything unreadable starts at the top. */
function pageStart(after?: string): { month: string; key?: Record<string, unknown> } | undefined {
  try {
    const held = JSON.parse(Buffer.from(after ?? "", "base64url").toString());
    return /^\d{4}-\d{2}$/.test(held.month) ? held : undefined;
  } catch {
    return undefined;
  }
}

function monthBefore(month: string): string {
  const [year, number] = month.split("-").map(Number);
  return auditMonth(new Date(Date.UTC(year!, number! - 2, 1)).toISOString());
}

/**
 * All of one type, in the order of the sort key. The index lags behind writes: what is returned
 * can be a moment old, and something just made can be missing, unless this person made it (see
 * `recent-writes.ts`).
 */
async function queryByType(
  type: string,
  between?: [from: string, to: string]
): Promise<TableItem[]> {
  let items: TableItem[] = [];
  let ExclusiveStartKey: Record<string, unknown> | undefined;

  do {
    const result = await ddb.send(
      new QueryCommand({
        TableName: TABLE_NAME,
        IndexName: "ByType",
        KeyConditionExpression: between
          ? "TypePK = :type AND TypeSK BETWEEN :from AND :to"
          : "TypePK = :type",
        ExpressionAttributeValues: between
          ? { ":type": type, ":from": between[0], ":to": between[1] }
          : { ":type": type },
        ExclusiveStartKey
      })
    );

    items = items.concat((result.Items ?? []) as TableItem[]);
    ExclusiveStartKey = result.LastEvaluatedKey;
  } while (ExclusiveStartKey);

  return withRecentWrites(items, "TypeSK", (item) => {
    const sort = String(item.TypeSK);
    return item.TypePK === type && (!between || (sort >= between[0] && sort <= between[1]));
  });
}

const itemId = ({ PK, SK }: { PK?: unknown; SK?: unknown }) => `${PK}\n${SK}`;

/** Puts what an index returned right about the records this person has just written. */
async function withRecentWrites(
  found: TableItem[],
  sortKey: "TypeSK" | "PersonSK",
  belongs: (item: TableItem) => boolean
): Promise<TableItem[]> {
  const written = recentWrites();
  if (written.length === 0) {
    return found;
  }

  const stale = new Set(written.map(itemId));
  return [
    ...found.filter((item) => !stale.has(itemId(item))),
    ...(await currentItems(written)).filter(belongs)
  ].sort((left, right) => String(left[sortKey]).localeCompare(String(right[sortKey])));
}

/**
 * The records themselves, as they are now, of items an index returned. For anything that is
 * written back or that decides what may be done. Those since deleted are left out.
 */
async function currentItems(found: { PK?: unknown; SK?: unknown }[]): Promise<TableItem[]> {
  const current = new Map<string, TableItem>();

  for (let start = 0; start < found.length; start += 100) {
    let keys: Record<string, unknown>[] | undefined = found
      .slice(start, start + 100)
      .map(({ PK, SK }) => ({ PK, SK }));
    for (let attempt = 0; keys?.length; attempt += 1) {
      if (attempt > 0) {
        await new Promise((resolve) => setTimeout(resolve, Math.min(50 * 2 ** attempt, 1000)));
      }
      const result: BatchGetCommandOutput = await ddb.send(
        new BatchGetCommand({
          RequestItems: { [TABLE_NAME!]: { Keys: keys, ConsistentRead: true } }
        })
      );
      for (const item of (result.Responses?.[TABLE_NAME!] ?? []) as TableItem[]) {
        current.set(itemId(item), item);
      }
      keys = result.UnprocessedKeys?.[TABLE_NAME!]?.Keys;
    }
  }

  return found.flatMap((item) => current.get(itemId(item)) ?? []);
}

/** What a person is part of, from the ByPerson index, which lags behind writes. */
async function queryByPerson(userId: string, beginsWith?: string): Promise<TableItem[]> {
  let items: TableItem[] = [];
  let ExclusiveStartKey: Record<string, unknown> | undefined;

  do {
    const result = await ddb.send(
      new QueryCommand({
        TableName: TABLE_NAME,
        IndexName: "ByPerson",
        KeyConditionExpression: beginsWith
          ? "PersonPK = :person AND begins_with(PersonSK, :sk)"
          : "PersonPK = :person",
        ExpressionAttributeValues: beginsWith
          ? { ":person": userPk(userId), ":sk": beginsWith }
          : { ":person": userPk(userId) },
        ExclusiveStartKey
      })
    );

    items = items.concat((result.Items ?? []) as TableItem[]);
    ExclusiveStartKey = result.LastEvaluatedKey;
  } while (ExclusiveStartKey);

  return withRecentWrites(
    items,
    "PersonSK",
    (item) =>
      item.PersonPK === userPk(userId) &&
      (!beginsWith || String(item.PersonSK).startsWith(beginsWith))
  );
}

/** Notes a record that an index lists. */
function noteListed(item: Record<string, unknown> | undefined): void {
  if (item?.TypePK || item?.PersonPK) {
    noteWrite(item as { PK: string; SK: string });
  }
}

async function putTableItem(item: TableItem): Promise<void> {
  await ddb.send(
    new PutCommand({
      TableName: TABLE_NAME,
      Item: item
    })
  );
  noteListed(item);
}

async function getTableItem(PK: string, SK: string): Promise<TableItem | undefined> {
  const result = await ddb.send(
    new GetCommand({
      TableName: TABLE_NAME,
      Key: { PK, SK },
      ConsistentRead: true
    })
  );

  return result.Item as TableItem | undefined;
}

async function deleteTableItem(PK: string, SK: string): Promise<void> {
  const { Attributes } = await ddb.send(
    new DeleteCommand({
      TableName: TABLE_NAME,
      Key: { PK, SK },
      ReturnValues: "ALL_OLD"
    })
  );
  noteListed(Attributes);
}

/** How long one run has a notification to itself. Well over the longest a run can take. */
const CLAIM_MILLISECONDS = 10 * 60 * 1000;

const isRefusal = (error: unknown) => (error as Error).name === "ConditionalCheckFailedException";

/** The condition that a record is still exactly as it was read. */
const unchangedData = (data: unknown) => ({
  ConditionExpression: "#data = :data",
  ExpressionAttributeNames: { "#data": "data" },
  ExpressionAttributeValues: { ":data": data }
});

/** From the DueWork index, which lags behind writes: each is read as it is now. */
async function dueItems(kind: "REMIND" | "SEND", upTo?: string): Promise<TableItem[]> {
  let items: TableItem[] = [];
  let ExclusiveStartKey: Record<string, unknown> | undefined;

  do {
    const result = await ddb.send(
      new QueryCommand({
        TableName: TABLE_NAME,
        IndexName: "DueWork",
        KeyConditionExpression: upTo ? "DuePK = :kind AND DueSK <= :upTo" : "DuePK = :kind",
        ExpressionAttributeValues: upTo
          ? { ":kind": kind, ":upTo": `${upTo}#\uffff` }
          : { ":kind": kind },
        ExclusiveStartKey
      })
    );

    items = items.concat((result.Items ?? []) as TableItem[]);
    ExclusiveStartKey = result.LastEvaluatedKey;
  } while (ExclusiveStartKey);

  return currentItems(items);
}

/** Why each request of a failed transaction was refused, in order. */
const refusals = (error: unknown) =>
  ((error as { CancellationReasons?: { Code?: string }[] }).CancellationReasons ?? []).map(
    (reason) => reason.Code === "ConditionalCheckFailed"
  );

const taken: Record<LookupKind, () => Error> = {
  SUB: () => conflict("AUTH_SUBJECT_TAKEN", "That sign-in belongs to another account"),
  EMAIL: () => conflict("EMAIL_TAKEN", "That email address belongs to another account"),
  NAME: () => conflict("DISPLAY_NAME_TAKEN", "That display name is already taken"),
  SLACK: () => badRequest("SLACK_ALREADY_LINKED", "That Slack user is already linked"),
  SLUG: () => conflict("EVENT_SLUG_EXISTS", "That event address is already taken"),
  VENUE_NAME: () => conflict("VENUE_EXISTS", "A venue with that name already exists")
};

/**
 * Saves a record together with the lookup records that lead to it, refusing a value that leads
 * somewhere else.
 */
async function saveWithLookups(
  item: TableItem,
  ownerId: string,
  /** Only where there is no such record yet. */
  create = false
): Promise<void> {
  for (let attempt = 1; ; attempt += 1) {
    const previous = create ? undefined : await getTableItem(item.PK, item.SK);
    const before = previous ? lookupsFor(item.entityType, previous.data) : [];
    const after = lookupsFor(item.entityType, item.data);
    const lacks = (list: Lookup[]) => (entry: Lookup) => !list.some(({ PK }) => PK === entry.PK);
    const added = after.filter(lacks(before));
    const removed = before.filter(lacks(after));

    // The record must still have the lookups just read, or the ones removed here are wrong.
    const held = previous?.lookupKeys as string | undefined;
    const unchanged = !previous
      ? { ConditionExpression: "attribute_not_exists(PK)" }
      : held === undefined
        ? { ConditionExpression: "attribute_not_exists(lookupKeys)" }
        : {
            ConditionExpression: "lookupKeys = :held",
            ExpressionAttributeValues: { ":held": held }
          };
    const mine = { ExpressionAttributeValues: { ":owner": ownerId } };

    try {
      await ddb.send(
        new TransactWriteCommand({
          TransactItems: [
            {
              Put: {
                TableName: TABLE_NAME,
                Item: { ...item, lookupKeys: lookupKeysAttribute(after) },
                ...unchanged
              }
            },
            ...added.map(({ PK, SK }) => ({
              Put: {
                TableName: TABLE_NAME,
                Item: { PK, SK, entityType: "Lookup", ownerId },
                ConditionExpression: "attribute_not_exists(PK) OR ownerId = :owner",
                ...mine
              }
            })),
            ...removed.map(({ PK, SK }) => ({
              Delete: {
                TableName: TABLE_NAME,
                Key: { PK, SK },
                ConditionExpression: "ownerId = :owner",
                ...mine
              }
            }))
          ]
        })
      );
      noteListed(item);
      return;
    } catch (error) {
      const refused = refusals(error);
      const claimed = added.find((_, index) => refused[index + 1]);
      if (claimed) {
        throw taken[claimed.kind]();
      }
      // Changed since it was read, so read it again.
      if (!refused.some(Boolean) || attempt >= 3) {
        throw error;
      }
    }
  }
}

/** Removes the lookup records that lead to a record about to be deleted. */
async function deleteLookups(item: TableItem | undefined): Promise<void> {
  for (const entry of item ? lookupsFor(item.entityType, item.data) : []) {
    await deleteTableItem(entry.PK, entry.SK);
  }
}

function taskItems(task: TaskRecord): TableItem[] {
  return [
    {
      ...taskKey(task.eventId, task.taskId),
      entityType: "Task",
      data: task,
      eventId: task.eventId,
      taskId: task.taskId,
      status: task.status,
      dueDate: task.dueDate,
      subjectUserId: task.subjectUserId,
      assignmentMode: task.assignmentMode,
      nextReminderAt: task.nextReminderAt,
      ...indexAttributes("Task", task)
    },
    {
      ...taskLookupKey(task.taskId),
      entityType: "TaskLookup",
      data: { taskId: task.taskId, eventId: task.eventId }
    }
  ];
}

function notificationItem(notification: NotificationDelivery): TableItem {
  return {
    ...notificationKey(notification.userId, notification.createdAt, notification.notificationId),
    entityType: "NotificationDelivery",
    data: notification,
    notificationId: notification.notificationId,
    userId: notification.userId,
    channel: notification.channel,
    notificationType: notification.notificationType,
    state: notification.state,
    createdAt: notification.createdAt,
    taskId: notification.taskId,
    eventId: notification.eventId,
    ...indexAttributes("NotificationDelivery", notification)
  };
}

function firingItem(firing: TriggerFiring): TableItem {
  return {
    ...triggerFiringKey(firing.triggerId, firing.occasionKey),
    entityType: "TriggerFiring",
    data: firing
  };
}

function decodeData<T>(item: TableItem | undefined): T | undefined {
  if (!item) {
    return undefined;
  }

  return item.data as T;
}

export interface AppRepository {
  findUserById(userId: string): Promise<User | undefined>;
  findUserByEmail(email: string): Promise<User | undefined>;
  findUserByAuthSubject(authSubject: string): Promise<User | undefined>;
  /** Ignoring case and spacing. */
  findUserByDisplayName(name: string): Promise<User | undefined>;
  findUserBySlackId(slackUserId: string): Promise<User | undefined>;
  listUsers(): Promise<User[]>;
  saveUser(user: User): Promise<void>;
  listGrantsForUser(userId: string): Promise<Grant[]>;
  listAllGrants(): Promise<Grant[]>;
  saveGrant(grant: Grant): Promise<void>;
  deleteGrant(userId: string, grantId: string): Promise<void>;
  /** Sets `releasedAt`, unless the grant has been removed or issued again since it was read. */
  markGrantReleased(grant: Grant, releasedAt: string): Promise<void>;
  /** Their profile, what is filed under it, and their places on events. */
  deleteUser(userId: string): Promise<void>;
  deletePresentation(eventId: string, presentationId: string): Promise<void>;
  findEventById(eventId: string): Promise<EventRecord | undefined>;
  /** Of the events that are not archived. */
  findEventBySlug(slug: string): Promise<EventRecord | undefined>;
  listEvents(): Promise<EventRecord[]>;
  listVenues(): Promise<VenueRecord[]>;
  findVenueById(venueId: string): Promise<VenueRecord | undefined>;
  findVenueByName(name: string): Promise<VenueRecord | undefined>;
  saveVenue(venue: VenueRecord): Promise<void>;
  deleteVenue(venueId: string): Promise<void>;
  listAllPresenters(): Promise<PresenterOnEvent[]>;
  /** With `create`, refuses to write over an event that already has the ID. */
  saveEvent(event: EventRecord, options?: { create?: boolean }): Promise<void>;
  listProposals(): Promise<Proposal[]>;
  findProposal(proposalId: string): Promise<Proposal | undefined>;
  saveProposal(proposal: Proposal): Promise<void>;
  deleteProposal(proposalId: string): Promise<void>;
  /**
   * Takes one of a limited number of places in a bucket, and says whether there was one. The
   * places are removed by the table's TTL after `expiresAt`, in seconds.
   */
  claimSlot(bucket: string, limit: number, expiresAt: number): Promise<boolean>;
  findProposalIntake(): Promise<ProposalIntake | undefined>;
  saveProposalIntake(intake: ProposalIntake): Promise<void>;
  /**
   * Closes only what is still open in the same epoch, and says whether this call did it, so
   * that requests arriving together close it once.
   */
  closeProposalIntake(intake: ProposalIntake): Promise<boolean>;
  findExpenseById(expenseId: string): Promise<ExpenseRecord | undefined>;
  listExpenses(): Promise<ExpenseRecord[]>;
  saveExpense(expense: ExpenseRecord): Promise<void>;
  listEventItems(eventId: string): Promise<TableItem[]>;
  listSessionsForEvent(eventId: string): Promise<SessionRecord[]>;
  /** Of every event, optionally those dated between two dates. */
  listSessions(between?: { from: string; to: string }): Promise<SessionRecord[]>;
  findSession(eventId: string, sessionId: string): Promise<SessionRecord | undefined>;
  saveSession(session: SessionRecord): Promise<void>;
  deleteSession(eventId: string, sessionId: string): Promise<void>;
  listPresentersForEvent(eventId: string): Promise<PresenterOnEvent[]>;
  listPresentationsForUser(userId: string): Promise<PresenterOnEvent[]>;
  findPresenterOnEvent(eventId: string, userId: string): Promise<PresenterOnEvent | undefined>;
  savePresenterOnEvent(record: PresenterOnEvent, eventDate?: string): Promise<void>;
  deletePresenterOnEvent(eventId: string, userId: string): Promise<void>;
  findPresentation(eventId: string, presentationId: string): Promise<Presentation | undefined>;
  listPresentations(eventId: string): Promise<Presentation[]>;
  savePresentation(presentation: Presentation): Promise<void>;
  listPresentationMaterials(
    eventId: string,
    presentationId: string
  ): Promise<PresentationMaterial[]>;
  savePresentationMaterial(material: PresentationMaterial): Promise<void>;
  deletePresentationMaterial(material: PresentationMaterial): Promise<void>;
  listEventRsvps(eventId: string): Promise<EventRsvp[]>;
  saveEventRsvp(rsvp: EventRsvp): Promise<void>;
  listTasksForEvent(eventId: string): Promise<TaskRecord[]>;
  /** Of every event, and the general ones. */
  listOpenTasks(): Promise<TaskRecord[]>;
  listTasksNeedingReminder(beforeIso: string): Promise<TaskRecord[]>;
  /** Refuses, returning false, if the task has changed since `before` was read. */
  saveTaskIfUnchanged(task: TaskRecord, before: TaskRecord): Promise<boolean>;
  /** Takes a task that is past reminding out of those waiting for one. */
  retireReminder(task: TaskRecord): Promise<void>;
  findTaskById(taskId: string): Promise<TaskRecord | undefined>;
  saveTask(task: TaskRecord): Promise<void>;
  deleteTask(taskId: string, eventId: string): Promise<void>;
  listNotificationsForUser(userId: string): Promise<NotificationDelivery[]>;
  listQueuedNotifications(): Promise<NotificationDelivery[]>;
  /** Saves a new one, unless its dedupe key has been used for them on that channel. */
  queueNotification(
    notification: NotificationDelivery,
    /** Only if the task is still as given. */
    whileTask?: TaskRecord
  ): Promise<boolean>;
  /**
   * Takes a queued notification to send, as it is now. Nothing is returned if it has been dealt
   * with, or another run has it. It comes free again if that run never finishes.
   */
  claimNotification(notification: NotificationDelivery): Promise<NotificationDelivery | undefined>;
  releaseNotification(notification: NotificationDelivery): Promise<void>;
  saveNotification(notification: NotificationDelivery): Promise<void>;
  findRedirects(): Promise<RedirectsRecord | undefined>;
  saveRedirects(redirects: RedirectsRecord): Promise<void>;
  listComments(targetPk: string): Promise<CommentRecord[]>;
  saveComment(targetPk: string, comment: CommentRecord): Promise<void>;
  listProposalHistory(proposalId: string): Promise<ProposalChange[]>;
  /** For the audit log page only. Entries expire, so nothing may depend on them. */
  listAudit(entityType: string, entityId: string): Promise<AuditEntry[]>;
  /**
   * Changes to anything, newest first, a page at a time. `next` is handed back for the page
   * after it. The index lags, so a change made a moment ago can be missing.
   */
  listRecentAudit(limit: number, after?: string): Promise<{ entries: AuditEntry[]; next?: string }>;
  saveAudit(entry: AuditEntry): Promise<void>;
}

/** The id of the record a lookup leads to. */
async function ownerBy(kind: LookupKind, value: string): Promise<string | undefined> {
  const key = lookupKey(kind, value);
  return (await getTableItem(key.PK, key.SK))?.ownerId as string | undefined;
}

class DynamoAppRepository implements AppRepository, TaskTriggerStore {
  async findUserById(userId: string): Promise<User | undefined> {
    return decodeData<User>(
      await getTableItem(userProfileKey(userId).PK, userProfileKey(userId).SK)
    );
  }

  /** Read back and checked, so that a lookup left behind never leads to the wrong person. */
  private async findUserBy(
    kind: LookupKind,
    value: string,
    matches: (user: User) => boolean
  ): Promise<User | undefined> {
    const userId = await ownerBy(kind, value);
    const user = userId ? await this.findUserById(userId) : undefined;
    return user && matches(user) ? user : undefined;
  }

  findUserByEmail(email: string): Promise<User | undefined> {
    const address = normalizeEmail(email);
    return this.findUserBy(
      "EMAIL",
      address,
      (user) => normalizeEmail(user.email ?? "") === address
    );
  }

  findUserByAuthSubject(authSubject: string): Promise<User | undefined> {
    return this.findUserBy("SUB", authSubject, (user) => user.authSubject === authSubject);
  }

  findUserByDisplayName(name: string): Promise<User | undefined> {
    const folded = foldName(name);
    return this.findUserBy("NAME", folded, (user) => foldName(user.displayName) === folded);
  }

  findUserBySlackId(slackUserId: string): Promise<User | undefined> {
    return this.findUserBy("SLACK", slackUserId, (user) => user.slackUserId === slackUserId);
  }

  async listUsers(): Promise<User[]> {
    const items = await queryByType("USER");
    return items
      .map((item) => item.data as User)
      .sort((left, right) => left.displayName.localeCompare(right.displayName));
  }

  async saveUser(user: User): Promise<void> {
    const key = userProfileKey(user.userId);
    await saveWithLookups(
      {
        PK: key.PK,
        SK: key.SK,
        entityType: "User",
        data: user,
        userId: user.userId,
        status: user.status,
        emailNormalized: user.email?.trim().toLowerCase(),
        displayName: user.displayName,
        createdAt: user.createdAt,
        ...indexAttributes("User", user)
      },
      user.userId
    );
  }

  async deleteUser(userId: string): Promise<void> {
    const profile = userProfileKey(userId);
    await deleteLookups(await getTableItem(profile.PK, profile.SK));
    // Their own records, and what they are part of elsewhere. A proposal is removed by itself.
    const theirs = [
      ...(await queryPartition(userPk(userId))),
      ...(await queryByPerson(userId)).filter((item) =>
        ["PresenterOnEvent", "EventRsvp"].includes(item.entityType)
      )
    ];
    for (const { PK, SK } of theirs) {
      await deleteTableItem(PK, String(SK));
    }
  }

  async deletePresentation(eventId: string, presentationId: string): Promise<void> {
    const key = presentationKey(eventId, presentationId);
    await deleteTableItem(key.PK, key.SK);
  }

  async listGrantsForUser(userId: string): Promise<Grant[]> {
    const items = await queryPartition(userPk(userId), "GRANT#");
    return items.map((item) => item.data as Grant);
  }

  async listAllGrants(): Promise<Grant[]> {
    const items = await currentItems(await queryByType("GRANT"));
    return items.map((item) => item.data as Grant);
  }

  async saveGrant(grant: Grant): Promise<void> {
    const key = grantKey(grant);
    await putTableItem({
      PK: key.PK,
      SK: key.SK,
      entityType: "Grant",
      data: {
        ...grant,
        grantId: grant.grantId || grantIdFor(grant)
      },
      userId: grant.userId,
      grantId: grant.grantId || grantIdFor(grant),
      kind: grant.kind,
      role: grant.role,
      eventId: grant.eventId,
      grantedAt: grant.grantedAt,
      ...indexAttributes("Grant", { ...grant, grantId: grant.grantId || grantIdFor(grant) })
    });
  }

  async deleteGrant(userId: string, grantId: string): Promise<void> {
    const grants = await this.listGrantsForUser(userId);
    const grant = grants.find((entry) => entry.grantId === grantId);
    if (!grant) {
      return;
    }

    const key = grantKey(grant);
    await deleteTableItem(key.PK, key.SK);
  }

  async markGrantReleased(grant: Grant, releasedAt: string): Promise<void> {
    const { PK, SK } = grantKey(grant);
    try {
      await ddb.send(
        new UpdateCommand({
          TableName: TABLE_NAME,
          Key: { PK, SK },
          UpdateExpression: "SET #data.#released = :released",
          ConditionExpression: "#data.#granted = :granted",
          ExpressionAttributeNames: {
            "#data": "data",
            "#released": "releasedAt",
            "#granted": "grantedAt"
          },
          ExpressionAttributeValues: { ":released": releasedAt, ":granted": grant.grantedAt }
        })
      );
    } catch (error) {
      if ((error as Error).name !== "ConditionalCheckFailedException") {
        throw error;
      }
    }
  }

  async findEventById(eventId: string): Promise<EventRecord | undefined> {
    const key = eventMetaKey(eventId);
    return decodeData<EventRecord>(await getTableItem(key.PK, key.SK));
  }

  async findEventBySlug(slug: string): Promise<EventRecord | undefined> {
    const eventId = await ownerBy("SLUG", slug);
    const event = eventId ? await this.findEventById(eventId) : undefined;
    return event && event.slug === slug && !event.archivedAt ? event : undefined;
  }

  async listEvents(): Promise<EventRecord[]> {
    const items = await currentItems(await queryByType("EVENT"));
    return items
      .map((item) => item.data as EventRecord)
      .sort((left, right) => left.date.localeCompare(right.date));
  }

  async saveEvent(event: EventRecord, options?: { create?: boolean }): Promise<void> {
    const key = eventMetaKey(event.eventId);
    await saveWithLookups(
      {
        PK: key.PK,
        SK: key.SK,
        entityType: "Event",
        data: event,
        eventId: event.eventId,
        slug: event.slug,
        date: event.date,
        status: event.status,
        archivedAt: event.archivedAt,
        ...indexAttributes("Event", event)
      },
      event.eventId,
      options?.create
    );
  }

  async listProposals(): Promise<Proposal[]> {
    const items = await queryPartition(PROPOSAL_PK);
    return items
      .map((item) => item.data as Proposal)
      .sort((left, right) => right.submittedAt.localeCompare(left.submittedAt));
  }

  async findProposal(proposalId: string): Promise<Proposal | undefined> {
    const key = proposalKey(proposalId);
    return decodeData<Proposal>(await getTableItem(key.PK, key.SK));
  }

  async saveProposal(proposal: Proposal): Promise<void> {
    await putTableItem({
      ...proposalKey(proposal.proposalId),
      entityType: "Proposal",
      data: proposal,
      userId: proposal.userId,
      status: proposal.status,
      ...indexAttributes("Proposal", proposal)
    });
  }

  async deleteProposal(proposalId: string): Promise<void> {
    for (const { PK, SK } of await queryPartition(proposalHistoryPk(proposalId))) {
      await deleteTableItem(PK, SK);
    }
    const key = proposalKey(proposalId);
    await deleteTableItem(key.PK, key.SK);
  }

  async claimSlot(bucket: string, limit: number, expiresAt: number): Promise<boolean> {
    const PK = `RATE#${bucket}`;
    for (let slot = (await queryPartition(PK)).length; slot < limit; slot += 1) {
      try {
        // The condition keeps requests that arrive together from taking the same place.
        await ddb.send(
          new PutCommand({
            TableName: TABLE_NAME,
            Item: { PK, SK: `SLOT#${slot}`, entityType: "RateSlot", ttl: expiresAt },
            ConditionExpression: "attribute_not_exists(PK)"
          })
        );
        return true;
      } catch (error) {
        if ((error as Error).name !== "ConditionalCheckFailedException") {
          throw error;
        }
      }
    }

    return false;
  }

  async findProposalIntake(): Promise<ProposalIntake | undefined> {
    const key = proposalIntakeKey();
    return decodeData<ProposalIntake>(await getTableItem(key.PK, key.SK));
  }

  async saveProposalIntake(intake: ProposalIntake): Promise<void> {
    await putTableItem({ ...proposalIntakeKey(), entityType: "ProposalIntake", data: intake });
  }

  async closeProposalIntake(intake: ProposalIntake): Promise<boolean> {
    try {
      await ddb.send(
        new PutCommand({
          TableName: TABLE_NAME,
          Item: { ...proposalIntakeKey(), entityType: "ProposalIntake", data: intake },
          ConditionExpression:
            "attribute_not_exists(PK) OR (#data.#open = :open AND #data.#epoch = :epoch)",
          ExpressionAttributeNames: { "#data": "data", "#open": "open", "#epoch": "epoch" },
          ExpressionAttributeValues: { ":open": true, ":epoch": intake.epoch }
        })
      );
      return true;
    } catch (error) {
      if ((error as Error).name === "ConditionalCheckFailedException") {
        return false;
      }
      throw error;
    }
  }

  async findExpenseById(expenseId: string): Promise<ExpenseRecord | undefined> {
    const key = expenseKey(expenseId);
    return decodeData<ExpenseRecord>(await getTableItem(key.PK, key.SK));
  }

  async listExpenses(): Promise<ExpenseRecord[]> {
    const items = await queryByType("EXPENSE");
    return items
      .map((item) => item.data as ExpenseRecord)
      .sort((left, right) => right.occurredAt.localeCompare(left.occurredAt));
  }

  async saveExpense(expense: ExpenseRecord): Promise<void> {
    const key = expenseKey(expense.expenseId);
    await putTableItem({
      PK: key.PK,
      SK: key.SK,
      entityType: "Expense",
      data: expense,
      expenseId: expense.expenseId,
      eventId: expense.eventId,
      status: expense.status,
      occurredAt: expense.occurredAt,
      paidByUserId: expense.paidByUserId,
      ...indexAttributes("Expense", expense)
    });
  }

  listEventItems(eventId: string): Promise<TableItem[]> {
    return queryPartition(eventPk(eventId));
  }

  async listSessionsForEvent(eventId: string): Promise<SessionRecord[]> {
    const items = await queryPartition(eventPk(eventId), "SESSION#");
    return items
      .map((item) => item.data as SessionRecord)
      .sort((left, right) => left.date.localeCompare(right.date));
  }

  async findSession(eventId: string, sessionId: string): Promise<SessionRecord | undefined> {
    const key = sessionKey(eventId, sessionId);
    return decodeData<SessionRecord>(await getTableItem(key.PK, key.SK));
  }

  async listSessions(between?: { from: string; to: string }): Promise<SessionRecord[]> {
    const items = await currentItems(
      await queryByType("SESSION", between && [between.from, `${between.to}\uffff`])
    );
    return items
      .map((item) => item.data as SessionRecord)
      .sort((left, right) => left.date.localeCompare(right.date));
  }

  async saveSession(session: SessionRecord): Promise<void> {
    const key = sessionKey(session.eventId, session.sessionId);
    await putTableItem({
      PK: key.PK,
      SK: key.SK,
      entityType: "Session",
      data: session,
      eventId: session.eventId,
      sessionId: session.sessionId,
      kind: session.kind,
      date: session.date,
      ...indexAttributes("Session", session)
    });
  }

  async deleteSession(eventId: string, sessionId: string): Promise<void> {
    const key = sessionKey(eventId, sessionId);
    await deleteTableItem(key.PK, key.SK);
  }

  async listPresentersForEvent(eventId: string): Promise<PresenterOnEvent[]> {
    const items = await queryPartition(eventPk(eventId), "PRESENTER#");
    return items.map((item) => item.data as PresenterOnEvent);
  }

  async listPresentationsForUser(userId: string): Promise<PresenterOnEvent[]> {
    const items = await currentItems(await queryByPerson(userId, "PRESENTED#"));
    return items
      .map((item) => item.data as PresenterOnEvent)
      .sort((left, right) => left.eventId.localeCompare(right.eventId));
  }

  async findPresenterOnEvent(
    eventId: string,
    userId: string
  ): Promise<PresenterOnEvent | undefined> {
    const key = presenterKey(eventId, userId);
    return decodeData<PresenterOnEvent>(await getTableItem(key.PK, key.SK));
  }

  async savePresenterOnEvent(record: PresenterOnEvent, eventDate?: string): Promise<void> {
    const key = presenterKey(record.eventId, record.userId);
    await putTableItem({
      PK: key.PK,
      SK: key.SK,
      entityType: "PresenterOnEvent",
      data: record,
      eventId: record.eventId,
      userId: record.userId,
      pipelineStatus: record.pipelineStatus,
      confirmedAt: record.confirmedAt,
      ...indexAttributes("PresenterOnEvent", record, { eventDate })
    });
  }

  async deletePresenterOnEvent(eventId: string, userId: string): Promise<void> {
    const key = presenterKey(eventId, userId);
    await deleteTableItem(key.PK, key.SK);
  }

  async findPresentation(
    eventId: string,
    presentationId: string
  ): Promise<Presentation | undefined> {
    const key = presentationKey(eventId, presentationId);
    return decodeData<Presentation>(await getTableItem(key.PK, key.SK));
  }

  async listPresentations(eventId: string): Promise<Presentation[]> {
    const items = await queryPartition(eventPk(eventId), "PRESENTATION#");
    return items.map((item) => item.data as Presentation);
  }

  async savePresentation(presentation: Presentation): Promise<void> {
    await putTableItem({
      ...presentationKey(presentation.eventId, presentation.presentationId),
      entityType: "Presentation",
      data: presentation,
      eventId: presentation.eventId
    });
  }

  async listPresentationMaterials(
    eventId: string,
    presentationId: string
  ): Promise<PresentationMaterial[]> {
    const items = await queryPartition(eventPk(eventId), `MATERIAL#${presentationId}#`);
    return items.map((item) => item.data as PresentationMaterial);
  }

  async savePresentationMaterial(material: PresentationMaterial): Promise<void> {
    await putTableItem({
      ...materialKey(material),
      entityType: "PresentationMaterial",
      data: material,
      eventId: material.eventId
    });
  }

  async deletePresentationMaterial(material: PresentationMaterial): Promise<void> {
    const key = materialKey(material);
    await deleteTableItem(key.PK, key.SK);
  }

  async listEventRsvps(eventId: string): Promise<EventRsvp[]> {
    const items = await queryPartition(eventPk(eventId), "RSVP#");
    return items.map((item) => item.data as EventRsvp);
  }

  async saveEventRsvp(rsvp: EventRsvp): Promise<void> {
    await putTableItem({
      ...eventRsvpKey(rsvp.eventId, rsvp.userId),
      entityType: "EventRsvp",
      data: rsvp,
      eventId: rsvp.eventId,
      userId: rsvp.userId,
      ...indexAttributes("EventRsvp", rsvp)
    });
  }

  async listTasksForEvent(eventId: string): Promise<TaskRecord[]> {
    const items = await queryPartition(eventPk(eventId), "TASK#");
    return items
      .map((item) => item.data as TaskRecord)
      .sort((left, right) => (left.dueDate ?? "9999").localeCompare(right.dueDate ?? "9999"));
  }

  async listOpenTasks(): Promise<TaskRecord[]> {
    const items = await queryByType("TASK#OPEN");
    return items.map((item) => item.data as TaskRecord);
  }

  async listTasksNeedingReminder(beforeIso: string): Promise<TaskRecord[]> {
    const items = await dueItems("REMIND", beforeIso);
    return items
      .map((item) => item.data as TaskRecord)
      .filter(
        (task) =>
          openTaskStatuses.includes(task.status) &&
          typeof task.nextReminderAt === "string" &&
          task.nextReminderAt <= beforeIso
      )
      .sort((left, right) => (left.nextReminderAt ?? "").localeCompare(right.nextReminderAt ?? ""));
  }

  async saveTaskIfUnchanged(task: TaskRecord, before: TaskRecord): Promise<boolean> {
    const [record, lookup] = taskItems(task);
    try {
      await ddb.send(
        new TransactWriteCommand({
          TransactItems: [
            { Put: { TableName: TABLE_NAME, Item: record, ...unchangedData(before) } },
            { Put: { TableName: TABLE_NAME, Item: lookup } }
          ]
        })
      );
      noteListed(record);
      return true;
    } catch (error) {
      if (refusals(error)[0]) {
        return false;
      }
      throw error;
    }
  }

  async retireReminder(task: TaskRecord): Promise<void> {
    try {
      await ddb.send(
        new UpdateCommand({
          TableName: TABLE_NAME,
          Key: taskKey(task.eventId, task.taskId),
          UpdateExpression: "REMOVE DuePK, DueSK",
          ...unchangedData(task)
        })
      );
    } catch (error) {
      if (!isRefusal(error)) {
        throw error;
      }
    }
  }

  async findTaskById(taskId: string): Promise<TaskRecord | undefined> {
    const lookup = decodeData<TaskLookupRecord>(
      await getTableItem(taskLookupKey(taskId).PK, taskLookupKey(taskId).SK)
    );

    if (!lookup) {
      return undefined;
    }

    const key = taskKey(lookup.eventId, lookup.taskId);
    return decodeData<TaskRecord>(await getTableItem(key.PK, key.SK));
  }

  async saveTask(task: TaskRecord): Promise<void> {
    await ddb.send(
      new TransactWriteCommand({
        TransactItems: taskItems(task).map((Item) => ({ Put: { TableName: TABLE_NAME, Item } }))
      })
    );
    noteListed(taskItems(task)[0]);
  }

  async listTaskTriggers(): Promise<TaskTrigger[]> {
    const items = await queryPartition(TASK_TRIGGER_PK);
    return items
      .map((item) => item.data as TaskTrigger)
      .sort((left, right) => left.createdAt.localeCompare(right.createdAt));
  }

  async findTaskTrigger(triggerId: string): Promise<TaskTrigger | undefined> {
    const key = taskTriggerKey(triggerId);
    return decodeData<TaskTrigger>(await getTableItem(key.PK, key.SK));
  }

  async saveTaskTrigger(trigger: TaskTrigger): Promise<void> {
    await putTableItem({
      ...taskTriggerKey(trigger.triggerId),
      entityType: "TaskTrigger",
      data: trigger
    });
  }

  async deleteTaskTrigger(triggerId: string): Promise<void> {
    const key = taskTriggerKey(triggerId);
    await deleteTableItem(key.PK, key.SK);
  }

  async findTriggerFiring(
    triggerId: string,
    occasionKey: string
  ): Promise<TriggerFiring | undefined> {
    const key = triggerFiringKey(triggerId, occasionKey);
    return decodeData<TriggerFiring>(await getTableItem(key.PK, key.SK));
  }

  async startTriggerFiring(firing: TriggerFiring): Promise<boolean> {
    try {
      await ddb.send(
        new PutCommand({
          TableName: TABLE_NAME,
          Item: firingItem(firing),
          ConditionExpression: "attribute_not_exists(PK)"
        })
      );
      return true;
    } catch (error) {
      if ((error as Error).name !== "ConditionalCheckFailedException") {
        throw error;
      }
      return false;
    }
  }

  async finishTriggerFiring(firing: TriggerFiring): Promise<void> {
    await putTableItem(firingItem({ ...firing, done: true }));
  }

  async listTriggeredSlots(triggerId: string, occasionKey: string): Promise<string[]> {
    const { PK, SK } = triggeredTaskKey(triggerId, occasionKey, "");
    const items = await queryPartition(PK, SK);
    return items.map((item) => item.SK.slice(SK.length));
  }

  async createTriggeredTask(task: TaskRecord, occasionKey: string, slot: string): Promise<boolean> {
    const marker = {
      ...triggeredTaskKey(task.trigger!.triggerId, occasionKey, slot),
      entityType: "TriggeredTask",
      data: { taskId: task.taskId }
    };
    try {
      // Together, so that there is never a marker without its task, or a second task.
      await ddb.send(
        new TransactWriteCommand({
          TransactItems: [
            {
              Put: {
                TableName: TABLE_NAME,
                Item: marker,
                ConditionExpression: "attribute_not_exists(PK)"
              }
            },
            ...taskItems(task).map((Item) => ({ Put: { TableName: TABLE_NAME, Item } }))
          ]
        })
      );
      noteListed(taskItems(task)[0]);
      return true;
    } catch (error) {
      const reasons = (error as { CancellationReasons?: { Code?: string }[] }).CancellationReasons;
      if (reasons?.[0]?.Code !== "ConditionalCheckFailed") {
        throw error;
      }
      return false;
    }
  }

  async deleteTask(taskId: string, eventId: string): Promise<void> {
    await ddb.send(
      new TransactWriteCommand({
        TransactItems: [taskKey(eventId, taskId), taskLookupKey(taskId)].map((Key) => ({
          Delete: { TableName: TABLE_NAME, Key }
        }))
      })
    );
    noteWrite(taskKey(eventId, taskId));
  }

  async listNotificationsForUser(userId: string): Promise<NotificationDelivery[]> {
    const items = await queryPartition(userPk(userId), "NOTIFICATION#");
    return items.map((item) => item.data as NotificationDelivery);
  }

  async listQueuedNotifications(): Promise<NotificationDelivery[]> {
    const items = await dueItems("SEND");
    return items
      .map((item) => item.data as NotificationDelivery)
      .filter((notification) => notification.state === "queued")
      .sort((left, right) => left.createdAt.localeCompare(right.createdAt));
  }

  async claimNotification(
    notification: NotificationDelivery
  ): Promise<NotificationDelivery | undefined> {
    const now = Date.now();
    try {
      const result = await ddb.send(
        new UpdateCommand({
          TableName: TABLE_NAME,
          Key: notificationKey(
            notification.userId,
            notification.createdAt,
            notification.notificationId
          ),
          UpdateExpression: "SET claimedUntil = :until",
          ConditionExpression:
            "#state = :queued AND (attribute_not_exists(claimedUntil) OR claimedUntil < :now)",
          ExpressionAttributeNames: { "#state": "state" },
          ExpressionAttributeValues: {
            ":queued": "queued",
            ":now": new Date(now).toISOString(),
            ":until": new Date(now + CLAIM_MILLISECONDS).toISOString()
          },
          ReturnValues: "ALL_NEW"
        })
      );
      return result.Attributes?.data as NotificationDelivery;
    } catch (error) {
      if (isRefusal(error)) {
        return undefined;
      }
      throw error;
    }
  }

  async releaseNotification(notification: NotificationDelivery): Promise<void> {
    await ddb.send(
      new UpdateCommand({
        TableName: TABLE_NAME,
        Key: notificationKey(
          notification.userId,
          notification.createdAt,
          notification.notificationId
        ),
        UpdateExpression: "REMOVE claimedUntil"
      })
    );
  }

  async queueNotification(
    notification: NotificationDelivery,
    whileTask?: TaskRecord
  ): Promise<boolean> {
    const { userId, channel, dedupeKey, notificationId } = notification;
    if (!dedupeKey) {
      await this.saveNotification(notification);
      return true;
    }

    try {
      await ddb.send(
        new TransactWriteCommand({
          TransactItems: [
            {
              Put: {
                TableName: TABLE_NAME,
                Item: {
                  ...dedupeRecordKey(userId, channel, dedupeKey),
                  entityType: "Dedupe",
                  data: { notificationId }
                },
                ConditionExpression: "attribute_not_exists(PK)"
              }
            },
            { Put: { TableName: TABLE_NAME, Item: notificationItem(notification) } },
            ...(whileTask
              ? [
                  {
                    ConditionCheck: {
                      TableName: TABLE_NAME,
                      Key: taskKey(whileTask.eventId, whileTask.taskId),
                      ...unchangedData(whileTask)
                    }
                  }
                ]
              : [])
          ]
        })
      );
      return true;
    } catch (error) {
      if (refusals(error).some(Boolean)) {
        return false;
      }
      throw error;
    }
  }

  async saveNotification(notification: NotificationDelivery): Promise<void> {
    await putTableItem(notificationItem(notification));
  }

  async listVenues(): Promise<VenueRecord[]> {
    const items = await queryByType("VENUE");
    return items
      .map((item) => item.data as VenueRecord)
      .sort((left, right) => left.name.localeCompare(right.name));
  }

  async findVenueById(venueId: string): Promise<VenueRecord | undefined> {
    const key = venueKey(venueId);
    return decodeData<VenueRecord>(await getTableItem(key.PK, key.SK));
  }

  async findVenueByName(name: string): Promise<VenueRecord | undefined> {
    const folded = foldName(name);
    const venueId = await ownerBy("VENUE_NAME", folded);
    const venue = venueId ? await this.findVenueById(venueId) : undefined;
    return venue && foldName(venue.name) === folded ? venue : undefined;
  }

  async saveVenue(venue: VenueRecord): Promise<void> {
    const key = venueKey(venue.venueId);
    await saveWithLookups(
      {
        PK: key.PK,
        SK: key.SK,
        entityType: "Venue",
        data: venue,
        venueId: venue.venueId,
        ...indexAttributes("Venue", venue)
      },
      venue.venueId
    );
  }

  async deleteVenue(venueId: string): Promise<void> {
    const key = venueKey(venueId);
    await deleteLookups(await getTableItem(key.PK, key.SK));
    await deleteTableItem(key.PK, key.SK);
  }

  async listAllPresenters(): Promise<PresenterOnEvent[]> {
    const items = await queryByType("PRESENTER");
    return items.map((item) => item.data as PresenterOnEvent);
  }

  async findRedirects(): Promise<RedirectsRecord | undefined> {
    const key = redirectsKey();
    return decodeData<RedirectsRecord>(await getTableItem(key.PK, key.SK));
  }

  async saveRedirects(redirects: RedirectsRecord): Promise<void> {
    const key = redirectsKey();
    await putTableItem({ PK: key.PK, SK: key.SK, entityType: "Redirects", data: redirects });
  }

  async listComments(targetPk: string): Promise<CommentRecord[]> {
    const items = await queryPartition(targetPk, "COMMENT#");
    return items.map((item) => item.data as CommentRecord);
  }

  async saveComment(targetPk: string, comment: CommentRecord): Promise<void> {
    const key = commentKey(targetPk, comment.createdAt, comment.commentId);
    await putTableItem({
      PK: key.PK,
      SK: key.SK,
      entityType: "Comment",
      data: comment,
      commentId: comment.commentId,
      targetEntityType: comment.targetEntityType,
      targetEntityId: comment.targetEntityId,
      createdAt: comment.createdAt,
      visibility: comment.visibility
    });
  }

  async listProposalHistory(proposalId: string): Promise<ProposalChange[]> {
    const items = await queryPartition(proposalHistoryPk(proposalId));
    return items.map((item) => item.data as ProposalChange);
  }

  async listAudit(entityType: string, entityId: string): Promise<AuditEntry[]> {
    const items = await queryPartition(auditPk(entityType, entityId), undefined, AUDIT_TABLE_NAME);
    return items.map((item) => item.data as AuditEntry);
  }

  async listRecentAudit(limit: number, after?: string) {
    const from = pageStart(after);
    const oldest = auditMonth(
      new Date(Date.now() - AUDIT_RETENTION_DAYS * 24 * 60 * 60 * 1000).toISOString()
    );
    let month = from?.month ?? auditMonth(new Date().toISOString());
    let key = from?.key;
    const entries: AuditEntry[] = [];
    while (entries.length < limit && month >= oldest) {
      const result = await ddb.send(
        new QueryCommand({
          TableName: AUDIT_TABLE_NAME,
          IndexName: "ByMonth",
          KeyConditionExpression: "auditMonth = :month",
          ExpressionAttributeValues: { ":month": month },
          ScanIndexForward: false,
          Limit: limit - entries.length,
          ExclusiveStartKey: key
        })
      );
      entries.push(...((result.Items ?? []) as TableItem[]).map((item) => item.data as AuditEntry));
      key = result.LastEvaluatedKey;
      if (!key) {
        month = monthBefore(month);
      }
    }
    return {
      entries,
      next:
        month >= oldest
          ? Buffer.from(JSON.stringify({ month, key })).toString("base64url")
          : undefined
    };
  }

  /** Also adds to a proposal's history, which has to outlive the entry. */
  async saveAudit(entry: AuditEntry): Promise<void> {
    const change = proposalChangeFrom(entry);
    await ddb.send(
      new TransactWriteCommand({
        TransactItems: [
          { Put: { TableName: AUDIT_TABLE_NAME, Item: expiringAuditItem(entry) } },
          ...(change ? [{ Put: { TableName: TABLE_NAME, Item: proposalChangeItem(change) } }] : [])
        ]
      })
    );
  }
}

export const appRepository: AppRepository & TaskTriggerStore = new DynamoAppRepository();
