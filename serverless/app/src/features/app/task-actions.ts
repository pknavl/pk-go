import type { AppRepository } from "../data/repository";
import {
  actionTypeOf,
  taskActions,
  type TaskActionFacts,
  type TaskActionType
} from "../domain/task-actions";
import { computeReminderSchedule } from "../domain/task-templates";
import type { TaskRecord } from "../domain/types";
import { makeId } from "../../shared/ids";
import { nowIso } from "../../shared/time";

/**
 * Call after saving something a completion rule looks at. Completes the matching tasks whose
 * rule is now met and reopens those whose rule no longer is. Dismissed tasks are left alone.
 */
export async function syncActionTasks(input: {
  repository: AppRepository;
  actorUserId: string;
  eventId: string;
  type: TaskActionType;
  /** Narrows to one person's task. */
  matches?: (task: TaskRecord) => boolean;
  facts: Omit<TaskActionFacts, "task">;
}): Promise<void> {
  const { repository, actorUserId, eventId, type, matches, facts } = input;

  for (const task of await repository.listTasksForEvent(eventId)) {
    if (actionTypeOf(task) !== type || task.status === "dismissed" || matches?.(task) === false) {
      continue;
    }

    const done = taskActions[type].isComplete({ ...facts, task });
    if (done === (task.status === "completed")) {
      continue;
    }

    const updated: TaskRecord = {
      ...task,
      status: done ? "completed" : "open",
      completedAt: done ? nowIso() : undefined,
      completedBy: done ? actorUserId : undefined,
      ...(done ? { nextReminderAt: undefined } : computeReminderSchedule(task.dueDate)),
      updatedAt: nowIso()
    };
    await repository.saveTask(updated);
    await repository.saveAudit({
      auditId: makeId("audit"),
      actorUserId,
      entityType: "Task",
      entityId: task.taskId,
      action: done ? "complete" : "update",
      before: task,
      after: updated,
      timestamp: nowIso(),
      requestContext: { source: "app" }
    });
  }
}
