import type { AppRepository } from "../data/repository";
import { computeTaskExpiry } from "../domain/task-templates";
import type { EventRecord, SessionRecord } from "../domain/types";
import { nowIso } from "../../shared/time";

/*
 * An event is a session with a production around it. Its main session (kind "event") is the
 * night itself: there is exactly one, and the two always agree on when it is.
 */

export async function findMainSession(
  repository: AppRepository,
  eventId: string
): Promise<SessionRecord | undefined> {
  return (await repository.listSessionsForEvent(eventId)).find(
    (session) => session.kind === "event"
  );
}

/** Safe to call repeatedly. Events that predate main sessions get theirs this way. */
export async function ensureMainSession(
  repository: AppRepository,
  actorUserId: string,
  event: EventRecord
): Promise<void> {
  if (await findMainSession(repository, event.eventId)) {
    return;
  }

  await repository.saveSession({
    // Predictable, so that simultaneous runs cannot create two.
    sessionId: `event:${event.eventId}`,
    eventId: event.eventId,
    kind: "event",
    date: event.date,
    startTime: event.eventStartTime,
    endTime: event.eventEndTime,
    createdAt: nowIso(),
    createdBy: actorUserId,
    updatedAt: nowIso()
  });
}

/** Templated tasks expire with their event, so they move when it does. */
async function moveExpiries(repository: AppRepository, before: EventRecord, after: EventRecord) {
  if (before.date === after.date) {
    return;
  }

  for (const task of await repository.listTasksForEvent(after.eventId)) {
    if (task.expiresAt === computeTaskExpiry(before)) {
      await repository.saveTask({ ...task, expiresAt: computeTaskExpiry(after) });
    }
  }
}

/** Carries a change to the event over to its main session. */
export async function followEvent(
  repository: AppRepository,
  before: EventRecord,
  after: EventRecord
): Promise<void> {
  await moveExpiries(repository, before, after);
  const session = await findMainSession(repository, after.eventId);
  if (
    session &&
    (before.date !== after.date ||
      before.eventStartTime !== after.eventStartTime ||
      before.eventEndTime !== after.eventEndTime)
  ) {
    await repository.saveSession({
      ...session,
      date: after.date,
      startTime: after.eventStartTime,
      endTime: after.eventEndTime,
      updatedAt: nowIso()
    });
  }
}

/** Carries a change to the main session back to the event. */
export async function followMainSession(
  repository: AppRepository,
  event: EventRecord,
  session: SessionRecord
): Promise<void> {
  const updated: EventRecord = {
    ...event,
    date: session.date,
    eventStartTime: session.startTime,
    eventEndTime: session.endTime,
    venueName: session.venueOverride ?? event.venueName,
    updatedAt: nowIso()
  };
  await repository.saveEvent(updated);
  await moveExpiries(repository, event, updated);
}
