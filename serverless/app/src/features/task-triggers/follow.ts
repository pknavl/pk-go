import type { AppRepository } from "../data/repository";
import { dueDateFor, eventOccasion, expiryFor, rehearsalOccasion } from "../domain/task-triggers";
import { computeReminderSchedule } from "../domain/task-templates";
import type { EventRecord, TaskRecord } from "../domain/types";
import { makeId } from "../../shared/ids";
import { nowIso } from "../../shared/time";

/**
 * Call after an event or one of its sessions changes. Moves the dates of triggered tasks that
 * still follow them, and dismisses those for a rehearsal that has been removed.
 */
export async function followTriggeredTasks(
  repository: AppRepository,
  actorUserId: string,
  event: EventRecord
): Promise<void> {
  const tasks = (await repository.listTasksForEvent(event.eventId)).filter(
    (task) => task.trigger && task.status !== "completed" && task.status !== "dismissed"
  );
  if (tasks.length === 0) {
    return;
  }

  const sessions = await repository.listSessionsForEvent(event.eventId);
  for (const task of tasks) {
    const stamp = task.trigger!;
    const session = sessions.find((entry) => entry.sessionId === stamp.sessionId);
    let next: TaskRecord;

    if (stamp.sessionId && !session) {
      next = { ...task, status: "dismissed", nextReminderAt: undefined };
    } else {
      const occasion = session ? rehearsalOccasion(session) : eventOccasion(event);
      const dueDate = dueDateFor(stamp.due, occasion, stamp.firedAt);
      // A task that expired did so because it prepared for the occasion, and still does.
      const expiresAt = stamp.expiresAt
        ? expiryFor(session ? "before_rehearsal" : "before_event", stamp.due, occasion, event)
        : undefined;
      if (dueDate === stamp.dueDate && expiresAt === stamp.expiresAt) {
        continue;
      }

      next = { ...task, trigger: { ...stamp, dueDate, expiresAt } };
      // Dates changed by hand stay put.
      if (task.expiresAt === stamp.expiresAt) {
        next.expiresAt = expiresAt;
      }
      if (task.dueDate === stamp.dueDate && dueDate !== task.dueDate) {
        next.dueDate = dueDate;
        Object.assign(next, computeReminderSchedule(dueDate));
      }
    }

    await repository.saveTask({ ...next, updatedAt: nowIso() });
    await repository.saveAudit({
      auditId: makeId("audit"),
      actorUserId,
      entityType: "Task",
      entityId: task.taskId,
      action: next.status === "dismissed" ? "dismiss" : "update",
      before: task,
      after: next,
      timestamp: nowIso(),
      requestContext: { source: "app" }
    });
  }
}
