import { faChevronLeft, faLock, faLockOpen, faPencil } from "@fortawesome/free-solid-svg-icons";
import { Suspense, useState } from "react";
import { Outlet, useLocation, useParams } from "react-router";
import { useSignedIn } from "../../auth/AuthContext";
import { Button } from "../../components/catalyst/button";
import { Link } from "../../components/catalyst/link";
import { Text } from "../../components/catalyst/text";
import { Icon, Loaded, Loading, PageHeader, StatusBadge, Tabs } from "../../components/ui";
import { useDirectory } from "../../hooks/useDirectory";
import { useResource } from "../../hooks/useResource";
import { getEventDashboard } from "../../lib/api";
import { formatDate, hasPassed } from "../../lib/dates";
import type { EventContext } from "./context";
import { EditEventDialog } from "./EditEventDialog";

const tabs = [
  { path: "", name: "Overview" },
  { path: "/presenters", name: "Presenters" },
  { path: "/sessions", name: "Sessions & rehearsals" },
  { path: "/tasks", name: "Tasks" },
  { path: "/marketing", name: "Marketing materials" },
  { path: "/program", name: "Event program" }
];

/** Tabs that only change the event itself. Tasks and video links carry on after a night. */
const lockedTabs = ["/sessions", "/marketing", "/program"];

export default function EventLayout() {
  const { eventId = "" } = useParams();
  const { api } = useSignedIn();
  const { pathname } = useLocation();
  const directory = useDirectory();
  const resource = useResource(() => getEventDashboard({ ...api, eventId }), eventId);
  const base = `/events/${eventId}`;
  const [editing, setEditing] = useState(false);
  // Forgotten on leaving, so that a past event is locked again next time.
  const [unlockedId, setUnlockedId] = useState<string>();
  // Someone just added to the event has to be nameable too.
  const reload = async () => {
    await Promise.all([resource.reload(), directory.reload()]);
  };

  return (
    <>
      <Link href="/events" className="mb-4 inline-flex items-center gap-2 text-sm text-zinc-500">
        <Icon icon={faChevronLeft} />
        All events
      </Link>
      <Loaded resource={resource}>
        {({ dashboard }) => {
          const past = hasPassed(dashboard.event);
          const locked = past && unlockedId !== eventId;
          const context: EventContext = {
            eventId,
            dashboard,
            reload,
            locked,
            users: directory.users,
            organizerIds: directory.organizerIds,
            nameFor: directory.nameFor
          };
          const { event } = dashboard;

          return (
            <>
              <PageHeader
                title={event.name}
                description={`${formatDate(event.date)} · ${event.venueName}`}
              >
                <StatusBadge status={event.status} />
                {past ? (
                  <Button outline onClick={() => setUnlockedId(locked ? eventId : undefined)}>
                    <Icon icon={locked ? faLockOpen : faLock} />
                    {locked ? "Unlock to edit" : "Lock"}
                  </Button>
                ) : null}
                <Button
                  outline
                  aria-label="Edit event"
                  disabled={locked}
                  onClick={() => setEditing(true)}
                >
                  <Icon icon={faPencil} />
                  Edit
                </Button>
              </PageHeader>
              <Tabs
                label="Event sections"
                current={pathname.replace(/\/$/, "")}
                tabs={tabs.map((tab) => ({ href: `${base}${tab.path}`, name: tab.name }))}
              />
              {past ? (
                <Text className="mb-4" role="status">
                  {locked
                    ? "This event has passed, so it is locked against changes."
                    : "Unlocked. Changes here alter the record of a past event."}
                </Text>
              ) : null}
              <Suspense fallback={<Loading what="Loading page" />}>
                {/* Remount per event so that drafts never carry over between events. */}
                <fieldset disabled={locked && lockedTabs.some((tab) => pathname.endsWith(tab))}>
                  <Outlet key={eventId} context={context} />
                </fieldset>
              </Suspense>
              {editing ? (
                <EditEventDialog event={event} onClose={() => setEditing(false)} onSaved={reload} />
              ) : null}
            </>
          );
        }}
      </Loaded>
    </>
  );
}
