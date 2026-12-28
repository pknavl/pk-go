import { useResource } from "../../hooks/useResource";
import { faPlus, faUsers } from "@fortawesome/free-solid-svg-icons";
import { useState } from "react";
import { useSignedIn } from "../../auth/AuthContext";
import { Button } from "../../components/catalyst/button";
import { Checkbox, CheckboxField } from "../../components/catalyst/checkbox";
import { Field, Label } from "../../components/catalyst/fieldset";
import { Subheading } from "../../components/catalyst/heading";
import { Input } from "../../components/catalyst/input";
import { Select } from "../../components/catalyst/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from "../../components/catalyst/table";
import { Text } from "../../components/catalyst/text";
import { Textarea } from "../../components/catalyst/textarea";
import { EmptyState, FormDialog, Icon, Panel } from "../../components/ui";
import { VenueField } from "../../components/VenueField";
import { useAction } from "../../hooks/useAction";
import {
  createSession,
  getRehearsalSummaries,
  patchPresenter,
  patchSession,
  queueRehearsalSummaries,
  SessionRecord
} from "../../lib/api";
import {
  dayKey,
  formatDateTime,
  fromDateInput,
  fromDateTimeInput,
  toDateTimeInput
} from "../../lib/dates";
import { label } from "../../lib/format";
import { useEventContext } from "./context";

const kinds = ["rehearsal_1", "rehearsal_2", "rehearsal_3", "event", "debrief", "custom"];

function formFor(session?: SessionRecord) {
  return {
    sessionId: session?.sessionId ?? "",
    kind: session?.kind ?? "rehearsal_1",
    date: toDateTimeInput(session?.date),
    startTime: session?.startTime ?? "",
    endTime: session?.endTime ?? "",
    venueOverride: session?.venueOverride ?? "",
    isVirtual: session?.isVirtual ?? false,
    meetingUrl: session?.meetingUrl ?? "",
    presenterRsvpDeadline: dayKey(session?.presenterRsvpDeadline),
    notes: session?.notes ?? "",
    rsvpEnabled: session?.rsvpEnabled !== false
  };
}

type Form = ReturnType<typeof formFor>;

export default function SessionsTab() {
  const { api } = useSignedIn();
  const { eventId, dashboard, nameFor, reload, users } = useEventContext();
  const { busy, run } = useAction();
  const [form, setForm] = useState<Form | null>(null);
  // The server writes these, so they read the same here as in Slack. Reloaded when answers change.
  const summaries = useResource(
    () => getRehearsalSummaries({ ...api, eventId }),
    JSON.stringify([dashboard.sessions, dashboard.presenters, dashboard.organizerRsvps])
  ).data?.summaries;
  const set = (change: Partial<Form>) =>
    setForm((current) => (current ? { ...current, ...change } : current));

  const mainSession = dashboard.sessions.find((s) => s.kind === "event");
  const organizerRsvps = dashboard.organizerRsvps ?? [];
  const rsvpSessions = dashboard.rsvpSessions ?? dashboard.sessions;
  const confirmed = dashboard.presenters.filter((p) => p.pipelineStatus === "confirmed");
  const dietaryFor = (userId: string, fallback?: string) =>
    (users.find((user) => user.userId === userId)?.dietaryRestrictions ?? fallback) || "—";

  const queue = (sessionId?: string) =>
    void run(async () => {
      const result = await queueRehearsalSummaries({
        ...api,
        eventId,
        sessionIds: sessionId ? [sessionId] : undefined
      });
      return `Queued ${result.queuedNotificationCount} rehearsal summary notification(s) across ${result.processedSessionCount} session(s)`;
    });

  function submit() {
    const draft = form!;
    void run(async () => {
      const { sessionId, ...fields } = draft;
      const body = {
        kind: fields.kind,
        date: fromDateTimeInput(fields.date),
        startTime: fields.startTime || undefined,
        endTime: fields.endTime || undefined,
        // Blank, not absent, so that an override can be removed.
        venueOverride: fields.venueOverride,
        isVirtual: fields.isVirtual,
        meetingUrl: fields.meetingUrl || undefined,
        presenterRsvpDeadline: fromDateInput(fields.presenterRsvpDeadline) || undefined,
        notes: fields.notes || undefined,
        rsvpEnabled: fields.rsvpEnabled
      };

      if (sessionId) {
        await patchSession({ ...api, eventId, sessionId, body });
      } else {
        await createSession({ ...api, eventId, body });
      }
      setForm(null);
      await reload();
      return sessionId ? "Session updated" : "Session created";
    });
  }

  return (
    <div className="space-y-6">
      <Panel
        title="Sessions"
        actions={
          <Button onClick={() => setForm(formFor())}>
            <Icon icon={faPlus} />
            Add session
          </Button>
        }
      >
        {dashboard.sessions.length === 0 ? (
          <EmptyState icon={faUsers}>No sessions scheduled yet.</EmptyState>
        ) : (
          <Table>
            <TableHead>
              <TableRow>
                <TableHeader>Kind</TableHeader>
                <TableHeader>Date</TableHeader>
                <TableHeader>Venue</TableHeader>
                <TableHeader>
                  <span className="sr-only">Actions</span>
                </TableHeader>
              </TableRow>
            </TableHead>
            <TableBody>
              {dashboard.sessions.map((session) => (
                <TableRow key={session.sessionId}>
                  <TableCell>{label(session.kind)}</TableCell>
                  <TableCell>{formatDateTime(session.date)}</TableCell>
                  <TableCell>{session.venueOverride ?? dashboard.event.venueName}</TableCell>
                  <TableCell className="text-right">
                    <Button plain onClick={() => setForm(formFor(session))}>
                      Edit
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Panel>

      <Panel title="Rehearsal logistics">
        {rsvpSessions.length === 0 ? (
          <Text>No sessions are collecting RSVPs.</Text>
        ) : (
          <>
            <Table>
              <TableHead>
                <TableRow>
                  <TableHeader>Person</TableHeader>
                  {rsvpSessions.map((session) => (
                    <TableHeader key={session.sessionId}>{label(session.kind)}</TableHeader>
                  ))}
                  <TableHeader>Dietary</TableHeader>
                  <TableHeader>Notes</TableHeader>
                </TableRow>
              </TableHead>
              <TableBody>
                {confirmed.map((presenter) => (
                  <TableRow key={presenter.userId}>
                    <TableCell>{nameFor(presenter.userId)}</TableCell>
                    {rsvpSessions.map((session) => (
                      <TableCell key={session.sessionId}>
                        <Select
                          aria-label={`${label(session.kind)} RSVP for ${nameFor(presenter.userId)}`}
                          className="min-w-28"
                          disabled={busy}
                          value={presenter.rsvpBySession?.[session.sessionId] ?? ""}
                          onChange={(e) => {
                            const value = e.target.value;
                            void run(async () => {
                              await patchPresenter({
                                ...api,
                                eventId,
                                userId: presenter.userId,
                                body: {
                                  rsvpBySession: {
                                    ...(presenter.rsvpBySession ?? {}),
                                    [session.sessionId]: value
                                  }
                                }
                              });
                              await reload();
                              return `Updated RSVP for ${nameFor(presenter.userId)}`;
                            });
                          }}
                        >
                          <option value="">—</option>
                          <option value="yes">Yes</option>
                          <option value="no">No</option>
                          <option value="maybe">Maybe</option>
                        </Select>
                      </TableCell>
                    ))}
                    <TableCell>
                      {dietaryFor(presenter.userId, presenter.dietaryRestrictions)}
                    </TableCell>
                    <TableCell>{presenter.rsvpNotes ?? "—"}</TableCell>
                  </TableRow>
                ))}
                {organizerRsvps
                  .filter((r) => !confirmed.some((p) => p.userId === r.userId))
                  .map((response) => (
                    <TableRow key={response.userId}>
                      <TableCell>{nameFor(response.userId)} (organizer)</TableCell>
                      {rsvpSessions.map((session) => (
                        <TableCell key={session.sessionId}>
                          {label(response.rsvpBySession[session.sessionId] || "—")}
                        </TableCell>
                      ))}
                      <TableCell>
                        {dietaryFor(response.userId, response.dietaryRestrictions)}
                      </TableCell>
                      <TableCell>{response.rsvpNotes ?? "—"}</TableCell>
                    </TableRow>
                  ))}
              </TableBody>
            </Table>

            <Subheading level={3} className="mt-8 mb-3">
              RSVP summaries
            </Subheading>
            <div className="flex flex-wrap gap-2">
              <Button outline disabled={busy} onClick={() => queue()}>
                Queue All to Slack
              </Button>
            </div>
            {summaries?.length === 0 ? (
              <Text className="mt-4">No rehearsal summaries available.</Text>
            ) : null}
            {summaries?.map((summary) => (
              <div
                key={summary.sessionId}
                className="mt-4 rounded-lg bg-zinc-950/2.5 p-4 dark:bg-white/5"
              >
                <pre className="my-3 overflow-x-auto text-xs whitespace-pre-wrap">
                  {summary.message}
                </pre>
                <Button outline disabled={busy} onClick={() => queue(summary.sessionId)}>
                  Queue This Summary to Slack
                </Button>
              </div>
            ))}
          </>
        )}
      </Panel>

      <FormDialog
        open={form !== null}
        onClose={() => setForm(null)}
        title={form?.sessionId ? "Edit session" : "Add session"}
        submitLabel={form?.sessionId ? "Update Session" : "Create Session"}
        busy={busy}
        onSubmit={submit}
      >
        {form ? (
          <>
            <Field>
              <Label>Kind</Label>
              <Select
                // The event's own session stays what it is, and there is only one.
                disabled={mainSession !== undefined && mainSession.sessionId === form.sessionId}
                value={form.kind}
                onChange={(e) => set({ kind: e.target.value as SessionRecord["kind"] })}
              >
                {kinds
                  .filter((kind) => kind !== "event" || !mainSession || form.kind === "event")
                  .map((kind) => (
                    <option key={kind} value={kind}>
                      {label(kind)}
                    </option>
                  ))}
              </Select>
            </Field>
            <Field>
              <Label>Date</Label>
              <Input
                type="datetime-local"
                required
                value={form.date}
                onChange={(e) => set({ date: e.target.value })}
              />
            </Field>
            <div className="grid gap-6 sm:grid-cols-2">
              <Field>
                <Label>Start time</Label>
                <Input
                  type="time"
                  value={form.startTime}
                  onChange={(e) => set({ startTime: e.target.value })}
                />
              </Field>
              <Field>
                <Label>End time</Label>
                <Input
                  type="time"
                  value={form.endTime}
                  onChange={(e) => set({ endTime: e.target.value })}
                />
              </Field>
            </div>
            <VenueField
              label="Venue override"
              emptyLabel="Same as the event"
              value={form.venueOverride}
              onChange={(venueOverride) => set({ venueOverride })}
            />
            <CheckboxField>
              <Checkbox checked={form.isVirtual} onChange={(isVirtual) => set({ isVirtual })} />
              <Label>Virtual session</Label>
            </CheckboxField>
            <Field>
              <Label>Meeting URL</Label>
              <Input
                value={form.meetingUrl}
                onChange={(e) => set({ meetingUrl: e.target.value })}
              />
            </Field>
            <CheckboxField>
              <Checkbox
                checked={form.rsvpEnabled}
                onChange={(rsvpEnabled) => set({ rsvpEnabled })}
              />
              <Label>RSVP</Label>
            </CheckboxField>
            {form.rsvpEnabled ? (
              <Field>
                <Label>RSVP due date (optional)</Label>
                <Input
                  type="date"
                  value={form.presenterRsvpDeadline}
                  onChange={(e) => set({ presenterRsvpDeadline: e.target.value })}
                />
              </Field>
            ) : null}
            <Field>
              <Label>Notes</Label>
              <Textarea value={form.notes} onChange={(e) => set({ notes: e.target.value })} />
            </Field>
          </>
        ) : null}
      </FormDialog>
    </div>
  );
}
