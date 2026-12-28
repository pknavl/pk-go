import { isExpired } from "./tasks";
import type { TaskRecord } from "./api";
import { dayKey, localDayKey } from "./dates";

/** Like tasks due on the same day for the same event, shown as one calendar entry. */
export interface TaskRollup {
  key: string;
  day: string;
  eventId: string;
  title: string;
  /** The instances to list: completed ones only when they are included. */
  tasks: TaskRecord[];
  /** "" for a lone task, "(3)" for open instances, "(5/8)" for completed out of all. */
  badge: string;
}

export function rollUpTasks(tasks: TaskRecord[], includeCompleted: boolean): TaskRollup[] {
  const groups = new Map<string, TaskRecord[]>();

  for (const task of tasks) {
    const day = dayKey(task.dueDate);
    if (!day || task.status === "dismissed" || isExpired(task)) {
      continue;
    }

    const key = [day, task.eventId, task.templateId ?? task.title].join("|");
    groups.set(key, [...(groups.get(key) ?? []), task]);
  }

  return [...groups].flatMap(([key, group]) => {
    const completed = group.filter((task) => task.status === "completed").length;
    const shown = includeCompleted ? group : group.filter((task) => task.status !== "completed");
    const first = shown[0];
    if (!first) {
      return [];
    }

    const badge =
      group.length === 1
        ? ""
        : includeCompleted
          ? `(${completed}/${group.length})`
          : `(${shown.length})`;

    return [
      {
        key,
        day: key.slice(0, 10),
        eventId: first.eventId,
        title: first.title,
        tasks: shown,
        badge
      }
    ];
  });
}

/** Six weeks of days, Sunday first, covering the month. */
export function monthDays(year: number, month: number): string[] {
  const offset = new Date(year, month, 1).getDay();
  return Array.from({ length: 42 }, (_, index) =>
    localDayKey(new Date(year, month, index + 1 - offset))
  );
}
