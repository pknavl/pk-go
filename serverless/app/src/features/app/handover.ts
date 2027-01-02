import { isLiveGrant, isOrganizerOrAdmin, organizerIds } from "../auth/access";
import type { AppRepository } from "../data/repository";
import { computeReminderSchedule } from "../domain/task-templates";
import {
  GENERAL_EVENT_ID,
  type AppRequestContext,
  type EventRecord,
  type TaskRecord,
  type User
} from "../domain/types";
import type { NotificationService } from "../notifications/service";
import { followReviewTask } from "../proposals/follow-task";
import { followTriggeredTasks } from "../task-triggers/follow";
import { makeId } from "../../shared/ids";
import { nowIso } from "../../shared/time";
import { rsvpTemplateId } from "./rsvp";

/*
 * What becomes of someone's open tasks when they are deactivated, or stop being an organizer.
 * Those that are their own go away, since there is nobody else to do them. The rest pass on.
 */

/** Tasks filed under no event, and under every event still on record. */
async function taskLists(repository: AppRepository) {
  const events = (await repository.listEvents()).filter((event) => !event.archivedAt);
  return Promise.all(
    [undefined, ...events].map(async (event: EventRecord | undefined) => ({
      event,
      tasks: await repository.listTasksForEvent(event?.eventId ?? GENERAL_EVENT_ID)
    }))
  );
}

/** Made for this person alone: about them, or their share of one each for a group. */
const isOwn = (task: TaskRecord, userId: string) =>
  task.subjectUserId === userId ||
  Boolean(task.trigger?.oneEach && task.assigneeIds.includes(userId));

const isOpenTask = (task: TaskRecord, now: string) =>
  task.status !== "completed" &&
  task.status !== "dismissed" &&
  !(task.expiresAt && task.expiresAt <= now);

/** Saves a change made to a task on someone's behalf, and records it. */
const saver =
  (repository: AppRepository, context: AppRequestContext) =>
  async (before: TaskRecord, change: Partial<TaskRecord>, action = "update") => {
    const after: TaskRecord = { ...before, ...change, updatedAt: nowIso() };
    await repository.saveTask(after);
    await audit(repository, context, action, before, after);
    await followReviewTask(repository, context, before, after);
    return after;
  };

/** Takes away everyone on it, and leaves it for an organizer to claim. */
const toClaim = (task: TaskRecord): Partial<TaskRecord> => ({
  assigneeIds: [],
  assignmentMode: "claimable",
  status: "open",
  // Someone has to be able to see that it is there to be claimed.
  eligibleRoles: task.eligibleRoles.includes("organizer") ? task.eligibleRoles : ["organizer"]
});

/** Their open tasks, sorted by what is to be done with each. */
async function outstandingTasks(repository: AppRepository, userId: string) {
  const now = nowIso();
  const active = new Set(
    (await repository.listUsers())
      .filter((user) => user.status === "active" && user.userId !== userId)
      .map((user) => user.userId)
  );
  const own: TaskRecord[] = [];
  /** Others have these too, and keep them. */
  const shared: TaskRecord[] = [];
  /** Nobody else has these. */
  const sole: TaskRecord[] = [];

  for (const { tasks } of await taskLists(repository)) {
    for (const task of tasks) {
      if (!isOpenTask(task, now)) {
        continue;
      }

      if (isOwn(task, userId)) {
        own.push(task);
      } else if (task.assigneeIds.includes(userId)) {
        (task.assigneeIds.some((id) => active.has(id)) ? shared : sole).push(task);
      }
    }
  }

  return { own, shared, sole, active };
}

export async function countTasksToHandOver(repository: AppRepository, userId: string) {
  return (await outstandingTasks(repository, userId)).sole.length;
}

function audit(
  repository: AppRepository,
  context: AppRequestContext,
  action: string,
  before: TaskRecord,
  after: TaskRecord | undefined
) {
  return repository.saveAudit({
    auditId: makeId("audit"),
    actorUserId: context.actor.userId,
    entityType: "Task",
    entityId: before.taskId,
    action,
    before,
    after,
    timestamp: nowIso(),
    requestContext: {
      requestId: context.requestId,
      ip: context.sourceIp,
      source: context.actor.userId === "system" ? "scheduler" : "app"
    }
  });
}

export async function handOverTasks(input: {
  repository: AppRepository;
  notifications?: NotificationService;
  context: AppRequestContext;
  userId: string;
  /** An organizer's user id, or "claimable". */
  handoverTo: string;
}): Promise<void> {
  const { repository, notifications, context, userId, handoverTo } = input;
  const { own, shared, sole, active } = await outstandingTasks(repository, userId);
  const save = saver(repository, context);

  for (const task of own) {
    // RSVP tasks are removed and made afresh, as when anyone stops taking part. A dismissed one
    // would stop them being asked about those sessions again.
    if (task.templateId === rsvpTemplateId) {
      await repository.deleteTask(task.taskId, task.eventId);
      await audit(repository, context, "delete", task, undefined);
      continue;
    }

    await save(
      task,
      { status: "dismissed", userDeactivatedAt: nowIso(), nextReminderAt: undefined },
      "dismiss"
    );
  }

  for (const task of shared) {
    await save(task, {
      assigneeIds: task.assigneeIds.filter((id) => id !== userId && active.has(id))
    });
  }

  for (const task of sole) {
    if (handoverTo === "claimable") {
      await save(task, toClaim(task));
    } else {
      const after = await save(task, { assigneeIds: [handoverTo], assignmentMode: "assigned" });
      if (handoverTo !== context.actor.userId) {
        await notifications?.queueAssignmentNotifications(context, after);
      }
    }
  }
}

const forOrganizersOnly = (task: TaskRecord) =>
  task.eligibleRoles.every((role) => role === "organizer" || role === "admin");

/**
 * Call when someone stops being an organizer. Their own copies of organizers' tasks go away,
 * and other organizers' work they hold is left for someone else. What they do as a presenter,
 * or anything open to more than organizers, stays theirs.
 */
export async function releaseOrganizerTasks(
  repository: AppRepository,
  context: AppRequestContext,
  userId: string
): Promise<void> {
  const now = nowIso();
  const save = saver(repository, context);

  for (const { event, tasks } of await taskLists(repository)) {
    const presenting =
      event &&
      (await repository.findPresenterOnEvent(event.eventId, userId))?.pipelineStatus ===
        "confirmed";

    for (const task of tasks) {
      const theirs = task.subjectUserId === userId || task.assigneeIds.includes(userId);
      if (!theirs || !isOpenTask(task, now) || !forOrganizersOnly(task)) {
        continue;
      }

      if (task.templateId === rsvpTemplateId) {
        // As a presenter they are still asked, through the same task.
        if (!presenting) {
          await repository.deleteTask(task.taskId, task.eventId);
          await audit(repository, context, "delete", task, undefined);
        }
      } else if (isOwn(task, userId)) {
        await save(task, { status: "dismissed", nextReminderAt: undefined }, "dismiss");
      } else {
        const others = task.assigneeIds.filter((id) => id !== userId);
        await save(task, others.length > 0 ? { assigneeIds: others } : toClaim(task));
      }
    }
  }
}

/** Who the scheduled job acts as. */
export const scheduler: AppRequestContext = {
  actor: { userId: "system", displayName: "System", status: "active" } as User,
  grants: [],
  cognitoGroups: []
};

/**
 * Does for organizer grants that have run out what revoking them does. Nothing calls anything when
 * a grant expires, so the scheduled job looks. Each is marked once dealt with, and a failure
 * leaves it unmarked for the next run.
 */
export async function releaseExpiredOrganizers(
  repository: AppRepository,
  now = nowIso()
): Promise<void> {
  const grants = await repository.listAllGrants();
  const organizers = organizerIds(grants);
  const lapsed = grants.filter(
    (grant) =>
      grant.kind === "org" &&
      !grant.releasedAt &&
      !isLiveGrant(grant, now) &&
      !organizers.has(grant.userId)
  );

  for (const userId of new Set(lapsed.map((grant) => grant.userId))) {
    try {
      // Read again, in case the role has been given back since.
      if (isOrganizerOrAdmin(await repository.listGrantsForUser(userId))) {
        continue;
      }

      await releaseOrganizerTasks(repository, scheduler, userId);
      for (const grant of lapsed.filter((entry) => entry.userId === userId)) {
        await repository.markGrantReleased(grant, now);
      }
    } catch (error) {
      console.error(`Could not release the tasks of lapsed organizer ${userId}`, error);
    }
  }
}

/**
 * Brings back the tasks of their own that deactivation dismissed and that still matter. Those
 * handed to someone else stay there.
 */
export async function restoreOwnTasks(
  repository: AppRepository,
  context: AppRequestContext,
  userId: string
): Promise<void> {
  const now = nowIso();
  const organizer = isOrganizerOrAdmin(await repository.listGrantsForUser(userId));
  for (const { event, tasks } of await taskLists(repository)) {
    const theirs = tasks.filter(
      (task) =>
        task.userDeactivatedAt &&
        task.status === "dismissed" &&
        isOwn(task, userId) &&
        // Not an organizer's share for someone who has since stopped being one.
        (organizer || !forOrganizersOnly(task))
    );
    if (theirs.length === 0 || event?.status === "cancelled") {
      continue;
    }

    const presenter = event
      ? await repository.findPresenterOnEvent(event.eventId, userId)
      : undefined;
    for (const task of theirs) {
      if (task.expiresAt && task.expiresAt <= now) {
        continue;
      }

      // No longer presenting: left for confirming them again to restore.
      const withdrawn =
        task.eligibleRoles.includes("presenter") && presenter?.pipelineStatus !== "confirmed";
      const after: TaskRecord = {
        ...task,
        userDeactivatedAt: undefined,
        ...(withdrawn
          ? { deactivatedAt: now }
          : { status: "open", ...computeReminderSchedule(task.dueDate) }),
        updatedAt: now
      };
      await repository.saveTask(after);
      await audit(repository, context, "update", task, after);
    }

    // Catches up with anything rescheduled or removed in the meantime.
    if (event) {
      await followTriggeredTasks(repository, context.actor.userId, event);
    }
  }
}
