import { faCalendarDays } from "@fortawesome/free-solid-svg-icons";
import { useSignedIn } from "../auth/AuthContext";
import { Button } from "../components/catalyst/button";
import { Link } from "../components/catalyst/link";
import { Text } from "../components/catalyst/text";
import { TaskTable } from "../components/TaskTable";
import { EmptyState, ErrorNotice, Loaded, PageHeader, Panel, StatusBadge } from "../components/ui";
import { useWorkspace } from "../hooks/useWorkspace";
import { dayKey, formatDate, localDayKey } from "../lib/dates";
import { isMine, isOpen, sortByDueDate } from "../lib/tasks";
import { useVenueName } from "../hooks/useVenueName";

const SHOWN = 8;

export default function HomePage() {
  const { me, access } = useSignedIn();
  const venueName = useVenueName();
  const workspace = useWorkspace();

  return (
    <>
      <PageHeader
        title={`Welcome, ${me.user.displayName}`}
        description="Your open tasks and what's coming up"
      />
      <Loaded resource={workspace}>
        {({ events, tasks, organizerIds, nameFor, users, failedEventCount }) => {
          const today = localDayKey(new Date());
          const mine = sortByDueDate(
            tasks.filter((task) => isOpen(task) && isMine(task, access.userId))
          );
          const upcoming = events
            .filter((event) => dayKey(event.date) >= today && event.status !== "cancelled")
            .sort((left, right) => left.date.localeCompare(right.date));

          return (
            <div className="space-y-8">
              {failedEventCount > 0 ? (
                <ErrorNotice message={`${failedEventCount} event(s) could not be loaded.`} />
              ) : null}
              <Panel
                title="My open tasks"
                actions={
                  <Button outline href="/tasks">
                    All tasks
                  </Button>
                }
              >
                <TaskTable
                  tasks={mine.slice(0, SHOWN)}
                  nameFor={nameFor}
                  users={users}
                  organizerIds={organizerIds}
                  eventName={(id) =>
                    events.find((event) => event.eventId === id)?.name ?? "General"
                  }
                  onChanged={workspace.reload}
                  empty="You're all caught up."
                  own
                />
                {mine.length > SHOWN ? (
                  <Text className="mt-3">
                    Showing {SHOWN} of {mine.length}.
                  </Text>
                ) : null}
              </Panel>

              <Panel
                title="Upcoming events"
                actions={
                  <Button outline href="/calendar">
                    Calendar
                  </Button>
                }
              >
                {upcoming.length === 0 ? (
                  <EmptyState icon={faCalendarDays}>No upcoming events.</EmptyState>
                ) : (
                  <ul className="grid gap-4 sm:grid-cols-2">
                    {upcoming.map((event) => (
                      <li
                        key={event.eventId}
                        className="rounded-lg border border-zinc-950/10 p-4 dark:border-white/10"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-sm/6 font-semibold">
                            {access.isOrganizer ? (
                              <Link href={`/events/${event.eventId}`} className="hover:underline">
                                {event.name}
                              </Link>
                            ) : (
                              event.name
                            )}
                          </p>
                          <StatusBadge status={event.status} />
                        </div>
                        <Text>
                          {formatDate(event.date)} · {venueName(event.venueName)}
                        </Text>
                      </li>
                    ))}
                  </ul>
                )}
              </Panel>
            </div>
          );
        }}
      </Loaded>
    </>
  );
}
