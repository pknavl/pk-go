import { faChevronLeft, faLock, faLockOpen, faPencil } from "@fortawesome/free-solid-svg-icons";
import { Fragment, Suspense, useEffect, useRef, useState } from "react";
import { Outlet, useLocation, useNavigate, useParams } from "react-router";
import { useSignedIn } from "../../auth/AuthContext";
import { Button } from "../../components/catalyst/button";
import { Link } from "../../components/catalyst/link";
import { ErrorBoundary } from "../../components/ErrorBoundary";
import { Text } from "../../components/catalyst/text";
import {
  FormDialog,
  Icon,
  Loaded,
  Loading,
  PageHeader,
  StatusBadge,
  Tabs
} from "../../components/ui";
import { useDirectory } from "../../hooks/useDirectory";
import { useResource } from "../../hooks/useResource";
import { getEventDashboard } from "../../lib/api";
import { formatDate, hasPassed } from "../../lib/dates";
import type { EventContext } from "./context";
import { draftSections, useEventDrafts } from "./drafts";
import { useVenueName } from "../../hooks/useVenueName";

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
  const venueName = useVenueName();
  const resource = useResource(() => getEventDashboard({ ...api, eventId }), eventId, {
    live: ["events", "sessions", "presenters", "presentations", "tasks", "rsvps", "users"]
  });
  const base = `/events/${eventId}`;
  const navigate = useNavigate();
  const drafts = useEventDrafts(eventId);
  // Asked for with the Edit button, on an event that hasn't happened yet.
  const [editingId, setEditingId] = useState<string>();
  const [discarding, setDiscarding] = useState(false);
  // Forgotten on leaving, so that a past event is locked again next time.
  const [unlockedId, setUnlockedId] = useState<string>();
  // Each tab starts from what is stored now.
  const shownPath = useRef(pathname);
  useEffect(() => {
    if (shownPath.current !== pathname) {
      shownPath.current = pathname;
      void resource.reload();
    }
  }, [pathname, resource]);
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
          // Unsaved changes keep it open, so that coming back doesn't hide them.
          const locked = past && unlockedId !== eventId && drafts.unsavedSections.length === 0;
          const editing = past
            ? !locked
            : editingId === eventId || drafts.unsavedSections.includes("details");
          const context: EventContext = {
            eventId,
            dashboard,
            reload,
            locked,
            unlock: () => setUnlockedId(eventId),
            editing,
            doneEditing: () => setEditingId(undefined),
            users: directory.users,
            organizerIds: directory.organizerIds,
            nameFor: directory.nameFor
          };
          const { event } = dashboard;
          // Unsaved work on the other tabs, which is otherwise out of sight.
          const elsewhere = drafts.unsavedSections.filter(
            (section) => pathname.replace(/\/$/, "") !== `${base}${draftSections[section].path}`
          );

          return (
            <>
              <PageHeader
                title={event.name}
                description={
                  <>
                    {formatDate(event.date)} · {venueName(event.venueName)}
                    {event.collaborators?.length ? ` · w/ ${event.collaborators.join(", ")}` : ""}
                  </>
                }
              >
                <StatusBadge status={event.status} />
                {past ? (
                  <Button
                    outline
                    onClick={() => {
                      if (locked) {
                        setUnlockedId(eventId);
                      } else if (drafts.unsavedSections.length > 0) {
                        setDiscarding(true);
                      } else {
                        setUnlockedId(undefined);
                      }
                    }}
                  >
                    {/* The padlock shows how the event is now; the words, what pressing does. */}
                    <Icon icon={locked ? faLock : faLockOpen} />
                    {locked ? "Unlock to edit" : "Lock"}
                  </Button>
                ) : editing ? null : (
                  <Button
                    outline
                    aria-label="Edit event"
                    onClick={() => {
                      setEditingId(eventId);
                      void navigate(base);
                    }}
                  >
                    <Icon icon={faPencil} />
                    Edit
                  </Button>
                )}
              </PageHeader>
              <Tabs
                label="Event sections"
                current={pathname.replace(/\/$/, "")}
                tabs={tabs.map((tab) => ({ href: `${base}${tab.path}`, name: tab.name }))}
              />
              {past && !locked ? (
                <Text className="mb-4" role="status">
                  Unlocked. Changes here alter the record of a past event.
                </Text>
              ) : null}
              {elsewhere.length > 0 ? (
                <Text className="mb-4" role="status">
                  Not saved yet:{" "}
                  {elsewhere.map((section, index) => (
                    <Fragment key={section}>
                      {index > 0 ? ", " : null}
                      <Link
                        href={`${base}${draftSections[section].path}`}
                        className="font-semibold underline"
                      >
                        {draftSections[section].name}
                      </Link>
                    </Fragment>
                  ))}
                </Text>
              ) : null}
              <ErrorBoundary key={pathname}>
                <Suspense fallback={<Loading what="Loading page" />}>
                  {/* Remount per event so that drafts never carry over between events. */}
                  <fieldset disabled={locked && lockedTabs.some((tab) => pathname.endsWith(tab))}>
                    <Outlet key={eventId} context={context} />
                  </fieldset>
                </Suspense>
              </ErrorBoundary>
              <FormDialog
                open={discarding}
                onClose={() => setDiscarding(false)}
                title="Discard your changes?"
                submitLabel="Discard and lock"
                busy={false}
                onSubmit={() => {
                  drafts.discardAll();
                  setUnlockedId(undefined);
                  setDiscarding(false);
                }}
              >
                <Text>
                  Not saved yet:{" "}
                  {drafts.unsavedSections.map((section) => draftSections[section].name).join(", ")}.
                </Text>
              </FormDialog>
            </>
          );
        }}
      </Loaded>
    </>
  );
}
