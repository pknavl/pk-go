import type { IconDefinition } from "@fortawesome/fontawesome-svg-core";
import {
  faCheck,
  faHand,
  faListCheck,
  faPencil,
  faRotateLeft,
  faSort,
  faSortDown,
  faSortUp,
  faXmark
} from "@fortawesome/free-solid-svg-icons";
import { ReactNode, useState } from "react";
import { useSignedIn } from "../auth/AuthContext";
import { useAction } from "../hooks/useAction";
import { useToast } from "./toast";
import {
  claimTask,
  completeTask,
  dismissTask,
  patchTask,
  TaskRecord,
  UserRecord
} from "../lib/api";
import { formatDate } from "../lib/dates";
import { label, shortEventName } from "../lib/format";
import {
  defaultTaskSort,
  isAvailable,
  isMine,
  isOpen,
  isOverdue,
  nextSort,
  shownStatus,
  TaskSort,
  TaskSortKey,
  sortTasks
} from "../lib/tasks";
import { Badge } from "./catalyst/badge";
import { Button } from "./catalyst/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "./catalyst/table";
import { People } from "./People";
import { Tip } from "./Tip";
import { EditTaskDialog } from "./EditTaskDialog";
import { EmptyState, Icon, StatusBadge, IconButton } from "./ui";

/** Descriptions longer than this are cut short in the table. */
const DESCRIPTION_LIMIT = 90;

/** A place for one kind of action, kept when empty so that each kind lines up down the table. */
function Slot({ children }: { children?: ReactNode }) {
  return <span className="flex w-11 shrink-0 justify-center">{children}</span>;
}

export function TaskActions({
  task,
  onChanged
}: {
  task: TaskRecord;
  onChanged: () => Promise<void>;
}) {
  const { api, access } = useSignedIn();
  const { busy, run } = useAction();
  const toast = useToast();
  const canAct = access.isOrganizer || isMine(task, access.userId);

  const action = (name: string, icon: IconDefinition, onClick: () => void) => (
    <IconButton disabled={busy} aria-label={name} title={name} onClick={onClick}>
      <Icon icon={icon} />
    </IconButton>
  );
  const { taskId } = task;

  // Puts back the status it had, from the pop-up or from the row itself.
  const reopen = (status: TaskRecord["status"], message: string) =>
    void run(async () => {
      await patchTask({ ...api, taskId, body: { status } });
      await onChanged();
      return message;
    });

  const undoable = (change: () => Promise<unknown>, message: string) =>
    void run(async () => {
      await change();
      await onChanged();
      toast.success(message, {
        label: "Undo",
        onClick: () => reopen(task.status, "Task restored")
      });
    });

  // Some tasks are completed only by doing what they ask, unless they can be ticked off too.
  const { action: required } = task;
  const offered =
    required &&
    (required.performedBy === "organizer" ? access.isOrganizer : isMine(task, access.userId));

  const open = isOpen(task);
  const current = !task.expiresAt || task.expiresAt > new Date().toISOString();
  const linked =
    offered && (open || (required.revisitable && task.status === "completed" && current));

  const act = async (change: () => Promise<unknown>, message: string) =>
    run(async () => {
      await change();
      await onChanged();
      return message;
    });

  return (
    <div className="flex items-center justify-end">
      {linked ? (
        <Button outline href={required.href} title={`Done when ${required.completesWhen}`}>
          {required.label}
        </Button>
      ) : null}
      <Slot>
        {isAvailable(task, access.userId)
          ? action(
              "Claim",
              faHand,
              () => void act(() => claimTask({ ...api, taskId }), "Task claimed")
            )
          : null}
      </Slot>
      <Slot>
        {!canAct || (required && !required.tickable)
          ? null
          : open
            ? action("Complete", faCheck, () =>
                undoable(() => completeTask({ ...api, taskId }), "Task completed")
              )
            : task.status === "completed"
              ? action("Mark not complete", faRotateLeft, () => reopen("open", "Task reopened"))
              : null}
      </Slot>
      {access.isOrganizer ? (
        <Slot>
          {open
            ? action("Dismiss", faXmark, () =>
                undoable(() => dismissTask({ ...api, taskId }), "Task dismissed")
              )
            : null}
        </Slot>
      ) : null}
    </div>
  );
}

export function TaskTable({
  tasks,
  nameFor,
  users,
  eventName,
  organizerIds,
  sort: controlledSort,
  onSortChange,
  onChanged,
  empty = "No tasks to show.",
  own = false
}: {
  tasks: TaskRecord[];
  nameFor: (userId: string) => string;
  /** With these, assignees are shown as their pictures. */
  users?: UserRecord[];
  /** Omit when every task belongs to the event already on screen. */
  eventName?: (eventId: string) => string;
  /** Who a task can be given to. Organizers can edit tasks where this is provided. */
  organizerIds?: string[];
  /** Pass with onSortChange to keep the sort outside the table. */
  sort?: TaskSort;
  onSortChange?: (sort: TaskSort) => void;
  onChanged: () => Promise<void>;
  empty?: string;
  /** Every task is open and the user's own, so who has it and its status go without saying. */
  own?: boolean;
}) {
  const { access } = useSignedIn();
  const [ownSort, setOwnSort] = useState(defaultTaskSort);
  const [editing, setEditing] = useState<TaskRecord | null>(null);
  const sort = controlledSort ?? ownSort;
  const setSort = onSortChange ?? setOwnSort;
  const canEdit = access.isOrganizer && organizerIds !== undefined;

  if (tasks.length === 0) {
    return <EmptyState icon={faListCheck}>{empty}</EmptyState>;
  }

  const assignees = (task: TaskRecord) => task.assigneeIds.map(nameFor).join(", ");
  const sorted = sortTasks(tasks, sort, (task, key) => {
    switch (key) {
      case "title":
        return task.title;
      case "event":
        return shortEventName(eventName?.(task.eventId) ?? "");
      case "due":
        return task.dueDate ?? "";
      case "assignee":
        return assignees(task);
      case "status":
        return label(shownStatus(task));
    }
  });

  const header = (key: TaskSortKey, name: string) => {
    const active = sort.key === key;
    const ascending = sort.direction === "asc";

    return (
      <TableHeader aria-sort={active ? (ascending ? "ascending" : "descending") : undefined}>
        <button
          type="button"
          className="inline-flex cursor-pointer items-center gap-2"
          onClick={() => setSort(nextSort(sort, key))}
        >
          {name}
          <Icon icon={active ? (ascending ? faSortUp : faSortDown) : faSort} />
        </button>
      </TableHeader>
    );
  };

  return (
    <>
      <Table>
        <TableHead>
          <TableRow>
            {header("title", "Task")}
            {eventName ? header("event", "Event") : null}
            {header("due", "Due")}
            {own ? null : header("assignee", "Assigned to")}
            {own ? null : header("status", "Status")}
            <TableHeader>
              <span className="sr-only">Actions</span>
            </TableHeader>
          </TableRow>
        </TableHead>
        <TableBody>
          {sorted.map((task) => (
            <TableRow key={task.taskId}>
              <TableCell className="whitespace-normal">
                <div className="min-w-40">
                  {canEdit ? (
                    <button
                      type="button"
                      className="cursor-pointer text-left font-medium hover:underline"
                      onClick={() => setEditing(task)}
                    >
                      {task.title}
                    </button>
                  ) : (
                    <p className="font-medium">{task.title}</p>
                  )}
                  {!task.description ? null : task.description.length <= DESCRIPTION_LIMIT ? (
                    <p className="text-zinc-500">{task.description}</p>
                  ) : (
                    <Tip
                      label={task.description}
                      content={task.description}
                      className="cursor-help text-left text-zinc-500"
                    >
                      {task.description.slice(0, DESCRIPTION_LIMIT).trimEnd()}…
                    </Tip>
                  )}
                </div>
              </TableCell>
              {eventName ? (
                <TableCell>
                  <span title={eventName(task.eventId)}>
                    {shortEventName(eventName(task.eventId))}
                  </span>
                </TableCell>
              ) : null}
              <TableCell>
                {formatDate(task.dueDate)}{" "}
                {isOverdue(task) ? <Badge color="red">Overdue</Badge> : null}
              </TableCell>
              {own ? null : (
                <>
                  <TableCell>
                    {task.assigneeIds.length === 0 ? (
                      "Unassigned"
                    ) : users ? (
                      <People userIds={task.assigneeIds} users={users} />
                    ) : (
                      assignees(task)
                    )}
                  </TableCell>
                  <TableCell>
                    <StatusBadge status={shownStatus(task)} />
                  </TableCell>
                </>
              )}
              <TableCell>
                <div className="flex justify-end">
                  <TaskActions task={task} onChanged={onChanged} />
                  {canEdit ? (
                    <IconButton aria-label="Edit" title="Edit" onClick={() => setEditing(task)}>
                      <Icon icon={faPencil} />
                    </IconButton>
                  ) : null}
                </div>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {editing && organizerIds ? (
        <EditTaskDialog
          // As it is now, which may have changed since it was opened.
          task={tasks.find((task) => task.taskId === editing.taskId) ?? editing}
          organizerIds={organizerIds}
          nameFor={nameFor}
          onClose={() => setEditing(null)}
          onSaved={onChanged}
        />
      ) : null}
    </>
  );
}
