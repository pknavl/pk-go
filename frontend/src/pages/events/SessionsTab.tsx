import { useResource } from "../../hooks/useResource";
import { faPlus, faUsers } from "@fortawesome/free-solid-svg-icons";
import { useRef, useState } from "react";
import { useSignedIn } from "../../auth/AuthContext";
import { Button } from "../../components/catalyst/button";
import { Checkbox, CheckboxField } from "../../components/catalyst/checkbox";
import { ErrorMessage, Field, Label } from "../../components/catalyst/fieldset";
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
import { EmptyState, FormDialog, Icon, Panel, RowButton } from "../../components/ui";
import { TimeSelect } from "../../components/TimeSelect";
import { VenueField } from "../../components/VenueField";
import { useAction } from "../../hooks/useAction";
import { useDraft } from "../../hooks/useDraft";
import { byPresentation, rosterOrder } from "../../lib/presentations";
import {
  createSession,
  deleteSession,
  getRehearsalSummaries,
  patchPresenter,
  patchSession,
  putMyRsvp,
  queueRehearsalSummaries,
  SessionRecord
} from "../../lib/api";
import {
  dayKey,
  formatDateTime,
  fromDateInput,
  fromDateTimeInput,
  isDateOnly,
  toDateTimeInput
} from "../../lib/dates";
import { label, sessionName } from "../../lib/format";
import { useEventContext } from "./context";
import { useVenueName } from "../../hooks/useVenueName";

const kinds = ["rehearsal_1", "rehearsal_2", "rehearsal_3", "event", "debrief", "custom"];

function formFor(session?: SessionRecord) {
  // Older sessions kept their time only in the date.
  const dateTime =
    session?.date && !isDateOnly(session.date) ? toDateTimeInput(session.date).slice(11) : "";

  return {
    sessionId: session?.sessionId ?? "",
    kind: session?.kind ?? "rehearsal_1",
    date: dayKey(session?.date),
    startTime: session?.startTime ?? dateTime,
    endTime: session?.endTime ?? "",
    venueOverride: session?.venueOverride ?? "",
    isVirtual: session?.isVirtual ?? false,
    meetingUrl: session?.meetingUrl ?? "",
    presenterRsvpDeadline: dayKey(session?.presenterRsvpDeadline),
    notes: session?.notes ?? "",
    rsvpEnabled: session?.rsvpEnabled !== false
  };
}

export default function SessionsTab() {
  const { me, api } = useSignedIn();
  const venueName = useVenueName();
  const { eventId, dashboard, nameFor, reload, users } = useEventContext();
  const { busy, run } = useAction();
  /** The session being edited, "" for a new one, or none. */
  const [editingId, setEditingId] = useState<string | null>(null);
  const draft = useDraft(
    `session/${eventId}/${editingId || "new"}`,
    formFor(dashboard.sessions.find((session) => session.sessionId === editingId))
  );
  const form = editingId === null ? null : draft.values;
  // The server writes these, so they read the same here as in Slack. Reloaded when answers change.
  const fetched = useResource(
    () => getRehearsalSummaries({ ...api, eventId }),
    JSON.stringify([dashboard.sessions, dashboard.presenters, dashboard.organizerRsvps])
  ).data?.summaries;
  // The last ones stay on screen while newer ones are written.
  const held = useRef(fetched);
  held.current = fetched ?? held.current;
  const summaries = held.current;
  const [deleting, setDeleting] = useState<SessionRecord | null>(null);
  const set = draft.set;

  const mainSession = dashboard.sessions.find((s) => s.kind === "event");
  const organizerRsvps = dashboard.organizerRsvps ?? [];
  const rsvpSessions = dashboard.rsvpSessions ?? dashboard.sessions;
  // Those who present together are listed together.
  const confirmed = byPresentation(
    rosterOrder(dashboard.presenters.filter((p) => p.pipelineStatus === "confirmed"))
  ).flat();
  const myId = me.user.userId;
  // An organizer who is also presenting answers once, as a presenter.
  const organizers = organizerRsvps.filter((r) => !confirmed.some((p) => p.userId === r.userId));
  // You get a row before you've answered, to answer from.
  if (![...confirmed, ...organizers].some((person) => person.userId === myId)) {
    organizers.push({ userId: myId, rsvpBySession: {}, rsvpNotesBySession: {} });
  }
  const dietaryFor = (userId: string, fallback?: string) =>
    (users.find((user) => user.userId === userId)?.dietaryRestrictions ?? fallback) || "—";

  const notesFor = (notes: Record<string, string> = {}) =>
    rsvpSessions
      .flatMap(({ sessionId, kind }) =>
        notes[sessionId] ? [`${sessionName(kind)}: ${notes[sessionId]}`] : []
      )
      .join("; ") || "—";

  const queue = (sessionId?: string) =>
    void run(async () => {
      const result = await queueRehearsalSummaries({
        ...api,
        eventId,
        sessionIds: sessionId ? [sessionId] : undefined
      });
      return `Queued ${result.queuedNotificationCount} rehearsal summary notification(s) across ${result.processedSessionCount} session(s)`;
    });

  // Both are YYYY-MM-DD, so they compare as text.
  const deadlineError =
    form?.rsvpEnabled && form.date && form.presenterRsvpDeadline > form.date
      ? "RSVP due date can't be after the session date."
      : "";

  const rsvpSelect = (
    session: SessionRecord,
    userId: string,
    answer: string | undefined,
    saveAnswer: (value: string) => Promise<unknown>
  ) => (
    <Select
      aria-label={`${sessionName(session.kind)} RSVP for ${nameFor(userId)}`}
      className="min-w-28"
      disabled={busy}
      value={answer ?? ""}
      onChange={(e) => {
        const value = e.target.value;
        void run(async () => {
          await saveAnswer(value);
          await reload();
          return `Updated RSVP for ${nameFor(userId)}`;
        });
      }}
    >
      <option value="">—</option>
      <option value="yes">Yes</option>
      <option value="no">No</option>
      <option value="maybe">Maybe</option>
    </Select>
  );

  function submit() {
    if (deadlineError) {
      return;
    }

    const typed = form!;
    void run(async () => {
      const { sessionId, ...fields } = typed;
      const body = {
        kind: fields.kind,
        // The start time, when there is one, is also the time of the date.
        date: fields.startTime
          ? fromDateTimeInput(`${fields.date}T${fields.startTime}`)
          : fromDateInput(fields.date),
        // Blank, not absent, so that a time can be removed.
        startTime: fields.startTime,
        endTime: fields.endTime,
        // Blank, not absent, so that an override can be removed.
        venueOverride: fields.venueOverride,
        isVirtual: fields.isVirtual,
        meetingUrl: fields.meetingUrl || undefined,
        presenterRsvpDeadline: fromDateInput(fields.presenterRsvpDeadline),
        notes: fields.notes || undefined,
        rsvpEnabled: fields.rsvpEnabled
      };

      if (sessionId) {
        await patchSession({ ...api, eventId, sessionId, body });
      } else {
        await createSession({ ...api, eventId, body });
      }
      await reload();
      draft.discard();
      setEditingId(null);
      return sessionId ? "Session updated" : "Session created";
    });
  }

  function remove() {
    const { sessionId } = deleting!;
    void run(async () => {
      await deleteSession({ ...api, eventId, sessionId });
      setDeleting(null);
      await reload();
      return "Session deleted";
    });
  }

  return (
    <div className="space-y-6">
      <Panel
        title="Sessions"
        actions={
          <Button onClick={() => setEditingId("")}>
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
                  <TableCell>{sessionName(session.kind)}</TableCell>
                  <TableCell>{formatDateTime(session.date)}</TableCell>
                  <TableCell>
                    {venueName(session.venueOverride ?? dashboard.event.venueName)}
                  </TableCell>
                  <TableCell className="text-right">
                    <RowButton onClick={() => setEditingId(session.sessionId)}>Edit</RowButton>
                    {/* The event's own session goes only with the event. */}
                    {session.kind === "event" ? null : (
                      <RowButton onClick={() => setDeleting(session)}>Delete</RowButton>
                    )}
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
                    <TableHeader key={session.sessionId}>{sessionName(session.kind)}</TableHeader>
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
                        {session.kind === "event"
                          ? "Yes"
                          : rsvpSelect(
                              session,
                              presenter.userId,
                              presenter.rsvpBySession?.[session.sessionId],
                              (value) =>
                                patchPresenter({
                                  ...api,
                                  eventId,
                                  userId: presenter.userId,
                                  body: {
                                    rsvpBySession: {
                                      ...(presenter.rsvpBySession ?? {}),
                                      [session.sessionId]: value
                                    }
                                  }
                                })
                            )}
                      </TableCell>
                    ))}
                    <TableCell>
                      {dietaryFor(presenter.userId, presenter.dietaryRestrictions)}
                    </TableCell>
                    <TableCell>{notesFor(presenter.rsvpNotesBySession)}</TableCell>
                  </TableRow>
                ))}
                {organizers.map((response) => (
                  <TableRow key={response.userId}>
                    <TableCell>{nameFor(response.userId)} (organizer)</TableCell>
                    {rsvpSessions.map((session) => (
                      <TableCell key={session.sessionId}>
                        {response.userId === myId
                          ? rsvpSelect(
                              session,
                              myId,
                              response.rsvpBySession[session.sessionId],
                              (value) =>
                                putMyRsvp({
                                  ...api,
                                  eventId,
                                  // Only what is sent changes, so notes are left alone.
                                  body: {
                                    rsvpBySession: { [session.sessionId]: value },
                                    rsvpNotesBySession: {}
                                  }
                                })
                            )
                          : label(response.rsvpBySession[session.sessionId] || "—")}
                      </TableCell>
                    ))}
                    <TableCell>
                      {dietaryFor(response.userId, response.dietaryRestrictions)}
                    </TableCell>
                    <TableCell>{notesFor(response.rsvpNotesBySession)}</TableCell>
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
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        title="Delete session"
        submitLabel="Delete Session"
        busy={busy}
        onSubmit={remove}
      >
        {deleting ? (
          <Text>
            Delete {sessionName(deleting.kind)} on {formatDateTime(deleting.date)}? Its RSVPs will
            no longer be collected or shown. This can't be undone.
          </Text>
        ) : null}
      </FormDialog>

      <FormDialog
        open={form !== null}
        onClose={() => setEditingId(null)}
        draft={draft}
        labels={{
          kind: "Kind",
          date: "Date",
          startTime: "Start time",
          endTime: "End time",
          venueOverride: "Venue override",
          isVirtual: "Virtual session",
          meetingUrl: "Meeting URL",
          presenterRsvpDeadline: "RSVP due date",
          notes: "Notes",
          rsvpEnabled: "RSVP"
        }}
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
                      {sessionName(kind)}
                    </option>
                  ))}
              </Select>
            </Field>
            <Field>
              <Label>Date</Label>
              <Input
                type="date"
                required
                value={form.date}
                onChange={(e) => set({ date: e.target.value })}
              />
            </Field>
            <div className="grid gap-6 sm:grid-cols-2">
              <Field>
                <Label>Start time</Label>
                <TimeSelect value={form.startTime} onChange={(startTime) => set({ startTime })} />
              </Field>
              <Field>
                <Label>End time</Label>
                <TimeSelect value={form.endTime} onChange={(endTime) => set({ endTime })} />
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
                  invalid={Boolean(deadlineError)}
                  value={form.presenterRsvpDeadline}
                  onChange={(e) => set({ presenterRsvpDeadline: e.target.value })}
                />
                {deadlineError ? <ErrorMessage>{deadlineError}</ErrorMessage> : null}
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
