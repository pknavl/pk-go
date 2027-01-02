import { faPlus } from "@fortawesome/free-solid-svg-icons";
import { useState } from "react";
import { useSearchParams } from "react-router";
import { useSignedIn } from "../auth/AuthContext";
import { Button } from "../components/catalyst/button";
import { Field, Label } from "../components/catalyst/fieldset";
import { Input } from "../components/catalyst/input";
import { Select } from "../components/catalyst/select";
import { Text } from "../components/catalyst/text";
import { NewTaskDialog } from "../components/NewTaskDialog";
import { TaskTable } from "../components/TaskTable";
import { ErrorNotice, Icon, Loaded, PageHeader, Tabs } from "../components/ui";
import { useWorkspace } from "../hooks/useWorkspace";
import {
  defaultTaskSort,
  filterTasks,
  GENERAL_EVENT_ID,
  TaskFilters,
  TaskSort,
  TaskSortKey
} from "../lib/tasks";
import { taskTabs } from "../lib/triggers";

export default function TasksPage() {
  const { access } = useSignedIn();
  const workspace = useWorkspace();
  // Filters live in the address so that a filtered list can be bookmarked and survives a reload.
  const [params, setParams] = useSearchParams();
  const [creating, setCreating] = useState(false);

  const scope = params.get("scope") as TaskFilters["scope"] | null;
  const filters: TaskFilters = {
    scope: scope === "available" || (scope === "all" && access.isOrganizer) ? scope : "mine",
    status: (params.get("status") as TaskFilters["status"] | null) ?? "open",
    eventId: params.get("event") ?? "",
    assigneeId: access.isOrganizer ? (params.get("assignee") ?? "") : "",
    search: params.get("q") ?? ""
  };

  const sort: TaskSort = {
    key: (params.get("sort") as TaskSortKey | null) ?? defaultTaskSort.key,
    direction: params.get("dir") === "desc" ? "desc" : "asc"
  };

  function setSort({ key, direction }: TaskSort) {
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        next.set("sort", key);
        next.set("dir", direction);
        return next;
      },
      { replace: true }
    );
  }

  function setFilter(name: string, value: string) {
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (value) {
          next.set(name, value);
        } else {
          next.delete(name);
        }
        return next;
      },
      { replace: true }
    );
  }

  return (
    <>
      <PageHeader title="Tasks">
        {access.isOrganizer ? (
          <Button onClick={() => setCreating(true)} disabled={!workspace.data}>
            <Icon icon={faPlus} />
            New task
          </Button>
        ) : null}
      </PageHeader>
      {access.isOrganizer ? <Tabs label="Tasks" tabs={taskTabs} current="/tasks" /> : null}

      <Loaded resource={workspace}>
        {(data) => {
          const tasks = filterTasks(data.tasks, filters, access.userId);
          const eventName = (id: string) =>
            id === GENERAL_EVENT_ID
              ? "General"
              : (data.events.find((event) => event.eventId === id)?.name ?? id);

          return (
            <>
              {data.failedEventCount > 0 ? (
                <ErrorNotice message={`${data.failedEventCount} event(s) could not be loaded.`} />
              ) : null}
              <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
                <Field>
                  <Label>Show</Label>
                  <Select
                    value={filters.scope}
                    onChange={(e) => setFilter("scope", e.target.value)}
                  >
                    <option value="mine">My tasks</option>
                    <option value="available">Available to claim</option>
                    {access.isOrganizer ? <option value="all">All tasks</option> : null}
                  </Select>
                </Field>
                <Field>
                  <Label>Status</Label>
                  <Select
                    value={filters.status}
                    onChange={(e) => setFilter("status", e.target.value)}
                  >
                    <option value="open">Open</option>
                    <option value="overdue">Overdue</option>
                    <option value="expired">Expired</option>
                    <option value="completed">Completed</option>
                    <option value="dismissed">Dismissed</option>
                    <option value="all">Any status</option>
                  </Select>
                </Field>
                <Field>
                  <Label>Event</Label>
                  <Select
                    value={filters.eventId}
                    onChange={(e) => setFilter("event", e.target.value)}
                  >
                    <option value="">All events</option>
                    <option value={GENERAL_EVENT_ID}>General (no event)</option>
                    {data.events.map((event) => (
                      <option key={event.eventId} value={event.eventId}>
                        {event.name}
                      </option>
                    ))}
                  </Select>
                </Field>
                {access.isOrganizer ? (
                  <Field>
                    <Label>Assigned to</Label>
                    <Select
                      value={filters.assigneeId}
                      onChange={(e) => setFilter("assignee", e.target.value)}
                    >
                      <option value="">Anyone</option>
                      {data.users
                        .filter((user) => !user.archivedAt && user.status !== "contact")
                        .map((user) => (
                          <option key={user.userId} value={user.userId}>
                            {user.displayName}
                          </option>
                        ))}
                    </Select>
                  </Field>
                ) : null}
                <Field>
                  <Label>Search</Label>
                  <Input
                    type="search"
                    value={filters.search}
                    onChange={(e) => setFilter("q", e.target.value)}
                  />
                </Field>
              </div>

              <Text className="mb-2" role="status">
                {tasks.length} task(s)
              </Text>
              <TaskTable
                tasks={tasks}
                nameFor={data.nameFor}
                users={data.users}
                eventName={eventName}
                organizerIds={data.organizerIds}
                sort={sort}
                onSortChange={setSort}
                onChanged={workspace.reload}
                empty="No tasks match these filters."
              />
              <NewTaskDialog
                open={creating}
                onClose={() => setCreating(false)}
                events={data.events}
                allowGeneral
                directory={data}
                onCreated={workspace.reload}
              />
            </>
          );
        }}
      </Loaded>
    </>
  );
}
