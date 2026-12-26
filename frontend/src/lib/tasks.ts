import type { TaskRecord } from "./api";
import { dayKey, localDayKey } from "./dates";

export type TaskStatusFilter = "open" | "completed" | "dismissed" | "all";

export interface TaskFilters {
  scope: "mine" | "available" | "all";
  status: TaskStatusFilter;
  eventId: string;
  assigneeId: string;
  search: string;
}

export function isOpen(task: TaskRecord): boolean {
  return task.status !== "completed" && task.status !== "dismissed";
}

export function isMine(task: TaskRecord, userId: string): boolean {
  return task.assigneeIds.includes(userId) || task.subjectUserId === userId;
}

export function isAvailable(task: TaskRecord, userId: string): boolean {
  return task.assignmentMode === "claimable" && isOpen(task) && !isMine(task, userId);
}

export function isOverdue(task: TaskRecord, today = localDayKey(new Date())): boolean {
  const due = dayKey(task.dueDate);
  return isOpen(task) && due !== "" && due < today;
}

export function sortByDueDate(tasks: TaskRecord[]): TaskRecord[] {
  // Undated tasks sort last.
  return [...tasks].sort(
    (left, right) =>
      (left.dueDate ?? "9999").localeCompare(right.dueDate ?? "9999") ||
      left.title.localeCompare(right.title)
  );
}

export function filterTasks(
  tasks: TaskRecord[],
  filters: TaskFilters,
  userId: string
): TaskRecord[] {
  const search = filters.search.trim().toLowerCase();

  return sortByDueDate(
    tasks.filter(
      (task) =>
        (filters.scope !== "mine" || isMine(task, userId)) &&
        (filters.scope !== "available" || isAvailable(task, userId)) &&
        (filters.status === "all" ||
          (filters.status === "open" ? isOpen(task) : task.status === filters.status)) &&
        (!filters.eventId || task.eventId === filters.eventId) &&
        (!filters.assigneeId || task.assigneeIds.includes(filters.assigneeId)) &&
        (!search ||
          task.title.toLowerCase().includes(search) ||
          Boolean(task.description?.toLowerCase().includes(search)))
    )
  );
}
