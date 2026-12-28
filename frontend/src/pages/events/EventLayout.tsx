import { faChevronLeft, faPencil } from "@fortawesome/free-solid-svg-icons";
import { Suspense, useState } from "react";
import { Outlet, useLocation, useParams } from "react-router";
import { useSignedIn } from "../../auth/AuthContext";
import { Button } from "../../components/catalyst/button";
import { Link } from "../../components/catalyst/link";
import { Icon, Loaded, Loading, PageHeader, StatusBadge, Tabs } from "../../components/ui";
import { useDirectory } from "../../hooks/useDirectory";
import { useResource } from "../../hooks/useResource";
import { getEventDashboard } from "../../lib/api";
import { formatDate } from "../../lib/dates";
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

export default function EventLayout() {
  const { eventId = "" } = useParams();
  const { api } = useSignedIn();
  const { pathname } = useLocation();
  const directory = useDirectory();
  const resource = useResource(() => getEventDashboard({ ...api, eventId }), eventId);
  const base = `/events/${eventId}`;
  const [editing, setEditing] = useState(false);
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
          const context: EventContext = {
            eventId,
            dashboard,
            reload,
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
                <Button outline aria-label="Edit event" onClick={() => setEditing(true)}>
                  <Icon icon={faPencil} />
                  Edit
                </Button>
              </PageHeader>
              <Tabs
                label="Event sections"
                current={pathname.replace(/\/$/, "")}
                tabs={tabs.map((tab) => ({ href: `${base}${tab.path}`, name: tab.name }))}
              />
              <Suspense fallback={<Loading what="Loading page" />}>
                {/* Remount per event so that drafts never carry over between events. */}
                <Outlet key={eventId} context={context} />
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
