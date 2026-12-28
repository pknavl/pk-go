import type { IconDefinition } from "@fortawesome/fontawesome-svg-core";
import { faCheck, faClock, faHand, faListCheck, faXmark } from "@fortawesome/free-solid-svg-icons";
import { useSignedIn } from "../auth/AuthContext";
import { useAction } from "../hooks/useAction";
import { claimTask, completeTask, dismissTask, patchTask, TaskRecord } from "../lib/api";
import { formatDate } from "../lib/dates";
import { isAvailable, isMine, isOpen, isOverdue, shownStatus } from "../lib/tasks";
import { Badge } from "./catalyst/badge";
import { Button } from "./catalyst/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "./catalyst/table";
import { EmptyState, Icon, StatusBadge } from "./ui";

export function TaskActions({
  task,
  onChanged
}: {
  task: TaskRecord;
  onChanged: () => Promise<void>;
}) {
  const { api, access } = useSignedIn();
  const { busy, run } = useAction();
  const canAct = access.isOrganizer || isMine(task, access.userId);

  if (!isOpen(task)) {
    return null;
  }

  const act = (change: () => Promise<unknown>, message: string) =>
    void run(async () => {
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

  return (
    <div className="flex justify-end">
      {isAvailable(task, access.userId)
        ? action("Claim", faHand, () => act(() => claimTask({ ...api, taskId }), "Task claimed"))
        : null}
      {canAct ? (
        <>
          {action("Complete", faCheck, () =>
            act(() => completeTask({ ...api, taskId }), "Task completed")
          )}
          {action("Snooze 2d", faClock, () =>
            act(
              () => patchTask({ ...api, taskId, body: { snoozeDays: 2 } }),
              "Task snoozed for 2 days"
            )
          )}
        </>
      ) : null}
      {access.isOrganizer
        ? action("Dismiss", faXmark, () =>
            act(() => dismissTask({ ...api, taskId }), "Task dismissed")
          )
        : null}
    </div>
  );
}

export function TaskTable({
  tasks,
  nameFor,
  eventName,
  onChanged,
  empty = "No tasks to show."
}: {
  tasks: TaskRecord[];
  nameFor: (userId: string) => string;
  /** Omit when every task belongs to the event already on screen. */
  eventName?: (eventId: string) => string;
  onChanged: () => Promise<void>;
  empty?: string;
}) {
  if (tasks.length === 0) {
    return <EmptyState icon={faListCheck}>{empty}</EmptyState>;
  }

  return (
    <Table>
      <TableHead>
        <TableRow>
          <TableHeader>Task</TableHeader>
          {eventName ? <TableHeader>Event</TableHeader> : null}
          <TableHeader>Due</TableHeader>
          <TableHeader>Assigned to</TableHeader>
          <TableHeader>Status</TableHeader>
          <TableHeader>
            <span className="sr-only">Actions</span>
          </TableHeader>
        </TableRow>
      </TableHead>
      <TableBody>
        {tasks.map((task) => (
          <TableRow key={task.taskId}>
            <TableCell className="whitespace-normal">
              <div className="min-w-40">
                <p className="font-medium">{task.title}</p>
                {task.description ? <p className="text-zinc-500">{task.description}</p> : null}
              </div>
            </TableCell>
            {eventName ? <TableCell>{eventName(task.eventId)}</TableCell> : null}
            <TableCell>
              {formatDate(task.dueDate)}{" "}
              {isOverdue(task) ? <Badge color="red">Overdue</Badge> : null}
            </TableCell>
            <TableCell>
              {task.assigneeIds.length > 0
                ? task.assigneeIds.map(nameFor).join(", ")
                : "Unassigned"}
            </TableCell>
            <TableCell>
              <StatusBadge status={shownStatus(task)} />
            </TableCell>
            <TableCell>
              <TaskActions task={task} onChanged={onChanged} />
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
