import type { AppRepository } from "../data/repository";
import {
  computeReminderSchedule,
  computeTaskDueDate,
  computeTaskExpiry
} from "../domain/task-templates";
import type { EventRecord, PresenterOnEvent, TaskRecord, User } from "../domain/types";
import type { NotificationService } from "../notifications/service";
import { makeId } from "../../shared/ids";
import { addDays, nowIso } from "../../shared/time";

/** The claimable task to invite a confirmed presenter. Nothing here ever sends an invitation. */
export const inviteTemplateId = "presenter-invite";
export const inviteDueOffsetDays = -14;

/** The task this one replaced, closed wherever it is still open. */
const replacedTemplateId = "presenter-add-email";

/** How long after a night the scheduled run still looks for its tasks to close. */
const CLOSE_FOR_DAYS = 30;

const isOpen = (task: TaskRecord) => task.status !== "completed" && task.status !== "dismissed";

const isAhead = (event: EventRecord, now: string) =>
  !event.archivedAt && event.status !== "cancelled" && computeTaskExpiry(event) > now;

interface Input {
  repository: AppRepository;
  notifications?: NotificationService;
  actorUserId: string;
}

async function save(input: Input, task: TaskRecord, before?: TaskRecord): Promise<void> {
  await input.repository.saveTask(task);
  await input.repository.saveAudit({
    auditId: makeId("audit"),
    actorUserId: input.actorUserId,
    entityType: "Task",
    entityId: task.taskId,
    action: before ? (task.status === "completed" ? "complete" : "update") : "create",
    before,
    after: task,
    timestamp: task.updatedAt,
    requestContext: { source: input.actorUserId === "system" ? "scheduler" : "app" }
  });
}

/** Closed in a way that lets it come back: one dismissed by hand stays dismissed. */
async function close(input: Input, task: TaskRecord, done: boolean): Promise<void> {
  const now = nowIso();
  await save(
    input,
    {
      ...task,
      status: done ? "completed" : "dismissed",
      completedAt: done ? now : undefined,
      completedBy: done ? input.actorUserId : undefined,
      autoClosedAt: now,
      nextReminderAt: undefined,
      updatedAt: now
    },
    task
  );
}

function wording(user: User) {
  return {
    title: `Invite ${user.displayName} to PK GO`,
    description: user.email
      ? "They are confirmed but haven't been invited. Send their invitation."
      : "They are confirmed but have no email address. Add one, then send their invitation."
  };
}

async function announce(input: Input, event: EventRecord, task: TaskRecord): Promise<void> {
  // The change that called for it stands, whether or not anyone could be told.
  try {
    await input.notifications?.queueNewTaskNotifications(
      task,
      `New task to claim for ${event.name}: ${task.title}`
    );
  } catch (error) {
    console.error("Could not queue notifications of an invitation task", error);
  }
}

/**
 * Brings someone's invitation task up to date. They have at most one, on the soonest night ahead
 * that they are confirmed for, while they have neither been invited nor signed in.
 */
export async function syncInvitationTask(
  input: Input & {
    userId: string;
    /** One saved a moment ago, which the list of their presentations may not show yet. */
    presenter?: PresenterOnEvent;
    /** They have just been confirmed, which asks again even if the task was dismissed. */
    confirmedNow?: boolean;
  }
): Promise<void> {
  const { repository, userId, presenter } = input;
  const user = await repository.findUserById(userId);
  const listed = await repository.listPresentationsForUser(userId);
  const presentations = presenter
    ? [...listed.filter((entry) => entry.eventId !== presenter.eventId), presenter]
    : listed;
  const now = nowIso();
  const nights = (
    await Promise.all(
      presentations.map(async (entry) => {
        const event = await repository.findEventById(entry.eventId);
        const tasks = await repository.listTasksForEvent(entry.eventId);
        return { entry, event, tasks };
      })
    )
  ).flatMap((night) => (night.event ? [{ ...night, event: night.event }] : []));

  const invited = Boolean(user?.invitedAt || user?.authSubject);
  const wanted =
    user && !invited && user.status !== "deactivated" && !user.archivedAt
      ? nights
          .filter(({ entry, event }) => entry.pipelineStatus === "confirmed" && isAhead(event, now))
          .sort((left, right) => left.event.date.localeCompare(right.event.date))[0]
      : undefined;

  let assigneeIds: string[] = [];
  let moved = false;
  let current: TaskRecord | undefined;
  for (const { event, tasks } of nights) {
    for (const task of tasks) {
      if (task.generatorId === `${replacedTemplateId}:${userId}` && isOpen(task)) {
        await close(input, task, false);
        continue;
      }
      if (task.generatorId !== `${inviteTemplateId}:${userId}`) {
        continue;
      }
      if (event.eventId === wanted?.event.eventId) {
        current = task;
      } else if (isOpen(task)) {
        // Whoever claimed it keeps it if it moves to another night.
        assigneeIds = task.assigneeIds;
        moved = Boolean(wanted);
        await close(input, task, invited);
      }
    }
  }

  if (!user || !wanted) {
    return;
  }

  const { event } = wanted;
  const text = wording(user);
  const dueDate = computeTaskDueDate(event, inviteDueOffsetDays);

  if (!current) {
    const task: TaskRecord = {
      // Predictable, so that two runs at once cannot make two.
      taskId: `task_invite_${event.eventId}_${userId}`,
      eventId: event.eventId,
      ...text,
      templateId: inviteTemplateId,
      actionType: "invite_presenter",
      generatorId: `${inviteTemplateId}:${userId}`,
      assigneeIds,
      eligibleRoles: ["organizer"],
      assignmentMode: "claimable",
      reminderPolicy: "default",
      status: assigneeIds.length > 0 ? "claimed" : "open",
      visibility: "eligible_and_organizers",
      dueDate,
      ...computeReminderSchedule(dueDate, now),
      expiresAt: computeTaskExpiry(event),
      createdAt: now,
      createdBy: input.actorUserId,
      updatedAt: now
    };
    await save(input, task);
    if (!moved) {
      await announce(input, event, task);
    }
    return;
  }

  const reopen =
    !isOpen(current) &&
    (current.status === "completed" ||
      current.autoClosedAt === current.updatedAt ||
      Boolean(input.confirmedNow));
  const reworded = current.title !== text.title || current.description !== text.description;
  if (!reopen && !(isOpen(current) && reworded)) {
    return;
  }

  const updated: TaskRecord = {
    ...current,
    ...text,
    ...(reopen
      ? {
          status: current.assigneeIds.length > 0 ? ("claimed" as const) : ("open" as const),
          completedAt: undefined,
          completedBy: undefined,
          autoClosedAt: undefined,
          ...computeReminderSchedule(current.dueDate, now),
          expiresAt: computeTaskExpiry(event)
        }
      : {}),
    updatedAt: now
  };
  await save(input, updated, current);
  if (reopen && updated.assigneeIds.length === 0) {
    await announce(input, event, updated);
  }
}

/** Call after an event is moved, cancelled or archived. */
export async function syncEventInvitationTasks(input: Input & { eventId: string }): Promise<void> {
  for (const presenter of await input.repository.listPresentersForEvent(input.eventId)) {
    await syncInvitationTask({ ...input, userId: presenter.userId, presenter });
  }
}

/**
 * Run on a schedule: makes any task that is missing, and closes those whose night is over or
 * whose person has since been invited or signed in.
 */
export async function refreshInvitationTasks(
  repository: AppRepository,
  notifications?: NotificationService,
  now = nowIso()
): Promise<void> {
  const userIds = new Set<string>();
  for (const event of await repository.listEvents()) {
    if (computeTaskExpiry(event) < addDays(now, -CLOSE_FOR_DAYS)) {
      continue;
    }

    if (isAhead(event, now)) {
      for (const presenter of await repository.listPresentersForEvent(event.eventId)) {
        if (presenter.pipelineStatus === "confirmed") {
          userIds.add(presenter.userId);
        }
      }
    }
    for (const task of await repository.listTasksForEvent(event.eventId)) {
      const [template, userId] = task.generatorId?.split(":") ?? [];
      if ((template === inviteTemplateId || template === replacedTemplateId) && isOpen(task)) {
        userIds.add(userId!);
      }
    }
  }

  for (const userId of userIds) {
    await syncInvitationTask({ repository, notifications, actorUserId: "system", userId });
  }
}
