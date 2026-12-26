import { useSignedIn } from "../auth/AuthContext";
import type { Access } from "../lib/access";
import {
  EventRecord,
  getEvent,
  getEventDashboard,
  listEvents,
  listEventTasks,
  listPresenterMeEvents,
  listSessions,
  listUsers,
  SessionRecord,
  TaskRecord
} from "../lib/api";
import { buildDirectory, Directory } from "./useDirectory";
import { useResource } from "./useResource";

export interface Workspace extends Directory {
  events: EventRecord[];
  sessions: SessionRecord[];
  tasks: TaskRecord[];
  /** Events that could not be loaded. */
  failedEventCount: number;
}

type Api = { baseUrl: string; token: string };
type EventBundle = { event: EventRecord; sessions: SessionRecord[]; tasks: TaskRecord[] };

function combine(results: PromiseSettledResult<EventBundle>[], directory: Directory): Workspace {
  const bundles = results.flatMap((result) =>
    result.status === "fulfilled" ? [result.value] : []
  );
  const firstFailure = results.find((result) => result.status === "rejected");
  if (bundles.length === 0 && firstFailure) {
    throw (firstFailure as PromiseRejectedResult).reason;
  }

  return {
    ...directory,
    events: bundles.map((bundle) => bundle.event),
    sessions: bundles.flatMap((bundle) => bundle.sessions),
    tasks: bundles.flatMap((bundle) => bundle.tasks),
    failedEventCount: results.length - bundles.length
  };
}

async function loadForOrganizer(api: Api): Promise<Workspace> {
  const [{ events }, users] = await Promise.all([
    listEvents(api),
    listUsers({ ...api, includeArchived: true })
  ]);
  const results = await Promise.allSettled(
    events.map(async (event) => {
      const { dashboard } = await getEventDashboard({ ...api, eventId: event.eventId });
      return { event, sessions: dashboard.sessions, tasks: dashboard.tasks };
    })
  );

  return combine(results, buildDirectory(users.users, users.organizerIds));
}

async function loadForParticipant(api: Api, access: Access, displayName: string) {
  const presentations = await listPresenterMeEvents(api);
  const presented = new Map(presentations.events.map(({ event }) => [event.eventId, event]));
  const eventIds = [...new Set([...presented.keys(), ...access.eventIds])];
  const results = await Promise.allSettled(
    eventIds.map(async (eventId) => {
      const known = presented.get(eventId);
      const [event, sessions, tasks] = await Promise.all([
        known ?? getEvent({ ...api, eventId }).then((response) => response.event),
        known?.sessions ?? listSessions({ ...api, eventId }).then((response) => response.sessions),
        listEventTasks({ ...api, eventId }).then((response) => response.tasks)
      ]);
      return { event, sessions, tasks };
    })
  );
  const self = buildDirectory([], []);

  return combine(results, {
    ...self,
    nameFor: (userId) => (userId === access.userId ? displayName : "Someone else")
  });
}

/** Every event, session and task the user may see, for the pages that span events. */
export function useWorkspace() {
  const { api, access, me } = useSignedIn();

  return useResource(() =>
    access.isOrganizer
      ? loadForOrganizer(api)
      : loadForParticipant(api, access, me.user.displayName)
  );
}
