import { useState } from "react";
import { AudienceFilter } from "../../components/AudienceFilter";
import { TaskTable } from "../../components/TaskTable";
import { Button } from "../../components/catalyst/button";
import { Text } from "../../components/catalyst/text";
import { Panel, StatusBadge } from "../../components/ui";
import { filterByAudience, isOpen, sortByDueDate, TaskAudience } from "../../lib/tasks";
import { useEventContext } from "./context";

function Counts({ title, counts }: { title: string; counts: Record<string, number> }) {
  const entries = Object.entries(counts).filter(([, count]) => count > 0);

  return (
    <Panel title={title}>
      {entries.length === 0 ? (
        <Text>None yet.</Text>
      ) : (
        <dl className="space-y-2">
          {entries.map(([status, count]) => (
            <div key={status} className="flex items-center justify-between">
              <dt>
                <StatusBadge status={status} />
              </dt>
              <dd className="text-lg font-semibold">{count}</dd>
            </div>
          ))}
        </dl>
      )}
    </Panel>
  );
}

export default function OverviewTab() {
  const { eventId, dashboard, organizerIds, nameFor, reload } = useEventContext();
  const [audience, setAudience] = useState<TaskAudience>("all");
  const attending = dashboard.presenters.filter(
    (presenter) =>
      presenter.pipelineStatus === "confirmed" &&
      Object.values(presenter.rsvpBySession ?? {}).includes("yes")
  ).length;

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-3">
        <Counts title="Presenters" counts={dashboard.presenterCounts} />
        <Counts title="Task totals" counts={dashboard.taskCounts} />
        <Panel title="Rehearsal attendance">
          <p className="text-3xl font-semibold">{attending}</p>
          <Text>presenter(s) attending at least one</Text>
        </Panel>
      </div>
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
          organizerIds={organizerIds}
          onChanged={reload}
          empty="No open tasks."
        />
      </Panel>
    </div>
  );
}
