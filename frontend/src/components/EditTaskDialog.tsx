import { useState } from "react";
import { useSignedIn } from "../auth/AuthContext";
import { useAction } from "../hooks/useAction";
import { patchTask, TaskRecord } from "../lib/api";
import { dayKey, fromDateInput, fromExpiryInput } from "../lib/dates";
import { isPersonal } from "../lib/tasks";
import { Field, Label } from "./catalyst/fieldset";
import { Input } from "./catalyst/input";
import { Select } from "./catalyst/select";
import { Textarea } from "./catalyst/textarea";
import { FormDialog } from "./ui";

/** Stands for several assignees, which the single picker cannot express. */
const SEVERAL = "several";
/** With nobody, but not open to claiming either, as some templated tasks start out. */
const NOBODY = "nobody";

export function EditTaskDialog({
  task,
  organizerIds,
  nameFor,
  onClose,
  onSaved
}: {
  task: TaskRecord;
  organizerIds: string[];
  nameFor: (userId: string) => string;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const { api } = useSignedIn();
  const { busy, run } = useAction();
  const initial = {
    title: task.title,
    description: task.description ?? "",
    dueDate: dayKey(task.dueDate),
    expiresAt: dayKey(task.expiresAt),
    assigneeId:
      task.assigneeIds.length > 1
        ? SEVERAL
        : (task.assigneeIds[0] ?? (task.assignmentMode === "claimable" ? "" : NOBODY))
  };
  const [form, setForm] = useState(initial);
  const set = (change: Partial<typeof initial>) =>
    setForm((current) => ({ ...current, ...change }));
  // The present assignee may not be an organizer, a presenter for instance.
  const choices = [...new Set([...organizerIds, ...task.assigneeIds])];

  async function submit() {
    // Only what was changed is sent, so that an untouched date keeps its time of day.
    const body: Record<string, unknown> = {};
    if (form.title !== initial.title) {
      body.title = form.title;
    }
    if (form.description !== initial.description) {
      body.description = form.description;
    }
    if (form.dueDate !== initial.dueDate) {
      body.dueDate = fromDateInput(form.dueDate);
    }
    if (form.expiresAt !== initial.expiresAt) {
      body.expiresAt = fromExpiryInput(form.expiresAt);
    }
    if (form.assigneeId !== initial.assigneeId) {
      body.assigneeIds = form.assigneeId ? [form.assigneeId] : [];
      body.assignmentMode = form.assigneeId ? "assigned" : "claimable";
    }

    const saved = await run(async () => {
      await patchTask({ ...api, taskId: task.taskId, body });
      await onSaved();
      return "Task updated";
    });

    if (saved) {
      onClose();
    }
  }

  return (
    <FormDialog
      open
      onClose={onClose}
      title="Edit task"
      submitLabel="Save"
      busy={busy}
      onSubmit={() => void submit()}
    >
      <Field>
        <Label>Title</Label>
        <Input required value={form.title} onChange={(e) => set({ title: e.target.value })} />
      </Field>
      <Field>
        <Label>Description</Label>
        <Textarea value={form.description} onChange={(e) => set({ description: e.target.value })} />
      </Field>
      <Field>
        <Label>Due date (optional)</Label>
        <Input
          type="date"
          value={form.dueDate}
          onChange={(e) => set({ dueDate: e.target.value })}
        />
      </Field>
      <Field>
        <Label>Expires (optional)</Label>
        <Input
          type="date"
          value={form.expiresAt}
          onChange={(e) => set({ expiresAt: e.target.value })}
        />
      </Field>
      {isPersonal(task) ? null : (
        <Field>
          <Label>Assignee</Label>
          <Select value={form.assigneeId} onChange={(e) => set({ assigneeId: e.target.value })}>
            <option value="">Claimable</option>
            {initial.assigneeId === NOBODY ? <option value={NOBODY}>Unassigned</option> : null}
            {initial.assigneeId === SEVERAL ? (
              <option value={SEVERAL}>{task.assigneeIds.map(nameFor).join(", ")}</option>
            ) : null}
            {choices.map((userId) => (
              <option key={userId} value={userId}>
                {nameFor(userId)}
              </option>
            ))}
          </Select>
        </Field>
      )}
    </FormDialog>
  );
}
