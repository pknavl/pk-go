/*
 * Tells the people who have the app open that something changed, from the app table's stream, so
 * that every writer is covered and no write waits for it. A signal names the kinds of thing and
 * the listed records, never their contents: the browser fetches them through the API, which
 * decides what may be seen.
 */
import { isDeepStrictEqual } from "node:util";
import { isLiveGrant, organizerIds } from "../auth/access";
import { presentersOf } from "../app/presentations";
import type { AppRepository } from "../data/repository";
import type {
  EventRsvp,
  Grant,
  PresentationMaterial,
  PresenterOnEvent,
  TaskRecord,
  User
} from "../domain/types";
import type { OpenConnection } from "./connections";

export const signalKinds = {
  User: "users",
  Grant: "grants",
  Event: "events",
  Session: "sessions",
  PresenterOnEvent: "presenters",
  Presentation: "presentations",
  PresentationMaterial: "presentations",
  EventRsvp: "rsvps",
  Task: "tasks",
  Proposal: "proposals",
  ProposalChange: "proposals",
  ProposalIntake: "proposals",
  Venue: "venues",
  Expense: "expenses",
  Comment: "comments",
  Redirects: "redirects",
  TaskTrigger: "triggers"
} as const;

export type SignalKind = (typeof signalKinds)[keyof typeof signalKinds];

export interface Signal {
  type: "changed";
  kinds: SignalKind[];
  /** `PK|SK` of records in lists, to be sent back so that they are read by key. */
  keys: string[];
}

export interface ChangedItem {
  PK: string;
  SK: string;
  entityType?: string;
  data?: unknown;
  TypePK?: string;
  PersonPK?: string;
}

export interface Change {
  before?: ChangedItem;
  after?: ChangedItem;
}

export interface Connections {
  list(userId: string): Promise<OpenConnection[]>;
  /** False where the connection is gone, and has been unlisted. */
  send(userId: string, connectionId: string, message: Signal): Promise<boolean>;
}

/** As many as the API takes back. */
const MAX_KEYS = 60;

type Reader = Pick<AppRepository, "listAllGrants" | "listPresentersForEvent" | "findUserById">;

/** Who, besides organizers, may see a record. Matches what the API would show them. */
function audienceOf(repository: Reader, grants: Grant[]) {
  const live = grants.filter((grant) => isLiveGrant(grant));
  const onEvent = (eventId: string) =>
    live.filter(
      (grant) =>
        (grant.kind === "event" && grant.eventId === eventId) ||
        (grant.kind === "standing" && grant.role === "volunteer")
    );
  const presenters = new Map<string, Promise<PresenterOnEvent[]>>();
  const presentersFor = (eventId: string) => {
    let found = presenters.get(eventId);
    if (!found) {
      found = repository.listPresentersForEvent(eventId);
      presenters.set(eventId, found);
    }
    return found;
  };
  const cached = { listPresentersForEvent: presentersFor } as AppRepository;

  return async ({ entityType, data }: ChangedItem): Promise<string[]> => {
    switch (entityType) {
      case "Task": {
        const task = data as TaskRecord;
        const theirs = [...task.assigneeIds, ...(task.subjectUserId ? [task.subjectUserId] : [])];
        return task.visibility === "subject_and_organizers"
          ? theirs
          : [
              ...theirs,
              ...onEvent(task.eventId)
                .filter((grant) => task.eligibleRoles.includes(grant.role))
                .map((grant) => grant.userId)
            ];
      }
      case "Event":
      case "Session": {
        const { eventId } = data as { eventId: string };
        return [
          ...onEvent(eventId).map((grant) => grant.userId),
          ...(await presentersFor(eventId))
            .filter((presenter) => presenter.pipelineStatus === "confirmed")
            .map((presenter) => presenter.userId)
        ];
      }
      case "PresenterOnEvent": {
        const record = data as PresenterOnEvent;
        return [record.userId, ...onEvent(record.eventId).map((grant) => grant.userId)];
      }
      case "Presentation":
      case "PresentationMaterial": {
        const { eventId, presentationId } = data as PresentationMaterial;
        return (await presentersOf(cached, eventId, presentationId))
          .filter((presenter) => presenter.pipelineStatus === "confirmed")
          .map((presenter) => presenter.userId);
      }
      case "EventRsvp":
        return [(data as EventRsvp).userId];
      case "User":
        return [(data as User).userId];
      case "Grant":
        return [(data as Grant).userId];
      default:
        return [];
    }
  };
}

const kindOf = (item: ChangedItem | undefined) =>
  signalKinds[item?.entityType as keyof typeof signalKinds];

export async function signalChanges(
  repository: Reader,
  connections: Connections,
  changes: Change[]
): Promise<void> {
  const worthTelling = changes.filter(
    ({ before, after }) =>
      kindOf(after ?? before) &&
      // Bookkeeping, such as when a reminder is next due for a check, changes nothing shown.
      !(before && after && isDeepStrictEqual(before.data, after.data))
  );
  if (worthTelling.length === 0) {
    return;
  }

  const grants = await repository.listAllGrants();
  const organizers = organizerIds(grants.filter((grant) => isLiveGrant(grant)));
  const audience = audienceOf(repository, grants);

  const told = new Map<string, { kinds: Set<SignalKind>; keys: Set<string> }>();
  for (const { before, after } of worthTelling) {
    // Both, so that someone a task has just been taken from hears of it too.
    const items = [before, after].filter((item): item is ChangedItem => Boolean(item));
    const people = new Set(organizers);
    for (const item of items) {
      (await audience(item)).forEach((userId) => people.add(userId));
    }

    const item = (after ?? before)!;
    const listed = items.some((entry) => entry.TypePK || entry.PersonPK);
    for (const userId of people) {
      const theirs = told.get(userId) ?? { kinds: new Set(), keys: new Set() };
      told.set(userId, theirs);
      theirs.kinds.add(kindOf(item)!);
      if (listed) {
        theirs.keys.add(`${item.PK}|${item.SK}`);
      }
    }
  }

  await Promise.all(
    [...told].map(async ([userId, { kinds, keys }]) => {
      try {
        const open = await connections.list(userId);
        if (open.length === 0) {
          return;
        }
        const user = await repository.findUserById(userId);
        if (user?.status !== "active") {
          return;
        }
        const revoked = user.sessionsRevokedAt;
        // Tasks go last: they have only a count to keep right.
        const isTask = (key: string) => Number(key.includes("|TASK#"));
        const message: Signal = {
          type: "changed",
          kinds: [...kinds],
          keys: [...keys].sort((left, right) => isTask(left) - isTask(right)).slice(0, MAX_KEYS)
        };
        await Promise.all(
          open
            .filter(({ connectedAt }) => !revoked || (connectedAt ?? "") > revoked)
            .map(({ connectionId }) => connections.send(userId, connectionId, message))
        );
      } catch (error) {
        console.error("Could not signal a change", error);
      }
    })
  );
}
