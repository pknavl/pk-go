import { Fragment, useState } from "react";
import { AudienceFilter } from "../../components/AudienceFilter";
import { TaskTable } from "../../components/TaskTable";
import { Button } from "../../components/catalyst/button";
import { Text } from "../../components/catalyst/text";
import { ProgramLink } from "../../components/ProgramLink";
import { Panel, StatusBadge } from "../../components/ui";
import { byPresentation } from "../../lib/presentations";
import type { SessionRecord } from "../../lib/api";
import { formatDateTime } from "../../lib/dates";
import { sessionName } from "../../lib/format";
import { filterByAudience, isOpen, sortByDueDate, TaskAudience } from "../../lib/tasks";
import { useEventContext } from "./context";
import { EventDetails } from "./EventDetails";

/** The statuses of the roster, in the order they are shown. */
const statuses = ["confirmed", "invited", "prospective"];

/** How many presenters at each status, and how many talks when some are shared. */
function Counts({
  presenters
}: {
  presenters: { userId: string; pipelineStatus: string; presentationId?: string }[];
}) {
  return (
    <Panel title="Presenters">
      <dl className="grid w-fit grid-cols-[auto_auto] items-center gap-x-6 gap-y-2">
        {statuses.map((status) => {
          const reached = presenters.filter((p) => p.pipelineStatus === status);
          const talks = byPresentation(reached).length;
          return (
            <Fragment key={status}>
              <dt>
                <StatusBadge status={status} />
              </dt>
              <dd className="text-lg font-semibold">
                {reached.length}
                {talks < reached.length ? (
                  <span className="ml-2 text-sm font-normal text-zinc-500">
                    ({talks} {talks === 1 ? "presentation" : "presentations"})
                  </span>
                ) : null}
              </dd>
            </Fragment>
          );
        })}
      </dl>
    </Panel>
  );
}

const answers = [
  { value: "yes", title: "Attending" },
  { value: "maybe", title: "Maybe" },
  { value: "no", title: "Not attending" },
  { value: "", title: "No answer" }
];

interface Attendee {
  userId: string;
  isPresenter: boolean;
  rsvpBySession?: Record<string, string>;
  rsvpNotesBySession?: Record<string, string>;
  dietaryRestrictions?: string;
}

function Attendance({
  session,
  attendees,
  nameFor
}: {
  session: SessionRecord;
  attendees: Attendee[];
  nameFor: (userId: string) => string;
}) {
  // A presenter is taken to be coming to the event night.
  const answer = (attendee: Attendee) =>
    session.kind === "event" && attendee.isPresenter
      ? "yes"
      : (attendee.rsvpBySession?.[session.sessionId] ?? "");
  const lines = (read: (attendee: Attendee) => string | undefined) =>
    attendees.flatMap((attendee) => {
      const text = read(attendee)?.trim();
      return text ? [{ userId: attendee.userId, text }] : [];
    });
  const dietary = lines((attendee) =>
    ["yes", "maybe"].includes(answer(attendee)) ? attendee.dietaryRestrictions : undefined
  );
  const notes = lines((attendee) => attendee.rsvpNotesBySession?.[session.sessionId]);

  const list = (title: string, items: typeof dietary) => (
    <div className="mt-4">
      <h4 className="text-sm font-semibold">{title}</h4>
      {items.length === 0 ? (
        <Text>None.</Text>
      ) : (
        <ul>
          {items.map((item) => (
            <li key={item.userId}>
              <Text>
                {nameFor(item.userId)}: {item.text}
              </Text>
            </li>
          ))}
        </ul>
      )}
    </div>
  );

  return (
    <Panel title={sessionName(session.kind)} description={formatDateTime(session.date)}>
      <dl className="space-y-2">
        {answers.map(({ value, title }) => {
          const names = attendees
            .filter((attendee) => answer(attendee) === value)
            .map((attendee) => nameFor(attendee.userId));
          return (
            <div key={title}>
              <dt className="flex items-center justify-between text-sm font-medium">
                <span>{title}</span>
                <span>{names.length}</span>
              </dt>
              {names.length > 0 ? (
                <dd>
                  <Text>{names.join(", ")}</Text>
                </dd>
              ) : null}
            </div>
          );
        })}
      </dl>
      {list("Dietary restrictions", dietary)}
      {list("RSVP notes", notes)}
    </Panel>
  );
}

export default function OverviewTab() {
  const context = useEventContext();
  const { eventId, dashboard, organizerIds, nameFor, reload, users } = context;
  const [audience, setAudience] = useState<TaskAudience>("all");

  const sessions = dashboard.rsvpSessions ?? dashboard.sessions;
  // Confirmed presenters and organizers. Someone who is both answers as a presenter.
  const presenters = dashboard.presenters.filter((p) => p.pipelineStatus === "confirmed");
  const responses = dashboard.organizerRsvps ?? [];
  const attendees: Attendee[] = [
    ...presenters.map((presenter) => ({ ...presenter, isPresenter: true })),
    ...[...new Set([...organizerIds, ...responses.map((response) => response.userId)])]
      .filter((userId) => !presenters.some((presenter) => presenter.userId === userId))
      .map((userId) => ({
        ...responses.find((response) => response.userId === userId),
        userId,
        isPresenter: false
      }))
  ].map((attendee) => ({
    ...attendee,
    dietaryRestrictions:
      users.find((user) => user.userId === attendee.userId)?.dietaryRestrictions ??
      attendee.dietaryRestrictions
  }));

  return (
    <div className="space-y-6">
      <ProgramLink event={dashboard.event} />
      <EventDetails
        event={dashboard.event}
        editing={context.editing}
        onSaved={reload}
        onDone={context.doneEditing}
      />
      <div className="max-w-xs">
        <Counts presenters={dashboard.presenters} />
      </div>
      {sessions.length === 0 ? (
        <Panel title="Attendance">
          <Text>No sessions are collecting RSVPs.</Text>
        </Panel>
      ) : (
        <div className="grid gap-4 lg:grid-cols-3">
          {sessions.map((session) => (
            <Attendance
              key={session.sessionId}
              session={session}
              attendees={attendees}
              nameFor={nameFor}
            />
          ))}
        </div>
      )}
      <Panel
        title="Next tasks"
        actions={
          <Button outline href={`/events/${eventId}/tasks`}>
            All event tasks
          </Button>
        }
      >
        <div className="mb-4 flex">
          <AudienceFilter value={audience} onChange={setAudience} />
        </div>
        <TaskTable
          tasks={sortByDueDate(filterByAudience(dashboard.tasks, audience).filter(isOpen)).slice(
            0,
            5
          )}
          nameFor={nameFor}
          users={users}
          organizerIds={organizerIds}
          onChanged={reload}
          empty="No open tasks."
        />
      </Panel>
    </div>
  );
}
