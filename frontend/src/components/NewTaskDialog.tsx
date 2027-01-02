import { useSignedIn } from "../auth/AuthContext";
import type { Directory } from "../hooks/useDirectory";
import { useAction } from "../hooks/useAction";
import { useDraft } from "../hooks/useDraft";
import { createEventTask, createTaskTrigger, EventRecord } from "../lib/api";
import { fromDateInput, fromExpiryInput } from "../lib/dates";
import { GENERAL_EVENT_ID } from "../lib/tasks";
import { emptySchedule, toTriggerInput } from "../lib/triggers";
import { Field, Label } from "./catalyst/fieldset";
import { Input } from "./catalyst/input";
import { Select } from "./catalyst/select";
import { Textarea } from "./catalyst/textarea";
import { TriggerFields } from "./TriggerFields";
import { FormDialog } from "./ui";

const emptyTask = {
  eventId: "",
  title: "",
  description: "",
  dueDate: "",
  expiresAt: "",
  assigneeId: ""
};

export function NewTaskDialog({
  open,
  onClose,
  events,
  allowGeneral = false,
  directory,
  onCreated
}: {
  open: boolean;
  onClose: () => void;
  /** With a single event there is nothing to pick. */
  events: EventRecord[];
  /** Offers a task that belongs to no event, and starts there. */
  allowGeneral?: boolean;
  directory: Pick<Directory, "organizerIds" | "nameFor">;
  onCreated: () => Promise<void>;
}) {
  const { api } = useSignedIn();
  const { busy, run } = useAction();
  // One draft for each place the dialog is opened from.
  const place = !allowGeneral && events.length === 1 ? `/${events[0]!.eventId}` : "";
  const draft = useDraft(`task/new${place}`, {
    ...emptyTask,
    triggered: false,
    schedule: emptySchedule
  });
  const form = draft.values;
  const { triggered, schedule } = form;
  const set = draft.set;
  const eventId = form.eventId || (allowGeneral ? GENERAL_EVENT_ID : (events[0]?.eventId ?? ""));

  async function submit() {
    const created = await run(async () => {
      if (triggered) {
        await createTaskTrigger({ ...api, body: toTriggerInput(form, schedule) });
        return "Triggered task created";
      }

      await createEventTask({
        ...api,
        eventId,
        body: {
          title: form.title,
          description: form.description || undefined,
          dueDate: fromDateInput(form.dueDate) || undefined,
          expiresAt: fromExpiryInput(form.expiresAt) || undefined,
          assigneeIds: form.assigneeId ? [form.assigneeId] : [],
          // Unassigned tasks can be claimed by any organizer.
          assignmentMode: form.assigneeId ? "assigned" : "claimable",
          eligibleRoles: ["organizer"]
        }
      });
      await onCreated();
      return "Task created";
    });

    if (created) {
      draft.discard();
      onClose();
    }
  }

  return (
    <FormDialog
      open={open}
      onClose={onClose}
      title="New task"
      submitLabel="Create Task"
      busy={busy || (!triggered && !eventId)}
      onSubmit={() => void submit()}
      draft={draft}
    >
      <Field>
        <Label>Type</Label>
        <Select
          value={triggered ? "triggered" : "once"}
          onChange={(e) => set({ triggered: e.target.value === "triggered" })}
        >
          <option value="once">One-off</option>
          <option value="triggered">Triggered</option>
        </Select>
      </Field>
      {!triggered && (allowGeneral || events.length > 1) ? (
        <Field>
          <Label>Event</Label>
          <Select value={eventId} onChange={(e) => set({ eventId: e.target.value })}>
            {allowGeneral ? <option value={GENERAL_EVENT_ID}>General (no event)</option> : null}
            {events.map((event) => (
              <option key={event.eventId} value={event.eventId}>
                {event.name}
              </option>
            ))}
          </Select>
        </Field>
      ) : null}
      <Field>
        <Label>Title</Label>
        <Input required value={form.title} onChange={(e) => set({ title: e.target.value })} />
      </Field>
      <Field>
        <Label>Description</Label>
        <Textarea value={form.description} onChange={(e) => set({ description: e.target.value })} />
      </Field>
      {triggered ? (
        <TriggerFields
          value={schedule}
          onChange={(next) => set({ schedule: next })}
          directory={directory}
        />
      ) : (
        <>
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
          <Field>
            <Label>Assignee</Label>
            <Select value={form.assigneeId} onChange={(e) => set({ assigneeId: e.target.value })}>
              <option value="">Unassigned</option>
              {directory.organizerIds.map((userId) => (
                <option key={userId} value={userId}>
                  {directory.nameFor(userId)}
                </option>
              ))}
            </Select>
          </Field>
        </>
      )}
    </FormDialog>
  );
}
