import type { IconDefinition } from "@fortawesome/fontawesome-svg-core";
import {
  faCheck,
  faClock,
  faHand,
  faListCheck,
  faPencil,
  faReply,
  faSort,
  faSortDown,
  faSortUp,
  faXmark
} from "@fortawesome/free-solid-svg-icons";
import { useState } from "react";
import { useSignedIn } from "../auth/AuthContext";
import { useAction } from "../hooks/useAction";
import { claimTask, completeTask, dismissTask, patchTask, TaskRecord } from "../lib/api";
import { dayKey, formatDate, fromDateInput, snoozedDueDate } from "../lib/dates";
import { label } from "../lib/format";
import {
  canSnooze,
  defaultTaskSort,
  isAvailable,
  isMine,
  isOpen,
  isOverdue,
  nextSort,
  rsvpTemplateId,
  shownStatus,
  TaskSort,
  TaskSortKey,
  sortTasks
} from "../lib/tasks";
import { Badge } from "./catalyst/badge";
import { Button } from "./catalyst/button";
import { Dropdown, DropdownButton, DropdownItem, DropdownMenu } from "./catalyst/dropdown";
import { Field, Label } from "./catalyst/fieldset";
import { Input } from "./catalyst/input";
import { Link } from "./catalyst/link";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "./catalyst/table";
import { EditTaskDialog } from "./EditTaskDialog";
import { RsvpDialog } from "./RsvpDialog";
import { EmptyState, FormDialog, Icon, StatusBadge } from "./ui";

const snoozeChoices = [
  { days: 1, name: "1 day" },
  { days: 2, name: "2 days" },
  { days: 3, name: "3 days" },
  { days: 7, name: "1 week" }
];

export function TaskActions({
  task,
  onChanged
}: {
  task: TaskRecord;
  onChanged: () => Promise<void>;
}) {
  const { api, access } = useSignedIn();
  const { busy, run } = useAction();
  /** The date being picked as a custom snooze, or null while the picker is closed. */
  const [newDueDate, setNewDueDate] = useState<string | null>(null);
  const [answering, setAnswering] = useState(false);
  const isRsvp = task.templateId === rsvpTemplateId;
  const canAct = access.isOrganizer || isMine(task, access.userId);

  if (!isOpen(task)) {
    return null;
  }

  const act = async (change: () => Promise<unknown>, message: string) =>
    run(async () => {
      await change();
      await onChanged();
      return message;
    });

  const action = (name: string, icon: IconDefinition, onClick: () => void) => (
    <Button plain disabled={busy} aria-label={name} title={name} onClick={onClick}>
      <Icon icon={icon} />
    </Button>
  );
  const { taskId } = task;

  async function reschedule(value: string) {
    const saved = await act(
      () => patchTask({ ...api, taskId, body: { dueDate: fromDateInput(value) } }),
      "Due date changed"
    );
    if (saved) {
      setNewDueDate(null);
    }
  }

  // Only organizers may change a due date, so for anyone else a snooze just delays reminders.
  function snooze(days: number, name: string) {
    const moved = snoozedDueDate(days);
    void act(
      () =>
        patchTask({
          ...api,
          taskId,
          body: access.isOrganizer ? { dueDate: moved } : { snoozeDays: days }
        }),
      access.isOrganizer
        ? `Due date moved to ${formatDate(moved)}`
        : `Reminders snoozed for ${name}`
    );
  }

  return (
    <div className="flex justify-end">
      {isAvailable(task, access.userId)
        ? action(
            "Claim",
            faHand,
            () => void act(() => claimTask({ ...api, taskId }), "Task claimed")
          )
        : null}
      {canAct ? (
        <>
          {/* An RSVP is completed by answering it. */}
          {!isRsvp
            ? action("Complete", faCheck, () => {
                void act(() => completeTask({ ...api, taskId }), "Task completed");
              })
            : task.subjectUserId === access.userId
              ? action("RSVP", faReply, () => setAnswering(true))
              : null}
          {canSnooze(task) ? (
            <Dropdown>
              <DropdownButton plain disabled={busy} aria-label="Snooze" title="Snooze">
                <Icon icon={faClock} />
              </DropdownButton>
              <DropdownMenu anchor="bottom end">
                {snoozeChoices.map(({ days, name }) => (
                  <DropdownItem key={days} onClick={() => snooze(days, name)}>
                    {name}
                  </DropdownItem>
                ))}
                {/* Only organizers may change a due date. */}
                {access.isOrganizer ? (
                  <DropdownItem onClick={() => setNewDueDate(dayKey(task.dueDate))}>
                    New due date…
                  </DropdownItem>
                ) : null}
              </DropdownMenu>
            </Dropdown>
          ) : null}
        </>
      ) : null}
      {access.isOrganizer
        ? action(
            "Dismiss",
            faXmark,
            () => void act(() => dismissTask({ ...api, taskId }), "Task dismissed")
          )
        : null}
      {answering ? (
        <RsvpDialog
          eventId={task.eventId}
          onClose={() => setAnswering(false)}
          onSaved={onChanged}
        />
      ) : null}
      {newDueDate !== null ? (
        <FormDialog
          open
          onClose={() => setNewDueDate(null)}
          title="New due date"
          submitLabel="Save"
          busy={busy}
          onSubmit={() => void reschedule(newDueDate)}
        >
          <Field>
            <Label>Due date</Label>
            <Input
              type="date"
              required
              value={newDueDate}
              onChange={(e) => setNewDueDate(e.target.value)}
            />
          </Field>
        </FormDialog>
      ) : null}
    </div>
  );
}

/** Where a task is carried out, for the ones that have a page of their own. */
function TaskLink({ task }: { task: TaskRecord }) {
  const { access } = useSignedIn();
  const emailFor = task.generatorId?.startsWith("presenter-add-email:")
    ? task.generatorId.split(":")[1]
    : undefined;
  const target =
    emailFor && access.isOrganizer && isOpen(task)
      ? { href: `/users/${emailFor}`, text: "Add email" }
      : undefined;

  return target ? (
    <Link href={target.href} className="text-sm underline">
      {target.text}
    </Link>
  ) : null;
}

export function TaskTable({
  tasks,
  nameFor,
  eventName,
  organizerIds,
  sort: controlledSort,
  onSortChange,
  onChanged,
  empty = "No tasks to show."
}: {
  tasks: TaskRecord[];
  nameFor: (userId: string) => string;
  /** Omit when every task belongs to the event already on screen. */
  eventName?: (eventId: string) => string;
  /** Who a task can be given to. Organizers can edit tasks where this is provided. */
  organizerIds?: string[];
  /** Pass with onSortChange to keep the sort outside the table. */
  sort?: TaskSort;
  onSortChange?: (sort: TaskSort) => void;
  onChanged: () => Promise<void>;
  empty?: string;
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
        return eventName?.(task.eventId) ?? "";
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
            {header("assignee", "Assigned to")}
            {header("status", "Status")}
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
                  {task.description ? <p className="text-zinc-500">{task.description}</p> : null}
                  <TaskLink task={task} />
                </div>
              </TableCell>
              {eventName ? <TableCell>{eventName(task.eventId)}</TableCell> : null}
              <TableCell>
                {formatDate(task.dueDate)}{" "}
                {isOverdue(task) ? <Badge color="red">Overdue</Badge> : null}
              </TableCell>
              <TableCell>{assignees(task) || "Unassigned"}</TableCell>
              <TableCell>
                <StatusBadge status={shownStatus(task)} />
              </TableCell>
              <TableCell>
                <div className="flex justify-end">
                  <TaskActions task={task} onChanged={onChanged} />
                  {canEdit ? (
                    <Button plain aria-label="Edit" title="Edit" onClick={() => setEditing(task)}>
                      <Icon icon={faPencil} />
                    </Button>
                  ) : null}
                </div>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {editing && organizerIds ? (
        <EditTaskDialog
          task={editing}
          organizerIds={organizerIds}
          nameFor={nameFor}
          onClose={() => setEditing(null)}
          onSaved={onChanged}
        />
      ) : null}
    </>
  );
}
