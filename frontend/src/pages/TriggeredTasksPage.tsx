import { faBolt, faPlus } from "@fortawesome/free-solid-svg-icons";
import { useState } from "react";
import { useSignedIn } from "../auth/AuthContext";
import { Badge } from "../components/catalyst/badge";
import { Button } from "../components/catalyst/button";
import { Field, Label } from "../components/catalyst/fieldset";
import { Input } from "../components/catalyst/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from "../components/catalyst/table";
import { Text } from "../components/catalyst/text";
import { Textarea } from "../components/catalyst/textarea";
import { TriggerFields } from "../components/TriggerFields";
import {
  EmptyState,
  FormDialog,
  Icon,
  Loaded,
  PageHeader,
  RowButton,
  Tabs
} from "../components/ui";
import { useAction } from "../hooks/useAction";
import { Directory, useDirectory } from "../hooks/useDirectory";
import { useResource } from "../hooks/useResource";
import { useDraft } from "../hooks/useDraft";
import {
  createTaskTrigger,
  deleteTaskTrigger,
  listTaskTriggers,
  patchTaskTrigger,
  TaskTriggerRecord
} from "../lib/api";
import {
  describeTrigger,
  emptySchedule,
  scheduleOf,
  taskTabs,
  toTriggerInput
} from "../lib/triggers";

function TriggerDialog({
  trigger,
  directory,
  onClose,
  onSaved
}: {
  /** Absent to make a new one. */
  trigger?: TaskTriggerRecord;
  directory: Pick<Directory, "organizerIds" | "nameFor">;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const { api } = useSignedIn();
  const { busy, run } = useAction();
  const draft = useDraft(`trigger/${trigger?.triggerId ?? "new"}`, {
    title: trigger?.title ?? "",
    description: trigger?.description ?? "",
    schedule: trigger ? scheduleOf(trigger) : emptySchedule
  });
  const { title, description, schedule } = draft.values;

  async function submit() {
    const saved = await run(async () => {
      const body = toTriggerInput({ title, description }, schedule);
      await (trigger
        ? patchTaskTrigger({ ...api, triggerId: trigger.triggerId, body })
        : createTaskTrigger({ ...api, body }));
      await onSaved();
      return trigger ? "Triggered task updated" : "Triggered task created";
    });

    if (saved) {
      draft.discard();
      onClose();
    }
  }

  return (
    <FormDialog
      open
      onClose={onClose}
      title={trigger ? "Edit triggered task" : "New triggered task"}
      submitLabel={trigger ? "Save" : "Create Task"}
      busy={busy}
      onSubmit={() => void submit()}
      draft={draft}
      labels={{ title: "Title", description: "Description", schedule: "Schedule" }}
    >
      <Field>
        <Label>Title</Label>
        <Input required value={title} onChange={(e) => draft.set({ title: e.target.value })} />
      </Field>
      <Field>
        <Label>Description</Label>
        <Textarea
          value={description}
          onChange={(e) => draft.set({ description: e.target.value })}
        />
      </Field>
      <TriggerFields
        value={schedule}
        onChange={(next) => draft.set({ schedule: next })}
        directory={directory}
      />
    </FormDialog>
  );
}

export default function TriggeredTasksPage() {
  const { api } = useSignedIn();
  const directory = useDirectory();
  const triggers = useResource(async () => (await listTaskTriggers(api)).triggers, "", {
    live: ["triggers"]
  });
  const { busy, run } = useAction();
  const [editing, setEditing] = useState<TaskTriggerRecord | "new" | null>(null);
  const [deleting, setDeleting] = useState<TaskTriggerRecord | null>(null);

  const toggle = ({ triggerId, enabled }: TaskTriggerRecord) =>
    void run(async () => {
      await patchTaskTrigger({ ...api, triggerId, body: { enabled: !enabled } });
      await triggers.reload();
      return enabled ? "Paused" : "Resumed";
    });

  async function remove(triggerId: string) {
    const removed = await run(async () => {
      await deleteTaskTrigger({ ...api, triggerId });
      await triggers.reload();
      return "Triggered task deleted";
    });
    if (removed) {
      setDeleting(null);
    }
  }

  return (
    <>
      <PageHeader title="Tasks">
        <Button onClick={() => setEditing("new")} disabled={!directory.data}>
          <Icon icon={faPlus} />
          New triggered task
        </Button>
      </PageHeader>
      <Tabs label="Tasks" tabs={taskTabs} current="/tasks/triggered" />

      <Loaded resource={triggers}>
        {(list) =>
          list.length === 0 ? (
            <EmptyState icon={faBolt}>No triggered tasks yet.</EmptyState>
          ) : (
            <Table>
              <TableHead>
                <TableRow>
                  <TableHeader>Task</TableHeader>
                  <TableHeader>
                    <span className="sr-only">Actions</span>
                  </TableHeader>
                </TableRow>
              </TableHead>
              <TableBody>
                {list.map((trigger) => (
                  <TableRow key={trigger.triggerId}>
                    <TableCell className="whitespace-normal">
                      <p className="font-medium">
                        {trigger.title} {trigger.enabled ? null : <Badge>Paused</Badge>}
                      </p>
                      <p className="text-zinc-500">{describeTrigger(trigger, directory.nameFor)}</p>
                    </TableCell>
                    <TableCell>
                      <div className="flex justify-end gap-2">
                        <RowButton disabled={!directory.data} onClick={() => setEditing(trigger)}>
                          Edit
                        </RowButton>
                        <RowButton disabled={busy} onClick={() => toggle(trigger)}>
                          {trigger.enabled ? "Pause" : "Resume"}
                        </RowButton>
                        <RowButton onClick={() => setDeleting(trigger)}>Delete</RowButton>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )
        }
      </Loaded>

      {editing ? (
        <TriggerDialog
          trigger={
            editing === "new"
              ? undefined
              : (triggers.data?.find((entry) => entry.triggerId === editing.triggerId) ?? editing)
          }
          directory={directory}
          onClose={() => setEditing(null)}
          onSaved={triggers.reload}
        />
      ) : null}
      {deleting ? (
        <FormDialog
          open
          onClose={() => setDeleting(null)}
          title="Delete triggered task"
          submitLabel="Delete"
          busy={busy}
          onSubmit={() => void remove(deleting.triggerId)}
        >
          <Text>Delete {deleting.title}? Tasks it has already created are kept.</Text>
        </FormDialog>
      ) : null}
    </>
  );
}
