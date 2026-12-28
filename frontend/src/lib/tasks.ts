import type { TaskRecord } from "./api";
import { dayKey, localDayKey } from "./dates";

export type TaskStatusFilter = "open" | "overdue" | "expired" | "completed" | "dismissed" | "all";

export interface TaskFilters {
  scope: "mine" | "available" | "all";
  status: TaskStatusFilter;
  eventId: string;
  assigneeId: string;
  search: string;
}

export const rsvpTemplateId = "presenter-rsvp-rehearsals";

export interface TaskAction {
  name: string;
  href: string;
  /** Carried out by an organizer on someone's behalf, not by the assignee. */
  forOrganizers?: boolean;
}

/** What has to be done to complete a task that can't simply be ticked off. */
export function taskActionFor(task: TaskRecord): TaskAction | undefined {
  switch (task.templateId) {
    case "presenter-submit-bio":
      return { name: "Add bio", href: "/profile" };
    case "presenter-submit-photo":
      return { name: "Add headshot", href: `/presentations?event=${task.eventId}#headshot` };
    case rsvpTemplateId:
      return { name: "Open RSVP", href: `/presentations/${task.eventId}/rsvp` };
    case "presenter-mailing-lists":
      return { name: "Choose lists", href: "/settings#mailing-lists" };
    case "presenter-add-email":
      return {
        name: "Add email",
        href: `/users/${task.generatorId?.split(":")[1]}`,
        forOrganizers: true
      };
    default:
      return undefined;
  }
}

/** Never done, and no longer worth doing. */
export function isExpired(task: TaskRecord, now = new Date().toISOString()): boolean {
  return (
    task.status !== "completed" &&
    task.status !== "dismissed" &&
    Boolean(task.expiresAt && task.expiresAt <= now)
  );
}

/** Where tasks that belong to no event are filed. */
export const GENERAL_EVENT_ID = "general";

export type TaskAudience = "all" | "organizer" | "presenter";

export function filterByAudience(tasks: TaskRecord[], audience: TaskAudience): TaskRecord[] {
  const forPresenters = (task: TaskRecord) =>
    Boolean(task.subjectUserId) || Boolean(task.eligibleRoles?.includes("presenter"));
  return audience === "all"
    ? tasks
    : tasks.filter((task) => forPresenters(task) === (audience === "presenter"));
}

export function isOpen(task: TaskRecord): boolean {
  return task.status !== "completed" && task.status !== "dismissed" && !isExpired(task);
}

export function shownStatus(task: TaskRecord): string {
  if (isExpired(task)) {
    return "expired";
  }

  // Older tasks were marked claimed. Having an assignee says as much.
  return task.status === "claimed" ? "open" : task.status;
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

export type TaskSortKey = "title" | "event" | "due" | "assignee" | "status";

export interface TaskSort {
  key: TaskSortKey;
  direction: "asc" | "desc";
}

export const defaultTaskSort: TaskSort = { key: "due", direction: "asc" };

/** A click on the sorted column reverses it; a click on another starts it ascending. */
export function nextSort(sort: TaskSort, key: TaskSortKey): TaskSort {
  return { key, direction: sort.key === key && sort.direction === "asc" ? "desc" : "asc" };
}

/** `text` is what the column shows. Tasks without a value stay last in either direction. */
export function sortTasks(
  tasks: TaskRecord[],
  sort: TaskSort,
  text: (task: TaskRecord, key: TaskSortKey) => string
): TaskRecord[] {
  const sign = sort.direction === "asc" ? 1 : -1;

  return [...tasks].sort((left, right) => {
    const a = text(left, sort.key);
    const b = text(right, sort.key);
    const order =
      !a || !b ? Number(!a) - Number(!b) : sign * a.localeCompare(b, undefined, { numeric: true });
    return order || left.title.localeCompare(right.title);
  });
}

function hasStatus(task: TaskRecord, status: TaskStatusFilter): boolean {
  switch (status) {
    case "all":
      return true;
    case "open":
      return isOpen(task);
    case "expired":
      return isExpired(task);
    case "overdue":
      return isOverdue(task);
    default:
      return task.status === status;
  }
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
        hasStatus(task, filters.status) &&
        (!filters.eventId || task.eventId === filters.eventId) &&
        (!filters.assigneeId || task.assigneeIds.includes(filters.assigneeId)) &&
        (!search ||
          task.title.toLowerCase().includes(search) ||
          Boolean(task.description?.toLowerCase().includes(search)))
    )
  );
}
