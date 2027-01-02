import { groupBy } from "../../shared/group-by";
import { organizerIds } from "../auth/access";
import type { AppRepository } from "../data/repository";
import {
  concernsRehearsals,
  dueDateFor,
  eventOccasion,
  expiryFor,
  isAfterType,
  isDue,
  isGroup,
  isRehearsal,
  rehearsalOccasion,
  type Occasion,
  type TaskTrigger
} from "../domain/task-triggers";
import { computeReminderSchedule } from "../domain/task-templates";
import type { EventRecord, TaskRecord } from "../domain/types";
import type { NotificationService } from "../notifications/service";
import { makeId } from "../../shared/ids";
import { nowIso } from "../../shared/time";
import type { TaskTriggerStore, TriggerFiring } from "./store";

type Repository = AppRepository & TaskTriggerStore;

/** Who gets a task each, as things stand. */
async function slotsFor(repository: Repository, trigger: TaskTrigger, eventId: string) {
  const { kind } = trigger.audience;
  if (!isGroup(kind)) {
    return [""];
  }

  const ids =
    kind === "organizers"
      ? [...organizerIds(await repository.listAllGrants())]
      : (await repository.listPresentersForEvent(eventId))
          .filter((presenter) => presenter.pipelineStatus === "confirmed")
          .map((presenter) => presenter.userId);
  const users = await Promise.all(ids.map((userId) => repository.findUserById(userId)));
  // Contacts have no account to do it with, and deactivated people have left.
  return users.flatMap((user) => (user?.status === "active" ? [user.userId] : []));
}

async function assigneesFor(repository: Repository, trigger: TaskTrigger, slot: string) {
  if (trigger.audience.kind !== "assigned") {
    return isGroup(trigger.audience.kind) ? [slot] : [];
  }

  // Someone who has left, or stopped being an organizer, is passed over.
  const organizers = organizerIds(await repository.listAllGrants());
  const users = await Promise.all(
    trigger.audience.assigneeIds
      .filter((userId) => organizers.has(userId))
      .map((userId) => repository.findUserById(userId))
  );
  return users.flatMap((user) => (user?.status === "active" ? [user.userId] : []));
}

async function buildTask(
  repository: Repository,
  trigger: TaskTrigger,
  event: EventRecord,
  occasion: Occasion,
  slot: string
): Promise<TaskRecord> {
  const assigneeIds = await assigneesFor(repository, trigger, slot);
  const forPresenter = trigger.audience.kind === "presenters";
  // "After the task is created" counts from this person's own task.
  const createdAt = nowIso();
  const dueDate = dueDateFor(trigger.due, occasion, createdAt);
  const expiresAt = expiryFor(trigger.when.type, trigger.due, occasion, event);

  return {
    taskId: makeId("task"),
    eventId: event.eventId,
    title: trigger.title,
    description: trigger.description,
    generatorId: `trigger:${trigger.triggerId}`,
    trigger: {
      triggerId: trigger.triggerId,
      sessionId: occasion.sessionId,
      oneEach: isGroup(trigger.audience.kind) || undefined,
      firedAt: createdAt,
      due: trigger.due,
      dueDate,
      expiresAt
    },
    assigneeIds,
    eligibleRoles: [forPresenter ? "presenter" : "organizer"],
    assignmentMode: assigneeIds.length > 0 ? "assigned" : "claimable",
    subjectUserId: forPresenter ? slot : undefined,
    visibility: forPresenter ? "subject_and_organizers" : "eligible_and_organizers",
    dueDate,
    expiresAt,
    reminderPolicy: "default",
    status: "open",
    ...computeReminderSchedule(dueDate, createdAt),
    createdAt,
    createdBy: "system",
    updatedAt: createdAt
  };
}

async function fire(
  repository: Repository,
  notifications: NotificationService | undefined,
  trigger: TaskTrigger,
  event: EventRecord,
  occasion: Occasion
): Promise<number> {
  const { kind } = trigger.audience;
  // A group keeps taking in those who join, until the occasion is over.
  const open = isGroup(kind) && !isAfterType(trigger.when.type);
  let firing = await repository.findTriggerFiring(trigger.triggerId, occasion.key);
  if (!firing) {
    const started: TriggerFiring = {
      triggerId: trigger.triggerId,
      occasionKey: occasion.key,
      audience: kind,
      slots: open ? [] : await slotsFor(repository, trigger, event.eventId),
      firedAt: nowIso()
    };
    // A run that got there first decides who is included.
    firing = (await repository.startTriggerFiring(started))
      ? started
      : await repository.findTriggerFiring(trigger.triggerId, occasion.key);
  }
  if (!firing || firing.done || firing.audience !== kind) {
    return 0;
  }

  const made = new Set(await repository.listTriggeredSlots(trigger.triggerId, occasion.key));
  const slots = open ? await slotsFor(repository, trigger, event.eventId) : firing.slots;
  let created = 0;
  for (const slot of slots.filter((entry) => !made.has(entry))) {
    const task = await buildTask(repository, trigger, event, occasion, slot);
    if (!(await repository.createTriggeredTask(task, occasion.key, slot))) {
      continue;
    }
    created += 1;
    await repository.saveAudit({
      auditId: makeId("audit"),
      actorUserId: "system",
      entityType: "Task",
      entityId: task.taskId,
      action: "create",
      after: task,
      timestamp: nowIso(),
      requestContext: { source: "scheduler" }
    });
    // Only the run that made the task tells anyone, so nobody is told twice.
    try {
      if (task.assigneeIds.length > 0) {
        await notifications?.queueAssignmentNotifications(undefined, task);
      } else {
        await notifications?.queueNewTaskNotifications(
          task,
          `New task to claim for ${event.name}: ${task.title}`
        );
      }
    } catch (error) {
      console.error("Could not queue notifications of a triggered task", error);
    }
  }

  if (!open) {
    await repository.finishTriggerFiring(firing);
  }
  return created;
}

/** Run on a schedule. Safe to call repeatedly and from runs that overlap. */
export async function fireTaskTriggers(
  repository: Repository,
  notifications?: NotificationService,
  now = nowIso()
): Promise<{ createdTaskCount: number }> {
  const triggers = (await repository.listTaskTriggers()).filter((trigger) => trigger.enabled);
  let createdTaskCount = 0;
  if (triggers.length === 0) {
    return { createdTaskCount };
  }

  const at = Date.parse(now);
  const sessions = triggers.some((trigger) => concernsRehearsals(trigger.when.type))
    ? groupBy(await repository.listSessions(), (session) => session.eventId)
    : undefined;
  for (const event of await repository.listEvents()) {
    if (event.archivedAt || event.status === "cancelled") {
      continue;
    }

    const rehearsals = (sessions?.get(event.eventId) ?? [])
      .filter(isRehearsal)
      .map(rehearsalOccasion);

    for (const trigger of triggers) {
      // Marked completed early, there is nothing left to prepare for.
      if (event.status === "completed" && !isAfterType(trigger.when.type)) {
        continue;
      }

      const occasions = concernsRehearsals(trigger.when.type) ? rehearsals : [eventOccasion(event)];
      for (const occasion of occasions.filter((entry) => isDue(trigger, entry, at))) {
        try {
          createdTaskCount += await fire(repository, notifications, trigger, event, occasion);
        } catch (error) {
          // Retried on the next run; the others still fire.
          console.error(`Could not fire ${trigger.triggerId} for ${occasion.key}`, error);
        }
      }
    }
  }

  return { createdTaskCount };
}
