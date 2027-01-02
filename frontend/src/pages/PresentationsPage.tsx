import { faListCheck, faPersonChalkboard } from "@fortawesome/free-solid-svg-icons";
import { useSearchParams } from "react-router";
import { useSignedIn } from "../auth/AuthContext";
import { Button } from "../components/catalyst/button";
import { Field, Label } from "../components/catalyst/fieldset";
import { Select } from "../components/catalyst/select";
import { EmptyState, Icon, Loaded, PageHeader, Tabs } from "../components/ui";
import { useResource } from "../hooks/useResource";
import { listPresenterMeEvents } from "../lib/api";
import { dayKey, localDayKey } from "../lib/dates";
import { isOpen } from "../lib/tasks";
import { DetailsTab } from "./presentations/DetailsTab";
import { EventTab } from "./presentations/EventTab";
import { GuideTab } from "./presentations/GuideTab";
import { SlidesTab } from "./presentations/SlidesTab";

const tabs = [
  { key: "slides", name: "Slides" },
  { key: "details", name: "My details" },
  { key: "event", name: "Event" },
  { key: "guide", name: "Guide" }
];

export default function PresentationsPage() {
  const { api } = useSignedIn();
  const resource = useResource(() => listPresenterMeEvents(api), "", {
    live: ["events", "sessions", "presenters", "tasks"]
  });
  const [params, setParams] = useSearchParams();
  const tab = tabs.find((entry) => entry.key === params.get("tab"))?.key ?? "slides";

  return (
    <Loaded resource={resource}>
      {({ events }) => {
        const selected =
          events.find(({ event }) => event.eventId === params.get("event")) ?? events[0];

        if (!selected) {
          return (
            <>
              <PageHeader title="Presentations" />
              <EmptyState icon={faPersonChalkboard}>
                You aren't presenting at any events yet.
              </EmptyState>
            </>
          );
        }

        const { event, presenter } = selected;
        // Most people give one talk, and are not asked to choose among one.
        const several = events.length > 1;
        const unfinished = (event.tasks ?? []).filter(isOpen).length;
        const href = (key: string) =>
          `/presentations?${several ? `event=${event.eventId}&` : ""}tab=${key}`;

        return (
          <>
            <PageHeader
              title={several ? "Presentations" : "My presentation"}
              description={event.name}
            >
              {unfinished > 0 ? (
                <Button outline href={`/tasks?event=${event.eventId}`}>
                  <Icon icon={faListCheck} />
                  {unfinished} unfinished {unfinished === 1 ? "task" : "tasks"}
                </Button>
              ) : null}
            </PageHeader>
            {several ? (
              <Field className="mb-6 max-w-md">
                <Label>Event</Label>
                <Select
                  value={event.eventId}
                  onChange={(e) => setParams({ event: e.target.value, tab })}
                >
                  {events.map((item) => (
                    <option key={item.event.eventId} value={item.event.eventId}>
                      {item.event.name}
                    </option>
                  ))}
                </Select>
              </Field>
            ) : null}
            <Tabs
              label="Presentation"
              tabs={tabs.map(({ key, name }) => ({ href: href(key), name }))}
              current={href(tab)}
            />
            {tab === "details" ? (
              <DetailsTab
                key={event.eventId}
                eventId={event.eventId}
                presenter={presenter}
                onSaved={resource.reload}
              />
            ) : tab === "event" ? (
              <EventTab event={event} />
            ) : tab === "guide" ? (
              <GuideTab />
            ) : (
              <SlidesTab
                key={event.eventId}
                eventId={event.eventId}
                presentationId={presenter.presentationId!}
                over={dayKey(event.date) < localDayKey(new Date())}
              />
            )}
          </>
        );
      }}
    </Loaded>
  );
}
