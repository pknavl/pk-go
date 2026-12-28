import { faPlus } from "@fortawesome/free-solid-svg-icons";
import { useState } from "react";
import { useSignedIn } from "../../auth/AuthContext";
import { Button } from "../../components/catalyst/button";
import { Field, Label } from "../../components/catalyst/fieldset";
import { Select } from "../../components/catalyst/select";
import { NewTaskDialog } from "../../components/NewTaskDialog";
import { TaskTable } from "../../components/TaskTable";
import { Icon, Panel } from "../../components/ui";
import { filterTasks, TaskStatusFilter } from "../../lib/tasks";
import { useEventContext } from "./context";

export default function TasksTab() {
  const { access } = useSignedIn();
  const { eventId, dashboard, organizerIds, nameFor, reload } = useEventContext();
  const [status, setStatus] = useState<TaskStatusFilter>("open");
  const [creating, setCreating] = useState(false);
  const tasks = filterTasks(
    dashboard.tasks,
    { scope: "all", status, eventId, assigneeId: "", search: "" },
    access.userId
  );

  return (
    <Panel
      title="Tasks"
      actions={
        <Button onClick={() => setCreating(true)}>
          <Icon icon={faPlus} />
          New task
        </Button>
      }
    >
      <Field className="mb-4 max-w-xs">
        <Label>Status</Label>
        <Select value={status} onChange={(e) => setStatus(e.target.value as TaskStatusFilter)}>
          <option value="open">Open</option>
          <option value="overdue">Overdue</option>
          <option value="expired">Expired</option>
          <option value="completed">Completed</option>
          <option value="dismissed">Dismissed</option>
          <option value="all">Any status</option>
        </Select>
      </Field>
      <TaskTable
        tasks={tasks}
        nameFor={nameFor}
        organizerIds={organizerIds}
        onChanged={reload}
        empty="No tasks to show."
      />
      <NewTaskDialog
        open={creating}
        onClose={() => setCreating(false)}
        events={[dashboard.event]}
        directory={{ organizerIds, nameFor }}
        onCreated={reload}
      />
    </Panel>
  );
}
