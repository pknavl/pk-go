import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  DeleteCommand,
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
  ScanCommand,
  TransactWriteCommand,
  UpdateCommand
} from "@aws-sdk/lib-dynamodb";
import {
  auditKey,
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
import { isoDateSortValue } from "../../shared/time";

const TABLE_NAME = process.env.APP_TABLE_NAME;

if (!TABLE_NAME) {
  throw new Error("APP_TABLE_NAME is required");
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

async function queryPartition(PK: string, beginsWith?: string): Promise<TableItem[]> {
  let items: TableItem[] = [];
  let ExclusiveStartKey: Record<string, unknown> | undefined;

  do {
    const result = await ddb.send(
      new QueryCommand({
        TableName: TABLE_NAME,
        KeyConditionExpression: beginsWith ? "PK = :pk AND begins_with(SK, :sk)" : "PK = :pk",
        ExpressionAttributeValues: beginsWith
          ? {
              ":pk": PK,
              ":sk": beginsWith
            }
          : {
              ":pk": PK
            },
        ExclusiveStartKey
      })
    );

    items = items.concat((result.Items ?? []) as TableItem[]);
    ExclusiveStartKey = result.LastEvaluatedKey;
  } while (ExclusiveStartKey);

  return items;
}

async function scanAll(): Promise<TableItem[]> {
  let items: TableItem[] = [];
  let ExclusiveStartKey: Record<string, unknown> | undefined;

  do {
    const result = await ddb.send(
      new ScanCommand({
        TableName: TABLE_NAME,
        ExclusiveStartKey
      })
    );

    items = items.concat((result.Items ?? []) as TableItem[]);
    ExclusiveStartKey = result.LastEvaluatedKey;
  } while (ExclusiveStartKey);

  return items;
}

async function putTableItem(item: TableItem): Promise<void> {
  await ddb.send(
    new PutCommand({
      TableName: TABLE_NAME,
      Item: item
    })
  );
}

async function getTableItem(
  PK: string,
  SK: string,
  ConsistentRead?: boolean
): Promise<TableItem | undefined> {
  const result = await ddb.send(
    new GetCommand({
      TableName: TABLE_NAME,
      Key: { PK, SK },
      ConsistentRead
    })
  );

  return result.Item as TableItem | undefined;
}

async function deleteTableItem(PK: string, SK: string): Promise<void> {
  await ddb.send(
    new DeleteCommand({
      TableName: TABLE_NAME,
      Key: { PK, SK }
    })
  );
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
      GSI3PK: `COLLECTION#TASK#${task.status}`,
      GSI3SK: isoDateSortValue(task.dueDate, task.taskId)
    },
    {
      ...taskLookupKey(task.taskId),
      entityType: "TaskLookup",
      data: { taskId: task.taskId, eventId: task.eventId }
    }
  ];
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
  listEvents(): Promise<EventRecord[]>;
  listVenues(): Promise<VenueRecord[]>;
  findVenueById(venueId: string): Promise<VenueRecord | undefined>;
  saveVenue(venue: VenueRecord): Promise<void>;
  deleteVenue(venueId: string): Promise<void>;
  listAllPresenters(): Promise<PresenterOnEvent[]>;
  saveEvent(event: EventRecord): Promise<void>;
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
  listTasksNeedingReminder(beforeIso: string): Promise<TaskRecord[]>;
  findTaskById(taskId: string): Promise<TaskRecord | undefined>;
  saveTask(task: TaskRecord): Promise<void>;
  deleteTask(taskId: string, eventId: string): Promise<void>;
  listNotificationsForUser(userId: string): Promise<NotificationDelivery[]>;
  listQueuedNotifications(): Promise<NotificationDelivery[]>;
  saveNotification(notification: NotificationDelivery): Promise<void>;
  findRedirects(): Promise<RedirectsRecord | undefined>;
  saveRedirects(redirects: RedirectsRecord): Promise<void>;
  listComments(targetPk: string): Promise<CommentRecord[]>;
  saveComment(targetPk: string, comment: CommentRecord): Promise<void>;
  listAudit(entityType: string, entityId: string): Promise<AuditEntry[]>;
  saveAudit(entry: AuditEntry): Promise<void>;
}

class DynamoAppRepository implements AppRepository, TaskTriggerStore {
  async findUserById(userId: string): Promise<User | undefined> {
    return decodeData<User>(
      await getTableItem(userProfileKey(userId).PK, userProfileKey(userId).SK)
    );
  }

  async findUserByEmail(email: string): Promise<User | undefined> {
    const normalized = email.trim().toLowerCase();
    const users = await this.listUsers();
    return users.find((user) => user.email?.trim().toLowerCase() === normalized);
  }

  async findUserByAuthSubject(authSubject: string): Promise<User | undefined> {
    const users = await this.listUsers();
    return users.find((user) => user.authSubject === authSubject);
  }

  async listUsers(): Promise<User[]> {
    const items = await scanAll();
    return items
      .filter((item) => item.entityType === "User" && item.SK === "PROFILE")
      .map((item) => item.data as User)
      .sort((left, right) => left.displayName.localeCompare(right.displayName));
  }

  async saveUser(user: User): Promise<void> {
    const key = userProfileKey(user.userId);
    await putTableItem({
      PK: key.PK,
      SK: key.SK,
      entityType: "User",
      data: user,
      userId: user.userId,
      status: user.status,
      emailNormalized: user.email?.trim().toLowerCase(),
      displayName: user.displayName,
      createdAt: user.createdAt,
      GSI2PK: user.email ? `EXT#EMAIL#${user.email.trim().toLowerCase()}` : undefined,
      GSI2SK: user.email ? `USER#${user.userId}` : undefined,
      GSI3PK: `COLLECTION#USER#${user.status}`,
      GSI3SK: isoDateSortValue(user.createdAt, user.userId)
    });
  }

  async deleteUser(userId: string): Promise<void> {
    const theirs = (await scanAll()).filter(
      (item) =>
        item.PK === userPk(userId) ||
        (["PresenterOnEvent", "EventRsvp"].includes(item.entityType) &&
          (item.data as { userId?: string }).userId === userId)
    );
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
    const items = await scanAll();
    return items.filter((item) => item.entityType === "Grant").map((item) => item.data as Grant);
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
      GSI3PK: `COLLECTION#GRANT#${grant.kind}`,
      GSI3SK: isoDateSortValue(grant.grantedAt, grant.grantId || grantIdFor(grant))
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

  async listEvents(): Promise<EventRecord[]> {
    const items = await scanAll();
    return items
      .filter((item) => item.entityType === "Event" && item.SK === "META")
      .map((item) => item.data as EventRecord)
      .sort((left, right) => left.date.localeCompare(right.date));
  }

  async saveEvent(event: EventRecord): Promise<void> {
    const key = eventMetaKey(event.eventId);
    await putTableItem({
      PK: key.PK,
      SK: key.SK,
      entityType: "Event",
      data: event,
      eventId: event.eventId,
      slug: event.slug,
      date: event.date,
      status: event.status,
      archivedAt: event.archivedAt,
      GSI3PK: `COLLECTION#EVENT#${event.status}`,
      GSI3SK: isoDateSortValue(event.date, event.eventId)
    });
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
      GSI1PK: `USER#${proposal.userId}`,
      GSI1SK: `PROPOSAL#${isoDateSortValue(proposal.submittedAt, proposal.proposalId)}`,
      GSI3PK: `COLLECTION#PROPOSAL#${proposal.status}`,
      GSI3SK: isoDateSortValue(proposal.submittedAt, proposal.proposalId)
    });
  }

  async deleteProposal(proposalId: string): Promise<void> {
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
    // Read consistently, so that closing takes effect at once.
    return decodeData<ProposalIntake>(await getTableItem(key.PK, key.SK, true));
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
    const items = await scanAll();
    return items
      .filter((item) => item.entityType === "Expense")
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
      GSI3PK: `COLLECTION#EXPENSE#${expense.status}`,
      GSI3SK: isoDateSortValue(expense.occurredAt, expense.expenseId)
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
      date: session.date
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
    const items = await scanAll();
    return items
      .filter((item) => item.entityType === "PresenterOnEvent" && item.userId === userId)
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
      GSI1PK: `USER#${record.userId}`,
      GSI1SK: `PRESENTED_AT#${isoDateSortValue(eventDate, record.eventId)}`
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
      userId: rsvp.userId
    });
  }

  async listTasksForEvent(eventId: string): Promise<TaskRecord[]> {
    const items = await queryPartition(eventPk(eventId), "TASK#");
    return items
      .map((item) => item.data as TaskRecord)
      .sort((left, right) => (left.dueDate ?? "9999").localeCompare(right.dueDate ?? "9999"));
  }

  async listTasksNeedingReminder(beforeIso: string): Promise<TaskRecord[]> {
    const items = await scanAll();
    return items
      .filter((item) => item.entityType === "Task")
      .map((item) => item.data as TaskRecord)
      .filter(
        (task) =>
          ["open", "claimed", "in_progress"].includes(task.status) &&
          typeof task.nextReminderAt === "string" &&
          task.nextReminderAt <= beforeIso
      )
      .sort((left, right) => (left.nextReminderAt ?? "").localeCompare(right.nextReminderAt ?? ""));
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
    await Promise.all(taskItems(task).map(putTableItem));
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
    const key = taskKey(eventId, taskId);
    await Promise.all([
      deleteTableItem(key.PK, key.SK),
      deleteTableItem(taskLookupKey(taskId).PK, taskLookupKey(taskId).SK)
    ]);
  }

  async listNotificationsForUser(userId: string): Promise<NotificationDelivery[]> {
    const items = await queryPartition(userPk(userId), "NOTIFICATION#");
    return items.map((item) => item.data as NotificationDelivery);
  }

  async listQueuedNotifications(): Promise<NotificationDelivery[]> {
    const items = await scanAll();
    return items
      .filter((item) => item.entityType === "NotificationDelivery" && item.state === "queued")
      .map((item) => item.data as NotificationDelivery)
      .sort((left, right) => left.createdAt.localeCompare(right.createdAt));
  }

  async saveNotification(notification: NotificationDelivery): Promise<void> {
    const key = notificationKey(
      notification.userId,
      notification.createdAt,
      notification.notificationId
    );
    await putTableItem({
      PK: key.PK,
      SK: key.SK,
      entityType: "NotificationDelivery",
      data: notification,
      notificationId: notification.notificationId,
      userId: notification.userId,
      channel: notification.channel,
      notificationType: notification.notificationType,
      state: notification.state,
      createdAt: notification.createdAt,
      taskId: notification.taskId,
      eventId: notification.eventId
    });
  }

  async listVenues(): Promise<VenueRecord[]> {
    const items = await scanAll();
    return items
      .filter((item) => item.entityType === "Venue")
      .map((item) => item.data as VenueRecord)
      .sort((left, right) => left.name.localeCompare(right.name));
  }

  async findVenueById(venueId: string): Promise<VenueRecord | undefined> {
    const key = venueKey(venueId);
    return decodeData<VenueRecord>(await getTableItem(key.PK, key.SK));
  }

  async saveVenue(venue: VenueRecord): Promise<void> {
    const key = venueKey(venue.venueId);
    await putTableItem({
      PK: key.PK,
      SK: key.SK,
      entityType: "Venue",
      data: venue,
      venueId: venue.venueId
    });
  }

  async deleteVenue(venueId: string): Promise<void> {
    const key = venueKey(venueId);
    await deleteTableItem(key.PK, key.SK);
  }

  async listAllPresenters(): Promise<PresenterOnEvent[]> {
    const items = await scanAll();
    return items
      .filter((item) => item.entityType === "PresenterOnEvent")
      .map((item) => item.data as PresenterOnEvent);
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

  async listAudit(entityType: string, entityId: string): Promise<AuditEntry[]> {
    const items = await queryPartition(`AUDIT#${entityType}#${entityId}`);
    return items.map((item) => item.data as AuditEntry);
  }

  async saveAudit(entry: AuditEntry): Promise<void> {
    const key = auditKey(entry.entityType, entry.entityId, entry.timestamp, entry.auditId);
    await putTableItem({
      PK: key.PK,
      SK: key.SK,
      entityType: "AuditEntry",
      data: entry,
      auditId: entry.auditId,
      actorUserId: entry.actorUserId,
      auditedEntityType: entry.entityType,
      auditedEntityId: entry.entityId,
      action: entry.action,
      timestamp: entry.timestamp
    });
  }
}

export const appRepository: AppRepository & TaskTriggerStore = new DynamoAppRepository();
