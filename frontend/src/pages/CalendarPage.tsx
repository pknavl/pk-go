import {
  faChevronLeft,
  faChevronRight,
  faListCheck,
  faTicket,
  faUsers
} from "@fortawesome/free-solid-svg-icons";
import type { IconDefinition } from "@fortawesome/fontawesome-svg-core";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import clsx from "clsx";
import { useState } from "react";
import { useSignedIn } from "../auth/AuthContext";
import { Button } from "../components/catalyst/button";
import { Checkbox, CheckboxField } from "../components/catalyst/checkbox";
import { Field, Label } from "../components/catalyst/fieldset";
import { Subheading } from "../components/catalyst/heading";
import { Select } from "../components/catalyst/select";
import { Text } from "../components/catalyst/text";
import { TaskActions } from "../components/TaskTable";
import { ErrorNotice, Icon, Loaded, PageHeader, StatusBadge, InfoDialog } from "../components/ui";
import { useResource } from "../hooks/useResource";
import { useWorkspace, Workspace } from "../hooks/useWorkspace";
import { monthDays, rollUpTasks, TaskRollup } from "../lib/calendar";
import { getMyRsvp } from "../lib/api";
import { dayKey, formatDate, formatDateTime, formatTime, localDayKey } from "../lib/dates";
import { sessionName } from "../lib/format";
import { isMine, shownStatus } from "../lib/tasks";
import { useVenueName } from "../hooks/useVenueName";

interface Entry {
  key: string;
  day: string;
  kind: "event" | "session" | "task";
  text: string;
  badge: string;
  eventId: string;
  /** The date with its times of day, where there are any. */
  when?: string;
  rollup?: TaskRollup;
  /** The user's own answer, in words. */
  rsvp?: string;
}

const rsvpWords: Record<string, string> = { yes: "going", no: "not going", maybe: "maybe" };

interface Filters {
  events: boolean;
  sessions: boolean;
  tasks: boolean;
  completed: boolean;
  mine: boolean;
  eventId: string;
}

const icons: Record<Entry["kind"], IconDefinition> = {
  event: faTicket,
  session: faUsers,
  task: faListCheck
};

const colors: Record<Entry["kind"], string> = {
  event: "bg-pink-500/10 text-pink-800 dark:text-pink-300",
  session: "bg-blue-500/10 text-blue-800 dark:text-blue-300",
  task: "bg-zinc-600/10 text-zinc-800 dark:text-zinc-200"
};

const withEnd = (start: string, end: string | undefined) =>
  end ? `${start} – ${formatTime(end)}` : start;

function entriesFor(
  data: Workspace,
  filters: Filters,
  userId: string,
  answers: Record<string, string>
): Entry[] {
  const inEvent = (eventId: string) => !filters.eventId || eventId === filters.eventId;
  const eventName = new Map(data.events.map((event) => [event.eventId, event.name]));
  const entries: Entry[] = [];

  if (filters.events) {
    for (const event of data.events.filter((e) => inEvent(e.eventId))) {
      entries.push({
        key: event.eventId,
        day: dayKey(event.date),
        kind: "event",
        text: event.name,
        when: event.eventStartTime
          ? withEnd(
              `${formatDate(event.date)}, ${formatTime(event.eventStartTime)}`,
              event.eventEndTime
            )
          : undefined,
        badge: "",
        eventId: event.eventId,
        // The answer belongs to the event's own session, where one has been added.
        rsvp: rsvpWords[
          answers[
            data.sessions.find((s) => s.eventId === event.eventId && s.kind === "event")
              ?.sessionId ?? `event:${event.eventId}`
          ] ?? ""
        ]
      });
    }
  }

  if (filters.sessions) {
    // The "event" session duplicates the event's own entry.
    for (const session of data.sessions.filter((s) => inEvent(s.eventId) && s.kind !== "event")) {
      entries.push({
        key: session.sessionId,
        day: dayKey(session.date),
        kind: "session",
        when: withEnd(formatDateTime(session.date), session.endTime),
        text: `${sessionName(session.kind)} · ${eventName.get(session.eventId) ?? ""}`,
        badge: "",
        eventId: session.eventId,
        rsvp: rsvpWords[answers[session.sessionId] ?? ""]
      });
    }
  }

  if (filters.tasks) {
    const tasks = data.tasks.filter(
      (task) => inEvent(task.eventId) && (!filters.mine || isMine(task, userId))
    );
    for (const rollup of rollUpTasks(tasks, filters.completed)) {
      entries.push({
        key: rollup.key,
        day: rollup.day,
        kind: "task",
        text: rollup.title,
        badge: rollup.badge,
        eventId: rollup.eventId,
        rollup
      });
    }
  }

  return entries.sort((left, right) => left.day.localeCompare(right.day));
}

function EntryButton({ entry, onOpen }: { entry: Entry; onOpen: (entry: Entry) => void }) {
  const described = [entry.text, entry.badge].filter(Boolean).join(" ");
  const description = entry.rsvp ? `${described} · ${entry.rsvp}` : described;

  return (
    <button
      type="button"
      title={description}
      onClick={() => onOpen(entry)}
      className={clsx(
        "flex w-full items-start gap-1.5 rounded-md px-1.5 py-1 text-left text-xs",
        colors[entry.kind]
      )}
    >
      <FontAwesomeIcon icon={icons[entry.kind]} className="mt-0.5 size-3 shrink-0" />
      <span className="line-clamp-3 min-w-0 flex-1 break-words">{entry.text}</span>
      {entry.badge ? <span className="shrink-0 font-semibold">{entry.badge}</span> : null}
      {entry.rsvp ? <span className="shrink-0 font-semibold">{entry.rsvp}</span> : null}
    </button>
  );
}

function MonthGrid({
  year,
  month,
  entries,
  onOpen
}: {
  year: number;
  month: number;
  entries: Entry[];
  onOpen: (entry: Entry) => void;
}) {
  const today = localDayKey(new Date());
  const prefix = `${year}-${String(month + 1).padStart(2, "0")}`;

  return (
    <div className="overflow-x-auto">
      <div className="grid min-w-2xl grid-cols-7 gap-px overflow-hidden rounded-lg bg-zinc-950/10 ring-1 ring-zinc-950/10 dark:bg-white/10 dark:ring-white/10">
        {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((weekday) => (
          <div
            key={weekday}
            className="bg-zinc-50 py-2 text-center text-xs font-semibold text-zinc-500 dark:bg-zinc-800"
          >
            {weekday}
          </div>
        ))}
        {monthDays(year, month).map((day) => (
          <div
            key={day}
            data-day={day}
            className={clsx(
              "min-h-24 min-w-0 space-y-1 p-1",
              day.startsWith(prefix)
                ? "bg-white dark:bg-zinc-900"
                : "bg-zinc-50 text-zinc-400 dark:bg-zinc-800/60"
            )}
          >
            <p
              className={clsx(
                "inline-grid size-6 place-items-center rounded-full text-xs",
                day === today &&
                  "bg-zinc-950 font-semibold text-white dark:bg-white dark:text-zinc-950"
              )}
            >
              {Number(day.slice(8))}
            </p>
            {entries
              .filter((entry) => entry.day === day)
              .map((entry) => (
                <EntryButton key={entry.key} entry={entry} onOpen={onOpen} />
              ))}
          </div>
        ))}
      </div>
    </div>
  );
}

function Agenda({ entries, onOpen }: { entries: Entry[]; onOpen: (entry: Entry) => void }) {
  if (entries.length === 0) {
    return <Text>Nothing scheduled this month.</Text>;
  }

  return (
    <ul className="space-y-4">
      {[...new Set(entries.map((entry) => entry.day))].map((day) => (
        <li key={day}>
          <p className="mb-1 text-sm font-semibold">{formatDate(day)}</p>
          <div className="space-y-1">
            {entries
              .filter((entry) => entry.day === day)
              .map((entry) => (
                <EntryButton key={entry.key} entry={entry} onOpen={onOpen} />
              ))}
          </div>
        </li>
      ))}
    </ul>
  );
}

function EntryDialog({
  entry,
  data,
  onClose,
  onChanged
}: {
  entry: Entry | undefined;
  data: Workspace;
  onClose: () => void;
  onChanged: () => Promise<void>;
}) {
  const { access } = useSignedIn();
  const venueName = useVenueName();
  if (!entry) {
    return null;
  }

  const event = data.events.find((e) => e.eventId === entry.eventId);
  const page = { event: "", session: "/sessions", task: "/tasks" }[entry.kind];

  const canAnswer =
    entry.kind !== "task" &&
    (access.isOrganizer || access.isPresenter) &&
    entry.day >= localDayKey(new Date());

  return (
    <InfoDialog
      open
      onClose={onClose}
      size="2xl"
      title={[entry.text, entry.badge].filter(Boolean).join(" ")}
      description={
        <>
          {entry.when ?? formatDate(entry.day)}
          {event ? (
            <>
              {` · ${event.name} · `}
              {venueName(event.venueName)}
            </>
          ) : null}
          {entry.rsvp ? ` · ${entry.rsvp}` : ""}
        </>
      }
      actions={
        <>
          {access.isOrganizer && event ? (
            <Button outline href={`/events/${event.eventId}${page}`}>
              Open event
            </Button>
          ) : null}
          {canAnswer ? (
            <Button outline href={`/presentations/${entry.eventId}/rsvp`}>
              RSVP
            </Button>
          ) : null}
        </>
      }
    >
      {entry.rollup ? (
        <ul className="divide-y divide-zinc-950/5 dark:divide-white/5">
          {entry.rollup.tasks.map((task) => (
            <li key={task.taskId} className="flex flex-wrap items-center gap-3 py-2 text-sm">
              <span className="min-w-0 flex-1">
                {task.subjectUserId
                  ? data.nameFor(task.subjectUserId)
                  : task.assigneeIds.map(data.nameFor).join(", ") || "Unassigned"}
              </span>
              <StatusBadge status={shownStatus(task)} />
              <TaskActions task={task} onChanged={onChanged} />
            </li>
          ))}
        </ul>
      ) : null}
    </InfoDialog>
  );
}

export default function CalendarPage() {
  const { api, access } = useSignedIn();
  const workspace = useWorkspace();
  const eventIds = workspace.data?.events.map((event) => event.eventId) ?? [];
  const answers = useResource(
    async () => {
      if (!access.isOrganizer && !access.isPresenter) {
        return {};
      }

      // Events the user isn't taking part in refuse, and simply show no answer.
      const results = await Promise.allSettled(
        eventIds.map((eventId) => getMyRsvp({ ...api, eventId }))
      );
      return Object.assign(
        {},
        ...results.map((r) => (r.status === "fulfilled" ? r.value.rsvp.rsvpBySession : {}))
      ) as Record<string, string>;
    },
    eventIds.join(),
    { live: ["rsvps", "presenters"] }
  );
  const [cursor, setCursor] = useState(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  });
  const [view, setView] = useState<"month" | "agenda">(() =>
    window.matchMedia?.("(max-width: 640px)").matches ? "agenda" : "month"
  );
  const [filters, setFilters] = useState<Filters>({
    events: true,
    sessions: true,
    tasks: true,
    completed: false,
    mine: !access.isOrganizer,
    eventId: ""
  });
  const [openKey, setOpenKey] = useState("");
  const set = (change: Partial<Filters>) => setFilters((current) => ({ ...current, ...change }));
  const move = (months: number) =>
    setCursor(({ year, month }) => {
      const date = new Date(year, month + months, 1);
      return { year: date.getFullYear(), month: date.getMonth() };
    });
  const title = new Date(cursor.year, cursor.month, 1).toLocaleDateString(undefined, {
    month: "long",
    year: "numeric"
  });

  const toggles: { key: "events" | "sessions" | "tasks" | "completed" | "mine"; text: string }[] = [
    { key: "events", text: "Events" },
    { key: "sessions", text: "Sessions" },
    { key: "tasks", text: "Tasks" },
    { key: "completed", text: "Include completed" },
    ...(access.isOrganizer ? [{ key: "mine" as const, text: "Only my tasks" }] : [])
  ];

  return (
    <>
      <PageHeader title="Calendar">
        <Button outline aria-label="Previous month" onClick={() => move(-1)}>
          <Icon icon={faChevronLeft} />
        </Button>
        <Button
          outline
          onClick={() => {
            const now = new Date();
            setCursor({ year: now.getFullYear(), month: now.getMonth() });
          }}
        >
          Today
        </Button>
        <Button outline aria-label="Next month" onClick={() => move(1)}>
          <Icon icon={faChevronRight} />
        </Button>
      </PageHeader>

      <Loaded resource={workspace}>
        {(data) => {
          const all = entriesFor(data, filters, access.userId, answers.data ?? {});
          const prefix = `${cursor.year}-${String(cursor.month + 1).padStart(2, "0")}`;

          return (
            <>
              {data.failedEventCount > 0 ? (
                <ErrorNotice message={`${data.failedEventCount} event(s) could not be loaded.`} />
              ) : null}
              <div className="mb-6 flex flex-wrap items-end justify-between gap-6">
                <div role="group" aria-label="Show" className="flex flex-wrap gap-x-6 gap-y-2">
                  {toggles.map((toggle) => (
                    <CheckboxField key={toggle.key}>
                      <Checkbox
                        checked={filters[toggle.key]}
                        onChange={(checked) => set({ [toggle.key]: checked })}
                      />
                      <Label>{toggle.text}</Label>
                    </CheckboxField>
                  ))}
                </div>
                <div className="flex gap-4">
                  <Field>
                    <Label>Event</Label>
                    <Select
                      value={filters.eventId}
                      onChange={(e) => set({ eventId: e.target.value })}
                    >
                      <option value="">All events</option>
                      {data.events.map((event) => (
                        <option key={event.eventId} value={event.eventId}>
                          {event.name}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field>
                    <Label>View</Label>
                    <Select
                      value={view}
                      onChange={(e) => setView(e.target.value as "month" | "agenda")}
                    >
                      <option value="month">Month</option>
                      <option value="agenda">Agenda</option>
                    </Select>
                  </Field>
                </div>
              </div>

              <Subheading className="mb-3">{title}</Subheading>
              {view === "month" ? (
                <MonthGrid
                  year={cursor.year}
                  month={cursor.month}
                  entries={all}
                  onOpen={(entry) => setOpenKey(entry.key)}
                />
              ) : (
                <Agenda
                  entries={all.filter((entry) => entry.day.startsWith(prefix))}
                  onOpen={(entry) => setOpenKey(entry.key)}
                />
              )}
              <EntryDialog
                entry={all.find((entry) => entry.key === openKey)}
                data={data}
                onClose={() => setOpenKey("")}
                onChanged={async () => {
                  await Promise.all([workspace.reload(), answers.reload()]);
                }}
              />
            </>
          );
        }}
      </Loaded>
    </>
  );
}
